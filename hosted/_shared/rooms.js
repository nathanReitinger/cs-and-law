// Class sessions for the course's hosted classroom apps (pizza poll, Group Python lab,
// Is it a hack?). Each app imports this file. Panopti does not use the class sessions,
// because every Panopti visitor already gets their own data, but it imports parseCookies,
// setCookie, clearCookie and escapeHtml.
//
// Everyone who opens one of these apps starts in the public room: a shared copy that
// empties itself once a day. An instructor who wants a copy for one class starts a class
// session. The app makes a five-character code, and students who open
// <site>/join/<code>, or scan its QR code, are put in that room. Each room is its own
// Durable Object, so one class never sees another's votes, answers, or code.
//
// The person who starts a session gets an instructor key in a cookie. Nothing else
// identifies anyone. A class session is deleted a year after it was last used, or at once
// when its instructor deletes it.
//
// Pages stay in the room they were opened in. The session bar (public/_session/bar.js) sends
// the room each page was opened in, and the room's generation (when it was created), with
// every request the page makes. If this browser has since moved to another room in another
// tab, or the room was emptied or deleted, the request is refused with 409 or 410 and the
// page shows a notice instead of writing into the wrong room.
//
// Use from an app's worker:
//
//   import { sessionRoutes, currentRoom, serveRoom, limitRequest, RoomBase } from "../../_shared/rooms.js";
//
//   export class Room extends RoomBase {
//     // ctx: { code, isPublic, isInstructor, origin, joinUrl, studentUrl, ip }
//     async handle(request, ctx) { ... return a Response ... }
//     onReset() { ... the room's storage, SQL tables included, was just deleted: drop
//                 in-memory caches and recreate tables on the next request ... }
//   }
//
//   export default {
//     async fetch(request, env) {
//       const limited = await limitRequest(request, env);
//       if (limited) return limited;
//       const session = await sessionRoutes(request, env, { instructorPath: "/instructor" });
//       if (session) return session;
//       return serveRoom(request, env, currentRoom(request), { appName: "Pizza poll", instructorPath: "/" });
//     },
//   };
//
// wrangler.jsonc needs: a Durable Object binding ROOM -> class Room (in new_sqlite_classes),
// a compatibility date of 2026-02-24 or later (so deleteAll() also deletes the alarm), and
// optionally the rate limit bindings PER_IP and NEW_SESSIONS. Static files that the assets
// binding serves never reach the worker; copy _shared/public/_session/bar.js and qr.js into
// the app's public/_session/ so the session bar is one of them.

import { DurableObject } from "cloudflare:workers";

export const PUBLIC_ROOM = "public";
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0, O, 1, I, or L
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
const KEY_RE = /^[0-9a-f]{32}$/;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const CLASS_ROOM_TTL = 365 * DAY;
export const LIFETIME_TEXT = "a year after it was last used";
const PUBLIC_RESET_HOUR_UTC = 9; // 3 a.m. in Chicago in winter, 4 a.m. in summer
const OVERDUE = 5 * MINUTE; // a daily reset this late means its alarm was lost: reset on the next visit
const COOKIE_AGE = 365 * 24 * 3600; // seconds; renewed on every page load in a class session
const MAX_BODY = 512 * 1024;
export const COURSE_URL = "https://nathanreitinger.github.io/cs-and-law/";

// --- small helpers --------------------------------------------------------------------

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function randomCode() {
  // 248 is the largest multiple of 31 below 256, so every character is equally likely.
  let out = "";
  while (out.length < 5) {
    for (const b of crypto.getRandomValues(new Uint8Array(8))) {
      if (b < 248 && out.length < 5) out += CODE_CHARS[b % 31];
    }
  }
  return out;
}

function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function parseCookies(request) {
  const out = {};
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // ignore a cookie that is not valid percent-encoding
    }
  }
  return out;
}

// Cookies are SameSite=None and Partitioned so the apps also work inside the course
// site's frames (Chrome, Edge, and Firefox keep partitioned cookies in frames).
export function setCookie(name, value, maxAgeSeconds = COOKIE_AGE, { httpOnly = true } = {}) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; Secure;${httpOnly ? " HttpOnly;" : ""} SameSite=None; Partitioned`;
}

export function clearCookie(name) {
  return `${name}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=None; Partitioned`;
}

function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 303, headers });
}

export function htmlPage(status, title, bodyHtml) {
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fffaf2;color:#1a1714;
font:16px/1.55 ui-monospace,"JetBrains Mono",Menlo,Consolas,monospace}
main{max-width:34rem;padding:2rem 1.5rem}h1{font-size:1.3rem;margin:0 0 .75rem}
a,button{color:#1a1714}button{font:inherit;padding:.55rem 1rem;border:2px solid #1a1714;border-radius:10px;
background:#c8875a;cursor:pointer}p{margin:.6rem 0}
@media (prefers-color-scheme:dark){body{background:#1a1714;color:#fffaf2}a{color:#fffaf2}}
</style></head><body><main><h1>${escapeHtml(title)}</h1>${bodyHtml}</main></body></html>`;
  return new Response(page, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export function roomStub(env, code) {
  return env.ROOM.get(env.ROOM.idFromName("room:" + code));
}

// --- which room a request belongs to --------------------------------------------------

export function currentRoom(request) {
  const cookies = parseCookies(request);
  const code = CODE_RE.test(cookies.room || "") ? cookies.room : PUBLIC_ROOM;
  let key = null;
  if (code !== PUBLIC_ROOM && cookies.rk) {
    const [keyCode, k] = cookies.rk.split(".");
    if (keyCode === code && KEY_RE.test(k || "")) key = k;
  }
  return { code, key, isPublic: code === PUBLIC_ROOM };
}

// --- rate limits ----------------------------------------------------------------------

// Students in one classroom usually share one public IP address, so this limit is high:
// it stops floods, not classes. Returns a Response when the request should be refused.
export async function limitRequest(request, env) {
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > MAX_BODY) return new Response("Too large.", { status: 413 });
  if (env.PER_IP) {
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const { success } = await env.PER_IP.limit({ key: ip });
    if (!success) {
      return new Response("Too many requests from this network. Wait a minute and try again.", {
        status: 429,
        headers: { "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }
  return null;
}

// --- session routes, handled by the worker before anything reaches a room ----------------

// /session/new                       start a class session (POST; GET shows a button)
// /join/<code> and /join?code=<code>  join one
// /session/leave                      go back to the public room
// /session/delete                     the instructor deletes the session (POST; GET asks first)
// /session/instructor/<code>/<key>    the instructor's link for a second device
// The session cookies are SameSite=None so the apps work inside the course site's frames, which
// also lets a form or script on any other site make the browser send them with a POST. Browsers
// put an Origin header on every POST, so a POST whose Origin is another site (or "null") is refused.
function fromAnotherSite(request) {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return false;
  const origin = request.headers.get("Origin");
  return origin !== null && origin !== new URL(request.url).origin;
}

function refusedFromAnotherSite() {
  return htmlPage(403, "Not accepted", `<p>This was sent from another website, so it was not accepted. Open this site and try again there.</p><p><a href="/">Open the site</a></p>`);
}

export async function sessionRoutes(request, env, { instructorPath = "/", appName = "this app" } = {}) {
  if (fromAnotherSite(request)) return refusedFromAnotherSite();
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/session/new") {
    if (request.method !== "POST") {
      return htmlPage(200, `Start a class session`, `
<p>A class session is a private copy of ${escapeHtml(appName)} for one class, with its own link and QR code for students.
Nothing from the public copy, or from any other class, appears in it.</p>
<p>You will be its instructor on this device. The session is deleted ${LIFETIME_TEXT}, or when you delete it.</p>
<form method="post" action="/session/new"><button type="submit">Start a class session</button></form>
<p><a href="/">Back</a></p>`);
    }
    if (env.NEW_SESSIONS) {
      const ip = request.headers.get("CF-Connecting-IP") || "local";
      const { success } = await env.NEW_SESSIONS.limit({ key: ip });
      if (!success) return htmlPage(429, "Too many new sessions", `<p>This network started several sessions in the last minute. Wait a minute and try again.</p><p><a href="/">Back</a></p>`);
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = randomCode();
      const key = randomKey();
      const res = await roomStub(env, code).fetch("https://room/__room/init", {
        method: "POST",
        headers: { "X-Room-Code": code, "X-Init-Key": key },
      });
      if (res.status === 201) {
        return redirect(instructorPath, [setCookie("room", code), setCookie("rk", `${code}.${key}`)]);
      }
    }
    return htmlPage(500, "Could not start a session", `<p>Try again in a moment.</p><p><a href="/">Back</a></p>`);
  }

  let joinCode = null;
  if (path === "/join") joinCode = url.searchParams.get("code") || "";
  else {
    const m = path.match(/^\/join\/([^/]+)$/);
    if (m) joinCode = m[1];
  }
  if (joinCode !== null) {
    const code = joinCode.trim().toUpperCase().replace(/[\s-]/g, "");
    const cookies = parseCookies(request);
    const keep = [];
    if (cookies.rk && !cookies.rk.startsWith(code + ".")) keep.push(clearCookie("rk"));
    if (CODE_RE.test(code)) {
      const res = await roomStub(env, code).fetch("https://room/__room/exists", { headers: { "X-Room-Code": code } });
      if (res.status === 200) return redirect("/", [setCookie("room", code), ...keep]);
    }
    return htmlPage(404, "No class session with that code", `
<p>There is no class session <b>${escapeHtml(code.slice(0, 12)) || "(blank)"}</b>. Check the code, or ask whoever shared it.
A session is deleted ${LIFETIME_TEXT}, or when its instructor deletes it.</p>
<p><a href="/">Open the public copy</a></p>`);
  }

  // A page left open in another tab may belong to a session this browser has since left. The
  // bar's Leave and Delete name their page's session (?code=<code>), and act only while it is
  // still this browser's session.
  const asked = url.searchParams.get("code");
  const notThisSession = (room, hint = "") => htmlPage(409, "This page is out of date", `
<p>${CODE_RE.test(asked || "") ? `That page belongs to class session ${asked}. ` : ""}Since it was opened, this browser has moved to ${roomName(room.code)}, maybe in another tab. Nothing was changed.</p>${hint}
<p><a href="/">Open ${roomName(room.code)}</a></p>`);

  if (path === "/session/leave") {
    const room = currentRoom(request);
    if (asked !== null && asked !== room.code && !room.isPublic) return notThisSession(room);
    return redirect("/", [clearCookie("room"), clearCookie("rk")]);
  }

  if (path === "/session/delete") {
    const room = currentRoom(request);
    // A delete must name its session; the bar and the page below always do.
    if ((asked !== null || request.method === "POST") && asked !== room.code) {
      return notThisSession(room, CODE_RE.test(asked || "") ? `<p>To delete class session ${asked}, open it with its instructor link first.</p>` : "");
    }
    if (room.isPublic || !room.key) {
      return htmlPage(403, "Only the session's instructor can delete it", `<p>This browser did not start the class session it is in. To delete a session, open it with its instructor link first.</p><p><a href="/">Back</a></p>`);
    }
    if (request.method !== "POST") {
      return htmlPage(200, `Delete class session ${room.code}?`, `
<p>Everything in the session is deleted at once, for everyone, and cannot be brought back. Students who still have it open see a notice that it has ended.</p>
<form method="post" action="/session/delete?code=${room.code}"><button type="submit">Delete session ${room.code}</button></form>
<p><a href="${escapeHtml(instructorPath)}">Keep it</a></p>`);
    }
    const res = await roomStub(env, room.code).fetch("https://room/__room/delete", {
      method: "POST",
      headers: { "X-Room-Code": room.code, "X-Room-Key": room.key },
    });
    if (res.status === 200 || res.status === 410) return redirect("/", [clearCookie("room"), clearCookie("rk")]);
    return htmlPage(403, "Not deleted", `<p>The instructor key did not match, so nothing was deleted.</p><p><a href="/">Back</a></p>`);
  }

  const m = path.match(/^\/session\/instructor\/([A-Z2-9]{5})\/([0-9a-f]{32})$/);
  if (m) {
    const [, code, key] = m;
    if (CODE_RE.test(code)) {
      const res = await roomStub(env, code).fetch("https://room/__room/check-key", {
        headers: { "X-Room-Code": code, "X-Room-Key": key },
      });
      if (res.status === 200) return redirect(instructorPath, [setCookie("room", code), setCookie("rk", `${code}.${key}`)]);
    }
    return htmlPage(404, "That instructor link does not work", `<p>The session may have ended, or the link was copied incompletely.</p><p><a href="/">Open the public copy</a></p>`);
  }

  return null;
}

// --- passing a request to its room ------------------------------------------------------

// Only a page load or a posted form gets an HTML page. A request from a page's script gets an
// answer the session bar can read, whatever its Accept header says: the bar marks those with
// X-Room (which serveRoom passes on to the room as X-Room-Script: 1), and browsers send them
// with a Sec-Fetch-Mode other than "navigate".
function wantsHtml(request) {
  if (request.headers.has("X-Room") || request.headers.get("X-Room-Script") === "1") return false;
  const mode = request.headers.get("Sec-Fetch-Mode");
  if (mode && mode !== "navigate") return false;
  return (request.headers.get("Accept") || "").includes("text/html");
}

function roomName(code) {
  return code === PUBLIC_ROOM ? "the public copy" : `class session ${code}`;
}

// The answer to a request from a page that belongs to another room than the one its request
// would reach: this browser moved to another room in another tab ("moved"), or the room was
// emptied and started again since the page was opened ("reset"). Nothing is done.
export function roomChanged(request, code, reason) {
  const now = roomName(code);
  const why = reason === "reset"
    ? (code === PUBLIC_ROOM ? "The public copy was emptied (it is emptied every day) after this page was opened." : `Class session ${code} was emptied after this page was opened.`)
    : `This page was opened in another room. Since then, this browser has moved to ${now}, maybe from another tab.`;
  if (wantsHtml(request)) {
    return htmlPage(409, "This page is out of date", `<p>${why} Nothing was saved.</p><p><a href="/">Open ${now}</a></p>`);
  }
  return new Response(JSON.stringify({ error: `${why} Nothing was saved. Reload the page.`, room: code === PUBLIC_ROOM ? "" : code, reason }), {
    status: 409,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Room-Changed": "1" },
  });
}

// The answer to a request from a page whose class session has ended (its instructor deleted
// it, or nobody used it for a year). `where`: the room this browser is in now. `cookies`:
// Set-Cookie values to send with it.
function sessionEnded(request, where, cookies = []) {
  let gone;
  if (wantsHtml(request)) {
    gone = htmlPage(410, "This class session has ended", `<p>Its instructor deleted it, or nobody used it for a year. Nothing was saved.</p><p><a href="/">Open ${roomName(where)}</a></p>`);
  } else {
    gone = new Response(JSON.stringify({ error: "This class session has ended. Nothing was saved." }), {
      status: 410,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Room-Gone": "1" },
    });
  }
  for (const c of cookies) gone.headers.append("Set-Cookie", c);
  return gone;
}

// Forwards the request to the room's Durable Object, sends a visitor whose session has
// ended back to the public room, renews the session cookies, and adds the session bar to
// HTML pages.
export async function serveRoom(request, env, room, { appName = "", instructorPath = "/", position = "left", bar = true } = {}) {
  if (fromAnotherSite(request)) return refusedFromAnotherSite();
  const url = new URL(request.url);
  // The rooms' own routes are for the worker, never for a visitor.
  if (url.pathname.startsWith("/__room/")) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  // Which room the page that sent this was opened in: "<code>.<generation>", from the session
  // bar (an X-Room header, or __room in the address of a beacon or a posted form). The bar puts
  // __room only on posts; in the address of a GET it is a reused link (a reload of the page a
  // form post returned, say), so it is removed and not checked.
  const opened = request.headers.get("X-Room") ?? (request.method === "POST" ? url.searchParams.get("__room") : null);
  const stripped = url.searchParams.has("__room");
  if (stripped) url.searchParams.delete("__room");
  let openedGen = "";
  if (opened !== null) {
    const [openedCode, gen = ""] = opened.split(".");
    if (openedCode !== room.code) {
      // The page's class session may have ended, and another tab of this browser already cleared
      // its cookies, rather than this browser having moved on. One check; the page then stops.
      if (CODE_RE.test(openedCode)) {
        const exists = await roomStub(env, openedCode).fetch("https://room/__room/exists", { headers: { "X-Room-Code": openedCode } });
        if (exists.status === 404) return sessionEnded(request, room.code);
      }
      return roomChanged(request, room.code, "moved");
    }
    openedGen = /^\d{1,16}$/.test(gen) ? gen : "";
  }

  const headers = new Headers(request.headers);
  for (const h of ["X-Room", "X-Room-Gen", "X-Room-Script", "X-Room-Code", "X-Room-Key", "X-Client-IP", "X-Origin", "X-Init-Key"]) headers.delete(h);
  if (request.headers.has("X-Room")) headers.set("X-Room-Script", "1");
  headers.set("X-Room-Code", room.code);
  if (room.key) headers.set("X-Room-Key", room.key);
  if (openedGen) headers.set("X-Room-Gen", openedGen);
  headers.set("X-Client-IP", request.headers.get("CF-Connecting-IP") || "");
  headers.set("X-Origin", url.origin);

  const forward = stripped ? new Request(url.toString(), new Request(request, { headers })) : new Request(request, { headers });
  const res = await roomStub(env, room.code).fetch(forward);

  if (res.status === 410 && res.headers.get("X-Room-Gone") === "1") {
    const clear = [clearCookie("room"), clearCookie("rk")];
    if (wantsHtml(request) && request.method === "GET") return redirect("/", clear);
    return sessionEnded(request, PUBLIC_ROOM, clear);
  }

  if (res.webSocket) return res;
  const isInstructor = res.headers.get("X-Room-Instructor") === "1";
  const gen = res.headers.get("X-Room-Gen") || "";
  const out = new Response(res.body, res);
  out.headers.delete("X-Room-Instructor");
  out.headers.delete("X-Room-Gen");
  const type = out.headers.get("Content-Type") || "";
  const isPage = type.includes("text/html") && request.method === "GET" && wantsHtml(request);
  // Each page load in a class session renews its cookies, so they last a year from last use.
  if (isPage && !room.isPublic && out.status < 300) {
    out.headers.append("Set-Cookie", setCookie("room", room.code));
    if (isInstructor && room.key) out.headers.append("Set-Cookie", setCookie("rk", `${room.code}.${room.key}`));
  }
  if (!bar || !isPage) return out;

  const data = {
    room: room.isPublic ? "" : room.code,
    gen,
    join: room.isPublic ? "" : `${url.origin}/join/${room.code}`,
    instructor: isInstructor ? "1" : "",
    "instructor-link": isInstructor && room.key ? `${url.origin}/session/instructor/${room.code}/${room.key}` : "",
    "instructor-path": instructorPath,
    app: appName,
    pos: position,
    course: COURSE_URL,
  };
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${escapeHtml(v)}"`).join(" ");
  // At the end of <head>, so it runs before every script in <body> and their requests go through
  // it. (A script inside <head> would run before it, unguarded; none of the apps has one that
  // sends requests.)
  const tag = `<script src="/_session/bar.js" ${attrs}></script>`;
  let placed = false;
  return new HTMLRewriter()
    .on("head", { element(el) { el.append(tag, { html: true }); placed = true; } })
    .on("body", { element(el) { if (!placed) { el.append(tag, { html: true }); placed = true; } } })
    .transform(out);
}

// --- the Durable Object side ------------------------------------------------------------

function nextPublicReset(now = Date.now()) {
  const d = new Date(now);
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), PUBLIC_RESET_HOUR_UTC);
  return t > now + 60 * 1000 ? t : t + DAY;
}

export class RoomBase extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.meta = undefined; // undefined: not loaded yet; null: no such class session
    this.wipes = 0; // how many times wipe() has run in this instance
    this.testWipes = 0; // how many of those alarmForTest() caused, on purpose
  }

  async getMeta() {
    if (this.meta === undefined) this.meta = (await this.ctx.storage.get("room-meta")) ?? null;
    return this.meta;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const code = request.headers.get("X-Room-Code") || PUBLIC_ROOM;
    const isPublic = code === PUBLIC_ROOM;

    if (url.pathname === "/__room/init") {
      if (isPublic || (await this.getMeta())) return new Response("exists", { status: 409 });
      const now = Date.now();
      this.meta = { code, keyHash: await sha256hex(request.headers.get("X-Init-Key") || ""), created: now, lastActive: now };
      await this.ctx.storage.put("room-meta", this.meta);
      await this.ctx.storage.setAlarm(now + CLASS_ROOM_TTL);
      return new Response("created", { status: 201 });
    }
    if (url.pathname === "/__room/exists") {
      return new Response(null, { status: isPublic || (await this.getMeta()) ? 200 : 404 });
    }
    if (url.pathname === "/__room/check-key") {
      const ok = !isPublic && (await this.checkKey(request.headers.get("X-Room-Key")));
      return new Response(null, { status: ok ? 200 : 404 });
    }
    if (url.pathname === "/__room/delete") {
      if (isPublic || request.method !== "POST") return new Response(null, { status: 405 });
      if (!(await this.getMeta())) return new Response(null, { status: 410 });
      if (!(await this.checkKey(request.headers.get("X-Room-Key")))) return new Response(null, { status: 403 });
      await this.wipe();
      return new Response(null, { status: 200 });
    }

    let isInstructor = false;
    if (isPublic) {
      await this.ensurePublic();
    } else {
      const meta = await this.getMeta();
      if (!meta) return new Response("This class session has ended.", { status: 410, headers: { "X-Room-Gone": "1", "Cache-Control": "no-store" } });
      isInstructor = await this.checkKey(request.headers.get("X-Room-Key"));
      await this.touch();
    }
    // A page opened before this room was last emptied must not write into the new one.
    const gen = String(this.meta.created);
    const openedGen = request.headers.get("X-Room-Gen");
    if (openedGen && openedGen !== gen) return roomChanged(request, code, "reset");

    const origin = request.headers.get("X-Origin") || url.origin;
    const joinUrl = isPublic ? null : `${origin}/join/${code}`;
    const ctx = {
      code,
      isPublic,
      isInstructor,
      origin,
      joinUrl,
      studentUrl: joinUrl || `${origin}/`,
      ip: request.headers.get("X-Client-IP") || "",
    };
    const wipes = this.wipes - this.testWipes;
    const res = await this.handle(request, ctx);
    if (res.webSocket) return res;
    if (this.wipes - this.testWipes !== wipes) {
      // The room was emptied or deleted while this request was handled (it waited for its body,
      // say), so what it wrote went into storage that no longer belongs to it. A class session's
      // storage is deleted again. The public copy's is too, unless another request has already
      // started the new day's copy; then the stray write stays in it.
      if (!isPublic || this.meta === undefined) await this.wipe();
      if (isPublic) return roomChanged(request, code, "reset");
      return new Response("This class session has ended.", { status: 410, headers: { "X-Room-Gone": "1", "Cache-Control": "no-store" } });
    }
    const isHtml = (res.headers.get("Content-Type") || "").includes("text/html");
    if (!isInstructor && !isHtml) return res;
    const out = new Response(res.body, res);
    if (isInstructor) out.headers.set("X-Room-Instructor", "1");
    if (isHtml) out.headers.set("X-Room-Gen", gen);
    return out;
  }

  async checkKey(key) {
    const meta = await this.getMeta();
    if (!meta || !key || !KEY_RE.test(key)) return false;
    return sameText(await sha256hex(key), meta.keyHash);
  }

  // The public room keeps a note of when it was made, so it knows when to empty itself. If
  // the daily reset is overdue (its alarm was lost), the room empties itself now instead.
  async ensurePublic() {
    const meta = await this.getMeta();
    const now = Date.now();
    if (meta && now < meta.resetAt + OVERDUE) {
      if (!this.alarmChecked) {
        this.alarmChecked = true;
        if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(meta.resetAt);
      }
      return;
    }
    if (meta) await this.wipe();
    this.meta = { code: PUBLIC_ROOM, created: now, resetAt: nextPublicReset(now) };
    await this.ctx.storage.put("room-meta", this.meta);
    await this.ctx.storage.setAlarm(this.meta.resetAt);
    this.alarmChecked = true;
  }

  // Records use at most once an hour, so reading a page does not cost a write. Each time, it
  // also makes sure the session's deletion alarm still exists.
  async touch() {
    const now = Date.now();
    if (this.meta && now - (this.meta.lastActive || 0) > HOUR) {
      this.meta.lastActive = now;
      await this.ctx.storage.put("room-meta", this.meta);
      if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(now + CLASS_ROOM_TTL);
    }
  }

  async alarm() {
    const meta = await this.getMeta();
    const now = Date.now();
    if (meta && meta.code === PUBLIC_ROOM && now < meta.resetAt - MINUTE) {
      await this.ctx.storage.setAlarm(meta.resetAt); // early or out of date: wait for the reset
      return;
    }
    if (meta && meta.code !== PUBLIC_ROOM && now - (meta.lastActive || meta.created) < CLASS_ROOM_TTL) {
      await this.ctx.storage.setAlarm((meta.lastActive || meta.created) + CLASS_ROOM_TTL);
      return;
    }
    // The public room's daily reset, or a class session nobody has used for a year.
    await this.wipe();
  }

  // Deletes everything the room stores. On compatibility dates from 2026-02-24, deleteAll()
  // also deletes the alarm. (Calling deleteAlarm() inside alarm() would stop a failed alarm
  // from being retried.)
  async wipe() {
    this.wipes++;
    await this.ctx.storage.deleteAll();
    this.meta = undefined;
    this.alarmChecked = false;
    if (typeof this.onReset === "function") this.onReset();
  }

  // For local tests only (wrangler dev --var DEV:1): runs the alarm as if it were due now.
  // For the public room that is the daily reset; for a class session, expire: true makes it
  // count as unused for a year, so it is deleted.
  async alarmForTest({ expire = false } = {}) {
    const before = this.wipes;
    const meta = await this.getMeta();
    if (meta && meta.code === PUBLIC_ROOM) meta.resetAt = 0;
    else if (meta && expire) meta.created = meta.lastActive = 0;
    await this.alarm();
    this.testWipes += this.wipes - before; // the request that asked for this is not refused for it
  }

  // Apps override this.
  async handle() {
    return new Response("Not found", { status: 404 });
  }
}
