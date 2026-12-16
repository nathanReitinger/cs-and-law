/* CS&Law: read a notebook one cell at a time, or all at once. */
(function () {
  "use strict";
  var root = document.getElementById("nbv");
  if (!root) return;
  var cells = Array.prototype.slice.call(root.querySelectorAll(".cell"));
  var N = cells.length;
  if (!N) return;
  var count = document.getElementById("nbv-count");
  var prog = document.getElementById("nbv-prog");
  var prevB = root.querySelector('[data-nb="prev"]');
  var nextB = root.querySelector('[data-nb="next"]');
  var bar = root.querySelector(".nbv-bar");
  var modeBtns = Array.prototype.slice.call(root.querySelectorAll("[data-mode]"));
  var toc = Array.prototype.slice.call(root.querySelectorAll(".nbv-toc a"));
  var mode = "step", k = 1;

  function setHash() {
    if (history.replaceState) history.replaceState(null, "", mode === "all" ? "#all" : "#cell-" + k);
  }
  function markToc() {
    var best = null;
    toc.forEach(function (a) {
      a.classList.remove("is-cur");
      if (+a.getAttribute("data-cell") <= k) best = a;
    });
    if (best && mode === "step") best.classList.add("is-cur");
  }
  function reveal(cell) {
    /* scroll just enough to show the whole new cell, never hiding its top under the toolbar */
    var r = cell.getBoundingClientRect();
    var top = (bar ? bar.getBoundingClientRect().bottom : 0) + 12;
    var bottom = window.innerHeight - 24;
    var dy = 0;
    if (r.bottom > bottom) dy = r.bottom - bottom;
    if (r.top - dy < top) dy = r.top - top;
    if (Math.abs(dy) > 2) window.scrollBy({ top: dy, behavior: "smooth" });
  }
  function render(scroll, fresh) {
    root.classList.toggle("is-all", mode === "all");
    cells.forEach(function (c, i) {
      c.hidden = mode === "step" && i >= k;
      c.classList.toggle("is-cur", mode === "step" && i === k - 1);
    });
    if (fresh) {
      var c = cells[k - 1];
      c.classList.remove("is-new");
      void c.offsetWidth;
      c.classList.add("is-new");
    }
    modeBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-mode") === mode ? "true" : "false"); });
    count.textContent = mode === "step" ? "Cell " + k + " of " + N : N + " cells";
    prog.style.width = (k / N) * 100 + "%";
    prevB.disabled = k <= 1;
    nextB.disabled = k >= N;
    nextB.innerHTML = k >= N ? "End of notebook" : "Next cell &rarr;";
    markToc();
    if (scroll && mode === "step") reveal(cells[k - 1]);
  }
  function step(d) {
    var nk = Math.max(1, Math.min(N, k + d));
    if (nk === k) return;
    k = nk;
    render(true, d > 0);
    setHash();
  }

  prevB.addEventListener("click", function () { step(-1); });
  nextB.addEventListener("click", function () { step(1); });
  modeBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      mode = b.getAttribute("data-mode");
      render(false);
      setHash();
    });
  });
  toc.forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var i = +a.getAttribute("data-cell");
      if (mode === "step") { k = i; render(false); }
      cells[i - 1].scrollIntoView({ behavior: "smooth", block: "start" });
      if (mode === "step") setHash();
    });
  });
  document.addEventListener("keydown", function (e) {
    if (mode !== "step" || e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === "ArrowRight" || e.key === "j") { step(1); e.preventDefault(); }
    else if (e.key === "ArrowLeft" || e.key === "k") { step(-1); e.preventDefault(); }
  });

  var h = location.hash;
  var m = /^#cell-(\d+)$/.exec(h);
  if (h === "#all") mode = "all";
  else if (m) k = Math.max(1, Math.min(N, +m[1]));
  render(false);
  if (m) setTimeout(function () { cells[k - 1].scrollIntoView({ block: "start" }); }, 0);
})();
