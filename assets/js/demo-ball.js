/* CS&Law demo: Pass-the-Ball. The exercise in the order of lecture 2 (slide 14,
   v.py, v_correct.py, slide 53), with the class's two programs run in the
   browser and the players drawn from the programs' own printed output. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var src = $("ball-src"), out = $("ball-out"), field = $("ball-field"), cap = $("ball-cap"), tally = $("ball-tally");
  var runBtn = $("ball-run"), again = $("ball-again"), undo = $("ball-undo"), dl = $("ball-dl"), exitEl = $("ball-exit"), status = $("py-status");
  var FILES = { v: "../../code/week2/v.py", v_correct: "../../code/week2/v_correct.py" };
  var original = {}, edited = {}, file = null, rounds = [], timer = null;

  var py = PyRun.create({ worker: "../../assets/js/pyrun-worker.js" });
  py.onstate = function (s, t) {
    status.className = "status is-" + (s === "busy" ? "boot" : s);
    status.lastChild.textContent = s === "ok" ? t + " · in this tab" : t;
  };

  Promise.all(Object.keys(FILES).map(function (k) {
    return fetch(FILES[k]).then(function (r) { return r.text(); }).then(function (t) { original[k] = t; });
  })).then(function () {
    file = null;
    show(step === 3 ? "v_correct" : "v");
    return py.ready;
  }).then(function () { runBtn.disabled = false; }, function (err) { out.textContent = "Could not start: " + err.message; });

  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }

  // ---- tabs and editing
  document.querySelectorAll(".ball-tabs [data-file]").forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.getAttribute("data-file");
      if (k !== file) show(k);
      go(k === "v" ? 2 : 3, false);
    });
  });
  function show(k) {
    if (file && original[file] != null) edited[file] = src.value;
    file = k;
    document.querySelectorAll(".ball-tabs [data-file]").forEach(function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-file") === k)); });
    src.value = edited[k] != null ? edited[k] : (original[k] || "");
    dl.href = FILES[k];
    dl.setAttribute("download", k + ".py");
    again.hidden = true;
    rounds = [];
    tally.hidden = true;
    out.textContent = "";
    exitEl.textContent = "";
    if (original[k]) {
      drawField(parse(original[k])[0] || [], -1);
      cap.innerHTML = "Press <b>Run</b> to play a round.";
    }
  }
  undo.addEventListener("click", function () { src.value = original[file]; edited[file] = null; });
  src.addEventListener("keydown", function (e) {
    if (e.key === "Tab") {                                   // indent instead of leaving the editor
      e.preventDefault();
      var s = src.selectionStart;
      src.setRangeText("    ", s, src.selectionEnd, "end");
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
  });

  // ---- reading the roster out of printed lines like "Alice 1"
  function parse(text) {
    var states = [], cur = null;
    String(text).split("\n").forEach(function (line) {
      var m = /^(\S.*?) ([01])$/.exec(line.replace(/\s+$/, ""));
      if (m && !/^\s/.test(line)) {
        if (!cur) { cur = []; states.push(cur); }
        cur.push({ name: m[1], ball: m[2] === "1" });
      } else cur = null;
    });
    return states.filter(function (s) { return s.length > 1; });
  }

  function drawField(state, step, total) {
    if (!state.length) { field.innerHTML = ""; return; }
    var counts = {};
    rounds.forEach(function (n) { counts[n] = (counts[n] || 0) + 1; });
    field.innerHTML = state.map(function (p) {
      return '<div class="ball-p' + (p.ball ? " has" : "") + '"><span class="ball-p__dot" aria-hidden="true"></span><b>' + esc(p.name) + "</b>" +
        (rounds.length ? '<span class="ball-p__n">' + (counts[p.name] || 0) + " of " + rounds.length + " check-ins</span>" : "") + "</div>";
    }).join("");
  }

  function animate(states, done) {
    clearInterval(timer);
    var i = 0, passes = 0;
    function frame() {
      var s = states[i], prev = states[i - 1];
      var holder = (s.filter(function (p) { return p.ball; })[0] || {}).name;
      var from = prev && (prev.filter(function (p) { return p.ball; })[0] || {}).name;
      if (prev && from !== holder) passes++;
      drawField(s, i, states.length);
      cap.innerHTML = i === 0 ? "Start: <b>" + esc(holder || "nobody") + "</b> has the ball."
        : from !== holder ? "<b>" + esc(from) + "</b> passes to <b>" + esc(holder) + "</b>." : "<b>" + esc(holder) + "</b> still has it.";
      i++;
      if (i >= states.length) {
        clearInterval(timer);
        if (done) done(passes, holder);
      }
    }
    frame();
    if (states.length > 1) timer = setInterval(frame, 650);
  }

  // ---- running
  runBtn.addEventListener("click", run);
  function run() {
    if (runBtn.disabled) return;
    var code = src.value;
    edited[file] = code;
    runBtn.disabled = true;
    out.textContent = "";
    exitEl.textContent = "";
    rounds = [];
    tally.hidden = true;
    again.hidden = true;
    py.reset("ball").then(function () {
      return py.run(code, { ns: "ball", timeout: 8000 });
    }).then(function (r) { finish(r, true); }, function (err) { out.textContent = String(err.message); runBtn.disabled = false; });
  }

  function finish(r, first) {
    runBtn.disabled = false;
    var text = r.out || "";
    var exit = 0;
    if (r.error) {
      var sysexit = /SystemExit: ?(\d*)/.exec(r.error);
      if (sysexit) exit = sysexit[1] ? +sysexit[1] : 0;
      else { exit = 1; text += (text ? "\n" : "") + r.error; }
    }
    out.innerHTML = colorize(text);
    out.scrollTop = first ? 0 : out.scrollHeight;
    exitEl.textContent = r.restarted ? "stopped" : "exit status " + exit;
    exitEl.className = exit ? "is-bad" : "is-ok";
    var states = parse(r.out || "");
    if (!states.length) { cap.textContent = exit ? "The program stopped before anyone touched the ball." : "No roster in the output to draw."; return; }
    animate(states, function (passes, holder) {
      if (file === "v_correct" && !exit) {
        rounds.push(holder);
        drawField(states[states.length - 1]);
        tally.hidden = false;
        tally.innerHTML = '<span class="caps">Who has the ball when the players check in</span>' +
          rounds.map(function (n, i) { return '<span class="ball-chip">Round ' + (i + 1) + ": <b>" + esc(n) + "</b></span>"; }).join("");
        again.hidden = false;
        cap.innerHTML = passes + (passes === 1 ? " pass" : " passes") + " in this round. It ends with <b>" + esc(holder) + "</b>, and every check passed.";
      } else if (file === "v") {
        cap.innerHTML = passes + (passes === 1 ? " pass" : " passes") + ", all in one run of the loop. It ends with <b>" + esc(holder) + "</b>.";
      }
    });
  }

  again.addEventListener("click", function () {
    again.disabled = true;
    var code = "if 'run_one_round' not in globals() or 'roster' not in globals():\n" +
      "    print('Run the program first: this button calls its run_one_round() again on the same roster.')\n" +
      "else:\n" +
      "    print('\\n=== ANOTHER ROUND ===')\n" +
      "    _report = run_one_round(roster, verbose=True)\n" +
      "    print('\\n=== ROUND SUMMARY ===')\n" +
      "    for _k, _v in _report.items():\n" +
      "        print(f'  {_k}: {_v}')\n";
    py.run(code, { ns: "ball", timeout: 8000 }).then(function (r) {
      again.disabled = false;
      var prev = out.innerHTML;
      var states = parse(r.out || "");
      out.innerHTML = prev + "\n" + colorize((r.out || "") + (r.error ? "\n" + r.error : ""));
      out.scrollTop = out.scrollHeight;
      if (!states.length) return;
      animate(states, function (passes, holder) {
        rounds.push(holder);
        drawField(states[states.length - 1]);
        tally.innerHTML = '<span class="caps">Who has the ball when the players check in</span>' +
          rounds.map(function (n, i) { return '<span class="ball-chip">Round ' + (i + 1) + ": <b>" + esc(n) + "</b></span>"; }).join("");
        cap.innerHTML = passes + " passes in round " + rounds.length + ". It ends with <b>" + esc(holder) + "</b>" +
          (rounds.every(function (n) { return n === holder; }) && rounds.length > 1 ? " again. Every check still passes. Is this fair?" : ".");
      });
    });
  });

  // ---- the steps: 1 slide 14, 2 v.py, 3 v_correct.py, 4 slide 53
  var steps = document.querySelectorAll(".pb-nav [data-pb]");
  var runner = $("pb-runner"), prevBtn = $("pb-prev"), nextBtn = $("pb-next"), count = $("pb-count");
  var step = 1, TOTAL = steps.length;

  function go(n, focusTab) {
    n = Math.max(1, Math.min(TOTAL, n));
    step = n;
    steps.forEach(function (b) {
      var on = +b.getAttribute("data-pb") === n;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focusTab) b.focus();
    });
    for (var i = 1; i <= TOTAL; i++) { var p = $("pb-" + i); if (p) p.hidden = i !== n; }
    runner.hidden = !(n === 2 || n === 3);
    if (n === 2 && file !== "v") show("v");
    if (n === 3 && file !== "v_correct") show("v_correct");
    prevBtn.disabled = n === 1;
    nextBtn.disabled = n === TOTAL;
    count.textContent = "Step " + n + " of " + TOTAL;
    if (history.replaceState) history.replaceState(null, "", "#step-" + n);
  }
  steps.forEach(function (b) {
    b.addEventListener("click", function () { go(+b.getAttribute("data-pb"), false); });
    b.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        go(step + (e.key === "ArrowRight" ? 1 : -1), true);
      }
    });
  });
  prevBtn.addEventListener("click", function () { go(step - 1, false); });
  nextBtn.addEventListener("click", function () {
    go(step + 1, false);
    var top = document.getElementById("lecture");
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start" });
  });
  function hashStep() { var m = /^#step-([1-4])$/.exec(location.hash); return m ? +m[1] : 0; }
  go(hashStep() || 1, false);
  window.addEventListener("hashchange", function () { var n = hashStep(); if (n && n !== step) go(n, false); });

  function colorize(text) {
    return esc(text).split("\n").map(function (l) {
      if (/PASS/.test(l) && /BUGCHECK/.test(l)) return '<span class="t-ok">' + l + "</span>";
      if (/FAIL|HALTING|CRASH|Error|Traceback/.test(l)) return '<span class="t-bad">' + l + "</span>";
      if (/^(\S.*) [01]$/.test(l)) return '<span class="t-hl">' + l + "</span>";
      if (/^-{5,}|^===|^--- /.test(l)) return '<span class="t-dim">' + l + "</span>";
      return l;
    }).join("\n");
  }
})();
