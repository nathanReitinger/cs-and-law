/* Lady Justice glitches now and then, on the students' welcome screen
   only (wherever an icon sits inside [data-glitchy]). Every few seconds she
   flickers through a quick burst of glitch frames and settles on a
   different version of herself. Nothing moves for anyone whose device asks
   for reduced motion, and nothing runs while the page is hidden. */
(function () {
  "use strict";
  var motion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var loaded = {};

  function urls(img, attr) {
    return (img.getAttribute(attr) || "").split(/\s+/).filter(Boolean);
  }
  // Every frame is fetched once, in the background, before it's shown, so
  // a burst never flashes an empty image.
  function ready(list) {
    var all = true;
    list.forEach(function (u) {
      if (!loaded[u]) {
        loaded[u] = new Image();
        loaded[u].decoding = "async";
        loaded[u].src = u;
      }
      if (!loaded[u].complete || !loaded[u].naturalWidth) all = false;
    });
    return all;
  }
  function pick(list, not) {
    var rest = list.filter(function (u) { return u !== not; });
    var from = rest.length ? rest : list;
    return from[Math.floor(Math.random() * from.length)];
  }

  function burst(img) {
    var frames = urls(img, "data-frames");
    var glitch = urls(img, "data-glitch");
    if (img.classList.contains("is-glitching") || frames.length < 2 || !ready(frames.concat(glitch))) return;
    var land = pick(frames, img.getAttribute("src"));
    var steps = glitch.length ? 2 + Math.floor(Math.random() * 3) : 0;
    img.classList.add("is-glitching");
    (function next(n) {
      if (n < steps) {
        img.src = pick(glitch, img.getAttribute("src"));
        setTimeout(function () { next(n + 1); }, 55 + Math.random() * 75);
        return;
      }
      img.src = land;
      setTimeout(function () { img.classList.remove("is-glitching"); }, 140);
    })(0);
  }

  function tick() {
    if (!document.hidden && !(motion && motion.matches)) {
      Array.prototype.forEach.call(document.querySelectorAll("[data-glitchy] img.hq-icon[data-frames]"), function (img) {
        // Each icon on its own clock, so they don't all jump together.
        setTimeout(function () { burst(img); }, Math.random() * 1200);
      });
    }
    setTimeout(tick, 3600 + Math.random() * 4800);
  }
  // Fetch the frames as soon as the page is up, so the first burst is ready.
  window.addEventListener("load", function () {
    Array.prototype.forEach.call(document.querySelectorAll("[data-glitchy] img.hq-icon[data-frames]"), function (img) {
      ready(urls(img, "data-frames").concat(urls(img, "data-glitch")));
    });
  });
  setTimeout(tick, 2200 + Math.random() * 1800);
})();
