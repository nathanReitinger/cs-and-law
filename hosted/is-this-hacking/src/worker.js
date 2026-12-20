// Is it a hack? on Cloudflare: the anonymous yes-or-no class poll from lecture 9. The class
// version is a Flask app (week9/questions/app.py); this worker serves the same pages and API
// at the same addresses, and the browser scripts in public/static are the class version's.
//
// Everyone starts in the public room, a shared copy that empties itself every day. Anyone
// can start a class session: a private room with its own link and QR code
// (../../_shared/rooms.js). Each room is a Durable Object with its own SQLite database
// (store.js), so one class never sees another's answers.
//
// The class version's instructor password is gone:
//   - in a class session, the person who started it is the instructor;
//   - in the public room, anyone may open the instructor view, since that copy is shared
//     and reset every day.

import { CLASS_ROOM_TTL, PUBLIC_ROOM, RoomBase, currentRoom, limitRequest, parseCookies, roomStub, serveRoom, sessionRoutes, setCookie } from "../../_shared/rooms.js";
import { DEFAULT_SETTINGS, KINDS, Store, VERDICTS, now, seedQuestions } from "./store.js";
import { FONTS, TEXT_SIZES, THEMES, errorPage, instructorPage, notYoursPage, studentPage } from "./pages.js";

const APP_NAME = "Is it a hack?";
const INSTRUCTOR_PATH = "/instructor";
// The session bar sits at the bottom left: there it can cover the student page's Back
// button on a phone; at the right it would cover Next and Skip.
const BAR_POSITION = "left";

// Each room keeps its own participant cookie, so nothing links one room's answers to another's.
// Hosted copy: it lasts a year (the class version's lasted 180 days), and each check-in renews
// it. That is as long as a class session can go unused, so a student who comes back to a session
// still has their answers.
const PID_COOKIE = "hq_pid";
const PID_AGE = CLASS_ROOM_TTL / 1000; // seconds
const PID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const QID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/; // a class session's code, as rooms.js makes them
const MAX_BODY = 512 * 1024; // the cap rooms.js puts on a declared Content-Length; the worker also reads bodies up to it
const MAX_QUESTIONS = 200;

const FIELD_LIMITS = {
  tag: 40,
  title: 400,
  body: 2000,
  extra: 2000,
  notes: 2000,
  case_name: 160,
  event: 2000,
  legal_question: 1200,
  outcome: 1200,
  open_questions: 2000,
  cite: 300,
  link: 500,
  group: 60,
};
const FIELD_NAMES = {
  tag: "tag",
  title: "question",
  body: "details",
  extra: "“more about this” text",
  notes: "notes",
  case_name: "real case’s name",
  event: "“what really happened”",
  legal_question: "CFAA question",
  outcome: "“how it came out”",
  open_questions: "“still open”",
  cite: "citation",
  link: "“learn more” link",
  group: "group",
};
const SETTING_LIMITS = {
  course: 120,
  title: 120,
  intro: 600,
  frame: 120,
  warmup_label: 80,
  warmup_next: 200,
  scale_low: 60,
  scale_mid: 60,
  scale_high: 60,
};
const REQUIRED_SETTINGS = {
  title: "The welcome title can’t be empty.",
  frame: "The question every scenario asks can’t be empty.",
};

// The class version's policy, minus frame-ancestors 'none' (the course site shows the app in
// a frame), with inline styles allowed for the session bar, which styles itself.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

// ------------------------------------------------------------------------- responses

function respond(body, status, type, headers = {}) {
  const h = new Headers({
    "Content-Type": type,
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cache-Control": "no-store",
  });
  for (const [k, v] of Object.entries(headers)) h.append(k, v);
  return new Response(body, { status, headers: h });
}
const json = (value, status = 200, headers) => respond(JSON.stringify(value) + "\n", status, "application/json", headers);
const html = (text, status = 200, headers) => respond(text, status, "text/html; charset=utf-8", headers);
const redirect = (location) => respond(null, 302, "text/plain", { Location: location });

function notAllowed(methods) {
  return respond(
    `<!doctype html>\n<html lang=en>\n<title>405 Method Not Allowed</title>\n<h1>Method Not Allowed</h1>\n<p>The method is not allowed for the requested URL.</p>\n`,
    405,
    "text/html; charset=utf-8",
    { Allow: methods.join(", ") },
  );
}

class TooLarge extends Error {}
class Invalid extends Error {}

// Flask's request.get_json(silent=True): a JSON body, or null.
async function readJson(request) {
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json" && !(type.startsWith("application/") && type.endsWith("+json"))) return null;
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY) throw new TooLarge();
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// --------------------------------------------------------------- Python's semantics

const isDict = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function truthy(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}
function pyStr(v) {
  if (v === null || v === undefined) return "None";
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  return JSON.stringify(v);
}
const pyLen = (s) => [...s].length; // len() counts code points
const collapse = (s) => s.split(/\s+/).filter(Boolean).join(" "); // " ".join(s.split())
const casefold = (s) => s.toUpperCase().toLowerCase();

function randomHex(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

// secrets.token_urlsafe(16)
function newParticipantId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ------------------------------------------------------------------- the app's logic

/**
 * The order one student sees: the warm-ups first, as listed, then the scenarios, shuffled
 * the same way every time for the same student, so a reload doesn't reshuffle. (The class
 * version seeded Python's random with a SHA-256 of the student's ID; this seeds sfc32 with
 * one, so the orders differ from the class version's but behave the same way.)
 */
async function orderSeed(participantId) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(participantId)));
}
function studentOrder(questions, seed, shuffle) {
  const warmups = questions.filter((q) => q.kind === "warmup");
  const scenarios = questions.filter((q) => q.kind !== "warmup");
  if (shuffle) {
    const view = new DataView(seed.buffer);
    let a = view.getUint32(0), b = view.getUint32(4), c = view.getUint32(8), d = view.getUint32(12);
    const random = () => {
      const t = (((a + b) | 0) + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
    for (let i = scenarios.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [scenarios[i], scenarios[j]] = [scenarios[j], scenarios[i]];
    }
  }
  return warmups.concat(scenarios);
}

/** Groups in the order they first appear among the scenarios. */
function groupOrder(questions) {
  const seen = [];
  for (const q of questions) if (q.kind !== "warmup" && q.group && !seen.includes(q.group)) seen.push(q.group);
  return seen;
}

/** The line under each group's name when presenting, by group. */
function groupNotes(s) {
  let notes;
  try {
    notes = JSON.parse(s.group_notes || "{}");
  } catch {
    return {};
  }
  return isDict(notes) ? Object.fromEntries(Object.entries(notes).map(([k, v]) => [String(k), pyStr(v)])) : {};
}

const defaultTheme = (s) => (THEMES.includes(s.theme) ? s.theme : "auto");

/**
 * The questions as one student's page shows them, in that student's order, with the lines
 * around them: part of the page's boot data, and what /api/student sends an open page once
 * the questions have changed.
 */
function studentQuestions(db, s, seed) {
  return {
    frame: s.frame,
    warmupLabel: s.warmup_label,
    warmupNext: s.warmup_next,
    questions: studentOrder(db.listQuestions(), seed, s.shuffle === "1").map((q) => ({
      id: q.id,
      kind: q.kind,
      title: q.title,
      body: q.body,
      extra: q.extra,
    })),
  };
}

/**
 * Hosted copy: a short fingerprint of what the student page shows of the questions (which
 * ones, in what order, their text, whether they are shuffled, and the lines around them).
 * The page gets it with its boot data, and the API's replies to the page carry the current
 * one, so a page left open notices when the instructor changed the questions and fetches
 * them again. Computed once each time the settings or the questions change (store.js).
 */
function studentVersion(db) {
  if (!db.version_) {
    const s = db.settings();
    const text = JSON.stringify([s.shuffle, s.frame, s.warmup_label, s.warmup_next,
      db.listQuestions().map((q) => [q.id, q.kind, q.title, q.body, q.extra])]);
    // cyrb53, a quick 53-bit string hash. It only has to change when the text does.
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    db.version_ = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  return db.version_;
}

/** results_payload(): what the instructor's page polls for, as JSON. Built once per change. */
function resultsPayload(db) {
  if (!db.payload_) {
    const s = db.settings();
    const data = { ...db.results() };
    data.settings = {
      course: s.course,
      title: s.title,
      intro: s.intro,
      frame: s.frame,
      warmup_label: s.warmup_label,
      warmup_next: s.warmup_next,
      scale_low: s.scale_low,
      scale_mid: s.scale_mid,
      scale_high: s.scale_high,
      group_notes: groupNotes(s),
      theme: defaultTheme(s),
      font: FONTS.includes(s.font) ? s.font : "yalenew",
      text_size: TEXT_SIZES.includes(s.text_size) ? s.text_size : "m",
      accepting: s.accepting === "1",
      shuffle: s.shuffle === "1",
      share_results: s.share_results === "1",
    };
    data.groups = groupOrder(data.questions.filter((q) => !q.hidden));
    db.payload_ = JSON.stringify(data);
  }
  return `${db.payload_.slice(0, -1)},"generated_at":${JSON.stringify(now())}}`;
}
const jsonText = (text, status = 200) => respond(text + "\n", status, "application/json");

function cleanQuestion(raw, seen, stored) {
  if (!isDict(raw)) throw new Invalid("Each question must be a set of fields.");
  let questionId = truthy(raw.id) ? pyStr(raw.id) : "";
  if (!QID_RE.test(questionId) || seen.has(questionId)) questionId = "q-" + randomHex(4);
  // A field the save leaves out (sent by a page opened before an update added it, say)
  // keeps its stored value instead of being blanked.
  const old = stored.get(questionId) || {};
  raw = { ...Object.fromEntries(Object.entries(old).filter(([k]) => !Object.hasOwn(raw, k))), ...raw };
  const q = { id: questionId, kind: KINDS.includes(raw.kind) ? raw.kind : "scenario" };
  for (const [field, limit] of Object.entries(FIELD_LIMITS)) {
    let value = raw[field];
    value = value === null || value === undefined ? "" : pyStr(value);
    value = value.replace(/\r\n/g, "\n").trim();
    if (field === "group" || field === "tag") value = collapse(value);
    const length = pyLen(value);
    if (length > limit) throw new Invalid(`The ${FIELD_NAMES[field]} is ${length} characters long; the limit is ${limit}.`);
    q[field] = value;
  }
  if (!q.title) throw new Invalid("Every question needs its text.");
  if (q.kind === "warmup") q.group = "";
  if (q.link && !/^https?:\/\//i.test(q.link)) {
    if (/^[\p{L}\p{N}_.-]+\.[a-z]{2,}(\/|$)/iu.test(q.link)) q.link = "https://" + q.link;
    else throw new Invalid("The “learn more” link should be a web address, like https://example.com/page.");
  }
  q.verdict = VERDICTS.includes(raw.verdict) ? raw.verdict : "";
  q.hidden = truthy(raw.hidden);
  return q;
}

function saveQuestions(db, payload) {
  const items = isDict(payload) ? payload.questions : null;
  if (!Array.isArray(items)) return json({ error: "bad_request", message: "Send the list of questions." }, 400);
  if (items.length > MAX_QUESTIONS) {
    return json({ error: "bad_request", message: `Keep it to ${MAX_QUESTIONS} questions or fewer.` }, 400);
  }
  const cleaned = [];
  const seen = new Set();
  const groupNames = new Map();
  const stored = new Map(db.listQuestions(true).map((q) => [q.id, q]));
  for (let index = 0; index < items.length; index++) {
    let q;
    try {
      q = cleanQuestion(items[index], seen, stored);
    } catch (err) {
      if (err instanceof Invalid) return json({ error: "invalid", index, message: `Question ${index + 1}: ${err.message}` }, 400);
      throw err;
    }
    if (q.group) {
      // "scraping" and "Scraping" are one group, spelled the first way.
      const key = casefold(q.group);
      if (!groupNames.has(key)) groupNames.set(key, q.group);
      q.group = groupNames.get(key);
    }
    seen.add(q.id);
    cleaned.push(q);
  }
  const removed = db.replaceQuestions(cleaned);
  return jsonText(`{"ok":true,"removed":${JSON.stringify([...removed].sort())},"data":${resultsPayload(db)}}`);
}

function saveSettings(db, data) {
  if (!isDict(data)) return json({ error: "bad_request", message: "Send the settings to change." }, 400);
  const updates = {};
  for (const [key, limit] of Object.entries(SETTING_LIMITS)) {
    if (!Object.hasOwn(data, key)) continue;
    const value = pyStr(truthy(data[key]) ? data[key] : "").replace(/\r\n/g, "\n").trim();
    if (REQUIRED_SETTINGS[key] && !value) return json({ error: "invalid", message: REQUIRED_SETTINGS[key] }, 400);
    if (pyLen(value) > limit) {
      return json({ error: "invalid", message: `Keep the ${key.replace(/_/g, " ")} under ${limit} characters.` }, 400);
    }
    updates[key] = value;
  }
  const choices = {
    theme: [THEMES, "Pick one of the listed themes."],
    font: [FONTS, "Pick one of the listed fonts."],
    text_size: [TEXT_SIZES, "Pick one of the listed text sizes."],
  };
  for (const [key, [allowed, message]] of Object.entries(choices)) {
    if (!Object.hasOwn(data, key)) continue;
    if (!allowed.includes(data[key])) return json({ error: "invalid", message }, 400);
    updates[key] = data[key];
  }
  if (Object.hasOwn(data, "group_notes")) {
    const notes = data.group_notes;
    if (!isDict(notes) || Object.keys(notes).length > 50) {
      return json({ error: "invalid", message: "Send each group’s line by its name." }, 400);
    }
    const cleaned = {};
    for (const [rawName, rawLine] of Object.entries(notes)) {
      const name = [...collapse(String(rawName))].slice(0, 60).join("");
      const line = collapse(pyStr(truthy(rawLine) ? rawLine : ""));
      if (pyLen(line) > 160) return json({ error: "invalid", message: `Keep the line under ${name} to 160 characters.` }, 400);
      if (name && line) cleaned[name] = line;
    }
    updates.group_notes = JSON.stringify(cleaned);
  }
  for (const key of ["accepting", "shuffle", "share_results"]) {
    if (Object.hasOwn(data, key)) updates[key] = truthy(data[key]) ? "1" : "0";
  }
  db.setSettings(updates);
  return jsonText(`{"ok":true,"data":${resultsPayload(db)}}`);
}

function csvRow(cells) {
  return (
    cells
      .map((cell) => {
        const s = cell === null || cell === undefined ? "" : String(cell);
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      })
      .join(",") + "\r\n"
  );
}
const csvCell = (value) => (/^[=+\-@]/.test(value) ? "'" + value : value);

function responsesCsv(db) {
  const data = db.results();
  const questions = data.questions.filter((q) => !q.hidden);
  const headers = questions.map(
    (q, i) => `${i + 1}. ${q.tag || q.title}` + (q.group ? ` [${q.group}]` : q.kind === "warmup" ? " [warm-up]" : ""),
  );
  let out = csvRow(["Student", "Joined (UTC)", ...headers.map(csvCell)]);
  for (const person of data.grid) {
    const joined = person.joined.slice(0, 19).replace("T", " ");
    out += csvRow([person.n, joined, ...questions.map((q) => person.answers[q.id] ?? "")]);
  }
  const stamp = new Date().toISOString().slice(0, 10);
  // The BOM tells Excel the file is UTF-8.
  return respond("﻿" + out, 200, "text/csv; charset=utf-8", {
    "Content-Disposition": `attachment; filename="is-this-hacking-answers-${stamp}.csv"`,
  });
}

function questionsFile(db) {
  const fields = ["id", "kind", "group", "tag", "title", "body", "extra", "notes", "case_name", "event", "legal_question",
    "outcome", "open_questions", "cite", "verdict", "link", "hidden"];
  const items = db.listQuestions(true).map((q) => Object.fromEntries(fields.map((f) => [f, q[f]])));
  return respond(JSON.stringify({ questions: items }, null, 2) + "\n", 200, "application/json", {
    "Content-Disposition": 'attachment; filename="questions.json"',
  });
}

// The version of this deploy, on the stylesheet and script addresses, so a phone that kept
// the page open loads the new ones instead of stale copies.
function assetVersion(env) {
  const id = String(env.CF_VERSION_METADATA?.id || "").replace(/[^0-9a-f]/gi, "").toLowerCase();
  return id.slice(0, 10) || "dev";
}

// ---------------------------------------------------------------------------- a room

export class Room extends RoomBase {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = null;
  }

  db() {
    if (!this.store) this.store = new Store(this.ctx.storage);
    return this.store;
  }

  // The daily reset (public room) or a class session's expiry deleted every table.
  onReset() {
    this.store = null;
  }

  // Hosted copy: the page a download link from an out-of-date instructor page gets (see the
  // download routes below). `from`: the room the link names, "<code>.<generation>".
  async staleDownload(from, ctx, v, s) {
    const code = from.split(".")[0];
    const roomName = (c) => (c === PUBLIC_ROOM ? "the public copy" : `class session ${c}`);
    let why;
    if (code === ctx.code && ctx.isPublic) {
      why = "The public copy was emptied (it is emptied every day) after the instructor page with this link was opened.";
    } else if (code !== ctx.code && code !== PUBLIC_ROOM && !CODE_RE.test(code)) {
      // Not a room's name (an edited link, say), so it isn't repeated on the page.
      why = `This link is for another room, not ${roomName(ctx.code)}, which this browser is in.`;
    } else {
      let ended = code === ctx.code;
      if (!ended && CODE_RE.test(code)) {
        const res = await roomStub(this.env, code).fetch("https://room/__room/exists", { headers: { "X-Room-Code": code } });
        ended = res.status === 404;
      }
      why = ended
        ? `Class session ${code} has ended: its instructor deleted it, or nobody used it for a year.`
        : `The instructor page with this link belongs to ${roomName(code)}. Since it was opened, this browser has moved to ${roomName(ctx.code)}, maybe in another tab.`;
    }
    return errorPage({
      v,
      s,
      heading: "This page is out of date",
      message: `${why} Nothing was downloaded.`,
      link: { href: INSTRUCTOR_PATH, text: `Open the instructor page of ${roomName(ctx.code)}` },
    });
  }

  async handle(request, ctx) {
    const url = new URL(request.url);
    try {
      const res = await this.route(request, ctx, url);
      return request.method === "HEAD" ? new Response(null, res) : res;
    } catch (err) {
      if (err instanceof TooLarge) {
        return json({ error: "too_large", message: "That is more than the site accepts in one request." }, 413);
      }
      if (url.pathname.startsWith("/api/")) {
        return json({ error: "server", message: "Something went wrong on the server. Try again." }, 500);
      }
      let s = DEFAULT_SETTINGS;
      try {
        s = this.db().settings();
      } catch {
        // an error page still renders when the database is unreadable
      }
      return html(errorPage({ v: assetVersion(this.env), s, heading: "Something went wrong", message: "Reload the page to try again." }), 500);
    }
  }

  async route(request, ctx, url) {
    const path = url.pathname;
    const method = request.method === "HEAD" ? "GET" : request.method;
    const v = assetVersion(this.env);

    // Every change goes through fetch() with this header. A form on another site can't
    // add it, so it can't make changes with a visitor's cookies.
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && path.startsWith("/api/")) {
      if (request.headers.get("X-Requested-With") !== "hq") {
        return json({ error: "bad_request", message: "This request is missing a header the site needs." }, 400);
      }
    }

    // Test-only: run the room's alarm (the daily reset; with ?expire=1, a class session's
    // expiry a year after last use). Only under `wrangler dev --var DEV:1`.
    if (path === "/__dev/alarm" && this.env.DEV === "1") {
      await this.alarmForTest({ expire: url.searchParams.get("expire") === "1" && !ctx.isPublic });
      return json({ ok: true, room: ctx.code, deleted: !this.meta });
    }

    // The instructor view: whoever started the class session, or anyone in the public room.
    const teaches = ctx.isPublic || ctx.isInstructor;
    // Answers given while the instructor is looking are previews and aren't counted. In the
    // public room anyone may be looking, so every answer there counts.
    const preview = ctx.isInstructor && !ctx.isPublic;
    const pidName = ctx.isPublic ? PID_COOKIE : `${PID_COOKIE}_${ctx.code}`;
    const pidCookie = (id) => setCookie(pidName, id, PID_AGE);
    const savedPid = parseCookies(request)[pidName] || "";
    const isNewPid = !PID_RE.test(savedPid);
    const participantId = isNewPid ? newParticipantId() : savedPid;
    const signedOut = () =>
      json({ error: "signed_out", message: "Only the person who started this class session can do that." }, 401);
    // Hosted copy: this room and its generation (when it was created), as the session bar names
    // them, "<code>.<generation>". The instructor page's download links carry it.
    const roomTag = `${ctx.code}.${this.meta.created}`;

    // Everything that waits happens here, before the room's data is read, so the rest of
    // the request runs in one go and sees one moment's data.
    const body = ["POST", "PUT", "PATCH", "DELETE"].includes(method) ? await readJson(request) : null;
    const seed = (path === "/" || path === "/api/student") && method === "GET" ? await orderSeed(participantId) : null;
    const db = this.db();

    const only = (methods) => (methods.includes(method) ? null : notAllowed(methods.includes("GET") ? [...methods, "HEAD"] : methods));
    let answerId = null;
    const m = path.match(/^\/api\/answers\/([^/]+)$/);
    if (m) {
      try {
        answerId = decodeURIComponent(m[1]);
      } catch {
        answerId = "";
      }
    }

    // --------------------------------------------------------------- students

    if (path === "/") {
      const no = only(["GET"]);
      if (no) return no;
      // The ID cookie is set here so the shuffled order is fixed from the first page load.
      // The student isn't counted until the page's script checks in (POST /api/session),
      // so link previews in Canvas or Slack don't count.
      const s = db.settings();
      const boot = {
        course: s.course,
        title: s.title,
        intro: s.intro,
        ...studentQuestions(db, s, seed),
        accepting: s.accepting === "1",
        shareResults: s.share_results === "1",
        // Hosted copy: the version of these questions (see studentVersion), and whether this
        // request came with the participant cookie (see POST /api/session).
        qv: studentVersion(db),
        cookie: !isNewPid,
      };
      const questions = boot.questions;
      const words = s.title.split(/\s+/).filter(Boolean);
      const count = questions.length;
      const scenarios = questions.filter((q) => q.kind !== "warmup").length;
      const page = studentPage({
        v,
        s,
        boot,
        count,
        scenarios,
        warmups: count - scenarios,
        minutes: Math.max(1, Math.ceil((count * 12) / 60)),
        titleHead: words.slice(0, -1).join(" "),
        titleLast: words.length ? words[words.length - 1] : "",
      });
      return html(page, 200, isNewPid ? { "Set-Cookie": pidCookie(participantId) } : {});
    }

    if (path === "/api/results") {
      const no = only(["GET"]);
      if (no) return no;
      // The class's totals, for students, once the instructor shares them. Hosted copy: also
      // whether answers are open and the questions' version, for a page left on its last screen.
      const s = db.settings();
      const status = { accepting: s.accepting === "1", qv: studentVersion(db) };
      if (s.share_results !== "1") return json({ shared: false, ...status });
      const data = db.results();
      const questions = data.questions.filter((q) => !q.hidden);
      return json({
        shared: true,
        ...status,
        groups: groupOrder(questions),
        questions: questions.map((q) => ({
          id: q.id,
          kind: q.kind,
          tag: q.tag,
          title: q.title,
          group: q.group,
          ...(data.counts[q.id] || { yes: 0, no: 0 }),
        })),
      });
    }

    if (path === "/api/student") {
      // Hosted copy: what an open student page checks now and then (when someone comes back to
      // it after a while, and every 30 seconds while answers are closed or there are no
      // questions): whether answers are open and, when the questions changed since the version
      // the page has (?qv=), the current ones in this student's order.
      const no = only(["GET"]);
      if (no) return no;
      const s = db.settings();
      const qv = studentVersion(db);
      const out = { accepting: s.accepting === "1", preview, qv };
      return json(url.searchParams.get("qv") === qv ? out : { ...out, ...studentQuestions(db, s, seed) });
    }

    if (path === "/api/session") {
      const no = only(["POST"]);
      if (no) return no;
      db.ensureParticipant(participantId, preview);
      // cookie: whether this request came with the participant cookie. The page has just set
      // it, so when its first check-in comes without one, the browser isn't keeping the poll's
      // cookies (Safari in another site's frame, say), and the page says answers can't be saved.
      return json(
        { answers: db.answersFor(participantId), preview, accepting: db.settings().accepting === "1", qv: studentVersion(db), cookie: !isNewPid },
        200,
        { "Set-Cookie": pidCookie(participantId) },
      );
    }

    if (answerId !== null) {
      const no = only(["PUT"]);
      if (no) return no;
      if (isNewPid) return json({ error: "no_session", message: "Reload the page to keep answering." }, 401);
      // Hosted copy: the replies say whether answers are open and which version of the questions
      // is current, so a page left open learns what changed.
      const qv = studentVersion(db);
      if (db.settings().accepting !== "1") return json({ error: "closed", message: "Answers are closed.", accepting: false, qv }, 403);
      if (!isDict(body) || !["yes", "no", null].includes(body.answer ?? null)) {
        return json({ error: "bad_request", message: "Answer yes or no." }, 400);
      }
      if (!QID_RE.test(answerId) || !db.isVisibleQuestion(answerId)) {
        return json({ error: "not_found", message: "That question was removed.", accepting: true, qv }, 404);
      }
      db.setAnswer(savedPid, answerId, body.answer ?? null, preview);
      return json({ ok: true, accepting: true, qv });
    }

    if (path === "/api/answers") {
      // A student's Start over: clears their own answers, and only theirs.
      const no = only(["DELETE"]);
      if (no) return no;
      if (isNewPid) return json({ error: "no_session", message: "Reload the page and try again." }, 401);
      if (db.settings().accepting !== "1") {
        return json({ error: "closed", message: "Answers are closed, so they can’t be cleared now.", accepting: false, qv: studentVersion(db) }, 403);
      }
      const cleared = db.clearAnswersFor(savedPid);
      return json({ ok: true, cleared, accepting: true, qv: studentVersion(db) });
    }

    // ------------------------------------------------------------- instructor

    if (path === "/instructor") {
      const no = only(["GET"]);
      if (no) return no;
      const s = db.settings();
      if (!teaches) return html(notYoursPage({ v, s }), 403);
      const bootJson = `{"student_url":${JSON.stringify(ctx.studentUrl)},"themes":${JSON.stringify(THEMES)},"data":${resultsPayload(db)}}`;
      return html(instructorPage({ v, s, bootJson, isPublic: ctx.isPublic, room: roomTag }));
    }

    // There is no password to sign in or out with. These keep old links and bookmarks working.
    if (path === "/instructor/login") {
      const no = only(["GET", "POST"]);
      return no || redirect(INSTRUCTOR_PATH);
    }
    if (path === "/instructor/logout") {
      const no = only(["GET", "POST"]);
      return no || redirect("/");
    }

    if (path === "/instructor/responses.csv" || path === "/instructor/questions.json") {
      const no = only(["GET"]);
      if (no) return no;
      // Hosted copy: the instructor page's download links name the room the page was opened in
      // (?room=<code>.<generation>). A link from a page left open after this browser moved to
      // another room, or after its room was emptied or deleted, would otherwise download another
      // room's answers under the same file name; it gets a page that says so instead.
      const from = url.searchParams.get("room");
      if (from !== null && from !== roomTag) return html(await this.staleDownload(from, ctx, v, db.settings()), 409);
      if (!teaches) return redirect(INSTRUCTOR_PATH);
      return path.endsWith(".csv") ? responsesCsv(db) : questionsFile(db);
    }

    if (path === "/api/instructor/results") {
      const no = only(["GET"]);
      if (no) return no;
      // Hosted copy: the dashboard asks for this every 3 seconds. Its requests go through the
      // session bar, which holds them while nobody is using the page and marks them (X-Room,
      // which serveRoom passes on as X-Room-Script). A refresh without the mark comes from a
      // dashboard opened before the bar did this, or one whose bar didn't load. Nothing would
      // pause that page, so it would refresh for as long as it stays open and visible. It is
      // refused instead: both this instructor.js and the one deployed before it stop refreshing on
      // a 401.
      if (request.headers.get("X-Room-Script") !== "1") {
        return json({ error: "old_page", message: "Part of this page didn’t load, so the results stopped updating. Reload the page." }, 401);
      }
      if (!teaches) return signedOut();
      return jsonText(resultsPayload(db));
    }

    if (path === "/api/instructor/questions") {
      const no = only(["PUT"]);
      if (no) return no;
      if (!teaches) return signedOut();
      return saveQuestions(db, body);
    }

    if (path === "/api/instructor/settings") {
      const no = only(["PUT"]);
      if (no) return no;
      if (!teaches) return signedOut();
      return saveSettings(db, body);
    }

    if (path === "/api/instructor/questions/reset") {
      // Swap the questions for the starting set in questions.json. Answers to questions
      // that are kept stay; answers to the others go with them.
      const no = only(["POST"]);
      if (no) return no;
      if (!teaches) return signedOut();
      if (!isDict(body) || body.confirm !== "reset") {
        return json({ error: "bad_request", message: "Confirm before replacing the questions." }, 400);
      }
      const removed = db.replaceQuestions(seedQuestions());
      return jsonText(`{"ok":true,"removed":${JSON.stringify([...removed].sort())},"data":${resultsPayload(db)}}`);
    }

    if (path === "/api/instructor/clear") {
      const no = only(["POST"]);
      if (no) return no;
      if (!teaches) return signedOut();
      if (!isDict(body) || body.confirm !== "clear") {
        return json({ error: "bad_request", message: "Confirm before clearing." }, 400);
      }
      db.clearResponses();
      return jsonText(`{"ok":true,"data":${resultsPayload(db)}}`);
    }

    if (path === "/healthz") {
      const no = only(["GET"]);
      if (no) return no;
      return json({ ok: true, questions: db.listQuestions().length });
    }

    if (path.startsWith("/api/")) return json({ error: "not_found", message: "Nothing here." }, 404);
    return html(errorPage({ v, s: db.settings(), heading: "Nothing here", message: "That page doesn’t exist." }), 404);
  }
}

// ------------------------------------------------------------------------- the worker

// The checks the pages repeat on a timer: the students' last screen (every 8 seconds once
// results are shared, 15 before), the student page while answers are closed (every 30
// seconds), and the instructor's dashboard (every 3 seconds). A classroom often shares one
// public IP address, and 60 students waiting on the last screen make about 450 checks a
// minute, so these count under their own key of PER_IP and never use up the budget that
// answers and page loads count against. The pages skip a refused check and try again at
// the usual time.
const POLL_PATHS = new Set(["/api/results", "/api/student", "/api/instructor/results"]);

async function limitPoll(request, env) {
  if (!env.PER_IP) return null;
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const { success } = await env.PER_IP.limit({ key: "poll:" + ip });
  if (success) return null;
  return new Response("Too many requests from this network. Wait a minute and try again.", {
    status: 429,
    headers: { "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" },
  });
}

// Reads a request's body here, up to MAX_BODY, so the room gets it whole: the room may then
// answer without reading it (a refused request, say), and a body sent without a
// Content-Length meets the same cap. Returns null when the body is too large.
async function withBodyRead(request) {
  if (request.method === "GET" || request.method === "HEAD" || !request.body) return request;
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
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  const headers = new Headers(request.headers);
  headers.delete("Transfer-Encoding");
  // "manual", as on the request the worker received: a redirect from the room (sign-in,
  // sign-out) goes back to the browser instead of being followed here.
  return new Request(request.url, { method: request.method, headers, body, redirect: "manual" });
}

export default {
  async fetch(request, env) {
    const poll = request.method === "GET" && POLL_PATHS.has(new URL(request.url).pathname);
    const limited = poll ? await limitPoll(request, env) : await limitRequest(request, env);
    if (limited) return limited;
    const forwarded = await withBodyRead(request);
    if (!forwarded) return new Response("Too large.", { status: 413 });
    const session = await sessionRoutes(forwarded, env, { instructorPath: INSTRUCTOR_PATH, appName: APP_NAME });
    if (session) return session;
    return serveRoom(forwarded, env, currentRoom(forwarded), {
      appName: APP_NAME,
      instructorPath: INSTRUCTOR_PATH,
      // On phones and tablets the student page has Back and Skip in the bottom corners, so the
      // bar sits between them there; on wider screens it stays at the left, beside the column.
      position: new URL(forwarded.url).pathname === "/" ? "narrow-center" : BAR_POSITION,
    });
  },
};
