/* The trend chart: one column per group, in order; each question is a dot at
   its share of "yes" answers, and a line joins the group averages. Used on the
   instructor's Results and Present views and, when shared, on the students'
   last screen. window.HQTrend.render(element, groups, {size, step}). */
(function () {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function plain(s) { return String(s || "").replace(/\*/g, ""); }
  function share(q) { var t = q.yes + q.no; return t ? q.yes / t : null; }

  // Which way a question leaned: yes at 60% or more, no at 40% or less,
  // split in between.
  function lean(yes, no) {
    var t = yes + no;
    if (!t) return { kind: "none", p: null, label: "No answers yet" };
    var p = Math.round((100 * yes) / t);
    if (p >= 60) return { kind: "yes", p: p, label: "Leaned yes" };
    if (p <= 40) return { kind: "no", p: p, label: "Leaned no" };
    return { kind: "split", p: p, label: "Split" };
  }

  // A bar that is Yes (from the left) against No (the rest), with a tick at
  // 50%. Widths go on with setBar(), since the page allows no inline styles.
  function barHTML(extra) {
    return '<span class="lean-bar' + (extra ? " " + extra : "") + '" role="img">' +
      '<span class="lb-track"><span class="lb-yes"></span></span><i class="lb-mid" aria-hidden="true"></i></span>';
  }
  function setBar(bar, yes, no) {
    if (!bar) return;
    var t = yes + no;
    var p = t ? Math.round((100 * yes) / t) : 0;
    bar.classList.toggle("empty", !t);
    bar.setAttribute("aria-label", t ? p + "% yes, " + (100 - p) + "% no" : "No answers yet");
    bar.querySelector(".lb-yes").style.width = (t ? p : 0) + "%";
  }

  // Groups in order, each with its questions and its average share of yes.
  function groupsFrom(questions, order) {
    var byName = {};
    questions.forEach(function (q) {
      if (!q.group) return;
      (byName[q.group] = byName[q.group] || []).push(q);
    });
    return order.filter(function (name) { return byName[name]; }).map(function (name) {
      var answered = byName[name].filter(function (q) { return share(q) !== null; });
      var mean = answered.length
        ? answered.reduce(function (sum, q) { return sum + share(q); }, 0) / answered.length
        : null;
      return { name: name, questions: byName[name], mean: mean };
    });
  }

  function wrap(text, maxWidth, fontSize) {
    var charWidth = fontSize * 0.5;
    var lines = [];
    var line = "";
    String(text).split(/\s+/).forEach(function (word) {
      var next = line ? line + " " + word : word;
      if (line && next.length * charWidth > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    });
    if (line) lines.push(line);
    return lines;
  }

  var observed = new WeakMap();

  function render(el, groups, opts) {
    opts = opts || {};
    var first = !observed.has(el);
    observed.set(el, { groups: groups, opts: opts });
    if (first && typeof ResizeObserver === "function") {
      var lastWidth = 0;
      new ResizeObserver(function () {
        var w = Math.round(el.clientWidth);
        if (Math.abs(w - lastWidth) < 4) return;
        lastWidth = w;
        var last = observed.get(el);
        draw(el, last.groups, last.opts);
      }).observe(el);
    }
    draw(el, groups, opts);
  }

  function draw(el, groups, opts) {
    var hasData = groups.some(function (g) { return g.mean !== null; });
    if (!groups.length || !hasData) {
      el.innerHTML = '<p class="trend-empty">' + (groups.length ? "The chart fills in as answers arrive." : "Give questions a group to see the trend.") + "</p>";
      return;
    }
    var large = opts.size === "large";
    var step = typeof opts.step === "number" ? opts.step : groups.length;
    var W = Math.max(280, Math.floor(el.clientWidth || 640));
    var fs = large ? Math.round(Math.max(15, Math.min(24, W / 58))) : W < 480 ? 12 : 13;
    var labelFs = large ? Math.round(fs * 1.9) : Math.round(fs * 1.45);
    var r = large ? 7 : 5;
    var band = (W - 52) / groups.length;
    var wrapped = groups.map(function (g) { return wrap(g.name, band - 10, fs); });
    var lineCount = Math.max.apply(null, wrapped.map(function (l) { return l.length; }));
    // Each group's average sits in a row under the plot, so it never lands on
    // a dot; the group's name goes beneath it.
    var top = 12;
    var bottom = 14 + labelFs + 8 + lineCount * fs * 1.25 + 4;
    var left = 44;
    var right = 8;
    var plotH = large ? Math.max(220, Math.min(460, W * 0.32)) : Math.max(170, Math.min(300, W * 0.3));
    var H = Math.round(top + plotH + bottom);
    var plotW = W - left - right;
    band = plotW / groups.length;
    function y(p) { return top + plotH * (1 - p); }
    function cx(i) { return left + band * (i + 0.5); }

    var parts = [];
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      parts.push('<line class="t-grid' + (t === 0.5 ? " t-mid" : "") + '" x1="' + left + '" x2="' + (W - right) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>');
      parts.push('<text class="t-tick" x="' + (left - 8) + '" y="' + (y(t) + fs * 0.35) + '" text-anchor="end" font-size="' + fs * 0.9 + '">' + t * 100 + "%</text>");
    });

    var shown = groups.map(function (g, i) { return i < step; });
    var path = [];
    groups.forEach(function (g, i) {
      if (shown[i] && g.mean !== null) path.push((path.length ? "L" : "M") + cx(i).toFixed(1) + " " + y(g.mean).toFixed(1));
    });
    if (path.length > 1) parts.push('<path class="t-line" d="' + path.join(" ") + '"/>');

    groups.forEach(function (g, i) {
      var cls = "t-col" + (shown[i] ? "" : " t-off") + (opts.animate === i ? " t-new" : "");
      var col = ['<g class="' + cls + '" data-col="' + i + '">'];
      var dots = g.questions.filter(function (q) { return share(q) !== null; });
      var spread = Math.min(band * 0.56, Math.max(0, dots.length - 1) * (r * 2.6));
      dots.forEach(function (q, k) {
        var x = dots.length > 1 ? cx(i) - spread / 2 + (spread * k) / (dots.length - 1) : cx(i);
        var p = share(q);
        var total = q.yes + q.no;
        var tip = plain(q.tag || q.title) + " — " + Math.round(p * 100) + "% yes (" + q.yes + " of " + total + ")";
        col.push('<circle class="t-dot t-' + lean(q.yes, q.no).kind + '" cx="' + x.toFixed(1) + '" cy="' + y(p).toFixed(1) + '" r="' + r + '"/>');
        col.push('<circle class="t-hit" cx="' + x.toFixed(1) + '" cy="' + y(p).toFixed(1) + '" r="' + Math.max(12, r + 6) + '" tabindex="0" role="img" aria-label="' + esc(tip) + '" data-tip="' + esc(tip) + '"/>');
      });
      if (g.mean !== null) {
        var half = Math.min(band * 0.36, large ? 64 : 40);
        col.push('<line class="t-mean" x1="' + (cx(i) - half) + '" x2="' + (cx(i) + half) + '" y1="' + y(g.mean) + '" y2="' + y(g.mean) + '"/>');
      }
      var meanY = top + plotH + 14 + labelFs * 0.8;
      col.push('<text class="t-mean-label" x="' + cx(i) + '" y="' + meanY.toFixed(1) + '" text-anchor="middle" font-size="' + labelFs + '">' + (g.mean === null ? "–" : Math.round(g.mean * 100) + "%") + "</text>");
      wrapped[i].forEach(function (line, k) {
        col.push('<text class="t-group" x="' + cx(i) + '" y="' + (meanY + 8 + fs + k * fs * 1.25).toFixed(1) + '" text-anchor="middle" font-size="' + fs + '">' + esc(line) + "</text>");
      });
      col.push("</g>");
      parts.push(col.join(""));
    });

    var summary = groups.map(function (g) {
      return g.name + ": " + (g.mean === null ? "no answers" : Math.round(g.mean * 100) + "% yes on average");
    }).join("; ");
    el.innerHTML =
      '<svg class="trend-svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Share of yes answers by group. ' + esc(summary) + '">' +
      parts.join("") + "</svg>" +
      '<div class="trend-tip" role="tooltip" hidden></div>';

    var tipEl = el.querySelector(".trend-tip");
    function showTip(target) {
      tipEl.textContent = target.getAttribute("data-tip");
      tipEl.hidden = false;
      var box = el.getBoundingClientRect();
      var dot = target.getBoundingClientRect();
      var x = dot.left - box.left + dot.width / 2;
      var tw = tipEl.offsetWidth;
      tipEl.style.left = Math.max(0, Math.min(box.width - tw, x - tw / 2)) + "px";
      tipEl.style.top = Math.max(0, dot.top - box.top - tipEl.offsetHeight - 8) + "px";
    }
    function hideTip() { tipEl.hidden = true; }
    el.querySelectorAll(".t-hit").forEach(function (hit) {
      hit.addEventListener("pointerenter", function () { showTip(hit); });
      hit.addEventListener("pointerleave", hideTip);
      hit.addEventListener("focus", function () { showTip(hit); });
      hit.addEventListener("blur", hideTip);
    });
  }

  window.HQTrend = { render: render, groupsFrom: groupsFrom, share: share, lean: lean, barHTML: barHTML, setBar: setBar };
})();
