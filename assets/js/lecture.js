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
  var chips = Array.prototype.slice.call(root.querySelectorAll(".vw-chips .chip"));
  var stepBtns = Array.prototype.slice.call(root.querySelectorAll("[data-step]"));
  var chipBar = root.querySelector(".vw-top");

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

  /* a link on the slide that no longer works: show the copy on this site */
  function deadPop(L) {
    var why = L.st === "down" ? "The address on the slide now returns an error." : "The link on the slide worked only during class: it pointed to a temporary server.";
    var base = L.item && D.pops[L.item];
    if (base) {
      var cfg = {};
      for (var k in base) cfg[k] = base[k];
      cfg.note = esc(why) + " This is the same app, running on this site in your browser.";
      return cfg;
    }
    return { k: "Link from the slide", t: text(L.label), text: "<p>" + esc(why) + " It no longer works, and there is no copy of it on this site.</p><p class=\"micro muted\">" + esc(bare(L.u)) + "</p>" };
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
    D.slides[n - 1].h.forEach(function (h) {
      var L = D.links[h[4]];
      var a = document.createElement("a");
      a.className = "hs" + (L.st ? " hs--dead" : "");
      a.style.left = h[0] * 100 + "%";
      a.style.top = h[1] * 100 + "%";
      a.style.width = Math.max(h[2] * 100, 0.8) + "%";
      a.style.height = Math.max(h[3] * 100, 1.4) + "%";
      a.href = L.u;
      a.target = "_blank";
      a.rel = "noopener";
      var label = text(L.label) + (L.t != null && L.item === "whittaker" ? " (" + mmss(L.t) + ")" : "");
      a.title = label + (L.st ? " (no longer works)" : "");
      a.setAttribute("aria-label", a.title);
      if (L.st) a.addEventListener("click", function (e) { e.preventDefault(); pop(deadPop(L)); });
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
    var out = ['<div class="pn-head"><span class="pn-n">Slide ' + n + " <small>of " + N + '</small></span><span class="pn-sec">' + esc(sectionAt(n)) + "</span></div>"];
    if (D.backup && n >= D.backup) {
      out.push('<p class="pn-note">' + (D.n === 1 ? "Backup slide. The deck marks these slides as not used in class." : "Backup slide, at the end of the deck.") + "</p>");
    }
    panel.innerHTML = out.join("");
    var ids = D.items[String(n)] || [];
    ids.forEach(function (id) {
      var tpl = document.getElementById("tpl-" + id);
      if (tpl && tpl.content) panel.appendChild(tpl.content.cloneNode(true));
    });
    var seen = {}, links = [], yts = [];
    s.h.forEach(function (h) {
      if (seen[h[4]]) return;
      seen[h[4]] = true;
      var L = D.links[h[4]];
      if (L.t != null && L.item === "whittaker") yts.push(h[4]); else links.push(h[4]);
    });
    var more = [];
    if (links.length) {
      more.push('<p class="pn-h">Links on this slide</p><ul class="pn-links">' + links.map(function (i) {
        var L = D.links[i];
        if (L.st) {
          return "<li><span class=\"muted\">" + L.label + "</span><span class=\"dead-note\">" + (L.st === "down" ? "Now returns an error." : "Worked only during class.") + "</span>" +
            (L.item && D.pops[L.item] ? '<button type="button" class="pn-go" data-dead="' + i + '">Use the copy on this site</button>' : "") + "</li>";
        }
        return '<li><a href="' + esc(L.u) + '" target="_blank" rel="noopener">' + L.label + ' <span class="ext" aria-hidden="true">&nearr;</span></a><span class="h">' + esc(bare(L.u)) + "</span></li>";
      }).join("") + "</ul>");
    }
    if (yts.length) {
      yts.sort(function (a, b) { return D.links[a].t - D.links[b].t; });
      more.push('<p class="pn-h">Points in the talk linked from this slide</p><ul class="pn-yt">' + yts.map(function (i) {
        var L = D.links[i];
        return '<li><a href="' + esc(L.u) + '" target="_blank" rel="noopener" title="Open on YouTube at ' + mmss(L.t) + '">' + mmss(L.t) + '</a><button type="button" data-yt="' + i + '" title="Play here">' + L.label + "</button></li>";
      }).join("") + '</ul><p class="micro muted" style="margin-top:8px">A time opens YouTube; a title plays the talk here.</p>');
    }
    if (!ids.length && !links.length && !yts.length) {
      var nx = nextItem(n);
      more.push('<p class="pn-empty">No links or demos on this slide.</p>' +
        (nx ? '<p class="pn-next"><button type="button" class="btn btn--sm" data-go="' + nx.s + '">Next demo: ' + esc(nx.t) + ", slide " + nx.s + " &rarr;</button></p>" : ""));
    }
    if (more.length) panel.insertAdjacentHTML("beforeend", more.join(""));
    panel.scrollTop = 0;
  }

  function scrollWithin(box, el, jump) {
    if (!box || !el) return;
    var item = el.parentNode, how = jump ? "instant" : "smooth";
    if (box.scrollHeight > box.clientHeight + 2) {
      box.scrollTo({ top: item.offsetTop - box.clientHeight / 2 + item.offsetHeight / 2, behavior: how });
    } else if (box.scrollWidth > box.clientWidth + 2) {
      box.scrollTo({ left: item.offsetLeft - box.clientWidth / 2 + item.offsetWidth / 2, behavior: how });
    }
  }

  var preloaded = {};
  function preload(n) {
    if (n < 1 || n > N || preloaded[n]) return;
    preloaded[n] = true;
    var im = new Image();
    im.src = src(n);
  }

  function go(n, opts) {
    opts = opts || {};
    n = Math.max(1, Math.min(N, parseInt(n, 10) || 1));
    if (n === cur && !opts.force) return;
    cur = n;
    img.src = src(n);
    img.alt = D.slides[n - 1].a || "Slide " + n;
    renderHot(n);
    renderPanel(n);
    thumbs.forEach(function (t, i) {
      var on = i === n - 1;
      t.classList.toggle("is-cur", on);
      if (on) t.setAttribute("aria-current", "true"); else t.removeAttribute("aria-current");
    });
    scrollWithin(strip, thumbs[n - 1], opts.force);
    var si = sectionIndex(n);
    chips.forEach(function (c, i) {
      c.classList.toggle("is-cur", i === si);
      if (i === si && chipBar && chipBar.scrollWidth > chipBar.clientWidth) {
        chipBar.scrollTo({ left: c.offsetLeft - chipBar.clientWidth / 2 + c.offsetWidth / 2, behavior: opts.force ? "instant" : "smooth" });
      }
    });
    input.value = n;
    secEl.textContent = sectionAt(n);
    stepBtns.forEach(function (b) {
      var d = +b.getAttribute("data-step");
      b.disabled = (d < 0 && n === 1) || (d > 0 && n === N);
    });
    if (!opts.noHash && history.replaceState) history.replaceState(null, "", "#s" + n);
    preload(n + 1);
    preload(n - 1);
  }

  function showViewer() {
    var r = root.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight * 0.4) root.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* controls */
  stepBtns.forEach(function (b) {
    b.addEventListener("click", function () { go(cur + (+b.getAttribute("data-step"))); });
  });
  thumbs.forEach(function (t) {
    t.addEventListener("click", function (e) { e.preventDefault(); go(+t.getAttribute("data-n")); });
  });
  input.addEventListener("change", function () { go(input.value); });
  input.addEventListener("keydown", function (e) { if (e.key === "Enter") { go(input.value); input.blur(); } });
  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-go], [data-yt], [data-dead]") : null;
    if (!t) return;
    if (t.hasAttribute("data-yt")) { e.preventDefault(); pop(ytPop(D.links[+t.getAttribute("data-yt")])); return; }
    if (t.hasAttribute("data-dead")) { e.preventDefault(); pop(deadPop(D.links[+t.getAttribute("data-dead")])); return; }
    if (t.closest(".pop")) return;
    e.preventDefault();
    go(+t.getAttribute("data-go"));
    showViewer();
  });
  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector("dialog[open]")) return;
    var inside = root.contains(t) || document.fullscreenElement === stage;
    if (e.key === "ArrowRight" || (inside && (e.key === "PageDown" || e.key === " "))) { go(cur + 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft" || (inside && e.key === "PageUp")) { go(cur - 1); e.preventDefault(); }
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
      else if (stage.requestFullscreen) stage.requestFullscreen();
    });
    document.addEventListener("fullscreenchange", function () {
      fullBtn.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
    });
  }
  window.addEventListener("hashchange", function () {
    var m = /^#s(\d+)$/.exec(location.hash);
    if (m) { go(+m[1], { noHash: true }); showViewer(); }
  });

  var m = /^#s(\d+)$/.exec(location.hash);
  go(m ? +m[1] : 1, { force: true, noHash: !m });
  if (m) setTimeout(function () { root.scrollIntoView({ block: "start", behavior: "instant" }); }, 0);
})();
