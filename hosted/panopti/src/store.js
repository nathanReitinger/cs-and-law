// Persistence for one Panopti visitor, ported from the class version's store.py.
//
// The class version kept every visitor in one panopti.db and wrote each change straight to
// it. Here each visitor has a Durable Object with its own SQLite database holding the same
// tables and columns. The object keeps the visitor's rows in memory, answers every request
// from memory, and writes the rows that changed in one batch (see Visitor.scheduleFlush in
// visitor.js). Methods keep store.py's names and behaviour so visitor.js reads like app.py.
//
// Differences from store.py, all for the free plan's 100,000 rows written a day:
//   - no AUTOINCREMENT and no secondary indexes (each costs an extra row per insert), and the
//     tables with a text primary key are WITHOUT ROWID. The columns are unchanged, so the
//     schema the access pack prints (PRAGMA table_info) is the same.
//   - emptying a table (version switch, reset, erasure) drops it, which costs no row writes,
//     instead of deleting row by row, which costs one each. Dropped tables are recreated the
//     next time a row is written to them.
//   - consecutive point awards for the same reason between two writes are stored as one row.

import { now as nowTs, pyDumps, sha256hex } from "./util.js";

// name -> [column definitions, primary key columns, WITHOUT ROWID]
const SPECS = {
  sessions: ["sid TEXT PRIMARY KEY, created REAL, version INTEGER DEFAULT 1, consent TEXT DEFAULT '{}', " +
    "restricted INTEGER DEFAULT 0, automated_stopped INTEGER DEFAULT 0, objected INTEGER DEFAULT 0, " +
    "withdrawn INTEGER DEFAULT 0, erased INTEGER DEFAULT 0, erased_at REAL, wallet TEXT", ["sid"], true],
  identity: ["id INTEGER PRIMARY KEY, sid TEXT, field TEXT, value TEXT, captured_by TEXT, first_seen REAL, " +
    "updated REAL", ["id"], false],
  device: ["sid TEXT PRIMARY KEY, payload TEXT, ip TEXT, updated REAL", ["sid"], true],
  telemetry: ["sid TEXT PRIMARY KEY, travel_px REAL DEFAULT 0, samples INTEGER DEFAULT 0, speed REAL DEFAULT 0, " +
    "x INTEGER DEFAULT 0, y INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, rage INTEGER DEFAULT 0, " +
    "scroll_max REAL DEFAULT 0, keystrokes INTEGER DEFAULT 0, backspaces INTEGER DEFAULT 0, " +
    "copies INTEGER DEFAULT 0, blurs INTEGER DEFAULT 0, blur_ms REAL DEFAULT 0, last_seen REAL", ["sid"], true],
  views: ["sid TEXT, token_id TEXT, views INTEGER DEFAULT 0, dwell_ms REAL DEFAULT 0, PRIMARY KEY (sid, token_id)",
    ["sid", "token_id"], true],
  searches: ["id INTEGER PRIMARY KEY, sid TEXT, ts REAL, q TEXT", ["id"], false],
  cart: ["sid TEXT, token_id TEXT, qty INTEGER, PRIMARY KEY (sid, token_id)", ["sid", "token_id"], true],
  orders: ["id INTEGER PRIMARY KEY, sid TEXT, ts REAL, total REAL, items TEXT, name TEXT, addr TEXT", ["id"], false],
  events: ["id INTEGER PRIMARY KEY, sid TEXT, ts REAL, type TEXT, detail TEXT", ["id"], false],
  inferences: ["sid TEXT, key TEXT, value TEXT, confidence REAL, note TEXT, computed REAL, PRIMARY KEY (sid, key)",
    ["sid", "key"], true],
  wallet_links: ["sid TEXT, address TEXT, linked_name TEXT, ts REAL, PRIMARY KEY (sid, address)",
    ["sid", "address"], true],
  exports: ["id INTEGER PRIMARY KEY, sid TEXT, ts REAL, recipient TEXT, summary TEXT", ["id"], false],
  suppression: ["hash TEXT PRIMARY KEY, created REAL", ["hash"], true],
  signals: ["sid TEXT, key TEXT, value TEXT, hits INTEGER DEFAULT 1, first_seen REAL, updated REAL, " +
    "PRIMARY KEY (sid, key)", ["sid", "key"], true],
  points: ["id INTEGER PRIMARY KEY, sid TEXT, ts REAL, reason TEXT, amount INTEGER", ["id"], false],
  rewards: ["sid TEXT, tier TEXT, redeemed_at REAL, PRIMARY KEY (sid, tier)", ["sid", "tier"], true],
  ad_events: ["id INTEGER PRIMARY KEY, sid TEXT, ts REAL, ad_id TEXT, kind TEXT, advertiser TEXT, segment TEXT, " +
    "revenue REAL DEFAULT 0, targeted INTEGER DEFAULT 1", ["id"], false],
  observations: ["id INTEGER PRIMARY KEY, sid TEXT, ts REAL, key TEXT, text TEXT, tier INTEGER DEFAULT 0",
    ["id"], false],
};
export const TABLE_NAMES = Object.keys(SPECS);

const COLUMNS = {};
const DEFAULTS = {};
for (const [name, [ddl]] of Object.entries(SPECS)) {
  COLUMNS[name] = [];
  DEFAULTS[name] = {};
  for (const part of ddl.split(/,\s*(?![^()]*\))/)) {
    const m = part.trim().match(/^(\w+)\s+(TEXT|REAL|INTEGER)(?:.*DEFAULT\s+('[^']*'|[\d.]+))?/);
    if (!m) continue;
    COLUMNS[name].push(m[1]);
    DEFAULTS[name][m[1]] = m[3] === undefined ? null : m[3].startsWith("'") ? m[3].slice(1, -1) : Number(m[3]);
  }
}

export const DEFAULT_CONSENT = { decided: false, analytics: false, ads: false, profiling: false, share: false, essential: true };
export const IDENTITY_FIELDS = ["name", "email", "phone", "addr1", "city", "zip"];

// Most rows one visitor can accumulate in an append-only table (the class version had no
// limit). Well above what a visitor clicking around for an hour produces.
const CAPS = { identity: 300, searches: 500, orders: 200, events: 3000, exports: 50, points: 3000,
  ad_events: 3000, observations: 3000 };

const keyOf = (name, row) => SPECS[name][1].map((c) => row[c]).join("\u0001");
const isAppend = (name) => SPECS[name][1][0] === "id";
const clip = (v, n) => String(v).slice(0, n);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export class Store {
  constructor(storage, sid) {
    this.storage = storage;
    this.sql = storage.sql;
    this.sid = sid;
    this.rows = {}; // table -> Map(key -> row), in insertion order
    this.dirty = {}; // table -> Set(keys) changed since the last write
    this.saved = {}; // table -> Set(keys) present in SQLite
    this.nextId = {};
    for (const t of TABLE_NAMES) {
      this.rows[t] = new Map();
      this.dirty[t] = new Set();
      this.saved[t] = new Set();
      this.nextId[t] = 1;
    }
    this.sqlTables = new Set();
    this.rowsWritten = 0; // since this object started, for the dev-only stats route
    this.writtenBy = {}; // the same, by table
    this.mergeable = new Map(); // reason -> the unwritten points row a repeated award adds to
  }

  exec(query, ...bindings) {
    const cur = this.sql.exec(query, ...bindings);
    cur.toArray();
    this.rowsWritten += cur.rowsWritten;
    return cur;
  }

  // Read everything this visitor has into memory: one pass when the object starts.
  load() {
    const existing = this.sql.exec("SELECT name FROM sqlite_master WHERE type='table'").toArray().map((r) => r.name);
    for (const t of existing) if (SPECS[t]) this.sqlTables.add(t);
    for (const t of this.sqlTables) {
      for (const r of this.sql.exec(`SELECT * FROM ${t}`).toArray()) {
        const row = { ...r };
        const k = keyOf(t, row);
        this.rows[t].set(k, row);
        this.saved[t].add(k);
        if (isAppend(t) && row.id >= this.nextId[t]) this.nextId[t] = row.id + 1;
      }
    }
    return this.sqlTables.size > 0;
  }

  hasDirty() {
    for (const t of TABLE_NAMES) if (this.dirty[t].size) return true;
    return false;
  }

  ensureTable(t) {
    if (this.sqlTables.has(t)) return;
    const [ddl, , noRowid] = SPECS[t];
    this.exec(`CREATE TABLE IF NOT EXISTS ${t} (${ddl})${noRowid ? " WITHOUT ROWID" : ""}`);
    this.sqlTables.add(t);
  }

  // Write every changed row. One statement per row, all in one transaction.
  flush() {
    let wrote = 0;
    this.storage.transactionSync(() => {
      for (const t of TABLE_NAMES) {
        const dirty = this.dirty[t];
        if (!dirty.size) continue;
        const cols = COLUMNS[t];
        const pk = SPECS[t][1];
        const upsert = `INSERT INTO ${t} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")}) ` +
          `ON CONFLICT(${pk.join(", ")}) DO UPDATE SET ` +
          cols.filter((c) => !pk.includes(c)).map((c) => `${c}=excluded.${c}`).join(", ");
        const del = `DELETE FROM ${t} WHERE ${pk.map((c) => `${c}=?`).join(" AND ")}`;
        for (const k of dirty) {
          const row = this.rows[t].get(k);
          if (row) {
            this.ensureTable(t);
            const cur = this.exec(upsert, ...cols.map((c) => (row[c] === undefined ? null : row[c])));
            this.writtenBy[t] = (this.writtenBy[t] || 0) + cur.rowsWritten;
            this.saved[t].add(k);
            wrote++;
          } else if (this.saved[t].has(k) && this.sqlTables.has(t)) {
            this.exec(del, ...k.split("\u0001").map((v, i) => (SPECS[t][1][i] === "id" ? Number(v) : v)));
            this.saved[t].delete(k);
            wrote++;
          }
        }
        dirty.clear();
      }
    });
    this.mergeable.clear();
    return wrote;
  }

  // ---- generic row helpers ------------------------------------------------
  put(t, row) {
    const k = keyOf(t, row);
    this.rows[t].set(k, row);
    this.dirty[t].add(k);
    return row;
  }

  append(t, fields) {
    if (CAPS[t] !== undefined && this.rows[t].size >= CAPS[t]) return null;
    const row = { ...DEFAULTS[t], ...fields, id: this.nextId[t]++, sid: this.sid };
    return this.put(t, row);
  }

  remove(t, row) {
    const k = keyOf(t, row);
    if (this.rows[t].delete(k)) this.dirty[t].add(k);
  }

  all(t) {
    return Array.from(this.rows[t].values());
  }

  count(t) {
    return this.rows[t].size;
  }

  // Empty a table now: in memory, and in SQLite by dropping it (see the header).
  clearTable(t) {
    const n = this.rows[t].size;
    this.rows[t].clear();
    this.dirty[t].clear();
    if (this.sqlTables.has(t) && this.saved[t].size) {
      this.exec(`DROP TABLE IF EXISTS ${t}`);
      this.sqlTables.delete(t);
    }
    this.saved[t].clear();
    if (t === "points") this.mergeable.clear();
    return n;
  }

  // ---- session ------------------------------------------------------------
  ensureSession(version = 1) {
    if (this.rows.sessions.size) return;
    const t = nowTs();
    this.put("sessions", { ...DEFAULTS.sessions, sid: this.sid, created: t, version, consent: pyDumps(DEFAULT_CONSENT) });
    if (!this.rows.telemetry.size) this.put("telemetry", { ...DEFAULTS.telemetry, sid: this.sid, last_seen: t });
  }

  getSession() {
    const r = this.rows.sessions.values().next().value;
    return r ? { ...r } : null;
  }

  setSession(fields) {
    const r = this.rows.sessions.values().next().value;
    if (!r) return;
    Object.assign(r, fields);
    this.dirty.sessions.add(keyOf("sessions", r));
  }

  setConsent(consent) {
    this.setSession({ consent: pyDumps(consent) });
  }

  getConsent() {
    const s = this.getSession() || {};
    try {
      const c = JSON.parse(s.consent || "{}");
      return c && Object.keys(c).length ? c : { ...DEFAULT_CONSENT };
    } catch {
      return { ...DEFAULT_CONSENT };
    }
  }

  // Start a clean session, keeping the same visitor. Used by the version switch and reset.
  resetSession(version) {
    this.wipe(false);
    this.clearTable("sessions");
    this.ensureSession(version);
    this.setSession({ version });
  }

  // ---- ingest --------------------------------------------------------------
  saveDevice(payload, ip) {
    this.put("device", { sid: this.sid, payload: pyDumps(payload), ip, updated: nowTs() });
  }

  getDevice() {
    const r = this.rows.device.values().next().value;
    if (!r) return [{}, null];
    try {
      return [JSON.parse(r.payload) || {}, r.ip];
    } catch {
      return [{}, r.ip];
    }
  }

  bumpTelemetry(t) {
    let r = this.rows.telemetry.values().next().value;
    if (!r) r = this.put("telemetry", { ...DEFAULTS.telemetry, sid: this.sid });
    r.travel_px += num(t.travel);
    r.samples += num(t.samples);
    r.speed = num(t.speed);
    r.x = num(t.x);
    r.y = num(t.y);
    r.clicks += num(t.clicks);
    r.rage += num(t.rage);
    r.scroll_max = Math.max(r.scroll_max, num(t.scroll));
    r.keystrokes += num(t.keys);
    r.backspaces += num(t.backspaces);
    r.copies += num(t.copies);
    r.blurs += num(t.blurs);
    r.blur_ms += num(t.blurMs);
    r.last_seen = nowTs();
    this.dirty.telemetry.add(keyOf("telemetry", r));
  }

  getTelemetry() {
    const r = this.rows.telemetry.values().next().value;
    return r ? { ...r } : {};
  }

  // views: {token_id: {v: n, d: ms}}; only real tokens are kept.
  bumpViews(views, products) {
    for (const [tid, d] of Object.entries(views || {})) {
      if (!products[tid] || !d || typeof d !== "object") continue;
      const k = keyOf("views", { sid: this.sid, token_id: tid });
      let r = this.rows.views.get(k);
      if (!r) r = this.put("views", { sid: this.sid, token_id: tid, views: 0, dwell_ms: 0 });
      r.views += Math.trunc(num(d.v));
      r.dwell_ms += num(d.d);
      this.dirty.views.add(k);
    }
  }

  getViews() {
    return this.all("views").map((r) => ({ token_id: r.token_id, views: r.views, dwell_ms: r.dwell_ms }))
      .sort((a, b) => b.dwell_ms - a.dwell_ms);
  }

  addSearch(q) {
    this.append("searches", { ts: nowTs(), q });
  }

  getSearches() {
    return this.all("searches").map((r) => r.q);
  }

  setCart(tokenId, qty) {
    const k = keyOf("cart", { sid: this.sid, token_id: tokenId });
    const r = this.rows.cart.get(k);
    if (qty <= 0) {
      if (r) this.remove("cart", r);
    } else if (r) {
      r.qty = qty;
      this.dirty.cart.add(k);
    } else {
      this.put("cart", { sid: this.sid, token_id: tokenId, qty });
    }
  }

  // Ordered by token id, as SQLite returned them through the primary key index.
  getCart() {
    return this.all("cart").map((r) => ({ token_id: r.token_id, qty: r.qty }))
      .sort((a, b) => (a.token_id < b.token_id ? -1 : a.token_id > b.token_id ? 1 : 0));
  }

  clearCart() {
    for (const r of this.all("cart")) this.remove("cart", r);
  }

  // Append values rather than overwrite them. Every distinct value a field has ever held
  // stays as its own row, with how we got it and when we first saw it.
  saveIdentity(fields, capturedBy) {
    const t = nowTs();
    for (const [field, raw] of Object.entries(fields)) {
      if (!IDENTITY_FIELDS.includes(field)) continue;
      const value = String(raw ?? "").trim();
      if (!value) continue;
      const v = value.slice(0, 160);
      const hit = this.all("identity").find((r) => r.field === field && r.value === v);
      if (hit) {
        hit.updated = t;
        this.dirty.identity.add(keyOf("identity", hit));
      } else {
        this.append("identity", { field, value: v, captured_by: capturedBy, first_seen: t, updated: t });
      }
    }
  }

  // Keystroke capture: replace the growing prefix instead of keeping every half-typed
  // fragment, but still keep earlier completed values.
  saveIdentityPartial(field, raw, capturedBy) {
    const value = String(raw ?? "").trim().slice(0, 160);
    if (!IDENTITY_FIELDS.includes(field)) return;
    const t = nowTs();
    const rows = this.all("identity").filter((r) => r.field === field && String(r.captured_by || "").startsWith("keystroke"))
      .sort((a, b) => b.id - a.id);
    for (const r of rows) if (value.startsWith(r.value) || r.value.startsWith(value)) this.remove("identity", r);
    if (value) {
      const hit = this.all("identity").find((r) => r.field === field && r.value === value);
      if (hit) {
        hit.updated = t;
        this.dirty.identity.add(keyOf("identity", hit));
      } else {
        this.append("identity", { field, value, captured_by: capturedBy, first_seen: t, updated: t });
      }
    }
  }

  // {field: [{value, captured_by, first_seen}, ...]}: every value ever held.
  getIdentityMulti() {
    const out = {};
    const rows = this.all("identity").sort((a, b) => (a.field < b.field ? -1 : a.field > b.field ? 1 : a.id - b.id));
    for (const r of rows) (out[r.field] ||= []).push({ value: r.value, captured_by: r.captured_by, first_seen: r.first_seen });
    return out;
  }

  // The single most recent value per field.
  getIdentity() {
    const out = {};
    for (const r of this.all("identity").sort((a, b) => a.id - b.id)) out[r.field] = r.value;
    return out;
  }

  // ---- signals and the observation log --------------------------------------
  // Upsert raw signals: [[key, value], ...]. Returns the keys seen for the first time.
  recordSignals(pairs, maxKeys = Infinity) {
    const t = nowTs();
    const fresh = [];
    for (const [rawKey, rawValue] of pairs) {
      const key = clip(rawKey, 60);
      const value = rawValue === null || rawValue === undefined ? "" : clip(pyValue(rawValue), 200);
      const k = keyOf("signals", { sid: this.sid, key });
      const r = this.rows.signals.get(k);
      if (!r) {
        if (this.rows.signals.size >= maxKeys) continue;
        this.put("signals", { sid: this.sid, key, value, hits: 1, first_seen: t, updated: t });
        fresh.push(key);
      } else {
        r.value = value;
        r.hits += 1;
        r.updated = t;
        this.dirty.signals.add(k);
      }
    }
    return fresh;
  }

  getSignals() {
    const out = {};
    for (const r of this.all("signals").sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))) {
      out[r.key] = { value: r.value, hits: r.hits, first_seen: r.first_seen };
    }
    return out;
  }

  addObservation(key, text, tier = 0) {
    this.append("observations", { ts: nowTs(), key: clip(key, 60), text: clip(text, 400), tier: Math.trunc(tier) });
  }

  getObservations(limit = 400, sinceId = 0) {
    const out = [];
    const rows = this.all("observations");
    for (let i = rows.length - 1; i >= 0 && out.length < limit; i--) {
      const r = rows[i];
      if (r.id > sinceId) out.push({ id: r.id, ts: r.ts, key: r.key, text: r.text, tier: r.tier });
    }
    return out;
  }

  countObservations() {
    return this.rows.observations.size;
  }

  // Engagement pays, in a currency we mint ourselves and value at nothing.
  // Awards for the same reason between two writes share one row (the class version added a
  // row per award); totals and the breakdown by reason are the same.
  awardPoints(reason, amount) {
    if (!amount) return;
    reason = reason.slice(0, 60);
    const m = this.mergeable.get(reason);
    if (m && this.rows.points.get(keyOf("points", m)) === m && !this.saved.points.has(keyOf("points", m))) {
      m.amount += Math.trunc(amount);
      m.ts = nowTs();
      return;
    }
    const row = this.append("points", { ts: nowTs(), reason, amount: Math.trunc(amount) });
    if (row) this.mergeable.set(reason, row);
  }

  pointsTotal() {
    let t = 0;
    for (const r of this.rows.points.values()) t += r.amount;
    return t;
  }

  pointsBreakdown() {
    const by = new Map();
    for (const r of this.rows.points.values()) {
      const b = by.get(r.reason) || { reason: r.reason, points: 0, times: 0 };
      b.points += r.amount;
      b.times += 1;
      by.set(r.reason, b);
    }
    return Array.from(by.values()).sort((a, b) => b.points - a.points || (a.reason < b.reason ? -1 : 1));
  }

  redeem(tier) {
    const k = keyOf("rewards", { sid: this.sid, tier });
    if (!this.rows.rewards.has(k)) this.put("rewards", { sid: this.sid, tier, redeemed_at: nowTs() });
  }

  getRewards() {
    return this.all("rewards").sort((a, b) => a.redeemed_at - b.redeemed_at).map((r) => r.tier);
  }

  addAdEvent(ad, kind, revenue, targeted = true) {
    this.append("ad_events", { ts: nowTs(), ad_id: ad.id ?? null, kind, advertiser: ad.advertiser ?? null,
      segment: ad.segment ?? null, revenue: Number(revenue || 0), targeted: targeted ? 1 : 0 });
  }

  getAdEvents() {
    return this.all("ad_events").map((r) => ({ ...r }));
  }

  adSummary() {
    let n = 0, imps = 0, clicks = 0, rev = 0, targeted = 0;
    for (const e of this.rows.ad_events.values()) {
      n++;
      if (e.kind === "impression") imps++;
      if (e.kind === "click") clicks++;
      rev += e.revenue;
      if (e.kind === "impression" && e.targeted === 1) targeted++;
    }
    return { events: n, impressions: imps, clicks, revenue: Math.round(rev * 10000) / 10000, targeted };
  }

  linkWallet(address, name = null) {
    const k = keyOf("wallet_links", { sid: this.sid, address });
    const r = this.rows.wallet_links.get(k);
    if (r) {
      r.linked_name = name;
      this.dirty.wallet_links.add(k);
    } else {
      this.put("wallet_links", { sid: this.sid, address, linked_name: name, ts: nowTs() });
    }
  }

  getWalletLinks() {
    return this.all("wallet_links").map((r) => ({ address: r.address, linked_name: r.linked_name, ts: r.ts }))
      .sort((a, b) => (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
  }

  addOrder(total, items, name, addr) {
    const r = this.append("orders", { ts: nowTs(), total, items: pyDumps(items), name, addr });
    return r ? r.id : null;
  }

  getOrders() {
    return this.all("orders").map((r) => ({ id: r.id, ts: r.ts, total: r.total, items: r.items, name: r.name, addr: r.addr }));
  }

  addEvent(type, detail = "") {
    this.append("events", { ts: nowTs(), type, detail });
  }

  getEvents(limit = 500) {
    const rows = this.all("events");
    const out = [];
    for (let i = rows.length - 1; i >= 0 && out.length < limit; i--) {
      out.push({ ts: rows[i].ts, type: rows[i].type, detail: rows[i].detail });
    }
    return out;
  }

  countEvents() {
    return this.rows.events.size;
  }

  // Persist derived data, so that erasing it later means deleting real rows. A row is
  // rewritten only when what it says changed.
  saveInferences(inf) {
    const t = nowTs();
    for (const [k, v] of Object.entries(inf)) {
      if (!v || typeof v !== "object" || Array.isArray(v)) continue;
      const note = {};
      for (const [x, y] of Object.entries(v)) if (x !== "value" && x !== "confidence") note[x] = y;
      const row = { sid: this.sid, key: k, value: pyValue(v.value), confidence: Number(v.confidence || 0),
        note: pyDumps(note), computed: t };
      const key = keyOf("inferences", row);
      const old = this.rows.inferences.get(key);
      if (old && old.value === row.value && old.confidence === row.confidence && old.note === row.note) continue;
      this.put("inferences", row);
    }
  }

  getInferences() {
    return this.all("inferences").sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map((r) => ({ key: r.key, value: r.value, confidence: r.confidence, note: r.note }));
  }

  dropInferences() {
    const n = this.rows.inferences.size;
    for (const r of this.all("inferences")) this.remove("inferences", r);
    return n;
  }

  recordExport(recipient, summary) {
    this.append("exports", { ts: nowTs(), recipient, summary });
  }

  getExports() {
    return this.all("exports").map((r) => ({ recipient: r.recipient, ts: r.ts, summary: r.summary }));
  }

  // ---- erasure: every step below removes real rows and reports real counts ---------
  erasurePlan() {
    const steps = ERASURE_STEPS.map(([key, label]) => ({ key, label, kind: "delete" }));
    for (const [key, label, why] of RETAINED_STEPS) steps.push({ key, label, kind: "retain", why });
    steps.push({ key: "__finalise", label: "session record", kind: "delete" });
    return steps;
  }

  // Run exactly one step of the pipeline. Returns what actually happened.
  eraseStep(index) {
    const plan = this.erasurePlan();
    if (!(index >= 0 && index < plan.length)) return { done: true };
    const step = plan[index];
    if (step.kind === "retain") {
      if (step.key === "suppression") {
        const h = sha256hex("suppress:" + this.sid);
        const k = keyOf("suppression", { hash: h });
        if (!this.rows.suppression.has(k)) this.put("suppression", { hash: h, created: nowTs() });
        return { ...step, rows: 1, detail: `hash ${h.slice(0, 12)}… written` };
      }
      const n = this.count("orders");
      return { ...step, rows: n, detail: `${n} row${n === 1 ? "" : "s"} kept` };
    }
    if (step.key === "__finalise") {
      this.setSession({ erased: 1, erased_at: nowTs(), wallet: null, consent: pyDumps(DEFAULT_CONSENT),
        restricted: 0, automated_stopped: 0 });
      return { ...step, rows: 1, detail: "marked erased, profile cleared" };
    }
    const table = Object.fromEntries(ERASURE_STEPS.map(([k, , t]) => [k, t]))[step.key];
    const n = this.clearTable(table);
    return { ...step, rows: n, detail: `${n} row${n === 1 ? "" : "s"} dropped` };
  }

  // Drop everything for the session. Used by the version switch and reset.
  wipe(keepOrders = true) {
    const tables = ["telemetry", "events", "views", "searches", "inferences", "wallet_links", "exports", "cart",
      "device", "identity", "signals", "observations", "ad_events", "points", "rewards"];
    if (!keepOrders) tables.push("orders");
    for (const t of tables) this.clearTable(t);
  }

  // Live row counts, so the interface can show the database filling and emptying.
  tableCounts() {
    const out = {};
    for (const t of ["identity", "device", "telemetry", "views", "searches", "cart", "orders", "events", "inferences",
      "wallet_links", "exports", "signals", "observations", "ad_events", "points", "rewards"]) out[t] = this.count(t);
    out.suppression = this.count("suppression");
    return out;
  }

  // The schema for the access pack's appendix H: every table and column, from the same
  // definitions that create the tables (they are created on first write, so reading
  // sqlite_master would miss the ones not written yet).
  schemaColumns() {
    return [...TABLE_NAMES].sort().map((n) => [n, [...COLUMNS[n]]]);
  }
}

// Python's str() for a stored value.
function pyValue(v) {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export const ERASURE_STEPS = [
  ["ad_events", "advertising impressions, clicks and revenue", "ad_events"],
  ["points", "your loyalty points ledger", "points"],
  ["rewards", "rewards you redeemed", "rewards"],
  ["signals", "every signal your browser emitted", "signals"],
  ["observations", "the narrated observation log", "observations"],
  ["telemetry", "cursor and interaction telemetry", "telemetry"],
  ["events", "event stream", "events"],
  ["views", "token view and dwell history", "views"],
  ["searches", "search history", "searches"],
  ["inferences", "derived segments and inferences", "inferences"],
  ["wallet_links", "wallet address cluster", "wallet_links"],
  ["exports", "partner transfer log (recipients notified)", "exports"],
  ["cart", "abandoned cart", "cart"],
  ["device", "device fingerprint and network record", "device"],
  ["identity", "every name, email, address and phone ever typed", "identity"],
];
export const RETAINED_STEPS = [
  ["orders", "mint invoices and tax records", "RETAINED — legal obligation, 6 years"],
  ["suppression", "suppression hash (so you are never re-profiled)", "RETAINED — to give effect to this erasure"],
];
