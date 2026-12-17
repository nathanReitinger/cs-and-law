/* The "Aa" menu: colors, reading font, and text size for this screen. On a
   phone it opens as a sheet from the bottom; on a larger screen, as a panel
   under the button. window.HQTheme also lends its lists and swatches to the
   instructor's Settings page. */
(function () {
  "use strict";

  var THEMES = [
    { id: "paper", name: "Paper", note: "Black on white" },
    { id: "night", name: "Night", note: "Light on black" },
    { id: "legal", name: "Legal pad", note: "Yellow, ruled" },
    { id: "blueprint", name: "Blueprint", note: "White on blue" },
    { id: "purple", name: "Purple", note: "Northwestern" },
    { id: "terminal", name: "Terminal", note: "Amber on black" },
    { id: "auto", name: "Match device", note: "Paper or Night" }
  ];
  var FONTS = [
    { id: "yalenew", name: "YaleNew" },
    { id: "roslindale", name: "Roslindale" },
    { id: "sans", name: "Sans serif" },
    { id: "georgia", name: "Georgia" },
    { id: "mono", name: "Typewriter" }
  ];
  var SIZES = [
    { id: "s", name: "Small" },
    { id: "m", name: "Medium" },
    { id: "l", name: "Large" },
    { id: "xl", name: "Largest" }
  ];
  var root = document.documentElement;
  var student = root.getAttribute("data-page") === "student";
  var pop = null;
  var opener = null;
  var phone = window.matchMedia("(max-width: 640px)");

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // A tiny page in the theme's own colors: paper, a line of ink, and the
  // Yes and No colors.
  function swatch(id) {
    if (id === "auto") return '<span class="swatch split" aria-hidden="true"><span data-theme="paper"></span><span data-theme="night"></span></span>';
    return '<span class="swatch" data-theme="' + id + '" aria-hidden="true"><b></b><i class="sy"></i><i class="sn"></i></span>';
  }

  function current(kind) {
    return root.getAttribute(kind === "theme" ? "data-theme-choice" : "data-" + kind);
  }
  function fallback(kind) {
    if (kind === "theme" || student) {
      var d = root.getAttribute("data-default-" + kind);
      if (d) return d;
    }
    return kind === "theme" ? "auto" : kind === "font" ? "yalenew" : "m";
  }

  function syncMeta() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    var bg = getComputedStyle(root).getPropertyValue("--paper").trim();
    if (bg) meta.setAttribute("content", bg);
  }

  function set(kind, id) {
    root.setAttribute(kind === "theme" ? "data-theme-choice" : "data-" + kind, id);
    try {
      if (id === fallback(kind)) localStorage.removeItem("hq-" + kind);
      else localStorage.setItem("hq-" + kind, id);
    } catch (e) {}
    if (kind === "theme" && window.__hqResolveTheme) window.__hqResolveTheme();
    syncMeta();
    mark();
    document.dispatchEvent(new CustomEvent("hq:look", { detail: { kind: kind, id: id } }));
  }

  function mark() {
    if (!pop) return;
    pop.querySelectorAll("[data-look]").forEach(function (b) {
      var kind = b.getAttribute("data-look");
      b.setAttribute("aria-checked", String(b.getAttribute("data-id") === current(kind)));
    });
    var reset = pop.querySelector("[data-reset]");
    var custom = ["theme", "font", "size"].some(function (k) { return current(k) !== fallback(k); });
    reset.hidden = !custom;
  }

  function build() {
    pop = document.createElement("div");
    pop.className = "look-pop";
    pop.id = "look-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-modal", "false");
    pop.setAttribute("aria-label", "Text and colors");
    pop.hidden = true;
    pop.innerHTML =
      '<div class="look-head"><p class="look-title">Text and colors</p>' +
      '<button type="button" class="look-close" data-close aria-label="Close"><span aria-hidden="true">×</span></button></div>' +
      '<p class="look-label" id="look-colors">Colors</p>' +
      '<div class="look-themes" role="radiogroup" aria-labelledby="look-colors">' +
      THEMES.map(function (t) {
        return '<button type="button" class="look-theme" role="radio" aria-checked="false" data-look="theme" data-id="' + t.id + '">' +
          swatch(t.id) + '<span class="lt-name">' + esc(t.name) + '</span><span class="lt-note">' + esc(t.note) + "</span></button>";
      }).join("") + "</div>" +
      '<p class="look-label" id="look-font">Font</p>' +
      '<div class="look-fonts" role="radiogroup" aria-labelledby="look-font">' +
      FONTS.map(function (f) {
        return '<button type="button" class="look-font" role="radio" aria-checked="false" data-look="font" data-id="' + f.id + '">' +
          '<span class="lf-sample" data-font-sample="' + f.id + '">' + esc(f.name) + "</span></button>";
      }).join("") + "</div>" +
      '<p class="look-label" id="look-size">Text size</p>' +
      '<div class="look-sizes" role="radiogroup" aria-labelledby="look-size">' +
      SIZES.map(function (s, i) {
        return '<button type="button" class="look-size" role="radio" aria-checked="false" data-look="size" data-id="' + s.id + '" aria-label="' + s.name + '">' +
          '<span class="ls-a ls-' + i + '" aria-hidden="true">A</span><span class="ls-name">' + s.name + "</span></button>";
      }).join("") + "</div>" +
      '<button type="button" class="text-btn look-reset" data-reset>Back to the class’s defaults</button>';
    document.body.appendChild(pop);
    pop.addEventListener("click", function (e) {
      var b = e.target.closest("[data-look]");
      if (b) { set(b.getAttribute("data-look"), b.getAttribute("data-id")); return; }
      if (e.target.closest("[data-close]")) { close(true); return; }
      if (e.target.closest("[data-reset]")) {
        ["theme", "font", "size"].forEach(function (k) { set(k, fallback(k)); });
      }
    });
    pop.addEventListener("keydown", function (e) {
      var group = document.activeElement && document.activeElement.closest('[role="radiogroup"]');
      if (!group) return;
      var opts = Array.prototype.slice.call(group.querySelectorAll("[data-look]"));
      var i = opts.indexOf(document.activeElement);
      var next = e.key === "ArrowDown" || e.key === "ArrowRight" ? i + 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? i - 1 : null;
      if (next === null || i === -1) return;
      e.preventDefault();
      opts[(next + opts.length) % opts.length].focus();
    });
  }

  function place() {
    if (!pop || !opener || pop.hidden) return;
    pop.classList.toggle("sheet", phone.matches);
    if (phone.matches) {
      pop.style.left = pop.style.top = pop.style.bottom = pop.style.width = "";
      return;
    }
    var r = opener.getBoundingClientRect();
    var width = Math.min(380, window.innerWidth - 32);
    pop.style.width = width + "px";
    pop.style.left = Math.min(Math.max(16, r.right - width), window.innerWidth - width - 16) + "px";
    pop.style.bottom = "auto";
    pop.style.top = Math.min(r.bottom + 10, Math.max(16, window.innerHeight - pop.offsetHeight - 16)) + "px";
  }

  function open(btn) {
    if (!pop) build();
    opener = btn;
    mark();
    pop.hidden = false;
    document.body.classList.add("look-open");
    place();
    btn.setAttribute("aria-expanded", "true");
    var first = pop.querySelector('.look-themes [aria-checked="true"]') || pop.querySelector("[data-look]");
    if (first) first.focus({ preventScroll: true });
  }

  function close(returnFocus) {
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    document.body.classList.remove("look-open");
    if (opener) {
      opener.setAttribute("aria-expanded", "false");
      if (returnFocus) opener.focus({ preventScroll: true });
    }
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-theme-button]");
    if (btn) {
      e.preventDefault();
      if (pop && !pop.hidden && opener === btn) close(false);
      else open(btn);
      return;
    }
    if (pop && !pop.hidden && !pop.contains(e.target)) close(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && pop && !pop.hidden) {
      e.stopPropagation();
      close(true);
    }
  }, true);
  window.addEventListener("resize", place);

  syncMeta();

  window.HQTheme = {
    THEMES: THEMES,
    FONTS: FONTS,
    SIZES: SIZES,
    swatch: swatch,
    isOpen: function () { return !!(pop && !pop.hidden); }
  };
})();
