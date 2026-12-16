/* CS&Law demo: Re-identify the survey. A guided SQL lab on SQLite, in the browser. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var cfg = JSON.parse($("reid-config").textContent);
  var sql = $("reid-sql"), runBtn = $("reid-run"), meta = $("reid-meta"), table = $("reid-table"), status = $("py-status");
  var step = 0, drafts = {};
  var ID_COLS = /^(first_name|last_name|ssn|name)$/i, QI_COLS = /^(zip_code|gender|date_of_birth)$/i;

  var py = PyRun.create({ worker: "../../assets/js/pyrun-worker.js", packages: ["sqlite3"] });
  py.onstate = function (s, t) {
    status.className = "status is-" + (s === "busy" ? "boot" : s);
    status.lastChild.textContent = s === "ok" ? "SQLite · in this tab" : t;
  };

  var PY = String.raw`
import sqlite3, json
def _build(seed):
    global _db
    _db = sqlite3.connect(":memory:")
    _db.executescript(seed)
    return "ok"
def _q(text):
    text = text.strip()
    if not text:
        return json.dumps({"error": "Type a query first."})
    try:
        if not sqlite3.complete_statement(text if text.endswith(";") else text + ";"):
            return json.dumps({"error": "That query looks unfinished. Check for a missing quote or parenthesis."})
        cur = _db.execute(text)
        cols = [c[0] for c in cur.description] if cur.description else []
        rows = cur.fetchmany(501)
        _db.commit()
        return json.dumps({"cols": cols, "rows": rows[:500], "more": len(rows) > 500, "changed": cur.rowcount if not cols else None})
    except sqlite3.Warning:
        return json.dumps({"error": "Run one statement at a time."})
    except sqlite3.Error as e:
        return json.dumps({"error": type(e).__name__ + ": " + str(e)})
`;

  var seedText = null;
  function build() {
    return py.run("_build(" + JSON.stringify(seedText) + ")", { ns: "reid" });
  }
  Promise.all([fetch(cfg.seed).then(function (r) { return r.text(); }), py.ready]).then(function (a) {
    seedText = a[0];
    return py.run(PY, { ns: "reid" });
  }).then(build).then(function () { runBtn.disabled = false; go(0, true); }, function (err) {
    meta.textContent = "The database could not start in this browser: " + err.message;
  });

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---- steps
  document.querySelectorAll("#reid-steps [data-step]").forEach(function (b) {
    b.addEventListener("click", function () { go(+b.getAttribute("data-step")); });
  });
  $("reid-next").addEventListener("click", function () { go(Math.min(step + 1, cfg.steps.length - 1)); });
  $("reid-undo").addEventListener("click", function () { sql.value = cfg.steps[step].sql; drafts[step] = null; });
  $("reid-reset").addEventListener("click", function () {
    runBtn.disabled = true;
    build().then(function () { runBtn.disabled = false; meta.textContent = "Database rebuilt from seed.sql: 30 survey answers, 30 registry entries."; table.innerHTML = ""; });
  });

  function go(i, initial) {
    if (!initial) drafts[step] = sql.value;
    step = i;
    var s = cfg.steps[i];
    document.querySelectorAll("#reid-steps [data-step]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(+b.getAttribute("data-step") === i));
    });
    $("reid-k").textContent = "Step " + (i + 1) + " of " + cfg.steps.length;
    $("reid-t").textContent = s.t;
    $("reid-x").innerHTML = s.x;
    sql.value = drafts[i] != null ? drafts[i] : s.sql;
    $("reid-next").hidden = i === cfg.steps.length - 1;
    table.innerHTML = "";
    meta.textContent = initial ? "Press Run query (or Ctrl+Enter) to see what comes back." : "Run the query to see what comes back.";
    fit();
  }

  function fit() { sql.style.height = "auto"; sql.style.height = Math.min(sql.scrollHeight + 4, 460) + "px"; }
  sql.addEventListener("input", fit);
  sql.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
    else if (e.key === "Tab") { e.preventDefault(); sql.setRangeText("    ", sql.selectionStart, sql.selectionEnd, "end"); }
  });

  // ---- running
  runBtn.addEventListener("click", run);
  function run() {
    if (runBtn.disabled) return;
    runBtn.disabled = true;
    var t0 = performance.now();
    py.run("_q(" + JSON.stringify(sql.value) + ")", { ns: "reid", timeout: 8000 }).then(function (r) {
      runBtn.disabled = false;
      var d = r.value ? JSON.parse(r.value) : { error: r.error || "Something went wrong." };
      var ms = Math.max(1, Math.round(performance.now() - t0));
      if (d.error) { meta.innerHTML = '<span class="reid-err">' + esc(d.error) + "</span>"; table.innerHTML = ""; return; }
      if (!d.cols.length) { meta.textContent = "Done. " + (d.changed > 0 ? d.changed + " row(s) changed." : "No rows to show."); table.innerHTML = ""; return; }
      var idHit = d.cols.some(function (c) { return ID_COLS.test(c); }) && d.cols.some(function (c) { return /cookie/i.test(c); });
      meta.innerHTML = "<b>" + d.rows.length + (d.more ? "+" : "") + "</b> row" + (d.rows.length === 1 ? "" : "s") + " &middot; " + ms + " ms" +
        (idHit ? ' &middot; <span class="reid-flag">names are now attached to &ldquo;anonymous&rdquo; answers</span>' : "");
      table.innerHTML = "<table><thead><tr>" + d.cols.map(function (c) {
        return '<th class="' + (ID_COLS.test(c) ? "id" : QI_COLS.test(c) ? "qi" : "") + '">' + esc(c) + "</th>";
      }).join("") + "</tr></thead><tbody>" + d.rows.map(function (row) {
        return "<tr>" + row.map(function (v, j) {
          var c = d.cols[j];
          return '<td class="' + (ID_COLS.test(c) ? "id" : QI_COLS.test(c) ? "qi" : "") + '">' + (v === null ? '<i class="muted">NULL</i>' : esc(v)) + "</td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
    }, function (err) { runBtn.disabled = false; meta.innerHTML = '<span class="reid-err">' + esc(err.message) + "</span>"; });
  }
})();
