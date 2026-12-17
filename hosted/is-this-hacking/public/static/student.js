/* The student page: a welcome screen, then one question per screen (the
   warm-up first, then the scenarios), then a review screen. The question's
   text scrolls; the answer dock (the question every scenario asks, Yes, No,
   Back, Skip) stays put at the bottom, under the thumb on a phone. The
   address keeps the place (#3, #done), so Back and Forward work too. */
(function () {
  "use strict";

  var boot = JSON.parse(document.getElementById("boot").textContent);
  var questions = boot.questions || [];
  var N = questions.length;
  var FRAME = boot.frame || "Is it hacking?";
  var WARMUP_LABEL = boot.warmupLabel || "";
  var WARMUP_NEXT = boot.warmupNext || "";  // below the last warm-up: what every question after it asks
  var ADVANCE_MS = 650;
  var scenarioNo = {};
  var S = 0;
  var lastWarmup = -1;
  questions.forEach(function (q, i) {
    if (q.kind !== "warmup") scenarioNo[q.id] = ++S;
    else lastWarmup = i;
  });

  var state = {
    answers: {},
    view: -1, // -1 welcome, 0..N-1 a question, N the review screen
    preview: false,
    accepting: !!boot.accepting,
    pending: new Map()
  };

  var app = document.getElementById("app");
  var stage = document.getElementById("stage");
  var welcome = document.getElementById("welcome-view");
  var progressFill = document.getElementById("progress-fill");
  var counter = document.getElementById("counter");
  var dock = document.getElementById("dock");
  var topbar = document.getElementById("topbar");
  var askEl = document.getElementById("ask");
  var choicesEl = document.getElementById("choices");
  var prevBtn = document.getElementById("prev");
  var nextBtn = document.getElementById("next");
  var statusEl = document.getElementById("status");
  var banner = document.getElementById("banner");
  var beginBtn = document.getElementById("begin");
  var resumeEl = document.getElementById("resume");
  var welcomeReset = document.getElementById("welcome-reset");
  var resetDialog = document.getElementById("reset-dialog");
  var resetText = document.getElementById("reset-text");
  var resetError = document.getElementById("reset-error");
  var resetYes = document.getElementById("reset-yes");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var canHover = window.matchMedia("(hover: hover) and (pointer: fine)");
  var Trend = window.HQTrend;
  var Pen = window.HQPen;

  // ---------------------------------------------------------------- helpers

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function inline(s) { return esc(s).replace(/\*([^*\n]+)\*/g, "<em>$1</em>"); }
  // Text with the line breaks the instructor typed; a blank line makes a
  // bigger gap.
  function lines(s) { return inline(String(s == null ? "" : s).trim().replace(/\n{3,}/g, "\n\n")).replace(/\n/g, "<br>"); }
  function paragraphs(s) {
    return String(s).split(/\n\s*\n/).map(function (p) {
      return "<p>" + inline(p.trim()).replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }
  function isWarmup(q) { return q.kind === "warmup"; }
  function answeredCount() { return questions.filter(function (q) { return state.answers[q.id]; }).length; }
  function firstUnanswered() {
    for (var i = 0; i < N; i++) if (!state.answers[questions[i].id]) return i;
    return N;
  }

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: { "Content-Type": "application/json", "X-Requested-With": "hq" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store"
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && data.message) || res.statusText);
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  // ---------------------------------------------------------------- session

  var session = null;
  function startSession() {
    session = api("POST", "/api/session").then(function (r) {
      var server = r.answers || {};
      Object.keys(server).forEach(function (id) {
        if (!state.pending.has(id)) state.answers[id] = server[id];
      });
      state.preview = !!r.preview;
      state.accepting = !!r.accepting;
      hideBanner("offline");
      refreshBanner();
      updateWelcome();
      updateChrome();
      if (state.view >= N) show(N, { force: true, still: true });
      return r;
    }, function (err) {
      showBanner("offline", "Can’t reach the site right now. Your answers will save once the connection is back.");
      session = null;
      setTimeout(function () { if (!session) startSession(); }, 4000);
      throw err;
    });
    return session;
  }

  // ----------------------------------------------------------------- saving

  var flushing = false;
  var retryTimer = 0;
  var savedTimer = 0;

  function setStatus(kind, text) {
    clearTimeout(savedTimer);
    statusEl.setAttribute("data-kind", kind);
    statusEl.textContent = text;
    if (kind === "saved") {
      savedTimer = setTimeout(function () { setStatus("", ""); }, 1600);
    }
  }

  function save(id, value) {
    state.pending.set(id, value);
    setStatus("saving", "Saving…");
    flush();
  }

  function flush() {
    if (flushing) return;
    flushing = true;
    clearTimeout(retryTimer);
    var renewed = false;
    var ready = session || startSession();

    function step() {
      if (!state.pending.size) {
        flushing = false;
        setStatus("saved", state.preview ? "Preview, not counted" : "Saved");
        return;
      }
      var entry = state.pending.entries().next().value;
      var id = entry[0];
      var value = entry[1];
      api("PUT", "/api/answers/" + encodeURIComponent(id), { answer: value }).then(function () {
        if (state.pending.get(id) === value) state.pending.delete(id);
        step();
      }, function (err) {
        if (err.status === 403) {
          state.pending.clear();
          state.accepting = false;
          flushing = false;
          refreshBanner();
          updateDock();
          setStatus("closed", "Answers are closed");
          return;
        }
        if (err.status === 404 || err.status === 400) {
          state.pending.delete(id);
          step();
          return;
        }
        if (err.status === 401 && !renewed) {
          renewed = true;
          startSession().then(step, retryLater);
          return;
        }
        retryLater();
      });
    }

    function retryLater() {
      flushing = false;
      setStatus("offline", "Not saved yet. Retrying…");
      retryTimer = setTimeout(flush, 3000);
    }

    ready.then(step, retryLater);
  }

  // --------------------------------------------------------------- routing

  function hashFor(v) { return v < 0 ? "" : v >= N ? "#done" : "#" + (v + 1); }
  function viewFromHash() {
    var h = location.hash.slice(1);
    if (h === "done") return N;
    var n = parseInt(h, 10);
    return n >= 1 && n <= N ? n - 1 : -1;
  }
  function go(v) {
    clearTimeout(advanceTimer);
    v = Math.max(-1, Math.min(N, v));
    if (v === state.view) return;
    var target = location.pathname + location.search + hashFor(v);
    if (location.pathname + location.search + location.hash !== target) history.pushState(null, "", target);
    show(v);
  }
  window.addEventListener("popstate", function () { show(viewFromHash()); });
  window.addEventListener("hashchange", function () { show(viewFromHash()); });

  // -------------------------------------------------------------- rendering

  function eyebrow(q) {
    return isWarmup(q) ? WARMUP_LABEL : "Scenario " + scenarioNo[q.id] + " of " + S;
  }

  function questionHTML(i) {
    var q = questions[i];
    var label = eyebrow(q);
    return '<article class="q" data-kind="' + (isWarmup(q) ? "warmup" : "scenario") + '">' +
      (label ? '<p class="q-eyebrow">' + esc(label) + "</p>" : "") +
      '<h1 class="q-title" id="q-title" tabindex="-1">' + lines(q.title) + "</h1>" +
      (q.body ? '<div class="q-body">' + paragraphs(q.body) + "</div>" : "") +
      (q.extra
        ? '<button type="button" class="more-btn" aria-expanded="false" aria-controls="q-more-' + i + '">' +
          '<span class="more-label">More about this</span><span class="more-mark" aria-hidden="true">+</span></button>' +
          '<div class="q-more" id="q-more-' + i + '" hidden>' + paragraphs(q.extra) + "</div>"
        : "") +
      (i === lastWarmup && WARMUP_NEXT && S ? '<p class="q-next">' + lines(WARMUP_NEXT) + "</p>" : "") +
      "</article>";
  }

  function answerChip(a) {
    return '<span class="chip-answer ' + (a || "none") + '">' + (a === "yes" ? "Yes" : a === "no" ? "No" : "Skipped") + "</span>";
  }

  function doneHTML() {
    var answered = answeredCount();
    var yes = questions.filter(function (q) { return !isWarmup(q) && state.answers[q.id] === "yes"; }).length;
    var scenariosAnswered = questions.filter(function (q) { return !isWarmup(q) && state.answers[q.id]; }).length;
    var skipped = N - answered;
    var heading = answered === N ? "That’s everything." : "You answered " + answered + " of " + N + ".";
    var note = state.preview
      ? "This was a preview, so none of it was counted."
      : state.accepting
        ? "Your answers are saved. You can change any of them until your instructor closes the poll."
        : "Your answers are saved, and the poll is now closed.";
    function scenarios(n) { return n + " scenario" + (n === 1 ? "" : "s"); }
    var tally = scenariosAnswered
      ? '<p class="tally-line">You called <span class="circled tally-num">' + yes + "</span> of the " +
        (scenariosAnswered === S ? scenarios(S) : scenarios(scenariosAnswered) + " you answered") + " hacking.</p>"
      : "";
    var items = questions.map(function (q, i) {
      var a = state.answers[q.id];
      return '<li><button type="button" class="review-item" data-jump="' + i + '">' +
        '<span class="r-num">' + (isWarmup(q) ? "·" : scenarioNo[q.id]) + "</span>" +
        '<span class="r-title">' + lines(q.title) + "</span>" +
        answerChip(a) + "</button></li>";
    }).join("");
    return '<section class="done">' +
      '<h1 class="done-title" id="done-title" tabindex="-1">' + heading + "</h1>" +
      tally +
      '<p class="done-note">' + note + "</p>" +
      (state.accepting && answered
        ? '<div class="done-actions">' +
          (skipped ? '<button type="button" class="pill" data-jump="' + firstUnanswered() + '">Answer the ' + skipped + ' you skipped <span class="arrow" aria-hidden="true">→</span></button>' : "") +
          '<button type="button" class="pill quiet" data-reset>Start over</button></div>'
        : "") +
      '<section class="class-results" id="class-results" aria-label="How everyone answered" hidden></section>' +
      '<h2 class="review-title">Your answers</h2>' +
      '<ol class="review">' + items + "</ol></section>";
  }

  function makeView(html) {
    var el = document.createElement("section");
    el.className = "view";
    el.innerHTML = html;
    return el;
  }

  var swapToken = 0;
  function swap(incoming, dir, still) {
    var token = ++swapToken;
    var outgoing = null;
    stage.querySelectorAll(".view").forEach(function (el) {
      if (el !== incoming && !el.hidden && !el.classList.contains("leaving")) outgoing = el;
    });
    var animate = !still && !reduceMotion.matches && outgoing && typeof outgoing.animate === "function";

    function finish() {
      if (token !== swapToken) return;
      stage.querySelectorAll(".view").forEach(function (el) {
        if (el === incoming) return;
        if (el === welcome) { el.hidden = true; el.classList.remove("leaving"); }
        else el.remove();
      });
      if (incoming === welcome) {
        if (welcome.getAnimations) welcome.getAnimations().forEach(function (a) { a.cancel(); });
        welcome.hidden = false;
      } else if (!incoming.isConnected) {
        stage.appendChild(incoming);
      }
      window.scrollTo(0, 0);
      if (animate) {
        incoming.animate(
          [{ opacity: 0, transform: "translateY(" + 12 * dir + "px)" }, { opacity: 1, transform: "none" }],
          { duration: 380, easing: "cubic-bezier(.2,.7,.2,1)" }
        );
      }
      var tallyNum = incoming.querySelector(".tally-num");
      if (tallyNum && Pen) Pen.circle(tallyNum, reduceMotion.matches ? "on" : "draw");
      if (!still) {
        var heading = incoming.querySelector("[tabindex='-1']");
        if (heading) heading.focus({ preventScroll: true });
      }
      if (incoming.querySelector("#class-results")) {
        paintShared();
        loadShared();
      }
    }

    if (animate) {
      outgoing.classList.add("leaving");
      outgoing.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" })
        .finished.then(finish, finish);
    } else {
      finish();
    }
  }

  function show(v, opts) {
    opts = opts || {};
    if (v === state.view && !opts.force) return;
    var dir = v >= state.view ? 1 : -1;
    state.view = v;
    var incoming = v < 0 ? welcome : makeView(v >= N ? doneHTML() : questionHTML(v));
    swap(incoming, dir, !!opts.still);
    updateChrome();
  }

  // Behind the warm-up, a faint field of big pixels that drifts slowly, like
  // a low-resolution video. One still frame for anyone who asks for reduced
  // motion, and nothing runs once the warm-up is behind you.
  var pixelCanvas = document.getElementById("warm-pixels");
  var pixelTimer = 0;
  var pixelOn = false;
  var CELL = 26;
  function drawPixels(t) {
    var c = pixelCanvas;
    var cols = Math.ceil(window.innerWidth / CELL);
    var rows = Math.ceil(window.innerHeight / CELL);
    if (c.width !== cols || c.height !== rows) { c.width = cols; c.height = rows; }
    var ctx = c.getContext("2d");
    var style = getComputedStyle(document.body);
    var tone = style.getPropertyValue("--faint").trim() || "#9b9184";
    var accent = style.getPropertyValue("--yes").trim() || "#4e2a84";
    ctx.clearRect(0, 0, cols, rows);
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var v = Math.sin(x * 0.42 + t * 0.55) + Math.sin(y * 0.33 - t * 0.4) + Math.sin((x * 0.27 + y * 0.21) + t * 0.3);
        var h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        var n = h - Math.floor(h);
        var a = Math.max(0, v / 3 + (n - 0.5) * 0.5);
        if (a <= 0.05) continue;
        ctx.globalAlpha = Math.min(0.16, Math.pow(a, 1.5) * 0.2);
        ctx.fillStyle = n > 0.93 ? accent : tone;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  }
  function warmPixels(on) {
    if (!pixelCanvas || !pixelCanvas.getContext || on === pixelOn) return;
    pixelOn = on;
    clearTimeout(pixelTimer);
    if (!on) return;
    var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var t0 = Date.now();
    (function frame() {
      if (!pixelOn) return;
      drawPixels((Date.now() - t0) / 1000);
      if (!still && !document.hidden) pixelTimer = setTimeout(frame, 90);
      else if (!still) pixelTimer = setTimeout(frame, 600);
    })();
  }

  // The dock follows the question on screen: its question line, which
  // answer is chosen, and what Back and Skip say.
  function updateDock() {
    var v = state.view;
    var onQuestion = v >= 0 && v < N;
    dock.hidden = !onQuestion;
    // The warm-up gets its own colors, set apart from every scenario after it.
    if (!onQuestion) { document.body.removeAttribute("data-step"); warmPixels(false); return; }
    var q = questions[v];
    var a = state.answers[q.id];
    var warm = isWarmup(q);
    document.body.setAttribute("data-step", warm ? "warmup" : "scenario");
    warmPixels(warm);
    askEl.hidden = warm;
    askEl.textContent = FRAME;
    choicesEl.setAttribute("aria-labelledby", warm ? "q-title" : "ask");
    dock.setAttribute("data-kind", warm ? "warmup" : "scenario");
    if (a) dock.setAttribute("data-chosen", a);
    else dock.removeAttribute("data-chosen");
    choicesEl.querySelectorAll(".choice").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-value") === a));
      b.disabled = !state.accepting;
    });
    var last = v === N - 1;
    nextBtn.innerHTML = (last ? (a ? "Finish" : "Skip to the end") : a ? "Next" : "Skip") + ' <span aria-hidden="true">→</span>';
    prevBtn.innerHTML = '<span aria-hidden="true">←</span> ' + (v === 0 ? "Start" : "Back");
  }

  function updateChrome() {
    var v = state.view;
    app.setAttribute("data-view", v < 0 ? "welcome" : v >= N ? "done" : "question");
    // Lady Justice glitches only on the welcome screen, never while you answer.
    if (topbar) topbar.toggleAttribute("data-glitchy", v < 0);
    counter.textContent = v >= N ? answeredCount() + " of " + N + " answered" : "";
    var done = v < 0 ? 0 : v >= N ? 1 : v / N;
    progressFill.style.transform = "scaleX(" + Math.max(done, v >= 0 ? 0.01 : 0) + ")";
    updateDock();
  }

  function updateWelcome() {
    if (!N) return;
    var answered = answeredCount();
    var label = beginBtn.querySelector(".begin-label");
    if (answered === 0) {
      label.textContent = "Start";
      resumeEl.hidden = true;
    } else if (answered < N) {
      label.textContent = "Pick up where you left off";
      resumeEl.hidden = false;
      resumeEl.textContent = "You’ve answered " + answered + " of " + N + ".";
    } else {
      label.textContent = "Review your answers";
      resumeEl.hidden = false;
      resumeEl.textContent = "You’ve answered all " + N + ".";
    }
    welcomeReset.hidden = !(answered && state.accepting);
  }

  // ------------------------------------------------------------ start over
  // Clears this student's answers, here and on the server, after an "Are
  // you sure?". Only while answers are open, so frozen results stay frozen.

  function askReset() {
    var n = answeredCount();
    if (!n || !state.accepting) return;
    var text = "This clears " + (n === 1 ? "your 1 answer" : "all " + n + " of your answers") +
      " and takes you back to the start. It can’t be undone.";
    if (!resetDialog || typeof resetDialog.showModal !== "function") {
      if (window.confirm("Are you sure? " + text)) startOver();
      return;
    }
    resetText.textContent = text;
    resetError.hidden = true;
    resetYes.disabled = false;
    resetYes.textContent = "Yes, start over";
    resetDialog.showModal();
  }

  // An answer still on its way to the server would land after the reset.
  function whenSaved() {
    return new Promise(function (resolve) {
      var waited = 0;
      (function check() {
        if (!flushing || waited >= 3000) { resolve(); return; }
        waited += 100;
        setTimeout(check, 100);
      })();
    });
  }

  function startOver() {
    clearTimeout(advanceTimer);
    resetYes.disabled = true;
    resetYes.textContent = "Clearing…";
    whenSaved().then(function () {
      state.pending.clear();
      clearTimeout(retryTimer);
      return (session || startSession()).then(function () { return api("DELETE", "/api/answers"); });
    }).then(function () {
      state.answers = {};
      if (resetDialog && resetDialog.open) resetDialog.close();
      setStatus("", "");
      if (state.view === -1) updateChrome();
      else go(-1);
      updateWelcome();
      resumeEl.hidden = false;
      resumeEl.textContent = "Your answers are cleared. Start again whenever you’re ready.";
      beginBtn.focus({ preventScroll: true });
    }, function (err) {
      if (err.status === 403) {
        state.accepting = false;
        refreshBanner();
      }
      resetError.hidden = false;
      resetError.textContent = err.status === 403
        ? "Answers are closed, so they can’t be cleared now."
        : "That didn’t go through. Check your connection and try again.";
      resetYes.disabled = err.status === 403;
      resetYes.textContent = "Try again";
    });
  }

  // ---------------------------------------------------------------- banners

  var banners = {};
  function showBanner(key, html) { banners[key] = html; paintBanner(); }
  function hideBanner(key) { delete banners[key]; paintBanner(); }
  function paintBanner() {
    var keys = Object.keys(banners);
    banner.hidden = !keys.length;
    banner.innerHTML = keys.map(function (k) { return "<p>" + banners[k] + "</p>"; }).join("");
  }
  function refreshBanner() {
    if (state.preview) showBanner("preview", 'Preview. You’re signed in as the instructor, so answers here aren’t counted. <a href="/instructor">Back to results</a>');
    else hideBanner("preview");
    if (!state.accepting) showBanner("closed", "Answers are closed. You can still read the scenarios.");
    else hideBanner("closed");
  }

  // ---------------------------------------------------------------- answers

  var advanceTimer = 0;
  function answer(value) {
    var v = state.view;
    if (v < 0 || v >= N) return;
    if (!state.accepting) {
      setStatus("closed", "Answers are closed");
      return;
    }
    var q = questions[v];
    state.answers[q.id] = value;
    if (navigator.vibrate && !canHover.matches) { try { navigator.vibrate(8); } catch (e) {} }
    updateDock();
    save(q.id, value);
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(function () {
      if (state.view === v) go(v + 1);
    }, reduceMotion.matches ? 300 : ADVANCE_MS);
  }

  // --------------------------------------------- the class's results, shared

  var shared = null;
  var sharedTimer = 0;
  var sharedBusy = false;
  var sharedAt = 0;
  function sharedEvery() { return shared ? 8000 : 15000; }

  // Hosted copy: no checks while the page is hidden. Once it is shown
  // again, the next check comes when the usual interval has passed.
  // A check refused for too many requests (429) is skipped.
  function loadShared() {
    clearTimeout(sharedTimer);
    if (state.view !== N || sharedBusy || document.hidden) return;
    sharedBusy = true;
    sharedAt = Date.now();
    fetch("/api/results", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { if (r.status === 429) throw r; return r.json(); })
      .then(function (r) {
        shared = r && r.shared ? r : null;
        paintShared();
      }, function () {})
      .then(function () {
        sharedBusy = false;
        if (state.view === N) sharedTimer = setTimeout(loadShared, sharedEvery());
      });
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden || state.view !== N || sharedBusy) return;
    clearTimeout(sharedTimer);
    sharedTimer = setTimeout(loadShared, Math.max(0, sharedAt + sharedEvery() - Date.now()));
  });

  function leanRow(q) {
    var l = Trend.lean(q.yes, q.no);
    var mine = state.answers[q.id];
    return '<li class="lean-row" data-lean="' + l.kind + '" data-id="' + esc(q.id) + '">' +
      '<span class="lr-label">' + inline(q.tag || q.title) + "</span>" +
      '<span class="lr-num">' + (l.p === null ? "–" : l.p + "% yes") + "</span>" +
      Trend.barHTML() +
      '<span class="lr-mine">' + (mine ? "You said " + mine : "You skipped it") + "</span></li>";
  }

  function classListHTML() {
    var qs = shared.questions;
    var warm = qs.filter(function (q) { return q.kind === "warmup"; });
    var html = warm.length ? '<ul class="lean-list">' + warm.map(leanRow).join("") + "</ul>" : "";
    shared.groups.forEach(function (name) {
      var items = qs.filter(function (q) { return q.kind !== "warmup" && q.group === name; });
      html += '<h3 class="class-group">' + esc(name) + "</h3>" + '<ul class="lean-list">' + items.map(leanRow).join("") + "</ul>";
    });
    var loose = qs.filter(function (q) { return q.kind !== "warmup" && !q.group; });
    if (loose.length) html += '<ul class="lean-list">' + loose.map(leanRow).join("") + "</ul>";
    return html;
  }

  function paintShared() {
    var host = stage.querySelector(".view:not(.leaving) #class-results");
    if (!host) return;
    if (!shared || !Trend) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }
    if (host.hidden || !host.firstChild) {
      host.innerHTML = '<h2 class="results-title">How everyone answered</h2>' +
        '<p class="results-note">How many of the class said yes to each, grouped the way your instructor sorted them.</p>' +
        '<div class="trend"></div><div class="class-list"></div>';
      host.hidden = false;
    }
    var groups = Trend.groupsFrom(shared.questions.filter(function (q) { return q.kind !== "warmup"; }), shared.groups);
    var chart = host.querySelector(".trend");
    chart.hidden = !groups.length;
    if (groups.length) Trend.render(chart, groups, {});
    var list = host.querySelector(".class-list");
    list.innerHTML = classListHTML();
    list.querySelectorAll(".lean-row").forEach(function (row) {
      var q = shared.questions.filter(function (x) { return x.id === row.getAttribute("data-id"); })[0];
      if (q) Trend.setBar(row.querySelector(".lean-bar"), q.yes, q.no);
    });
  }

  // ----------------------------------------------------------------- events

  choicesEl.addEventListener("click", function (e) {
    var choice = e.target.closest(".choice");
    if (choice && !choice.disabled) answer(choice.getAttribute("data-value"));
  });
  stage.addEventListener("click", function (e) {
    var more = e.target.closest(".more-btn");
    if (more) {
      var open = more.getAttribute("aria-expanded") !== "true";
      more.setAttribute("aria-expanded", String(open));
      document.getElementById(more.getAttribute("aria-controls")).hidden = !open;
      more.querySelector(".more-label").textContent = open ? "Less" : "More about this";
      more.querySelector(".more-mark").textContent = open ? "−" : "+";
      return;
    }
    if (e.target.closest("[data-reset]")) { askReset(); return; }
    var jump = e.target.closest("[data-jump]");
    if (jump) go(parseInt(jump.getAttribute("data-jump"), 10));
  });
  welcomeReset.addEventListener("click", askReset);
  document.getElementById("reset-cancel").addEventListener("click", function () { resetDialog.close(); });
  resetYes.addEventListener("click", startOver);
  if (resetDialog) {
    // A tap outside the box is a Cancel.
    resetDialog.addEventListener("click", function (e) { if (e.target === resetDialog) resetDialog.close(); });
  }
  beginBtn.addEventListener("click", function () {
    var answered = answeredCount();
    go(answered === 0 ? 0 : answered === N ? N : firstUnanswered());
  });
  prevBtn.addEventListener("click", function () { go(state.view - 1); });
  nextBtn.addEventListener("click", function () { go(state.view + 1); });
  document.getElementById("home-link").addEventListener("click", function (e) {
    e.preventDefault();
    go(-1);
  });

  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if ((window.HQTheme && window.HQTheme.isOpen()) || (resetDialog && resetDialog.open)) return;
    var k = e.key.toLowerCase();
    var onQuestion = state.view >= 0 && state.view < N;
    if (onQuestion && (k === "y" || k === "n")) {
      e.preventDefault();
      answer(k === "y" ? "yes" : "no");
    } else if (k === "arrowright" && state.view < N) {
      e.preventDefault();
      go(state.view < 0 ? (answeredCount() ? firstUnanswered() : 0) : state.view + 1);
    } else if (k === "arrowleft" && state.view > -1) {
      e.preventDefault();
      go(state.view - 1);
    }
  });

  window.addEventListener("online", function () { if (state.pending.size) flush(); });

  // ------------------------------------------------------------------ start

  updateChrome();
  var initial = viewFromHash();
  if (initial !== -1) show(initial, { still: true });
  if (N) startSession().catch(function () {});
})();
