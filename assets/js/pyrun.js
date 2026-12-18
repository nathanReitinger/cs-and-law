/* CS&Law: the page side of the in-browser Python runner.

   var py = PyRun.create({ worker: "../../assets/js/pyrun-worker.js", packages: ["sqlite3"] });
   py.ready.then(function (info) { ... });             // {python, pyodide}
   py.run(code, { ns: "main", timeout: 8000 })          // -> {value, out, error}
   py.onstate = function (state, text) { ... };          // "boot" | "ok" | "busy" | "err"

   If code runs longer than the timeout, the worker is stopped and a fresh
   one starts, so an infinite loop costs a few seconds, not the tab. */
(function () {
  "use strict";
  var INDEX = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";

  function create(opts) {
    var api = { onstate: null };
    var worker = null, seq = 0, pending = {}, booting = null, info = null;
    var state = function (s, t) { if (api.onstate) api.onstate(s, t); };

    function boot() {
      if (!window.Worker) {
        var failed = Promise.reject(new Error("This browser cannot run Python here (no Web Workers)."));
        failed.catch(function () { state("err", "Python could not load"); });
        return failed;
      }
      worker = new Worker(opts.worker);
      worker.onmessage = function (e) {
        var m = e.data, p = pending[m.id];
        if (!p) return;
        delete pending[m.id];
        clearTimeout(p.timer);
        p.resolve(m);
      };
      worker.onerror = function (e) {
        Object.keys(pending).forEach(function (k) { pending[k].reject(new Error(e.message || "Python stopped")); delete pending[k]; });
      };
      state("boot", "Loading Python");
      booting = send({ type: "init", indexURL: INDEX, packages: opts.packages || [] }, 120000).then(function (m) {
        // The worker answers "ready" with the Python version. Any other answer means Pyodide did not
        // load (for example, the network blocks cdn.jsdelivr.net).
        if (m.type !== "ready" || !m.python) throw new Error(m.error || "Python could not load");
        info = { python: m.python, pyodide: m.pyodide };
        state("ok", "Python " + m.python);
        return info;
      }).catch(function (err) { state("err", "Python could not load"); throw err; });
      return booting;
    }

    function send(msg, timeout) {
      return new Promise(function (resolve, reject) {
        var id = ++seq;
        msg.id = id;
        pending[id] = { resolve: resolve, reject: reject, timer: timeout ? setTimeout(function () {
          delete pending[id];
          reject(new Error("timeout"));
        }, timeout) : null };
        worker.postMessage(msg);
      });
    }

    api.ready = boot();

    api.run = function (code, o) {
      o = o || {};
      return api.ready.then(function () {
        state("busy", "Running");
        return send({ type: "run", code: code, ns: o.ns || "main" }, o.timeout || 10000).then(function (m) {
          state("ok", "Python " + info.python);
          return { value: m.value, out: m.out || "", error: m.error || null };
        }, function (err) {
          if (err.message !== "timeout") throw err;
          worker.terminate();                       // a runaway loop: start over
          api.ready = boot();
          return { value: null, out: "", error: "Stopped after " + Math.round((o.timeout || 10000) / 1000) + " seconds. (An endless loop? Python has been restarted.)", restarted: true };
        });
      });
    };

    api.reset = function (ns) { return api.ready.then(function () { return send({ type: "reset", ns: ns }, 5000); }); };
    return api;
  }

  window.PyRun = { create: create };
})();
