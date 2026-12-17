// Class sessions for the course's hosted classroom apps (pizza poll, Group Python lab,
// Is it a hack?). Each app imports this file; Panopti does not use it, because every
// Panopti visitor already gets their own data.
//
// Everyone who opens one of these apps starts in the public room: a shared copy that
// empties itself once a day. An instructor who wants a copy for one class starts a class
// session. The app makes a five-character code, and students who open
// <site>/join/<code>, or scan its QR code, are put in that room. Each room is its own
// Durable Object, so one class never sees another's votes, answers, or code.
//
// The person who starts a session gets an instructor key in a cookie. Nothing else
// identifies anyone. A class session is deleted 30 days after it was last used.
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
// and optionally the rate limit bindings PER_IP and NEW_SESSIONS. Static files that the
// assets binding serves never reach the worker; copy _shared/public/_session/bar.js into
// the app's public/_session/ so the session bar is one of them.

import { DurableObject } from "cloudflare:workers";

export const PUBLIC_ROOM = "public";
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0, O, 1, I, or L
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
const KEY_RE = /^[0-9a-f]{32}$/;
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
export const CLASS_ROOM_TTL = 30 * DAY;
const PUBLIC_RESET_HOUR_UTC = 9; // 3 a.m. in Chicago in winter, 4 a.m. in summer
const COOKIE_AGE = 30 * 24 * 3600; // seconds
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
<p>You will be its instructor on this device. The session is deleted 30 days after it was last used.</p>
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
Sessions are deleted 30 days after they were last used.</p>
<p><a href="/">Open the public copy</a></p>`);
  }

  if (path === "/session/leave") {
    return redirect("/", [clearCookie("room"), clearCookie("rk")]);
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

// Forwards the request to the room's Durable Object, sends a visitor whose session has
// ended back to the public room, and adds the session bar to HTML pages.
export async function serveRoom(request, env, room, { appName = "", instructorPath = "/", position = "left", bar = true } = {}) {
  if (fromAnotherSite(request)) return refusedFromAnotherSite();
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const h of ["X-Room-Code", "X-Room-Key", "X-Client-IP", "X-Origin", "X-Init-Key"]) headers.delete(h);
  headers.set("X-Room-Code", room.code);
  if (room.key) headers.set("X-Room-Key", room.key);
  headers.set("X-Client-IP", request.headers.get("CF-Connecting-IP") || "");
  headers.set("X-Origin", url.origin);

  const res = await roomStub(env, room.code).fetch(new Request(request, { headers }));

  if (res.status === 410 && res.headers.get("X-Room-Gone") === "1") {
    const accept = request.headers.get("Accept") || "";
    if (request.method === "GET" && accept.includes("text/html")) {
      return redirect("/", [clearCookie("room"), clearCookie("rk")]);
    }
    const gone = new Response(JSON.stringify({ error: "This class session has ended." }), {
      status: 410,
      headers: { "Content-Type": "application/json" },
    });
    gone.headers.append("Set-Cookie", clearCookie("room"));
    gone.headers.append("Set-Cookie", clearCookie("rk"));
    return gone;
  }

  if (res.webSocket) return res;
  const isInstructor = res.headers.get("X-Room-Instructor") === "1";
  const out = new Response(res.body, res);
  out.headers.delete("X-Room-Instructor");
  const type = out.headers.get("Content-Type") || "";
  if (!bar || !type.includes("text/html") || request.method !== "GET") return out;

  const data = {
    room: room.isPublic ? "" : room.code,
    join: room.isPublic ? "" : `${url.origin}/join/${room.code}`,
    instructor: isInstructor ? "1" : "",
    "instructor-link": isInstructor && room.key ? `${url.origin}/session/instructor/${room.code}/${room.key}` : "",
    "instructor-path": instructorPath,
    app: appName,
    pos: position,
    course: COURSE_URL,
  };
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${escapeHtml(v)}"`).join(" ");
  const tag = `<script src="/_session/bar.js" defer ${attrs}></script>`;
  return new HTMLRewriter().on("body", { element(el) { el.append(tag, { html: true }); } }).transform(out);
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

    let isInstructor = false;
    if (isPublic) {
      await this.ensurePublic();
    } else {
      const meta = await this.getMeta();
      if (!meta) return new Response("This class session has ended.", { status: 410, headers: { "X-Room-Gone": "1" } });
      isInstructor = await this.checkKey(request.headers.get("X-Room-Key"));
      await this.touch();
    }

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
    const res = await this.handle(request, ctx);
    if (!isInstructor || res.webSocket) return res;
    const out = new Response(res.body, res);
    out.headers.set("X-Room-Instructor", "1");
    return out;
  }

  async checkKey(key) {
    const meta = await this.getMeta();
    if (!meta || !key || !KEY_RE.test(key)) return false;
    return sameText(await sha256hex(key), meta.keyHash);
  }

  // The public room keeps a note of when it was made, so it knows when to empty itself.
  async ensurePublic() {
    if (await this.getMeta()) return;
    this.meta = { code: PUBLIC_ROOM, created: Date.now(), resetAt: nextPublicReset() };
    await this.ctx.storage.put("room-meta", this.meta);
    await this.ctx.storage.setAlarm(this.meta.resetAt);
  }

  // Records use at most once an hour, so reading a page does not cost a write.
  async touch() {
    const now = Date.now();
    if (this.meta && now - (this.meta.lastActive || 0) > HOUR) {
      this.meta.lastActive = now;
      await this.ctx.storage.put("room-meta", this.meta);
    }
  }

  async alarm() {
    const meta = await this.getMeta();
    const now = Date.now();
    if (meta && meta.code !== PUBLIC_ROOM && now - (meta.lastActive || meta.created) < CLASS_ROOM_TTL) {
      await this.ctx.storage.setAlarm((meta.lastActive || meta.created) + CLASS_ROOM_TTL);
      return;
    }
    // The public room's daily reset, or a class session nobody has used for 30 days.
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.meta = undefined;
    if (typeof this.onReset === "function") this.onReset();
  }

  // Apps override this.
  async handle() {
    return new Response("Not found", { status: 404 });
  }
}
