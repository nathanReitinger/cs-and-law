/* ------------------------------------------------------------------
   Live editing, over ordinary HTTP.

   One request does both halves of the job: here is what I just typed,
   now give me everything I have not seen yet. A keystroke and a
   catch-up are the same call, which is the whole point - there is no
   separate "listen" channel that can quietly stop working and leave
   somebody pressing refresh.

   The document itself lives in Yjs. When two people type in the same
   line at the same moment it merges their edits into one answer both
   of them arrive at, so the server never has to referee.

   Hosted copy: every request counts against a daily quota, so this
   checks in every 2 seconds instead of every half second, sends typing
   at most once a second, stops while the tab is hidden, while nobody
   has used the page for 30 minutes, or once the server has said no for
   good, and slows down on a page where nothing has changed for ten
   minutes. A request that gets no answer in 25 seconds counts as
   failed. See README.md for the full list of changes.
   ------------------------------------------------------------------ */

window.Collab = (function () {
  "use strict";

  var TYPING_FLUSH = 1000;   // ms after a keystroke before sending
  var IDLE_POLL = 2000;      // ms between checks when nobody is typing
  var SNAPSHOT_EVERY = 120;  // edits, before we collapse the log
  var GIVE_UP_AFTER = 4;     // failed requests before we say so
  var TIMEOUT = 25000;       // ms before a request with no answer counts as failed

  var SEED_POLL = 500;       // ms between checks while a groupmate's copy is on its way
  var RETRY_POLL = 10000;    // ms between tries once GIVE_UP_AFTER requests have failed
  var BUSY_POLL = 5000;      // ms to wait after the server said "too many requests"
  var QUIET = [              // nothing changed for [0] ms: check every [1] ms
    [60 * 60 * 1000, 60000],
    [10 * 60 * 1000, 10000]
  ];
  // Answers that asking again will not change: the session or the group is
  // gone, the assignment was reset, or the document is full.
  var FINAL = [400, 401, 403, 404, 405, 409, 410, 413];

  function b64encode(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return window.btoa(out);
  }

  function b64decode(text) {
    var raw = window.atob(text);
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  // FNV-1a. The same text always gives the same number.
  function hash(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h || 1;
  }

  /* Hosted copy: when CodeMirror could not be loaded, the page edits in a
     plain <textarea> instead (see runner.js). This keeps that box and the
     shared document in step, as the CodeMirror binding does: what others
     type is put into the box, and what is typed in the box (or put there
     by the page, such as "Start this one over") goes into the document as
     the smallest edit that turns the old text into the new. */
  function bindPlain(text, editor) {
    var box = editor.textarea;
    var self = {};
    var applying = false;   // the box is being set from the document

    function isHigh(c) { return c >= 0xd800 && c <= 0xdbff; }
    function isLow(c) { return c >= 0xdc00 && c <= 0xdfff; }

    // where a position in the old text is after a change by someone else
    function shift(pos, delta) {
      var at = 0;
      for (var i = 0; i < delta.length; i++) {
        var op = delta[i];
        if (op.retain) {
          at += op.retain;
        } else if (op.insert) {
          var n = typeof op.insert === "string" ? op.insert.length : 1;
          if (at < pos) pos += n;
          at += n;
        } else if (op.delete) {
          if (at < pos) pos -= Math.min(op.delete, pos - at);
        }
      }
      return pos;
    }

    function fromDoc(event) {
      var value = text.toString();
      if (box.value === value) return;
      var start = box.selectionStart;
      var end = box.selectionEnd;
      if (event && event.delta) {
        start = shift(start, event.delta);
        end = shift(end, event.delta);
      }
      var focused = document.activeElement === box;
      applying = true;
      try {
        editor.setValue(value, event ? "y-codemirror" : "setValue");
      } finally {
        applying = false;
      }
      if (focused) box.setSelectionRange(start, end);
    }

    function observer(event, transaction) {
      if (transaction.origin !== self) fromDoc(event);
    }

    // every change to the box: typing, and the page's own setValue
    function onChange() {
      if (!applying) onInput();
    }

    function onInput() {
      var before = text.toString();
      var after = box.value;
      if (before === after) return;
      var start = 0;
      var max = Math.min(before.length, after.length);
      while (start < max && before.charCodeAt(start) === after.charCodeAt(start)) start++;
      if (start > 0 && isHigh(before.charCodeAt(start - 1))) start--;   // never split a character
      var endB = before.length;
      var endA = after.length;
      while (endB > start && endA > start && before.charCodeAt(endB - 1) === after.charCodeAt(endA - 1)) {
        endB--;
        endA--;
      }
      if (endB < before.length && isLow(before.charCodeAt(endB))) { endB++; endA++; }
      text.doc.transact(function () {
        if (endB > start) text.delete(start, endB - start);
        if (endA > start) text.insert(start, after.slice(start, endA));
      }, self);
    }

    text.observe(observer);
    editor.on("change", onChange);
    fromDoc(null);
    self.destroy = function () {
      text.unobserve(observer);
      editor.off("change", onChange);
    };
    return self;
  }

  function create(options) {
    var editor = options.editor;
    var url = options.url;
    var detached = !!options.detached;      // sync, but leave the editor alone
    var group = options.group || null;      // hosted copy: the group this page belongs to
    var onStatus = options.onStatus || function () {};
    var onPeople = options.onPeople || function () {};
    var session = window.cslSession || null; // the session bar (/_session/bar.js)

    var L = window.Ylab;
    if (!L || !url) {
      onStatus("stopped", { error: "Live editing could not start: its script did not load." });
      return null;
    }

    var doc = new L.Y.Doc();
    var text = doc.getText("code");
    var binding = null;
    var seq = 0;
    var gen = null;            // which version of the assignment this document belongs to
    var outbox = [];
    var sending = false;
    var stopped = false;
    var paused = false;        // nobody has used the page for a while: no check-ins
    var failures = 0;
    var started = false;
    var heard = false;         // has the server sent any edits yet
    var compacted = false;     // the last answer was "full", and the whole document went in
    var sinceSnapshot = 0;
    var flushTimer = null;
    var beatTimer = null;
    var lastActive = Date.now();
    var loaded = editor.getValue();   // what the page arrived with
    var me = String(Math.random()).slice(2) + String(Date.now()).slice(-4);

    /* Our own edits queue up. Edits arriving from the server are applied
       with origin "remote", so this does not send them straight back. */
    doc.on("update", function (update, origin) {
      if (origin === "remote") return;
      outbox.push(update);
      lastActive = Date.now();
      soon();
    });

    function soon() {
      if (flushTimer || stopped) return;
      flushTimer = window.setTimeout(function () {
        flushTimer = null;
        exchange();
      }, TYPING_FLUSH);
    }

    function merge(updates) {
      if (!updates || !updates.length) return;
      heard = true;
      lastActive = Date.now();
      for (var i = 0; i < updates.length; i++) {
        try {
          L.Y.applyUpdate(doc, b64decode(updates[i]), "remote");
        } catch (ignored) {}
      }
    }

    function attach() {
      if (detached || binding) return;
      // The binding puts the shared text in the editor. Anything typed
      // here while waiting for it goes back on top.
      var typed = editor.getValue();
      binding = editor.plain ? bindPlain(text, editor) : new L.CodemirrorBinding(text, editor);
      if (typed !== loaded && typed !== text.toString()) {
        doc.transact(function () {
          text.delete(0, text.length);
          text.insert(0, typed);
        });
      }
    }

    // Put the starter text in. Every page that does this with the same text
    // makes the same edit, so if two of them do it, the text appears once.
    function seed() {
      var value = editor.getValue();
      var first = new L.Y.Doc();
      first.clientID = hash(value);
      first.getText("code").insert(0, value);
      var update = L.Y.encodeStateAsUpdate(first);
      first.destroy();
      if (value) {
        L.Y.applyUpdate(doc, update);   // goes out through doc.on("update")
      } else {
        outbox.push(update);            // an empty starter still tells the others it is there
        soon();
      }
    }

    // The server said no for good. `why` is { status, error } from its answer.
    function halt(why) {
      stopped = true;
      if (beatTimer) window.clearTimeout(beatTimer);
      if (flushTimer) window.clearTimeout(flushTimer);
      beatTimer = flushTimer = null;
      onStatus("stopped", why || {});
    }

    // How long to wait between check-ins on a page where nothing is happening.
    function quietWait() {
      var quiet = Date.now() - lastActive;
      for (var i = 0; i < QUIET.length; i++) {
        if (quiet >= QUIET[i][0]) return QUIET[i][1];
      }
      return IDLE_POLL;
    }

    // The steady heartbeat. This is what makes the page update itself: it
    // runs whether or not anybody is typing, so a change somebody else made
    // turns up within two seconds. Typing sends sooner, and each request
    // also brings back what others typed, so the next beat waits again.
    function schedule(wait) {
      if (beatTimer) window.clearTimeout(beatTimer);
      beatTimer = null;
      if (stopped || document.hidden) return;   // visibilitychange starts it again
      if (wait === IDLE_POLL) wait = quietWait();
      beatTimer = window.setTimeout(function () {
        beatTimer = null;
        if (document.hidden) return;
        // Hosted copy: nobody has touched the page for 30 minutes (the
        // session bar decides). Skip the check-ins until someone is back.
        if (session && session.idle()) {
          paused = true;
          onStatus("paused");
          return;
        }
        exchange();
      }, wait);
    }

    function post(body) {
      var init = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      };
      // No answer within TIMEOUT counts as a failed request (by hand where
      // the browser has no AbortSignal.timeout).
      if (window.AbortSignal && AbortSignal.timeout) {
        init.signal = AbortSignal.timeout(TIMEOUT);
      } else if (window.AbortController) {
        var controller = new AbortController();
        window.setTimeout(function () { controller.abort(); }, TIMEOUT);
        init.signal = controller.signal;
      }
      return fetch(url, init);
    }

    async function exchange() {
      if (stopped || sending) return;
      sending = true;
      paused = false;

      // everything typed since the last call goes in one update
      var mine = outbox.length ? L.Y.mergeUpdates(outbox) : null;
      var pending = outbox;
      outbox = [];

      var body = { since: seq, me: me };
      if (mine) body.update = b64encode(mine);
      if (gen !== null) body.gen = gen;
      if (group !== null) body.group = group;
      // Until this page has the document, ask whether it should put the
      // starter in. Asking again is safe; one page at a time is told yes.
      if (!started) body.ask_seed = true;

      var next = IDLE_POLL;
      var ok = false;
      try {
        var res = await post(body);
        if (!res.ok) {
          var problem = null;
          try { problem = await res.json(); } catch (ignored) {}
          outbox = pending.concat(outbox);
          pending = [];
          if (res.status === 429) {
            next = BUSY_POLL;        // skip this round; nothing is lost
          } else if (res.status === 413 && problem && problem.full && !compacted) {
            // the server's list of edits is full: hand it the whole
            // document in their place, then carry on (once; full again
            // straight after means there is no room left)
            compacted = true;
            if (!(await collapse())) halt({ status: 413, error: problem.error });
          } else if (FINAL.indexOf(res.status) >= 0) {
            halt({ status: res.status, error: problem && problem.error });
          } else {
            throw new Error("HTTP " + res.status);
          }
          return;
        }
        var data = await res.json();

        ok = true;
        failures = 0;
        if (mine) compacted = false;
        if (typeof data.gen === "number") gen = data.gen;
        seq = data.seq;
        merge(data.updates);
        sinceSnapshot += (data.updates ? data.updates.length : 0) + (mine ? 1 : 0);

        // The server restarted before it wrote our latest edits down.
        // Send everything; whatever it already has is ignored.
        if (data.resend && started) outbox.push(L.Y.encodeStateAsUpdate(doc));

        if (!started) {
          // Exactly one person is told to put the starter text in. Everyone
          // else waits for it, rather than pushing their own copy over it.
          if (data.seed && text.length === 0) {
            seed();
            started = true;
            attach();
          } else if (heard || text.length > 0) {
            started = true;
            attach();
          } else {
            next = SEED_POLL;
          }
        }

        onStatus("live");
        onPeople({ here: data.here || 1 });

        if (sinceSnapshot > SNAPSHOT_EVERY) {
          sinceSnapshot = 0;
          collapse();
        }
      } catch (err) {
        // No answer, a timeout, or a server error. Put the edits back so
        // nothing is lost while we are offline.
        outbox = pending.concat(outbox);
        failures += 1;
        if (failures >= GIVE_UP_AFTER) {
          // This copy does not bind the editor to an empty document here,
          // which would blank it; the page keeps its text and keeps trying,
          // no more often than a quiet page checks in.
          onStatus("offline");
          next = Math.max(RETRY_POLL, quietWait());
        } else {
          onStatus("reconnecting");
        }
      } finally {
        sending = false;
        if (!stopped) {
          if (ok && outbox.length) soon();   // typed while that request was out
          schedule(next);
        }
      }
    }

    async function collapse() {
      // hand over the whole document so the server can throw away its
      // list of individual keystrokes. "since" says which edits it covers.
      var body = { whole: b64encode(L.Y.encodeStateAsUpdate(doc)), since: seq };
      if (gen !== null) body.gen = gen;
      if (group !== null) body.group = group;
      try {
        var res = await post(body);
        return res.ok;
      } catch (ignored) {
        return false;
      }
    }

    // Catch up as soon as the tab is looked at again.
    document.addEventListener("visibilitychange", function () {
      if (document.hidden || stopped) return;
      lastActive = Date.now();
      exchange();
    });

    // Someone at the keyboard of a page that had gone quiet: back to every 2 seconds.
    function wake() {
      var wasQuiet = Date.now() - lastActive >= QUIET[QUIET.length - 1][0];
      lastActive = Date.now();
      if (wasQuiet && !stopped) exchange();
    }
    document.addEventListener("keydown", wake, true);
    document.addEventListener("pointerdown", wake, true);

    // Hosted copy: someone is back after the session bar called the page
    // idle. Catch up at once.
    if (session && session.onActive) {
      session.onActive(function () {
        if (stopped || !paused) return;
        lastActive = Date.now();
        exchange();
      });
    }

    // Typing in the last moment before the tab closes still gets there.
    window.addEventListener("pagehide", function () {
      if (stopped || !outbox.length) return;
      var body = { since: seq, me: me, update: b64encode(L.Y.mergeUpdates(outbox)) };
      if (gen !== null) body.gen = gen;
      if (group !== null) body.group = group;
      try {
        navigator.sendBeacon(url, new Blob([JSON.stringify(body)], { type: "application/json" }));
      } catch (ignored) {}
    });

    exchange();

    return {
      text: function () { return text.toString(); },
      gen: function () { return gen; },
      stopped: function () { return stopped; },
      replaceAll: function (next) {
        doc.transact(function () {
          text.delete(0, text.length);
          text.insert(0, next);
        });
        exchange();          // push it now rather than on the next beat
      },
      stop: function () {
        stopped = true;
        if (beatTimer) window.clearTimeout(beatTimer);
        if (flushTimer) window.clearTimeout(flushTimer);
        if (binding) binding.destroy();
      }
    };
  }

  return { create: create };
})();
