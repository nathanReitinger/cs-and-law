// Small helpers ported from app.py: limits, timestamps, names, titles, the instruction
// text, and the escaping the Jinja templates did.

export const MAX_NAME_LEN = 40;
export const MAX_CODE_LEN = 200_000;
export const MAX_TITLE_LEN = 120;
export const MAX_INSTRUCTIONS_LEN = 20_000;
export const ROSTER_POLL_MS = 4000; // how long the instructor roster waits between refreshes

// --- escaping, as Jinja's autoescape and |tojson did ------------------------------------

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#34;", "'": "&#39;" };

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
}

// JSON that is safe inside a <script> element.
export function tojson(value) {
  return JSON.stringify(value ?? null).replace(/[<>&']/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

// How Jinja prints a value that is not a string: Python's repr. Only reached when a task's
// instructions begin with a list or a hint, where the template prints blocks[0].body.
export function pyStr(value) {
  return typeof value === "string" ? value : pyRepr(value);
}

function pyRepr(v) {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return reprString(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + Object.entries(v).map(([k, x]) => reprString(k) + ": " + pyRepr(x)).join(", ") + "}";
}

const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;

function reprString(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === "\\") out += "\\\\";
    else if (ch === quote) out += "\\" + quote;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch !== " " && UNPRINTABLE.test(ch)) {
      out += c < 0x100 ? "\\x" + c.toString(16).padStart(2, "0")
        : c < 0x10000 ? "\\u" + c.toString(16).padStart(4, "0")
        : "\\U" + c.toString(16).padStart(8, "0");
    } else out += ch;
  }
  return quote + out + quote;
}

// --- time ------------------------------------------------------------------------------

// datetime.now(timezone.utc).isoformat(timespec="seconds")
export function nowIso(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 19) + "+00:00";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n) => String(n).padStart(2, "0");

// The "when" filter.
export function humanize(value, now = Date.now()) {
  const t = typeof value === "string" ? Date.parse(value) : NaN;
  if (Number.isNaN(t)) return value;
  const mins = Math.floor((now - t) / 60000);
  if (mins < 1) return "just now";
  if (mins === 1) return "1 min ago";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours === 1) return "1 hr ago";
  if (hours < 24) return `${hours} hr ago`;
  const d = new Date(t);
  return `${MONTHS[d.getUTCMonth()]} ${two(d.getUTCDate())}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

// --- names and titles ------------------------------------------------------------------

// Python slices strings by code point.
export function cut(text, max) {
  if (text.length <= max) return text;
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join("");
}

// Collapse whitespace, drop control characters, cap the length.
export function cleanName(raw) {
  let name = String(raw ?? "").trim().replace(/\s+/g, " ");
  name = Array.from(name).filter((ch) => ch === " " || !UNPRINTABLE.test(ch)).join("");
  return cut(name, MAX_NAME_LEN);
}

// Group names match the way SQLite's COLLATE NOCASE does: A-Z only.
export function foldName(name) {
  return name.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

// The "bare" filter. Titles are written "2. Write a rule instead" so they sort and read
// well in the starters folder, but the tab already shows the number.
export function stripNumber(title) {
  return (title || "").replace(/^\s*\d+\.\s*/, "");
}

export function starterCode(name) {
  return `# ${name}\n# Write Python below, then press Run (or Ctrl+Enter).\n\nprint("Hello from the lab")\n`;
}

// str.splitlines()
export function splitlines(text) {
  if (!text) return [];
  const parts = text.split(/\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/);
  if (parts[parts.length - 1] === "") parts.pop();
  return parts;
}

// Has anyone typed in this yet, or is it still the starter?
export function started(code, task) {
  const mine = code.trim();
  if (!mine) return false;
  if (task && task.starter_code.trim()) return mine !== task.starter_code.trim();
  return true;
}

// The lines a group has actually written: not blank, not a comment.
export function realLines(code) {
  return splitlines(code).filter((ln) => ln.trim() && !ln.trimStart().startsWith("#"));
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// --- the instruction text ----------------------------------------------------------------

const ITEM = /^\s*(\d+\.|[-*])\s/;

// Join wrapped prose back into paragraphs, leave indented lines alone.
function proseAndCode(lines) {
  const out = [];
  let text = [];
  let code = [];
  const flushText = () => {
    if (text.length) out.push({ kind: "text", body: text.map((l) => l.trim()).join(" ") });
    text = [];
  };
  const flushCode = () => {
    if (code.length) out.push({ kind: "code", body: code.join("\n") });
    code = [];
  };
  for (const line of lines) {
    if (line.startsWith("    ")) {
      flushText();
      code.push(line);
    } else {
      flushCode();
      text.push(line);
    }
  }
  flushText();
  flushCode();
  return out;
}

// Turn the instruction text into blocks the page can lay out. The .txt files are
// hard-wrapped so they read well in an editor, but a browser should reflow them; indented
// lines are left exactly as typed, because those are code. A paragraph beginning
// "HINT: something" becomes a closed accordion.
export function instructionBlocks(text) {
  const blocks = [];
  for (const chunk of (text || "").trim().split(/\n\s*\n/)) {
    const lines = chunk.split("\n").filter((ln) => ln.trim());
    if (!lines.length) continue;

    if (lines[0].trim().toUpperCase().startsWith("HINT:")) {
      const first = lines[0];
      blocks.push({ kind: "hint", title: first.slice(first.indexOf(":") + 1).trim(), body: proseAndCode(lines.slice(1)) });
      continue;
    }

    if (lines.every((ln) => ln.startsWith("    "))) {
      blocks.push({ kind: "code", body: lines.join("\n") });
      continue;
    }

    if (lines.some((ln) => ITEM.test(ln))) {
      // the marker belongs to the list, not to the text of the item
      const ordered = /^\s*\d+\.\s/.test(lines[0]);
      const items = [];
      let current = "";
      for (const ln of lines) {
        if (ITEM.test(ln)) {
          if (current) items.push(current);
          current = ln.replace(/^\s*(\d+\.|[-*])\s+/, "").trim();
        } else {
          current = (current + " " + ln.trim()).trim();
        }
      }
      if (current) items.push(current);
      blocks.push({ kind: "list", ordered, body: items });
      continue;
    }

    blocks.push({ kind: "text", body: lines.map((ln) => ln.trim()).join(" ") });
  }
  return blocks;
}
