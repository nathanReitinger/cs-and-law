// The pizza poll from class (app.py, a Flask app), hosted on Cloudflare. Same routes and
// pages as the Flask app:
//   GET  /                 the poll; ?variant=fixed, open, filtered, or hawaiian
//   GET  /results-partial  the results panel, which the page refreshes every 4 s
//   POST /vote, /close, /reset
// plus the class-session routes from ../../_shared/rooms.js (/session/new, /join/<code>, ...).
//
// Each room (the public room, or one class session) is a Durable Object that keeps its four
// polls in memory. It reads SQLite once when it starts, and writes only when a vote, a new
// pizza, closing, or resetting changes something. Refreshing the results reads nothing.

import { sessionRoutes, currentRoom, serveRoom, limitRequest, RoomBase } from "../../_shared/rooms.js";
import {
  VARIANTS,
  DEFAULT_VARIANT,
  PERMANENT_PIZZAS,
  MAX_CUSTOM_NAME_LEN,
  FILTERED,
  cleanVariant,
  pyStrip,
  pyHead,
  nocaseKey,
  cmpPizzas,
  computeResults,
  winnersOf,
} from "./poll.js";
import { renderIndex, renderResults, errorPage, redirectPage } from "./templates.js";

// There is no separate instructor page: anyone in a room can close or reset its polls, as in class.
const APP = { appName: "Pizza poll", instructorPath: "/", position: "right" };

// The Flask app's routes, the methods each accepts, and the Allow header Flask sent with a 405.
const ROUTES = new Map([
  ["/", { methods: ["GET", "HEAD"], allow: "GET, OPTIONS, HEAD" }],
  ["/results-partial", { methods: ["GET", "HEAD"], allow: "GET, OPTIONS, HEAD" }],
  ["/vote", { methods: ["POST"], allow: "OPTIONS, POST" }],
  ["/close", { methods: ["POST"], allow: "OPTIONS, POST" }],
  ["/reset", { methods: ["POST"], allow: "OPTIONS, POST" }],
]);

const FLASH_TTL = 2 * 60 * 1000;
const MAX_FLASHES = 500;
const MAX_FORM_BYTES = 64 * 1024;

// --- responses ------------------------------------------------------------------------------

function html(body, status = 200, headers = {}) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

// Werkzeug's own error pages, with the same text.
const notFound = () =>
  html(errorPage(404, "Not Found", "The requested URL was not found on the server. If you entered the URL manually please check your spelling and try again."), 404);
const methodNotAllowed = (allow) =>
  html(errorPage(405, "Method Not Allowed", "The method is not allowed for the requested URL."), 405, { Allow: allow });
const serverError = () =>
  html(errorPage(500, "Internal Server Error", "The server encountered an internal error and was unable to complete your request. Either the server is overloaded or there is an error in the application."), 500);

// Flask's redirect(): a 302 with a short HTML body.
const redirectTo = (location) => html(redirectPage(location), 302, { Location: location });
const indexUrl = (variant) => `/?variant=${encodeURIComponent(variant)}`;

const randomHex = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

// --- forms ----------------------------------------------------------------------------------

// The worker reads a post's body before passing it to the room: at most `limit` bytes, or null
// if it is longer. (A room that stopped reading a longer body part way would break the stream.)
async function readBody(request, limit) {
  if (Number(request.headers.get("Content-Length") || 0) > limit) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return bytes;
}

// request.form in Flask: url-encoded or multipart fields; anything else gives an empty form.
async function readForm(request) {
  const contentType = request.headers.get("Content-Type") || "";
  const type = contentType.split(";")[0].trim().toLowerCase();
  const bytes = await request.arrayBuffer();
  if (type === "application/x-www-form-urlencoded") return new URLSearchParams(new TextDecoder().decode(bytes));
  if (type === "multipart/form-data") {
    try {
      return await new Response(bytes, { headers: { "Content-Type": contentType } }).formData();
    } catch {
      return new URLSearchParams();
    }
  }
  return new URLSearchParams();
}

// request.form.get(name): the first text value, or null.
function formGet(form, name) {
  for (const v of form.getAll(name)) if (typeof v === "string") return v;
  return null;
}

// --- one poll in memory -----------------------------------------------------------------------

// pizzas: the list in get_pizzas() order; lower: lowercased name -> name (resolve_choice's
// lookup); tally: name -> 1st and 2nd choice counts; voters: number of votes; view: the
// rendered results panel, kept until something changes.
function emptyPoll(variant) {
  const poll = { pizzas: [], lower: new Map(), tally: new Map(), voters: 0, closed: false, view: null };
  for (const name of PERMANENT_PIZZAS[variant] || []) listPizza(poll, name, true);
  poll.pizzas.sort(cmpPizzas);
  return poll;
}

function listPizza(poll, name, pinned) {
  if (poll.tally.has(name)) return null;
  const pizza = { name, pinned, key: nocaseKey(name) };
  poll.pizzas.push(pizza);
  if (!poll.lower.has(name.toLowerCase())) poll.lower.set(name.toLowerCase(), name);
  poll.tally.set(name, { first: 0, second: 0 });
  return pizza;
}

// --- the room -------------------------------------------------------------------------------

export class Room extends RoomBase {
  constructor(ctx, env) {
    super(ctx, env);
    this.polls = null; // the four polls, loaded from SQLite on the first request
    this.flashes = new Map(); // one-time token -> { items: [[category, message]], expires }
  }

  // The room's storage was just deleted (the public room's daily reset, or an unused session).
  onReset() {
    this.polls = null;
    this.flashes.clear();
  }

  async handle(request) {
    const url = new URL(request.url);
    if (this.env.DEV === "1" && url.pathname === "/__dev/alarm") return this.devAlarm(url);

    const post = request.method === "POST";
    const form = post ? await readForm(request) : null;
    const polls = this.load();

    if (!post && url.pathname === "/") return this.index(polls, url);
    if (!post && url.pathname === "/results-partial") return this.resultsPartial(polls, url);
    if (post && url.pathname === "/vote") return this.vote(polls, form);
    if (post && url.pathname === "/close") return this.close(polls, form);
    if (post && url.pathname === "/reset") return this.reset(polls, form);
    return notFound();
  }

  // Tables are created on first use, and again after a reset deleted them.
  load() {
    if (this.polls) return this.polls;
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS pizzas (variant TEXT NOT NULL, name TEXT NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS votes (variant TEXT NOT NULL, first_choice TEXT NOT NULL, second_choice TEXT NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS poll_state (variant TEXT PRIMARY KEY, is_closed INTEGER NOT NULL) WITHOUT ROWID");

    const polls = {};
    for (const variant of Object.keys(VARIANTS)) polls[variant] = emptyPoll(variant);
    for (const row of sql.exec("SELECT variant, name FROM pizzas")) {
      if (Object.hasOwn(polls, row.variant)) listPizza(polls[row.variant], row.name, false);
    }
    for (const poll of Object.values(polls)) poll.pizzas.sort(cmpPizzas);
    const votes = sql.exec(
      "SELECT variant, first_choice, second_choice, COUNT(*) AS n FROM votes GROUP BY variant, first_choice, second_choice",
    );
    for (const row of votes) {
      if (!Object.hasOwn(polls, row.variant)) continue;
      const poll = polls[row.variant];
      poll.voters += row.n;
      const first = poll.tally.get(row.first_choice);
      if (first) first.first += row.n;
      const second = poll.tally.get(row.second_choice);
      if (second) second.second += row.n;
    }
    for (const row of sql.exec("SELECT variant, is_closed FROM poll_state")) {
      if (Object.hasOwn(polls, row.variant)) polls[row.variant].closed = Boolean(row.is_closed);
    }
    this.polls = polls;
    return polls;
  }

  // The results panel and the winners, computed once per change.
  view(variant, poll) {
    if (!poll.view) {
      const cfg = VARIANTS[variant];
      const results = computeResults(variant, poll);
      poll.view = {
        resultsHtml: renderResults({
          results,
          totalVoters: poll.voters,
          weighted: cfg.formula !== null,
          alwaysShowResults: cfg.always_show_results,
        }),
        winners: winnersOf(results),
      };
    }
    return poll.view;
  }

  // --- routes ---------------------------------------------------------------------------------

  index(polls, url) {
    const variant = cleanVariant(url.searchParams.get("variant") ?? DEFAULT_VARIANT);
    const poll = polls[variant];
    const cfg = VARIANTS[variant];
    const view = this.view(variant, poll);
    const flashes = this.takeFlashes(url.searchParams.get("flash"));
    return html(
      renderIndex({
        variant,
        weighted: cfg.formula !== null,
        variantNote: cfg.note,
        allowCustom: cfg.allow_custom,
        alwaysShowResults: cfg.always_show_results,
        pizzas: poll.pizzas,
        resultsHtml: view.resultsHtml,
        totalVoters: poll.voters,
        closed: poll.closed,
        winners: view.winners,
        messages: flashes.filter(([category]) => category === "message").map(([, m]) => m),
        filteredRejections: flashes.filter(([category]) => category === "filtered").map(([, m]) => m),
      }),
    );
  }

  resultsPartial(polls, url) {
    const variant = cleanVariant(url.searchParams.get("variant") ?? DEFAULT_VARIANT);
    return html(this.view(variant, polls[variant]).resultsHtml);
  }

  vote(polls, form) {
    const variant = cleanVariant(formGet(form, "variant") ?? DEFAULT_VARIANT);
    const poll = polls[variant];

    if (poll.closed) {
      return this.redirectWithFlash(variant, "message", "This poll is closed and no longer accepting votes.");
    }

    const firstCustomRaw = formGet(form, "first_choice_custom") ?? "";
    const secondCustomRaw = formGet(form, "second_choice_custom") ?? "";

    const firstChoice = this.resolveChoice(variant, poll, formGet(form, "first_choice") ?? "", firstCustomRaw);
    const secondChoice = this.resolveChoice(variant, poll, formGet(form, "second_choice") ?? "", secondCustomRaw);

    if (firstChoice === FILTERED || secondChoice === FILTERED) {
      const rejectedName = pyStrip(firstChoice === FILTERED ? firstCustomRaw : secondCustomRaw);
      return this.redirectWithFlash(variant, "filtered", pyHead(rejectedName, MAX_CUSTOM_NAME_LEN));
    }

    if (firstChoice === null || secondChoice === null) {
      return this.redirectWithFlash(variant, "message", "Please choose two pizzas (or type your own, if this variant allows it).");
    }

    if (firstChoice === secondChoice) {
      return this.redirectWithFlash(variant, "message", "Your 1st and 2nd choice must be different pizzas.");
    }

    this.ctx.storage.sql.exec(
      "INSERT INTO votes (variant, first_choice, second_choice) VALUES (?, ?, ?)",
      variant,
      firstChoice,
      secondChoice,
    );
    poll.voters += 1;
    poll.tally.get(firstChoice).first += 1;
    poll.tally.get(secondChoice).second += 1;
    poll.view = null;
    return redirectTo(indexUrl(variant));
  }

  // resolve_choice(): a pizza name for this variant, null for an invalid pick, or FILTERED
  // when a new submission was randomly rejected. A new name is added to the list for everyone.
  resolveChoice(variant, poll, rawValue, customValue) {
    const cfg = VARIANTS[variant];
    if (rawValue === "__other__") {
      if (!cfg.allow_custom) return null;
      const custom = pyHead(pyStrip(customValue || ""), MAX_CUSTOM_NAME_LEN);
      if (!custom) return null;
      const existing = poll.lower.get(custom.toLowerCase());
      if (existing !== undefined) return existing;

      const rejectChance = cfg.filter_reject_chance;
      if (rejectChance && Math.random() < rejectChance) return FILTERED;

      this.addPizza(variant, poll, custom);
      return custom;
    }
    return rawValue ? (poll.lower.get(rawValue.toLowerCase()) ?? null) : null;
  }

  // add_pizza(): INSERT OR IGNORE.
  addPizza(variant, poll, name) {
    const pizza = listPizza(poll, name, false);
    if (!pizza) return;
    this.ctx.storage.sql.exec("INSERT INTO pizzas (variant, name) VALUES (?, ?)", variant, name);
    // Move it from the end of the list to its place in get_pizzas() order.
    poll.pizzas.pop();
    let lo = 0;
    let hi = poll.pizzas.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cmpPizzas(poll.pizzas[mid], pizza) <= 0) lo = mid + 1;
      else hi = mid;
    }
    poll.pizzas.splice(lo, 0, pizza);
    poll.view = null;
  }

  close(polls, form) {
    const variant = cleanVariant(formGet(form, "variant") ?? DEFAULT_VARIANT);
    const poll = polls[variant];
    if (!poll.closed) {
      this.ctx.storage.sql.exec(
        "INSERT INTO poll_state (variant, is_closed) VALUES (?, 1) ON CONFLICT (variant) DO UPDATE SET is_closed = 1",
        variant,
      );
      poll.closed = true;
    }
    return redirectTo(indexUrl(variant));
  }

  // Clears the variant's votes and the pizzas people added, and reopens it.
  reset(polls, form) {
    const variant = cleanVariant(formGet(form, "variant") ?? DEFAULT_VARIANT);
    const poll = polls[variant];
    const sql = this.ctx.storage.sql;
    if (poll.voters > 0) sql.exec("DELETE FROM votes WHERE variant = ?", variant);
    if (poll.pizzas.some((p) => !p.pinned)) sql.exec("DELETE FROM pizzas WHERE variant = ?", variant);
    if (poll.closed) sql.exec("UPDATE poll_state SET is_closed = 0 WHERE variant = ?", variant);
    polls[variant] = emptyPoll(variant);
    return redirectTo(indexUrl(variant));
  }

  // --- flash messages ---------------------------------------------------------------------

  // Flask kept flash messages in its session cookie. Here they wait in memory under a one-time
  // token, which the redirect puts in the page's address, for at most two minutes.
  redirectWithFlash(variant, category, message) {
    const now = Date.now();
    for (const [token, f] of this.flashes) {
      if (f.expires > now && this.flashes.size < MAX_FLASHES) break;
      this.flashes.delete(token);
    }
    const token = randomHex(8);
    this.flashes.set(token, { items: [[category, message]], expires: now + FLASH_TTL });
    return redirectTo(`${indexUrl(variant)}&flash=${token}`);
  }

  takeFlashes(token) {
    const f = token ? this.flashes.get(token) : undefined;
    if (!f) return [];
    this.flashes.delete(token);
    return f.expires > Date.now() ? f.items : [];
  }

  // --- local testing only (wrangler dev --var DEV:1) ----------------------------------------

  // Runs the room's alarm now: the public room empties itself; with ?expire=1, a class
  // session is treated as unused for 30 days and deleted.
  async devAlarm(url) {
    if (url.searchParams.get("expire") === "1") {
      const meta = await this.getMeta();
      if (meta) {
        meta.lastActive = 0;
        meta.created = 0;
      }
    }
    await this.alarm();
    return new Response("alarm() ran\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
}

// --- the worker -------------------------------------------------------------------------------

// rooms.js allows 600 requests a minute from one address. Students in one classroom share
// one address, and 40 of them refreshing results every 4 s already make 600 requests a
// minute. So the results refresh has its own allowance of 600 a minute, under a separate
// key, and can never use up the allowance for page loads and votes.
async function limitResults(request, env) {
  if (!env.PER_IP) return null;
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const { success } = await env.PER_IP.limit({ key: "results:" + ip });
  if (success) return null;
  return new Response("Too many requests from this network. Wait a minute and try again.", {
    status: 429,
    headers: { "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" },
  });
}

// The pages from rooms.js (start a session, unknown session code) declare no icon, so browsers
// request /favicon.ico, log a 404, and spend a worker request. Declare none, as the poll page does.
function withNoIcon(res) {
  if (!(res.headers.get("Content-Type") || "").includes("text/html")) return res;
  return new HTMLRewriter()
    .on("head", { element(el) { el.append('<link rel="icon" href="data:,">', { html: true }); } })
    .transform(res);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const limited = url.pathname === "/results-partial" ? await limitResults(request, env) : await limitRequest(request, env);
      if (limited) return limited;

      const session = await sessionRoutes(request, env, APP);
      if (session) return withNoIcon(session);

      const room = currentRoom(request);
      if (env.DEV === "1" && url.pathname === "/__dev/alarm") return await serveRoom(request, env, room, { ...APP, bar: false });

      const route = ROUTES.get(url.pathname);
      if (!route) return notFound();
      if (request.method === "OPTIONS") return new Response(null, { headers: { Allow: route.allow } });
      if (!route.methods.includes(request.method)) return methodNotAllowed(route.allow);
      if (request.method === "POST") {
        const body = await readBody(request, MAX_FORM_BYTES);
        if (!body) return new Response("Too large.", { status: 413, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        // redirect: "manual", as on the incoming request, so the room's 302 reaches the browser.
        request = new Request(request.url, { method: "POST", headers: request.headers, body, redirect: "manual" });
      }
      return await serveRoom(request, env, room, { ...APP, bar: url.pathname === "/" });
    } catch {
      return serverError();
    }
  },
};
