// Panopti, the privacy demo from lecture 5 (a Flask app in class), hosted on Cloudflare.
// Same routes and pages as the Flask app; see README.md for what changed and why.
//
// Each visitor is a Durable Object (class Visitor, src/visitor.js), named by a random id in a
// cookie. There are no class sessions and nothing is shared between visitors: a visitor with
// no id is a stranger, and gets a new id and an empty profile.
//
// The worker:
//   - serves the page to a stranger itself, without creating anything;
//   - finds the visitor's object from the cookie, or from the X-Panopti-Visitor header that
//     the page adds to all its own requests (it stands in for the cookie where a browser blocks
//     the cookie in a frame);
//   - passes the object the request plus the visitor's IP address and Cloudflare's lookup of
//     it (city, region, country, timezone, coordinates, network), which stand in for what
//     the class version read from the request;
//   - limits request rates, refuses cross-site POSTs, sets the cookie again with every
//     response, and clears it after erasure;
//   - drops a batch of what a page collected when it carries the id of a visitor that was
//     erased, or of a visitor other than the one the cookie names now.
//
// Static files (/static/..., and the 44 token pictures at /art/<id>.svg) are served from
// public/ without running the worker.

import { clearCookie, parseCookies, setCookie } from "../../_shared/rooms.js";
import { Visitor } from "./visitor.js";
import { indexPage, policyPage } from "./pages.js";
import { DEFAULT_CONSENT } from "./store.js";
import catalog from "./catalog.json";

export { Visitor };

const COOKIE = "panopti_visitor";
// The visitor's data is deleted 7 days after their last request. The cookie is set again with
// every response, so it lasts as long as the data it points to.
const COOKIE_AGE = 7 * 86400;
const ID_RE = /^[0-9a-f]{32}$/;
const MAX_BODY = 512 * 1024;

const STRANGER_STATE = { version: 1, restricted: false, automated_stopped: false, objected: false,
  withdrawn: false, erased: false, wallet: null, consent: DEFAULT_CONSENT };

// The Flask app's routes and their methods.
const GET_ROUTES = new Set(["/", "/api/state", "/api/feed", "/api/rights/erase/plan", "/api/rights/export.json",
  "/api/rights/sar.pdf", "/api/rights/sar.json", "/api/rights/informed", "/api/ad", "/api/rewards", "/privacy",
  "/terms", "/api/partners", "/api/db"]);
const POST_ROUTES = new Set(["/api/device", "/api/observe", "/api/track", "/api/version", "/api/reset",
  "/api/consent", "/api/cart", "/api/checkout/field", "/api/wallet", "/api/order", "/api/rights/restrict",
  "/api/rights/automated", "/api/rights/object", "/api/rights/withdraw", "/api/rights/rectify",
  "/api/rights/erase/step", "/api/ad/click", "/api/rewards/redeem"]);

function routeMethods(path) {
  if (GET_ROUTES.has(path) || /^\/api\/token\/[^/]+$/.test(path) || /^\/art\/[^/]+\.svg$/.test(path)) return "GET";
  if (POST_ROUTES.has(path)) return "POST";
  return null;
}

function errorPage(code, name, description, headers = {}) {
  return new Response(`<!doctype html>
<html lang=en>
<title>${code} ${name}</title>
<h1>${name}</h1>
<p>${description}</p>
`, { status: code, headers: { "Content-Type": "text/html; charset=utf-8", ...headers } });
}
const notFound = () => errorPage(404, "Not Found",
  "The requested URL was not found on the server. If you entered the URL manually please check your spelling and try again.");

function tooMany(api) {
  const msg = "Too many requests. Wait a minute and try again.";
  return api
    ? new Response(JSON.stringify({ error: msg }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60" } })
    : new Response(msg, { status: 429, headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "60" } });
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Read a request body, giving up past MAX_BODY.
async function readBody(request) {
  if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const buf = new Uint8Array(size);
  let off = 0;
  for (const p of parts) {
    buf.set(p, off);
    off += p.byteLength;
  }
  return new TextDecoder().decode(buf);
}

const html = (body, headers = {}) =>
  new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...headers } });

// The answer to a batch (/api/observe, /api/track) that is not stored. `started: null` tells the
// page that the session it was sending to has ended (observer.js passes it to PanoptiSessionCheck
// in panopti.js): the page drops what it holds and reloads, instead of sending it with its next
// batch. The empty X-Panopti-Visitor makes the page forget the id it kept.
function droppedBatch(clearTheCookie) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store", "X-Panopti-Visitor": "" });
  if (clearTheCookie) headers.append("Set-Cookie", clearCookie(COOKIE));
  return new Response(JSON.stringify({ dropped: true, started: null }), { headers });
}
const isBatch = (path) => path === "/api/observe" || path === "/api/track";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method === "HEAD" ? "GET" : request.method;
    const isApi = path.startsWith("/api/");

    // The class app had no icon, so browsers logged a 404 for it on every page.
    if (path === "/favicon.ico") return new Response(null, { status: 204, headers: { "Cache-Control": "public, max-age=86400" } });

    const cookieId = parseCookies(request)[COOKIE];
    const headerId = request.headers.get("X-Panopti-Visitor");
    const fromCookie = ID_RE.test(cookieId || "") ? cookieId : null;
    const fromHeader = ID_RE.test(headerId || "") ? headerId : null;
    let id = fromCookie || fromHeader;

    // Test-only routes, for `wrangler dev --var DEV:1`.
    if (path.startsWith("/__dev/")) {
      if (env.DEV !== "1") return notFound();
      const devId = url.searchParams.get("id") || id;
      if (!ID_RE.test(devId || "")) return new Response("no visitor id", { status: 400 });
      return env.VISITOR.get(env.VISITOR.idFromName(devId)).fetch(new Request("https://visitor" + path + url.search,
        { redirect: "manual" }));
    }

    // Requests from a known visitor's page are limited per visitor, so a classroom sharing one
    // address does not share one allowance. Page loads, and requests that start a new visitor,
    // are limited per address.
    const limiter = isApi && id ? env.PER_VISITOR : env.PER_IP;
    if (limiter) {
      const key = isApi && id ? "v:" + id : request.headers.get("CF-Connecting-IP") || "local";
      const { success } = await limiter.limit({ key });
      if (!success) return tooMany(isApi);
    }

    const allowed = routeMethods(path);
    if (!allowed) return notFound();
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 200, headers: { Allow: allowed === "GET" ? "GET, OPTIONS, HEAD" : "OPTIONS, POST" } });
    }
    if (method !== allowed) {
      return errorPage(405, "Method Not Allowed", "The method is not allowed for the requested URL.",
        { Allow: allowed === "GET" ? "GET, OPTIONS, HEAD" : "OPTIONS, POST" });
    }
    // A token picture that public/art/ does not have.
    if (path.startsWith("/art/")) return new Response("not found", { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });

    let body;
    if (method === "POST") {
      // Only this site's own pages may change a visitor's data (the cookie is SameSite=None).
      const origin = request.headers.get("Origin");
      if ((origin && origin !== url.origin) || request.headers.get("Sec-Fetch-Site") === "cross-site") {
        return new Response("Cross-site requests are not accepted.", { status: 403 });
      }
      body = await readBody(request);
      if (body === null) return new Response("Too large.", { status: 413 });
      // A batch from a page that kept one visitor's id while the cookie names another: another
      // tab started a new visitor after erasure, say. What the page collected belongs to the
      // visitor it had, so it is not stored under the cookie's visitor. The cookie stays. Not so
      // for a page that has just loaded without the cookie and uses an id its tab had kept: until
      // it has had an answer, it says so with X-Panopti-Kept (src/pages.js), and what it sends
      // was collected since it loaded, so it goes to the cookie's visitor, as before.
      if (isBatch(path) && fromCookie && fromHeader && fromCookie !== fromHeader &&
          request.headers.get("X-Panopti-Kept") !== "1") return droppedBatch(false);
    }

    // A stranger's page needs nothing stored: render it here.
    if (!id && method === "GET" && path === "/") {
      const fresh = newId();
      return html(indexPage({ catalog: catalog.collections, state: STRANGER_STATE, tokenCount: Object.keys(catalog.products).length,
        visitorId: fresh, hadCookie: false }), { "Set-Cookie": setCookie(COOKIE, fresh, COOKIE_AGE) });
    }
    if (!id && method === "GET" && (path === "/privacy" || path === "/terms")) {
      return html(policyPage({ doc: path.slice(1), version: 1, consent: DEFAULT_CONSENT, stranger: true }));
    }

    const cf = request.cf || {};
    const net = encodeURIComponent(JSON.stringify({
      ip: request.headers.get("CF-Connecting-IP") || null,
      city: cf.city ?? null, region: cf.region ?? null, country: cf.country ?? null, postalCode: cf.postalCode ?? null,
      timezone: cf.timezone ?? null, latitude: cf.latitude ?? null, longitude: cf.longitude ?? null,
      asOrganization: cf.asOrganization ?? null, colo: cf.colo ?? null,
    }));

    const send = (visitor) => {
      const headers = new Headers({ "X-Panopti-Net": net, "X-Panopti-Id": visitor,
        "X-Panopti-Cookie": fromCookie === visitor ? "1" : "0" });
      if (body !== undefined) headers.set("Content-Type", "application/json");
      return env.VISITOR.get(env.VISITOR.idFromName(visitor)).fetch(new Request("https://visitor" + path + url.search,
        { method, headers, body, redirect: "manual" }));
    };

    if (!id) id = newId();
    let res = await send(id);
    if (res.status === 410 && res.headers.get("X-Panopti-Gone") === "1") {
      // A batch from a page of the erased visitor (one already on its way, or one from a page in
      // another tab, until 7 days after the erasure: see markErased in visitor.js): dropped, so
      // that what that page collected does not start the next visitor. The cookie is cleared if
      // it named the erased visitor.
      if (isBatch(path)) return droppedBatch(fromCookie === id);
      // This id was erased a moment ago (in another tab, say): the server meets a stranger.
      id = newId();
      res = await send(id);
    }

    const out = new Response(res.body, res);
    if (out.headers.get("X-Panopti-Erased") === "1") {
      out.headers.delete("X-Panopti-Erased");
      out.headers.append("Set-Cookie", clearCookie(COOKIE));
      out.headers.set("X-Panopti-Visitor", "");
      return out;
    }
    out.headers.append("Set-Cookie", setCookie(COOKIE, id, COOKIE_AGE));
    if (id !== fromHeader) out.headers.set("X-Panopti-Visitor", id);
    return out;
  },
};
