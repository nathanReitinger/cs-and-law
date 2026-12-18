#!/usr/bin/env python3
"""Check the site's own links: python3 _build/check_links.py

Reads every built HTML page (not hosted/ or code/, which are app sources) and checks that
each link, image, script, stylesheet and frame that points inside the site exists, and that
each #fragment names an id on the target page. Links inside the lecture pages' slide data
(the JSON in <script type="application/json">) are checked too. Links to other sites are
listed with a count but not fetched. Exits with status 1 if anything is broken.
"""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {"hosted", "code", "_build", ".git", "node_modules"}
ATTRS = {"href", "src", "poster", "data-src", "action"}
SLIDES = {int(k): len(v) for k, v in json.loads((ROOT / "_build" / "slides.json").read_text()).items()}


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.refs = []  # (attr, value)
        self.json_blocks = []
        self._in_json = False
        self._buf = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for k in ("id", "name"):
            if a.get(k):
                self.ids.add(a[k])
        for k, v in attrs:
            if k in ATTRS and v:
                self.refs.append((k, v))
            if k == "srcset" and v:
                for part in v.split(","):
                    url = part.strip().split(" ")[0]
                    if url:
                        self.refs.append(("srcset", url))
            if k == "data-pop" and v:
                try:
                    self.json_blocks.append(json.loads(v))
                except ValueError:
                    self.refs.append(("data-pop", "INVALID-JSON"))
        if tag == "script" and a.get("type") == "application/json":
            self._in_json, self._buf = True, []

    def handle_data(self, data):
        if self._in_json:
            self._buf.append(data)

    def handle_endtag(self, tag):
        if tag == "script" and self._in_json:
            self._in_json = False
            text = "".join(self._buf)
            try:
                self.json_blocks.append(json.loads(text))
            except ValueError:
                pass


def urls_in(obj):
    """Strings in parsed JSON that look like site paths or links."""
    if isinstance(obj, dict):
        for v in obj.values():
            yield from urls_in(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from urls_in(v)
    elif isinstance(obj, str):
        s = obj.strip()
        if re.match(r"^(https?:)?//", s) or re.match(r"^(\.\./|\./)?[\w./-]+\.(html|webp|png|jpg|jpeg|svg|pdf|ipynb|js|css|mp4|gif)(#[\w-]*)?$", s):
            yield s
        for m in re.finditer(r'(?:href|src)="([^"]+)"', s):
            yield m.group(1)


def pages():
    for p in sorted(ROOT.rglob("*.html")):
        rel = p.relative_to(ROOT)
        if rel.parts and rel.parts[0] in SKIP_DIRS:
            continue
        yield p


def main():
    parsed = {}
    for p in pages():
        pg = Page()
        pg.feed(p.read_text(encoding="utf-8"))
        parsed[p.resolve()] = pg

    def ids_of(path):
        path = path.resolve()
        if path not in parsed and path.suffix == ".html" and path.exists():
            pg = Page()
            pg.feed(path.read_text(encoding="utf-8"))
            parsed[path] = pg
        return parsed[path].ids if path in parsed else set()

    broken, external, checked = [], set(), 0
    for p, pg in list(parsed.items()):
        refs = list(pg.refs)
        for block in pg.json_blocks:
            refs += [("json", u) for u in urls_in(block)]
        for attr, raw in refs:
            url = raw.strip()
            if not url or url.startswith(("mailto:", "tel:", "javascript:", "data:", "blob:")) or "{" in url:
                continue
            parts = urlsplit(url)
            if parts.scheme in ("http", "https") or url.startswith("//"):
                external.add(url)
                continue
            if parts.scheme:
                continue
            checked += 1
            if not parts.path:  # "#frag" on the same page
                target = p
            else:
                path = unquote(parts.path)
                if path.startswith("/cs-and-law/") or path == "/cs-and-law":  # the address on GitHub Pages
                    path = "/" + path[len("/cs-and-law/"):]
                base = ROOT if path.startswith("/") else p.parent
                target = (base / path.lstrip("/")).resolve()
                if target.is_dir():
                    target = target / "index.html"
            rel = p.relative_to(ROOT)
            if attr == "json" and not target.exists():
                # JSON strings are relative to the page that shows them, or to the site root.
                alt = (ROOT / unquote(parts.path)).resolve()
                if alt.exists():
                    target = alt
            if not target.exists():
                broken.append(f"{rel}: {attr}={raw} (no file {target.relative_to(ROOT) if ROOT in target.parents else target})")
                continue
            if parts.fragment and target.suffix == ".html":
                frag = unquote(parts.fragment)
                m = re.match(r"^s(\d+)$", frag)
                lec = re.match(r"^classes/(\d\d)\.html$", str(target.relative_to(ROOT)))
                if m and lec:  # a slide number, read by the lecture page's script
                    if not 1 <= int(m.group(1)) <= SLIDES.get(int(lec.group(1)), 0):
                        broken.append(f"{rel}: {attr}={raw} (lecture {int(lec.group(1))} has no slide {m.group(1)})")
                elif frag not in ids_of(target):
                    broken.append(f"{rel}: {attr}={raw} (no id \"{frag}\" in {target.relative_to(ROOT)})")
    print(f"{len(parsed)} pages, {checked} links inside the site checked, {len(broken)} broken; {len(external)} distinct links to other sites (not fetched)")
    for b in broken:
        print("BROKEN", b)
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main())
