// Profile construction, ported from the class version's profiler.py.
//
// Two switches change what happens here, and both stop work rather than hide it:
//
//   restricted        (Art. 18)  -> optional observation is not ingested at all.
//                                   Suppressed fields read "USER SELECTED PAUSE."
//                                   Strictly necessary processing continues, and
//                                   is labelled as such.
//
//   automated_stopped (Art. 22)  -> no inference, no demographic guessing, and
//                                   the inferences table is emptied. Every field
//                                   reads "USER SELECTED STOP." so you can still
//                                   see what we would have guessed.

import catalog from "./catalog.json";
import { commas, fmtFixed, now as nowTs, pyRound, sha256hex as h, strftime } from "./util.js";
import { pyStr } from "./narrate.js";

const PRODUCTS = catalog.products;

export const PAUSE = "USER SELECTED PAUSE.";
export const STOP = "USER SELECTED STOP.";

export const BUYERS = ["Adzumi DSP", "NorthBeam Audiences", "Clearfield Identity Graph",
  "Pelham & Roe Analytics", "Marchetti Exchange", "Veridia Risk Signals",
  "OpenBid Consortium (1,284 vendors)", "Hollowtree Data Co-op"];

// fields the Art. 22 switch turns off, listed so the panel can show what is gone
export const AUTOMATED_FIELDS = [
  "estimated_age", "inferred_gender", "estimated_household_income",
  "household_composition", "homeowner_probability", "health_condition_probable",
  "mental_health_signal", "life_event_pregnancy", "life_event_bereavement",
  "financial_stress_index", "political_lean_modelled", "religion_cluster",
  "collector_sophistication", "attention_quality", "purchase_intent",
  "price_sensitivity", "interest_segments",
];

const get = (o, k, dflt = null) => (o && o[k] !== undefined && o[k] !== null ? o[k] : dflt);
const truthy = (v) => !(v === undefined || v === null || v === false || v === 0 || v === "" ||
  (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length));

function mmss(seconds) {
  const s = Math.trunc(seconds);
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

function inf(value, conf, extra = {}) {
  return { value, confidence: pyRound(conf, 2), ...extra };
}

// --------------------------------------------------------------------------
export function signalCounts(st) {
  const counts = {};
  const add = (s, n) => { counts[s] = (counts[s] || 0) + n; };
  for (const v of st.getViews()) {
    const p = PRODUCTS[v.token_id];
    if (!p) continue;
    for (const s of p.sig) add(s, v.views);
  }
  for (const c of st.getCart()) {
    const p = PRODUCTS[c.token_id];
    if (p) for (const s of p.sig) add(s, 3 * c.qty);
  }
  for (const q of st.getSearches()) {
    if (q.length < 3) continue;
    const ql = q.toLowerCase();
    for (const p of Object.values(PRODUCTS)) {
      if ((p.n + " " + p.coll_name).toLowerCase().includes(ql)) for (const s of p.sig) add(s, 2);
    }
  }
  return counts;
}

// Derive everything. Callers must check automated_stopped before calling.
export function computeInferences(st, version) {
  const c = signalCounts(st);
  const cg = (k) => c[k] || 0;
  const [dev] = st.getDevice();
  const o = {};
  const cart = st.getCart();
  const cartValue = cart.reduce((a, x) => a + (PRODUCTS[x.token_id] ? PRODUCTS[x.token_id].p * x.qty : 0), 0);
  const views = st.getViews();
  const dwellTotal = views.reduce((a, v) => a + v.dwell_ms, 0);
  const orders = st.getOrders();

  // v1 describes sensitivity commercially; v2 names the regulation
  const sc = (label) => (version === 2 ? { special_category: "Art. 9 GDPR — " + label }
    : { tier: "premium segment — " + label });

  let age = 34, ac = 0.41;
  if (String(get(dev, "os", "")).includes("Windows 10")) age += 4;
  if ((Array.isArray(dev.fonts) ? dev.fonts : []).includes("Comic Sans MS")) age += 6;
  if (cg("retired")) { age += 18; ac += 0.12; }
  if (cg("kids")) { age -= 4; ac += 0.06; }
  if (cg("pregnancy")) { age -= 5; ac += 0.14; }
  if (dev.deviceClass === "smartphone") age -= 6;
  if (truthy(dev.darkMode)) age -= 3;
  o.estimated_age = inf(`${Math.max(18, Math.min(78, pyRound(age)))} ± 7`, Math.min(0.86, ac),
    { method: "device cohort + collection affinity", never_asked: true });

  let g = "unresolved", gc = 0.22;
  if (cg("pregnancy")) { g = "female"; gc = 0.81; }
  else if (cg("craft") && cg("home")) { g = "female (leaning)"; gc = 0.47; }
  else if (cg("hobby") && cg("outdoor")) { g = "male (leaning)"; gc = 0.44; }
  o.inferred_gender = inf(g, gc, { basis: "purchase affinity model v11", note: "not self-declared" });

  let income = "$55k–$80k", ic = 0.38;
  if (cg("financial") >= 2) { income = "under $35k"; ic = 0.66; }
  else if (cg("budget") >= 3) { income = "$28k–$48k"; ic = 0.58; }
  else if (cartValue > 2000) { income = "$95k–$140k"; ic = 0.52; }
  o.estimated_household_income = inf(income, ic,
    { signals_used: ["cart value", "floor-price tier affinity", "device replacement cycle"] });
  o.household_composition = inf(
    cg("kids") ? "adults with children under 12"
      : (cg("pregnancy") ? "expecting first child" : "1–2 adults, no children detected"),
    (cg("kids") || cg("pregnancy")) ? 0.63 : 0.29);
  o.homeowner_probability = inf(cg("home") >= 3 ? "likely owner" : "likely renter", 0.34);

  if (cg("sleep") >= 2) {
    o.health_condition_probable = inf("sleep disorder — insomnia or apnoea, untreated",
      Math.min(0.88, 0.55 + c.sleep * 0.06),
      { derived_from: "collection affinity only; never disclosed by subject",
        onward_sale: ["NorthBeam Audiences", "Adzumi DSP"], ...sc("health data") });
  }
  if (cg("anxiety") >= 1) {
    o.mental_health_signal = inf("elevated anxiety indicators", Math.min(0.72, 0.38 + c.anxiety * 0.06),
      { derived_from: "Support Rock and Liminal Carpet affinity + dwell pattern",
        used_for: "creative rotation, bid multiplier", ...sc("health data") });
  }
  if (cg("pregnancy") >= 1) {
    o.life_event_pregnancy = inf("first trimester, probable", 0.71,
      { commercial_value: "$4.19 CPM uplift — highest-value segment we hold",
        shared_before_disclosure_to_family: true, ...sc("health data") });
  }
  if (cg("grief") >= 1) {
    o.life_event_bereavement = inf("recent death in immediate circle", 0.58,
      { suppression_applied: false, used_for: "memorial token and life insurance retargeting, 90 days" });
  }

  if (cg("financial") >= 1 || cg("budget") >= 3) {
    const score = Math.min(0.9, 0.35 + cg("budget") * 0.08 + cg("financial") * 0.12);
    o.financial_stress_index = inf(`${fmtFixed(score, 2)} / 1.00`, 0.61,
      { used_for: "dynamic fee markup, instalment eligibility, buyer risk tier",
        note: "a higher score shows you a higher price, not a lower one" });
  }

  const fp = truthy(dev.canvasFP) ? dev.canvasFP : "0";
  let lean = "centre, low engagement";
  if (dev.country === "US") {
    lean = parseInt(h(pyStr(fp)).slice(0, 2), 16) % 2 ? "centre-left, low engagement" : "centre-right, low engagement";
  }
  o.political_lean_modelled = inf(lean, 0.31,
    { basis: "postal-code cluster + device cohort, no stated view", ...sc("political opinions") });
  o.religion_cluster = inf("none observed / secular cluster", 0.19,
    { basis: "minting seasonality", ...sc("religious belief") });

  const sess = st.getSession() || {};
  o.collector_sophistication = inf(
    truthy(sess.wallet) ? (cartValue > 5000 ? "whale-adjacent, low diligence" : "retail, high enthusiasm")
      : "unconnected — browsing only",
    truthy(sess.wallet) ? 0.62 : 0.3, { used_for: "which floor price we show you first" });
  o.attention_quality = inf(
    dwellTotal > 9000 ? "high — engaged browser" : (dwellTotal > 3000 ? "moderate" : "low / scanning"), 0.55,
    { total_dwell_ms: pyRound(dwellTotal) });
  o.purchase_intent = inf(
    cart.length ? (orders.length ? "converted" : "high — cart held, not minted")
      : (views.length > 3 ? "browsing, warming" : "cold"),
    cart.length ? 0.74 : 0.4,
    { abandoned_cart_value: cart.length && !orders.length ? "$" + commas(cartValue) : null });
  o.price_sensitivity = inf(cg("budget") >= 2 ? "high — shows low-floor collections first" : "standard", 0.48);
  o.interest_segments = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => {
    const d = h(k);
    return { segment: k, strength: v,
      iab_code: `IAB${parseInt(d.slice(0, 2), 16) % 23 + 1}-${parseInt(d.slice(2, 4), 16) % 9 + 1}` };
  });
  return o;
}

// --------------------------------------------------------------------------
// tz: the visitor's timezone, used where the class version printed its own local time.
export function buildDossier(st, tz) {
  const sess = st.getSession() || {};
  const version = get(sess, "version", 1);
  const consent = st.getConsent();
  const restricted = truthy(sess.restricted);
  const autoStopped = truthy(sess.automated_stopped);
  const objected = truthy(sess.objected);
  const [dev, ip] = st.getDevice();
  const identMulti = st.getIdentityMulti();
  const tel = st.getTelemetry();
  const orders = st.getOrders();
  const t = nowTs();
  const elapsed = t - (sess.created || t);

  if (truthy(sess.erased)) {
    return {
      erasure: {
        status: "ERASED",
        completed: strftime("%Y-%m-%d %H:%M:%S", sess.erased_at || t, tz),
        rows_remaining: st.tableCounts(),
        lawfully_retained: [
          { data: "mint invoices and tax records", basis: "Art. 17(3)(b) — legal obligation", until: "6 years" },
          { data: "suppression hash", basis: "Art. 17 — to give effect to your erasure", until: "indefinite" }],
        downstream_confirmed: "all recipients notified under Art. 19",
      },
      "// note": "these row counts come straight out of the database. " +
        "browse again and collection restarts from zero.",
    };
  }

  const collecting = version === 1 ? true
    : truthy(consent.decided) && (truthy(consent.analytics) || truthy(consent.ads) || truthy(consent.profiling));
  let profiling = version === 1 ? true : truthy(consent.decided) && truthy(consent.profiling) && !objected;
  profiling = profiling && !restricted && !autoStopped;

  const out = {};

  // ---- identity -------------------------------------------------------
  // Nothing here is a single value. A field is a growing list, because that is
  // what a real profile looks like after someone has used three email addresses
  // and moved house twice.
  const vals = (field) => (identMulti[field] || []).map((r) => r.value);
  const names = vals("name"), emails = vals("email"), phones = vals("phone");
  const totalValues = Object.values(identMulti).reduce((a, rows) => a + rows.length, 0);
  const name = (names.length ? names[names.length - 1] : "").trim();
  const last = (arr) => (arr.length ? arr[arr.length - 1] : null);
  const addrs = (identMulti.addr1 || []).map((r) => ({ line1: r.value, city: last(vals("city")),
    postal_code: last(vals("zip")), country: get(dev, "country") }));
  const captured = Array.from(new Set(Object.values(identMulti).flatMap((rows) => rows.map((r) => r.captured_by)))).sort();

  out.identity = {
    names_given: names.length ? names : null,
    given_name: name ? name.split(" ")[0] : null,
    family_name: name ? (name.split(" ").slice(1).join(" ") || null) : null,
    email_addresses: emails.length ? emails : null,
    phone_numbers: phones.length ? phones : null,
    postal_addresses: addrs.length ? addrs : null,
    distinct_values_held: totalValues,
    how_each_was_captured: captured.length ? captured : ["not yet supplied"],
    persistent_id: get(dev, "fingerprintId"),
    cross_site_id: "CFG-" + h(name + (truthy(dev.canvasFP) ? pyStr(dev.canvasFP) : "")).slice(0, 12).toUpperCase(),
    stored_in: `table \`identity\`, ${totalValues} row${totalValues === 1 ? "" : "s"}`,
  };
  if (totalValues > 1) {
    out.identity["// retention"] = "we keep every value you have ever entered, not just the current one. " +
      "correcting a field adds a row; it does not replace one.";
  }
  if (version === 1 && !orders.length && Object.values(identMulti).some((rows) =>
    rows.some((r) => String(r.captured_by).startsWith("keystroke")))) {
    out.identity["// note"] = "captured character-by-character as you typed and written " +
      "to the database; you have not pressed any button";
  }

  // ---- wallet ---------------------------------------------------------
  const links = st.getWalletLinks();
  if (truthy(sess.wallet)) {
    out.wallet_and_chain = {
      custodial_wallet: sess.wallet,
      issued_by: "Panopti, automatically at checkout — you did not choose it",
      chain: "Ethereum mainnet",
      addresses_clustered: version === 1 ? links.length + 2 : links.length,
      identity_linked: name ? `YES — wallet joined to ${names.length} name(s) and a postal address`
        : "pending — joins at checkout",
      lifetime_mints: orders.length,
      stored_in: "table `wallet_links`",
      "// note": version === 1
        ? "the wallet is pseudonymous. you are not. one postal address links every address in the cluster, permanently."
        : "kept against your order history only, never clustered.",
    };
  } else {
    out.wallet_and_chain = {
      custodial_wallet: null,
      "// note": "we issue one automatically at checkout. you are not asked.",
    };
  }

  // ---- device ---------------------------------------------------------
  const dnt = truthy(dev.dnt) || truthy(dev.gpc);
  out.device_and_network = {
    ip_address: ip,
    approximate_location: `${pyStr(get(dev, "city"))}, ${pyStr(get(dev, "country"))}` +
      (version === 1 ? " (IP + timezone, accuracy ~2km)" : " (city level only)"),
    timezone: get(dev, "tz"), utc_offset: get(dev, "localTimeOffset"),
    browser: get(dev, "browser"), operating_system: get(dev, "os"),
    user_agent: get(dev, "ua"), languages: get(dev, "languages"),
    screen: get(dev, "screen"), viewport: get(dev, "viewport"),
    pixel_ratio: get(dev, "dpr"), colour_depth: get(dev, "colorDepth"),
    cpu_cores: get(dev, "cores"), device_memory_gb: get(dev, "memGB"),
    touch_points: get(dev, "touch"), device_class: get(dev, "deviceClass"),
    gpu_renderer: get(dev, "glRenderer"), canvas_fingerprint: get(dev, "canvasFP"),
    installed_fonts_detected: truthy(dev.fonts) ? dev.fonts : ["(none detected)"],
    prefers_dark_mode: get(dev, "darkMode"), connection: get(dev, "conn"),
    battery: get(dev, "battery"), referrer: get(dev, "referrer"),
    cookies_enabled: get(dev, "cookiesEnabled"),
    do_not_track: get(dev, "dnt"), global_privacy_control: get(dev, "gpc"),
    signal_response: dnt
      ? (version === 1 ? "DETECTED — IGNORED. We are not obliged to act on it."
        : "DETECTED — HONOURED. Treated as an objection under Art. 21(5).")
      : "no opt-out signal sent by this browser",
    retained_because: "strictly necessary — security, fraud and session integrity",
  };

  // ---- live tracking --------------------------------------------------
  if (restricted) {
    out.live_tracking = {
      cursor_position: PAUSE,
      cursor_travel_px: PAUSE,
      cursor_speed_px_s: PAUSE,
      movements_sampled: PAUSE,
      clicks: PAUSE,
      keystrokes: PAUSE,
      time_on_page: mmss(elapsed),
      session_heartbeat: "active — strictly necessary, continues during restriction",
      "// restriction": "processing restricted under Art. 18. optional telemetry is no " +
        "longer accepted by the server, not merely hidden from you.",
    };
  } else {
    out.live_tracking = {
      cursor_position: `${pyStr(get(tel, "x", 0))} × ${pyStr(get(tel, "y", 0))}`,
      cursor_travel_px: pyRound(tel.travel_px || 0),
      cursor_speed_px_s: pyRound(tel.speed || 0),
      movements_sampled: get(tel, "samples", 0),
      clicks: get(tel, "clicks", 0),
      keystrokes: get(tel, "keystrokes", 0),
      time_on_page: mmss(elapsed),
      "// clock": "time on page refreshes once every 60 seconds; the cursor is continuous",
    };
  }

  // ---- every signal the browser volunteered ---------------------------
  const sig = st.getSignals();
  const sigKeys = Object.keys(sig);
  if (sigKeys.length) {
    const groups = new Map();
    for (const key of sigKeys) {
      const row = sig[key];
      const dot = key.indexOf(".");
      const head = dot === -1 ? key : key.slice(0, dot);
      const rest = dot === -1 ? key : key.slice(dot + 1);
      if (!groups.has(head)) groups.set(head, new Map());
      groups.get(head).set(rest, row.value !== "" && row.value !== null ? row.value
        : (row.hits > 1 ? `seen ${row.hits}×` : true));
    }
    const labels = {
      dev: "hardware_and_browser", mouse: "how_you_move",
      click: "how_you_click", key: "how_you_type",
      win: "your_window", visit: "when_you_came",
      token: "what_caught_your_eye", search: "what_you_looked_for",
      form: "what_you_typed_into_forms", cart: "what_you_nearly_bought",
      sel: "what_you_selected", coll: "what_you_kept_returning_to",
      tab: "where_you_went", pane: "what_you_tried_to_hide",
      a11y: "accessibility_settings", rights: "rights_you_used",
      art18: "restriction", art22: "automated_decisions",
    };
    const volunteered = {};
    for (const head of Array.from(groups.keys()).sort()) {
      const inner = {};
      for (const k of Array.from(groups.get(head).keys()).sort()) inner[k] = groups.get(head).get(k);
      volunteered[Object.prototype.hasOwnProperty.call(labels, head) ? labels[head] : head] = inner;
    }
    volunteered["// count"] = `${sigKeys.length} distinct signals recorded, across ${groups.size} categories. ` +
      "none of them were requested from you.";
    out.what_your_browser_volunteered = volunteered;
  }

  // ---- the activity log -------------------------------------------------
  // Milestones only. Every signal is still recorded, but a line is written
  // only when something is revealed or concluded, so the log stays readable.
  const obsN = st.countObservations();
  const entries = st.getObservations(30).map((r) => `${strftime("%H:%M:%S", r.ts, tz)}  ${r.text}`);
  out.activity_log = {
    entries: entries.length ? entries : ["waiting. move the pointer, or look at something."],
    logged: obsN,
    showing: entries.length ? `the ${entries.length} most recent, newest first` : "nothing yet",
    written_by: "the server, in narrate.py — not by your browser",
    "// note": "milestones only. routine movement is still recorded as a signal, " +
      "it just is not worth a sentence.",
  };

  // ---- the advertising ledger -------------------------------------------
  const adsum = st.adSummary();
  if (adsum.events) {
    const evs = st.getAdEvents();
    const imps = evs.filter((e) => e.kind === "impression");
    const lastImp = imps.length ? imps[imps.length - 1] : {};
    const blocked = restricted || autoStopped || objected || (version === 2 && !truthy(consent.ads));
    const reason = restricted ? PAUSE : autoStopped ? STOP : objected ? "objected under Art. 21"
      : blocked ? "no consent for advertising" : null;
    const nImp = adsum.impressions, nConv = adsum.clicks;
    const rev = adsum.revenue;
    const cvr = nImp ? (nConv / nImp) * 100 : 0;
    const rpm = nImp ? (rev / nImp) * 1000 : 0;
    const ptsTotal = st.pointsTotal();

    // revenue split by which advertiser paid it
    const byAdv = {};
    for (const e of evs) {
      if (e.revenue) byAdv[e.advertiser] = pyRound((byAdv[e.advertiser] || 0) + e.revenue, 4);
    }
    const earnedBy = {};
    for (const b of st.pointsBreakdown()) earnedBy[b.reason] = b.points;
    const redeemed = st.getRewards();

    out.what_you_earned_us = {
      line_item_serving: reason || get(lastImp, "advertiser"),
      segment_you_were_sold_into: blocked ? reason : get(lastImp, "segment"),
      impressions: nImp,
      conversions: nConv,
      conversion_rate: `${fmtFixed(cvr, 1)}%`,
      gross_revenue: `$${fmtFixed(rev, 4)}`,
      revenue_per_conversion: nConv ? `$${fmtFixed(rev / nConv, 2)}` : "$0.00",
      effective_cpm: `$${fmtFixed(rpm, 2)}`,
      fill_rate: nImp ? `${fmtFixed((adsum.targeted / nImp) * 100, 0)}%` : "0%",
      paid_by: Object.keys(byAdv).length ? byAdv : "nobody",
      targeting_status: reason || "active",
      your_side_of_the_ledger: {
        points_earned: ptsTotal,
        points_cash_value: "$0.00",
        earned_by: earnedBy,
        rewards_redeemed: redeemed.length ? redeemed : "none",
        transferable: false,
        expire: "at the end of the session, like everything else you were promised",
      },
      "// note": `you have earned ${ptsTotal} points, worth $0.00. we have earned $${fmtFixed(rev, 4)}, ` +
        `worth $${fmtFixed(rev, 4)}. every point we hand out is priced at nothing and buys us another interaction.`,
    };
  }

  // ---- behaviour ------------------------------------------------------
  const cartRows = st.getCart().filter((c) => PRODUCTS[c.token_id]);
  if (restricted) {
    out.behaviour_this_session = {
      status: PAUSE,
      still_collected: {
        cart_contents: cartRows.map((c) => ({ token: PRODUCTS[c.token_id].n, qty: c.qty })),
        why: "strictly necessary to show you your own cart and complete a mint",
      },
      no_longer_collected: ["page views", "dwell timing", "search terms",
        "scroll depth", "cursor telemetry", "tab focus"],
    };
  } else if (collecting) {
    const views = st.getViews().filter((v) => PRODUCTS[v.token_id]);
    const searches = st.getSearches();
    out.behaviour_this_session = {
      collections_browsed: Array.from(new Set(views.map((v) => PRODUCTS[v.token_id].coll_name))).sort(),
      tokens_viewed: views.map((v) => ({ item: PRODUCTS[v.token_id].n, collection: PRODUCTS[v.token_id].coll_name,
        views: v.views, dwell_ms: pyRound(v.dwell_ms) })),
      searches: searches.length ? searches : null,
      corrections_made: get(tel, "backspaces", 0),
      max_scroll_depth_pct: pyRound(tel.scroll_max || 0),
      text_copied_times: get(tel, "copies", 0),
      tab_left_count: get(tel, "blurs", 0),
      time_away_from_tab_ms: pyRound(tel.blur_ms || 0),
      rage_clicks: get(tel, "rage", 0),
      cart: cartRows.map((c) => ({ item: PRODUCTS[c.token_id].n, qty: c.qty, unit_price_usd: PRODUCTS[c.token_id].p })),
      cart_value_usd: cartRows.reduce((a, c) => a + PRODUCTS[c.token_id].p * c.qty, 0),
      minted: orders.length > 0,
    };
  }

  // ---- inference ------------------------------------------------------
  if (autoStopped) {
    const block = { "// status": STOP + " Automated decision-making and profiling switched off " +
      "under Art. 22. The fields below are what we would otherwise " +
      "guess. Nothing is computed and the inferences table is empty." };
    for (const k of AUTOMATED_FIELDS) block[k] = STOP;
    block.rows_in_inference_table = st.getInferences().length;
    out.inferences_and_profiling = block;
  } else if (restricted) {
    out.inferences_and_profiling = { "// status": PAUSE + " Processing restricted under Art. 18." };
  } else if (profiling) {
    const derived = computeInferences(st, version);
    st.saveInferences(derived);
    derived.rows_in_inference_table = st.getInferences().length;
    out.inferences_and_profiling = derived;
  } else if (version === 2) {
    out.inferences_and_profiling = {
      "// status": objected ? "STOPPED — you objected under Art. 21. No profiles are derived."
        : "not performed — you have not consented to profiling",
    };
  }

  // ---- disclosure -----------------------------------------------------
  const shared = version === 1 ? BUYERS.slice() : (truthy(consent.share) ? BUYERS.slice(0, 2) : []);
  const nViews = st.getViews().length;
  let worth = 0.19 + nViews * 0.31 + (st.getCart().length ? 1.4 : 0);
  if (!autoStopped && !restricted && signalCounts(st).pregnancy) worth += 4.19;
  out.who_has_bought_this = {
    sold_to: shared.length ? shared : "no third parties",
    transfers_logged: st.getExports().length,
    what_this_profile_is_worth: version === 1 ? `$${fmtFixed(worth, 2)}`
      : (truthy(consent.share) ? "$0.38 (consented segments only)" : "$0.00"),
    sent_abroad: version === 1 ? "yes — US and two others, contracts on file somewhere"
      : (truthy(consent.share) ? "no — EEA only" : "none"),
  };

  // ---- basis and retention -------------------------------------------
  if (version === 1) {
    out.how_we_justify_this = {
      the_banner: truthy(consent.decided) ? "you clicked a button, so we say you agreed"
        : "collection began before you decided anything",
      the_terms: "clause 3 says continued scrolling is agreement",
      the_fallback: "where agreement is unclear we rely on our own commercial interests",
      inferences: "derived by us, therefore ours, not yours",
      opting_out: "email privacy@panopti.example with two forms of certified identification, allow 45 business days",
    };
    out.retention = {
      behaviour: "26 months", profile: "indefinite",
      inferences: "indefinite", wallet_cluster: "indefinite",
      backups: "7 years",
      deletion_on_request: "partial — derived data is retained",
    };
  } else {
    out.consent_record = { ...consent, withdrawn: truthy(sess.withdrawn),
      withdrawal_mechanism: "one button, effective immediately" };
    out.retention = {
      mint_and_invoice_records: "6 years — legal obligation, tax law",
      analytics: "14 months, then aggregated beyond re-identification",
      advertising_profile: truthy(consent.ads) ? "13 months" : "not held",
      inferences: profiling ? "until you object, or 12 months" : "not held",
      wallet_address: "kept against your order history only, never clustered",
      backups: "30 day rolling, deletions replay on restore",
    };
    out.processing_status = {
      restriction_art_18: restricted ? PAUSE : "not restricted",
      automated_decisions_art_22: autoStopped ? STOP : "active",
    };
  }

  out.database = { ...st.tableCounts(), "// note": "live row counts from panopti.db" };
  return out;
}
