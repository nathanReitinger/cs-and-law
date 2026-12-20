/* The student page: a welcome screen, then one question per screen (the
   warm-up first, then the scenarios), then a review screen. The question's
   text scrolls; the answer dock (the question every scenario asks, Yes, No,
   Back, Skip) stays put at the bottom, under the thumb on a phone. The
   address keeps the place (#3, #done), so Back and Forward work too. */
(function () {
  "use strict";

  var boot = JSON.parse(document.getElementById("boot").textContent);
  var questions, N, FRAME, WARMUP_LABEL, WARMUP_NEXT, scenarioNo, S, lastWarmup;
  var ADVANCE_MS = 650;
  // Hosted copy: the questions can change while the page is open (see
  // "keeping up with changes" below), so everything that depends on them is
  // set here, from the boot data or from a newer list.
  function useQuestions(b) {
    questions = b.questions || [];
    N = questions.length;
    FRAME = b.frame || "Is it hacking?";
    WARMUP_LABEL = b.warmupLabel || "";
    WARMUP_NEXT = b.warmupNext || "";  // below the last warm-up: what every question after it asks
    scenarioNo = {};
    S = 0;
    lastWarmup = -1;
    questions.forEach(function (q, i) {
      if (q.kind !== "warmup") scenarioNo[q.id] = ++S;
      else lastWarmup = i;
    });
  }
  useQuestions(boot);
  var qv = boot.qv || ""; // which version of the questions this page shows

  var state = {
    answers: {},
    saved: {}, // what the server has stored, as far as this page knows
    view: -1, // -1 welcome, 0..N-1 a question, N the review screen
    preview: false,
    accepting: !!boot.accepting,
    blocked: false, // this browser isn't keeping the poll's cookies, so nothing can be saved
    pending: new Map()
  };

  // Hosted copy: the session bar (/_session/bar.js) holds this page's GET
  // requests while nobody is using it (no input for 30 minutes, or hidden
  // for 2), and stops the page once its room was emptied, its class session
  // ended, or this browser moved to another room. Saves are PUTs and POSTs,
  // which it doesn't hold, so their retries wait here.
  var bar = window.cslSession;
  function idle() { return !!(bar && bar.idle()); }
  function stopped() { return !!(bar && bar.stopped()); }
  var waiting = []; // what to do once someone is using the page again
  function whenActive(fn) {
    if (!idle()) { fn(); return; }
    if (waiting.indexOf(fn) === -1) waiting.push(fn);
  }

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
  function indexOfId(id) {
    for (var i = 0; i < N; i++) if (questions[i].id === id) return i;
    return -1;
  }

  function api(method, url, body) {
    var opts = {
      method: method,
      headers: { "Content-Type": "application/json", "X-Requested-With": "hq" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store"
    };
    // Hosted copy: a save that hangs gives up after 20 seconds and is tried
    // again. (The session bar gives GET requests 30 seconds.)
    if (method !== "GET" && typeof AbortSignal !== "undefined" && AbortSignal.timeout) opts.signal = AbortSignal.timeout(20000);
    return fetch(url, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && data.message) || res.statusText);
          err.status = res.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  // ---------------------------------------------------------------- session

  var session = null;
  var sessionTimer = 0;
  var sessionWait = 0;
  var checkedIn = false;
  function startSession() {
    clearTimeout(sessionTimer);
    session = api("POST", "/api/session").then(function (r) {
      sessionWait = 0;
      var server = r.answers || {};
      state.saved = {};
      Object.keys(server).forEach(function (id) {
        state.saved[id] = server[id];
        if (!state.pending.has(id)) state.answers[id] = server[id];
      });
      state.preview = !!r.preview;
      state.accepting = !!r.accepting;
      hideBanner("offline");
      refreshBanner();
      updateWelcome();
      updateChrome();
      if (state.view >= N) show(N, { force: true, still: true });
      // Hosted copy: the page set the participant cookie as it loaded. If
      // its first check-in still came without it, this browser isn't keeping
      // the poll's cookies.
      if (!checkedIn) {
        checkedIn = true;
        if (r.cookie === false && !boot.cookie) cookiesBlocked();
      }
      noteVersion(r.qv);
      waitChecks();
      return r;
    }, function (err) {
      showBanner("offline", "Can’t reach the site right now. Your answers will save once the connection is back.");
      session = null;
      // Hosted copy: tries again after 4 seconds, then 8, 16, and so on up
      // to a minute, and not while nobody is using the page.
      sessionWait = Math.min(60000, sessionWait ? sessionWait * 2 : 4000);
      clearTimeout(sessionTimer);
      sessionTimer = setTimeout(function () { whenActive(retrySession); }, sessionWait);
      throw err;
    });
    return session;
  }
  function retrySession() {
    if (!session && !state.blocked) startSession().catch(function () {});
  }

  // ----------------------------------------------------------------- saving
  // Hosted copy: "Saved" shows only once the server has stored every waiting
  // answer. An answer it refuses is taken back, and the status says so. A
  // save that fails is tried again after 3 seconds, then 6, 12, and so on up
  // to a minute, and not while nobody is using the page.

  var flushing = false;
  var retryTimer = 0;
  var retryWait = 0;
  var renewed = false; // a 401 got this page a new participant cookie, and no save has worked since
  var savedTimer = 0;
  var stopTimer = 0;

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
    watchStopped();
  }

  // A page whose class session ended or was emptied, or whose browser moved
  // to another room in another tab, sends nothing more: the session bar
  // shows a notice, and the save never comes back. While a save is on its
  // way, this looks every 2 seconds, and once the bar has stopped the page,
  // takes back the answers that weren't saved.
  function watchStopped() {
    clearTimeout(stopTimer);
    stopTimer = setTimeout(function () {
      if (stopped()) dropUnsaved();
      else if (flushing) watchStopped();
    }, 2000);
  }
  function dropUnsaved() {
    state.pending.forEach(function (v, id) { takeBack(id); });
    state.pending.clear();
    clearTimeout(retryTimer);
    updateChrome();
    setStatus("closed", "Not saved");
  }

  // An answer the server refused: show what it has stored instead.
  function takeBack(id) {
    if (state.saved[id]) state.answers[id] = state.saved[id];
    else delete state.answers[id];
  }

  function flush() {
    if (flushing || state.blocked || !state.pending.size) return;
    if (stopped()) {
      dropUnsaved();
      return;
    }
    if (idle()) {
      setStatus("offline", "Not saved yet");
      whenActive(flush);
      return;
    }
    flushing = true;
    clearTimeout(retryTimer);
    var refused = false;
    var ready = session || startSession();

    function step() {
      if (state.blocked) { flushing = false; return; }
      if (!state.pending.size) {
        flushing = false;
        retryWait = 0;
        if (refused) setStatus("closed", "Not saved");
        else setStatus("saved", state.preview ? "Preview, not counted" : "Saved");
        return;
      }
      var entry = state.pending.entries().next().value;
      var id = entry[0];
      var value = entry[1];
      api("PUT", "/api/answers/" + encodeURIComponent(id), { answer: value }).then(function (r) {
        renewed = false;
        if (value) state.saved[id] = value;
        else delete state.saved[id];
        if (state.pending.get(id) === value) state.pending.delete(id);
        noteServer(r);
        step();
      }, function (err) {
        if (err.status === 403) {
          // Answers are closed, so none of the waiting answers was saved.
          state.pending.forEach(function (v, qid) { takeBack(qid); });
          state.pending.clear();
          flushing = false;
          retryWait = 0;
          setAccepting(false);
          updateChrome();
          setStatus("closed", "Answers are closed");
          noteServer(err.data);
          return;
        }
        if (err.status === 404 || err.status === 400) {
          // Refused. A 404 means the question was taken out after this page
          // loaded, so the page gets the current questions.
          state.pending.delete(id);
          takeBack(id);
          refused = true;
          if (err.status === 404) {
            noteChange("A question you answered was taken out of the poll, so that answer wasn’t saved. The page now shows the current questions.");
            if (err.data && err.data.qv) noteServer(err.data);
            else checkServer();
          }
          updateChrome();
          step();
          return;
        }
        if (err.status === 401) {
          if (!renewed) {
            renewed = true;
            startSession().then(step, retryLater);
            return;
          }
          // Still no participant cookie, just after the site set one: this
          // browser isn't keeping the poll's cookies.
          flushing = false;
          cookiesBlocked();
          return;
        }
        retryLater();
      });
    }

    function retryLater() {
      flushing = false;
      if (state.blocked) return;
      retryWait = Math.min(60000, retryWait ? retryWait * 2 : 3000);
      setStatus("offline", "Not saved yet. Retrying…");
      clearTimeout(retryTimer);
      retryTimer = setTimeout(flush, retryWait);
    }

    ready.then(step, retryLater);
  }

  // Hosted copy: this browser isn't keeping the poll's cookies (Safari inside
  // the course site's frame does this, and so does a browser with cookies
  // turned off), so the server can't keep this student's answers together
  // and none can be saved. The page stops sending them, and says what to do.
  function cookiesBlocked() {
    if (state.blocked) return;
    state.blocked = true;
    clearTimeout(retryTimer);
    clearTimeout(sessionTimer);
    clearTimeout(waitTimer);
    state.pending.forEach(function (v, id) { takeBack(id); });
    state.pending.clear();
    var framed = window.self !== window.top;
    showBanner("cookies", framed
      ? "Answers can’t be saved inside this page, because the browser isn’t keeping the poll’s cookies here. " +
        '<a href="' + esc(location.href.split("#")[0]) + '" target="_blank" rel="noopener">Open the poll in its own tab</a> to answer.'
      : "Answers can’t be saved, because this browser isn’t keeping this site’s cookies. Allow cookies for this site, then reload the page.");
    setStatus("closed", "Not saved");
    updateWelcome();
    updateChrome();
    if (state.view >= N) show(N, { force: true, still: true });
  }

  // ------------------------------------------------- keeping up with changes
  // Hosted copy. The server's replies say whether answers are open and which
  // version of the questions is current. When that version isn't this
  // page's, the page fetches the current questions (/api/student) and shows
  // them in place. It also checks when someone comes back to it after a
  // while, and every 30 seconds while answers are closed or there are no
  // questions yet. These checks are GET requests, so the session bar holds
  // them while nobody is using the page.

  function noteServer(r) {
    if (!r) return;
    if (typeof r.accepting === "boolean" && r.accepting !== state.accepting) setAccepting(r.accepting);
    noteVersion(r.qv);
  }

  var askedFor = ""; // a newer version already being fetched
  function noteVersion(v) {
    if (!v || v === qv || v === askedFor) return;
    askedFor = v;
    checkServer();
  }

  function setAccepting(on) {
    state.accepting = on;
    refreshBanner();
    updateDock();
    updateWelcome();
    if (state.view >= N) show(N, { force: true, still: true });
    waitChecks();
  }

  var checking = false;
  var checkAgain = false; // asked for while a check was on its way: one more when it's back
  function checkServer() {
    if (state.blocked) return;
    if (checking) { checkAgain = true; return; }
    checking = true;
    checkAgain = false;
    api("GET", "/api/student?qv=" + encodeURIComponent(qv)).then(function (r) {
      if (r.questions && r.qv !== qv) useNewQuestions(r);
      if (!!r.preview !== state.preview) {
        state.preview = !!r.preview;
        refreshBanner();
      }
      if (typeof r.accepting === "boolean" && r.accepting !== state.accepting) setAccepting(r.accepting);
    }, function () {}).then(function () {
      checking = false;
      askedFor = "";
      if (checkAgain) checkServer();
    });
  }

  // Shows a newer list of questions. The student stays on the question they
  // were on, wherever it is now; if it was taken out, they get the one that
  // took its place.
  function useNewQuestions(r) {
    var onId = state.view >= 0 && state.view < N ? questions[state.view].id : null;
    var atEnd = state.view >= N;
    useQuestions(r);
    qv = r.qv;
    var v = -1;
    if (atEnd) {
      v = N;
    } else if (onId !== null) {
      v = indexOfId(onId);
      if (v === -1) v = Math.min(state.view, N);
    }
    if (!banners.changed) noteChange("The questions changed while this page was open. It now shows the current ones.");
    updateMeta();
    updateWelcome();
    if (v === -1) {
      updateChrome();
    } else {
      var target = location.pathname + location.search + hashFor(v);
      if (location.pathname + location.search + location.hash !== target) history.replaceState(null, "", target);
      show(v, { force: true, still: true });
    }
    if (N && !session && !state.blocked) startSession().catch(function () {});
    waitChecks();
  }

  // The line under Start, as the server writes it when the page loads.
  function updateMeta() {
    var meta = welcome.querySelector(".meta");
    if (!meta) return;
    var minutes = Math.max(1, Math.ceil((N * 12) / 60));
    meta.textContent = (N > S ? "A warm-up, then " : "") + S + " scenario" + (S !== 1 ? "s" : "") +
      " · about " + minutes + " minute" + (minutes !== 1 ? "s" : "") + " · answers save as you go";
  }

  // While answers are closed, or there are no questions yet, a check every
  // 30 seconds, so the page opens up when the instructor does. (On the last
  // screen, the results check does this.)
  var waitTimer = 0;
  function waitChecks() {
    clearTimeout(waitTimer);
    if (state.blocked || (state.accepting && N)) return;
    waitTimer = setTimeout(function () {
      if (!document.hidden && state.view !== N && !checking) checkServer();
      waitChecks();
    }, 30000);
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
    var note = state.blocked
      ? "None of your answers could be saved, because this browser isn’t keeping the poll’s cookies."
      : state.preview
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
      // Hosted copy: a view redrawn in place (still) keeps the scroll position.
      if (!still) window.scrollTo(0, 0);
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
      b.disabled = !state.accepting || state.blocked;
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
    var label = beginBtn.querySelector(".begin-label");
    // Hosted copy: the questions can come or go while the page is open.
    var arrow = beginBtn.querySelector(".arrow");
    beginBtn.disabled = !N;
    if (!N) {
      if (arrow) arrow.remove();
      label.textContent = "No questions yet";
      resumeEl.hidden = true;
      welcomeReset.hidden = true;
      return;
    }
    if (!arrow) beginBtn.insertAdjacentHTML("beforeend", '<span class="arrow" aria-hidden="true">&rarr;</span>');
    var answered = answeredCount();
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

  // Hosted copy: a page the session bar has stopped sends nothing more, and
  // a request it stops never comes back, so the dialog says nothing was
  // cleared instead of waiting.
  function notCleared() {
    resetError.hidden = false;
    resetError.textContent = "This page is out of date, so your answers weren’t cleared. Reload the page.";
    resetYes.disabled = true;
    resetYes.textContent = "Yes, start over";
  }

  function startOver() {
    clearTimeout(advanceTimer);
    if (stopped()) { notCleared(); return; }
    resetYes.disabled = true;
    resetYes.textContent = "Clearing…";
    var watch = setInterval(function () {
      if (stopped()) { clearInterval(watch); notCleared(); }
    }, 500);
    whenSaved().then(function () {
      state.pending.clear();
      clearTimeout(retryTimer);
      return (session || startSession()).then(function () { return api("DELETE", "/api/answers"); });
    }).then(function (r) {
      clearInterval(watch);
      state.answers = {};
      state.saved = {};
      noteServer(r);
      if (resetDialog && resetDialog.open) resetDialog.close();
      setStatus("", "");
      if (state.view === -1) updateChrome();
      else go(-1);
      updateWelcome();
      resumeEl.hidden = false;
      resumeEl.textContent = "Your answers are cleared. Start again whenever you’re ready.";
      beginBtn.focus({ preventScroll: true });
    }, function (err) {
      clearInterval(watch);
      if (err.status === 403) setAccepting(false);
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
  // Hosted copy: a note that the questions changed, for 15 seconds.
  var changeTimer = 0;
  function noteChange(text) {
    showBanner("changed", text);
    clearTimeout(changeTimer);
    changeTimer = setTimeout(function () { hideBanner("changed"); }, 15000);
  }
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
    if (state.blocked || stopped()) {
      setStatus("closed", "Not saved");
      return;
    }
    if (!state.accepting) {
      setStatus("closed", "Answers are closed");
      return;
    }
    var id = questions[v].id;
    state.answers[id] = value;
    if (navigator.vibrate && !canHover.matches) { try { navigator.vibrate(8); } catch (e) {} }
    updateDock();
    save(id, value);
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(function () {
      // On to the next question, unless the student moved on already, or
      // the questions changed and this one is gone.
      var at = state.view;
      if (at >= 0 && at < N && questions[at].id === id) go(at + 1);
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
  // A check refused for too many requests (429) is skipped. The session bar
  // holds the check while nobody is using the page. The reply also says
  // whether answers are open and which version of the questions is current.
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
        noteServer(r);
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

  // Hosted copy: when someone uses the page again after it sat idle, the
  // saves and check-ins that waited go out, and the page checks whether the
  // questions or the open/closed state changed meanwhile, unless a check
  // that waited is going out now anyway, or the page is on its last screen,
  // where the results check (which says the same) does it.
  if (bar) {
    bar.onActive(function () {
      var list = waiting;
      waiting = [];
      list.forEach(function (fn) { fn(); });
      if (!checking && state.view !== N) checkServer();
    });
  }

  // ------------------------------------------------------------------ start

  updateChrome();
  var initial = viewFromHash();
  if (initial !== -1) show(initial, { still: true });
  if (N) startSession().catch(function () {});
  waitChecks();
})();
