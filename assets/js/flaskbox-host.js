/* CS&Law: Flask in the browser, the demo page.

   Starts the service worker and the Python worker, shows the boot log,
   relays requests between them, and lays out one frame per simulated
   person. See demos/sw.js and assets/js/flaskbox-worker.js. */
(function () {
  "use strict";
  var cfg = JSON.parse(document.getElementById("fb-config").textContent);
  var stage = document.getElementById("fb-stage");
  var bootEl = document.getElementById("fb-boot");
  var logEl = document.getElementById("fb-log");
  var statusEl = document.getElementById("fb-status");
  var countEl = document.getElementById("fb-count");
  var inst = Math.random().toString(36).slice(2, 9).replace(/[^a-z0-9]/g, "x");
  var base = new URL(cfg.scope, location.href).pathname;            // /cs-and-law/demos/
  var prefix = function (pid) { return base + cfg.demo + "/live/" + inst + "/" + pid; };
  var personas = {};
  var requests = 0;

  function setStatus(kind, text) {
    statusEl.className = "status is-" + kind;
    statusEl.querySelector("span").textContent = text;
  }
  function bootLine(step, state, detail) {
    var row = bootEl.querySelector('[data-step="' + step + '"]');
    if (!row) return;
    row.classList.remove("is-run", "is-ok");
    row.classList.add("is-" + state);
    if (detail) row.querySelector(".d").textContent = detail;
  }
  function fail(msg) {
    setStatus("err", "Stopped");
    bootEl.hidden = false;
    var p = document.createElement("p");
    p.className = "fb-err";
    p.textContent = msg;
    bootEl.appendChild(p);
  }

  if (!("serviceWorker" in navigator) || !window.Worker) {
    fail("This demo needs service workers, which this browser has switched off. Private windows in Firefox do this; a regular window in any current browser will work.");
    return;
  }

  /* ---------- the Python worker ---------- */
  var worker = new Worker(cfg.worker);
  var seq = 0, waiting = {};
  function call(msg, transfer) {
    return new Promise(function (resolve, reject) {
      var id = ++seq;
      waiting[id] = { resolve: resolve, reject: reject };
      msg.id = id;
      worker.postMessage(msg, transfer || []);
    });
  }
  worker.onmessage = function (e) {
    var m = e.data;
    if (m.type === "progress") { bootLine(m.step, m.state, m.detail); return; }
    var w = waiting[m.id];
    if (!w) return;
    delete waiting[m.id];
    if (m.type === "error") w.reject(new Error(m.message)); else w.resolve(m);
  };
  worker.onerror = function (e) { fail("Python stopped: " + (e.message || "unknown error")); };

  var booted = call({ type: "boot", cfg: {
    pyodide: cfg.pyodide, packages: cfg.packages, wheels: cfg.wheels.map(function (w) { return new URL(w, location.href).href; }),
    wheelNames: cfg.wheelNames, appBase: new URL(cfg.appBase, location.href).href, module: cfg.module, env: cfg.env, warmup: cfg.warmup || [],
    shim: new URL(cfg.shim, location.href).pathname,
  } });

  /* ---------- requests from the frames ---------- */
  function stamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    var mon = d.toLocaleString("en-US", { month: "short" });
    return p(d.getDate()) + "/" + mon + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }
  function log(persona, method, path, query, status) {
    requests++;
    countEl.textContent = requests + (requests === 1 ? " request" : " requests");
    var who = personas[persona] ? personas[persona].label : persona;
    var line = document.createElement("div");
    line.innerHTML = '<span class="who"></span>127.0.0.1 - - [' + stamp() + '] "<b></b>" <span class="st"></span> -';
    line.querySelector(".who").textContent = who;
    line.querySelector("b").textContent = method + " " + path + (query ? "?" + query : "") + " HTTP/1.1";
    var st = line.querySelector(".st");
    st.textContent = status;
    if (status >= 400) st.classList.add("bad"); else if (status >= 300) st.classList.add("redir");
    logEl.appendChild(line);
    while (logEl.childNodes.length > 300) logEl.removeChild(logEl.firstChild);
    if (logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 80) logEl.scrollTop = logEl.scrollHeight;
  }
  function ask(persona, method, path, query, headers, body, navigate) {
    return booted.then(function () {
      return call({ type: "request", persona: persona, prefix: prefix(persona), origin: location.origin, method: method,
                    path: path, query: query, headers: headers, body: body, navigate: navigate }, body ? [body] : []);
    }).then(function (r) { log(persona, method, path, query, r.status); return r; });
  }
  navigator.serviceWorker.addEventListener("message", function (e) {
    var m = e.data;
    if (!m || m.type !== "flaskbox-request" || m.demo !== cfg.demo || m.instance !== inst) return;
    var port = e.ports[0];
    ask(m.persona, m.method, m.path, m.query, m.headers, m.body, m.navigate).then(function (r) {
      port.postMessage({ status: r.status, headers: r.headers, redirect: r.redirect, body: r.body }, [r.body]);
    }, function (err) {
      var html = new TextEncoder().encode("<!doctype html><meta charset=utf-8><body style='font:15px/1.5 ui-monospace,monospace;padding:24px;background:#f3efe6'><b>Python error</b><pre style='white-space:pre-wrap'>" +
        String(err.message).replace(/[<&]/g, function (c) { return c === "<" ? "&lt;" : "&amp;"; }) + "</pre>");
      log(m.persona, m.method, m.path, m.query, 500);
      port.postMessage({ status: 500, headers: [["Content-Type", "text/html; charset=utf-8"]], redirect: null, body: html.buffer }, [html.buffer]);
    });
  });
  navigator.serviceWorker.startMessages();

  /* ---------- the frames ---------- */
  function addPane(p) {
    personas[p.id] = p;
    var pane = document.createElement("section");
    pane.className = "fb-pane" + (p.width ? " fb-pane--phone" : " fb-pane--fill");
    if (p.width) pane.style.setProperty("--w", p.width + "px");
    pane.innerHTML = '<header class="fb-pane__bar"><span class="fb-pane__who"><b></b><i></i></span><span class="fb-addr"></span>' +
      '<button type="button" class="fb-ico" data-act="reload" title="Reload this view" aria-label="Reload">&#8635;</button>' +
      '<a class="fb-ico" data-act="open" target="_blank" rel="noopener" title="Open this view in a new tab" aria-label="Open in a new tab">&#8599;</a></header>' +
      '<iframe title="" loading="eager"></iframe>';
    pane.querySelector("b").textContent = p.label;
    pane.querySelector("i").textContent = p.sub || "";
    var frame = pane.querySelector("iframe");
    frame.title = p.label + " view of the demo";
    var addr = pane.querySelector(".fb-addr");
    addr.textContent = p.path;
    var url = prefix(p.id) + p.path;
    pane.querySelector('[data-act="open"]').href = url;
    pane.querySelector('[data-act="reload"]').addEventListener("click", function () {
      try { frame.contentWindow.location.reload(); } catch (e) { frame.src = url; }
    });
    p.frame = frame; p.addr = addr; p.url = url;
    stage.appendChild(pane);
    return p;
  }
  window.addEventListener("message", function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== "flaskbox-nav") return;
    Object.keys(personas).forEach(function (k) {
      var p = personas[k];
      if (p.frame && p.frame.contentWindow === e.source) {
        p.addr.textContent = e.data.path;
        p.frame.closest(".fb-pane").querySelector('[data-act="open"]').href = prefix(p.id) + e.data.path;
      }
    });
  });
  function prelude(p) {
    var steps = p.prelude || [];
    return steps.reduce(function (chain, s) {
      return chain.then(function () {
        var body = s.form ? new TextEncoder().encode(new URLSearchParams(s.form).toString()).buffer : null;
        var headers = s.form ? [["content-type", "application/x-www-form-urlencoded"]] : [];
        return ask(p.id, s.method || "GET", s.path, "", headers, body, true);
      });
    }, Promise.resolve());
  }
  function show(p) { return prelude(p).then(function () { p.frame.src = p.url; }); }

  var extra = 0;
  var addBtn = document.getElementById("fb-add");
  if (addBtn && cfg.addPersona) {
    addBtn.addEventListener("click", function () {
      extra++;
      var t = cfg.addPersona;
      var p = addPane({ id: t.id + "-" + (extra + t.start), label: t.label + " " + (extra + t.start), sub: t.sub, path: t.path, width: t.width, prelude: t.prelude });
      show(p);
      p.frame.closest(".fb-pane").scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" });
    });
  }
  document.getElementById("fb-reset").addEventListener("click", function () { location.reload(); });

  /* ---------- start ---------- */
  setStatus("boot", "Starting Python");
  var swReady = navigator.serviceWorker.register(cfg.sw, { scope: cfg.scope }).then(function () {
    return navigator.serviceWorker.ready;
  }).then(function () {
    if (navigator.serviceWorker.controller) return;
    return new Promise(function (resolve) {
      navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
      setTimeout(resolve, 2500);
    }).then(function () {
      if (!navigator.serviceWorker.controller && !sessionStorage.getItem("fb-reloaded")) {
        sessionStorage.setItem("fb-reloaded", "1");   // a hard refresh bypasses service workers; one normal reload fixes it
        location.reload();
        return new Promise(function () {});
      }
    });
  });
  Promise.all([booted, swReady]).then(function () {
    sessionStorage.removeItem("fb-reloaded");
    setStatus("ok", "Running in this tab");
    bootEl.hidden = true;
    var panes = cfg.panes.map(addPane);
    return panes.reduce(function (chain, p) { return chain.then(function () { return show(p); }); }, Promise.resolve());
  }).catch(function (err) {
    fail("This browser would not start the demo's in-page server (a service worker). Some private windows and built-in app browsers block them; a regular window in Chrome, Edge, Firefox, or Safari works. Details: " + String(err && err.message || err));
  });
})();
