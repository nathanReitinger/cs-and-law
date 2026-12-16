/* Runs before the page paints, so it never flashes the wrong look.
   Each screen keeps its own picks (colors, reading font, text size) in
   localStorage; until it has one, student pages use the instructor's
   defaults from <html data-default-*>. data-theme-choice is what was picked
   ("auto" follows the device); data-theme is the palette in use. */
(function () {
  var root = document.documentElement;
  var student = root.getAttribute("data-page") === "student";
  var OPTIONS = {
    theme: ["auto", "paper", "night", "legal", "blueprint", "purple", "terminal"],
    font: ["yalenew", "roslindale", "sans", "georgia", "mono"],
    size: ["s", "m", "l", "xl"]
  };
  var FALLBACK = { theme: "auto", font: "yalenew", size: "m" };

  function pick(kind) {
    var value = null;
    try { value = localStorage.getItem("hq-" + kind); } catch (e) {}
    if (OPTIONS[kind].indexOf(value) !== -1) return value;
    // Instructor pages use the default theme too, but keep their own text.
    var fallback = kind === "theme" || student ? root.getAttribute("data-default-" + kind) : null;
    return OPTIONS[kind].indexOf(fallback) !== -1 ? fallback : FALLBACK[kind];
  }

  root.setAttribute("data-theme-choice", pick("theme"));
  root.setAttribute("data-font", pick("font"));
  root.setAttribute("data-size", pick("size"));

  var dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function resolve() {
    var c = root.getAttribute("data-theme-choice") || "auto";
    root.setAttribute("data-theme", c === "auto" ? (dark && dark.matches ? "night" : "paper") : c);
  }
  resolve();
  if (dark) {
    try { dark.addEventListener("change", resolve); } catch (e) { try { dark.addListener(resolve); } catch (e2) {} }
  }
  window.__hqResolveTheme = resolve;
  window.__hqOptions = OPTIONS;
})();
