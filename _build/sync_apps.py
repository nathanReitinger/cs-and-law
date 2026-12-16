#!/usr/bin/env python3
"""Copy the classroom Flask apps into demos/<id>/app/ so they can run in the browser.

    python3 _build/sync_apps.py /path/to/course-folder

Only files tracked by each app's git repository are copied, minus databases,
secrets, deploy scripts, and tests. A few root-absolute navigations are made
relative (each patch is listed in PATCHES) so the same code works at any URL.
A manifest.json lists the files the in-browser runtime should load.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

APPS = {
    "pizza": dict(src="week4/pizza/roommates.com-demo", drop=["media/"]),
    "panopti": dict(src="week5/panopti", drop=["start.command", "media/"]),
    "ml-lab": dict(src="week6/code-env/ML-basics-groupCoding", drop=["start.command", "media/", "START-HERE.md"]),
    "is-this-hacking": dict(src="week9/questions",
                            drop=["tests/", "deploy.sh", "vercel.json", ".vercelignore", ".python-version",
                                  "requirements-dev.txt", ".env.example"]),
}

ALWAYS_DROP_SUFFIX = (".db", ".pyc", ".DS_Store", ".sqlite", ".sqlite3")
ALWAYS_DROP_NAMES = {".env", ".env.local", ".gitignore", "passwords.json", "instructor_password.txt", ".secret_key"}

# (app, file, old, new, why)
PATCHES = [
    ("pizza", "templates/index.html",
     "window.location.href = '/?variant=' + this.value;",
     "window.location.href = '{{ url_for(\"index\") }}?variant=' + this.value;",
     "The version menu builds its link with url_for instead of assuming the app sits at /."),
    ("panopti", "static/js/panopti.js",
     'window.location = "/api/rights/sar.pdf"',
     'window.location = "api/rights/sar.pdf"',
     "The access-request PDF link is relative instead of root-absolute."),
    ("panopti", "static/js/panopti.js",
     'window.location = "/api/rights/export.json"',
     'window.location = "api/rights/export.json"',
     "The data-export link is relative instead of root-absolute."),
    ("is-this-hacking", "public/static/style.css",
     '@font-face { font-family: "Roslindale"; src: url("/fonts/roslindale-variable.woff2") format("woff2"); font-weight: 200 900; font-style: normal; font-display: swap; }\n@font-face { font-family: "Roslindale"; src: url("/fonts/roslindale-variable.woff2") format("woff2"); font-weight: 200 900; font-style: italic; font-display: swap; }\n@font-face { font-family: "YaleNew"; src: url("/fonts/yalenew-roman.woff2") format("woff2"); font-weight: 400; font-style: normal; font-display: swap; }\n@font-face { font-family: "YaleNew"; src: url("/fonts/yalenew-italic.woff2") format("woff2"); font-weight: 400; font-style: italic; font-display: swap; }\n@font-face { font-family: "YaleNew"; src: url("/fonts/yalenew-bold.woff2") format("woff2"); font-weight: 700; font-style: normal; font-display: swap; }\n@font-face { font-family: "YaleNew"; src: url("/fonts/yalenew-bolditalic.woff2") format("woff2"); font-weight: 700; font-style: italic; font-display: swap; }',
     "/* Licensed fonts (Roslindale, YaleNew) are not redistributed here; the fallback serif stack applies. */",
     "The licensed display fonts are left out; the page falls back to Iowan Old Style, Palatino or Georgia."),
    ("is-this-hacking", "public/static/instructor.js",
     '  $("#share-url").textContent = SHORT_URL;\n',
     '  $("#share-url").textContent = SHORT_URL;\n'
     '  if (window.FLASKBOX) {  // in-browser copy on the course site: no shared server, so no link to hand out\n'
     '    var shareEyebrow = document.querySelector(".share .eyebrow");\n'
     '    if (shareEyebrow) shareEyebrow.textContent = "Students, in this copy";\n'
     '    $("#share-url").textContent = "The phone on the left.";\n'
     '    $("#copy-link").style.display = "none";\n'
     '  }\n',
     "In the browser copy the share panel points at the student pane instead of a link no one else can open."),
    ("is-this-hacking", "public/static/instructor.js",
     "  function drawQRs() {\n",
     "  function drawQRs() {\n    if (window.FLASKBOX) return;  // in-browser copy: no link, so no QR code\n",
     "No QR code in the browser copy, for the same reason."),
    ("is-this-hacking", "public/static/instructor.js",
     '    $("#dh-url").textContent = SHORT_URL;\n',
     '    $("#dh-url").textContent = window.FLASKBOX ? "" : SHORT_URL;\n',
     "The projector view leaves the join link out in the browser copy."),
]


def tracked(src):
    out = subprocess.run(["git", "-C", str(src), "ls-files"], capture_output=True, text=True, check=True).stdout
    return [line for line in out.splitlines() if line]


def keep(rel, drop):
    name = rel.rsplit("/", 1)[-1]
    if name in ALWAYS_DROP_NAMES or rel.endswith(ALWAYS_DROP_SUFFIX) or "__pycache__" in rel:
        return False
    return not any(rel == d or rel.startswith(d) for d in drop)


def main(course):
    course = Path(course).resolve()
    for app_id, spec in APPS.items():
        src = course / spec["src"]
        dst = ROOT / "demos" / app_id / "app"
        if dst.exists():
            shutil.rmtree(dst)
        files = [f for f in tracked(src) if keep(f, spec["drop"])]
        for f in files:
            (dst / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src / f, dst / f)
        for pid, fname, old, new, _ in PATCHES:
            if pid != app_id:
                continue
            p = dst / fname
            s = p.read_text()
            if old not in s:
                raise SystemExit(f"patch not applicable: {app_id} {fname}: {old[:50]}")
            p.write_text(s.replace(old, new))
        # The runtime loads code, templates, and static files; READMEs stay for people reading the source.
        load = [f for f in files if not f.lower().endswith((".md", ".txt")) or f.startswith("starters/") or f == "requirements.txt"]
        (dst / "manifest.json").write_text(json.dumps({"files": sorted(load)}, indent=1))
        size = sum((dst / f).stat().st_size for f in files)
        print(f"{app_id:16} {len(files):3} files  {size/1024:7.0f} KB   from {spec['src']}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT.parent)
