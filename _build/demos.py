"""Demo pages: the four classroom Flask apps (run in the browser) and the static demos.

Imported by build.py. Each page dict: path, title, desc, body, head, js.
"""
import json
from pathlib import Path
import datetime as _dt


def _nice_date(iso):
    d = _dt.date.fromisoformat(iso)
    return f"{d.strftime('%a')}, {d.strftime('%b')} {d.day}, {d.year}"

ROOT = Path(__file__).resolve().parent.parent
PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/"
FLASK_STACK = ["werkzeug", "jinja2", "itsdangerous", "blinker", "click", "flask"]
ARR, EXT = "&rarr;", "&nearr;"

FLASK = {
    "pizza": dict(
        packages=["sqlite3"], wheels=FLASK_STACK,
        panes=[dict(id="s1", label="Student 1", sub="phone", path="/", width=380),
               dict(id="s2", label="Student 2", sub="phone", path="/", width=380),
               dict(id="s3", label="Student 3", sub="phone", path="/", width=380)],
        add=dict(id="s", label="Student", sub="phone", path="/", width=380, start=3), add_label="Add a student",
        built="Python &middot; Flask &middot; SQLite &middot; KaTeX",
        tries=[
            "Vote on Student 1's phone in the <b>Fixed list</b> version (first and second choice). The other phones update within a few seconds.",
            "Switch a phone to <b>Open list</b> with the menu at the top and type a pizza nobody else has. Then vote for it from another phone.",
            "Try <b>Filtered list</b>: some entries are turned away at random. What does &sect;&nbsp;230(c)(2) say about a platform that filters?",
            "Open <b>Weighted</b>. The ranking formula quietly favors one topping. Is the platform still just a neutral tool?",
            "Use <b>Close Poll</b> and <b>Reset Votes</b> to run it again. In class, anyone with the link could do this, on purpose.",
        ]),
    "panopti": dict(
        packages=["sqlite3", "pillow", "charset-normalizer"], wheels=FLASK_STACK + ["reportlab"],
        panes=[dict(id="shopper", label="Shopper", sub="laptop", path="/")],
        add=None, add_label="",
        built="Python &middot; Flask &middot; SQLite &middot; ReportLab (PDF)",
        tries=[
            "Shop as you normally would: browse, open products, search. Watch the store's narration of what it is learning about you.",
            "Put something in your cart and start to check out. (Type anything; it never leaves this tab.)",
            "Switch between <b>version 1</b> (notice and choice) and <b>version 2</b> (a GDPR-style regime).",
            "In version 2, exercise your rights: download your access report as a PDF, correct your data, export it, object, ask to be erased.",
            "Decide: which version gave you more privacy, and which only gave you more paperwork?",
        ]),
    "ml-lab": dict(
        packages=["sqlite3"], wheels=FLASK_STACK,
        panes=[dict(id="team-a", label="Team A", sub="laptop", path="/"),
               dict(id="prof", label="Instructor", sub="roster", path="/instructor",
                    prelude=[dict(method="POST", path="/instructor/login", form={"password": "admin"})])],
        add=dict(id="team", label="Team", sub="laptop", path="/", start=1), add_label="Add a team",
        built="Python &middot; Flask &middot; SQLite &middot; Pyodide &middot; CodeMirror &middot; Yjs",
        tries=[
            "On the left, give your team a name and join. It appears on the instructor's roster on the right.",
            "Open assignment 0 and press <b>Run</b> (or Ctrl+Enter). The checks below the code tell you whether it worked.",
            "Work up through the table, the single neuron, and the training loop. The instructions panel explains each step.",
            "Add a second team and watch the roster track both. The instructor can open any team's code.",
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
            "On the student's phone, answer the warm-up, then a few scenarios: is it hacking, yes or no?",
            "Watch the instructor's dashboard count the answers as they arrive.",
            "Add another student and answer differently. The dashboard shows where the room splits.",
            "Look at the results grouped by theme: scraping, unauthorized access, malicious intent, and the hard cases.",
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
    cfgd = FLASK[demo_id]
    d = D[demo_id]
    c = next(x for x in C.CLASSES if x["n"] == d["n"])
    wheels = wheel_files(cfgd["wheels"])
    cfg = {
        "demo": demo_id, "scope": "../", "sw": "../sw.js", "worker": "../../assets/js/flaskbox-worker.js",
        "shim": "../../assets/js/flaskbox-shim.js", "pyodide": PYODIDE, "packages": ["markupsafe"] + cfgd["packages"],
        "wheels": [f"../../vendor/wheels/{w}" for w in wheels], "wheelNames": [pretty(w) for w in reversed(wheels)],
        "appBase": "app/", "module": "app", "env": cfgd.get("env", {}), "warmup": cfgd.get("warmup", []), "panes": cfgd["panes"], "addPersona": cfgd["add"],
    }
    add_btn = f'<button class="btn btn--sm" id="fb-add" type="button">+ {cfgd["add_label"]}</button>' if cfgd["add"] else ""
    tries = "".join(f"<li>{t}</li>" for t in cfgd["tries"])
    repo = f'<a href="{d["repo"]}" target="_blank" rel="noopener">GitHub {EXT}</a>' if d.get("repo") else f'<a href="{C.COURSE["repo"]}/tree/{C.COURSE["branch"]}/demos/{demo_id}/app" target="_blank" rel="noopener">This site\'s repository {EXT}</a>'
    n_files = len(json.loads((ROOT / "demos" / demo_id / "app" / "manifest.json").read_text())["files"])
    body = f"""<div class="dbar"><div class="wrap">
  <div>
    <div class="dbar__k"><a href="../">Demo Lab</a> &middot; <a href="../../classes/{c['n']:02d}.html">&sect;{c['n']:02d} {c['short']}</a> &middot; Runs in your browser</div>
    <h1 class="dbar__t">{d['plain']}</h1>
  </div>
  <div class="dbar__acts">
    <span class="status is-boot" id="fb-status"><i></i><span>Starting</span></span>
    <span class="dbar__k" id="fb-count">0 requests</span>
    {add_btn}
    <button class="btn btn--sm btn--ghost" id="fb-reset" type="button">Start over</button>
    <a class="btn btn--sm btn--ghost" href="#about">About this demo &darr;</a>
  </div>
</div></div>
<div class="fb">
  <div class="fb-stage" id="fb-stage">
    <div class="fb-boot" id="fb-boot">
      <p class="fb-boot__t">$ python app.py <span>&mdash; except the server is this browser tab</span></p>
      <div class="fb-step" data-step="python"><span class="k">Load Python</span><span class="d">CPython, compiled to WebAssembly</span></div>
      <div class="fb-step" data-step="packages"><span class="k">Install Flask</span><span class="d">{', '.join(pretty(w) for w in reversed(wheels))}</span></div>
      <div class="fb-step" data-step="files"><span class="k">Copy the app</span><span class="d">{n_files} files: app.py, templates, static</span></div>
      <div class="fb-step" data-step="import"><span class="k">Start the app</span><span class="d">import app</span></div>
      <p class="fb-boot__note">The first visit downloads about 10&nbsp;MB of Python, then your browser keeps it. Nothing you do here is sent anywhere.</p>
    </div>
  </div>
  <details class="fb-logwrap"><summary><span>Server log</span><span class="muted">every request, as the Flask app sees it</span></summary><div class="fb-log" id="fb-log"></div></details>
</div>
<section class="wrap dinfo" id="about">
  <div class="dinfo__main">
    <h2>{d['title']}</h2>
    <div class="prose"><p>{d['what']}</p></div>
    <h3>Try this</h3>
    <ol class="agenda">{''.join(f'<li><div>{t}</div></li>' for t in cfgd['tries'])}</ol>
    <h3>In class</h3>
    <div class="prose"><p>{d['use']}</p></div>
    <h3>How it runs on this page</h3>
    <div class="prose"><p>This is the app from class, running unchanged in your browser. <a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a> supplies Python, a service worker hands every request from the frames above to the app, and each frame keeps its own cookies, so each one acts like a separate person on a separate device. No server is involved, nothing needs installing, and it resets when you reload. To run it for a room, give students this page's link: each of them gets a private copy to explore.</p></div>
  </div>
  <div class="dinfo__side">
    <ul class="kv">
      <li><span>Class</span><span><a href="../../classes/{c['n']:02d}.html">&sect;{c['n']:02d} {c['title']}{(': ' + c['em']) if c['em'] else ''}</a></span></li>
      <li><span>Date</span><span>{_nice_date(c['date'])}</span></li>
      <li><span>Built with</span><span>{cfgd['built']}</span></li>
      <li><span>Source</span><span>{repo}</span></li>
      <li><span>Author</span><span>Nathan Reitinger</span></li>
    </ul>
    <p style="margin-top:22px"><a class="btn btn--hl" href="../../classes/{c['n']:02d}.html">Go to the class <span class="arr">{ARR}</span></a></p>
  </div>
</section>
<script type="application/json" id="fb-config">{json.dumps(cfg)}</script>"""
    return dict(path=f"demos/{demo_id}/index.html", title=d["plain"], desc=d["short"], body=body,
                js='<script src="../../assets/js/flaskbox-host.js" defer></script>\n')


def pages(C, D):
    out = [flask_page(C, D, k) for k in FLASK]
    try:
        import demos_static
        out += demos_static.pages(C, D)
    except ImportError:
        pass
    return out
