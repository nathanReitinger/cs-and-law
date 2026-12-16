/* CS&Law: Flask in the browser, part 1 of 3 (service worker).

   A demo page (demos/<id>/) runs a real Flask app inside a Web Worker with
   Pyodide. The app's pages are shown in iframes whose URLs look like
       demos/<id>/live/<instance>/<persona>/<path>
   This service worker catches every request those iframes make (pages,
   form posts, fetch() calls, CSS, images) and hands it to the demo page,
   which asks Flask for the response. Nothing leaves the browser.

   <instance> keeps two open tabs of the same demo apart; <persona> gives
   each simulated person (a student's phone, the instructor) their own
   cookies. */
"use strict";

const BASE = new URL(self.registration.scope).pathname;        // e.g. /cs-and-law/demos/
const SITE = BASE.replace(/demos\/$/, "");                      // e.g. /cs-and-law/
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LIVE = new RegExp("^" + esc(BASE) + "([a-z0-9-]+)/live/([a-z0-9]+)/([a-z0-9-]+)(/.*)?$");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;              // CDNs and other sites: untouched
  const m = url.pathname.match(LIVE);
  if (m) {
    event.respondWith(route(req, m[1], m[2], m[3], m[4] || "/", url));
    return;
  }
  if (url.pathname.startsWith(SITE)) return;                    // the course site's own files
  // A root-absolute path such as /static/style.css or /api/feed. If a demo
  // frame asked for it, it belongs to that frame's app.
  if (!event.clientId) return;
  event.respondWith((async () => {
    const client = await self.clients.get(event.clientId);
    const cm = client && new URL(client.url).pathname.match(LIVE);
    if (!cm) return fetch(req);
    return route(req, cm[1], cm[2], cm[3], url.pathname, url);
  })());
});

async function route(req, demo, instance, persona, path, url) {
  const body = req.method === "GET" || req.method === "HEAD" ? null : await req.arrayBuffer();
  const headers = [];
  req.headers.forEach((v, k) => headers.push([k, v]));
  const msg = {
    type: "flaskbox-request", demo, instance, persona, path,
    method: req.method, query: url.search.slice(1), headers, body,
    navigate: req.mode === "navigate", origin: self.location.origin,
  };
  const hosts = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((c) => {
    const p = new URL(c.url).pathname;
    return p.startsWith(BASE + demo + "/") && !p.includes("/live/");
  });
  if (!hosts.length) return page(503, "This demo is not running", "The page that runs this demo was closed. Open the demo again from the Demo Lab.");
  const reply = await new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 90000);
    for (const host of hosts) {
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => { if (!done) { done = true; clearTimeout(timer); resolve(e.data); } };
      host.postMessage(msg, [ch.port2]);
    }
  });
  if (!reply) return page(504, "The demo did not answer", "Reload the demo page to restart it.");
  if (reply.redirect && req.mode === "navigate" && [301, 302, 303, 307, 308].includes(reply.status)) {
    return Response.redirect(reply.redirect, reply.status);
  }
  const noBody = req.method === "HEAD" || [101, 204, 205, 304].includes(reply.status);
  return new Response(noBody ? null : reply.body, { status: reply.status, headers: reply.headers });
}

function page(status, title, text) {
  const html = `<!doctype html><meta charset="utf-8"><title>${title}</title>
<body style="font:16px/1.5 Georgia,serif;background:#f3efe6;color:#16140f;padding:40px">
<p style="font:12px ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase">HTTP ${status}</p>
<h1 style="font-weight:400">${title}</h1><p>${text}</p></body>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
