// The hosted Group Python lab (lecture 6). The pages and routes are the Flask app's
// (app.py); each room, the public copy or one class session, is a Durable Object in
// room.js. Python runs in each visitor's browser (Pyodide); this server never runs code.
//
// Static files (/static/..., /_session/bar.js) are served by the assets binding and
// never reach this file.

import { sessionRoutes, currentRoom, serveRoom, parseCookies } from "../../_shared/rooms.js";

export { Room } from "./room.js";

const APP = { appName: "Python Lab", instructorPath: "/instructor" };
const MAX_BODY = 512 * 1024; // the same cap as rooms.js
const STUDENT_SYNC = /^\/api\/doc\/\d+$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // The app has no icon. An empty answer, which browsers keep for a day, rather than a 404
    // that shows up as an error in the console of every page.
    if (url.pathname === "/favicon.ico") {
      return new Response(null, { status: 204, headers: { "Cache-Control": "public, max-age=86400" } });
    }
    // Files the assets binding does not have. Answer here rather than wake a room.
    if (url.pathname.startsWith("/static/") || url.pathname.startsWith("/_session/") || url.pathname === "/robots.txt") {
      return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }

    const refused = await limit(request, env, url);
    if (refused) return refused;

    const session = await sessionRoutes(request, env, APP);
    if (session) return session;

    // Read the body here, up to the cap, so the room always gets a complete one.
    // redirect: "manual", so the room's redirects (and their cookies) reach the browser.
    let body = null;
    if (request.method !== "GET" && request.method !== "HEAD") {
      body = await readCapped(request);
      if (body === null) return tooLarge();
    }
    const headers = new Headers(request.headers);
    headers.delete("Content-Length");
    headers.delete("Transfer-Encoding");
    const forward = new Request(request.url, { method: request.method, headers, body, redirect: "manual" });
    return serveRoom(forward, env, currentRoom(request), { ...APP, position: "left" });
  },
};

function tooLarge() {
  return new Response("Too large.", { status: 413, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

async function readCapped(request) {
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

// rooms.js's limitRequest(), with one change. It counts every request from an address
// against one PER_IP bucket of 600 a minute. A classroom usually reaches the internet
// through one address, and with live editing each open lab page checks in every
// 2 seconds (30 a minute), so 20 students would use the whole bucket and page loads
// would start to fail. Here a student's live-editing requests and autosaves are counted
// per group instead (each group gets its own 600 a minute from that address); every other
// request is counted per address, as in rooms.js.
async function limit(request, env, url) {
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > MAX_BODY) return tooLarge();
  if (!env.PER_IP) return null;

  const ip = request.headers.get("CF-Connecting-IP") || "local";
  let key = ip;
  if (request.method === "POST") {
    const kind = STUDENT_SYNC.test(url.pathname) ? "doc" : url.pathname === "/api/save" ? "save" : null;
    if (kind) {
      // The group comes from a cookie the visitor controls, so all of an address's live-editing
      // requests and autosaves together also have a ceiling (SYNC_IP, 4,000 a minute, about 70
      // students typing); without it one address could send any number by changing the cookie.
      if (env.SYNC_IP && !(await env.SYNC_IP.limit({ key: ip })).success) return tooMany();
      const room = currentRoom(request);
      const group = (parseCookies(request)[`group_${room.code}`] || "").slice(0, 64);
      key = `${kind}|${ip}|${room.code}|${group}`;
    }
  }
  const { success } = await env.PER_IP.limit({ key });
  return success ? null : tooMany();
}

function tooMany() {
  return new Response("Too many requests from this network. Wait a minute and try again.", {
    status: 429,
    headers: { "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" },
  });
}
