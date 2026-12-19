/* CS&Law: light and dark, the marks for the part of the page being read, pictures fetched ahead
   on the home page, and the preview pop-out. */
(function () {
  "use strict";
  var doc = document.documentElement;
  var KEY = "cslaw-theme";
  var slice = function (list) { return Array.prototype.slice.call(list); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* ---- light / dark: the page sets data-theme in <head> before paint; this flips and stores it */
  var toggle = document.querySelector(".tgl");
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function current() {
    var t = doc.getAttribute("data-theme");
    if (t === "dark" || t === "light") return t;
    return mq && mq.matches ? "dark" : "light";
  }
  function sync() { if (toggle) toggle.setAttribute("aria-pressed", current() === "dark" ? "true" : "false"); }
  sync();
  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = current() === "dark" ? "light" : "dark";
      doc.setAttribute("data-theme", next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* private mode */ }
      sync();
    });
  }
  if (mq) {
    var follow = function (ev) {
      var saved = null;
      try { saved = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
      if (saved === "light" || saved === "dark") return;
      doc.setAttribute("data-theme", ev.matches ? "dark" : "light");
      sync();
    };
    if (mq.addEventListener) mq.addEventListener("change", follow);
  }

  /* ---- inside a preview, links to other pages open in the main window */
  if (doc.classList.contains("is-embed")) {
    slice(document.querySelectorAll("a[href]")).forEach(function (a) {
      var h = a.getAttribute("href");
      if (h.charAt(0) !== "#" && !a.target && !a.hasAttribute("download")) a.target = "_top";
    });
  }

  /* ---- the student presentations used to be on the home page; old links to them go to the syllabus */
  if (location.hash === "#presentations" && document.getElementById("lectures") && !document.getElementById("presentations")) {
    location.replace("syllabus.html#class-10");
  }

  /* ---- on the home page, once the page has loaded, fetch the demos' pictures one at a time, so
     they are ready when the reader gets there (not when saving data) */
  var conn = navigator.connection || {};
  var later = slice(document.querySelectorAll(".dg img[loading=\"lazy\"]"));
  if (later.length && !conn.saveData && !/2g/.test(conn.effectiveType || "")) {
    var queue = function () {
      var next = function () {
        var img = later.shift();
        if (!img) return;
        if (img.complete && img.naturalWidth) { next(); return; }
        var timer;
        var done = function () {
          img.removeEventListener("load", done);
          img.removeEventListener("error", done);
          window.clearTimeout(timer);
          window.setTimeout(next, 30);
        };
        timer = window.setTimeout(done, 4000);
        img.addEventListener("load", done);
        img.addEventListener("error", done);
        img.loading = "eager";
      };
      next();
    };
    if (document.readyState === "complete") window.setTimeout(queue, 300);
    else window.addEventListener("load", function () { window.setTimeout(queue, 300); });
  }

  /* ---- marks for the part of the page being read: the header's Lectures link while the index of
     lectures is on screen (home page), and the section in the table of contents (syllabus) */
  function spy(targets, onChange, line, lastAtEnd) {
    if (!targets.length) return;
    var ticking = false, last;
    var update = function () {
      ticking = false;
      var y = window.innerHeight * line, id = null;
      for (var k = 0; k < targets.length; k++) {
        var b = targets[k].getBoundingClientRect();
        if (b.top <= y && b.bottom >= y) { id = targets[k].id; break; }
      }
      // A last section too short to reach the line: mark it once the page is scrolled to the end.
      if (lastAtEnd && window.innerHeight + (window.scrollY || window.pageYOffset || 0) >= document.documentElement.scrollHeight - 2) {
        id = targets[targets.length - 1].id;
      }
      if (id === last) return;
      last = id;
      onChange(id);
    };
    var onScroll = function () { if (!ticking) { ticking = true; window.requestAnimationFrame(update); } };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
  }
  var lectures = document.getElementById("lectures");
  if (lectures && document.querySelector(".ix")) {
    var tab = document.querySelector(".nav a[href$=\"#lectures\"]");
    spy([lectures], function (id) {
      if (!tab) return;
      if (id && (window.scrollY || 0) > 0) tab.setAttribute("aria-current", "location");
      else tab.removeAttribute("aria-current");
    }, 0.4);
  }
  var toc = slice(document.querySelectorAll(".syl__toc a[href^=\"#\"]"));
  if (toc.length) {
    var secs = toc.map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); }).filter(Boolean);
    spy(secs, function (id) {
      toc.forEach(function (a) {
        if (id && a.getAttribute("href") === "#" + id) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    }, 0.3, true);
  }

  /* ---- preview pop-out: any element with data-pop='{"t":..,"k":..,"src":..,"open":..}' */
  var EXT = '<span class="arr" aria-hidden="true">\u2197</span>';
  var pop = null, lastFocus = null;
  function closePop() { if (pop && pop.open) pop.close(); }
  function openPop(cfg) {
    if (!pop) {
      pop = document.createElement("dialog");
      pop.className = "pop";
      pop.addEventListener("close", function () {
        var body = pop.querySelector(".pop__body");
        if (body) body.innerHTML = "";
        document.body.classList.remove("has-pop");
        if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* gone */ } }
      });
      pop.addEventListener("click", function (e) { if (e.target === pop) closePop(); });
      document.body.appendChild(pop);
    }
    lastFocus = document.activeElement;
    pop.className = "pop" + (cfg.video ? " pop--video" : "") + (cfg.src ? "" : " pop--text");
    pop.setAttribute("aria-label", (cfg.k || "Preview") + ": " + (cfg.t || ""));
    var open = cfg.open ? '<a class="btn btn--sm" href="' + esc(cfg.open) + '" target="_blank" rel="noopener">Open in a new tab' + EXT + "</a>" : "";
    pop.innerHTML =
      '<div class="pop__bar"><span class="pop__k">' + esc(cfg.k || "Preview") + '</span><span class="pop__t">' + esc(cfg.t || "") + "</span>" + open +
      '<button class="btn btn--sm btn--q pop__x" type="button">Close <span aria-hidden="true">&times;</span></button></div>' +
      (cfg.note ? '<div class="pop__note">' + cfg.note + "</div>" : "") +
      (cfg.src ? '<div class="pop__body"><div class="pop__load">Loading&hellip;</div></div>' : '<div class="pop__text">' + (cfg.text || "") + "</div>");
    pop.querySelector(".pop__x").addEventListener("click", closePop);
    if (cfg.src) {
      var src = cfg.src;
      if (cfg.video) src += (src.indexOf("?") < 0 ? "?" : "&") + "autoplay=1" + (cfg.t0 ? "&start=" + cfg.t0 : "");
      var f = document.createElement("iframe");
      f.title = cfg.t || "Preview";
      f.setAttribute("allow", "autoplay; fullscreen; clipboard-write; encrypted-media; picture-in-picture");
      f.setAttribute("allowfullscreen", "");
      f.addEventListener("load", function () {
        var l = pop.querySelector(".pop__load");
        if (l) l.parentNode.removeChild(l);
      });
      f.src = src;
      pop.querySelector(".pop__body").appendChild(f);
    }
    document.body.classList.add("has-pop");
    if (typeof pop.showModal === "function") pop.showModal(); else pop.setAttribute("open", "");
    var x = pop.querySelector(".pop__x");
    if (x) x.focus();
  }
  window.CSLaw = { openPop: openPop, closePop: closePop, esc: esc };

  document.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-pop]") : null;
    if (!b) return;
    e.preventDefault();
    var cfg;
    try { cfg = JSON.parse(b.getAttribute("data-pop")); } catch (err) { return; }
    openPop(cfg);
  });
})();
