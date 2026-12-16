"""Demo pages: the four classroom Flask apps (run in the browser) and the static demos.

Imported by build.py. Each page dict: path, title, desc, body, head, js.
"""
import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/"
FLASK_STACK = ["werkzeug", "jinja2", "itsdangerous", "blinker", "click", "flask"]
EXT = '<span class="ext" aria-hidden="true">&nearr;</span>'

FLASK = {
    "pizza": dict(
        packages=["sqlite3"], wheels=FLASK_STACK,
        panes=[dict(id="s1", label="Student 1", sub="phone", path="/", width=380),
               dict(id="s2", label="Student 2", sub="phone", path="/", width=380),
               dict(id="s3", label="Student 3", sub="phone", path="/", width=380)],
        add=dict(id="s", label="Student", sub="phone", path="/", width=380, start=3), add_label="Add a student",
        built="Python &middot; Flask &middot; SQLite &middot; KaTeX",
        tries=[
            "Each phone is a separate student. Vote on Student 1&rsquo;s phone in version #1 (a first and a second choice); the other phones show the new totals within a few seconds.",
            "Switch a phone to another version with the menu at the top. In #2, type in a pizza, then vote for it from another phone.",
            "In #3, type in new options. About one in three is rejected at random, and the message says so.",
            "#4 ranks the fixed list with a formula. The page shows the formula and each pizza&rsquo;s weight, baseline, and votes.",
            "<b>Close Poll</b> and <b>Reset Votes</b> end a version and start it over.",
        ]),
    "panopti": dict(
        packages=["sqlite3", "pillow", "charset-normalizer"], wheels=FLASK_STACK + ["reportlab"],
        panes=[dict(id="shopper", label="Shopper", sub="laptop", path="/")],
        add=None, add_label="",
        built="Python &middot; Flask &middot; SQLite &middot; ReportLab (PDF)",
        tries=[
            "Browse the store: open products and search. The data panel shows what the store records and infers.",
            "Add something to the cart and start to check out. Anything you type stays in this browser tab.",
            "Switch between <b>version 1</b> (notice and choice) and <b>version 2</b> (GDPR-style rights).",
            "In version 2, use the rights: download the access report (a PDF), correct your data, export it, object, or ask for erasure.",
        ]),
    "ml-lab": dict(
        packages=["sqlite3"], wheels=FLASK_STACK,
        panes=[dict(id="team-a", label="Team A", sub="laptop", path="/"),
               dict(id="prof", label="Instructor", sub="roster", path="/instructor",
                    prelude=[dict(method="POST", path="/instructor/login", form={"password": "admin"})])],
        add=dict(id="team", label="Team", sub="laptop", path="/", start=1), add_label="Add a team",
        built="Python &middot; Flask &middot; SQLite &middot; Pyodide &middot; CodeMirror &middot; Yjs",
        tries=[
            "On the left, enter a team name and join. The team appears on the instructor&rsquo;s roster on the right.",
            "Open assignment 0 and press <b>Run</b> (or Ctrl+Enter). The checks below the code show whether it passed.",
            "Assignments 1&ndash;3 are the three problems on slides 38, 40, and 42: a hardcoded truth table, a neuron with weights set by hand, and a neuron that learns its weights.",
            "Add a second team to see the roster follow more than one group. The instructor can open any team&rsquo;s code.",
        ]),
    "is-this-hacking": dict(
        packages=["sqlite3", "sqlalchemy"], wheels=FLASK_STACK + ["python_dotenv"],
        env={"INSTRUCTOR_PASSWORD": "demo", "SECRET_KEY": "in-browser-demo-only"}, warmup=["/favicon.ico"],
        panes=[dict(id="s1", label="Student 1", sub="phone", path="/", width=390),
               dict(id="prof", label="Instructor", sub="dashboard", path="/instructor",
                    prelude=[dict(method="POST", path="/instructor/login", form={"password": "demo"})])],
        add=dict(id="s", label="Student", sub="phone", path="/", width=390, start=1), add_label="Add a student",
        built="Python &middot; Flask &middot; SQLAlchemy &middot; SQLite",
        tries=[
            "On the student&rsquo;s phone, answer the warm-up, then the scenarios: yes or no, is it hacking?",
            "The instructor&rsquo;s dashboard counts the answers as they arrive.",
            "Add another student and answer differently to see the answers split.",
            "The results page groups the scenarios by theme.",
        ]),
}


def wheel_files(names):
    files = sorted(p.name for p in (ROOT / "vendor" / "wheels").glob("*.whl"))
    out = []
    for n in names:
        hit = [f for f in files if f.lower().startswith(n.lower() + "-")]
        if not hit:
            raise SystemExit("missing wheel: " + n)
        out.append(hit[0])
    return out


def pretty(f):
    name, ver = f.split("-")[:2]
    names = {"werkzeug": "Werkzeug", "jinja2": "Jinja2", "itsdangerous": "itsdangerous", "blinker": "Blinker",
             "click": "Click", "flask": "Flask", "reportlab": "ReportLab", "python_dotenv": "python-dotenv"}
    return f"{names.get(name.lower(), name)} {ver}"


def flask_page(C, D, demo_id):
    import shell
    cfgd = FLASK[demo_id]
    d = D[demo_id]
    wheels = wheel_files(cfgd["wheels"])
    cfg = {
        "demo": demo_id, "scope": "../", "sw": "../sw.js", "worker": "../../assets/js/flaskbox-worker.js",
        "shim": "../../assets/js/flaskbox-shim.js", "pyodide": PYODIDE, "packages": ["markupsafe"] + cfgd["packages"],
        "wheels": [f"../../vendor/wheels/{w}" for w in wheels], "wheelNames": [pretty(w) for w in reversed(wheels)],
        "appBase": "app/", "module": "app", "env": cfgd.get("env", {}), "warmup": cfgd.get("warmup", []), "panes": cfgd["panes"], "addPersona": cfgd["add"],
    }
    add_btn = f'<button class="btn btn--sm" id="fb-add" type="button">+ {cfgd["add_label"]}</button>' if cfgd["add"] else ""
    repo = (f'<a href="{d["repo"]}" target="_blank" rel="noopener">{d["repo"].split("github.com/")[-1]} {EXT}</a>' if d.get("repo")
            else f'<a href="{C.COURSE["repo"]}/tree/{C.COURSE["branch"]}/demos/{demo_id}/app" target="_blank" rel="noopener">This site&rsquo;s repository {EXT}</a>')
    n_files = len(json.loads((ROOT / "demos" / demo_id / "app" / "manifest.json").read_text())["files"])
    how = ("This is the app from class, running in your browser. <a href=\"https://pyodide.org\" target=\"_blank\" rel=\"noopener\">Pyodide</a> supplies Python, "
           "a service worker passes every request from the frames above to the app, and each frame keeps its own cookies, so each frame acts like a separate person "
           "on a separate device. No server is involved, nothing is installed, and everything resets when you reload. Each visitor gets a separate copy; "
           "to run one shared copy for a room, run the app from its source code on a server students can reach.")
    acts = f'<span class="dbar__k" id="fb-count">0 requests</span>{add_btn}<button class="btn btn--sm btn--ghost" id="fb-reset" type="button">Start over</button>'
    body = shell.bar(C, d, "fb-status", acts) + f"""
<div class="fb">
  <div class="fb-stage" id="fb-stage">
    <div class="fb-boot" id="fb-boot">
      <p class="fb-boot__t">$ python app.py <span>&mdash; with this browser tab as the server</span></p>
      <div class="fb-step" data-step="python"><span class="k">Load Python</span><span class="d">CPython, compiled to WebAssembly</span></div>
      <div class="fb-step" data-step="packages"><span class="k">Install Flask</span><span class="d">{', '.join(pretty(w) for w in reversed(wheels))}</span></div>
      <div class="fb-step" data-step="files"><span class="k">Copy the app</span><span class="d">{n_files} files: app.py, templates, static</span></div>
      <div class="fb-step" data-step="import"><span class="k">Start the app</span><span class="d">import app</span></div>
      <p class="fb-boot__note">The first visit downloads about 10&nbsp;MB of Python, which your browser then keeps. Nothing you do here is sent anywhere.</p>
    </div>
  </div>
  <details class="fb-logwrap"><summary><span>Server log</span><span class="muted">every request, as the Flask app sees it</span></summary><div class="fb-log" id="fb-log"></div></details>
</div>
""" + shell.about(C, d, cfgd["tries"], how, cfgd["built"], source=repo) + f"""
<script type="application/json" id="fb-config">{json.dumps(cfg)}</script>"""
    return dict(path=f"demos/{demo_id}/index.html", title=re.sub(r"<[^>]+>", "", d["plain"]), desc=re.sub(r"<[^>]+>", "", d["what"]), body=body,
                js='<script src="../../assets/js/flaskbox-host.js" defer></script>\n')


def pages(C, D):
    out = [flask_page(C, D, k) for k in FLASK]
    try:
        import demos_static
        out += demos_static.pages(C, D)
    except ImportError:
        pass
    return out
