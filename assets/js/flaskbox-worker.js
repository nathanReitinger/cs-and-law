/* CS&Law: Flask in the browser, part 2 of 3 (the "server").

   Runs in a Web Worker: loads Pyodide (CPython compiled to WebAssembly),
   installs Flask from wheels served by this site, copies the classroom app's
   files into Pyodide's in-memory file system, imports it, and answers HTTP
   requests through Flask's own test client. One test client per persona,
   so each simulated person keeps their own cookies. */
"use strict";

let pyodide = null;
let handle = null;

const say = (type, data) => self.postMessage(Object.assign({ type }, data || {}));

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "boot") {
      await boot(m.cfg);
      say("booted", { id: m.id });
    } else if (m.type === "request") {
      const r = request(m);
      self.postMessage(Object.assign({ type: "response", id: m.id }, r), r.body ? [r.body] : []);
    }
  } catch (err) {
    say("error", { id: m.id, message: String((err && err.message) || err) });
  }
};

function mkdirs(path) {
  const parts = path.split("/").slice(1, -1);
  let cur = "";
  for (const p of parts) {
    cur += "/" + p;
    try { pyodide.FS.mkdir(cur); } catch (_) { /* exists */ }
  }
}

// App files revalidate on every visit (cheap 304s), so an updated demo is
// never served from a stale cache. Wheels are versioned and cache normally.
async function getBytes(url, fresh) {
  const r = await fetch(url, fresh ? { cache: "no-cache" } : undefined);
  if (!r.ok) throw new Error("Could not load " + url + " (HTTP " + r.status + ")");
  return new Uint8Array(await r.arrayBuffer());
}

async function boot(cfg) {
  const t0 = performance.now();
  say("progress", { step: "python", state: "run" });
  importScripts(cfg.pyodide + "pyodide.js");
  pyodide = await loadPyodide({ indexURL: cfg.pyodide });
  say("progress", { step: "python", state: "ok", detail: "Python " + pyodide.runPython("import sys; sys.version.split()[0]") + " (Pyodide " + pyodide.version + ")" });

  say("progress", { step: "packages", state: "run" });
  if (cfg.packages.length) await pyodide.loadPackage(cfg.packages, { messageCallback: () => {}, errorCallback: () => {} });
  const site = pyodide.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
  const wheels = await Promise.all(cfg.wheels.map(getBytes));
  wheels.forEach((buf) => pyodide.unpackArchive(buf, "wheel", { extractDir: site }));
  say("progress", { step: "packages", state: "ok", detail: cfg.wheelNames.join(", ") });

  say("progress", { step: "files", state: "run" });
  const manifest = await (await fetch(cfg.appBase + "manifest.json", { cache: "no-cache" })).json();
  const files = await Promise.all(manifest.files.map((f) => getBytes(cfg.appBase + f.split("/").map(encodeURIComponent).join("/"), true)));
  manifest.files.forEach((f, i) => { mkdirs("/app/" + f); pyodide.FS.writeFile("/app/" + f, files[i]); });
  say("progress", { step: "files", state: "ok", detail: manifest.files.length + " files" });

  say("progress", { step: "import", state: "run" });
  pyodide.globals.set("FB_CFG", pyodide.toPy({ module: cfg.module, env: cfg.env || {}, shim: cfg.shim, warmup: cfg.warmup || [] }));
  await pyodide.runPythonAsync(GLUE);
  handle = pyodide.globals.get("fb_handle");
  say("progress", { step: "import", state: "ok", detail: "ready in " + ((performance.now() - t0) / 1000).toFixed(1) + " s" });
}

function request(m) {
  const body = m.body ? new Uint8Array(m.body) : null;
  const out = handle(m.persona, m.prefix, m.origin, m.method, m.path, m.query || "", m.headers || [], body, !!m.navigate);
  const [status, headersJson, redirect, data, ms] = out.toJs();
  out.destroy();
  const bytes = data.slice();               // copy out of the WebAssembly heap
  return { status, headers: JSON.parse(headersJson), redirect: redirect || null, body: bytes.buffer, ms };
}

const GLUE = String.raw`
import json, os, re, sys, threading, time, importlib
from urllib.parse import urlsplit, urljoin

cfg = FB_CFG.to_py() if hasattr(FB_CFG, "to_py") else FB_CFG
os.environ.update({k: str(v) for k, v in cfg["env"].items()})
os.chdir("/app")
sys.path.insert(0, "/app")

# Browsers cannot start threads. The classroom apps use them only for
# housekeeping loops (autosave, tunnels); record them and move on.
_fb_threads = []
def _fb_start(self):
    _fb_threads.append(self)
threading.Thread.start = _fb_start

_fb_mod = importlib.import_module(cfg["module"])
_fb_app = _fb_mod.app
_fb_clients = {}

# Some apps finish setting up on their first request (a secret key read in a
# before_request hook, say). Send that request now, from a throwaway client,
# so the first real visitor never meets a half-ready app.
for _p in cfg.get("warmup", []):
    _fb_app.test_client().get(_p).close()

DROP_REQ = {"host", "content-length", "cookie", "connection", "accept-encoding", "if-none-match", "if-modified-since"}
DROP_RES = {"set-cookie", "content-length", "transfer-encoding", "connection", "x-frame-options", "content-encoding"}
SHIM = cfg["shim"]

def _client(persona):
    c = _fb_clients.get(persona)
    if c is None:
        c = _fb_clients[persona] = _fb_app.test_client()
    return c

def _fix_csp(v):
    # The demo page shows the app in a frame, so drop frame-ancestors.
    return "; ".join(p for p in (x.strip() for x in v.split(";")) if p and not p.lower().startswith("frame-ancestors"))

def _fix_location(loc, prefix, origin, path):
    u = urlsplit(loc)
    if u.scheme and u.netloc and (u.scheme + "://" + u.netloc) != origin:
        return loc
    p = u.path or path
    if not p.startswith("/"):
        p = urljoin(prefix + path, p)
    elif not (p == prefix or p.startswith(prefix + "/")):
        p = prefix + p
    return origin + p + ("?" + u.query if u.query else "") + ("#" + u.fragment if u.fragment else "")

_HEAD = re.compile(rb"<head[^>]*>", re.I)
def _inject(data):
    tag = ('<script src="%s"></script>' % SHIM).encode()
    m = _HEAD.search(data)
    return data[:m.end()] + tag + data[m.end():] if m else tag + data

def fb_handle(persona, prefix, origin, method, path, query, headers, body, navigate):
    t0 = time.time()
    c = _client(persona)
    hdrs = [(str(k), str(v)) for k, v in headers.to_py() if str(k).lower() not in DROP_REQ]
    data = body.to_bytes() if body is not None else None
    resp = c.open(path, base_url=origin + prefix, method=method, headers=hdrs, data=data,
                  query_string=query or None, follow_redirects=not navigate)
    status = resp.status_code
    out = []
    for k, v in resp.headers.items():
        lk = k.lower()
        if lk in DROP_RES or lk == "location":
            continue
        out.append([k, _fix_csp(v) if lk == "content-security-policy" else v])
    loc = resp.headers.get("Location")
    redirect = _fix_location(loc, prefix, origin, path) if (loc and 300 <= status < 400) else ""
    if redirect:
        out.append(["Location", redirect])
    payload = resp.get_data()
    if "text/html" in resp.headers.get("Content-Type", ""):
        payload = _inject(payload)
    resp.close()
    return [status, json.dumps(out), redirect, payload, int((time.time() - t0) * 1000)]
`;
