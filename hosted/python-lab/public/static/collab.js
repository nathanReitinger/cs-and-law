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
   at most once a second, stops while the tab is hidden or the server
   has said no for good, and slows down on a page where nothing has
   changed for ten minutes. See README.md for the full list of changes.
   ------------------------------------------------------------------ */

window.Collab = (function () {
  "use strict";

  var TYPING_FLUSH = 1000;   // ms after a keystroke before sending
  var IDLE_POLL = 2000;      // ms between checks when nobody is typing
  var SNAPSHOT_EVERY = 120;  // edits, before we collapse the log
  var GIVE_UP_AFTER = 4;     // failed requests before we say so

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

  function create(options) {
    var editor = options.editor;
    var url = options.url;
    var detached = !!options.detached;      // sync, but leave the editor alone
    var onStatus = options.onStatus || function () {};
    var onPeople = options.onPeople || function () {};

    var L = window.Ylab;
    if (!L || !url) {
      onStatus("offline");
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
      binding = new L.CodemirrorBinding(text, editor);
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

    function halt() {
      stopped = true;
      if (beatTimer) window.clearTimeout(beatTimer);
      if (flushTimer) window.clearTimeout(flushTimer);
      beatTimer = flushTimer = null;
      onStatus("offline");
    }

    // The steady heartbeat. This is what makes the page update itself: it
    // runs whether or not anybody is typing, so a change somebody else made
    // turns up within two seconds. Typing sends sooner, and each request
    // also brings back what others typed, so the next beat waits again.
    function schedule(wait) {
      if (beatTimer) window.clearTimeout(beatTimer);
      beatTimer = null;
      if (stopped || document.hidden) return;   // visibilitychange starts it again
      if (wait === IDLE_POLL) {
        var quiet = Date.now() - lastActive;
        for (var i = 0; i < QUIET.length; i++) {
          if (quiet >= QUIET[i][0]) { wait = QUIET[i][1]; break; }
        }
      }
      beatTimer = window.setTimeout(function () {
        beatTimer = null;
        if (!document.hidden) exchange();
      }, wait);
    }

    function post(body) {
      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    }

    async function exchange() {
      if (stopped || sending) return;
      sending = true;

      // everything typed since the last call goes in one update
      var mine = outbox.length ? L.Y.mergeUpdates(outbox) : null;
      var pending = outbox;
      outbox = [];

      var body = { since: seq, me: me };
      if (mine) body.update = b64encode(mine);
      if (gen !== null) body.gen = gen;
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
            if (!(await collapse())) halt();
          } else if (FINAL.indexOf(res.status) >= 0) {
            halt();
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
        // put the edits back so nothing is lost while we are offline
        outbox = pending.concat(outbox);
        failures += 1;
        if (failures >= GIVE_UP_AFTER) {
          // This copy does not bind the editor to an empty document here,
          // which would blank it; the page keeps its text and keeps trying.
          onStatus("offline");
          next = RETRY_POLL;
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

    // Typing in the last moment before the tab closes still gets there.
    window.addEventListener("pagehide", function () {
      if (stopped || !outbox.length) return;
      var body = { since: seq, me: me, update: b64encode(L.Y.mergeUpdates(outbox)) };
      if (gen !== null) body.gen = gen;
      try {
        navigator.sendBeacon(url, new Blob([JSON.stringify(body)], { type: "application/json" }));
      } catch (ignored) {}
    });

    exchange();

    return {
      text: function () { return text.toString(); },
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
