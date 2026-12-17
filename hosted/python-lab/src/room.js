// One room's copy of the lab: the public copy, or one class session. Each is its own
// Durable Object with its own SQLite database, holding the groups, the tasks, every group's
// saved code, and the live-editing documents. Mirrors the routes in app.py.
//
// Everything is read from SQLite once, when the room starts, and kept in memory. Changes
// that happen rarely (a new group, a task written or handed out) are written at once.
// Changes that happen all the time (autosaves, live edits, a group switching tabs) are
// written in one batch at most every FLUSH_MS, one row per changed document, answer, and
// group, so a class typing for twenty minutes writes a few thousand rows, not one per key.

import { RoomBase, parseCookies, setCookie, clearCookie } from "../../_shared/rooms.js";
import { Doc } from "./docs.js";
import { STARTERS } from "./starters.js";
import * as T from "./text.js";
import * as P from "./pages.js";

const FLUSH_MS = 5000; // the longest a change waits in memory before it is written
const IDLE_DOC_MS = 60_000; // a live-editing document unused this long leaves memory
const MAX_GROUPS = 200; // per room
const MAX_TASKS = 40; // per room
const ROOM_TEXT_MAX = 8_000_000; // characters of saved code and task text per room
const ROOM_DOC_MAX = 24_000_000; // characters of live-editing history per room
const MAX_BODY = 600 * 1024; // the largest request body read

const FULL = "This copy of the lab has no room for more code.";
const NOT_YOURS = "The instructor view belongs to whoever started this session.";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS groups (
     id INTEGER PRIMARY KEY, name TEXT NOT NULL, task_id INTEGER,
     created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS tasks (
     id INTEGER PRIMARY KEY, title TEXT NOT NULL, instructions TEXT NOT NULL DEFAULT '',
     starter_code TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  // Each group keeps a separate answer per assignment. Plain text: what the instructor reads.
  `CREATE TABLE IF NOT EXISTS submissions (
     group_id INTEGER NOT NULL, task_id INTEGER NOT NULL, code TEXT NOT NULL, updated_at TEXT NOT NULL,
     PRIMARY KEY (group_id, task_id)) WITHOUT ROWID`,
  // The mergeable version the browsers pass between them (see docs.js).
  `CREATE TABLE IF NOT EXISTS docstate (
     group_id INTEGER NOT NULL, task_id INTEGER NOT NULL, gen INTEGER NOT NULL, seq INTEGER NOT NULL,
     size INTEGER NOT NULL, state TEXT NOT NULL, updated_at TEXT NOT NULL,
     PRIMARY KEY (group_id, task_id)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS lab_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID`,
];

// [method, path, handler, who may use it]
const ROUTES = [
  ["GET", /^\/$/, "home"],
  ["POST", /^\/$/, "join"],
  ["POST", /^\/leave$/, "leave"],
  ["GET", /^\/lab$/, "labCurrent"],
  ["GET", /^\/lab\/(\d+)$/, "labTask"],
  ["POST", /^\/api\/save$/, "apiSave"],
  ["POST", /^\/api\/doc\/(\d+)$/, "apiDoc"],
  ["POST", /^\/api\/doc\/(\d+)\/(\d+)$/, "apiDocInstructor", "api"],
  ["GET", /^\/instructor\/login$/, "login"],
  ["POST", /^\/instructor\/login$/, "login"],
  ["POST", /^\/instructor\/logout$/, "logout"],
  ["GET", /^\/instructor$/, "roster", "page"],
  ["GET", /^\/instructor\/group\/(\d+)$/, "demo", "page"],
  ["GET", /^\/instructor\/group\/(\d+)\/(\d+)$/, "demoTask", "page"],
  ["GET", /^\/api\/instructor\/groups$/, "apiGroups", "api"],
  ["GET", /^\/api\/instructor\/groups\/(\d+)\/(\d+)$/, "apiGroup", "api"],
  ["POST", /^\/api\/instructor\/groups\/(\d+)\/(\d+)$/, "apiGroupWrite", "api"],
  ["POST", /^\/instructor\/group\/(\d+)\/task$/, "groupSetTask", "page"],
  ["GET", /^\/instructor\/tasks$/, "tasksIndex", "page"],
  ["GET", /^\/instructor\/tasks\/new$/, "taskNew", "page"],
  ["GET", /^\/instructor\/tasks\/(\d+)$/, "taskEdit", "page"],
  ["POST", /^\/instructor\/tasks$/, "taskCreate", "page"],
  ["POST", /^\/instructor\/tasks\/(\d+)$/, "taskSave", "page"],
  ["POST", /^\/instructor\/tasks\/(\d+)\/delete$/, "taskDelete", "page"],
  ["POST", /^\/instructor\/tasks\/(\d+)\/assign$/, "taskAssign", "page"],
  ["POST", /^\/instructor\/tasks\/unassign$/, "taskUnassign", "page"],
];

const key = (gid, tid) => `${gid}:${tid}`;

// --- responses and request bodies ---------------------------------------------------------------

function respond(body, status, type, cookies = []) {
  const headers = new Headers({ "Content-Type": type, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(body, { status, headers });
}
const html = (body, status = 200, cookies = []) => respond(body, status, "text/html; charset=utf-8", cookies);
const json = (data, status = 200, cookies = []) => respond(JSON.stringify(data), status, "application/json", cookies);
const tooLarge = () => respond("Too large.", 413, "text/plain; charset=utf-8");

function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

// The body, or null if it is larger than MAX_BODY (Content-Length was checked in the worker,
// but a chunked body has none).
async function readBytes(request) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

// request.form: a getter for text fields, or null if the body is too large.
async function readForm(request) {
  const bytes = await readBytes(request);
  if (bytes === null) return null;
  const type = request.headers.get("Content-Type") || "";
  let form = new URLSearchParams();
  if (type.includes("application/x-www-form-urlencoded")) {
    form = new URLSearchParams(new TextDecoder().decode(bytes));
  } else if (type.includes("multipart/form-data")) {
    try {
      form = await new Response(bytes, { headers: { "Content-Type": type } }).formData();
    } catch {
      // a malformed body reads as an empty form, as in Flask
    }
  }
  return (name) => {
    const v = form.get(name);
    return typeof v === "string" ? v : "";
  };
}

const TOO_LARGE = Symbol("too large");

// request.get_json(silent=True) or {}
async function readJson(request) {
  const bytes = await readBytes(request);
  if (bytes === null) return TOO_LARGE;
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json" && !(type.startsWith("application/") && type.endsWith("+json"))) return {};
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

// --- the room ----------------------------------------------------------------------------------

export class Room extends RoomBase {
  constructor(ctx, env) {
    super(ctx, env);
    this.lab = null; // everything in this room, read from SQLite on first use
    this.flushTimer = null;
    this.rowsWritten = 0; // by this object since it started, for the test page
  }

  // The room's storage, SQL tables included, was just deleted (the public copy's daily
  // reset, or a class session unused for 30 days). Tables come back on the next request.
  onReset() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.lab = null;
  }

  exec(query, ...bindings) {
    const cursor = this.ctx.storage.sql.exec(query, ...bindings);
    const rows = cursor.toArray();
    this.rowsWritten += cursor.rowsWritten;
    return rows;
  }

  // --- loading ---------------------------------------------------------------------------------

  load() {
    if (this.lab) return this.lab;
    for (const statement of SCHEMA) this.exec(statement);
    if (!this.exec("SELECT value FROM lab_meta WHERE key = 'seeded'").length) this.seed();

    const lab = {
      groups: new Map(), // id -> { id, name, task_id, created_at, updated_at }
      byName: new Map(), // folded name -> group
      tasks: [], // in id order
      taskById: new Map(),
      subs: new Map(), // "gid:tid" -> { group_id, task_id, code, updated_at }
      docs: new Map(), // "gid:tid" -> Doc, only those in use
      nextGroupId: 1,
      nextTaskId: 1,
      textBytes: 0,
      docBytes: 0,
      dirtyGroups: new Set(),
      dirtySubs: new Set(),
      dirtyDocs: new Set(),
    };
    for (const r of this.exec("SELECT id, name, task_id, created_at, updated_at FROM groups")) {
      const g = { id: r.id, name: r.name, task_id: r.task_id, created_at: r.created_at, updated_at: r.updated_at };
      lab.groups.set(g.id, g);
      lab.byName.set(T.foldName(g.name), g);
      lab.nextGroupId = Math.max(lab.nextGroupId, g.id + 1);
      if (g.task_id !== null) lab.nextTaskId = Math.max(lab.nextTaskId, g.task_id + 1);
    }
    for (const r of this.exec("SELECT id, title, instructions, starter_code, created_at, updated_at FROM tasks ORDER BY id")) {
      const t = { ...r };
      lab.tasks.push(t);
      lab.taskById.set(t.id, t);
      lab.textBytes += t.title.length + t.instructions.length + t.starter_code.length;
      lab.nextTaskId = Math.max(lab.nextTaskId, t.id + 1);
    }
    for (const r of this.exec("SELECT group_id, task_id, code, updated_at FROM submissions")) {
      lab.subs.set(key(r.group_id, r.task_id), { ...r });
      lab.textBytes += r.code.length;
      lab.nextTaskId = Math.max(lab.nextTaskId, r.task_id + 1);
    }
    // A deleted task's answers stay behind, as in class, so its id is never reused.
    const d = this.exec("SELECT COALESCE(MAX(task_id), 0) AS t, COALESCE(SUM(size), 0) AS n FROM docstate")[0];
    lab.nextTaskId = Math.max(lab.nextTaskId, d.t + 1);
    lab.docBytes = d.n;
    this.lab = lab;
    return lab;
  }

  // A new room starts with the assignments from starters/, as app.py did on its first run.
  seed() {
    const stamp = T.nowIso();
    this.ctx.storage.transactionSync(() => {
      for (const { stem, code, notes } of STARTERS) {
        let title = stem.replace(/_/g, " ");
        let body = "";
        if (notes != null) {
          const lines = T.splitlines(notes);
          title = (lines[0] || "").trim();
          body = lines.slice(1).join("\n").trim();
        }
        this.exec(
          "INSERT INTO tasks (title, instructions, starter_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          title, body, code, stamp, stamp,
        );
      }
      this.exec("INSERT INTO lab_meta (key, value) VALUES ('seeded', ?)", stamp);
    });
  }

  // --- writing ---------------------------------------------------------------------------------

  scheduleFlush() {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, FLUSH_MS);
  }

  // Write every changed document, answer, and group: one row each.
  flush() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    const lab = this.lab;
    if (!lab || (!lab.dirtyDocs.size && !lab.dirtySubs.size && !lab.dirtyGroups.size)) return;
    const stamp = T.nowIso();
    try {
      this.ctx.storage.transactionSync(() => {
        for (const k of lab.dirtyDocs) {
          const doc = lab.docs.get(k);
          if (!doc || !doc.dirty) continue;
          this.exec(
            `INSERT INTO docstate (group_id, task_id, gen, seq, size, state, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (group_id, task_id) DO UPDATE SET gen = excluded.gen, seq = excluded.seq,
             size = excluded.size, state = excluded.state, updated_at = excluded.updated_at`,
            doc.gid, doc.tid, doc.gen, doc.seq, doc.size, doc.state(), stamp,
          );
        }
        for (const k of lab.dirtySubs) {
          const sub = lab.subs.get(k);
          if (!sub) continue;
          this.exec(
            `INSERT INTO submissions (group_id, task_id, code, updated_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (group_id, task_id) DO UPDATE SET code = excluded.code, updated_at = excluded.updated_at`,
            sub.group_id, sub.task_id, sub.code, sub.updated_at,
          );
        }
        for (const id of lab.dirtyGroups) {
          const g = lab.groups.get(id);
          if (g) this.exec("UPDATE groups SET task_id = ?, updated_at = ? WHERE id = ?", g.task_id, g.updated_at, g.id);
        }
      });
    } catch {
      // The room was emptied while this waited, or storage failed. Keep everything marked;
      // the next change tries again.
      return;
    }
    for (const k of lab.dirtyDocs) {
      const doc = lab.docs.get(k);
      if (doc) doc.dirty = false;
    }
    lab.dirtyDocs.clear();
    lab.dirtySubs.clear();
    lab.dirtyGroups.clear();
    // Documents nobody has used for a while leave memory; they are in SQLite.
    const now = Date.now();
    for (const [k, doc] of lab.docs) if (!doc.dirty && now - doc.lastUsed > IDLE_DOC_MS) lab.docs.delete(k);
  }

  // --- the data, as app.py's helpers -----------------------------------------------------------

  allGroups() {
    return [...this.lab.groups.values()].sort((a, b) => {
      const x = T.foldName(a.name);
      const y = T.foldName(b.name);
      return x < y ? -1 : x > y ? 1 : a.id - b.id;
    });
  }

  findGroup(name) {
    return this.lab.byName.get(T.foldName(name)) || null;
  }

  // New groups start on assignment one, with nothing typed yet.
  createGroup(name) {
    const lab = this.lab;
    const stamp = T.nowIso();
    const g = { id: lab.nextGroupId++, name, task_id: this.firstTaskId(), created_at: stamp, updated_at: stamp };
    this.exec(
      "INSERT INTO groups (id, name, task_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      g.id, g.name, g.task_id, g.created_at, g.updated_at,
    );
    lab.groups.set(g.id, g);
    lab.byName.set(T.foldName(name), g);
    return g;
  }

  firstTaskId() {
    return this.lab.tasks.length ? this.lab.tasks[0].id : null;
  }

  // Which assignment this group has open. Falls back to the first one.
  currentTaskId(g) {
    return g.task_id !== null && this.lab.taskById.has(g.task_id) ? g.task_id : this.firstTaskId();
  }

  setCurrentTask(g, tid) {
    if (g.task_id === tid) return;
    g.task_id = tid;
    this.lab.dirtyGroups.add(g.id);
    this.scheduleFlush();
  }

  // This group's answer to this assignment, starting from the starter.
  codeFor(gid, tid) {
    const g = this.lab.groups.get(gid);
    if (tid === null) return g ? T.starterCode(g.name) : "";
    const found = this.lab.subs.get(key(gid, tid));
    if (found) return found.code;
    const task = this.lab.taskById.get(tid);
    if (task && task.starter_code.trim()) return task.starter_code;
    return g ? T.starterCode(g.name) : "";
  }

  // Returns the time saved, or null if the room is full.
  saveCode(g, tid, code) {
    const lab = this.lab;
    const stamp = T.nowIso();
    if (tid !== null) {
      const k = key(g.id, tid);
      const old = lab.subs.get(k);
      const grow = code.length - (old ? old.code.length : 0);
      if (grow > 0 && lab.textBytes + grow > ROOM_TEXT_MAX) return null;
      lab.textBytes += grow;
      if (old) {
        old.code = code;
        old.updated_at = stamp;
      } else {
        lab.subs.set(k, { group_id: g.id, task_id: tid, code, updated_at: stamp });
      }
      lab.dirtySubs.add(k);
    }
    g.updated_at = stamp;
    lab.dirtyGroups.add(g.id);
    this.scheduleFlush();
    return stamp;
  }

  taskUsage() {
    const usage = new Map();
    for (const g of this.lab.groups.values()) if (g.task_id !== null) usage.set(g.task_id, (usage.get(g.task_id) || 0) + 1);
    return usage;
  }

  // [[task or null, [groups]], ...]: the roster's order, and the order previous/next walks.
  groupedGroups() {
    const groups = this.allGroups();
    const tasks = this.lab.tasks;
    const current = new Map(groups.map((g) => [g.id, this.currentTaskId(g)]));
    const sections = tasks.map((t) => [t, groups.filter((g) => current.get(g.id) === t.id)]);
    const loose = groups.filter((g) => current.get(g.id) === null);
    if (loose.length || !tasks.length) sections.push([null, loose]);
    return sections;
  }

  // One group: where they are now, and how far through the set.
  summarize(g) {
    const lab = this.lab;
    const tid = this.currentTaskId(g);
    const task = tid === null ? null : lab.taskById.get(tid) || null;
    const here = lab.subs.get(key(g.id, tid));
    const code = here ? here.code : "";
    const real = T.realLines(code);
    return {
      id: g.id,
      name: g.name,
      updated_at: g.updated_at,
      updated_human: T.humanize(g.updated_at),
      lines: real.length,
      started: T.started(code, task),
      preview: T.cut(real.slice(0, 4).join("\n"), 240),
      progress: lab.tasks.map((t, i) => {
        const sub = lab.subs.get(key(g.id, t.id));
        return {
          n: i + 1,
          id: t.id,
          title: t.title,
          started: T.started(sub ? sub.code : "", t),
          current: t.id === tid,
          url: `/instructor/group/${g.id}/${t.id}`,
        };
      }),
      url: `/instructor/group/${g.id}`,
    };
  }

  rosterSections() {
    return this.groupedGroups().map(([task, members]) => ({
      id: task ? task.id : null,
      title: task ? task.title : "No assignment",
      url: task ? `/instructor/tasks/${task.id}` : null,
      groups: members.map((g) => this.summarize(g)),
    }));
  }

  // The group named in this room's cookie. A name whose group is gone (the room was
  // emptied) comes back with a cookie that forgets it, as session.pop("group") did.
  currentGroup(r) {
    const name = r.cookies[r.groupCookie];
    if (!name) return { group: null, gone: [] };
    const g = this.findGroup(name);
    return g ? { group: g, gone: [] } : { group: null, gone: [clearCookie(r.groupCookie)] };
  }

  doc(gid, tid) {
    const k = key(gid, tid);
    let doc = this.lab.docs.get(k);
    if (!doc) {
      const row = this.exec("SELECT gen, seq, state FROM docstate WHERE group_id = ? AND task_id = ?", gid, tid)[0];
      doc = new Doc(row || null);
      doc.gid = gid;
      doc.tid = tid;
      this.lab.docs.set(k, doc);
    }
    return doc;
  }

  // --- requests --------------------------------------------------------------------------------

  async handle(request, ctx) {
    const url = new URL(request.url);
    const method = request.method === "HEAD" ? "GET" : request.method;

    if (this.env.DEV === "1" && url.pathname.startsWith("/__dev/")) return this.dev(url, request);

    this.load();
    const allowed = [];
    for (const [m, re, name, gate] of ROUTES) {
      const match = re.exec(url.pathname);
      if (!match) continue;
      if (m !== method) {
        allowed.push(m);
        continue;
      }
      if (gate && !(ctx.isPublic || ctx.isInstructor)) {
        // The page is a 200, so the browser does not log it as a failed load.
        return gate === "api" ? json({ ok: false, error: NOT_YOURS }, 403) : html(P.notInstructorPage());
      }
      const r = { request, url, ctx, cookies: parseCookies(request), groupCookie: `group_${ctx.code}` };
      return this[name](r, ...match.slice(1).map(Number));
    }
    if (allowed.length) {
      const res = html(P.METHOD_NOT_ALLOWED, 405);
      res.headers.set("Allow", [...new Set([...allowed, "OPTIONS", ...(allowed.includes("GET") ? ["HEAD"] : [])])].sort().join(", "));
      return res;
    }
    return html(P.NOT_FOUND, 404);
  }

  // Test-only routes, when `wrangler dev --var DEV:1` set DEV. Never in production.
  async dev(url, request) {
    if (url.pathname === "/__dev/alarm" && request.method === "POST") {
      await this.alarm();
      return new Response("alarm ran\n");
    }
    if (url.pathname === "/__dev/flush" && request.method === "POST") {
      this.load();
      this.flush();
      return new Response("flushed\n");
    }
    if (url.pathname === "/__dev/state") {
      const lab = this.lab;
      return json({
        loaded: Boolean(lab),
        rowsWritten: this.rowsWritten,
        flushPending: Boolean(this.flushTimer),
        groups: lab ? lab.groups.size : 0,
        tasks: lab ? lab.tasks.map((t) => t.title) : [],
        subs: lab ? lab.subs.size : 0,
        docsInMemory: lab ? [...lab.docs.values()].map((d) => ({ g: d.gid, t: d.tid, gen: d.gen, seq: d.seq, entries: d.entries.length, size: d.size, here: d.here(), dirty: d.dirty })) : [],
        dirty: lab ? { docs: lab.dirtyDocs.size, subs: lab.dirtySubs.size, groups: lab.dirtyGroups.size } : null,
        textBytes: lab ? lab.textBytes : 0,
        docBytes: lab ? lab.docBytes : 0,
        stored: {
          groups: this.exec("SELECT COUNT(*) AS n FROM groups")[0]?.n,
          submissions: this.exec("SELECT COUNT(*) AS n FROM submissions")[0]?.n,
          docstate: this.exec("SELECT group_id AS g, task_id AS t, gen, seq, size FROM docstate"),
        },
      });
    }
    return new Response("Not found\n", { status: 404 });
  }

  // --- student routes --------------------------------------------------------------------------

  home(r) {
    return html(P.indexPage({ current: r.cookies[r.groupCookie] || "", names: this.allGroups().map((g) => g.name) }));
  }

  // Either typed into the name tag, or picked from the rejoin dropdown.
  async join(r) {
    const form = await readForm(r.request);
    if (!form) return tooLarge();
    const name = T.cleanName(form("group_name") || form("existing"));
    const again = (error) =>
      html(P.indexPage({ current: r.cookies[r.groupCookie] || "", names: this.allGroups().map((g) => g.name), error }), 400);
    if (!name) return again("Type a name first. Anything works.");
    let g = this.findGroup(name);
    if (!g) {
      if (this.lab.groups.size >= MAX_GROUPS) {
        return again(`This copy of the lab already has ${MAX_GROUPS} groups, the most it can hold. Pick your group from the list below.`);
      }
      g = this.createGroup(name);
    }
    // Use the spelling the group was created with, so "the semicolons" and
    // "The Semicolons" stay one group rather than two.
    return redirect("/lab", [setCookie(r.groupCookie, g.name)]);
  }

  leave(r) {
    return redirect("/", [clearCookie(r.groupCookie)]);
  }

  labCurrent(r) {
    const { group, gone } = this.currentGroup(r);
    if (!group) return redirect("/", gone);
    return this.renderLab(group, this.currentTaskId(group));
  }

  // The assignment toggle. Switching remembers where they were.
  labTask(r, tid) {
    const { group, gone } = this.currentGroup(r);
    if (!group) return redirect("/", gone);
    if (!this.lab.taskById.has(tid)) return redirect("/lab");
    this.setCurrentTask(group, tid);
    return this.renderLab(group, tid);
  }

  renderLab(g, tid) {
    const tasks = this.lab.tasks;
    // 1-based position, so the title can drop its own "1. " prefix
    const index = tasks.findIndex((t) => t.id === tid) + 1 || 1;
    const task = tid === null ? null : this.lab.taskById.get(tid) || null;
    return html(P.labPage({
      group: g.name,
      code: this.codeFor(g.id, tid),
      task,
      taskId: tid,
      tasks,
      nextTask: index < tasks.length ? tasks[index] : null,
      blocks: task ? T.instructionBlocks(task.instructions) : [],
    }));
  }

  // A student can only ever write to the group in their own cookie.
  async apiSave(r) {
    const { group, gone } = this.currentGroup(r);
    if (!group) return json({ ok: false, error: "Your session expired. Reload and rejoin." }, 401, gone);
    const data = await readJson(r.request);
    if (data === TOO_LARGE) return tooLarge();
    if (typeof data.code !== "string") return json({ ok: false, error: "Expected a 'code' string." }, 400);
    const tid = Number.isInteger(data.task_id) && this.lab.taskById.has(data.task_id) ? data.task_id : this.currentTaskId(group);
    const stamp = this.saveCode(group, tid, T.cut(data.code, T.MAX_CODE_LEN));
    if (!stamp) return json({ ok: false, error: FULL }, 413);
    return json({ ok: true, saved_at: stamp });
  }

  // Students. The group comes from their own cookie, so nobody can reach another group's document.
  async apiDoc(r, tid) {
    const { group, gone } = this.currentGroup(r);
    if (!group) return json({ ok: false, error: "Your session expired. Reload and rejoin." }, 401, gone);
    if (!this.lab.taskById.has(tid)) return json({ ok: false, error: "No such task." }, 404);
    return this.exchange(r, group.id, tid);
  }

  // The demo page, so "Save to group" lands in front of them straight away.
  async apiDocInstructor(r, gid, tid) {
    if (!this.lab.groups.has(gid)) return json({ ok: false, error: "No such group." }, 404);
    if (!this.lab.taskById.has(tid)) return json({ ok: false, error: "No such task." }, 404);
    return this.exchange(r, gid, tid);
  }

  async exchange(r, gid, tid) {
    const payload = await readJson(r.request);
    if (payload === TOO_LARGE) return tooLarge();
    const lab = this.lab;
    const doc = this.doc(gid, tid);
    const before = doc.size;
    const fresh = doc.entries.length === 0;
    const [status, body] = doc.exchange(payload, ROOM_DOC_MAX - (lab.docBytes - doc.size));
    lab.docBytes += doc.size - before;
    if (doc.dirty) {
      lab.dirtyDocs.add(key(gid, tid));
      // A document's first edit is written at once, so its numbering survives a restart.
      if (fresh) this.flush();
      else this.scheduleFlush();
    }
    return json(body, status);
  }

  // --- instructor access -----------------------------------------------------------------------

  // There is no password: the instructor is whoever started the class session, and in the
  // public copy everyone is. The old sign-in address sends people where they were going.
  async login(r) {
    let next = r.url.searchParams.get("next") || "";
    if (r.request.method === "POST") {
      const form = await readForm(r.request);
      next = form ? form("next") : "";
    }
    return redirect(/^\/instructor(?:[/?#][\x21-\x7e]*)?$/.test(next) ? next : "/instructor");
  }

  logout() {
    return redirect("/");
  }

  // --- instructor routes -------------------------------------------------------------------------

  roster(r) {
    return html(P.rosterPage({
      sections: this.rosterSections(),
      groupCount: this.lab.groups.size,
      taskCount: this.lab.tasks.length,
      pollMs: T.ROSTER_POLL_MS,
      isPublic: r.ctx.isPublic,
    }));
  }

  demo(r, gid) {
    const g = this.lab.groups.get(gid);
    if (!g) return redirect("/instructor");
    return this.renderDemo(g, this.currentTaskId(g));
  }

  // Look at one group's answer to a particular assignment. Viewing does not move the group.
  demoTask(r, gid, tid) {
    const g = this.lab.groups.get(gid);
    if (!g) return redirect("/instructor");
    if (!this.lab.taskById.has(tid)) return redirect(`/instructor/group/${gid}`);
    return this.renderDemo(g, tid);
  }

  renderDemo(g, tid) {
    const sections = this.groupedGroups();
    const order = sections.flatMap(([, members]) => members);
    const position = Math.max(0, order.findIndex((x) => x.id === g.id));
    const wrap = order.length > 1;
    // keep looking at the same assignment as you step between groups
    const step = (other) => (tid !== null ? `/instructor/group/${other.id}/${tid}` : `/instructor/group/${other.id}`);
    const prevRow = wrap ? order[(position - 1 + order.length) % order.length] : null;
    const nextRow = wrap ? order[(position + 1) % order.length] : null;
    const task = tid === null ? null : this.lab.taskById.get(tid) || null;
    return html(P.demoPage({
      group: g,
      code: this.codeFor(g.id, tid),
      task,
      taskId: tid,
      tasks: this.lab.tasks,
      blocks: task ? T.instructionBlocks(task.instructions) : [],
      viewingTheirPage: tid === this.currentTaskId(g),
      sections,
      position,
      total: order.length,
      prevRow,
      nextRow,
      prevUrl: prevRow ? step(prevRow) : null,
      nextUrl: nextRow ? step(nextRow) : null,
      groupUrl: `/api/instructor/groups/${g.id}/${tid === null ? "None" : tid}`,
    }));
  }

  apiGroups() {
    return json({ ok: true, sections: this.rosterSections(), group_count: this.lab.groups.size });
  }

  apiGroup(r, gid, tid) {
    const g = this.lab.groups.get(gid);
    if (!g) return json({ ok: false, error: "That group is gone." }, 404);
    const sub = this.lab.subs.get(key(gid, tid));
    const stamp = sub ? sub.updated_at : g.updated_at;
    return json({ ok: true, id: g.id, name: g.name, code: this.codeFor(gid, tid), updated_at: stamp, updated_human: T.humanize(stamp) });
  }

  // Push instructor edits back to the group. Deliberate, never automatic.
  async apiGroupWrite(r, gid, tid) {
    const g = this.lab.groups.get(gid);
    if (!g) return json({ ok: false, error: "That group is gone." }, 404);
    if (!this.lab.taskById.has(tid)) return json({ ok: false, error: "No such task." }, 404);
    const data = await readJson(r.request);
    if (data === TOO_LARGE) return tooLarge();
    if (typeof data.code !== "string") return json({ ok: false, error: "Expected a 'code' string." }, 400);
    const stamp = this.saveCode(g, tid, T.cut(data.code, T.MAX_CODE_LEN));
    if (!stamp) return json({ ok: false, error: FULL }, 413);
    return json({ ok: true, saved_at: stamp, updated_human: T.humanize(stamp) });
  }

  // Move one group onto a different assignment without touching anyone else.
  async groupSetTask(r, gid) {
    const g = this.lab.groups.get(gid);
    if (!g) return redirect("/instructor");
    const form = await readForm(r.request);
    if (!form) return tooLarge();
    const raw = form("task_id");
    const tid = /^\d+$/.test(raw) && this.lab.taskById.has(Number(raw)) ? Number(raw) : null;
    this.setCurrentTask(g, tid);
    return redirect(`/instructor/group/${gid}`);
  }

  // --- tasks: the assignment and its starter code -----------------------------------------------

  tasksIndex() {
    const usage = this.taskUsage();
    return html(P.tasksPage({
      tasks: this.lab.tasks.map((t) => ({ ...t, groups: usage.get(t.id) || 0 })),
      groupCount: this.lab.groups.size,
    }));
  }

  taskNew(r) {
    return html(P.taskEditPage({ task: null, groupCount: this.lab.groups.size, args: r.url.searchParams }));
  }

  taskEdit(r, tid) {
    const t = this.lab.taskById.get(tid);
    if (!t) return redirect("/instructor/tasks");
    return html(P.taskEditPage({
      task: t,
      assigned: this.taskUsage().get(tid) || 0,
      groupCount: this.lab.groups.size,
      args: r.url.searchParams,
    }));
  }

  async taskFields(r) {
    const form = await readForm(r.request);
    if (!form) return null;
    return {
      title: T.cut(form("title").trim(), T.MAX_TITLE_LEN),
      instructions: T.cut(form("instructions"), T.MAX_INSTRUCTIONS_LEN),
      starter: T.cut(form("starter_code"), T.MAX_CODE_LEN),
    };
  }

  async taskCreate(r) {
    const f = await this.taskFields(r);
    if (!f) return tooLarge();
    const lab = this.lab;
    const again = (error) => html(P.taskEditPage({
      task: { id: null, title: f.title, instructions: f.instructions, starter_code: f.starter },
      groupCount: lab.groups.size,
      args: r.url.searchParams,
      error,
    }), 400);
    if (!f.title) return again("Give the task a title so you can find it later.");
    if (lab.tasks.length >= MAX_TASKS) {
      return again(`This copy of the lab already has ${MAX_TASKS} tasks, the most it can hold. Delete one to write another.`);
    }
    const size = f.title.length + f.instructions.length + f.starter.length;
    if (lab.textBytes + size > ROOM_TEXT_MAX) return again(FULL);

    const stamp = T.nowIso();
    const t = { id: lab.nextTaskId++, title: f.title, instructions: f.instructions, starter_code: f.starter, created_at: stamp, updated_at: stamp };
    this.exec(
      "INSERT INTO tasks (id, title, instructions, starter_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      t.id, t.title, t.instructions, t.starter_code, t.created_at, t.updated_at,
    );
    lab.tasks.push(t);
    lab.taskById.set(t.id, t);
    lab.textBytes += size;
    return redirect(`/instructor/tasks/${t.id}`);
  }

  async taskSave(r, tid) {
    const lab = this.lab;
    const t = lab.taskById.get(tid);
    if (!t) return redirect("/instructor/tasks");
    const f = await this.taskFields(r);
    if (!f) return tooLarge();
    const again = (error) => html(P.taskEditPage({
      task: { id: tid, title: f.title, instructions: f.instructions, starter_code: f.starter },
      assigned: this.taskUsage().get(tid) || 0,
      groupCount: lab.groups.size,
      args: r.url.searchParams,
      error,
    }), 400);
    if (!f.title) return again("Give the task a title so you can find it later.");
    const grow = f.title.length + f.instructions.length + f.starter.length - (t.title.length + t.instructions.length + t.starter_code.length);
    if (grow > 0 && lab.textBytes + grow > ROOM_TEXT_MAX) return again(FULL);

    t.title = f.title;
    t.instructions = f.instructions;
    t.starter_code = f.starter;
    t.updated_at = T.nowIso();
    this.exec(
      "UPDATE tasks SET title = ?, instructions = ?, starter_code = ?, updated_at = ? WHERE id = ?",
      t.title, t.instructions, t.starter_code, t.updated_at, tid,
    );
    lab.textBytes += grow;
    return redirect(`/instructor/tasks/${tid}`);
  }

  // Groups keep their code; they lose the instructions, and move to the first task.
  taskDelete(r, tid) {
    const lab = this.lab;
    this.flush();
    this.ctx.storage.transactionSync(() => {
      this.exec("UPDATE groups SET task_id = NULL WHERE task_id = ?", tid);
      this.exec("DELETE FROM tasks WHERE id = ?", tid);
    });
    for (const g of lab.groups.values()) if (g.task_id === tid) g.task_id = null;
    const t = lab.taskById.get(tid);
    if (t) {
      lab.taskById.delete(tid);
      lab.tasks = lab.tasks.filter((x) => x.id !== tid);
      lab.textBytes -= t.title.length + t.instructions.length + t.starter_code.length;
    }
    return redirect("/instructor/tasks");
  }

  // Move the whole class onto this assignment.
  async taskAssign(r, tid) {
    const lab = this.lab;
    if (!lab.taskById.has(tid)) return redirect("/instructor/tasks");
    const form = await readForm(r.request);
    if (!form) return tooLarge();
    const wipe = form("mode") === "reset";
    this.flush();
    this.ctx.storage.transactionSync(() => {
      this.exec("UPDATE groups SET task_id = ?", tid);
      if (wipe) {
        this.exec("DELETE FROM submissions WHERE task_id = ?", tid);
        // A new generation of each live document, so open pages stop sending the old one.
        this.exec("UPDATE docstate SET gen = gen + 1, seq = 0, size = 0, state = '[]', updated_at = ? WHERE task_id = ?", T.nowIso(), tid);
      }
    });
    let cleared = 0;
    for (const g of lab.groups.values()) {
      g.task_id = tid;
      if (wipe) cleared += 1;
    }
    if (wipe) {
      for (const [k, sub] of lab.subs) {
        if (sub.task_id !== tid) continue;
        lab.textBytes -= sub.code.length;
        lab.subs.delete(k);
      }
      for (const [k, doc] of lab.docs) if (doc.tid === tid) lab.docs.delete(k);
      lab.docBytes = this.exec("SELECT COALESCE(SUM(size), 0) AS n FROM docstate")[0].n;
    }
    return redirect(`/instructor/tasks/${tid}?filled=${cleared}&assigned=1`);
  }

  taskUnassign() {
    this.flush();
    this.exec("UPDATE groups SET task_id = NULL");
    for (const g of this.lab.groups.values()) g.task_id = null;
    return redirect("/instructor/tasks");
  }
}
