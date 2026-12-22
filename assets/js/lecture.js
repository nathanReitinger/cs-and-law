/* CS&Law: step through a lecture's slides, with each slide's links and demos. */
(function () {
  "use strict";
  var dataEl = document.getElementById("lecture-data");
  var root = document.getElementById("viewer");
  if (!dataEl || !root) return;
  var D = JSON.parse(dataEl.textContent);
  var N = D.count, cur = 0;
  var img = document.getElementById("vw-img");
  var hot = document.getElementById("vw-hot");
  var panel = document.getElementById("vw-panel");
  var strip = document.getElementById("vw-strip");
  var input = document.getElementById("vw-n");
  var secEl = document.getElementById("vw-sec");
  var stage = document.getElementById("vw-stage");
  var fullBtn = document.getElementById("vw-full");
  var thumbs = Array.prototype.slice.call(strip.querySelectorAll(".th"));
  var thumbAt = {};   /* slide number -> its thumbnail (hidden slides have none) */
  thumbs.forEach(function (t) { thumbAt[+t.getAttribute("data-n")] = t; });
  var groups = Array.prototype.slice.call(strip.querySelectorAll(".fs-g"));
  var secBtns = Array.prototype.slice.call(document.querySelectorAll(".secs__b"));
  var secList = document.querySelector(".secs__l");
  var stepBtns = Array.prototype.slice.call(root.querySelectorAll("[data-step]"));
  var stepHtml = stepBtns.map(function (b) { return b.innerHTML; });
  /* slides the site does not show (housekeeping): the deck skips them, and the others keep their numbers */
  var hidden = {};
  (D.hidden || []).forEach(function (n) { hidden[n] = true; });
  /* the nearest slide the site shows from n on, going in direction dir (+1 or -1); 0 if there is none */
  function shown(n, dir) {
    while (n >= 1 && n <= N && hidden[n]) n += dir;
    return n >= 1 && n <= N ? n : 0;
  }
  var FIRST = shown(1, 1) || 1, LAST = shown(N, -1) || N;   /* the first and last slides shown */
  var ARROW_R = ' <span aria-hidden="true">&rarr;</span>', ARROW_L = '<span aria-hidden="true">&larr;</span> ';
  function jumpLabel(L, forward) {
    if (!L) return "";
    if (forward) return "Lecture " + L.n + ARROW_R;
    return ARROW_L + "Lecture " + L.n;
  }

  function esc(s) { return window.CSLaw ? window.CSLaw.esc(s) : String(s); }
  function text(html) { var d = document.createElement("div"); d.innerHTML = html; return d.textContent; }
  function pad(n) { return ("00" + n).slice(-3); }
  function src(n) { return D.dir + pad(n) + ".webp"; }
  function bare(u) { return u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""); }
  function mmss(t) {
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ":" + ("0" + m).slice(-2) : m) + ":" + ("0" + s).slice(-2);
  }
  function sectionAt(n) {
    if (n === 1) return "Title slide";
    var name = "Opening slides";
    D.sections.forEach(function (s) { if (n >= s[1]) name = s[0]; });
    return name;
  }
  function sectionIndex(n) {
    var idx = -1;
    D.sections.forEach(function (s, i) { if (n >= s[1]) idx = i; });
    return idx;
  }
  function pop(cfg) { if (window.CSLaw) window.CSLaw.openPop(cfg); }

  /* a link that worked only during class (a short link or a temporary address): open the working copy */
  function workingPop(L) {
    var base = L.item && D.pops[L.item];
    if (base) {
      var cfg = {};
      for (var k in base) cfg[k] = base[k];
      return cfg;
    }
    if (L.w) {
      return { k: "Now its own website", t: L.wt.charAt(0).toUpperCase() + L.wt.slice(1), text: "<p>The app on this slide now runs as its own website: " + esc(L.wt) +
        ".</p><p><a class=\"btn btn--accent\" href=\"" + esc(L.w) + "\">Open " + esc(L.wt) + " &rarr;</a></p>" };
    }
    return null;
  }
  function ytPop(L) {
    var base = D.pops.whittaker || { k: "Video", t: "AI, Encryption, and the Sins of the 90s", src: "https://www.youtube-nocookie.com/embed/XA2fRRO4qug?rel=0", video: "XA2fRRO4qug" };
    var cfg = {};
    for (var k in base) cfg[k] = base[k];
    cfg.t0 = L.t;
    cfg.t = base.t + " · " + mmss(L.t);
    cfg.open = L.u;
    return cfg;
  }

  function renderHot(n) {
    hot.innerHTML = "";
    if (hidden[n]) return;
    D.slides[n - 1].h.forEach(function (h) {
      var L = D.links[h[4]];
      var wp = L.x ? workingPop(L) : null;
      if (L.x && !wp) return;
      var a = document.createElement("a");
      a.className = "hs";
      a.style.left = h[0] * 100 + "%";
      a.style.top = h[1] * 100 + "%";
      a.style.width = Math.max(h[2] * 100, 0.8) + "%";
      a.style.height = Math.max(h[3] * 100, 1.4) + "%";
      var label = text(L.label) + (L.t != null && L.item === "whittaker" ? " (" + mmss(L.t) + ")" : "");
      if (wp) {
        a.href = L.w || "#";
        a.title = wp.t;
        a.addEventListener("click", function (e) { e.preventDefault(); pop(workingPop(L)); });
      } else {
        a.href = L.u;
        a.target = "_blank";
        a.rel = "noopener";
        a.title = label;
      }
      a.setAttribute("aria-label", a.title);
      hot.appendChild(a);
    });
  }

  function nextItem(n) {
    var best = null;
    Object.keys(D.at).forEach(function (id) {
      var s = D.at[id];
      if (s > n && (!best || s < best.s)) best = { s: s, t: D.titles[id] };
    });
    return best;
  }

  function renderPanel(n) {
    var s = D.slides[n - 1];
    var out = ['<div class="pn-head"><span>Slide <b>' + n + "</b> of " + N + "</span><span>" + esc(sectionAt(n)) + "</span></div>"];
    panel.innerHTML = out.join("");
    var ids = D.items[String(n)] || [];
    ids.forEach(function (id) {
      var tpl = document.getElementById("tpl-" + id);
      if (tpl && tpl.content) panel.appendChild(tpl.content.cloneNode(true));
    });
    var seen = {}, links = [], yts = [], moved = [];
    s.h.forEach(function (h) {
      if (seen[h[4]]) return;
      seen[h[4]] = true;
      var L = D.links[h[4]];
      if (L.x) { if (L.w && !(L.item && D.pops[L.item])) moved.push(h[4]); return; }
      if (L.t != null && L.item === "whittaker") yts.push(h[4]); else links.push(h[4]);
    });
    var more = [];
    moved.forEach(function (i) {
      var L = D.links[i];
      more.push('<div class="pn-links"><p class="pn-h">Now its own website</p><p class="pn-moved">The app on this slide now runs as its own website.</p><p><a class="btn btn--sm btn--accent" href="' + esc(L.w) + '">Open ' + esc(L.wt) + ARROW_R + "</a></p></div>");
    });
    if (links.length) {
      more.push('<div class="pn-links"><p class="pn-h">Links on this slide</p><ul>' + links.map(function (i) {
        var L = D.links[i];
        return '<li><a class="ul ext" href="' + esc(L.u) + '" target="_blank" rel="noopener">' + L.label + "</a><small>" + esc(bare(L.u)) + "</small></li>";
      }).join("") + "</ul></div>");
    }
    if (yts.length) {
      yts.sort(function (a, b) { return D.links[a].t - D.links[b].t; });
      more.push('<div class="pn-links pn-yt"><p class="pn-h">Points in the talk linked from this slide</p><ul>' + yts.map(function (i) {
        var L = D.links[i];
        return '<li><a class="ul" href="' + esc(L.u) + '" target="_blank" rel="noopener" title="Open on YouTube at ' + mmss(L.t) + '">' + mmss(L.t) + '</a><button type="button" data-yt="' + i + '" title="Play here">' + L.label + "</button></li>";
      }).join("") + '</ul><p class="pn-tip">A time opens YouTube; a title plays the talk here.</p></div>');
    }
    if (n === LAST && D.next) {
      more.push('<div class="pn-end"><p class="pn-h">End of lecture ' + D.n + '</p><p><a class="btn btn--accent" href="' + esc(D.next.href) + '">' +
        (D.next.n ? "Next: Lecture " + D.next.n + ", " + esc(D.next.t) : "Next: " + esc(D.next.t)) + ARROW_R + "</a></p></div>");
    }
    if (n === FIRST && D.prev) {
      more.push('<p class="pn-back"><a class="ul" href="' + esc(D.prev.href) + '">' + ARROW_L + "Back to the end of lecture " + D.prev.n + ", " + esc(D.prev.t) + "</a></p>");
    }
    if (!ids.length && !links.length && !yts.length && !moved.length && n !== LAST) {
      var nx = nextItem(n);
      more.push('<p class="pn-empty">No links or demos on this slide.</p>' +
        (nx ? '<p class="pn-next"><button type="button" class="btn btn--sm" data-go="' + nx.s + '">Next demo: ' + esc(nx.t) + ", slide " + nx.s + ARROW_R + "</button></p>" : ""));
    }
    if (more.length) panel.insertAdjacentHTML("beforeend", more.join(""));
    panel.scrollTop = 0;
  }

  /* Center an element inside the box that scrolls it (the column of thumbnails, or the strip on phones),
     scrolling only that box and never the page. The box scrolls along the axis its CSS lets it scroll. */
  var still = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function scrollWithin(box, el, jump) {
    if (!box || !el) return;
    var how = jump || (still && still.matches) ? "instant" : "smooth";
    var b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    var cs = window.getComputedStyle(box);
    var down = /auto|scroll/.test(cs.overflowY) && box.scrollHeight > box.clientHeight + 2;
    var across = /auto|scroll/.test(cs.overflowX) && box.scrollWidth > box.clientWidth + 2;
    if (down) {
      box.scrollTo({ top: box.scrollTop + (r.top + r.height / 2) - (b.top + b.height / 2), behavior: how });
    } else if (across) {
      box.scrollTo({ left: box.scrollLeft + (r.left + r.width / 2) - (b.left + b.width / 2), behavior: how });
    }
  }

  var preloaded = {};
  function preload(n) {
    if (n < 1 || n > N || preloaded[n] || hidden[n]) return;
    preloaded[n] = true;
    var im = new Image();
    im.src = src(n);
  }

  function go(n, opts) {
    opts = opts || {};
    var asked = parseInt(n, 10);
    n = Math.max(1, Math.min(N, asked || 1));
    if (hidden[n]) {
      /* a slide the site does not show. A step back from the slide after a run of them goes to the shown slide
         before the run; anything else (a step forward, a typed number, an address) to the first shown slide after
         it, or the last one before it at the end of the deck. */
      var dir = n === cur - 1 ? -1 : 1;
      n = shown(n, dir) || shown(n, -dir) || n;
    }
    if (n === cur && !opts.force) {
      /* the box and the address show the slide that is shown, not what was typed (0, 999, a hidden number) */
      input.value = n;
      if (n !== asked && history.replaceState) history.replaceState(null, "", "#s" + n);
      return;
    }
    cur = n;
    img.src = src(n);
    img.alt = D.slides[n - 1].a || "Slide " + n;
    renderHot(n);
    renderPanel(n);
    var inRail = strip.contains(document.activeElement);
    thumbs.forEach(function (t) {
      var on = +t.getAttribute("data-n") === n;
      t.classList.toggle("is-cur", on);
      t.tabIndex = on ? 0 : -1;
      if (on) t.setAttribute("aria-current", "true"); else t.removeAttribute("aria-current");
    });
    /* the focus, when it is in the column, stays on the current slide's thumbnail */
    if (inRail && thumbAt[n]) thumbAt[n].focus({ preventScroll: true });
    scrollWithin(strip, thumbAt[n], opts.force);
    var si = sectionIndex(n);
    secBtns.forEach(function (c, i) {
      if (i === si) {
        if (c.getAttribute("aria-current") !== "true") {
          c.setAttribute("aria-current", "true");
          if (secList && secList.scrollWidth > secList.clientWidth + 2) scrollWithin(secList, c, opts.force);
        }
      } else c.removeAttribute("aria-current");
    });
    var gi = sectionIndex(n) + (groups.length > D.sections.length ? 1 : 0);
    groups.forEach(function (g, i) {
      var p = g.firstElementChild;
      if (p) p.classList.toggle("is-on", i === gi);
    });
    input.value = n;
    secEl.textContent = sectionAt(n);
    stepBtns.forEach(function (b, i) {
      var d = +b.getAttribute("data-step");
      var target = d > 0 && n === LAST ? D.next : (d < 0 && n === FIRST ? D.prev : null);
      var atEdge = (d < 0 && n === FIRST) || (d > 0 && n === LAST);
      b.disabled = atEdge && !target;
      b.classList.toggle("is-jump", !!target);
      if (b.classList.contains("vw-hit")) {
        b.title = target ? (d > 0 ? "Next: " : "Previous: ") + (target.n ? "lecture " + target.n + ", " : "") + target.t : "";
      } else {
        b.innerHTML = target ? jumpLabel(target, d > 0) : stepHtml[i];
      }
    });
    if ((!opts.noHash || n !== asked) && history.replaceState) history.replaceState(null, "", "#s" + n);
    preload(shown(n + 1, 1));
    preload(shown(n - 1, -1));
  }

  /* Scroll the page to the deck, unless all of the slide is already on the screen (below the sticky header). */
  var bar = document.querySelector(".top");
  function showViewer() {
    var r = stage.getBoundingClientRect();
    var top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
    if (r.top >= top - 1 && r.bottom <= window.innerHeight + 1) return;
    root.scrollIntoView({ behavior: still && still.matches ? "instant" : "smooth", block: "start" });
  }

  /* controls */
  stepBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      var d = +b.getAttribute("data-step");
      if (b.classList.contains("is-jump")) {
        var L = d > 0 ? D.next : D.prev;
        if (L) { location.href = L.href; return; }
      }
      go(cur + d);
    });
  });
  /* The column is one stop for the Tab key: only the current slide's thumbnail takes the focus (go() moves it).
     In the column, Up and Down (like Left and Right) go to the previous or next slide, Home and End to the first
     and last. Without JavaScript, every thumbnail is a link to its slide. */
  thumbs.forEach(function (t) {
    t.tabIndex = -1;
    t.addEventListener("click", function (e) { e.preventDefault(); go(+t.getAttribute("data-n")); });
  });
  input.addEventListener("change", function () { go(input.value); });
  input.addEventListener("keydown", function (e) { if (e.key === "Enter") { go(input.value); input.blur(); } });
  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-go], [data-yt]") : null;
    if (!t) return;
    if (t.hasAttribute("data-yt")) { e.preventDefault(); pop(ytPop(D.links[+t.getAttribute("data-yt")])); return; }
    if (t.closest(".pop")) return;
    e.preventDefault();
    go(+t.getAttribute("data-go"));
    /* a section chip, a button in the panel, or a link further down the page: the page scrolls only if the slide is not all in view */
    showViewer();
  });
  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector("dialog[open]")) return;
    var inside = root.contains(t) || document.fullscreenElement === stage;
    var inRail = strip.contains(t);
    if (e.key === "ArrowRight" || (inRail && e.key === "ArrowDown") || (inside && (e.key === "PageDown" || e.key === " "))) { go(cur + 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft" || (inRail && e.key === "ArrowUp") || (inside && e.key === "PageUp")) { go(cur - 1); e.preventDefault(); }
    else if (inside && e.key === "Home") { go(1); e.preventDefault(); }
    else if (inside && e.key === "End") { go(N); e.preventDefault(); }
  });
  var x0 = null, y0 = null;
  stage.addEventListener("touchstart", function (e) { if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  stage.addEventListener("touchend", function (e) {
    if (x0 == null) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 45 && Math.abs(dy) < 40) go(cur + (dx < 0 ? 1 : -1));
    x0 = y0 = null;
  });
  if (fullBtn) {
    if (!stage.requestFullscreen) fullBtn.hidden = true;
    fullBtn.addEventListener("click", function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (stage.requestFullscreen) {
        var p = stage.requestFullscreen();
        if (p && p.catch) p.catch(function () {});   /* refused (no user gesture, say): nothing to do */
      }
    });
    document.addEventListener("fullscreenchange", function () {
      fullBtn.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
    });
  }
  /* The column becomes a strip on phones, and its height follows the slide's width: when the width changes, keep
     the current thumbnail in view. A change of height alone (a phone's toolbar hiding as the page scrolls) leaves
     the strip where the reader put it. */
  var sized = false, lastW = window.innerWidth;
  window.addEventListener("resize", function () {
    if (sized || window.innerWidth === lastW) return;
    sized = true;
    window.requestAnimationFrame(function () { sized = false; lastW = window.innerWidth; scrollWithin(strip, thumbAt[cur], true); });
  });
  window.addEventListener("hashchange", function () {
    var m = /^#s(\d+)$/.exec(location.hash);
    if (m) { go(+m[1], { noHash: true }); showViewer(); }
  });

  var m = /^#s(\d+)$/.exec(location.hash);
  go(m ? +m[1] : 1, { force: true, noHash: !m });
  if (m) setTimeout(function () { root.scrollIntoView({ block: "start", behavior: "instant" }); }, 0);
})();
