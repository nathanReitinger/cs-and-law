/* The pen: a hand-drawn loop around a word, as when you circle "yes" on a
   paper form. Drawn in real pixels for each word, so the line stays one
   weight at any size. window.HQPen.circle(el, mode) where mode is "on"
   (already circled), "draw" (circle it now), or "off". */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var tracked = new Set();

  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return (h >>> 0) / 4294967295;
  }

  // An uneven ellipse that starts at the upper right, loops once around,
  // and runs a little past where it began.
  function loop(W, H, seed) {
    var cx = W / 2;
    var cy = H / 2;
    var rx = W / 2 - 3;
    var ry = H / 2 - 3;
    var phase = seed * Math.PI * 2;
    var tilt = (seed - 0.5) * 0.09;
    var start = -0.9 - seed * 0.5;
    var sweep = Math.PI * 2 + 0.55 + seed * 0.3;
    var steps = 72;
    var d = "";
    for (var i = 0; i <= steps; i++) {
      var t = i / steps;
      var a = start - sweep * t;
      var wobble = 1 + 0.035 * Math.sin(3 * a + phase) + 0.02 * Math.cos(5 * a - phase);
      var shrink = 1 - 0.07 * Math.max(0, t - 0.86) / 0.14;
      var x = Math.cos(a) * rx * wobble * shrink;
      var y = Math.sin(a) * ry * wobble * shrink;
      var px = cx + x * Math.cos(tilt) - y * Math.sin(tilt);
      var py = cy + x * Math.sin(tilt) + y * Math.cos(tilt);
      d += (i ? "L" : "M") + px.toFixed(1) + " " + py.toFixed(1);
    }
    return d;
  }

  function circle(el, mode) {
    if (!el) return;
    var w = el.offsetWidth;
    var h = el.offsetHeight;
    if (!w || !h) return;
    // Wide words get a loop scaled to their height, so it doesn't swing
    // into the word before.
    var padX = Math.max(10, Math.min(w * 0.16, h * 0.24));
    var padY = Math.max(7, h * 0.14);
    var W = Math.round(w + padX * 2);
    var H = Math.round(h + padY * 2);
    var svg = el.querySelector(":scope > svg.pen");
    if (!svg) {
      svg = document.createElementNS(NS, "svg");
      svg.setAttribute("class", "pen");
      svg.setAttribute("aria-hidden", "true");
      svg.appendChild(document.createElementNS(NS, "path"));
      el.appendChild(svg);
    }
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.style.left = -padX + "px";
    svg.style.top = -padY + "px";
    svg.style.width = W + "px";
    svg.style.height = H + "px";
    var path = svg.firstChild;
    path.setAttribute("d", loop(W, H, hash(el.textContent || "")));
    var length = Math.ceil(path.getTotalLength()) + 2;
    path.style.strokeDasharray = length + " " + length;

    if (mode === "draw") {
      path.style.transition = "none";
      path.style.strokeDashoffset = length;
      void path.getBoundingClientRect();
      path.style.transition = "";
      path.style.strokeDashoffset = 0;
    } else {
      path.style.transition = "none";
      path.style.strokeDashoffset = mode === "off" ? length : 0;
      void path.getBoundingClientRect();
      path.style.transition = "";
    }
    el.setAttribute("data-pen", mode === "off" ? "off" : "on");
    if (mode === "off") tracked.delete(el);
    else tracked.add(el);
  }

  var timer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      tracked.forEach(function (el) {
        if (!el.isConnected) tracked.delete(el);
        else circle(el, "on");
      });
    }, 120);
  });

  // Words marked in the page's own HTML get circled once the fonts are in
  // (their width depends on the font).
  function start() {
    document.querySelectorAll("[data-pen-draw]").forEach(function (el) {
      el.removeAttribute("data-pen-draw");
      setTimeout(function () { circle(el, "draw"); }, 350);
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(start);
  else window.addEventListener("load", start);

  window.HQPen = { circle: circle };
})();
