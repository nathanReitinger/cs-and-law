// Small helpers shared by the Durable Object modules.

// Synchronous SHA-256 of a UTF-8 string, as lowercase hex. The class version called
// hashlib.sha256 in several places on every panel render (the cross-site id, the IAB codes,
// the modelled political lean). crypto.subtle is asynchronous, and awaiting it in the middle
// of a handler would let the visitor's other requests interleave, so this is done in plain JS.
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256hex(text) {
  const msg = new TextEncoder().encode(String(text));
  const bitLen = msg.length * 8;
  const total = ((msg.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
  dv.setUint32(total - 4, bitLen >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}

// Python's round(): halves go to the even neighbour.
export function pyRound(x, nd = 0) {
  const m = 10 ** nd;
  const v = x * m;
  const r = Math.round(v);
  const out = Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
  return nd ? out / m : out;
}

// "%s" % format(n, ",") for the whole dollar prices the shop uses.
export function commas(n) {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? v.toLocaleString("en-US") : v.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December"];

// The class laptop formatted times in its own clock, which was also the room's. Here the
// times are shown in the timezone the visitor's browser reported (until it has, the one from
// Cloudflare's lookup of their IP address), so a log line reads the way it did in class.
const fmtCache = new Map();
function parts(ts, tz) {
  const key = tz || "UTC";
  let f = fmtCache.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-GB", { timeZone: key, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "short" });
    } catch {
      f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "short" });
    }
    fmtCache.set(key, f);
  }
  const out = {};
  for (const p of f.formatToParts(new Date(ts * 1000))) out[p.type] = p.value;
  return out;
}

// strftime for the handful of formats the class version used.
export function strftime(fmt, ts, tz) {
  const p = parts(ts, tz);
  return fmt.replace(/%([YmdHMSB])/g, (_m, c) => {
    switch (c) {
      case "Y": return p.year;
      case "m": return p.month;
      case "d": return p.day;
      case "H": return p.hour;
      case "M": return p.minute;
      case "S": return p.second;
      case "B": return MONTHS[Number(p.month) - 1];
      default: return "";
    }
  });
}

export function localHour(ts, tz) {
  return Number(parts(ts, tz).hour);
}

export const now = () => Date.now() / 1000;

// Python's "%.Nf": correctly rounded, with exact halves going to the even neighbour.
export function fmtFixed(x, nd = 0) {
  x = Number(x);
  if (!Number.isFinite(x)) return Number.isNaN(x) ? "nan" : x > 0 ? "inf" : "-inf";
  const neg = x < 0 || Object.is(x, -0);
  const ax = Math.abs(x);
  const exact = ax.toFixed(Math.min(100, nd + 30));
  const dot = exact.indexOf(".");
  const tail = exact.slice(dot + 1 + nd);
  let out = ax.toFixed(nd);
  if (/^50*$/.test(tail)) {
    const head = nd ? exact.slice(0, dot + 1 + nd) : exact.slice(0, dot);
    if (Number(head[head.length - 1]) % 2 === 0) out = head;
  }
  return (neg ? "-" : "") + out;
}

// Python's json.dumps() with its default separators and ASCII escaping, for the few values
// the class version stored as JSON text and later showed verbatim (consent events, notes).
export function pyDumps(v) {
  if (v === null || v === undefined) return "null";
  if (v === true) return "true";
  if (v === false) return "false";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return Number.isNaN(v) ? "NaN" : v > 0 ? "Infinity" : "-Infinity";
    return Number.isInteger(v) && !Object.is(v, -0) ? String(v) : pyFloatRepr(v);
  }
  if (typeof v === "string") {
    return '"' + v.replace(/[\\"\u0000-\u001f\u007f-￿]/g, (c) => {
      switch (c) {
        case "\\": return "\\\\";
        case '"': return '\\"';
        case "\n": return "\\n";
        case "\r": return "\\r";
        case "\t": return "\\t";
        case "\b": return "\\b";
        case "\f": return "\\f";
        default: return c.charCodeAt(0) < 0x7f && c.charCodeAt(0) >= 0x20 ? c
          : "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
      }
    }) + '"';
  }
  if (Array.isArray(v)) return "[" + v.map(pyDumps).join(", ") + "]";
  return "{" + Object.entries(v).filter(([, x]) => x !== undefined)
    .map(([k, x]) => pyDumps(String(k)) + ": " + pyDumps(x)).join(", ") + "}";
}

// repr() of a float: the shortest round-trip digits, written the way Python writes them.
export function pyFloatRepr(v) {
  if (Number.isInteger(v) && Math.abs(v) < 1e16) return v.toFixed(1);
  let s = String(v);
  if (s.includes("e")) {
    let [m, e] = s.split("e");
    const n = Number(e);
    return m + "e" + (n < 0 ? "-" : "+") + String(Math.abs(n)).padStart(2, "0");
  }
  const ax = Math.abs(v);
  if (ax < 1e-4 && ax > 0) {
    const [m, e] = v.toExponential().split("e");
    const n = Number(e);
    return m + "e" + (n < 0 ? "-" : "+") + String(Math.abs(n)).padStart(2, "0");
  }
  return s;
}
