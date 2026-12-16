/* CS&Law: a Python interpreter in a Web Worker, for the small in-browser demos.

   Messages in:  {type:"init", id, indexURL, packages}
                 {type:"run",  id, code, ns}      run code in a named namespace
                 {type:"reset", id, ns}           forget a namespace
   Messages out: {type:"ready", id, python, pyodide}
                 {type:"done",  id, value, out, error}

   Running in a worker keeps the page responsive, and lets the page stop a
   runaway loop by terminating the worker. */
"use strict";

let py = null;
const spaces = new Map();

function ns(name) {
  let d = spaces.get(name);
  if (!d) {
    d = py.globals.get("dict")();
    d.set("__name__", "__main__");
    spaces.set(name, d);
  }
  return d;
}

// Pyodide's tracebacks include its own machinery; keep only the user's part.
function tidy(msg) {
  const lines = String(msg).split("\n");
  const keep = [];
  let skip = false;
  for (const line of lines) {
    if (/^\s+File "\/lib\/python/.test(line) || /_pyodide/.test(line)) { skip = true; continue; }
    if (skip && /^\s{4}/.test(line)) continue;
    skip = false;
    keep.push(line);
  }
  return keep.join("\n").trim();
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "init") {
      importScripts(m.indexURL + "pyodide.js");
      py = await loadPyodide({ indexURL: m.indexURL });
      if (m.packages && m.packages.length) await py.loadPackage(m.packages, { messageCallback: () => {}, errorCallback: () => {} });
      self.postMessage({ type: "ready", id: m.id, python: py.runPython("import sys; sys.version.split()[0]"), pyodide: py.version });
    } else if (m.type === "reset") {
      const d = spaces.get(m.ns);
      if (d) { d.destroy(); spaces.delete(m.ns); }
      self.postMessage({ type: "done", id: m.id, value: null, out: "" });
    } else if (m.type === "run") {
      const out = [];
      py.setStdout({ batched: (s) => out.push(s) });
      py.setStderr({ batched: (s) => out.push(s) });
      let value = null, error = null;
      try {
        const r = await py.runPythonAsync(m.code, { globals: ns(m.ns || "main") });
        if (r && typeof r === "object" && r.toJs) { value = r.toJs({ dict_converter: Object.fromEntries }); r.destroy(); }
        else value = r === undefined ? null : r;
      } catch (err) {
        error = tidy(err && err.message ? err.message : err);
      }
      self.postMessage({ type: "done", id: m.id, value, out: out.join("\n"), error });
    }
  } catch (err) {
    self.postMessage({ type: "done", id: m.id, value: null, out: "", error: String(err && err.message ? err.message : err) });
  }
};
