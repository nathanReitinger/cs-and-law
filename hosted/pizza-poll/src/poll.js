// The pizza poll's rules, ported from app.py: the four variants, the fixed list, how a
// submitted choice is resolved, and how votes become points. Nothing here touches storage.

export const MAX_CUSTOM_NAME_LEN = 40;

// The same four variants as app.py's VARIANTS, with the same keys and values.
export const VARIANTS = {
  fixed: {
    label: "#1",
    allow_custom: false,
    note: null,
    formula: null,
    always_show_results: false,
    filter_reject_chance: null,
  },
  open: {
    label: "#2",
    allow_custom: true,
    note: null,
    formula: null,
    always_show_results: false,
    filter_reject_chance: null,
  },
  filtered: {
    label: "#3",
    allow_custom: true,
    note: null,
    formula: null,
    always_show_results: false,
    filter_reject_chance: 1 / 3,
  },
  hawaiian: {
    label: "#4",
    allow_custom: false,
    note: null,
    formula: {
      weight_of: { Hawaiian: 10 },
      default_weight: 1,
      baseline_of: { Hawaiian: 1 },
      default_baseline: 0,
    },
    always_show_results: true,
    filter_reject_chance: null,
  },
};
export const DEFAULT_VARIANT = "fixed";
export const FIXED_PIZZAS = ["Margherita", "Pepperoni", "Hawaiian", "Veggie Supreme"];

// app.py's init_db() adds the fixed list to these two variants as permanent pizzas.
// Here they are constants instead of database rows.
export const PERMANENT_PIZZAS = { fixed: FIXED_PIZZAS, hawaiian: FIXED_PIZZAS };

// Returned by resolveChoice() when a new submission is randomly rejected by the
// variant's filter, as distinct from null (an invalid pick).
export const FILTERED = Symbol("filtered");

export function cleanVariant(raw) {
  return typeof raw === "string" && Object.hasOwn(VARIANTS, raw) ? raw : DEFAULT_VARIANT;
}

// --- Python string behavior ---------------------------------------------------------------

// Python's str.strip() removes a slightly different set of characters than JavaScript's trim().
function isPySpace(c) {
  return (
    (c >= 0x09 && c <= 0x0d) || (c >= 0x1c && c <= 0x20) || c === 0x85 || c === 0xa0 || c === 0x1680 ||
    (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000
  );
}

export function pyStrip(s) {
  let a = 0;
  let b = s.length;
  while (a < b && isPySpace(s.charCodeAt(a))) a++;
  while (b > a && isPySpace(s.charCodeAt(b - 1))) b--;
  return s.slice(a, b);
}

// s[:n] in Python counts code points; an emoji is one code point but two JavaScript characters.
export function pyHead(s, n) {
  let i = 0;
  for (let count = 0; i < s.length && count < n; count++) {
    const c = s.charCodeAt(i);
    const pair = c >= 0xd800 && c <= 0xdbff && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00;
    i += pair ? 2 : 1;
  }
  return s.slice(0, i);
}

// Python compares strings by code point; JavaScript's < compares UTF-16 units.
export function cmpCodePoints(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i);
    const y = b.charCodeAt(i);
    if (x !== y) {
      const xs = x >= 0xd800 && x <= 0xdfff;
      const ys = y >= 0xd800 && y <= 0xdfff;
      if (xs !== ys) return xs ? 1 : -1; // a surrogate pair is a code point above U+FFFF
      return x - y;
    }
  }
  return a.length - b.length;
}

// SQLite's NOCASE collation folds only the 26 ASCII capitals.
export function nocaseKey(name) {
  return name.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

// The order of get_pizzas(): ORDER BY is_permanent DESC, name COLLATE NOCASE ASC.
export function cmpPizzas(a, b) {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return cmpCodePoints(a.key, b.key) || cmpCodePoints(a.name, b.name);
}

// Python's round(x, 1) for x >= 0. Exact halves go to the even digit; Number.toFixed rounds them up.
// Among binary fractions, only x = n + 0.25 and x = n + 0.75 are exact halves at one decimal.
function pyRound1(x) {
  const quarters = x * 4;
  if (Number.isInteger(quarters) && quarters % 2 === 1) {
    const tenths = Math.floor(x * 10);
    return (tenths % 2 === 0 ? tenths : tenths + 1) / 10;
  }
  return Number(x.toFixed(1));
}

// How Jinja prints a Python float: 100.0, not 100.
function pyFloatStr(v) {
  const s = String(v);
  return /[.e]/.test(s) ? s : s + ".0";
}

// --- get_results() ------------------------------------------------------------------------

// Tally votes and compute each pizza's displayed score, as app.py's get_results() does.
// poll: { pizzas: [{ name, pinned }] in list order, tally: Map(name -> { first, second }) }.
// pct is returned as the text Jinja printed.
export function computeResults(variant, poll) {
  const formula = VARIANTS[variant].formula;
  const results = [];
  for (const p of poll.pizzas) {
    const t = poll.tally.get(p.name) || { first: 0, second: 0 };
    const votes = t.first + t.second;
    let weight = null;
    let baseline = null;
    let points;
    if (formula) {
      weight = Object.hasOwn(formula.weight_of, p.name) ? formula.weight_of[p.name] : formula.default_weight;
      baseline = Object.hasOwn(formula.baseline_of, p.name) ? formula.baseline_of[p.name] : formula.default_baseline;
      points = (votes + baseline) * weight;
    } else {
      points = t.first * 2 + t.second;
    }
    results.push({ name: p.name, first: t.first, second: t.second, votes, weight, baseline, points, pinned: p.pinned });
  }

  let maxPoints = 0;
  for (const r of results) if (r.points > maxPoints) maxPoints = r.points;
  for (const r of results) r.pct = maxPoints ? pyFloatStr(pyRound1((r.points / maxPoints) * 100)) : "0";

  results.sort((a, b) => b.points - a.points || b.votes - a.votes || cmpCodePoints(a.name, b.name));
  return results;
}

// index(): the pizzas tied for the most points, if any pizza has points.
export function winnersOf(results) {
  const top = results.length ? results[0].points : 0;
  return results.filter((r) => top > 0 && r.points === top).map((r) => r.name);
}
