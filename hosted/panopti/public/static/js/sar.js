/* =====================================================================
   The Article 15 subject access pack, drawn in this browser.

   Hosting: in class, sar_pdf.py built this PDF on the server with reportlab.
   Here the server sends the same data as JSON (/api/rights/sar.json) and this
   file lays it out with jsPDF, loaded from jsDelivr only when a pack is asked
   for. The sections, appendices and wording are sar_pdf.py's; the page layout
   follows it as closely as jsPDF allows (same page size, margins, fonts,
   colours and table styles).

   Written to be read by a person: every section opens with a plain-language
   explanation of what the data is, where it came from and why we have it,
   before any of the data itself appears.
   ===================================================================== */
(function () {
"use strict";

var JSPDF_URL = "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js";
var JSPDF_SRI = "sha256-5lUfzcMvCdaFOyxRJtGNAdlEfg2mGKQaEevu4PbCDVQ=";

var mm = 72 / 25.4;
var PW = 595.2755905511812, PH = 841.8897637795277;   /* A4, as reportlab has it */
var MARGIN = 20 * mm;
var W = PW - 2 * MARGIN;
var PAD = 6;                                           /* reportlab's frame padding */

var INK = "#1b2430", ACC = "#1f5a7a", SOFT = "#5a6675", FLAG = "#9c2f3f",
    RULE = "#c2cad4", BAND = "#e8edf3";

function style(font, weight, size, leading, color, after, before) {
  return { font: font, bold: weight === "bold", italic: weight === "italic", size: size,
           leading: leading, color: color, after: after || 0, before: before || 0 };
}
var S = {
  h1: style("helvetica", "bold", 15, 19, INK, 3),
  h2: style("helvetica", "bold", 12.5, 16, INK, 5, 2),
  body: style("helvetica", "normal", 9.6, 13.6, INK, 7),
  expl: style("helvetica", "italic", 9.2, 13, SOFT, 8),
  small: style("helvetica", "normal", 8.2, 11, SOFT, 4),
  cell: style("helvetica", "normal", 8.6, 11.4, INK),
  cellk: style("helvetica", "normal", 8.4, 11.2, SOFT),
  cellf: style("helvetica", "bold", 8.6, 11.4, FLAG),
  th: style("helvetica", "bold", 8.2, 10.5, SOFT),
  mono: style("courier", "normal", 7.2, 9.2, INK, 0),
  boiler: style("helvetica", "normal", 8.4, 11.6, SOFT, 6)
};

/* ------------------------------------------------------------ Python-isms */
function esc(v) {
  return pyStr(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function reprStr(s) {
  var q = s.indexOf("'") >= 0 && s.indexOf('"') < 0 ? '"' : "'";
  var out = s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t");
  if (q === "'") out = out.replace(/'/g, "\\'");
  return q + out + q;
}
function pyNum(v) {
  if (Number.isInteger(v)) return String(v);
  var s = String(v), m, e;
  if (s.indexOf("e") >= 0) {
    m = s.split("e"); e = Number(m[1]);
    return m[0] + "e" + (e < 0 ? "-" : "+") + String(Math.abs(e)).padStart(2, "0");
  }
  if (Math.abs(v) < 1e-4 && v !== 0) {
    m = v.toExponential().split("e"); e = Number(m[1]);
    return m[0] + "e" + (e < 0 ? "-" : "+") + String(Math.abs(e)).padStart(2, "0");
  }
  return s;
}
/* repr() and str() as Python prints them */
function pyRepr(v) {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return pyNum(v);
  if (typeof v === "string") return reprStr(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + Object.keys(v).map(function (k) { return reprStr(k) + ": " + pyRepr(v[k]); }).join(", ") + "}";
}
function pyStr(v) { return typeof v === "string" ? v : pyRepr(v); }
function truthy(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (v && typeof v === "object") return Object.keys(v).length > 0;
  return !!v;
}
function or(v, alt) { return truthy(v) ? v : alt; }
function pyRound(x) {
  var r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
/* format(n, ",") */
function commas(n) {
  n = Number(n) || 0;
  var s = Number.isInteger(n) ? String(Math.abs(n)) : pyNum(Math.abs(n));
  var parts = s.split(".");
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (n < 0 ? "-" : "") + parts.join(".");
}
/* "%+g" */
function signedG(x) {
  x = Number(x) || 0;
  return (x < 0 ? "-" : "+") + String(Number(Math.abs(x).toPrecision(6)));
}
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); }
function under(k) { return k.replace(/_/g, " "); }

var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
              "September", "October", "November", "December"];
/* time.strftime, in the time zone the visitor's browser reported */
function clock(tz) {
  var o = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
            minute: "2-digit", second: "2-digit", hourCycle: "h23" };
  var f;
  try { f = new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: tz || undefined }, o)); }
  catch (e) { f = new Intl.DateTimeFormat("en-US", o); }
  return function (fmt, ts) {
    var p = {};
    f.formatToParts(new Date((Number(ts) || 0) * 1000)).forEach(function (x) { p[x.type] = x.value; });
    if (p.hour === "24") p.hour = "00";
    return fmt.replace(/%([dBYHMS])/g, function (_, c) {
      return c === "d" ? p.day : c === "B" ? MONTHS[Number(p.month) - 1] : c === "Y" ? p.year
           : c === "H" ? p.hour : c === "M" ? p.minute : p.second;
    });
  };
}

/* The standard PDF fonts cover Windows-1252 only; anything else prints as "?". */
var CP1252 = "\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d" +
             "\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178";
function enc(s) {
  var out = "";
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) { out += "?"; i++; continue; }
    if ((c >= 32 && c < 127) || (c >= 0xa0 && c <= 0xff) || CP1252.indexOf(s[i]) >= 0) out += s[i];
    else if (c === 9) out += " ";
    else if (c >= 0xfe00 && c <= 0xfe0f) continue;      /* emoji variation selectors */
    else out += "?";
  }
  return out;
}

/* --------------------------------------------------------------- paragraphs
   As in reportlab, a paragraph's first baseline sits one font size below its top.
   The markup sar_pdf.py uses: <b>, <font size= color=>, &nbsp; &amp; &lt; &gt;.
   Whitespace collapses as in reportlab; &nbsp; does not break. */
function parse(markup, st) {
  var runs = [], stack = [{ bold: st.bold, italic: st.italic, size: st.size, color: st.color }];
  var re = /<(\/?)(b|font)([^>]*)>|([^<]+)/g, m;
  while ((m = re.exec(markup))) {
    var top = stack[stack.length - 1];
    if (m[4] !== undefined) {
      runs.push({ t: enc(m[4].replace(/&nbsp;/g, "\u00a0").replace(/&lt;/g, "<")
                             .replace(/&gt;/g, ">").replace(/&amp;/g, "&")), f: top });
      continue;
    }
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    var f = { bold: top.bold, italic: top.italic, size: top.size, color: top.color };
    if (m[2] === "b") f.bold = true;
    else {
      var sz = /size=['"]?([\d.]+)/.exec(m[3]), co = /color=['"]?(#[0-9a-fA-F]{6})/.exec(m[3]);
      if (sz) f.size = parseFloat(sz[1]);
      if (co) f.color = co[1];
    }
    stack.push(f);
  }
  return runs;
}
function fontStyle(f) { return f.bold && f.italic ? "bolditalic" : f.bold ? "bold" : f.italic ? "italic" : "normal"; }

/* Glyph widths of the standard PDF fonts (Adobe's AFM metrics, per 1000 units),
   for character codes 32-126, 160-255, then the CP1252 extras in the order above.
   jsPDF's own tables are rounded, which moves line breaks; these are the ones
   reportlab uses, so lines break where they did in class. Oblique = upright. */
var AFM = {
  HELV: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,
         278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500,
         556,222,556,333,1000,556,556,333,1000,667,333,1000,611,222,222,333,333,350,556,1000,333,1000,500,333,944,500,667],
  HELVB: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,
         278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556,
         556,278,556,500,1000,556,556,333,1000,667,333,1000,611,278,278,500,500,350,556,1000,333,1000,556,333,944,500,667]
};
var WIDTHS = { normal: {}, bold: {} };
[["normal", AFM.HELV], ["bold", AFM.HELVB]].forEach(function (x) {
  var t = WIDTHS[x[0]], w = x[1], i;
  for (i = 32; i < 127; i++) t[i] = w[i - 32];
  for (i = 160; i < 256; i++) t[i] = w[95 + i - 160];
  for (i = 0; i < CP1252.length; i++) t[CP1252.charCodeAt(i)] = w[191 + i];
});
function textWidth(text, family, bold, size) {
  if (family === "courier") return text.length * 0.6 * size;
  var t = WIDTHS[bold ? "bold" : "normal"], sum = 0;
  for (var i = 0; i < text.length; i++) sum += t[text.charCodeAt(i)] || t[63];
  return sum * size / 1000;
}
function Measure() {
  return function (text, f, family) { return textWidth(text, family, f.bold, f.size); };
}

/* Break into lines of at most `avail` points. A line is a list of segments
   {t, f}; long words are split, as reportlab's splitLongWords does. */
function wrap(tw, markup, st, avail) {
  var runs = parse(markup, st), words = [], cur = null;
  runs.forEach(function (r) {
    r.t.split(/[ \t\n\r\f\v]+/).forEach(function (p, i) {
      if (i > 0 && cur) { words.push(cur); cur = null; }
      if (p) (cur = cur || []).push({ t: p, f: r.f });
    });
  });
  if (cur) words.push(cur);
  var fam = st.font;
  function width(w) { return w.reduce(function (a, p) { return a + tw(p.t, p.f, fam); }, 0); }
  var lines = [], line = [], lw = 0;
  function flush() { if (line.length) lines.push(line); line = []; lw = 0; }
  function chop(w) {           /* a word wider than the line, split by characters */
    var piece = [], pw = 0;
    w.forEach(function (p) {
      for (var i = 0; i < p.t.length; i++) {
        var cw = tw(p.t[i], p.f, fam);
        if (pw + cw > avail && pw > 0) { line = [piece]; flush(); piece = []; pw = 0; }
        var last = piece[piece.length - 1];
        if (last && last.f === p.f) last.t += p.t[i]; else piece.push({ t: p.t[i], f: p.f });
        pw += cw;
      }
    });
    line = [piece]; lw = pw;
  }
  words.forEach(function (w) {
    var ww = width(w);
    if (!line.length) {
      if (ww > avail) chop(w); else { line = [w]; lw = ww; }
      return;
    }
    var prev = line[line.length - 1], sp = tw(" ", prev[prev.length - 1].f, fam);
    /* reportlab 4 lets each space on a line shrink by 5% before it breaks the line */
    if (lw + sp + ww <= avail + 0.05 * sp * line.length + 1e-9) { line.push(w); lw += sp + ww; return; }
    flush();
    if (ww > avail) chop(w); else { line = [w]; lw = ww; }
  });
  flush();
  /* words to drawable segments, merging runs that share a format */
  return lines.map(function (ws) {
    var segs = [];
    ws.forEach(function (w, wi) {
      w.forEach(function (p, pi) {
        if (wi > 0 && pi === 0) segs[segs.length - 1].t += " ";   /* the space between words */
        var last = segs[segs.length - 1];
        if (last && last.f === p.f) last.t += p.t; else segs.push({ t: p.t, f: p.f });
      });
    });
    return segs;
  });
}

/* ---------------------------------------------------------------- flowables */
function P(markup, st) { return { k: "p", m: markup, s: S[st || "body"] }; }
function Sp(h) { return { k: "sp", h: h }; }
function Rule() { return { k: "rule", h: 0.7 + 6 }; }
function Head(title, note) { return { k: "head", title: title, note: note || "", h: 30 }; }
var BR = { k: "br" };
function Keep(items) { return { k: "keep", items: items }; }

/* One inference: label, confidence bar, percentage, and a note beneath. */
function Conf(label, pct, note) {
  var lines = [];
  if (note) {
    var line = "";
    note.split(/\s+/).filter(Boolean).forEach(function (wd) {
      if (line.length + wd.length + 1 > 118) { lines.push(line); line = wd; }
      else line = (line + " " + wd).trim();
    });
    if (line) lines.push(line);
  }
  pct = Math.max(0, Math.min(1, Number(pct) || 0));
  return { k: "conf", label: label, pct: pct, lines: lines, h: 15 + lines.length * 9.6 };
}

/* Two-column key/value table. A row may set flag=true to print in red. */
function kv(rows) {
  return { k: "t", kind: "kv", colW: [W * 0.33, W * 0.67], pad: [3, 3, 0, 6], header: false,
    rows: rows.map(function (r) {
      var v = r[1];
      if (v === null || v === undefined || v === "") v = "not held";
      if (Array.isArray(v)) v = v.map(pyStr).join(", ") || "none";
      return [{ m: esc(r[0]), s: S.cellk }, { m: esc(v), s: r[2] ? S.cellf : S.cell }];
    }) };
}
function grid(header, rows, weights) {
  var total = weights.reduce(function (a, b) { return a + b; }, 0);
  return { k: "t", kind: "grid", header: true, pad: [4, 4, 5, 6],
    colW: weights.map(function (w) { return W * w / total; }),
    rows: [header.map(function (h) { return { m: esc(h), s: S.th }; })].concat(rows.map(function (r) {
      return r.map(function (c) { return { m: esc(c), s: S.cell }; });
    })) };
}

/* ------------------------------------------------------------------ pages */
function Pager(doc, ref) {
  this.doc = doc; this.ref = ref; this.n = 0;
  this.tw = Measure();
  this.start();
}
Pager.prototype.start = function () {
  var d = this.doc;
  if (this.n) d.addPage();
  this.n++;
  var cover = this.n === 1;
  if (cover) {
    d.setFillColor(ACC); d.rect(0, 0, PW, 58 * mm, "F");
    d.setFont("helvetica", "normal"); d.setFontSize(9.5); d.setTextColor("#c6d9e6");
    d.text("PANOPTI LTD", MARGIN, 18 * mm);
    d.setFont("helvetica", "bold"); d.setFontSize(30); d.setTextColor("#ffffff");
    d.text("Subject access", MARGIN, 33 * mm);
    d.text("request", MARGIN, 45 * mm);
    d.setFont("helvetica", "normal"); d.setFontSize(10); d.setTextColor("#c6d9e6");
    d.text("Everything we hold about you, and what we did with it.", MARGIN, 52 * mm);
  }
  d.setDrawColor(RULE); d.setLineWidth(0.6);
  d.line(MARGIN, PH - MARGIN - 6 * mm, PW - MARGIN, PH - MARGIN - 6 * mm);
  d.setFont("helvetica", "normal"); d.setFontSize(7.6); d.setTextColor(SOFT);
  d.text(enc("Panopti Ltd   \u00b7   subject access request   \u00b7   " + this.ref), MARGIN, PH - MARGIN - 2.2 * mm);
  d.text("page " + this.n, PW - MARGIN - textWidth("page " + this.n, "helvetica", false, 7.6), PH - MARGIN - 2.2 * mm);
  this.top = (cover ? 60 * mm : MARGIN) + PAD;
  this.y = this.top;
  this.bottom = PH - MARGIN - 8 * mm - PAD;
};
Pager.prototype.atTop = function () { return this.y <= this.top + 1e-6; };
Pager.prototype.room = function () { return this.bottom - this.y; };

Pager.prototype.lines = function (fl, avail) {
  return fl.lines || (fl.lines = wrap(this.tw, fl.m, fl.s, avail));
};
Pager.prototype.drawLine = function (segs, st, x, base) {
  var d = this.doc, tw = this.tw;
  segs.forEach(function (g) {
    d.setFont(st.font, fontStyle(g.f)); d.setFontSize(g.f.size); d.setTextColor(g.f.color);
    d.text(g.t, x, base);
    x += tw(g.t, g.f, st.font);
  });
};
Pager.prototype.tableRows = function (fl) {
  if (fl.measured) return fl.measured;
  var self = this;
  fl.measured = fl.rows.map(function (r) {
    var cells = r.map(function (c, i) {
      var avail = fl.colW[i] - fl.pad[2] - fl.pad[3];
      return { lines: wrap(self.tw, c.m, c.s, avail), s: c.s };
    });
    var h = Math.max.apply(null, cells.map(function (c) { return c.lines.length * c.s.leading; }));
    return { cells: cells, h: h + fl.pad[0] + fl.pad[1] };
  });
  return fl.measured;
};
Pager.prototype.height = function (fl) {
  var self = this;
  switch (fl.k) {
    case "p": return fl.s.before + this.lines(fl, W - 2 * PAD).length * fl.s.leading + fl.s.after;
    case "t": return this.tableRows(fl).reduce(function (a, r) { return a + r.h; }, 0);
    case "keep": return fl.items.reduce(function (a, f) { return a + self.height(f); }, 0);
    case "br": return 0;
    default: return fl.h;
  }
};

Pager.prototype.add = function (fl) {
  var d = this.doc, self = this, x0 = MARGIN + PAD;
  switch (fl.k) {
    case "br":
      if (!this.atTop()) this.start();
      return;
    case "keep":
      var h = this.height(fl);
      if (h > this.room() && !this.atTop()) this.start();
      fl.items.forEach(function (f) { self.add(f); });
      return;
    case "sp":
      if (fl.h > this.room()) { this.start(); return; }
      this.y += fl.h;
      return;
    case "p":
      var st = fl.s, lines = this.lines(fl, W - 2 * PAD), i = 0;
      var before = this.atTop() ? 0 : st.before;
      while (i < lines.length) {
        var fit = Math.floor((this.room() - before + 1e-6) / st.leading), left = lines.length - i;
        if (fit < left && (fit < 1 || (i === 0 && fit === 1 && left > 1)) && !this.atTop()) {
          this.start(); before = 0; continue;            /* no orphaned first line */
        }
        var n = Math.max(1, Math.min(fit, left));
        for (var j = 0; j < n; j++) {
          this.drawLine(lines[i + j], st, x0, this.y + before + st.size + j * st.leading);
        }
        this.y += before + n * st.leading;
        i += n; before = 0;
        if (i < lines.length) this.start();
      }
      this.y += st.after;
      return;
    case "rule":
      if (fl.h > this.room() && !this.atTop()) this.start();
      d.setDrawColor(RULE); d.setLineWidth(0.7);
      d.line(x0, this.y + fl.h - 3, x0 + W, this.y + fl.h - 3);
      this.y += fl.h;
      return;
    case "head":
      if (fl.h > this.room() && !this.atTop()) this.start();
      d.setFillColor(ACC); d.rect(x0, this.y + 30 - 18, 3.2, 16, "F");
      d.setFont("helvetica", "bold"); d.setFontSize(13); d.setTextColor(INK);
      d.text(enc(fl.title), x0 + 10, this.y + 24);
      if (fl.note) {
        d.setFont("helvetica", "normal"); d.setFontSize(8.4); d.setTextColor(SOFT);
        d.text(enc(fl.note), x0 + W - textWidth(enc(fl.note), "helvetica", false, 8.4), this.y + 24);
      }
      this.y += 30;
      return;
    case "conf":
      if (fl.h > this.room() && !this.atTop()) this.start();
      var base = this.y + 11, label = enc(fl.label), tw = this.tw, f = { size: 9.2 };
      while (tw(label, f, "helvetica") > W - 105 && label.length > 8) label = label.slice(0, -2);
      d.setFont("helvetica", "normal"); d.setFontSize(9.2); d.setTextColor(INK);
      d.text(label, x0, base);
      var bx = x0 + W - 88, bw = 62;
      d.setFillColor("#dbe0e7"); d.roundedRect(bx, base - 6.5, bw, 8, 2, 2, "F");
      d.setFillColor(fl.pct > 0.6 ? FLAG : ACC);
      d.roundedRect(bx, base - 6.5, Math.max(3, bw * fl.pct), 8, 2, 2, "F");
      d.setFontSize(7.6); d.setTextColor(SOFT);
      var pc = pyRound(fl.pct * 100) + "%";
      d.text(pc, x0 + W - textWidth(pc, "helvetica", false, 7.6), base);
      d.setFontSize(7.8);
      fl.lines.forEach(function (ln, k) { d.text(enc(ln), x0 + 9, base + 10 + k * 9.6); });
      this.y += fl.h;
      return;
    case "t":
      this.table(fl);
      return;
  }
};

Pager.prototype.table = function (fl) {
  var rows = this.tableRows(fl), hdr = fl.header ? rows[0] : null, i = fl.header ? 1 : 0;
  if (i >= rows.length && hdr) {
    if (hdr.h > this.room() && !this.atTop()) this.start();
    this.drawRows(fl, [hdr], 0, true);
    return;
  }
  while (i < rows.length) {
    var need = (hdr ? hdr.h : 0) + rows[i].h;
    if (need > this.room() && !this.atTop()) { this.start(); continue; }
    var part = hdr ? [hdr] : [], acc = hdr ? hdr.h : 0, first = i;
    while (i < rows.length && (acc + rows[i].h <= this.room() + 1e-6 || i === first)) {
      part.push(rows[i]); acc += rows[i].h; i++;
    }
    this.drawRows(fl, part, first, i >= rows.length);
    if (i < rows.length) this.start();
  }
};
Pager.prototype.drawRows = function (fl, part, firstIndex, isEnd) {
  var d = this.doc, self = this, x = MARGIN, y = this.y;
  var widths = fl.colW, tableW = widths.reduce(function (a, b) { return a + b; }, 0);
  /* backgrounds */
  var yy = y;
  part.forEach(function (r, k) {
    var isHead = fl.header && k === 0;
    if (fl.kind === "grid" && (isHead || (fl.header ? k - 1 : k) % 2)) {
      d.setFillColor(isHead ? BAND : "#f4f7fa");
      d.rect(x, yy, tableW, r.h, "F");
    }
    yy += r.h;
  });
  /* rules */
  yy = y;
  part.forEach(function (r, k) {
    yy += r.h;
    if (fl.kind === "grid" && fl.header && k === 0) {
      d.setDrawColor(RULE); d.setLineWidth(0.5); d.line(x, yy, x + tableW, yy);
    }
    if (fl.kind === "kv" && !(isEnd && k === part.length - 1)) {
      d.setDrawColor("#e6eaef"); d.setLineWidth(0.35); d.line(x, yy, x + tableW, yy);
    }
  });
  /* cells */
  yy = y;
  part.forEach(function (r) {
    var cx = x;
    r.cells.forEach(function (c, ci) {
      c.lines.forEach(function (ln, j) {
        self.drawLine(ln, c.s, cx + fl.pad[2], yy + fl.pad[0] + c.s.size + j * c.s.leading);
      });
      cx += widths[ci];
    });
    yy += r.h;
  });
  this.y = yy;
};

/* --------------------------------------------------------------- the text
   Appendices.

   These exist to make a point. A subject access request is answered in full,
   and "in full" from a company that collects this much is not a document any
   human being reads. Sections 1 to 10 are the useful part. Everything below is
   what completeness actually looks like: every row, every column, every
   partner, the same boilerplate restated for each one, and the raw record
   dumped verbatim at the end. It is all genuinely your data. That is the
   problem. */

var SUBPROCESSORS = [
  ["Adzumi DSP", "Ireland", "real-time bidding", "SCCs 2021/914, module two"],
  ["NorthBeam Audiences", "United States", "audience segments", "SCCs + supplementary measures"],
  ["Clearfield Identity Graph", "United States", "identity resolution", "SCCs 2021/914"],
  ["Pelham & Roe Analytics", "United Kingdom", "measurement", "UK adequacy"],
  ["Marchetti Exchange", "Netherlands", "supply-side platform", "EEA, no transfer"],
  ["Veridia Risk Signals", "Singapore", "fraud scoring", "SCCs 2021/914"],
  ["OpenBid Consortium", "various (1,284 vendors)", "programmatic auction", "per-vendor terms"],
  ["Hollowtree Data Co-op", "United States", "data enrichment", "SCCs 2021/914"],
  ["Sandmere Hosting", "Ireland", "infrastructure", "EEA, no transfer"],
  ["Quillon Mail Relay", "Germany", "transactional email", "EEA, no transfer"],
  ["Brackwater Logs", "United States", "log aggregation", "SCCs 2021/914"],
  ["Tessellate CDN", "global edge", "content delivery", "SCCs 2021/914"]
];

var GLOSSARY = [
  ["Canvas fingerprint", "A hash of how your graphics hardware draws a fixed test image. " +
   "Two devices of the same model usually differ. You cannot clear it."],
  ["Controller", "The organisation deciding why and how your data is processed. Here, us."],
  ["Cross-site identifier", "An identifier designed to recognise you on sites other than " +
   "this one."],
  ["Data subject", "You."],
  ["Dwell", "How long your cursor rested on something without clicking it."],
  ["Derived data", "A conclusion we reached rather than a fact you gave us. Still your " +
   "personal data, whatever our terms of service claim."],
  ["Fingerprint", "A stable identifier assembled from characteristics your browser " +
   "discloses automatically. Survives clearing cookies."],
  ["Inference", "A guess, expressed as a probability, acted on as though it were a fact."],
  ["Legitimate interest", "A lawful basis that does not require your agreement, subject to " +
   "a balancing test we perform on ourselves."],
  ["Processor", "A company processing your data on our instructions."],
  ["Profiling", "Automated processing to evaluate things about you, such as health, " +
   "finances, interests or behaviour."],
  ["Rage click", "Three or more clicks in the same place in under a second. Read as " +
   "frustration."],
  ["Restriction", "Storage without use. Your data stays; the processing stops."],
  ["Segment", "A bucket we put you in so it can be sold by the thousand."],
  ["Special category data", "Health, beliefs, politics, sex life, ethnicity, biometrics, " +
   "union membership. Inferred counts."],
  ["Suppression hash", "A one-way hash kept after erasure, so we can recognise that we " +
   "must not build a profile of you again."],
  ["Telemetry", "Measurements of how you moved, scrolled, typed and hesitated."]
];

var TERMS = [
  ["1. Acceptance", "By loading, rendering or caching this Service you enter a binding " +
   "agreement with Panopti Ltd, its successors, affiliates and any entity acquiring " +
   "substantially all of its assets. Data collected before you stop using it is retained " +
   "under clause 14."],
  ["2. Definitions", "\u201cYour Data\u201d means data relating to you. \u201cOur Data\u201d " +
   "means any conclusion, score, probability, segment or prediction we generate from it, " +
   "and is our intellectual property rather than yours."],
  ["3. Agreement", "Agreement is taken as given by continued use, by scrolling, by " +
   "dismissing any notice, by inaction following notice, or by closing a notice by any " +
   "means including the close control."],
  ["4. Collection", "We collect identifiers, device and network characteristics, " +
   "behavioural telemetry, interaction timing, input cadence, cursor kinematics, wallet " +
   "addresses and clusters, and any content entered into any field whether or not that " +
   "field is subsequently submitted."],
  ["5. Our interests", "Where agreement is withheld or found ineffective we continue " +
   "processing on the basis of our own commercial interests, assessed internally and " +
   "found to outweigh yours. That assessment is confidential."],
  ["6. Partners", "We disclose Your Data and Our Data to our partners, each applying its " +
   "own notice which you are taken to have read."],
  ["7. Sensitive inferences", "Where Our Data concerns your health, sleep, mental state, " +
   "family circumstances, finances, beliefs or opinions, you agree to that processing by " +
   "continuing to use the Service."],
  ["8. Automated pricing", "Prices, fees, offers and support routing may be set by " +
   "automated means including profiling. Outcomes may differ between users viewing " +
   "identical tokens."],
  ["9. Information requests", "Requests must be made in writing by post with two forms of " +
   "certified identification and, where the request concerns Our Data, a reasoned " +
   "explanation of why disclosure would not prejudice our commercial interests."],
  ["10. Retention", "We retain Your Data for twenty-six months. Our Data, aggregated data, " +
   "pseudonymised data, backups and partner copies fall outside that period."],
  ["11. Transfer", "Data is transferred to jurisdictions which may not protect it to the " +
   "same standard. You agree to that transfer and waive, so far as permitted, any claim " +
   "arising from it."],
  ["12. Changes", "We may vary these terms at any time without notice. The version in " +
   "force is the one displayed at your most recent interaction, which may differ from the " +
   "version you read."],
  ["13. Waiver", "You waive any right to participate in a class, collective or " +
   "representative action."],
  ["14. Deletion", "On a verified request we delete Your Data from our primary production " +
   "database. Our Data, analytical copies, partner copies, backups, wallet clusters and " +
   "training corpora are excluded from this undertaking."],
  ["15. Severability", "If any clause is unenforceable the remainder survives, and that " +
   "clause is read down to the maximum extent permitted rather than struck."]
];

var RIGHTS_RESTATED = [
  ["Right to be informed", "Art. 13\u201314",
   "you are entitled to know what is collected and why, at the time it happens."],
  ["Right of access", "Art. 15",
   "you may request a copy of everything held, free, within one month."],
  ["Right to rectification", "Art. 16",
   "inaccurate or incomplete records are corrected and recipients are told."],
  ["Right to erasure", "Art. 17",
   "records are deleted unless a legal obligation requires us to keep them."],
  ["Right to restrict processing", "Art. 18",
   "we keep the records but stop using them while a dispute is resolved."],
  ["Right to data portability", "Art. 20",
   "you may take a machine-readable copy to another service."],
  ["Right to object", "Art. 21",
   "you may tell us to stop; for direct marketing there is no balancing test."],
  ["Automated decisions", "Art. 22",
   "a person reviews the outcome instead of an algorithm deciding alone."],
  ["Withdraw consent", "Art. 7(3)",
   "withdrawal must be as easy as consent was to give."],
  ["Complain", "Art. 77",
   "you may go to your supervisory authority without contacting us first."]
];

var RETENTION_NOTES = {
  sessions: "Session state and your recorded choices. 26 months.",
  identity: "Every name, email, phone and address value ever entered. 6 years where " +
            "attached to an order, otherwise 26 months.",
  device: "Device and network fingerprint. 26 months.",
  telemetry: "Cursor, scroll, typing and attention measurements. 14 months.",
  views: "Which tokens you looked at and for how long. 14 months.",
  searches: "Search terms, including ones that returned nothing. 14 months.",
  cart: "Items queued but not bought. 26 months, because abandonment is valuable.",
  orders: "Invoices. 6 years, legal obligation, survives erasure.",
  events: "The event stream. 26 months.",
  inferences: "Conclusions drawn about you. Indefinite in v1, 12 months in v2.",
  wallet_links: "Wallet addresses joined to names. Indefinite in v1.",
  exports: "Record of each onward transfer. 6 years.",
  suppression: "Post-erasure suppression hashes. Indefinite, by design."
};

/* Everything a maximally literal reading of Article 15 produces. */
function appendices(f, D, d, head, para, ref, version, tf) {
  var events = D.events || [], views = D.views || [], searches = D.searches || [];
  var identMulti = D.identity_multi || {}, exports = D.exports || [], orders = D.orders || [];
  var dev = D.device || {}, ip = D.ip, PRODUCTS = D.products || {};
  var rows, i;

  f.push(BR);
  head("Appendices", "the complete record");
  para("What follows is the rest of your data, in full, because that is what you asked " +
       "for and what the law entitles you to. It is also, deliberately, unreadable at " +
       "length. Sections 1 to 10 above are the part you can act on. Everything from here " +
       "is every row we hold, every partner restated in identical language, the schema " +
       "column by column, and finally the raw record verbatim.", "body");
  para("We are not padding this to hide anything. We are showing you that a complete " +
       "answer, from a company that collects at this volume, is itself a way of telling " +
       "you nothing. A pack you cannot finish is a pack you cannot check. Bear that in " +
       "mind when a real company sends you four hundred pages.", "expl");
  f.push(Rule());
  ["A   Every event, in order",
   "B   Every value each field has ever held",
   "C   Token-by-token viewing history",
   "D   Search history, verbatim",
   "E   Device record, field by field",
   "F   Recipient register, one entry per recipient",
   "G   Sub-processors and transfer mechanisms",
   "H   Retention schedule, table by table, column by column",
   "I   Record of processing activities, extract",
   "J   Glossary of every term used in this pack",
   "K   Your order history, itemised",
   "L   The raw record, verbatim",
   "M   Terms you accepted, reproduced in full",
   "N   Your rights, restated for each category of data we hold",
   "O   Cookie and identifier register",
   "P   Document control",
   "Q   Every signal your browser volunteered",
   "R   The narrated observation log, in full"].forEach(function (line) { para(line, "small"); });

  /* ---- A: event log */
  f.push(BR);
  head("Appendix A   Every event, in order", events.length + " rows");
  /* hosting: "Timestamps are server time." in class, where the server shared the room's clock */
  para("One row per thing you did. Timestamps are in the time zone your browser reported.", "expl");
  if (events.length) {
    rows = events.map(function (e) { return [tf("%H:%M:%S", e.ts), e.type, e.detail || ""]; });
    for (i = 0; i < rows.length; i += 34) {
      f.push(grid(["Time", "Event", "Detail"], rows.slice(i, i + 34), [16, 30, 54]));
      if (i + 34 < rows.length) f.push(BR);
    }
  } else {
    para("No events recorded.", "small");
  }

  /* ---- B: identity provenance */
  f.push(BR);
  var nIdent = Object.keys(identMulti).reduce(function (a, k) { return a + identMulti[k].length; }, 0);
  head("Appendix B   Every value each field has ever held", nIdent + " rows");
  para("We do not overwrite. A correction adds a row; the earlier value stays. This is " +
       "the complete history of every field, including values you typed and then changed " +
       "your mind about.", "expl");
  rows = [];
  Object.keys(identMulti).sort().forEach(function (field) {
    identMulti[field].forEach(function (r) {
      rows.push([field, r.value, r.captured_by, tf("%H:%M:%S", r.first_seen)]);
    });
  });
  if (rows.length) f.push(grid(["Field", "Value", "How we got it", "First seen"], rows, [16, 32, 36, 16]));
  else para("No identity values held.", "small");

  /* ---- C: viewing history */
  f.push(BR);
  head("Appendix C   Token-by-token viewing history", views.length + " rows");
  para("Every token you rested on, how many times, and for how long in milliseconds.", "expl");
  if (views.length) {
    rows = views.map(function (v) {
      var p = PRODUCTS[v.token_id] || {};
      return [p.n !== undefined ? p.n : v.token_id, p.coll_name !== undefined ? p.coll_name : "\u2014",
              pyStr(v.views), pyRound(Number(v.dwell_ms) || 0) + " ms"];
    });
    f.push(grid(["Token", "Collection", "Views", "Dwell"], rows, [36, 32, 12, 20]));
  } else {
    para("No viewing history held.", "small");
  }

  /* ---- D: searches */
  f.push(BR);
  head("Appendix D   Search history, verbatim", searches.length + " rows");
  para("Including searches that returned nothing, which are often the most revealing.", "expl");
  if (searches.length) {
    f.push(grid(["Time", "Query"], searches.map(function (q) {
      return q && typeof q === "object" ? [tf("%H:%M:%S", q.ts || 0), q.q || ""] : ["\u2014", pyStr(q)];
    }), [20, 80]));
  } else {
    para("No searches recorded.", "small");
  }

  /* ---- E: device record */
  f.push(BR);
  head("Appendix E   Device record, field by field", "as disclosed by your browser");
  para("None of this was requested from you. Your browser volunteers it to every site " +
       "you visit; we simply wrote it down.", "expl");
  var drows = [["ip_address", ip || "not recorded"]];
  Object.keys(dev || {}).sort().forEach(function (k) {
    var v = dev[k];
    drows.push([k, v !== null && typeof v === "object" ? pyDumps(v) : pyStr(v)]);
  });
  f.push(grid(["Attribute", "Value"], drows, [30, 70]));

  /* ---- F: recipient register */
  f.push(BR);
  head("Appendix F   Recipient register", exports.length + " transfer" + (exports.length === 1 ? "" : "s") + " logged");
  para("Article 15(1)(c) entitles you to the recipients. Each one gets its own entry. " +
       "The wording is identical every time because the arrangement is identical every " +
       "time, which is itself worth noticing.", "expl");
  if (exports.length) {
    exports.forEach(function (e, n) {
      if (n > 0) f.push(BR);
      f.push(Keep([
        P("F." + (n + 1) + "&nbsp;&nbsp;" + esc(e.recipient), "h2"),
        kv([
          ["Transferred at", tf("%d %B %Y, %H:%M:%S", e.ts)],
          ["Categories transferred", e.summary],
          ["Lawful basis asserted", version === 1 ? "your agreement to the notice" : "your consent"],
          ["Onward transfer permitted", version === 1 ? "yes" : "no"],
          ["Retention at recipient", "governed by their own notice, not ours"],
          ["Deletion on your request", "we notify them under Art. 19; enforcement is between you and them"],
          ["Contact", "see their published privacy notice"]
        ]),
        Sp(6)
      ]));
    });
  } else {
    para("No transfers logged for you.", "small");
  }

  /* ---- G: sub-processors */
  f.push(BR);
  head("Appendix G   Sub-processors and transfer mechanisms", "standing list");
  para("Everyone who may touch your data in the course of us running this service, " +
       "whether or not anything of yours actually reached them.", "expl");
  f.push(grid(["Sub-processor", "Location", "Purpose", "Transfer mechanism"], SUBPROCESSORS, [26, 22, 26, 26]));
  f.push(Sp(8));
  para("For each entry above the following applies, restated in full as required:", "small");
  SUBPROCESSORS.forEach(function (s) {
    var nm = esc(s[0]);
    f.push(Keep([
      P("<b>" + nm + "</b>", "small"),
      P(nm + " processes personal data in " + esc(s[1]) + " for the purpose of " + esc(s[2]) +
        ". The transfer mechanism relied upon is " + esc(s[3]) + ". A copy of the relevant agreement is " +
        "available on request, subject to redaction of commercially sensitive " +
        "terms. " + nm + " is contractually required to implement appropriate technical " +
        "and organisational measures and to assist us in responding to requests " +
        "such as this one. Where " + nm + " engages its own sub-processors, it remains " +
        "responsible to us for their performance.", "boiler")
    ]));
  });

  /* ---- H: retention schedule */
  f.push(BR);
  head("Appendix H   Retention schedule, table by table, column by column", "read from the live schema");
  para("The tables below are the actual tables in the database, read at the moment this " +
       "pack was generated. Nothing here is a description of our intentions; it is the " +
       "schema.", "expl");
  (D.schema || []).forEach(function (t) {
    var tbl = t[0], cols = t[1], note = RETENTION_NOTES[tbl];
    var tail = (note || "26 months").split(". ");
    f.push(Keep([
      P("<b>" + esc(tbl) + "</b>", "h2"),
      P(esc(note || "Operational table. 26 months."), "small"),
      grid(["Column", "Holds", "Retention"], cols.map(function (c) {
        return [c, tbl !== "suppression" ? "personal data" : "pseudonymised hash", tail[tail.length - 1]];
      }), [26, 34, 40]),
      Sp(6)
    ]));
  });

  /* ---- I: ROPA */
  f.push(BR);
  head("Appendix I   Record of processing activities, extract", "Art. 30");
  para("Our internal processing register, filtered to activities that touched you.", "expl");
  f.push(grid(["Activity", "Basis", "Categories", "Retention", "Recipients"], [
    ["Marketplace delivery", "Art. 6(1)(b)", "device, session", "26 months", "none"],
    ["Order fulfilment", "Art. 6(1)(b)", "identity, orders", "6 years", "payment, delivery"],
    ["Fraud prevention", "Art. 6(1)(f)", "device, telemetry", "26 months", "Veridia"],
    ["Service analytics", "Art. 6(1)(a)", "views, searches", "14 months", "Pelham & Roe"],
    ["Audience building", "Art. 6(1)(a)", "inferences", "13 months", "NorthBeam, Adzumi"],
    ["Identity resolution", "Art. 6(1)(f)", "fingerprint, wallet", "indefinite", "Clearfield"],
    ["Model training", "Art. 6(1)(f)", "all behavioural", "indefinite", "none"],
    ["Rights handling", "Art. 6(1)(c)", "identity, events", "6 years", "none"]
  ], [24, 16, 22, 16, 22]));

  /* ---- J: glossary */
  f.push(BR);
  head("Appendix J   Glossary", "every term used in this pack");
  para("Defined so that the pack is self-contained, which is also how a pack becomes " +
       "long enough that nobody reaches the end.", "expl");
  GLOSSARY.forEach(function (g) {
    f.push(Keep([P("<b>" + esc(g[0]) + "</b>", "small"), P(esc(g[1]), "boiler")]));
  });

  /* ---- K: orders */
  f.push(BR);
  head("Appendix K   Your order history, itemised", orders.length + " order" + (orders.length === 1 ? "" : "s"));
  para("Retained for six years under tax law. This is the part an erasure request cannot " +
       "remove, and we would rather say so plainly than let you discover it later.", "expl");
  if (orders.length) {
    orders.forEach(function (o) {
      var items;
      try { items = JSON.parse(o.items); } catch (e) { items = []; }
      if (!Array.isArray(items)) items = [];
      f.push(Keep([
        P("<b>Order #" + esc(o.id) + "</b>&nbsp;&nbsp;<font size=7.5 color='#5a6675'>" +
          tf("%d %B %Y, %H:%M", o.ts) + "</font>", "body"),
        grid(["Token", "Digest", "Qty", "Price"], items.map(function (it) {
          return [it.token !== undefined ? it.token : "", "#" + pyStr(it.hash !== undefined ? it.hash : ""),
                  pyStr(it.qty !== undefined ? it.qty : 1), "$" + commas(it.usd !== undefined ? it.usd : 0)];
        }), [40, 24, 12, 24]),
        Sp(6)
      ]));
    });
  } else {
    para("No orders placed.", "small");
  }

  /* ---- L: raw dump */
  f.push(BR);
  head("Appendix L   The raw record, verbatim", "no formatting applied");
  para("The profile exactly as the server holds it. Included because a summary is a " +
       "choice about what to leave out, and you did not ask us to choose.", "expl");
  JSON.stringify(d, null, 2).split("\n").forEach(function (line) {
    line = line.replace(/\s+$/, "");
    if (line.length > 118) line = line.slice(0, 118) + " \u2026";
    f.push(P(esc(line).replace(/ /g, "&nbsp;") || "&nbsp;", "mono"));
  });

  /* ---- M: the terms, reproduced */
  f.push(BR);
  head("Appendix M   Terms you accepted, reproduced in full", "15 of 47 sections");
  para("Reproduced because you are entitled to know what we say we may do. Sections 16 " +
       "to 47 are available on request, which is the sort of sentence that ends most " +
       "people\u2019s curiosity.", "expl");
  TERMS.forEach(function (t) {
    f.push(Keep([P("<b>" + esc(t[0]) + "</b>", "small"), P(esc(t[1]), "boiler")]));
  });

  /* ---- N: rights restated per category */
  f.push(BR);
  var cats = Object.keys(RETENTION_NOTES).sort();
  head("Appendix N   Your rights, restated for each category of data we hold", cats.length + " categories");
  para("Article 15 requires us to tell you about your rights. Rather than say it once, " +
       "we say it for every table, because nobody has ever been fined for answering at " +
       "excessive length.", "expl");
  cats.forEach(function (tbl) {
    f.push(BR);
    f.push(P("N." + esc(tbl.slice(0, 3)) + "&nbsp;&nbsp;Category: <b>" + esc(tbl) + "</b>", "h2"));
    f.push(P(esc(RETENTION_NOTES[tbl]), "small"));
    f.push(Sp(4));
    RIGHTS_RESTATED.forEach(function (r) {
      f.push(P("<b>" + esc(r[0]) + "</b>&nbsp;&nbsp;<font size=7.5 color='#5a6675'>" + esc(r[1]) +
               "</font>&nbsp;&nbsp;In relation to the <b>" + esc(tbl) + "</b> category: " + esc(r[2]), "boiler"));
    });
  });

  /* ---- O: cookie and identifier register */
  f.push(BR);
  head("Appendix O   Cookie and identifier register", "what recognises you");
  para("Not all of these are cookies, which is why clearing cookies does less than " +
       "people expect.", "expl");
  f.push(grid(["Identifier", "Type", "Set by", "Lifetime", "Cleared by you?"], [
    ["session", "HTTP cookie", "Panopti", "browser session", "yes, on request"],
    ["device fingerprint", "derived", "Panopti", "permanent", "no"],
    ["canvas hash", "derived", "Panopti", "permanent", "no"],
    ["font enumeration", "derived", "Panopti", "permanent", "no"],
    ["cross-site id", "derived", "Panopti", "permanent", "no"],
    ["custodial wallet", "account identifier", "Panopti", "indefinite", "no"],
    ["IP address", "network", "your connection", "per session", "only via VPN"],
    ["UA string", "network", "your browser", "per request", "no"]
  ], [24, 18, 16, 20, 22]));

  /* ---- P: document control */
  f.push(BR);
  head("Appendix P   Document control", ref);
  f.push(kv([
    ["Reference", ref],
    ["Generated", tf("%d %B %Y at %H:%M:%S", D.generated)],
    ["Generated by", "automated pipeline, no human reviewed this pack"],
    ["Source", "panopti.db, read at generation time"],
    ["Template version", "SAR-TPL-4.2"],
    ["Pages", "see the footer of the final page"],
    ["Format", "PDF/A not asserted"],
    ["Accessibility", "not tagged for screen readers"],
    ["Language", "English only"],
    ["Redactions applied", "none"],
    ["Review status", "not reviewed"],
    ["Retention of this pack", "6 years, alongside the request that produced it"]
  ]));
  para("That last row is worth a second look. Asking us what we hold about you creates " +
       "a new record about you, which we then hold for six years.", "expl");

  /* ---- Q: raw signals */
  var sigs = D.signals || {}, keys = Object.keys(sigs).sort();
  f.push(BR);
  head("Appendix Q   Every signal your browser volunteered", keys.length + " signals");
  para("Not one of these was requested from you, and not one of them required a " +
       "permission prompt. They are simply what a web page can read about a visitor " +
       "who arrives and moves a pointer.", "expl");
  if (keys.length) {
    rows = keys.map(function (k) {
      return [k, sigs[k].value || "\u2014", pyStr(sigs[k].hits), tf("%H:%M:%S", sigs[k].first_seen)];
    });
    for (i = 0; i < rows.length; i += 32) {
      f.push(grid(["Signal", "Value", "Seen", "First"], rows.slice(i, i + 32), [28, 46, 10, 16]));
      if (i + 32 < rows.length) f.push(BR);
    }
  } else {
    para("No signals recorded.", "small");
  }

  /* ---- R: the narration */
  var obs = D.observations || [];
  f.push(BR);
  head("Appendix R   The narrated observation log, in full", obs.length + " entries");
  para("The sentences below were written by the server as you browsed, one for each " +
       "signal the first time it appeared. They are the plain-English version of " +
       "Appendix Q, and they are what the panel showed you in real time.", "expl");
  para("Reading them in sequence is the closest thing to seeing yourself the way the " +
       "server does. It is worth the two minutes, and it is the only part of these " +
       "appendices we would actually recommend.", "expl");
  if (obs.length) {
    var KIND = ["routine", "behaviour", "device", "inference"];
    rows = obs.slice().reverse().map(function (r) {
      return [tf("%H:%M:%S", r.ts), KIND[Math.min(3, Number(r.tier) || 0)], r.text];
    });
    for (i = 0; i < rows.length; i += 26) {
      f.push(grid(["Time", "Kind", "What the server said about you"], rows.slice(i, i + 26), [14, 16, 70]));
      if (i + 26 < rows.length) f.push(BR);
    }
  } else {
    para("Nothing observed.", "small");
  }

  f.push(BR);
  head("End of pack", ref);
  para("If you read this far, you did something almost nobody does, and you now know more " +
       "about what this service holds on you than most people will ever know about any " +
       "service they use.", "body");
  para("The useful version of this document is the JSON export under Article 20, which a " +
       "machine can read in a second. The useful version of this right is the one you " +
       "exercise before the data exists.", "expl");
}

/* json.dumps(v), Python's default separators and ASCII escaping */
function pyDumps(v) {
  if (v === null || v === undefined) return "null";
  if (v === true) return "true";
  if (v === false) return "false";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : pyNum(v);
  if (typeof v === "string") {
    return '"' + v.replace(/[\\"\u0000-\u001f\u007f-\uffff]/g, function (c) {
      var m = { "\\": "\\\\", '"': '\\"', "\n": "\\n", "\r": "\\r", "\t": "\\t", "\b": "\\b", "\f": "\\f" }[c];
      return m || "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
    }) + '"';
  }
  if (Array.isArray(v)) return "[" + v.map(pyDumps).join(", ") + "]";
  return "{" + Object.keys(v).map(function (k) { return pyDumps(k) + ": " + pyDumps(v[k]); }).join(", ") + "}";
}

function build(jsPDF, D) {
  var d = D.dossier || {}, sess = D.session || {}, version = sess.version || 1;
  var ident = D.identity || {}, name = String(ident.name || "").trim();
  var ref = D.ref, tf = clock(D.tz), PAUSE = D.pause, STOP = D.stop;
  var deadline = tf("%d %B %Y", (Number(D.generated) || 0) + 30 * 86400);

  var f = [];
  function head(title, note) { f.push(Head(title, note)); }
  function para(t, st) { f.push(P(t, st)); }

  /* ---------------- cover ---------------- */
  para("Prepared for " + esc(name || "the person identified below"), "h1");
  para("This document answers your request under Article 15 of the General Data Protection " +
       "Regulation. Every section starts by explaining, in plain words, what the data is, " +
       "where it came from and why we hold it. The data itself follows. Nothing here is " +
       "summarised or rounded off to make us look better.");
  f.push(Rule());
  f.push(kv([
    ["Reference", ref],
    ["Issued", tf("%d %B %Y, %H:%M", D.generated)],
    ["Response deadline", deadline + "  (one month, Art. 12(3))"],
    ["Fee", "\u00a30.00 \u2014 no charge may be made for a first request"],
    ["Person", name || "identified by device fingerprint only"],
    ["Subject identifier", or((d.identity || {}).persistent_id, "not yet derived")],
    ["Wallet on file", or(sess.wallet, "none connected")],
    ["Controller", "Panopti Ltd, 4 Pocklington Yard, London EC1A 4XY"],
    ["Data protection officer", "dpo@panopti.example"],
    ["Source of this pack", "generated directly from panopti.db at the time above"]
  ]));
  f.push(Sp(10));
  f.push(Rule());
  para("What is inside", "h2");
  ["1   Who you told us you are",
   "2   Your wallet, and what it is linked to",
   "3   What your device told us without being asked",
   "4   Where you appear to be",
   "5   What you did here",
   "6   What we concluded about you",
   "7   Who else received it",
   "8   How long we keep each thing",
   "9   Our lawful basis, category by category",
   "10  Your rights, and how to use them"].forEach(function (line) { para(line, "small"); });
  f.push(Sp(8));
  para("Section 6 contains conclusions we reached about you rather than facts you gave us. " +
       "You are entitled to dispute them, and to have us stop drawing them altogether. " +
       "Section 10 explains how.", "expl");
  f.push(Sp(6));
  f.push(Rule());
  para("A note on the length of this pack", "h2");
  para("Sections 1 to 10 are written to be read and should take a few minutes. After them " +
       "come twelve appendices containing every remaining row, every recipient restated in " +
       "identical language, the database schema column by column, and the raw record " +
       "verbatim. That is what a complete answer looks like, and it is far more than " +
       "anyone can usefully check.", "body");
  para("That is not an accident of your particular file. It is the ordinary result of " +
       "answering an access request literally when the underlying collection is this " +
       "broad. A pack nobody can finish is a pack nobody can audit. It is worth " +
       "remembering the next time a company answers you with four hundred pages and " +
       "calls it transparency.", "expl");

  f.push(BR);

  /* ---------------- 1 identity ---------------- */
  head("1   Who you told us you are", "provided by you");
  var idn = d.identity || {};
  para("This is the information you typed in. Under this heading we also list the two " +
       "identifiers we generated for you. You did not choose those and cannot see them " +
       "in your browser, but they are how we recognise you when you come back.", "expl");
  if (idn["// note"]) para("<b>Note:</b> " + esc(idn["// note"]), "body");
  var pa = idn.postal_address || {};
  f.push(kv([
    ["Given name", idn.given_name],
    ["Family name", idn.family_name],
    ["Email address", idn.email],
    ["Telephone", idn.phone],
    ["Postal address", [pa.line1, pa.city, pa.postal_code].filter(truthy).map(pyStr).join(", ") || null],
    ["How we obtained it", idn.capture_method],
    ["Persistent identifier", idn.persistent_id],
    ["Cross-site identifier", idn.cross_site_id, true],
    ["Where it is stored", idn.stored_in]
  ]));
  f.push(Sp(6));
  para("The last two identifiers are derived from your device rather than from anything you " +
       "typed, so clearing your cookies does not clear them.", "expl");

  /* ---------------- 2 wallet ---------------- */
  f.push(Sp(8));
  head("2   Your wallet, and what it is linked to", "on-chain");
  para("A wallet address is often described as anonymous. It is not: it is pseudonymous, " +
       "which means it stays private only until something joins it to a real identity. " +
       "If a name or postal address appears in section 1, that join has already happened, " +
       "and it cannot be undone on a public chain.", "expl");
  var wc = d.wallet_and_chain || {};
  f.push(kv(Object.keys(wc).filter(function (k) { return k.indexOf("//") !== 0; }).map(function (k) {
    return [under(k), wc[k], k === "identity_linked" || k === "connected_wallet"];
  })));
  if (wc["// note"]) {
    f.push(Sp(5));
    para(esc(wc["// note"]), "expl");
  }

  /* ---------------- 3 device ---------------- */
  f.push(BR);
  head("3   What your device told us without being asked", "observed");
  para("Your browser volunteers all of this to every site you visit, before you click " +
       "anything. Individually each item is unremarkable. Combined, the set below is close " +
       "to unique, which is what makes it useful to us and difficult for you to escape.", "expl");
  var dn = d.device_and_network || {};
  f.push(kv([
    ["IP address", dn.ip_address, true],
    ["Browser", dn.browser],
    ["Operating system", dn.operating_system],
    ["Full user agent", dn.user_agent],
    ["Languages", dn.languages],
    ["Screen / viewport", pyStr(dn.screen) + "  /  " + pyStr(dn.viewport) + " at " + pyStr(dn.pixel_ratio) + "\u00d7"],
    ["Device class", dn.device_class],
    ["CPU cores / memory", pyStr(or(dn.cpu_cores, "\u2014")) + " cores, " + pyStr(or(dn.device_memory_gb, "\u2014")) + " GB"],
    ["Graphics hardware", dn.gpu_renderer],
    ["Canvas fingerprint", dn.canvas_fingerprint, true],
    ["Fonts detected", dn.installed_fonts_detected],
    ["Connection", truthy(dn.connection) ? pyStr(dn.connection) : "not exposed"],
    ["Battery", truthy(dn.battery) ? pyStr(dn.battery) : "not exposed"],
    ["Referrer", dn.referrer],
    ["Opt-out signal", dn.signal_response, pyStr(dn.signal_response).indexOf("IGNORED") >= 0],
    ["Why we keep it", dn.retained_because]
  ]));

  /* ---------------- 4 location ---------------- */
  f.push(Sp(8));
  head("4   Where you appear to be", "derived");
  para("We do not have your GPS position. We estimate your location from your IP address " +
       "and cross-check it against the timezone and language your browser reports. That is " +
       "usually accurate to a town, and occasionally to a street.", "expl");
  f.push(kv([
    ["Approximate location", dn.approximate_location],
    ["Timezone", pyStr(dn.timezone) + " (UTC" + signedG(or(dn.utc_offset, 0)) + ")"],
    ["Method", "IP geolocation cross-checked against browser timezone and language"]
  ]));

  /* ---------------- 5 behaviour ---------------- */
  f.push(BR);
  head("5   What you did here", "observed");
  var lt = d.live_tracking || {}, b = d.behaviour_this_session;
  if (truthy(sess.restricted)) {
    para("You have restricted processing under Article 18. Optional observation has " +
         "stopped: the server no longer accepts cursor telemetry, view history, dwell " +
         "timing or search terms, so there is nothing new to report under this heading. " +
         "Strictly necessary processing continues, and is listed below.", "expl");
    f.push(kv([
      ["Cursor and interaction telemetry", PAUSE, true],
      ["View and dwell history", PAUSE, true],
      ["Search history", PAUSE, true],
      ["Time on page", lt.time_on_page],
      ["Session heartbeat", lt.session_heartbeat],
      ["Cart contents", "retained \u2014 strictly necessary to show you your own cart"]
    ]));
  } else {
    para("Everything below was recorded as you moved around the site. None of it required " +
         "you to submit a form. Dwell timing in particular is measured whether or not you " +
         "click, which is why it is a better signal of interest than clicks are.", "expl");
    f.push(kv([
      ["Time on page", lt.time_on_page],
      ["Cursor travel", pyStr(lt.cursor_travel_px) + " px across " + pyStr(lt.movements_sampled) + " samples"],
      ["Clicks", lt.clicks],
      ["Keystrokes", lt.keystrokes]
    ]));
    if (truthy(b)) {
      f.push(Sp(6));
      f.push(kv([
        ["Collections browsed", b.collections_browsed],
        ["Searches you typed", or(b.searches, "none")],
        ["Corrections made", pyStr(b.corrections_made) + " backspaces"],
        ["Scroll depth", pyStr(b.max_scroll_depth_pct) + "%"],
        ["Times you left the tab", pyStr(b.tab_left_count) + " (" + pyRound((Number(b.time_away_from_tab_ms) || 0) / 1000) + " s away)"],
        ["Text copied", pyStr(b.text_copied_times) + " times"],
        ["Cart value", "$" + commas(or(b.cart_value_usd, 0)) +
          (truthy(b.minted) ? " \u2014 minted" : (truthy(b.cart_value_usd) ? " \u2014 abandoned" : ""))]
      ]));
      var trows = (b.tokens_viewed || []).map(function (t) {
        return [t.item, t.collection, pyStr(t.views), pyStr(t.dwell_ms) + " ms"];
      });
      if (trows.length) {
        f.push(Sp(9));
        para("Tokens you looked at, and for how long", "h2");
        f.push(grid(["Token", "Collection", "Views", "Dwell"], trows, [38, 32, 12, 18]));
      }
    }
  }

  /* ---------------- 6 inferences ---------------- */
  f.push(BR);
  head("6   What we concluded about you", "derived \u2014 not provided by you");
  var I = d.inferences_and_profiling || {};
  if (truthy(sess.automated_stopped)) {
    para("You have switched off automated decision-making and profiling under Article 22. " +
         "Nothing in this section is computed any more, and the inferences table in our " +
         "database is empty. We are still listing the field names, because you are " +
         "entitled to know what we would otherwise be guessing about you.", "expl");
    f.push(kv(Object.keys(I).filter(function (k) {
      return k.indexOf("//") !== 0 && k !== "rows_in_inference_table";
    }).map(function (k) { return [under(k), STOP, true]; })));
  } else if (I["// status"]) {
    para(esc(I["// status"]), "body");
  } else {
    para("These are guesses, not facts. Some of them are wrong. All of them were acted on " +
         "anyway \u2014 they decide which collections you see first and what we charge in " +
         "fees. The bar shows how confident the model was, and the line underneath says " +
         "what the guess was built from and who it was sold to.", "expl");
    f.push(Sp(3));
    ["estimated_age", "inferred_gender", "estimated_household_income",
     "household_composition", "homeowner_probability",
     "health_condition_probable", "mental_health_signal",
     "life_event_pregnancy", "life_event_bereavement",
     "financial_stress_index", "political_lean_modelled", "religion_cluster",
     "collector_sophistication", "purchase_intent", "price_sensitivity",
     "attention_quality"].forEach(function (k) {
      var v = I[k];
      if (!v || typeof v !== "object" || Array.isArray(v)) return;
      var notes = [];
      [["special_category", ""], ["tier", ""], ["derived_from", "from: "], ["basis", "from: "],
       ["used_for", "used for: "], ["commercial_value", "value: "], ["note", ""]].forEach(function (kp) {
        if (truthy(v[kp[0]])) notes.push(kp[1] + pyStr(v[kp[0]]));
      });
      if (truthy(v.onward_sale)) notes.push("sold to: " + v.onward_sale.map(pyStr).join(", "));
      f.push(Conf(cap(under(k)) + ": " + pyStr(v.value), v.confidence !== undefined ? v.confidence : 0,
                  notes.join("   \u00b7   ")));
    });
    var segs = I.interest_segments || [];
    if (truthy(segs)) {
      f.push(Sp(8));
      para("Advertising segments you were placed in", "h2");
      f.push(grid(["Segment", "Strength", "IAB code"], segs.map(function (s) {
        return [s.segment, pyStr(s.strength), s.iab_code];
      }), [60, 18, 22]));
    }
  }

  /* ---------------- 7 recipients ---------------- */
  f.push(BR);
  head("7   Who else received it", "Art. 15(1)(c)");
  para("Article 15 entitles you to know not just what we hold but who we passed it to. " +
       "Each recipient applies its own policy once the data arrives, and we lose practical " +
       "control of it at that point.", "expl");
  var who = d.who_has_bought_this || {}, sold = who.sold_to;
  if (Array.isArray(sold) && sold.length) {
    f.push(grid(["Recipient", "What they received", "Basis"], sold.map(function (r, i) {
      return [r, i % 2 ? "profile and segments" : "identifiers and behaviour",
              i % 3 === 0 ? "legitimate interest" : "consent"];
    }), [44, 34, 22]));
    f.push(Sp(6));
    f.push(kv([
      ["Transfers logged", who.transfers_logged],
      ["What this profile is worth", who.what_this_profile_is_worth, true],
      ["Sent outside the EEA", who.sent_abroad]
    ]));
  } else {
    para("Nobody. Your data was not shared with any third party.", "body");
  }

  /* ---------------- 8 retention ---------------- */
  f.push(Sp(8));
  head("8   How long we keep each thing", "Art. 15(1)(d)");
  para("Different categories have different clocks. Where the law obliges us to keep " +
       "something \u2014 tax records, for instance \u2014 we say so, because that is the " +
       "part a deletion request cannot reach.", "expl");
  var ret = d.retention || {};
  f.push(grid(["Category", "Retention period"], Object.keys(ret).map(function (k) {
    return [under(k), pyStr(ret[k])];
  }), [40, 60]));

  /* ---------------- 9 basis ---------------- */
  f.push(Sp(10));
  head("9   Our lawful basis, category by category", "Art. 6 and Art. 9");
  para("Every separate purpose needs its own lawful basis. Consent is only one of six, and " +
       "it is the only one you can withdraw at will, so it matters which one we are relying " +
       "on for each thing.", "expl");
  var consent = D.consent || {}, basis;
  if (version === 1) {
    basis = [["Identifiers and device data", "our own commercial interests", "asserted"],
             ["Behavioural telemetry", "the banner you dismissed", "asserted"],
             ["Advertising profile", "the banner you dismissed", "asserted"],
             ["Sensitive inferences", "clause 7 of the terms", "contested"],
             ["Onward sale to partners", "the banner you dismissed", "asserted"]];
  } else {
    basis = [
      ["Mint and delivery data", "Art. 6(1)(b) contract", "required to fulfil"],
      ["Wallet address", "Art. 6(1)(b) contract", "order history only"],
      ["Security and fraud", "Art. 6(1)(f) legitimate interest", "balancing test on file"],
      ["Analytics", consent.analytics ? "Art. 6(1)(a) consent" : "not processed",
       consent.analytics ? "granted" : "declined"],
      ["Advertising profile", consent.ads ? "Art. 6(1)(a) consent" : "not processed",
       consent.ads ? "granted" : "declined"],
      ["Profiling and inference",
       truthy(sess.automated_stopped) || !consent.profiling ? "not processed" : "Art. 6(1)(a) consent",
       truthy(sess.automated_stopped) ? STOP :
         (truthy(sess.objected) ? "objected under Art. 21" : (consent.profiling ? "granted" : "declined"))]
    ];
  }
  f.push(grid(["Category", "Lawful basis", "Status"], basis, [36, 40, 24]));

  /* ---------------- 10 rights ---------------- */
  f.push(BR);
  head("10   Your rights, and how to use them", "Chapter III");
  para("All of these work inside the application itself, on the Your rights tab. None of " +
       "them requires you to write to us, prove your identity, or wait.", "expl");
  [["Right to be informed", "Art. 13\u201314",
    "Clear information about what is collected and why, given when it happens."],
   ["Right of access", "Art. 15",
    "A copy of everything we hold. This document. Free, within one month."],
   ["Right to rectification", "Art. 16",
    "Anything wrong or incomplete is corrected, and every recipient is told."],
   ["Right to erasure", "Art. 17",
    "Your data is deleted. We name what the law forces us to keep rather than hide it."],
   ["Right to restrict processing", "Art. 18",
    "We keep your data but stop using it while a dispute or check is resolved."],
   ["Right to data portability", "Art. 20",
    "A machine-readable export you can take to another service."],
   ["Right to object", "Art. 21",
    "You tell us to stop. For direct marketing there is no balancing test."],
   ["Automated decisions and profiling", "Art. 22",
    "A person reviews it instead of an algorithm deciding alone."],
   ["Withdraw consent", "Art. 7(3)", "As easy as giving it was."],
   ["Complain", "Art. 77",
    "Straight to your supervisory authority, free, without contacting us first."]
  ].forEach(function (r) {
    f.push(Keep([
      P("<b>" + esc(r[0]) + "</b>&nbsp;&nbsp;<font size=7.5 color='#5a6675'>" + esc(r[1]) + "</font>", "body"),
      P(esc(r[2]), "small")
    ]));
  });
  f.push(Sp(6));
  f.push(Rule());
  para("Panopti Ltd is the controller. Write to dpo@panopti.example. We must respond within " +
       "one month, and may extend by two further months only for genuinely complex requests, " +
       "telling you why.", "small");
  para("If you are not satisfied you may complain to your supervisory authority. In the UK " +
       "that is the Information Commissioner\u2019s Office (ico.org.uk). In the EU it is the " +
       "authority where you live or work. You do not need our permission and you do not need " +
       "to tell us.", "small");

  appendices(f, D, d, head, para, ref, version, tf);

  var doc = new jsPDF({ unit: "pt", format: [PW, PH], compress: true });
  doc.setProperties({ title: "Subject access request", author: "Panopti Ltd" });
  var pager = new Pager(doc, ref);
  f.forEach(function (fl) { pager.add(fl); });
  return doc;
}

/* ---------------------------------------------------------------- loading */
var libLoading = null;
function loadJsPDF() {
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!libLoading) {
    libLoading = new Promise(function (ok, fail) {
      var s = document.createElement("script");
      s.src = JSPDF_URL; s.integrity = JSPDF_SRI; s.crossOrigin = "anonymous";
      s.onload = function () { window.jspdf && window.jspdf.jsPDF ? ok(window.jspdf.jsPDF) : fail(new Error("jsPDF")); };
      s.onerror = function () { libLoading = null; fail(new Error("jsPDF did not load")); };
      document.head.appendChild(s);
    });
  }
  return libLoading;
}

function save(blob, name) {
  if (window.PanoptiSaveBlob) return window.PanoptiSaveBlob(blob, name);
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
}

/* Fetch the data, draw the pack, hand it to the browser as a download. */
function download() {
  var data = fetch("/api/rights/sar.json").then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  });
  return Promise.all([loadJsPDF(), data]).then(function (got) {
    var doc = build(got[0], got[1]);
    var blob = doc.output("blob");
    save(blob, "panopti-subject-access-" + got[1].ref + ".pdf");
    return { ref: got[1].ref, pages: doc.getNumberOfPages(), bytes: blob.size };
  });
}

window.PanoptiSAR = { download: download, build: build };
})();
