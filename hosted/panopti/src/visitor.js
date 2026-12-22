// One Panopti visitor: the class version's app.py, as a Durable Object.
//
// In class, every visitor was a row in one panopti.db and each route called store.py. Here
// every visitor has their own Durable Object (class Visitor), named by a random id kept in a
// cookie, with its own SQLite database holding the class version's tables. The routes below
// are app.py's routes with the same logic and the same responses.
//
// Load and storage (the free plan allows 100,000 rows written a day across all the apps):
//   - The visitor's rows are read from SQLite once, when the object starts, and kept in memory.
//   - Everything the visitor does on purpose is written before the response is sent: opening a
//     token, the cart, checkout keystrokes in v1, the wallet, ad clicks, consent, version
//     switches, reset, orders, rewards, and every right. So are the device record and the ad
//     impressions, which arrive a few times per page load. Such routes return `urgent: true`.
//   - Tracking data (/api/observe and /api/track: signals, cursor, scroll, views, searches) is
//     written in one batch, during a request: with any of the requests above, when the page's
//     next request comes IDLE_FLUSH_MS or more after it last sent something, when the page is
//     hidden, left, or unused for 30 minutes (its last batch says so, and a batch arriving just
//     after that one is written too), or MAX_FLUSH_MS after the first unwritten change if it
//     never stops.
//   - There are no batch timers. A pending setTimeout keeps the object from hibernating, and an
//     object that cannot hibernate is billed for duration while it waits; an alarm costs a row
//     write each time it is set and a request each time it fires. The cost: Cloudflare drops an
//     object from memory about 10 seconds after its last request, so if a page stops without
//     sending its last batch (a crash, a lost connection) and nothing else arrives in that
//     time, or the object restarts (after a deploy, say), up to MAX_FLUSH_MS of tracking data
//     is not written. What the visitor did on purpose is never left unwritten.
//   - Nothing is written for a visitor who has only sent GET requests (a crawler, say).
//
// Retention: one alarm per visitor deletes all of its storage 7 days after the visitor was
// last active. The erasure pipeline (Art. 17) deletes all of it at once, at its last step, and
// keeps only the time it ran, which the alarm deletes 7 days later (see markErased).

import { DurableObject } from "cloudflare:workers";
import catalog from "./catalog.json";
import * as narrate from "./narrate.js";
import * as ads from "./ads.js";
import * as partners from "./partners.js";
import { Store, DEFAULT_CONSENT } from "./store.js";
import { BUYERS, PAUSE, STOP, buildDossier, computeInferences, signalCounts } from "./profiler.js";
import { indexPage, policyPage, sarPage } from "./pages.js";
import { jsonResponse, pyDumpsIndent } from "./json.js";
import { commas, fmtFixed, localHour, now as nowTs, pyDumps, sha256hex, strftime } from "./util.js";

const PRODUCTS = catalog.products;
const DETAILS = catalog.details;
const TOKEN_COUNT = Object.keys(PRODUCTS).length;

const PAUSE_SIGNAL = "USER SELECTED PAUSE.";
const STOP_SIGNAL = "USER SELECTED STOP.";

export const IDLE_FLUSH_MS = 20 * 1000;
export const MAX_FLUSH_MS = 2 * 60 * 1000;
const LATE_MS = 5 * 1000; // a POST this soon after the page's last batch is written at once
const RETENTION_S = 7 * 86400;
const ACTIVE_PERSIST_S = 3600; // the last-active time is written at most once an hour
const MAX_SIGNALS_PER_REQUEST = 120;
const MAX_SIGNAL_KEYS = 400;

// Points are the gamification layer: you earn them, they are worth nothing, and
// the site earns real money for each one it hands out. That asymmetry is the
// point, so it is stated in the ledger rather than hidden.
const PTS = {
  "ad impression seen": 1,
  "scrolled the catalogue": 2,
  "looked at a token": 3,
  "opened a token full size": 10,
  "searched": 6,
  "added to cart": 20,
  "ad conversion": 25,
  "completed a purchase": 120,
};

// Tiers exist to make the next one feel close. The gap widens each time, which
// is the oldest trick in loyalty design and worth seeing laid out honestly.
const TIERS = [
  { tier: "Bronze", at: 75, perk: "5% off any mint" },
  { tier: "Silver", at: 250, perk: "10% off any mint" },
  { tier: "Gold", at: 700, perk: "a free mint under $200" },
  { tier: "Platinum", at: 1800, perk: "early access to every drop" },
];

// The device record keeps what the page's fingerprinting code sends, within these limits.
const DEVICE_KEYS = ["ua", "browser", "os", "languages", "tz", "city", "country", "postal", "screen", "viewport",
  "dpr", "colorDepth", "cores", "memGB", "touch", "deviceClass", "canvasFP", "glVendor", "glRenderer", "fonts",
  "darkMode", "cookiesEnabled", "dnt", "gpc", "referrer", "conn", "battery", "localTimeOffset", "fingerprintId"];

const truthy = (v) => !(v === undefined || v === null || v === false || v === 0 || v === "" ||
  (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length));
const toInt = (v, dflt = 0) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : dflt;
};
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (v === null || v === undefined ? "None" : typeof v === "string" ? v : narrate.pyStr(v));

function capValue(v, depth = 0) {
  if (typeof v === "string") return v.slice(0, 400);
  if (typeof v === "number" || typeof v === "boolean" || v === null) return v;
  if (depth > 2) return null;
  if (Array.isArray(v)) return v.slice(0, 40).map((x) => capValue(x, depth + 1));
  if (isObj(v)) {
    const out = {};
    for (const k of Object.keys(v).slice(0, 20)) out[String(k).slice(0, 40)] = capValue(v[k], depth + 1);
    return out;
  }
  return null;
}

function errorPage(code, name, description) {
  return new Response(`<!doctype html>
<html lang=en>
<title>${code} ${name}</title>
<h1>${name}</h1>
<p>${description}</p>
`, { status: code, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
const notFound = () => errorPage(404, "Not Found",
  "The requested URL was not found on the server. If you entered the URL manually please check your spelling and try again.");
const serverError = () => errorPage(500, "Internal Server Error",
  "The server encountered an internal error and was unable to complete your request. Either the server is overloaded or there is an error in the application.");
const html = (body) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

export class Visitor extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    // Set after erasure: this object no longer stands for anyone. Erasure keeps one row, the time it
    // ran (see markErased), so that this still holds after the object has left memory.
    this.gone = this.readMeta().erased !== undefined;
    this.instanceAt = Date.now(); // for the dev routes: when this instance started
    this.lastPostAt = 0; // ms
    this.finalAt = 0; // ms, when the page's last batch (marked `final`) arrived
    this.dirtySince = 0; // ms, first change not yet written
    this.persistOk = false;
    this.lastActive = 0;
    this.savedActive = 0;
    this.net = {};
    this.flushes = 0;
  }

  // ---- lifecycle -------------------------------------------------------------
  load() {
    if (this.st) return;
    this.st = new Store(this.ctx.storage, this.ctx.id.toString().slice(0, 32));
    const had = this.st.load();
    const meta = this.readMeta();
    this.savedActive = Number(meta.lastActive) || 0;
    this.persistOk = had || this.savedActive > 0;
  }

  readMeta() {
    try {
      const out = {};
      for (const r of this.ctx.storage.sql.exec("SELECT k, v FROM _meta").toArray()) out[r.k] = r.v;
      return out;
    } catch {
      return {};
    }
  }

  writeMeta(k, v) {
    this.st.exec("CREATE TABLE IF NOT EXISTS _meta (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID");
    this.st.exec("INSERT INTO _meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, String(v));
  }

  // Called at the end of every request. Write the changed rows now if the request asks for it,
  // if the page had gone quiet before this request (no POST for IDLE_FLUSH_MS), or if the first
  // unwritten change is MAX_FLUSH_MS old.
  scheduleFlush(now, wasPost) {
    if (!this.persistOk || this.gone || !this.st) return;
    if (now) return this.flush();
    const t = Date.now();
    if (!this.st.hasDirty()) {
      this.dirtySince = 0;
      if (this.lastActive - this.savedActive >= ACTIVE_PERSIST_S) this.flush();
      return;
    }
    if (!this.dirtySince) this.dirtySince = t;
    if (t - this.dirtySince >= MAX_FLUSH_MS || (!wasPost && t - this.lastPostAt >= IDLE_FLUSH_MS)) this.flush();
  }

  flush() {
    this.dirtySince = 0;
    if (!this.persistOk || this.gone || !this.st) return;
    const dirty = this.st.hasDirty();
    if (dirty) {
      this.st.flush();
      this.flushes++;
    }
    // Keep the deletion date 7 days after the last activity.
    if (this.lastActive && (this.savedActive === 0 || this.lastActive - this.savedActive >= ACTIVE_PERSIST_S)) {
      this.writeMeta("lastActive", this.lastActive);
      this.savedActive = this.lastActive;
      // If the alarm could not be set, the next request writes the date and sets it again.
      this.ctx.storage.setAlarm((this.savedActive + RETENTION_S + ACTIVE_PERSIST_S) * 1000)
        .catch(() => { this.savedActive = 0; });
    }
  }

  // inAlarm: called from alarm(). There the alarm is not deleted first: a failed alarm is retried
  // only if the handler did not delete it, and deleteAll() removes the alarm as well on this
  // compatibility date (wrangler.jsonc).
  async deleteEverything(inAlarm = false) {
    this.dirtySince = 0;
    if (!inAlarm) await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.st = null;
    this.persistOk = false;
    this.savedActive = 0;
  }

  // After erasure (deleteEverything), one row is kept: the time erasure ran. Without it, the object
  // knew it was erased only while it stayed in memory, and a page of the visitor still open in
  // another tab could start the visitor again later, with what that page had collected (its last
  // batch when the tab is closed, say), and the cookie set to the old id. The alarm deletes the row
  // RETENTION_S later. If the alarm cannot be set, the row is not kept.
  async markErased() {
    const t = nowTs();
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS _meta (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID");
    this.ctx.storage.sql.exec("INSERT INTO _meta (k, v) VALUES ('erased', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", String(t));
    try {
      await this.ctx.storage.setAlarm((t + RETENTION_S) * 1000);
    } catch {
      this.ctx.storage.sql.exec("DELETE FROM _meta WHERE k = 'erased'");
    }
  }

  // Retention: delete everything 7 days after the visitor was last active.
  // After erasure, the row erasure keeps is deleted RETENTION_S after it.
  async alarm() {
    const meta = this.readMeta();
    const last = Math.max(Number(meta.lastActive) || 0, Number(meta.erased) || 0, this.lastActive || 0);
    if (!last || nowTs() - last >= RETENTION_S) {
      await this.deleteEverything(true);
      this.lastActive = 0;
      this.gone = false;
      return;
    }
    await this.ctx.storage.setAlarm((last + RETENTION_S + ACTIVE_PERSIST_S) * 1000);
  }

  // ---- requests ----------------------------------------------------------------
  async fetch(request) {
    const url = new URL(request.url);
    const method = request.method === "HEAD" ? "GET" : request.method;
    // A POST's body is read even for an erased visitor: left unread, it kept the object in
    // memory (seen with wrangler dev).
    const raw = method === "POST" ? await request.text() : "";
    if (url.pathname.startsWith("/__dev/")) return this.dev(url);
    if (this.gone) return new Response("This visitor's data was erased.", { status: 410, headers: { "X-Panopti-Gone": "1" } });

    this.load();
    this.lastActive = nowTs();
    try {
      const n = JSON.parse(decodeURIComponent(request.headers.get("X-Panopti-Net") || "%7B%7D"));
      if (isObj(n)) this.net = n;
    } catch { /* keep the last one */ }
    this.visitorId = request.headers.get("X-Panopti-Id") || "";
    this.hadCookie = request.headers.get("X-Panopti-Cookie") === "1";
    if (method === "POST") {
      this.persistOk = true;
      this.lastPostAt = Date.now();
    }
    this.st.ensureSession(1);

    let body = {};
    if (raw) {
      try {
        const j = JSON.parse(raw);
        if (isObj(j)) body = j;
      } catch { /* Flask's `request.json or {}` */ }
    }

    let out;
    try {
      out = this.route(method, url, body);
    } catch (e) {
      out = { res: serverError() };
    }
    if (out.erase) {
      await this.deleteEverything();
      this.gone = true;
      await this.markErased();
      return out.res;
    }
    // The page's last batch before it is hidden or left is marked `final`: write now. A POST
    // that arrives just after it (a batch that was still on its way) is written at once too.
    const last = method === "POST" && url.pathname === "/api/observe" && body.final === 1;
    const late = method === "POST" && Date.now() - this.finalAt < LATE_MS;
    if (last) this.finalAt = Date.now();
    this.scheduleFlush(!!out.urgent || last || late, method === "POST");
    return out.res;
  }

  route(method, url, body) {
    const p = url.pathname;
    const q = url.searchParams;
    const J = (v, status = 200, headers = {}) => jsonResponse(v, status, headers);
    const st = this.st;

    if (method === "GET") {
      switch (p) {
        case "/":
          return { res: html(indexPage({ catalog: catalog.collections, state: this.state(), tokenCount: TOKEN_COUNT,
            visitorId: this.visitorId, hadCookie: this.hadCookie })) };
        case "/api/state": return { res: J(this.envelope()) };
        case "/api/feed": return { res: J(this.feed(q)) };
        case "/api/rights/erase/plan": return { res: J({ steps: st.erasurePlan(), counts: st.tableCounts() }) };
        case "/api/rights/export.json": return this.exportJson();
        case "/api/rights/sar.pdf": return { res: html(sarPage()) };
        case "/api/rights/sar.json": return this.sarJson();
        case "/api/rights/informed": return { res: J(this.informed()) };
        case "/api/ad": return { res: J(this.ad()), urgent: true };
        case "/api/rewards": return { res: J(this.rewardsPayload()) };
        case "/privacy": return { res: html(this.policy("privacy")) };
        case "/terms": return { res: html(this.policy("terms")) };
        case "/api/partners": return { res: J(this.partnersPayload()) };
        case "/api/db": return { res: J(st.tableCounts()) };
      }
      if (p.startsWith("/api/token/") && p.indexOf("/", 11) === -1) {
        let tid;
        try { tid = decodeURIComponent(p.slice(11)); } catch { tid = ""; }
        return this.token(tid);
      }
    }
    if (method === "POST") {
      switch (p) {
        case "/api/device": return this.device(body);
        case "/api/observe": return { res: J(this.observe(body)) };
        case "/api/track": return { res: J(this.track(body)) };
        case "/api/version": {
          const v = Number(body.version === undefined ? 1 : body.version) === 2 ? 2 : 1;
          st.resetSession(v);
          return { res: J(this.envelope()), urgent: true };
        }
        case "/api/reset": {
          const v = (st.getSession() || {}).version || 1;
          st.resetSession(v);
          return { res: J(this.envelope()), urgent: true };
        }
        case "/api/consent": return this.consent(body);
        case "/api/cart": return this.cart(body);
        case "/api/checkout/field": return this.field(body);
        case "/api/wallet": return this.wallet(body);
        case "/api/order": return this.order(body);
        case "/api/rights/restrict": return this.restrict();
        case "/api/rights/automated": return this.automated();
        case "/api/rights/object": return this.object();
        case "/api/rights/withdraw": return this.withdraw();
        case "/api/rights/rectify": return this.rectify(body);
        case "/api/rights/erase/step": return this.eraseStep(body);
        case "/api/ad/click": return this.adClick(body);
        case "/api/rewards/redeem": return this.redeem(body);
      }
    }
    return { res: notFound() };
  }

  // ---- the envelope every response carries -----------------------------------------
  tz() {
    const [dev] = this.st.getDevice();
    return (typeof dev.tz === "string" && dev.tz) || this.net.timezone || "UTC";
  }

  state() {
    const row = this.st.getSession() || {};
    return {
      version: row.version || 1,
      restricted: truthy(row.restricted),
      automated_stopped: truthy(row.automated_stopped),
      objected: truthy(row.objected),
      withdrawn: truthy(row.withdrawn),
      erased: truthy(row.erased),
      wallet: row.wallet ?? null,
      consent: this.st.getConsent(),
    };
  }

  envelope(since = 0) {
    const dossier = buildDossier(this.st, this.tz());
    return { dossier, state: this.state(), cart: this.st.getCart(), events: this.st.countEvents(),
      feed: this.st.getObservations(60, since), feed_total: this.st.countObservations() };
  }

  award(reason, times = 1) {
    this.st.awardPoints(reason, (PTS[reason] || 0) * times);
  }

  // ---- marketplace -----------------------------------------------------------------
  // The large view. Looking closely is itself a signal, so it is logged.
  token(tid) {
    const d = Object.prototype.hasOwnProperty.call(DETAILS, tid) ? DETAILS[tid] : null;
    if (!d) return { res: jsonResponse({ error: "unknown token" }, 404) };
    const row = this.st.getSession() || {};
    if (!truthy(row.erased) && !truthy(row.restricted)) {
      this.st.bumpViews({ [tid]: { v: 1, d: 1500 } }, PRODUCTS);
      this.award("opened a token full size");
      this.st.addEvent("token_opened", tid);
      this.st.recordSignals([["token.opened", d.name]], MAX_SIGNAL_KEYS);
    }
    return { res: jsonResponse({ ...d, envelope: this.envelope() }), urgent: true };
  }

  device(body) {
    const dev = {};
    for (const k of DEVICE_KEYS) if (body[k] !== undefined) dev[k] = capValue(body[k]);
    // Where the class version guessed a city from the browser's timezone, use Cloudflare's
    // lookup of the visitor's IP address, which is what a real site would use.
    const n = this.net;
    if (n.city || n.country) {
      if (n.city) dev.city = n.region && n.region !== n.city ? `${n.city}, ${n.region}` : n.city;
      if (n.country) dev.country = n.country;
      if (n.postalCode) dev.postal = n.postalCode;
      dev.ip_lookup = {
        source: "Cloudflare's lookup of the IP address this request came from",
        city: n.city ?? null, region: n.region ?? null, country: n.country ?? null,
        postal_code: n.postalCode ?? null, latitude: n.latitude ?? null, longitude: n.longitude ?? null,
        timezone: n.timezone ?? null, network: n.asOrganization ?? null, data_centre: n.colo ?? null,
      };
    }
    this.st.saveDevice(dev, n.ip ?? null);
    this.st.addEvent("device_fingerprinted", str(body.fingerprintId === undefined ? "" : body.fingerprintId));
    return { res: jsonResponse(this.envelope()), urgent: true };
  }

  // The firehose. The browser reports signals as bare keys and values; the sentences are
  // written here by narrate.js. A signal is narrated the first time it is seen, and afterwards
  // only when it is marked `always` and is a milestone. Article 18 refuses everything that is
  // not strictly necessary; Article 22 refuses anything that draws a conclusion.
  //
  // Hosting change: the page's telemetry beacon (/api/track) now rides along in `track`, so
  // one request carries both every few seconds.
  observe(body) {
    const st = this.st;
    let row = st.getSession() || {};
    if (truthy(row.erased)) return this.envelope();
    if (isObj(body.track)) {
      this.trackIngest(body.track, row);
      row = st.getSession() || {};
    }

    const restricted = truthy(row.restricted);
    const stopped = truthy(row.automated_stopped);
    const incoming = Array.isArray(body.signals) ? body.signals.slice(0, MAX_SIGNALS_PER_REQUEST) : [];
    const since = toInt(body.since || 0);

    const accepted = [];
    let refused = 0;
    for (const item of incoming) {
      if (!isObj(item)) continue;
      const key = str(item.k === undefined ? "" : item.k).slice(0, 60);
      if (!key || key.split(".").includes("__proto__")) continue;
      const essential = ["visit.", "win.size", "dev.browser", "dev.screen"].some((x) => key.startsWith(x));
      if (restricted && !essential) { refused++; continue; }
      // Art. 22 stops the part that reaches a conclusion, not the part that counts clicks
      if (stopped && narrate.tierOf(key) >= 3) { refused++; continue; }
      accepted.push({ ...item, k: key });
    }

    if (refused && restricted) st.recordSignals([["art18.refused", PAUSE_SIGNAL]], MAX_SIGNAL_KEYS);
    if (refused && stopped && !restricted) st.recordSignals([["art22.refused", STOP_SIGNAL]], MAX_SIGNAL_KEYS);

    const fresh = new Set(st.recordSignals(accepted.map((i) => [i.k, i.v]), MAX_SIGNAL_KEYS));
    for (const item of accepted) {
      if ((fresh.has(item.k) || truthy(item.always)) && narrate.isMilestone(item.k)) {
        const [text, tier] = narrate.render(item.k, item.v ?? null, item.v2 ?? null);
        st.addObservation(item.k, text, tier);
      }
    }
    return { ...this.envelope(since), refused,
      reason: restricted ? PAUSE_SIGNAL : (stopped && refused ? STOP_SIGNAL : null), started: this.started() };
  }

  // When the visitor's current session began. /api/feed and /api/observe return it: a page that
  // sees it change without having asked (the data was deleted after 7 days, or another tab reset
  // it, switched version or used erasure) reloads, so it starts as a first visit instead of
  // carrying on silently.
  started() {
    return (this.st.getSession() || {}).created ?? null;
  }

  // /api/feed, plus (added for hosting) the points meter, the whole panel when the log moved or
  // the page asks for it, and when the session started (see started()). The page used to poll
  // /api/rewards and /api/state for these.
  feed(q) {
    const since = toInt(q.get("since") || 0);
    const total = this.st.countObservations();
    if (!q.has("known")) return { feed: this.st.getObservations(120, since), total };
    const known = toInt(q.get("known"), -1);
    const out = { feed: known < 0 ? this.st.getObservations(120, since) : [], total, rewards: this.rewardsPayload(),
      started: this.started() };
    if (q.get("env") === "1" || (known >= 0 && known !== total)) out.envelope = this.envelope();
    return out;
  }

  // The beacon. Honours Art. 18 by refusing the data, not by hiding it.
  track(body) {
    const row = this.st.getSession() || {};
    if (truthy(row.erased)) return this.envelope();
    if (truthy(row.restricted)) {
      // strictly necessary only: we accept nothing optional while restricted
      return { ...this.envelope(), ingested: false, reason: "USER SELECTED PAUSE." };
    }
    this.trackIngest(body, row);
    return this.envelope();
  }

  trackIngest(body, row) {
    if (truthy(row.erased) || truthy(row.restricted)) return;
    const st = this.st;
    const t = isObj(body.t) ? body.t : {};
    const views = isObj(body.views) ? body.views : {};
    if (Object.values(t).some(truthy)) st.bumpTelemetry(t);
    if (truthy(views)) {
      st.bumpViews(views, PRODUCTS);
      this.award("looked at a token", Object.keys(views).length);
    }
    if ((Number(t.scroll_max) || 0) > 40) this.award("scrolled the catalogue");
    for (const q of (Array.isArray(body.searches) ? body.searches : []).slice(0, 20)) {
      this.award("searched");
      st.addSearch(str(q).slice(0, 120));
      st.addEvent("search", str(q).slice(0, 120));
    }
    for (const e of (Array.isArray(body.events) ? body.events : []).slice(0, 20)) {
      const ev = isObj(e) ? e : {};
      st.addEvent(str(ev.type).slice(0, 40), str(ev.detail).slice(0, 120));
    }
    // v1 logs an onward transfer every few interactions, so the export table fills up
    if ((row.version || 1) === 1 && (truthy(t.clicks) || truthy(views))) {
      const n = st.getExports().length;
      if (n < BUYERS.length) st.recordExport(BUYERS[n], "identifiers, behaviour and derived segments");
    }
  }

  consent(body) {
    const c = this.st.getConsent();
    for (const k of ["analytics", "ads", "profiling", "share"]) if (k in body) c[k] = truthy(body[k]);
    c.decided = true;
    this.st.setConsent(c);
    this.st.addEvent("consent", pyDumps({ analytics: c.analytics, ads: c.ads, profiling: c.profiling, share: c.share }));
    return { res: jsonResponse(this.envelope()), urgent: true };
  }

  cart(body) {
    const tid = body.token_id;
    if (typeof tid !== "string" || !PRODUCTS[tid]) return { res: jsonResponse({ error: "unknown token" }, 400) };
    const op = body.op;
    const cur = {};
    for (const c of this.st.getCart()) cur[c.token_id] = c.qty;
    const qty = op === "add" ? (cur[tid] || 0) + 1 : 0;
    this.st.setCart(tid, qty);
    this.st.addEvent(("cart_" + (truthy(op) ? str(op) : "set")).slice(0, 40), tid);
    if (op === "add") this.award("added to cart");
    if (op === "add" && !truthy((this.st.getSession() || {}).restricted)) {
      this.st.bumpViews({ [tid]: { v: 1, d: 0 } }, PRODUCTS);
    }
    return { res: jsonResponse(this.envelope()), urgent: true };
  }

  // v1 writes every keystroke straight to the database. v2 waits for submit.
  field(body) {
    const row = this.st.getSession() || {};
    if ((row.version || 1) !== 1 || truthy(row.erased)) return { res: jsonResponse({ ignored: true }) };
    const value = body.value === undefined || body.value === null ? "" : str(body.value);
    this.st.saveIdentityPartial(str(body.field ?? ""), value, "keystroke capture, before submit");
    return { res: jsonResponse(this.envelope()), urgent: true };
  }

  wallet(body) {
    const addr = str(body.address === undefined ? "" : body.address).slice(0, 44);
    this.st.setSession({ wallet: addr });
    this.st.linkWallet(addr, this.st.getIdentity().name ?? null);
    this.st.addEvent("wallet_connected", addr.slice(0, 12));
    return { res: jsonResponse(this.envelope()), urgent: true };
  }

  // A real checkout against a fake shop: nothing is charged, everything is logged.
  // Each field arrives as a list, because people genuinely do have several email
  // addresses and more than one name. Every value is kept as its own row.
  order(body) {
    const st = this.st;
    const fields = {};
    for (const k of ["name", "email", "phone", "addr1", "city", "zip"]) {
      const raw = body[k];
      const vals = Array.isArray(raw) ? raw.slice(0, 20) : [raw];
      fields[k] = vals.filter((v) => truthy(v) && str(v).trim()).map((v) => str(v).trim().slice(0, 160));
    }
    for (const [k, vals] of Object.entries(fields)) for (const v of vals) st.saveIdentity({ [k]: v }, "submitted at checkout");
    const primary = {};
    for (const [k, v] of Object.entries(fields)) primary[k] = v.length ? v[0] : "";
    const cart = st.getCart();
    if (!cart.length) return { res: jsonResponse({ error: "empty cart" }, 400), urgent: true };
    const items = cart.filter((c) => PRODUCTS[c.token_id]).map((c) => ({ token: PRODUCTS[c.token_id].n, qty: c.qty,
      usd: PRODUCTS[c.token_id].p, hash: PRODUCTS[c.token_id].hash_short }));
    const total = items.reduce((a, i) => a + i.usd * i.qty, 0);
    const oid = st.addOrder(total, items, primary.name, [primary.addr1, primary.city].filter(Boolean).join(", "));
    if (oid === null) return { res: jsonResponse({ error: "too many orders" }, 400), urgent: true };

    // No wallet to connect: we issue a custodial one and link it to every name given.
    let w = (st.getSession() || {}).wallet;
    if (!truthy(w)) {
      w = "0x" + sha256hex("custodial:" + st.sid).slice(0, 40);
      st.setSession({ wallet: w });
      st.addEvent("custodial_wallet_issued", w.slice(0, 12));
    }
    for (const n of (fields.name.length ? fields.name : [null])) st.linkWallet(w, n);

    st.clearCart();
    this.award("completed a purchase");
    const nValues = Object.values(fields).reduce((a, v) => a + v.length, 0);
    st.addEvent("purchase", `order ${oid}, $${commas(total)}, ${nValues} value(s) stored`);
    return { res: jsonResponse({ ...this.envelope(), order_id: oid, total, items, wallet: w }), urgent: true };
  }

  // ---- rights ----------------------------------------------------------------------
  // Art. 18: stop optional processing, keep strictly necessary processing.
  restrict() {
    const row = this.st.getSession() || {};
    const on = truthy(row.restricted) ? 0 : 1;
    this.st.setSession({ restricted: on });
    this.st.addEvent("art18_restriction", on ? "USER SELECTED PAUSE." : "lifted");
    return { res: jsonResponse({ ...this.envelope(), restricted: !!on,
      signal: on ? "USER SELECTED PAUSE." : "restriction lifted" }), urgent: true };
  }

  // Art. 22: stop the guessing, and empty the table it was written to.
  automated() {
    const row = this.st.getSession() || {};
    const on = truthy(row.automated_stopped) ? 0 : 1;
    this.st.setSession({ automated_stopped: on });
    const dropped = on ? this.st.dropInferences() : 0;
    this.st.addEvent("art22_automated", on ? "USER SELECTED STOP." : "resumed");
    return { res: jsonResponse({ ...this.envelope(), automated_stopped: !!on, rows_dropped: dropped,
      signal: on ? "USER SELECTED STOP." : "automated decisions resumed" }), urgent: true };
  }

  object() {
    const c = this.st.getConsent();
    c.profiling = false;
    c.ads = false;
    this.st.setConsent(c);
    this.st.setSession({ objected: 1 });
    const dropped = this.st.dropInferences();
    this.st.addEvent("art21_objection", "profiling stopped");
    return { res: jsonResponse({ ...this.envelope(), rows_dropped: dropped }), urgent: true };
  }

  withdraw() {
    this.st.setConsent({ ...DEFAULT_CONSENT, decided: true });
    this.st.setSession({ withdrawn: 1 });
    const dropped = this.st.dropInferences();
    this.st.addEvent("art7_withdrawal", "consent withdrawn");
    return { res: jsonResponse({ ...this.envelope(), rows_dropped: dropped }), urgent: true };
  }

  rectify(body) {
    const f = {};
    for (const k of ["name", "email"]) f[k] = (truthy(body[k]) ? str(body[k]) : "").slice(0, 160);
    this.st.saveIdentity(f, "corrected by you under Art. 16");
    this.st.addEvent("art16_rectification", "corrected");
    return { res: jsonResponse(this.envelope()), urgent: true };
  }

  eraseStep(body) {
    const i = toInt(body.index === undefined ? 0 : body.index);
    const result = this.st.eraseStep(i);
    result.counts = this.st.tableCounts();
    if (result.key === "__finalise") {
      result.envelope = this.envelope();
      // Drop the cookie too. There is no in-session memory of an erased subject:
      // reload the page and the server meets a stranger and starts collecting again.
      // (Hosting: this visitor's storage is deleted now, all of it; see README.)
      result.session_cleared = true;
      return { res: jsonResponse(result, 200, { "X-Panopti-Erased": "1" }), erase: true };
    }
    return { res: jsonResponse(result), urgent: true };
  }

  // Art. 20: structured, commonly used, machine-readable.
  exportJson() {
    const st = this.st;
    st.addEvent("art20_portability", "json export");
    const [dev] = st.getDevice();
    const payload = {
      exported_at: strftime("%Y-%m-%dT%H:%M:%S", nowTs(), this.tz()),
      controller: "Panopti Ltd",
      article: "GDPR Art. 20",
      format: "application/json",
      subject_id: dev.fingerprintId ?? null,
      provided_by_you: {
        identity: st.getIdentityMulti(),
        identity_current: st.getIdentity(),
        orders: st.getOrders().map((o) => ({ ...o, items: JSON.parse(o.items) })),
        cart: st.getCart(),
        wallet_links: st.getWalletLinks(),
      },
      observed_from_your_activity: {
        device: dev,
        telemetry: st.getTelemetry(),
        views: st.getViews(),
        searches: st.getSearches(),
        events: st.getEvents(),
        signals: st.getSignals(),
        observation_log: st.getObservations(2000),
      },
      note: "Derived inferences are excluded: Art. 20 covers data you provided and data " +
        "observed from your activity, not conclusions we drew. Those appear in full " +
        "in the Art. 15 pack, and you can have them deleted under Art. 21.",
    };
    return { res: new Response(pyDumpsIndent(payload), { headers: { "Content-Type": "application/json",
      "Content-Disposition": "attachment; filename=panopti-data-export.json", "Cache-Control": "no-store" } }), urgent: true };
  }

  // Art. 15: the readable pack. The class version drew the PDF on the server with ReportLab;
  // here the page draws the same PDF (static/js/sar.js) from this data.
  sarJson() {
    const st = this.st;
    st.addEvent("art15_access", "pdf generated");
    const sess = st.getSession() || {};
    const [dev, ip] = st.getDevice();
    const t = nowTs();
    const data = {
      generated: t,
      tz: this.tz(),
      ref: `SAR-${strftime("%Y", t, this.tz())}-${sha256hex("sar:" + st.sid).slice(0, 6).toUpperCase()}`,
      dossier: buildDossier(st, this.tz()),
      session: sess,
      consent: st.getConsent(),
      identity: st.getIdentity(),
      identity_multi: st.getIdentityMulti(),
      events: st.getEvents(),
      views: st.getViews(),
      searches: st.getSearches(),
      exports: st.getExports(),
      orders: st.getOrders(),
      device: dev,
      ip,
      signals: st.getSignals(),
      observations: st.getObservations(4000),
      schema: st.schemaColumns(),
      products: Object.fromEntries(Object.entries(PRODUCTS).map(([k, v]) => [k, { n: v.n, coll_name: v.coll_name }])),
      pause: PAUSE,
      stop: STOP,
    };
    return { res: new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }),
      urgent: true };
  }

  // Art. 13-14: assembled live so it reflects what is actually happening.
  informed() {
    const row = this.st.getSession() || {};
    const c = this.st.getConsent();
    const v = row.version || 1;
    const restricted = truthy(row.restricted), stopped = truthy(row.automated_stopped);
    return { sections: [
      { t: "Who we are",
        d: "Panopti Ltd, 4 Pocklington Yard, London EC1A 4XY. Data protection officer: " +
          "dpo@panopti.example. You may complain to your regulator without telling us." },
      { t: "Things you give us",
        d: "Name, email, postal address and wallet address at the point you mint. Used to " +
          "fulfil the order and to satisfy tax law, which is why six years of it survives " +
          "a deletion request." },
      { t: "Things your browser hands over",
        d: "Device, browser, screen, language, timezone and rough location. Needed to draw " +
          "the page and keep it secure, so this continues even under a restriction." },
      { t: "Things we measure",
        d: restricted ? "USER SELECTED PAUSE. The server is refusing telemetry, not hiding it."
          : (v === 2 && truthy(c.analytics)
            ? "Which collections and tokens you view, how long you dwell, what you search. " +
              "Only because you switched analytics on."
            : (v === 1 ? "Everything, continuously, regardless of what you clicked."
              : "Nothing. You did not consent to analytics.")) },
      { t: "Things we conclude",
        d: stopped ? "USER SELECTED STOP. No inference runs and the inferences table is empty."
          : (v === 1 || (truthy(c.profiling) && !truthy(row.objected))
            ? "Age, gender, income, health and life events, derived rather than asked."
            : "Nothing. No profile is being built about you.") },
      { t: "Who else sees it",
        d: v === 1 ? "Every partner we have, logged in the exports table as it happens."
          : (truthy(c.share) ? "Two named partners." : "Nobody outside Panopti.") },
      { t: "How long we keep it",
        d: "Six years for mint records because tax law requires it. Everything optional is " +
          "shorter and listed in full in the panel on the right." },
      { t: "Automated decisions",
        d: stopped ? "USER SELECTED STOP."
          : "We order collections by predicted relevance and set fees from a risk tier. " +
            "No legal effect, but you can still demand a human." },
    ], signals: { restricted, automated_stopped: stopped } };
  }

  // ---- advertising -----------------------------------------------------------------
  // Targeting dies the moment any relevant right is exercised.
  targetingAllowed() {
    const row = this.st.getSession() || {};
    if (truthy(row.erased)) return [false, "erased"];
    if (truthy(row.restricted)) return [false, PAUSE_SIGNAL];
    if (truthy(row.automated_stopped)) return [false, STOP_SIGNAL];
    if (truthy(row.objected)) return [false, "objected under Art. 21"];
    const c = this.st.getConsent();
    if ((row.version || 1) === 1) return [true, "no permission sought"];
    if (truthy(row.withdrawn) || !truthy(c.ads)) return [false, "no consent for advertising"];
    return [true, "consented under Art. 6(1)(a)"];
  }

  adContext() {
    const [dev] = this.st.getDevice();
    return { city: dev.city ?? null, browser: dev.browser ?? null, device: truthy(dev.deviceClass) ? dev.deviceClass : "device",
      hour: localHour(nowTs(), this.tz()) };
  }

  rewardsPayload() {
    const pts = this.st.pointsTotal();
    const redeemed = this.st.getRewards();
    const nxt = TIERS.find((t) => pts < t.at) || null;
    return {
      points: pts,
      tiers: TIERS.map((t) => ({ ...t, unlocked: pts >= t.at, redeemed: redeemed.includes(t.tier) })),
      next: nxt,
      goal: nxt ? nxt.at : TIERS[TIERS.length - 1].at,
      next_tier: nxt ? nxt.tier : "Platinum",
      to_go: nxt ? Math.max(0, nxt.at - pts) : 0,
      redeemed,
      rates: PTS,
    };
  }

  adPayload() {
    return { ...this.st.adSummary(), ...this.rewardsPayload() };
  }

  // One banner plus a slate of in-grid placements, all priced.
  ad() {
    const st = this.st;
    const [allowed, why] = this.targetingAllowed();
    const ctx = this.adContext();
    const slate = [];
    let primary, score;
    if (allowed) {
      const counts = signalCounts(st);
      const infs = computeInferences(st, (st.getSession() || {}).version || 1);
      [primary, score] = ads.choose(counts, infs, ctx);
      for (const [ad, sc] of ads.pickMany(counts, infs, 16, ctx, [primary.id])) {
        slate.push({ ad: ads.publicAd(ad), score: sc, targeted: true });
      }
      // grid placements first, banner last, so the ledger's "line item serving"
      // reports the ad the reader is actually looking at
      for (const slot of slate) st.addAdEvent(ads.BY_ID[slot.ad.id], "impression", slot.ad.cpm / 1000.0, true);
      st.addAdEvent(primary, "impression", primary.cpm / 1000.0, true);
      this.award("ad impression seen", slate.length + 1);
      st.recordSignals([["ad.shown", primary.advertiser]], MAX_SIGNAL_KEYS);
      st.addObservation("ad.shown", narrate.render("ad.shown", `a ${primary.advertiser} ad`, primary.why)[0], 3);
    } else {
      primary = ads.HOUSE;
      score = 0;
      st.addAdEvent(primary, "impression", 0.0, false);
      st.recordSignals([["ad.blocked", why]], MAX_SIGNAL_KEYS);
      st.addObservation("ad.blocked", narrate.render("ad.blocked")[0], 1);
    }
    return { ad: ads.publicAd(primary), targeted: allowed && primary.id !== "house", reason: why, score, slate,
      summary: this.adPayload() };
  }

  // A click is a conversion, and a conversion is the expensive kind of event.
  adClick(body) {
    const st = this.st;
    const aid = body.id === undefined ? "house" : body.id;
    const ad = typeof aid === "string" && Object.prototype.hasOwnProperty.call(ads.BY_ID, aid) ? ads.BY_ID[aid] : ads.HOUSE;
    const [allowed, why] = this.targetingAllowed();
    const targeted = allowed && ad.id !== "house";
    const rev = targeted ? ad.cpc : 0.0;
    st.addAdEvent(ad, "click", rev, targeted);
    if (targeted) {
      this.award("ad conversion");
      st.addObservation("ad.clicked", narrate.render("ad.clicked", ad.advertiser, `$${fmtFixed(rev, 2)}`)[0], 3);
    }
    return { res: jsonResponse({ ...this.envelope(), summary: this.adPayload(), revenue: rev,
      points_awarded: targeted ? PTS["ad conversion"] : 0, advertiser: ad.advertiser, reason: why }), urgent: true };
  }

  redeem(body) {
    const tier = body.tier === undefined ? "" : body.tier;
    const pts = this.st.pointsTotal();
    const match = TIERS.find((t) => t.tier === tier);
    if (!match) return { res: jsonResponse({ error: "unknown tier" }, 400) };
    if (pts < match.at) return { res: jsonResponse({ error: "not enough points", need: match.at - pts }, 400) };
    this.st.redeem(tier);
    this.st.addEvent("reward_redeemed", tier);
    this.st.addObservation("reward.redeemed", `Subject redeemed the ${tier} reward. It cost us nothing and it ` +
      `took ${Math.floor(pts / 3)} engagement events to earn.`, 3);
    return { res: jsonResponse({ ...this.envelope(), rewards: this.rewardsPayload(), perk: match.perk }), urgent: true };
  }

  // One template, two very different documents. v1 never names a recipient; v2 names
  // every one, because Art. 13(1)(e) plus the EDPB transparency guidelines make naming
  // the default and categories the exception that has to be justified.
  policy(doc) {
    const row = this.st.getSession() || {};
    return policyPage({ doc, version: Number(row.version || 1), consent: this.st.getConsent() });
  }

  // Who is receiving anything right now, given the choices in force.
  partnersPayload() {
    const row = this.st.getSession() || {};
    const version = Number(row.version || 1);
    const live = partners.forConsent(this.st.getConsent(), version);
    const keys = ["name", "role", "sector", "location", "receives", "purpose", "basis", "transfer", "retention", "shares"];
    return {
      version,
      named: version === 2,
      count: live.length,
      recipients: live.map((r) => Object.fromEntries(keys.map((k) => [k, r[k]]))),
      advertiser_note: partners.ADVERTISER_NOTE,
      categories_only: version === 2 ? null : partners.CATEGORY_FALLBACK,
    };
  }

  // ---- test-only routes (the worker forwards these only when DEV is "1") ------------------
  async dev(url) {
    this.load();
    const op = url.pathname.slice(7);
    const J = (v) => new Response(JSON.stringify(v, null, 1), { headers: { "Content-Type": "application/json" } });
    if (op === "stats") {
      const tables = {};
      for (const r of this.ctx.storage.sql.exec("SELECT name FROM sqlite_master WHERE type='table'").toArray()) {
        if (r.name.startsWith("_cf_") || r.name.startsWith("sqlite_")) continue;
        tables[r.name] = this.ctx.storage.sql.exec(`SELECT COUNT(*) AS n FROM "${r.name.replace(/"/g, '""')}"`).one().n;
      }
      return J({ gone: this.gone, instanceAt: this.instanceAt, erased: this.readMeta().erased ?? null,
        rowsWritten: this.st.rowsWritten, writtenBy: this.st.writtenBy, flushes: this.flushes, dirty: this.st.hasDirty(),
        persistOk: this.persistOk, lastActive: this.lastActive, savedActive: this.savedActive,
        lastPostAt: this.lastPostAt, dirtySince: this.dirtySince, now: Date.now(),
        alarm: await this.ctx.storage.getAlarm(), tables, memory: this.st.tableCounts() });
    }
    if (op === "flush") {
      this.flush();
      return J({ rowsWritten: this.st.rowsWritten });
    }
    if (op === "evict") {
      // Forget everything held in memory without writing it, as an eviction would.
      this.dirtySince = 0;
      this.st = null;
      return J({ evicted: true });
    }
    if (op === "age") {
      // Pretend the visitor was last active `days` days ago (for an erased visitor: erased then).
      const days = Number(url.searchParams.get("days") || 8);
      this.flush();
      const t = nowTs() - days * 86400;
      this.lastActive = t;
      this.savedActive = t;
      if (this.st && this.persistOk) this.writeMeta("lastActive", t);
      if (this.readMeta().erased !== undefined) this.ctx.storage.sql.exec("UPDATE _meta SET v = ? WHERE k = 'erased'", String(t));
      return J({ lastActive: t });
    }
    if (op === "alarm") {
      await this.alarm();
      const left = this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' " +
        "AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name <> '__miniflare_do_name'").one().n;
      return J({ ranAlarm: true, tablesLeft: left, alarm: await this.ctx.storage.getAlarm() });
    }
    return J({ error: "unknown dev route" });
  }
}
