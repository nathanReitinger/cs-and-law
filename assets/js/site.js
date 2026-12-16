/* CS&Law: theme toggle, menu, and the preview pop-out. */
(function () {
  "use strict";
  var doc = document.documentElement;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* light / dark */
  var toggle = document.querySelector(".theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = doc.getAttribute("data-theme") === "dark" ? "light" : "dark";
      doc.setAttribute("data-theme", next);
      try { localStorage.setItem("cslaw-theme", next); } catch (e) { /* private mode */ }
    });
  }

  /* menu on small screens */
  var head = document.querySelector(".site-head");
  var menu = document.querySelector(".menu-btn");
  if (head && menu) {
    var setOpen = function (open) {
      head.classList.toggle("is-open", open);
      menu.setAttribute("aria-expanded", open ? "true" : "false");
    };
    menu.addEventListener("click", function () { setOpen(!head.classList.contains("is-open")); });
    document.addEventListener("click", function (e) {
      if (head.classList.contains("is-open") && !head.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
  }

  /* inside a preview, links to other pages open in the main window */
  if (doc.classList.contains("is-embed")) {
    Array.prototype.forEach.call(document.querySelectorAll("a[href]"), function (a) {
      var h = a.getAttribute("href");
      if (h.charAt(0) !== "#" && !a.target && !a.hasAttribute("download")) a.target = "_top";
    });
  }

  /* preview pop-out: any element with data-pop='{"t":..,"k":..,"src":..,"open":..}' */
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
    var open = cfg.open ? '<a class="btn btn--sm" href="' + esc(cfg.open) + '" target="_blank" rel="noopener">Open in a new tab <span class="ext" aria-hidden="true">&nearr;</span></a>' : "";
    pop.innerHTML =
      '<div class="pop__bar"><span class="pop__k">' + esc(cfg.k || "Preview") + '</span><span class="pop__t">' + esc(cfg.t || "") + "</span>" + open +
      '<button class="btn btn--sm btn--ghost pop__x" type="button">Close <span aria-hidden="true">&times;</span></button></div>' +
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
