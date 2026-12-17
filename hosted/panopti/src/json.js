// JSON the way the class version's Flask app wrote it.
//
// Flask's jsonify() and |tojson sort the keys of every object, so the data panel listed its
// sections, and the fields inside each one, in alphabetical order (comments starting "//"
// first). The page renders keys in the order it receives them, so the same order is kept here.

import { pyDumps } from "./util.js";

export function sortKeysDeep(v) {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) if (v[k] !== undefined) out[k] = sortKeysDeep(v[k]);
    return out;
  }
  return v;
}

export function sortedJson(v) {
  return JSON.stringify(sortKeysDeep(v));
}

export function jsonResponse(v, status = 200, headers = {}) {
  return new Response(sortedJson(v), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

// json.dumps(v, indent=2): insertion order, ASCII only, as the Art. 20 export was written.
export function pyDumpsIndent(v, indent = 2, depth = 0) {
  const pad = " ".repeat(indent * (depth + 1)), end = " ".repeat(indent * depth);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    return "[\n" + v.map((x) => pad + pyDumpsIndent(x, indent, depth + 1)).join(",\n") + "\n" + end + "]";
  }
  if (v && typeof v === "object") {
    const entries = Object.entries(v).filter(([, x]) => x !== undefined);
    if (!entries.length) return "{}";
    return "{\n" + entries.map(([k, x]) => pad + pyDumps(String(k)) + ": " + pyDumpsIndent(x, indent, depth + 1))
      .join(",\n") + "\n" + end + "}";
  }
  return pyDumps(v);
}
