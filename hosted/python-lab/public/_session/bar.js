// The class-session bar shared by the course's hosted apps (see ../../rooms.js). The worker
// puts this script in the <head> of every page, with the room's details in data-* attributes.
//
// It does two things.
//
// 1. It guards the requests the page sends to its own site (fetch, navigator.sendBeacon, and
//    forms that post):
//    - Each one says which room the page was opened in, and that room's generation (when the
//      room was created): an X-Room header, or __room=<code>.<generation> in the address of a
//      beacon or a posted form. If this browser has since moved to another room in another
//      tab, or the room was emptied or deleted, the worker refuses the request (409 or 410).
//      The page then shows a notice with a Reload button and sends nothing more, so a page
//      left open never writes into the wrong room.
//    - When nobody has touched the page for 30 minutes, or it has been hidden for 2 minutes,
//      its GET requests (the refreshes that repeat on a timer) wait until someone moves the
//      mouse, presses a key, touches the screen, or shows the tab again. Then the latest of
//      each is sent. Forgotten tabs would otherwise use up the account's free daily requests.
//    - A GET with no timeout of its own gives up after 30 seconds, so one stalled request
//      cannot stop a page's refreshes, and a GET that is already on its way is not sent twice.
//    Pages can ask window.cslSession.idle() whether the page is idle, and pass a function to
//    window.cslSession.onActive() to hear when someone comes back.
// 2. It draws the session pill and its panel at the bottom of the page.
(function () {
  var script = document.currentScript;
  if (!script || window.cslSession) return;
  var d = script.dataset;
  var room = d.room || "";
  var tag = (room || "public") + (d.gen ? "." + d.gen : "");
  var isInstructor = d.instructor === "1";

  // --- 1. the request guard -------------------------------------------------------------

  var IDLE = 30 * 60 * 1000;
  var HIDDEN = 2 * 60 * 1000;
  var TIMEOUT = 30 * 1000;
  var lastInput = Date.now();
  var hiddenSince = document.hidden ? Date.now() : 0;
  var stopped = ""; // "moved", "reset" or "gone" once the page is out of date
  var held = {}; // url -> { input, init, waiting: [[resolve, reject], ...] }
  var heldCount = 0;
  var inflight = {}; // url -> the promise of a GET on its way
  var activeFns = [];
  var realFetch = window.fetch;

  function never() {
    return new Promise(function () {});
  }

  function sameSite(u) {
    try {
      return new URL(u, location.href).origin === location.origin;
    } catch (e) {
      return false;
    }
  }

  function idle() {
    var now = Date.now();
    return now - lastInput > IDLE || (document.hidden && hiddenSince > 0 && now - hiddenSince > HIDDEN);
  }

  function send(input, init) {
    return realFetch.call(window, input, init).then(function (res) {
      var moved = res.status === 409 && res.headers.get("X-Room-Changed") === "1";
      var gone = res.status === 410 && res.headers.get("X-Room-Gone") === "1";
      if (!moved && !gone) return res;
      if (gone) {
        stop("gone", "");
      } else {
        res.clone().json().then(
          function (j) { stop(j && j.reason === "reset" ? "reset" : "moved", (j && j.room) || ""); },
          function () { stop("moved", ""); }
        );
      }
      return never();
    });
  }

  function copy(res) {
    return res.clone();
  }

  function guardedFetch(input, init) {
    var isRequest = typeof Request !== "undefined" && input instanceof Request;
    var url = isRequest ? input.url : input && input.href ? input.href : String(input);
    if (!sameSite(url)) return realFetch.call(window, input, init);
    if (stopped) return never();
    init = init ? Object.assign({}, init) : {};
    var headers = new Headers(init.headers || (isRequest ? input.headers : undefined));
    headers.set("X-Room", tag);
    init.headers = headers;
    var method = String(init.method || (isRequest ? input.method : "GET")).toUpperCase();
    var keepalive = init.keepalive || (isRequest && input.keepalive);
    var key = new URL(url, location.href).href;
    if (method === "GET" && !keepalive && idle()) return hold(key, input, init);
    if (method !== "GET" && method !== "HEAD") {
      // A change. A GET already on its way may be answered from before it, so a later GET
      // must not join that one, now or until the change is answered.
      inflight = {};
      var w = send(input, init);
      w.then(function () { inflight = {}; }, function () { inflight = {}; });
      return w;
    }
    if (method !== "GET" || isRequest || keepalive || init.signal) return send(input, init);
    if (inflight[key]) return inflight[key].then(copy);
    var timer = 0;
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) {
      init.signal = AbortSignal.timeout(TIMEOUT);
    } else if (typeof AbortController !== "undefined") {
      var ac = new AbortController();
      timer = setTimeout(function () { ac.abort(); }, TIMEOUT);
      init.signal = ac.signal;
    }
    var p = send(input, init);
    inflight[key] = p;
    var done = function () {
      if (timer) clearTimeout(timer);
      if (inflight[key] === p) delete inflight[key];
    };
    p.then(done, done);
    return p.then(copy);
  }

  function aborted(signal) {
    return signal.reason !== undefined ? signal.reason : new DOMException("The request was aborted.", "AbortError");
  }

  function hold(key, input, init) {
    return new Promise(function (resolve, reject) {
      var signal = init.signal;
      if (signal && signal.aborted) return reject(aborted(signal));
      var h = held[key];
      if (!h) {
        h = held[key] = { waiting: [] };
        heldCount++;
      }
      var w = { resolve: resolve, reject: reject, input: input, init: init };
      h.waiting.push(w);
      // A caller's own signal (its timeout, say) still ends its wait, as it would end a request.
      if (signal) {
        signal.addEventListener("abort", function () {
          var i = h.waiting.indexOf(w);
          if (i < 0) return;
          h.waiting.splice(i, 1);
          reject(aborted(signal));
        }, { once: true });
      }
      showPaused(true);
    });
  }

  function release() {
    var list = held;
    held = {};
    heldCount = 0;
    showPaused(false);
    Object.keys(list).forEach(function (key) {
      var waiting = list[key].waiting.splice(0);
      if (!waiting.length) return;
      var last = waiting[waiting.length - 1]; // the latest request of each, sent once
      guardedFetch(last.input, last.init).then(
        function (res) {
          var n = waiting.length;
          waiting.forEach(function (w, i) { w.resolve(i < n - 1 ? res.clone() : res); });
        },
        function (err) { waiting.forEach(function (w) { w.reject(err); }); }
      );
    });
  }

  function activity(wasHidden) {
    var now = Date.now();
    var wasIdle = wasHidden === true || now - lastInput > IDLE;
    lastInput = now;
    if (stopped) return;
    if (heldCount) release();
    if (wasIdle) activeFns.forEach(function (fn) { try { fn(); } catch (e) { /* a page's own handler */ } });
  }

  // A person's input. Scrolling with the keyboard, a wheel or a finger starts with one of these;
  // scroll and focus events are left out because a page's own script can cause them.
  ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"].forEach(function (type) {
    window.addEventListener(type, activity, { capture: true, passive: true });
  });
  // The window itself getting focus (focus does not bubble, so this is not an element's focus).
  window.addEventListener("focus", function (e) { if (e.target === window) activity(); });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      hiddenSince = Date.now();
    } else {
      var wasHidden = hiddenSince > 0 && Date.now() - hiddenSince > HIDDEN;
      hiddenSince = 0;
      activity(wasHidden);
    }
  });

  window.fetch = guardedFetch;

  if (navigator.sendBeacon) {
    var realBeacon = navigator.sendBeacon;
    navigator.sendBeacon = function (url, data) {
      if (stopped) return true;
      if (sameSite(url)) {
        var u = new URL(url, location.href);
        u.searchParams.set("__room", tag);
        url = u.href;
      }
      return realBeacon.call(navigator, url, data);
    };
  }

  // A form that posts gets __room in its address for the moment it is sent.
  function markForm(form, submitter) {
    var method = ((submitter && submitter.getAttribute("formmethod")) || form.getAttribute("method") || "get").toLowerCase();
    if (method !== "post") return null;
    var el = submitter && submitter.hasAttribute("formaction") ? submitter : form;
    var attr = el === form ? "action" : "formaction";
    var before = el.getAttribute(attr);
    var u = new URL(before || location.href, location.href);
    if (u.origin !== location.origin) return null;
    u.searchParams.set("__room", tag);
    el.setAttribute(attr, u.pathname + u.search + u.hash);
    return function () {
      if (before === null) el.removeAttribute(attr);
      else el.setAttribute(attr, before);
    };
  }

  function ownForm(form) {
    return form.closest && form.closest("#csl-session, #csl-stale");
  }

  window.addEventListener("submit", function (e) {
    var form = e.target;
    if (e.defaultPrevented || !form || form.tagName !== "FORM" || ownForm(form)) return;
    if (stopped) {
      e.preventDefault();
      return;
    }
    var restore = markForm(form, e.submitter);
    if (restore) setTimeout(restore, 0);
  });

  var realSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    if (ownForm(this)) return realSubmit.call(this);
    if (stopped) return;
    var restore = markForm(this, null);
    try {
      return realSubmit.call(this);
    } finally {
      if (restore) restore();
    }
  };

  window.cslSession = {
    room: room,
    idle: idle,
    stopped: function () { return stopped; },
    onActive: function (fn) { if (typeof fn === "function") activeFns.push(fn); },
  };

  // --- 2. the bar -------------------------------------------------------------------------

  // data-pos: "left" (the default), "right", or "narrow-center": bottom center on screens
  // under 1000px wide and bottom left on wider ones, for a page whose buttons fill both
  // bottom corners on phones but sit in a centered column on wide screens.
  var pos = d.pos === "right" || d.pos === "narrow-center" ? d.pos : "left";
  var at = pos === "right" ? "right:12px" : "left:12px";
  var panelAt = pos === "right" ? "right:0" : "left:0";
  var font = "font:12.5px/1.4 ui-monospace,'JetBrains Mono',Menlo,Consolas,monospace;";

  var css =
    "#csl-session{position:fixed;bottom:12px;" + at + ";z-index:2147483000;" + font + "color:#1a1714;text-align:left}" +
    "#csl-session *,#csl-stale *{box-sizing:border-box;font:inherit;letter-spacing:0}" +
    "#csl-session .csl-pill{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border:0;border-radius:999px;" +
    "background:rgba(26,23,20,.92);color:#fffaf2;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.18)}" +
    "#csl-session .csl-pill:focus-visible,#csl-stale button:focus-visible{outline:2px solid #c8875a;outline-offset:2px}" +
    "#csl-session .csl-dot{width:8px;height:8px;border-radius:50%;background:#c8875a;flex:none}" +
    "#csl-session .csl-paused{display:block;max-width:min(300px,calc(100vw - 24px));margin:0 0 6px;padding:6px 10px;border-radius:9px;" +
    "background:#fffaf2;color:#1a1714;border:1.5px solid #1a1714;box-shadow:0 2px 10px rgba(0,0,0,.12)}" +
    "#csl-session .csl-paused[hidden]{display:none}" +
    "#csl-session .csl-panel{position:absolute;bottom:40px;" + panelAt + ";width:min(340px,calc(100vw - 24px));" +
    "max-height:calc(100vh - 70px);overflow:auto;padding:14px 14px 12px;background:#fffaf2;color:#1a1714;" +
    "border:2px solid #1a1714;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.22)}" +
    "#csl-session .csl-panel[hidden]{display:none}" +
    "#csl-session h2{margin:0 26px 6px 0;font-size:13.5px;font-weight:700}" +
    "#csl-session p{margin:0 0 9px}" +
    "#csl-session a{color:#1a1714;text-decoration:underline;text-underline-offset:2px}" +
    "#csl-session .csl-x{position:absolute;top:8px;right:8px;width:24px;height:24px;border:0;border-radius:6px;" +
    "background:transparent;color:#1a1714;cursor:pointer;font-size:16px;line-height:1}" +
    "#csl-session .csl-btn{display:inline-block;margin:0 6px 8px 0;padding:6px 11px;border:2px solid #1a1714;border-radius:9px;" +
    "background:#c8875a;color:#1a1714;cursor:pointer;text-decoration:none;font-weight:700}" +
    "#csl-session .csl-btn.csl-plain{background:transparent;font-weight:400}" +
    "#csl-session form{margin:0}" +
    "#csl-session .csl-row{display:flex;gap:6px;margin:0 0 9px}" +
    "#csl-session input{flex:1;min-width:0;padding:6px 8px;border:2px solid #1a1714;border-radius:9px;background:#fff;color:#1a1714;text-transform:uppercase}" +
    "#csl-session .csl-url{display:block;padding:6px 8px;margin:0 0 8px;border-radius:8px;background:rgba(200,135,90,.16);word-break:break-all;font-weight:700}" +
    "#csl-session .csl-qr{width:150px;height:150px;margin:0 0 8px;background:#fff}" +
    "#csl-session .csl-qr svg{display:block;width:100%;height:100%}" +
    "#csl-session .csl-note{color:#5a524b;font-size:11.5px}" +
    "#csl-session hr{border:0;border-top:1px solid rgba(26,23,20,.2);margin:10px 0}" +
    "#csl-stale{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483001;width:min(560px,calc(100vw - 24px));" +
    "padding:14px 16px;border-radius:12px;background:#1a1714;color:#fffaf2;box-shadow:0 10px 34px rgba(0,0,0,.35);" + font + "font-size:13.5px}" +
    "#csl-stale p{margin:0 0 10px}" +
    "#csl-stale button{padding:7px 14px;border:2px solid #fffaf2;border-radius:9px;background:#c8875a;color:#1a1714;font-weight:700;cursor:pointer}" +
    "@media print{#csl-session,#csl-stale{display:none}}" +
    (pos === "narrow-center" ? "@media (max-width:999px){#csl-session,#csl-session .csl-panel{left:50%;transform:translateX(-50%)}}" : "");

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function whenReady(fn) {
    if (document.body) fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  var box = null;
  var pausedNote = null;
  var pausedWanted = false;

  function showPaused(on) {
    pausedWanted = on;
    if (pausedNote) pausedNote.hidden = !on || document.hidden;
  }

  function stop(kind, nowRoom) {
    if (stopped) return;
    stopped = kind;
    held = {};
    heldCount = 0;
    showPaused(false);
    var where = nowRoom ? "class session " + nowRoom : "the public copy";
    var why =
      kind === "gone" ? "This class session has ended." :
      kind === "reset" ? (room ? "Class session " + room + " was emptied after this page was opened." :
        "The public copy was emptied (it is emptied every day) after this page was opened.") :
      "Since this page was opened, this browser has moved to " + where + ", maybe in another tab.";
    whenReady(function () {
      if (document.getElementById("csl-stale")) return;
      var note = document.createElement("div");
      note.id = "csl-stale";
      note.setAttribute("role", "alert");
      note.innerHTML = (box ? "" : "<style>" + css + "</style>") +
        "<p><b>This page is out of date.</b> " + esc(why) + " Nothing from this page is saved any more. " +
        "If you typed something you want to keep, copy it before you reload.</p>" +
        '<button type="button">Reload</button>';
      note.querySelector("button").addEventListener("click", function () { location.reload(); });
      document.body.appendChild(note);
    });
  }

  function buildBar() {
    if (document.getElementById("csl-session")) return;
    var app = esc(d.app || "this app");
    var html;
    if (!room) {
      html =
        "<h2>Public copy</h2>" +
        "<p>Everyone who opens " + app + " without a session code uses this copy. It is emptied every day.</p>" +
        '<form method="post" action="/session/new"><button class="csl-btn" type="submit">Start a class session</button></form>' +
        '<p class="csl-note">A class session is a private copy for one class, with its own link and QR code for students. ' +
        "It is deleted a year after it was last used, or when its instructor deletes it.</p><hr>" +
        '<form class="csl-row" method="get" action="/join"><input name="code" maxlength="5" placeholder="Session code" ' +
        'aria-label="Session code" autocomplete="off" autocapitalize="characters" spellcheck="false">' +
        '<button class="csl-btn csl-plain" type="submit" style="margin:0">Join</button></form>';
    } else {
      html =
        "<h2>Class session " + esc(room) + "</h2>" +
        "<p>Students join at</p>" +
        '<a class="csl-url" href="' + esc(d.join) + '" target="_blank" rel="noopener">' + esc(d.join.replace(/^https?:\/\//, "")) + "</a>" +
        '<div class="csl-qr" hidden></div>' +
        '<button class="csl-btn csl-plain" type="button" data-copy="' + esc(d.join) + '">Copy link</button>';
      if (isInstructor) {
        html +=
          "<hr><p>You started this session.</p>" +
          (d.instructorPath && d.instructorPath !== "/" && location.pathname !== d.instructorPath
            ? '<a class="csl-btn" href="' + esc(d.instructorPath) + '">Instructor view</a>'
            : "") +
          (d.instructorLink
            ? '<button class="csl-btn csl-plain" type="button" data-copy="' + esc(d.instructorLink) + '">Copy instructor link</button>' +
              '<p class="csl-note">The instructor link opens this session as its instructor on another device. Keep it private.</p>'
            : "") +
          '<form method="post" action="/session/delete?code=' + encodeURIComponent(room) + '" data-confirm="Delete class session ' + esc(room) +
          ' and everything in it, for everyone? This cannot be undone.">' +
          '<button class="csl-btn csl-plain" type="submit">Delete this session</button></form>';
      }
      html +=
        '<hr><a class="csl-btn csl-plain" href="/session/leave?code=' + encodeURIComponent(room) + '">Leave this session</a>' +
        '<p class="csl-note">Leaving returns this browser to the public copy. The session is deleted a year after it was last used' +
        (isInstructor ? ", or when you delete it." : ", or when its instructor deletes it.") + "</p>";
    }
    html +=
      '<hr><p class="csl-note">From the course <a href="' + esc(d.course) + '" target="_blank" rel="noopener">' +
      "Computer Science and the Law</a>.</p>";

    box = document.createElement("div");
    box.id = "csl-session";
    box.innerHTML =
      "<style>" + css + "</style>" +
      '<p class="csl-paused" role="status" hidden>Paused after 30 minutes without activity. Move the mouse, touch the screen, or press a key to continue.</p>' +
      '<div class="csl-panel" role="dialog" aria-label="Class session" hidden>' +
      '<button class="csl-x" type="button" aria-label="Close">×</button>' + html + "</div>" +
      '<button class="csl-pill" type="button" aria-expanded="false"><span class="csl-dot" aria-hidden="true"></span>' +
      (room ? "Session " + esc(room) : "Public copy") + "</button>";
    document.body.appendChild(box);
    pausedNote = box.querySelector(".csl-paused");
    showPaused(pausedWanted);

    var panel = box.querySelector(".csl-panel");
    var pill = box.querySelector(".csl-pill");
    var qrDrawn = false;

    function drawQR() {
      var tile = box.querySelector(".csl-qr");
      if (!tile || qrDrawn) return;
      qrDrawn = true;
      function draw() {
        try {
          var qr = window.cslQR(d.join);
          var n = qr.size, path = "";
          for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) path += "M" + c + " " + r + "h1v1h-1z";
          var size = n + 4;
          tile.innerHTML = '<svg viewBox="-2 -2 ' + size + " " + size + '" shape-rendering="crispEdges" role="img" aria-label="QR code for the join link">' +
            '<rect x="-2" y="-2" width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + path + '" fill="#111"/></svg>';
          tile.hidden = false;
        } catch (e) {
          tile.hidden = true;
        }
      }
      if (typeof window.cslQR === "function") return draw();
      var s = document.createElement("script");
      s.src = "/_session/qr.js";
      s.async = true;
      s.onload = draw;
      s.onerror = function () { qrDrawn = false; }; // try again the next time the panel opens
      document.head.appendChild(s);
    }

    function setOpen(open) {
      panel.hidden = !open;
      pill.setAttribute("aria-expanded", open ? "true" : "false");
      if (open && room) drawQR();
    }
    pill.addEventListener("click", function () { setOpen(panel.hidden); });
    box.querySelector(".csl-x").addEventListener("click", function () { setOpen(false); pill.focus(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) setOpen(false); });
    document.addEventListener("click", function (e) { if (!panel.hidden && !box.contains(e.target)) setOpen(false); });

    box.addEventListener("submit", function (e) {
      var msg = e.target.getAttribute && e.target.getAttribute("data-confirm");
      if (msg && !window.confirm(msg)) e.preventDefault();
    });

    box.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-copy]") : null;
      if (!b) return;
      var text = b.getAttribute("data-copy");
      var label = b.textContent;
      function done() {
        b.textContent = "Copied";
        setTimeout(function () { b.textContent = label; }, 1400);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { window.prompt("Copy this link:", text); });
      } else {
        window.prompt("Copy this link:", text);
      }
    });
  }

  whenReady(buildBar);
})();
