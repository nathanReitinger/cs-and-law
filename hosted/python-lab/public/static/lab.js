/* ------------------------------------------------------------------
   Student lab: the shared engine, plus autosave and the task starter.
   ------------------------------------------------------------------ */

(function () {
  "use strict";

  var cfg = window.LAB || {};
  var session = window.cslSession || null;   // hosted copy: the session bar (/_session/bar.js)
  var saveEl = document.getElementById("save-state");
  var noteEl = document.getElementById("lab-note");
  var restoreEl = document.getElementById("restore");

  var lastSaved = document.getElementById("code").value;
  var saveTimer = null;
  var ownEdit = false;   // hosted copy: a save for this page's own typing is due
  var ownTyping = false; // hosted copy: this page typed something the server has not confirmed
  var collab = null;     // live editing, set up at the bottom

  function markState(text, state) {
    saveEl.textContent = text;
    saveEl.setAttribute("data-state", state);
  }

  // Hosted copy: one line under the bar for what went wrong with saving
  // ("save") and with live editing ("sync").
  var notes = {};
  function note(kind, text) {
    notes[kind] = text;
    if (!noteEl) return;
    var parts = [notes.save, notes.sync].filter(Boolean);
    noteEl.textContent = parts.join(" ");
    noteEl.hidden = parts.length === 0;
  }

  function pageStopped() {
    return !!(session && session.stopped());
  }

  /* ---- hosted copy: a copy in this browser until the server has it ----
     While the editor holds this page's own typing that the server has not
     confirmed, the page keeps the editor's code in localStorage under a key
     of its own: per room, group, assignment and page. A groupmate's edits
     alone are not kept: their own page keeps and saves them. The copy is
     removed once the server confirms the code. A page that is out of date
     because the public copy was emptied keeps its code when it closes,
     saved or not.
     When a page opens, copies left by earlier pages of the same assignment
     that differ from the code the server sent are offered back, newest
     first, but only while the server's code is still what it was when the
     copy was made (the copy of a page the public copy was emptied under is
     offered either way). Once the server's code has changed, the copy's
     typing has most likely reached the server already (a save, the beacon,
     or live editing) and the group gone on from there, and putting it back
     would undo their later work, or an answer the instructor wiped. */
  function keyPart(value) {
    return encodeURIComponent(String(value));
  }
  var KEEP_ALL = "lab.unsaved|";
  var KEEP_HERE = KEEP_ALL + keyPart(cfg.room || "public") + "|" + keyPart(cfg.group) + "|" + keyPart(cfg.taskId) + "|";
  var KEEP = KEEP_HERE + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  var KEEP_DAYS = 365;   // a copy nobody came back for is dropped after this, as sessions are
  var offers = [];       // copies from earlier pages, newest first, while the page offers them back
  var keepTimer = null;

  // FNV-1a, to notice that the server's code changed without storing it twice.
  function fingerprint(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  }

  // emptied: keep the code whatever it holds (the public copy was emptied
  // after this page was opened, so the server's copy is gone)
  function remember(emptied) {
    clearTimeout(keepTimer);
    keepTimer = null;
    var code = runner.editor.getValue();
    if (!emptied && (code === lastSaved || !ownTyping)) return forget();
    try {
      // base: what the server had then, as far as this page knew
      localStorage.setItem(KEEP, JSON.stringify({
        code: code, at: Date.now(), base: fingerprint(lastSaved), emptied: !!emptied
      }));
    } catch (ignored) { /* private browsing or full: the server copy is all there is */ }
  }

  function forget() {
    try { localStorage.removeItem(KEEP); } catch (ignored) {}
  }

  function rememberSoon() {
    clearTimeout(keepTimer);
    keepTimer = setTimeout(remember, 300);
  }

  function readCopy(k) {
    try {
      var copy = JSON.parse(localStorage.getItem(k));
      return copy && typeof copy.code === "string" ? copy : null;
    } catch (ignored) {
      return null;
    }
  }

  // Copies earlier pages of this assignment left behind, newest first. A
  // copy of the code the server sent is removed, and so is a copy made when
  // the server had other code than it has now (see above). Any copy, of any
  // assignment, that nobody came back for in KEEP_DAYS is removed too.
  function earlierCopies() {
    var found = [];
    try {
      var cutoff = Date.now() - KEEP_DAYS * 24 * 3600 * 1000;
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      keys.forEach(function (k) {
        if (!k || k.indexOf(KEEP_ALL) !== 0 || k === KEEP) return;
        var copy = readCopy(k);
        if (!copy || !(copy.at > cutoff)) return localStorage.removeItem(k);
        if (k.indexOf(KEEP_HERE) !== 0) return;   // another room, group or assignment
        if (copy.code === lastSaved) return localStorage.removeItem(k);
        if (!copy.emptied && typeof copy.base === "number" && copy.base !== fingerprint(lastSaved)) {
          return localStorage.removeItem(k);
        }
        copy.key = k;
        found.push(copy);
      });
    } catch (ignored) {}
    found.sort(function (a, b) { return b.at - a.at; });
    return found;
  }

  function when(ms) {
    try {
      return new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    } catch (ignored) {
      return new Date(ms).toLocaleString();
    }
  }

  // Shows the newest copy still on offer, or hides the offer.
  function showOffer() {
    if (!restoreEl) return;
    var copy = offers[0];
    if (!copy) {
      restoreEl.hidden = true;
      return;
    }
    // only a copy kept when the public copy was emptied is offered after that
    var changed = typeof copy.base === "number" && copy.base !== fingerprint(lastSaved);
    document.getElementById("restore-text").textContent =
      "This browser kept a copy of this assignment's code" +
      (typeof copy.at === "number" ? " from " + when(copy.at) : "") +
      " that differs from the saved code." +
      (changed ? " The saved code has changed since then; putting the copy back replaces it." : "");
    restoreEl.hidden = false;
  }

  // The copy on offer was put back, discarded, or is in the editor already:
  // it is removed, and the next one (if any) is offered.
  function dropOffer() {
    var copy = offers.shift();
    if (copy) {
      try { localStorage.removeItem(copy.key); } catch (ignored) {}
    }
    showOffer();
  }

  // This page saved a groupmate's edits while copies were on offer: copies
  // made before that are removed, as they would be when a page opens (see
  // above). After its own typing is saved, the offer stays, with the warning.
  function recheckOffers() {
    if (!offers.length) return;
    offers = offers.filter(function (copy) {
      if (copy.emptied || typeof copy.base !== "number" || copy.base === fingerprint(lastSaved)) return true;
      try { localStorage.removeItem(copy.key); } catch (ignored) {}
      return false;
    });
    showOffer();
  }

  /* ---- autosave ----
     Hosted copy:
     - One save at a time; a save asked for while one is on its way goes next.
     - An answer that trying again cannot change (the group, the assignment
       or the session is gone, the assignment was reset, the lab is full)
       stops autosave, and the line under the bar says why.
     - No answer within 25 seconds, no connection, "too many requests", or a
       server error: tried again after 5 seconds, then 10, 20, 40, and every
       60, but not while the tab is hidden or nobody has used the page for
       30 minutes. Then it tries again as soon as someone is back. */
  var SAVE_TIMEOUT = 25000;
  var RETRY_FIRST = 5000;
  var RETRY_MOST = 60000;
  var REASONS = {
    400: "The server could not read the save.",
    404: "The server does not know this assignment.",
    413: "The code is too large to save."
  };

  var inFlight = null;   // the save on its way, a promise
  var again = false;     // a save was asked for while it was on its way
  var retryTimer = null;
  var retryWait = 0;     // the last wait before a retry; 0 when the last save worked
  var retryDue = false;  // a retry is waiting for someone to come back to the page
  var halted = "";       // why autosave stopped for good

  function idleNow() {
    return document.hidden || !!(session && session.idle());
  }

  function saveBody(code) {
    var body = { code: code, task_id: cfg.taskId, group: cfg.group };
    var gen = collab ? collab.gen() : null;
    if (typeof gen === "number") body.gen = gen;   // the server refuses code from before a wipe
    return body;
  }

  // A signal that ends a request after ms (by hand where the browser has no
  // AbortSignal.timeout).
  function timeoutSignal(ms) {
    if (window.AbortSignal && AbortSignal.timeout) return AbortSignal.timeout(ms);
    if (!window.AbortController) return undefined;
    var controller = new AbortController();
    setTimeout(function () { controller.abort(); }, ms);
    return controller.signal;
  }

  // "ok", "retry", or { reason } when trying again cannot help.
  async function send(code) {
    var init = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(saveBody(code)),
      signal: timeoutSignal(SAVE_TIMEOUT)
    };
    var res;
    try {
      res = await fetch(cfg.saveUrl, init);
    } catch (err) {
      return "retry";
    }
    if (res.ok) {
      // Only the server's own answer counts as saved, not a page from
      // something in between, such as a network's sign-in page.
      var answer = null;
      try { answer = await res.json(); } catch (ignored) {}
      return answer && answer.ok === true ? "ok" : "retry";
    }
    if (res.status < 400 || res.status >= 500 || res.status === 408 || res.status === 429) return "retry";
    var problem = null;
    try { problem = await res.json(); } catch (ignored) {}
    return {
      reason: (problem && problem.error) || REASONS[res.status] || "The server answered " + res.status + "."
    };
  }

  function clearRetry() {
    clearTimeout(retryTimer);
    retryTimer = null;
    retryDue = false;
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryWait = retryWait ? Math.min(retryWait * 2, RETRY_MOST) : RETRY_FIRST;
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (idleNow()) {
        retryDue = true;   // comeBack() tries when someone is here
        return;
      }
      save();
    }, retryWait);
  }

  // The tab is shown again, or someone is back after the page went idle.
  function comeBack() {
    if (halted || !(retryTimer || retryDue)) return;
    clearRetry();
    save();
  }

  function stopSaving(reason) {
    halted = reason;
    clearRetry();
    clearTimeout(saveTimer);
    markState("not saved", "unsaved");
    note("save", "Not saved. " + reason + " Copy what you want to keep before you reload.");
  }

  async function saveOnce() {
    var code = runner.editor.getValue();
    if (code === lastSaved) {
      ownTyping = false;
      markState("saved", "saved");
      forget();
      return;
    }
    var typed = ownTyping;   // this save holds typing from this page
    remember();
    var outcome = await send(code);
    if (outcome === "ok") {
      lastSaved = code;
      retryWait = 0;
      clearRetry();
      // the page's own typing changed the saved code: a copy on offer stays,
      // now with the warning; a groupmate's edits alone withdraw it
      if (typed) showOffer(); else recheckOffers();
      if (runner.editor.getValue() === code) {
        ownTyping = false;
        markState("saved", "saved");
        forget();
      } else {
        remember();   // the kept copy's base is now this save
      }
    } else if (outcome === "retry") {
      markState("not saved, will retry", "unsaved");
      scheduleRetry();
    } else {
      stopSaving(outcome.reason);
    }
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = null;
    ownEdit = false;
    if (halted || pageStopped()) return Promise.resolve();
    if (inFlight) {
      again = true;
      return inFlight;
    }
    inFlight = saveOnce().then(function () {
      inFlight = null;
      // a retry already waiting takes the newest code with it
      if (again && !retryTimer && !retryDue) {
        again = false;
        return save();
      }
      again = false;
    });
    return inFlight;
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) comeBack();
  });
  if (session && session.onActive) session.onActive(comeBack);

  var runner = Runner.create({
    textarea: document.getElementById("code"),
    terminal: document.getElementById("terminal"),
    runButton: document.getElementById("run"),
    clearButton: document.getElementById("clear"),
    statusEl: document.getElementById("status"),
    // Get the code onto the server before anything can hang the tab. The
    // request is already in flight even if the code below never yields.
    beforeRun: function () {
      save();
    },
    afterRun: function () {
      runner.editor.focus();
    },
    // called from Python by celebrate()
    onSolved: function (message) {
      var card = document.getElementById("solved");
      if (!card) return;
      if (message) document.getElementById("solved-text").textContent = message;
      card.hidden = false;
    },
    onReady: function () {
      shell.greet();
    }
  });

  var shell = Workspace(runner);

  runner.editor.on("change", function (cm, change) {
    // Hosted copy: typing in this page, not a groupmate's edit
    // ("y-codemirror") or live editing filling the editor as it connects
    // ("setValue"; the page's own buttons that replace the code set
    // ownTyping themselves).
    var origin = change && change.origin;
    if (origin !== "y-codemirror" && origin !== "setValue") ownTyping = true;
    // The editor now holds the copy on offer (put back, or live editing
    // brought it), so it is offered no more. Put back, it is this page's
    // own typing, kept until the server has it.
    if (offers.length && runner.editor.getValue() === offers[0].code) {
      remember();
      dropOffer();
    } else {
      rememberSoon();
    }
    if (halted || pageStopped()) {
      markState("not saved", "unsaved");
      return;
    }
    markState("unsaved", "unsaved");
    // Hosted copy: an edit that arrived from a groupmate is saved by their
    // page as well, so this page waits until those have stopped for 5
    // seconds. Its own typing still saves after 0.9 seconds.
    if (change && change.origin === "y-codemirror") {
      if (ownEdit) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 5000);
      return;
    }
    ownEdit = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 900);
  });

  var starterBtn = document.getElementById("load-starter");
  if (starterBtn && cfg.starter) {
    starterBtn.addEventListener("click", function () {
      if (runner.editor.getValue().trim() &&
          !window.confirm("Replace what's in the editor with the task's starter code?")) {
        return;
      }
      ownTyping = true;
      runner.setCode(cfg.starter);
      runner.editor.focus();
    });
  }

  window.addEventListener("beforeunload", function () {
    var code = runner.editor.getValue();
    if (code === lastSaved) return;
    remember();          // hosted copy: kept here in case the beacon does not arrive
    if (halted || pageStopped()) return;
    try {
      navigator.sendBeacon(
        cfg.saveUrl,
        new Blob([JSON.stringify(saveBody(code))], { type: "application/json" })
      );
    } catch (ignored) { /* nothing more we can do on the way out */ }
  });
  window.addEventListener("pagehide", function () {
    // Hosted copy: a page the session bar stopped because the public copy was
    // emptied keeps what it shows, saved or not, so it can be offered back on
    // this group's page once they have joined again. (After this browser moved
    // to another room, that room still has what was saved; a deleted class
    // session has no page to offer it on.)
    if (session && session.stopped() === "reset") remember(true);
    else if (runner.editor.getValue() !== lastSaved) remember();
  });

  // Switching assignments must not lose the last second of typing, so the
  // save goes out before the browser follows the link. Hosted copy: it waits
  // at most 4 seconds for the answer; the code is kept in this browser until
  // the server has it, and the beacon on the way out sends it too.
  document.querySelectorAll(".tab[data-tab]").forEach(function (tab) {
    tab.addEventListener("click", function (e) {
      if (halted || pageStopped()) return;   // nothing more can be saved from this page
      if (runner.editor.getValue() === lastSaved) return;
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;   // a new tab or window: this page stays
      e.preventDefault();
      var go = function () { window.location.href = tab.href; };
      Promise.race([save(), new Promise(function (done) { setTimeout(done, 4000); })]).then(go, go);
    });
  });

  // So the front page's rejoin dropdown opens on this group next time.
  try { localStorage.setItem("lab.group", cfg.group); } catch (ignored) {}

  var solvedClose = document.getElementById("solved-close");
  if (solvedClose) {
    solvedClose.addEventListener("click", function () {
      document.getElementById("solved").hidden = true;
    });
  }

  // a fresh run starts from a clean slate
  runner.editor.on("change", function () {
    var card = document.getElementById("solved");
    if (card) card.hidden = true;
  });

  // ---- hosted copy: offer back code a reload would otherwise have lost ----
  if (restoreEl) {
    document.getElementById("restore-yes").addEventListener("click", function () {
      var copy = offers[0];
      if (!copy) return;
      ownTyping = true;
      runner.setCode(copy.code);   // saved like any other edit
      remember();                  // and kept by this page until it is
      if (offers[0] === copy) dropOffer();
      runner.editor.focus();
    });
    document.getElementById("restore-no").addEventListener("click", function () {
      dropOffer();
    });
  }
  offers = earlierCopies();
  showOffer();

  // ---- live editing -------------------------------------------------
  var here = document.getElementById("here");

  function showPeople(state) {
    if (!here) return;
    var count = (state && state.here) || 1;
    if (count < 2) { here.hidden = true; return; }
    here.hidden = false;
    here.textContent = count + " of you editing this together";
  }

  function showStatus(state, why) {
    if (!here) return;
    here.classList.remove("here-live", "here-reconnecting", "here-offline", "here-paused", "here-stopped");
    here.classList.add("here-" + state);
    // Silence was the old bug: when sync stopped working the page said
    // nothing, and the only clue was having to refresh to see anybody.
    if (state === "reconnecting") {
      here.hidden = false;
      here.textContent = "reconnecting\u2026";
    } else if (state === "offline") {
      here.hidden = false;
      here.textContent = "not syncing, still trying";
    } else if (state === "paused") {
      here.hidden = false;
      here.textContent = "paused after 30 minutes without activity";
    } else if (state === "stopped") {
      here.hidden = false;
      here.textContent = "not syncing";
      var reason = why && why.status === 404 ? "This assignment no longer exists." :
        (why && why.error) || "The server stopped accepting this page's edits.";
      note("sync", "Live editing stopped. " + reason);
    }
  }

  // A page opened when the room had no assignments has no live document.
  collab = cfg.taskId !== null && window.Collab ? window.Collab.create({
    editor: runner.editor,
    url: "/api/doc/" + cfg.taskId,
    group: cfg.group,
    onPeople: showPeople,
    onStatus: showStatus
  }) : null;

  runner.editor.focus();
  runner.boot();
})();
