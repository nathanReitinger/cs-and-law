/* CS&Law: site behaviour. No dependencies, no network calls, no cookies.
   The theme choice is the only thing remembered (localStorage, this browser only). */
(function () {
  "use strict";
  var doc = document.documentElement;
  doc.classList.remove("no-js");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- theme ---------- */
  var toggle = document.querySelector(".theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = doc.getAttribute("data-theme") === "dark" ? "light" : "dark";
      doc.setAttribute("data-theme", next);
      try { localStorage.setItem("cslaw-theme", next); } catch (e) {}
    });
  }

  /* ---------- mobile nav ---------- */
  var menu = document.querySelector(".menu-btn");
  if (menu) {
    menu.addEventListener("click", function () {
      var open = document.body.classList.toggle("nav-open");
      menu.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.querySelectorAll(".nav a").forEach(function (a) {
      a.addEventListener("click", function () { document.body.classList.remove("nav-open"); });
    });
  }

  /* ---------- clock (Chicago, where the seminar meets) ---------- */
  var clock = document.querySelector("[data-clock]");
  if (clock && window.Intl) {
    var fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    var tick = function () { clock.querySelector("b").textContent = fmt.format(new Date()); };
    tick(); setInterval(tick, 1000);
  }

  /* ---------- reveal on scroll ---------- */
  var revealables = document.querySelectorAll(".reveal, .hl-sweep, .grade, .grade__bar");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealables.forEach(function (el) { io.observe(el); });
  } else {
    revealables.forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ---------- copy buttons on code blocks ---------- */
  document.querySelectorAll("pre.code[data-copy]").forEach(function (pre) {
    var b = document.createElement("button");
    b.className = "copy-btn"; b.type = "button"; b.textContent = "Copy";
    b.addEventListener("click", function () {
      var clone = pre.cloneNode(true);
      clone.querySelectorAll(".p, .copy-btn, .c").forEach(function (n) { n.remove(); });
      var text = clone.textContent.replace(/^\s*\n/gm, "").trim();
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () {
        b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1400);
      }, function () { b.textContent = "Select + copy"; });
    });
    pre.appendChild(b);
  });

  /* ---------- hero: pop the hood ---------- */
  var hero = document.querySelector("[data-morph]");
  if (hero) {
    var layers = Array.prototype.slice.call(hero.querySelectorAll(".morph__layer"));
    var items = Array.prototype.slice.call(document.querySelectorAll(".rail__item"));
    var track = document.querySelector(".rail__track");
    var knob = document.querySelector(".rail__knob");
    var caption = document.querySelector(".morph__caption");
    var current = 5;
    var charsets = { 4: "<>/=&;#{}[]abcdefhlstwx", 3: "0123456789ABCDEF", 2: "01" };
    var original = new WeakMap();

    var textNodes = function (el) {
      var out = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      while (walker.nextNode()) { if (walker.currentNode.nodeValue.trim()) out.push(walker.currentNode); }
      return out;
    };
    var scramble = function (layerEl, level) {
      if (reduce || !charsets[level]) return;
      var set = charsets[level], nodes = textNodes(layerEl), start = performance.now(), dur = 520;
      nodes.forEach(function (n) { if (!original.has(n)) original.set(n, n.nodeValue); });
      var frame = function (t) {
        var p = Math.min(1, (t - start) / dur);
        nodes.forEach(function (n) {
          var src = original.get(n), out = "";
          for (var i = 0; i < src.length; i++) {
            var c = src[i];
            if (c === " " || c === "\n" || (i / src.length) < p) out += c;
            else out += set[(Math.random() * set.length) | 0];
          }
          n.nodeValue = out;
        });
        if (p < 1) requestAnimationFrame(frame);
        else nodes.forEach(function (n) { n.nodeValue = original.get(n); });
      };
      requestAnimationFrame(frame);
    };
    var flipSwitches = function (layerEl, on) {
      var sw = layerEl.querySelectorAll(".switch-layer span");
      sw.forEach(function (s, i) {
        s.style.transitionDelay = on && !reduce ? (i * 14) + "ms" : "0ms";
        s.classList.toggle("on", on && s.getAttribute("data-bit") === "1");
      });
    };
    var placeKnob = function () {
      var it = items.filter(function (x) { return +x.getAttribute("data-layer") === current; })[0];
      if (!it || !knob) return;
      knob.style.top = it.offsetTop + "px";
      knob.style.height = it.offsetHeight + "px";
    };
    var setLayer = function (lv, fromUser) {
      lv = Math.max(1, Math.min(5, lv));
      if (fromUser) stopAuto();
      if (lv === current && layers[0].classList.contains("is-on") !== undefined && hero.getAttribute("data-ready")) { placeKnob(); return; }
      current = lv;
      hero.setAttribute("data-ready", "1");
      layers.forEach(function (l) {
        var on = +l.getAttribute("data-layer") === lv;
        l.classList.toggle("is-on", on);
        l.setAttribute("aria-hidden", on ? "false" : "true");
        if (l.querySelector(".switch-layer")) flipSwitches(l, on);
        if (on) scramble(l, lv);
      });
      items.forEach(function (it) {
        var on = +it.getAttribute("data-layer") === lv;
        it.classList.toggle("is-on", on);
        it.setAttribute("aria-current", on ? "true" : "false");
      });
      if (track) { track.setAttribute("aria-valuenow", String(lv)); track.setAttribute("aria-valuetext", items.filter(function (x) { return +x.getAttribute("data-layer") === lv; })[0].querySelector(".t").textContent); }
      var active = layers.filter(function (l) { return +l.getAttribute("data-layer") === lv; })[0];
      if (caption && active) caption.innerHTML = active.getAttribute("data-caption") || "";
      placeKnob();
    };
    items.forEach(function (it) {
      it.addEventListener("click", function () { setLayer(+it.getAttribute("data-layer"), true); });
    });
    if (track) {
      var dragging = false;
      var pick = function (y) {
        for (var i = 0; i < items.length; i++) {
          var r = items[i].getBoundingClientRect();
          if (y >= r.top && y <= r.bottom) { setLayer(+items[i].getAttribute("data-layer"), true); return; }
        }
      };
      track.addEventListener("pointerdown", function (e) {
        if (window.matchMedia("(max-width: 980px)").matches) return;
        dragging = true; track.setPointerCapture(e.pointerId); pick(e.clientY);
      });
      track.addEventListener("pointermove", function (e) { if (dragging) pick(e.clientY); });
      track.addEventListener("pointerup", function () { dragging = false; });
      track.addEventListener("pointercancel", function () { dragging = false; });
      track.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { setLayer(current - 1, true); e.preventDefault(); }
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { setLayer(current + 1, true); e.preventDefault(); }
        if (e.key === "Home") { setLayer(5, true); e.preventDefault(); }
        if (e.key === "End") { setLayer(1, true); e.preventDefault(); }
      });
    }
    window.addEventListener("resize", placeKnob);
    document.fonts && document.fonts.ready.then(placeKnob);

    var auto = null;
    var stopAuto = function () { if (auto) { clearTimeout(auto); auto = null; } };
    setLayer(5, false);
    if (!reduce) {
      var seq = [4, 3, 2, 1, 5], k = 0;
      var step = function () {
        if (k >= seq.length) { auto = null; return; }
        setLayer(seq[k], false);
        k++;
        auto = setTimeout(step, k === seq.length - 1 ? 2600 : 1900);
      };
      auto = setTimeout(step, 2200);
      hero.addEventListener("pointerenter", stopAuto);
    }
  }

  /* ---------- home: stack map follows the class rows ---------- */
  var map = document.querySelector(".stackmap");
  if (map && "IntersectionObserver" in window) {
    var lis = map.querySelectorAll("li[data-key]");
    var now = map.querySelector(".stackmap__now");
    var rows = document.querySelectorAll(".crow[data-key]");
    var activate = function (row) {
      var key = row.getAttribute("data-key");
      lis.forEach(function (li) { li.classList.toggle("is-on", li.getAttribute("data-key") === key); });
      rows.forEach(function (r) { r.classList.toggle("is-active", r === row); });
      if (now) {
        now.querySelector(".k").textContent = row.getAttribute("data-num") + " · " + row.getAttribute("data-layername");
        now.querySelector(".v").textContent = row.getAttribute("data-short");
        now.querySelector(".tech").textContent = row.getAttribute("data-tech");
      }
    };
    var rio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) activate(en.target); });
    }, { rootMargin: "-42% 0px -52% 0px", threshold: 0 });
    rows.forEach(function (r) { rio.observe(r); });
  }

  /* ---------- demo lab: filters ---------- */
  var filters = document.querySelectorAll("[data-filter]");
  if (filters.length) {
    var lrows = document.querySelectorAll(".lrow[data-kind]");
    filters.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var f = btn.getAttribute("data-filter");
        filters.forEach(function (b) { b.setAttribute("aria-pressed", b === btn ? "true" : "false"); });
        lrows.forEach(function (r) { r.hidden = !(f === "all" || r.getAttribute("data-kind") === f); });
      });
    });
  }

  /* ---------- demo lab: screenshot follows the cursor ---------- */
  var peek = document.querySelector(".peek");
  if (peek && window.matchMedia("(hover: hover)").matches) {
    document.querySelectorAll(".lrow[data-shot]").forEach(function (row) {
      row.addEventListener("mouseenter", function () {
        peek.style.backgroundImage = "url('" + row.getAttribute("data-shot") + "')";
        peek.classList.add("is-on");
      });
      row.addEventListener("mouseleave", function () { peek.classList.remove("is-on"); });
      row.addEventListener("mousemove", function (e) {
        var x = Math.min(window.innerWidth - 240, Math.max(240, e.clientX + 260));
        peek.style.left = x + "px"; peek.style.top = e.clientY + "px";
      });
    });
  }

  /* ---------- syllabus: table of contents follows the reader ---------- */
  var toc = document.querySelectorAll(".toc a[href^='#']");
  if (toc.length) {
    var secs = Array.prototype.map.call(toc, function (a) { return document.querySelector(a.getAttribute("href")); });
    var tick = false;
    var mark = function () {
      tick = false;
      var line = window.innerHeight * 0.35, on = 0;
      secs.forEach(function (sec, i) { if (sec && sec.getBoundingClientRect().top <= line) on = i; });
      toc.forEach(function (a, i) { a.classList.toggle("is-on", i === on); });
    };
    window.addEventListener("scroll", function () { if (!tick) { tick = true; requestAnimationFrame(mark); } }, { passive: true });
    mark();
  }

  /* ---------- class pages: the reading list stays in view only if all of it fits ---------- */
  var aside = document.querySelector(".cbody .aside");
  if (aside) {
    var fit = function () {
      var head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--head-h")) || 60;
      aside.classList.toggle("fits", aside.scrollHeight <= window.innerHeight - head - 44);
    };
    fit(); window.addEventListener("resize", fit);
  }
})();
