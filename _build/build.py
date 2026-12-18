#!/usr/bin/env python3
"""Build the CS&Law site: python3 _build/build.py

Reads content.py (course, lectures, demos, readings) and slides.json (the
links and text of every slide) and writes static HTML.
"""
import datetime as dt
import html
import hashlib
import json
import re
import struct
import sys
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import content as C  # noqa: E402
import shell as SH  # noqa: E402

SLIDES = json.loads((HERE / "slides.json").read_text())
ITEM = C.ITEM
CLASS = {c["n"]: c for c in C.CLASSES}
EXT = SH.EXT  # arrow icons, shared with the demo pages
ARR = SH.ARR
KIND_TAG = {
    "demo": "Demo &middot; on this site",
    "notebook": "Notebook &middot; Colab",
    "site": "Live site",
    "archive": "Archived site",
    "activity": "In-class activity",
    "video": "Video",
}
KIND_SHORT = {"demo": "Demo", "notebook": "Notebook", "site": "Live site", "archive": "Archive", "activity": "Activity", "video": "Video"}
DEMO_KINDS = ("demo", "notebook", "site")  # what All demos lists
NB_ITEM = {it["notebook"]: it for it in C.ITEMS if it.get("notebook")}
# Each unit of the course has its own hatching (like the materials in a section drawing).
UNITS = {"Law on law": "law", "Data/privacy": "data", "Internet": "net", "Machine Learning": "ml", "Security": "sec"}


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------
def esc(s):
    return html.escape(str(s), quote=True)


def strip_tags(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s))


def d8(iso):
    return dt.date.fromisoformat(iso)


def long_date(iso):
    d = d8(iso)
    return f"{d.strftime('%A')}, {d.strftime('%B')} {d.day}, {d.year}"


def short_date(iso):
    d = d8(iso)
    return f"{d.strftime('%b')} {d.day}"


def num(n):
    return f"{n:02d}"


def nslides(n):
    return len(SLIDES[str(n)])


def mmss(sec):
    h, rem = divmod(int(sec), 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def host(u):
    return re.sub(r"^https?://(www\.)?", "", u).split("/")[0]


def bare(u, n=58):
    s = re.sub(r"^https?://(www\.)?", "", u).rstrip("/")
    return s if len(s) <= n else s[: n - 1] + "&hellip;"


def jdump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def shot(item_id):
    for ext in ("jpg", "png", "webp"):
        if (ROOT / "assets" / "img" / "shots" / f"{item_id}.{ext}").exists():
            return f"assets/img/shots/{item_id}.{ext}"
    return ""


def img_size(rel):
    """Width and height of a JPEG or PNG file in the site, or (0, 0)."""
    try:
        b = (ROOT / rel).read_bytes()
    except OSError:
        return 0, 0
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", b[16:24])
    if b[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(b):
            if b[i] != 0xFF:
                i += 1
                continue
            m = b[i + 1]
            if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack(">HH", b[i + 5:i + 9])
                return w, h
            if m == 0xD8 or m == 0x01 or 0xD0 <= m <= 0xD7:
                i += 2
                continue
            i += 2 + struct.unpack(">H", b[i + 2:i + 4])[0]
    return 0, 0


def slide_src(n, s, thumb=False):
    return f"slides/{num(n)}/{'t/' if thumb else ''}{s:03d}.webp"


def pdf_path(n):
    return f"slides/pdf/cs-law-lecture-{num(n)}.pdf"


def pdf_mb(n):
    p = ROOT / pdf_path(n)
    return f"{p.stat().st_size / 1e6:.1f}&nbsp;MB" if p.exists() else ""


def ranges(nums):
    nums = sorted(set(nums))
    out, i = [], 0
    while i < len(nums):
        j = i
        while j + 1 < len(nums) and nums[j + 1] == nums[j] + 1:
            j += 1
        out.append(str(nums[i]) if i == j else (f"{nums[i]} and {nums[j]}" if j == i + 1 else f"{nums[i]}&ndash;{nums[j]}"))
        i = j + 1
    if len(out) == 1:
        return out[0]
    return ", ".join(out[:-1]) + " and " + out[-1]


def slides_label(slides):
    if not slides:
        return ""
    many = len(slides) > 1
    return ("slides " if many else "slide ") + ranges(slides)


def section_of(c, s):
    if s == 1:
        return "Title slide"
    name = "Opening slides"
    for nm, first in c["sections"]:
        if s >= first:
            name = nm
    return name


def section_spans(c, N):
    """(name, first slide, last slide) for each section of a deck: a section runs until the next one starts."""
    secs = c["sections"]
    return [(nm, s, (secs[i + 1][1] - 1) if i + 1 < len(secs) else N) for i, (nm, s) in enumerate(secs)]


def colab_repo(nb):
    return f"https://colab.research.google.com/github/{C.COURSE['repo_slug']}/blob/{C.COURSE['branch']}/notebooks/{nb}.ipynb"


def unit_name(c):
    """The unit a class belongs to: its title without "(a)" or "(b)"."""
    return re.sub(r"\s*\([ab]\)$", "", strip_tags(c["title"]))


def unit(c):
    return UNITS.get(unit_name(c), "law")


def meta_line(parts, cls="meta"):
    """A row of short labels, set in the mono face with rules between them."""
    return f'<p class="{cls}">' + "".join(f"<span>{p}</span>" for p in parts) + "</p>"


# ---------------------------------------------------------------------------
# page chrome
# ---------------------------------------------------------------------------
HEAD_JS = ("(function(){var d=document.documentElement,t=null;try{t=localStorage.getItem('cslaw-theme');}catch(e){}"
           "if(!t&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)t='dark';if(t)d.setAttribute('data-theme',t);"
           "if(/[?&]embed=1/.test(location.search))d.classList.add('is-embed');d.classList.remove('no-js');d.classList.add('js');})();")
# The mark: three plates of the computing stack, the top one in the accent color.
LOGO_MARK = ('<svg class="logo__mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
             '<path class="lm lm1" d="M12 13.5 22 18.5 12 23.5 2 18.5Z"/>'
             '<path class="lm" d="M12 7.75 22 12.75 12 17.75 2 12.75Z"/>'
             '<path class="lm lm3" d="M12 2 22 7 12 12 2 7Z"/></svg>')
THEME_ICON = ('<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="6.25"/>'
              '<path class="theme__half" d="M10 3.75a6.25 6.25 0 0 1 0 12.5z"/></svg>')
GH = ('<svg class="gh" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 .2a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.22 1.88.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.03 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.66 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 .2Z"/></svg>')
NAV = [("syllabus", "syllabus.html", "Syllabus"), ("lectures", "index.html#lectures", "Lectures"), ("demos", "demos/", "All demos"),
       ("admin", "admin.html", "Admin")]
# The link-preview image, with a hash of its content so that sites which cache previews fetch a new
# version after it changes.
OG_IMAGE = ("https://nathanreitinger.github.io/cs-and-law/assets/img/og.png?v="
            + hashlib.sha1((ROOT / "assets" / "img" / "og.png").read_bytes()).hexdigest()[:8])


def head(title, desc, r, extra=""):
    full = title if "CS&amp;Law" in title else f"{title} &middot; CS&amp;Law"
    return f"""<!doctype html>
<html lang="en" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{full}</title>
<meta name="description" content="{esc(strip_tags(desc))}">
<meta name="author" content="Nathan Reitinger">
<meta property="og:title" content="{esc(strip_tags(full))}">
<meta property="og:description" content="{esc(strip_tags(desc))}">
<meta property="og:type" content="website">
<meta property="og:image" content="{OG_IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f3f5f8" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#070a11" media="(prefers-color-scheme: dark)">
<link rel="icon" href="{r}assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{r}assets/fonts/instrument-serif-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{r}assets/fonts/geist-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}assets/css/site.css">
<script>{HEAD_JS}</script>
{extra}</head>
"""


def logo(r, cls="logo"):
    home = r or "./"
    return (f'<a class="{cls}" href="{home}" aria-label="CS&amp;Law, home">{LOGO_MARK}'
            f'<span class="logo__w" aria-hidden="true">CS<span class="logo__amp">&amp;</span>Law</span></a>')


def header(r, current=""):
    tabs = []
    for key, href, label in NAV:
        cur = ' aria-current="page"' if key == current else ""
        tabs.append(f'<a class="tab" href="{r}{href}"{cur}>{label}</a>')
    return f"""<a class="skip" href="#main">Skip to content</a>
<header class="mast"><div class="wrap mast__in">
  {logo(r)}
  <nav class="tabs" aria-label="Site">{''.join(tabs)}</nav>
  <button class="theme-toggle" type="button" aria-label="Switch between light and dark">{THEME_ICON}</button>
</div></header>
"""


REPOS = [("Pizza poll", "https://github.com/nathanReitinger/roommates.com-demo"),
         ("Panopti", "https://github.com/nathanReitinger/privacyWaves"),
         ("Group Python lab", "https://github.com/nathanReitinger/ML-basics-groupCoding"),
         ("simsim", "https://github.com/nathanReitinger/simsim"),
         ("Gandalf", "https://github.com/nathanReitinger/gandalf"),
         ("Dial-In 1986", "https://github.com/nathanReitinger/dialin-1986"),
         ("Stack Smash Stepper", "https://github.com/nathanReitinger/smash"),
         ("The hosted classroom apps", "https://github.com/nathanReitinger/cs-and-law/tree/main/hosted")]
FONTS_USED = "Set in Instrument Serif, Geist, and JetBrains Mono"


def footer(r, extra_js=""):
    lect = "".join(f'<li><a href="{r}classes/{num(c["n"])}.html"><span class="fn">{num(c["n"])}</span>{c["title"]}</a></li>' for c in C.CLASSES)
    site = (f'<li><a href="{r}syllabus.html">Syllabus</a></li><li><a href="{r}index.html#lectures">Lectures</a></li>'
            f'<li><a href="{r}demos/">All demos</a></li><li><a href="{r}admin.html">Admin</a></li>'
            f'<li><a href="{C.COURSE["repo"]}" target="_blank" rel="noopener">{GH}Source on GitHub{EXT}</a></li>')
    repos = "".join(f'<li><a href="{u}" target="_blank" rel="noopener">{t}{EXT}</a></li>' for t, u in REPOS)
    return f"""<footer class="foot"><div class="wrap">
  <div class="tblock">
    <div class="tb tb--id">{logo(r, "logo logo--lg")}<div class="tb__about">
      <p><b>{C.COURSE['title']}</b> ({C.COURSE['code']}), {C.COURSE['school']}, {C.COURSE['term']}.</p>
      <p>Course created, designed, and taught by <a href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger</a>.</p>
    </div></div>
    <nav class="tb" aria-label="Lectures"><p class="tb__h">Lectures</p><ul class="tb__l tb__l--lec">{lect}</ul></nav>
    <nav class="tb" aria-label="This site"><p class="tb__h">This site</p><ul class="tb__l">{site}</ul></nav>
    <div class="tb"><p class="tb__h">Demo source code</p><ul class="tb__l">{repos}</ul></div>
    <div class="tb tb--base"><span>&copy; 2026 Nathan Reitinger</span><span>No analytics or trackers</span><span>{FONTS_USED}</span></div>
  </div>
</div></footer>
<script src="{r}assets/js/site.js" defer></script>
{extra_js}</body>
</html>
"""


def write(path, title, desc, body, current="", extra_head="", extra_js=""):
    r = "../" * path.count("/")
    out = head(title, desc, r, extra_head) + "<body>\n" + header(r, current) + f'<main id="main">\n{body}\n</main>\n' + footer(r, extra_js)
    p = ROOT / path
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(versioned(out, p))
    return p


_VER = {}


def versioned(html_text, page):
    """Add ?v=<content hash> to local .css/.js links so browsers fetch new versions after a change."""
    def sub(m):
        url = m.group(2)
        f = (page.parent / url).resolve()
        if not f.is_file():
            return m.group(0)
        if f not in _VER:
            _VER[f] = hashlib.sha1(f.read_bytes()).hexdigest()[:8]
        return f'{m.group(1)}="{url}?v={_VER[f]}"'
    return re.sub(r'\b(href|src)="((?!https?:|//)[^"?#]+\.(?:css|js))"', sub, html_text)


def phead(meta, title, lede="", extra="", cls="phead"):
    """The head of a page other than the home page and the lectures."""
    lede_html = f'<p class="lede">{lede}</p>' if lede else ""
    return f"""<section class="{cls}"><div class="wrap phead__in">
  {meta_line(meta, "phead__meta")}
  <h1 class="phead__t">{title}</h1>
  {lede_html}{extra}
</div></section>"""


# ---------------------------------------------------------------------------
# links on the slides
# ---------------------------------------------------------------------------
def hidden_link(u, st=""):
    """Links that worked only during class (short links, the class's temporary servers, the old poll address)
    are not listed on the site. On a slide, their spot opens the working copy instead."""
    h = host(u)
    return bool(st) or h == "tinyurl.com" or "ngrok" in h


def resolve(u):
    """Look up a URL from a slide. Returns None for text that only looks like a link."""
    info = C.LINKS.get(u) or C.LINKS.get(u.rstrip("/"))
    if info is not None:
        if info.get("skip"):
            return None
        st = info.get("status", "")
        return dict(o=u, u=info.get("href", u), label=info.get("label"), item=info.get("item"), st=st, fam="",
                    by_lecture=info.get("by_lecture"), w=info.get("working"), x=hidden_link(info.get("href", u), st))
    if u.startswith("https://www.law.cornell.edu/definitions/uscode.php"):
        return dict(o=u, u=u, label=None, item=None, st="", fam="lii", x=False)
    if u.startswith("https://youtu.be/XA2fRRO4qug"):
        t = urllib.parse.parse_qs(urllib.parse.urlparse(u).query).get("t", ["0"])[0]
        return dict(o=u, u=u, label=None, item="whittaker", st="", fam="yt", t=int(re.sub(r"\D", "", t) or 0), x=False)
    return dict(o=u, u=u, label=None, item=None, st="", fam="", x=hidden_link(u))


def deck_links(n):
    """Unique links in a deck (in order of first appearance) and per-slide hotspots."""
    links, index, slides = [], {}, []
    for s, sl in enumerate(SLIDES[str(n)], 1):
        hs = []
        for l in sl["l"]:
            u0, x, y, w, h, lab = l[:6]
            info = resolve(u0)
            if info is None:
                continue
            if info.get("by_lecture"):
                info["item"] = info["by_lecture"].get(n)
            info.pop("by_lecture", None)
            key = info["u"]
            if key not in index:
                index[key] = len(links)
                links.append(dict(info, slides=[], rects=[]))
            li = index[key]
            L = links[li]
            if s not in L["slides"]:
                L["slides"].append(s)
            if s == L["slides"][0]:
                L["rects"].append((y, x, lab.strip().strip(";,.").strip()))
            hs.append([x, y, w, h, li])
        slides.append({"h": hs, "a": sl["t"]})
    for L in links:
        words = []
        for _, _, w in sorted(L["rects"]):
            if w and not re.fullmatch(r"\d", w) and w not in words and not w.startswith("http"):
                words.append(w)
        text = esc(" ".join(words))
        if L["fam"] == "lii":
            L["label"] = f"Definition of &ldquo;{text}&rdquo; (Title 17, Cornell LII)" if text else "Definition (Title 17, Cornell LII)"
        elif L["fam"] == "yt":
            L["label"] = f"{text or 'Whittaker keynote'}"
        elif not L["label"]:
            L["label"] = text or esc(host(L["u"]))
        del L["rects"]
    return links, slides


# Working copies that are not demos: a dead link on a slide can point to a page of this site instead.
WORKING = {"scheduler": ("admin.html#scheduler", "the Scheduler")}


# ---------------------------------------------------------------------------
# items (demos, notebooks, sites, activities, video)
# ---------------------------------------------------------------------------
def preview_cfg(it, r):
    """What the Preview button opens. Notebooks have none: Colab cannot be shown inside another page."""
    k = it["kind"]
    if k == "demo":
        return dict(t=strip_tags(it["plain"]), k="Demo", src=f"{r}{it['href']}?embed=1", open=f"{r}{it['href']}")
    if k in ("site", "archive"):
        return dict(t=strip_tags(it["plain"]), k=KIND_TAG[k], src=it["frame"], open=it["ext"])
    if k == "video":
        return dict(t=strip_tags(it["plain"]), k="Video", src=f"https://www.youtube-nocookie.com/embed/{it['yt']}?rel=0", open=f"https://www.youtube.com/watch?v={it['yt']}", video=it["yt"])
    return None


def colab_url(it):
    """The notebook's link on the slides, or (for a notebook with none) the copy in this site's repository."""
    return it.get("colab") or colab_repo(it["notebook"])


def item_href(it, r):
    """Where the item's title and picture link to."""
    k = it["kind"]
    if k == "demo":
        return f"{r}{it['href']}", ""
    if k == "notebook":
        return colab_url(it), ' target="_blank" rel="noopener"'
    if k in ("site", "archive"):
        return it["ext"], ' target="_blank" rel="noopener"'
    if k == "video":
        return f"https://www.youtube.com/watch?v={it['yt']}", ' target="_blank" rel="noopener"'
    return f"{r}classes/{num(it['lecture'])}.html#s{it['at']}", ""


def item_urls(it):
    """The raw links for this item that appear on the slides."""
    seen, out = set(), []
    for u, info in C.LINKS.items():
        if info.get("item") != it["id"] or info.get("skip") or hidden_link(info.get("href", u), info.get("status", "")):
            continue
        key = u.rstrip("/")
        if key in seen:
            continue
        seen.add(key)
        out.append((info.get("href", u), info.get("status", "")))
    return out


def colab_icon(r, w=24):
    return f'<img class="colab" src="{r}assets/img/colab.svg" alt="" width="{w}" height="{round(w * 20 / 32)}">'


def item_card(it, r, h="h3", on_page=False):
    n = it["lecture"]
    k = it["kind"]
    acts = []
    pv = preview_cfg(it, r)
    if k == "notebook":
        acts.append(f'<a class="btn btn--colab" href="{esc(colab_url(it))}" target="_blank" rel="noopener">{colab_icon(r)}Open in Colab{EXT}</a>')
        acts.append(f'<a class="btn btn--ghost" href="{r}notebooks/{it["notebook"]}.ipynb" download>Download .ipynb</a>')
    if pv:
        acts.append(f'<button class="btn btn--accent" type="button" data-pop="{esc(jdump(pv))}">Preview</button>')
    if k == "demo":
        acts.append(f'<a class="btn" href="{r}{it["href"]}">Open the demo{ARR}</a>')
    if k in ("site", "archive"):
        acts.append(f'<a class="btn" href="{esc(it["ext"])}" target="_blank" rel="noopener">Open the site{EXT}</a>')
    if k == "video":
        acts.append(f'<a class="btn" href="https://www.youtube.com/watch?v={it["yt"]}" target="_blank" rel="noopener">YouTube{EXT}</a>')
    if it.get("hosted") and it.get("repo"):
        acts.append(f'<a class="btn btn--ghost" href="{it["repo"]}" target="_blank" rel="noopener">Code from class{EXT}</a>')
        acts.append(f'<a class="btn btn--ghost" href="{SITE_REPO}/tree/main/{it["hosted"]}" target="_blank" rel="noopener">Code of this site{EXT}</a>')
    elif it.get("hosted"):
        acts.append(f'<a class="btn btn--ghost" href="{SITE_REPO}/tree/main/{it["hosted"]}" target="_blank" rel="noopener">Source code{EXT}</a>')
    elif it.get("repo"):
        acts.append(f'<a class="btn btn--ghost" href="{it["repo"]}" target="_blank" rel="noopener">Source code{EXT}</a>')
    if it["slides"]:
        target = f"#s{it['at']}" if on_page else f"{r}classes/{num(n)}.html#s{it['at']}"
        where = f'<a class="item__where" href="{target}" data-go="{it["at"]}">Lecture {n}, {slides_label(it["slides"])}</a>'
    else:
        where = f'<span class="item__where">Lecture {n} &middot; {it.get("folder", "course")} folder</span>'
    urls = item_urls(it)
    url_html = ""
    if urls:
        lis = []
        for u, st in urls:
            lis.append(f'<li><a href="{esc(u)}" target="_blank" rel="noopener">{bare(u)}</a></li>')
        url_html = f'<div class="item__urls"><span class="k">On the slide</span><ul>{"".join(lis)}</ul></div>'
    notes = ""
    if it.get("inclass"):
        notes += f'<p class="item__note"><span class="k">In class</span>{it["inclass"]}</p>'
    if it.get("sessions"):
        notes += f'<p class="item__note"><span class="k">With a class</span>{C.SESSIONS_NOTE}</p>'
    if it.get("note"):
        notes += f'<p class="item__note"><span class="k">Your data</span>{it["note"]}</p>'
    if it.get("login"):
        notes += f'<p class="item__note item__login"><span class="k">Instructor login</span>{it["login"]}</p>'
    if it.get("how"):
        notes += f'<p class="item__note"><span class="k">To run it</span>{it["how"]}</p>'
    if k in ("site",) and it.get("hosted"):
        notes += f'<p class="item__note item__addr"><span class="k">Address</span><a href="{esc(it["ext"])}" target="_blank" rel="noopener">{bare(it["ext"])}</a></p>'
    acts_html = f'<div class="item__acts">{"".join(acts)}</div>' if acts else ""
    return f"""<article class="item item--{k}" id="item-{it['id']}">
  <div class="item__top"><span class="tag tag--{k}">{KIND_TAG[k]}</span>{where}</div>
  <{h} class="item__t">{it['title']}</{h}>
  <p class="item__what">{it['what']}</p>
  <p class="item__why"><span class="k">What it teaches</span>{it['teaches']}</p>
  {notes}{url_html}
  {acts_html}
</article>"""


def item_tile(it, r, k=0, wide=False):
    """A demo on the home page: its picture, what it teaches, and where it was used."""
    n = it["lecture"]
    s = shot(it["id"])
    href, attrs = item_href(it, r)
    where = f"Lecture {n}, {slides_label(it['slides'])}" if it["slides"] else f"Lecture {n}, {it.get('folder', '')} folder"
    where_href = f"{r}classes/{num(n)}.html" + (f"#s{it['at']}" if it["slides"] else "#also")
    pv = preview_cfg(it, r)
    title_txt = esc(strip_tags(it["plain"]))
    pbtn = f'<button class="tile__pv" type="button" data-pop="{esc(jdump(pv))}" aria-label="Preview {title_txt}">Preview</button>' if pv else ""
    if s:
        w, hh = img_size(s)
        pic = f'<img src="{r}{s}" alt="" width="{w}" height="{hh}" loading="lazy" decoding="async">'
    elif it["slides"]:
        pic = f'<img src="{r}{slide_src(n, it["at"], thumb=True)}" alt="" width="384" height="216" loading="lazy" decoding="async">'
    else:
        pic = f'<span class="tile__ph">{it["title"]}</span>'
    cls = "tile" + (" tile--wide" if wide else "") + ("" if s else " tile--slide") + " rv"
    icon = EXT if attrs else ARR
    return f"""<li class="{cls}" style="--c:{k % 4}">
  <div class="tile__pic">{pic}</div>
  <div class="tile__body">
    <div class="tile__top"><span class="tag tag--{it['kind']}">{KIND_SHORT[it['kind']]}</span>{pbtn}</div>
    <h3 class="tile__t"><a href="{href}"{attrs}>{it['title']}{icon}</a></h3>
    <p class="tile__d">{it["gist"]}</p>
    <p class="tile__where"><a href="{where_href}">{where}</a></p>
  </div>
</li>"""


# ---------------------------------------------------------------------------
# readings
# ---------------------------------------------------------------------------
def reading(rd):
    bits = [x for x in (rd["a"], rd["s"]) if x]
    meta = []
    if rd["p"]:
        meta.append(f'<span class="pages"><span class="k">Assigned in class</span>{rd["p"]}</span>')
    if rd["u"]:
        meta.append(f'<a href="{esc(html.unescape(rd["u"]))}" target="_blank" rel="noopener">{host(html.unescape(rd["u"]))}{EXT}</a>')
    if rd.get("note"):
        meta.append(f'<span>{rd["note"]}</span>')
    meta_html = f'<span class="meta">{"".join(meta)}</span>' if meta else ""
    by = " &middot; ".join(bits)
    return f'<li class="reading"><span class="cite"><i>{rd["t"]}</i><span class="by">{by}</span></span>{meta_html}</li>'


RGROUPS = [  # (key, kind, label, note)
    ("readings", "req", "Required readings", ""),
    ("material", "covered", "Covered in class", "No reading was assigned for the first class; the instructor covered these in class."),
    ("optional", "opt", "Optional readings", ""),
    ("media", "media", "Media (optional)", "Podcasts, films, talks, and other media."),
    ("discussed", "disc", "Also discussed in class", "On the slides, not on the reading list."),
]
RMAIN = ("req", "covered")  # the readings a class was built on; the rest are extras


def rgroup(kind, label, note, items):
    if not items:
        return ""
    note_html = f'<p class="rgroup__note">{note}</p>' if note else ""
    return (f'<div class="rgroup rgroup--{kind}"><p class="rgroup__h"><span class="rgroup__l">{label}</span><span class="count">{len(items)}</span></p>'
            f'{note_html}<ul class="readings">{"".join(reading(x) for x in items)}</ul></div>')


def readings_html(c):
    """A class's readings: the required (or covered) ones on the left, the optional ones and media on the right."""
    main = "".join(rgroup(kind, label, note, c[key]) for key, kind, label, note in RGROUPS if kind in RMAIN)
    side = "".join(rgroup(kind, label, note, c[key]) for key, kind, label, note in RGROUPS if kind not in RMAIN)
    if main and side:
        return f'<div class="rcols"><div class="rcols__main">{main}</div><div class="rcols__side">{side}</div></div>'
    return main or side


RLEGEND = ('<ul class="rlegend" aria-label="Kinds of readings"><li class="rlegend--req">Required</li><li class="rlegend--covered">Covered in class</li>'
           '<li class="rlegend--opt">Optional</li><li class="rlegend--media">Media (optional)</li><li class="rlegend--disc">Also discussed in class</li></ul>')


def techlaw(c, cls="tl"):
    """The class's computer-science part and its law part."""
    base = cls.split()[0]
    return (f'<dl class="{cls}"><div class="{base}__row {base}__row--tech"><dt><span class="{base}__mark" aria-hidden="true"></span>Tech</dt><dd>{c["tech"]}</dd></div>'
            f'<div class="{base}__row {base}__row--law"><dt><span class="{base}__mark" aria-hidden="true">&sect;</span>Law</dt><dd>{c["law"]}</dd></div></dl>')


def objectives_list():
    return '<ol class="objs__l">' + "".join(
        f'<li><span class="obj__n" aria-hidden="true">{i:02d}</span><h4 class="obj__t">{t}</h4><p class="obj__d">{d}</p></li>'
        for i, (t, d) in enumerate(C.OBJECTIVES, 1)) + "</ol>"


def sec_head(label, title, lede="", hid=""):
    lede_html = f'<p class="sec__lede">{lede}</p>' if lede else ""
    id_attr = f' id="{hid}"' if hid else ""
    return f'<div class="sec__head"><p class="label">{label}</p><h2{id_attr}>{title}</h2>{lede_html}</div>'


# ---------------------------------------------------------------------------
# the computing stack, drawn on the home page
# ---------------------------------------------------------------------------
# Lecture 1, "The stack" (slides 40-79): each layer in the slide's own words, bottom first (slide 76).
# Each entry: the left column of the slide's table, then the lines of the right column.
# slides.json keeps only the first 500 characters of a slide's text, so for slide 76 it stops after
# "networking / middleware"; the build checks the first seven layers against it. The top three
# layers are copied from the slide itself (slides/01/076.webp).
STACK = [
    (["Hardware"], ["transistor, registers, hard disk (solid state), RAM..."]),
    (["Electricity"], ["0 or 1", "logic gates"]),
    (["Bit \u27f6 byte \u27f6 kilobyte \u27f6 megabyte \u27f6 gigabyte \u27f6", "terabyte \u27f6 petabyte..."], ["Ascii", "01101000 \u27f6 \u201ch\u201d"]),
    (["machine instructions"], ["compilers, execution environment (terminal)", "C: object code, bytecode, ..."]),
    (["OS architecture"], ["userland v. kernel", "Linus"]),
    (["programming language"], ["HTML...LaTeX...CSS???", "C \u27f6 Library \u27f6 Python \u27f6 Ruby ... (AI?)"]),
    (["networking / middleware"], ["Internet protocols", "database management systems"]),
    (["Application Programming Interface (API)"], ["cURL, brew, wget, openAI, contentClassification", "API Keys"]),
    (["applications"], ["Photoshop, Word", "GUI"]),
    (["users"], ["HCI"]),
]
STACK_SLIDE = 76
_stack_text = SLIDES["1"][STACK_SLIDE - 1]["t"]
for _name, _lines in STACK[:7]:
    assert " / ".join(_name) in _stack_text and " / ".join(_lines) in _stack_text, (_name, _lines)

PW, PH, PT = 240, 120, 9  # plate width, top-face height, thickness (SVG units)


def _rect(u, v, w, h, cls=""):
    c = f' class="{cls}"' if cls else ""
    return f'<rect x="{u:g}" y="{v:g}" width="{w:g}" height="{h:g}"{c}/>'


def _path(d, cls=""):
    c = f' class="{cls}"' if cls else ""
    return f'<path d="{d}"{c}/>'


def _circle(u, v, rad, cls=""):
    c = f' class="{cls}"' if cls else ""
    return f'<circle cx="{u:g}" cy="{v:g}" r="{rad:g}"{c}/>'


# Each plate's motif is drawn in a 100 x 100 square mapped onto the plate's top face. The plates
# overlap, so on all but the top one only the two front strips (u or v above about 64) show.
def _p_hardware():
    s = []
    for k in range(5):
        s += [_rect(5 + k * 11.5, 71, 7, 7), _rect(5 + k * 11.5, 83, 7, 7), _rect(71, 5 + k * 11.5, 7, 7), _rect(83, 5 + k * 11.5, 7, 7)]
    s += [_rect(68, 68, 26, 26, "f2"), _rect(74, 74, 14, 14)]
    return "".join(s)


def _p_electricity():
    d, x, lvl = "M3 88", 3.0, 88
    while x + 6 <= 95:
        x += 6
        lvl = 74 if lvl == 88 else 88
        d += f" H{x:g} V{lvl}"
    d2, y, lvl = "M88 3", 3.0, 88
    while y + 6 <= 63:
        y += 6
        lvl = 74 if lvl == 88 else 88
        d2 += f" V{y:g} H{lvl}"
    return _path(d) + _path(d2)


def _p_bits():
    s = []
    for k, b in enumerate("01101000"):
        v = 87 - k * 10.6
        s.append(_rect(72, v - 4, 17, 8, "f" if b == "1" else ""))
    for k in range(15):
        u = 5 + k * 4
        s.append(_path(f"M{u:g} 80 V{(92 if k % 4 == 0 else 86):g}"))
    s.append(_path("M5 80 H61"))
    return "".join(s)


def _p_instructions():
    s = [_path(f"M5 {v} H{5 + L}") for v, L in [(69, 50), (75, 32), (81, 57), (87, 24), (93, 42)]]
    s += [_path(f"M{u} 5 V{5 + L}") for u, L in [(69, 38), (75, 54), (81, 28), (87, 48), (93, 20)]]
    return "".join(s)


def _p_os():
    s = [_rect(5, 70, 90, 22), _path("M50 70 V92")]
    s += [_path(f"M{53 + k * 4:g} 70 V92", "h") for k in range(11)]
    s += [_rect(70, 5, 22, 56), _path("M70 33 H92")]
    s += [_path(f"M70 {36 + k * 4:g} H92", "h") for k in range(6)]
    return "".join(s)


def _p_languages():
    centers = [84, 62, 40, 18]
    s = [_rect(73, c - 7, 16, 14) for c in centers]
    s += [_path(f"M81 {a - 7} V{b + 7}") for a, b in zip(centers, centers[1:])]
    s += [_path("M5 81 H60", "dash"), _path("M5 87 H40", "dash")]
    return "".join(s)


def _p_network():
    pts = [(7, 82), (21, 73), (35, 88), (49, 75), (63, 86)]
    pts2 = [(80, 8), (90, 22), (74, 36), (88, 50), (76, 62)]
    s = [_path("M" + " L".join(f"{u} {v}" for u, v in seq)) for seq in (pts, pts2)]
    s += [_path("M21 73 L49 75"), _path("M90 22 L88 50"), _path("M63 86 L80 80 L76 62")]
    s += [_circle(u, v, 2.6, "node") for u, v in pts + pts2 + [(80, 80)]]
    return "".join(s)


def _p_api():
    return "".join([
        _rect(5, 72, 18, 18), _rect(43, 72, 18, 18),
        _path("M23 78 H41 M37 75.5 L41 78 L37 80.5"), _path("M43 85 H25 M29 82.5 L25 85 L29 87.5"),
        _rect(72, 5, 18, 18), _rect(72, 43, 18, 18),
        _path("M78 23 V41 M75.5 37 L78 41 L80.5 37"), _path("M85 43 V25 M82.5 29 L85 25 L87.5 29")])


def _p_apps():
    s = []
    for u0, u1 in [(4, 28), (33, 57), (62, 92)]:
        s += [_rect(u0, 68, u1 - u0, 25), _path(f"M{u0} 73 H{u1}")]
    for v0, v1 in [(4, 28), (33, 57)]:
        s += [_rect(68, v0, 25, v1 - v0), _path(f"M68 {v0 + 5} H93")]
    return "".join(s)


def _p_users():
    step = 100 / 8
    s = [_circle(a * step, b * step, 1.1, "f") for a in range(1, 8) for b in range(1, 8)]
    s += [_circle(50, 50, 16), _circle(50, 50, 30, "dash")]
    return "".join(s)


PATTERNS = [_p_hardware, _p_electricity, _p_bits, _p_instructions, _p_os, _p_languages, _p_network, _p_api, _p_apps, _p_users]
HATCH_DEFS = ('<svg class="defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>'
              '<pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
              '<rect width="4" height="4" class="hatch-bg"/><path d="M0 0V4" class="hatch-ln"/></pattern></defs></svg>')


def plate_svg(i):
    W, H, T = PW, PH, PT
    top = f"M{W / 2:g} 0 L{W} {H / 2:g} L{W / 2:g} {H} L0 {H / 2:g} Z"
    sl = f"M0 {H / 2:g} L{W / 2:g} {H} L{W / 2:g} {H + T} L0 {H / 2 + T:g} Z"
    sr = f"M{W / 2:g} {H} L{W} {H / 2:g} L{W} {H / 2 + T:g} L{W / 2:g} {H + T} Z"
    m = f"matrix({W / 200:g} {H / 200:g} {-W / 200:g} {H / 200:g} {W / 2:g} 0)"
    return (f'<svg class="plate" viewBox="0 0 {W} {H + T}" aria-hidden="true" focusable="false">'
            f'<path class="pl-sl" d="{sl}"/><path class="pl-sr" d="{sr}"/><path class="pl-top" d="{top}"/>'
            f'<g class="pl-pat" transform="{m}">{PATTERNS[i]()}</g></svg>')


def arrows(s):
    """Escape a label from the slides, with its arrows set apart (the fonts have no arrow glyphs)."""
    return esc(s).replace("\u27f6", '<span class="ar">&#10230;</span>').replace("\u201c", "&ldquo;").replace("\u201d", "&rdquo;")


def stack_figure():
    items = []
    for i, (name, lines) in enumerate(STACK):
        nm = arrows(" ".join(name))
        sep = ' <span class="lbl__sep" aria-hidden="true">/</span> '
        d = sep.join(arrows(x) for x in lines)
        items.append(f'<li class="layer" style="--i:{i}" data-i="{i}">{plate_svg(i)}'
                     f'<p class="lbl"><span class="lbl__n">{i + 1:02d}</span><span class="lbl__name">{nm}</span><span class="lbl__d">{d}</span></p></li>')
    return f'<figure class="stackfig" aria-labelledby="stackcap"><ol class="stack">{"".join(items)}</ol></figure>'


def stack_caption(r):
    c = CLASS[1]
    nm, s, e = next(x for x in section_spans(c, nslides(1)) if x[0] == "The stack")
    tech0 = c["tech"].split(";")[0]
    return (f'<div class="stackcap" id="stackcap"><span class="stackcap__t">{nm}</span>'
            f'<span class="stackcap__d">{tech0}</span>'
            f'<a class="stackcap__a" href="{r}classes/01.html#s{s}">Lecture 1, slides {s}&ndash;{e}{ARR}</a></div>')


# ---------------------------------------------------------------------------
# lecture pages: the slides, slide by slide
# ---------------------------------------------------------------------------
def deck_map(c, N):
    """The deck's sections, each drawn as a bar at its place among the slides."""
    rows = []
    for nm, s, e in section_spans(c, N):
        rng = f"{s}&ndash;{e}" if e > s else str(s)
        x = (s - 1) / N * 100
        w = (e - s + 1) / N * 100
        rows.append(f'<li><a class="deck__s" href="#s{s}" data-go="{s}" style="--x:{x:.2f}%;--w:{w:.2f}%">'
                    f'<span class="deck__nm">{nm}</span><span class="deck__r">{rng}</span><span class="deck__bar" aria-hidden="true"></span></a></li>')
    return (f'<nav class="deck" aria-label="Sections of the slides"><p class="deck__h"><span>Sections</span><span>{N} slides</span></p>'
            f'<ol class="deck__l">{"".join(rows)}</ol></nav>')


def build_lecture(c):
    n = c["n"]
    r = "../"
    N = nslides(n)
    links, slides = deck_links(n)
    prev_c, next_c = CLASS.get(n - 1), CLASS.get(n + 1)
    nav_prev = dict(n=n - 1, t=strip_tags(prev_c["title"]), href=f"{num(n - 1)}.html#s{nslides(n - 1)}", top=f"{num(n - 1)}.html") if prev_c else None
    nav_next = (dict(n=n + 1, t=strip_tags(next_c["title"]), href=f"{num(n + 1)}.html") if next_c else
                dict(n=None, t="Student presentations", href=f"{r}syllabus.html#schedule"))
    items = [it for it in C.ITEMS if it["lecture"] == n]
    on_slides = [it for it in items if it["slides"]]
    also = [it for it in items if not it["slides"]]
    per_slide = {}
    for it in on_slides:
        for s in it["slides"]:
            per_slide.setdefault(s, []).append(it["id"])
    pops = {it["id"]: preview_cfg(it, r) for it in items if preview_cfg(it, r)}
    data = dict(
        n=n, count=N, dir=f"{r}slides/{num(n)}/", sections=[[nm, s] for nm, s in c["sections"]],
        links=[dict(u="" if L.get("x") else L["u"], label=L["label"], h="" if L.get("x") else host(L["u"]), st=L["st"], x=1 if L.get("x") else 0, item=L["item"], t=L.get("t"),
                    **(dict(w=f"{r}{WORKING[L['w']][0]}", wt=WORKING[L["w"]][1]) if L.get("w") else {})) for L in links],
        slides=slides, items={str(k): v for k, v in per_slide.items()}, pops=pops,
        at={it["id"]: it["at"] for it in on_slides}, titles={it["id"]: strip_tags(it["plain"]) for it in items},
        prev=nav_prev, next=nav_next,
    )

    # thumbnails, with section labels
    firsts = {s: nm for nm, s in c["sections"]}
    strip = []
    for s in range(1, N + 1):
        if s in firsts:
            strip.append(f'<li class="vw-strip__sec" aria-hidden="true">{firsts[s]}</li>')
        marks = ""
        if s in per_slide:
            marks += '<i class="mk mk--item"></i>'
        shown = any(not links[h[4]].get("x") for h in slides[s - 1]["h"])
        if shown:
            marks += '<i class="mk mk--link"></i>'
        what = " (demo)" if s in per_slide else (" (links)" if shown else "")
        strip.append(f'<li><a class="th" href="{r}{slide_src(n, s)}" data-n="{s}" aria-label="Slide {s}{what}">'
                     f'<img src="{r}{slide_src(n, s, True)}" alt="" loading="lazy" width="384" height="216"><span class="th__n">{s}</span>'
                     + (f'<span class="th__mk">{marks}</span>' if marks else "") + '</a></li>')
    chips = "".join(f'<button type="button" class="chip" data-go="{s}"><span>{s}</span>{nm}</button>' for nm, s in c["sections"])

    # every link on the slides, once
    rows = []
    for L in sorted(links, key=lambda L: (L["slides"][0], L.get("t") or 0)):
        if L.get("x"):
            continue
        sl = slides_label(L["slides"]).capitalize()
        go = f'<a class="lk__s" href="#s{L["slides"][0]}" data-go="{L["slides"][0]}">{sl}</a>'
        when = f'<span class="lk__t">{mmss(L["t"])}</span> ' if L.get("t") is not None and L["fam"] == "yt" else ""
        rows.append(f'<li class="lk">{go}<span class="lk__l">{when}<a href="{esc(L["u"])}" target="_blank" rel="noopener">{L["label"]}{EXT}</a><span class="lk__u">{bare(L["u"], 70)}</span></span></li>')
    links_html = f"""<section class="sec" id="links"><div class="wrap">
  {sec_head("On the slides", "Links", f"Every link on the slides of lecture {n}, in slide order.")}
  <ul class="lks">{''.join(rows)}</ul>
</div></section>""" if rows else ""

    cards = "".join(item_card(it, r, on_page=True) for it in on_slides)
    items_html = f"""<section class="sec" id="demos"><div class="wrap">
  {sec_head("Used in this lecture", "Demos and other materials")}
  <div class="items">{cards}</div>
</div></section>""" if on_slides else ""
    also_html = ""
    if also:
        folder = also[0].get("folder", "")
        also_html = f"""<section class="sec" id="also"><div class="wrap">
  {sec_head("Also used in this class", "From the course folder", f"Not linked from the slides. These are in the course&rsquo;s {folder} folder.")}
  <div class="items">{''.join(item_card(it, r) for it in also)}</div>
</div></section>"""
    templates = "".join(f'<template id="tpl-{it["id"]}">{item_card(it, r, h="h4", on_page=True)}</template>' for it in on_slides)

    pn = []
    pn.append(f'<a class="pn pn--prev" href="{num(n - 1)}.html"><span class="pn__k"><span aria-hidden="true">&larr;</span> Lecture {n - 1}</span><b>{prev_c["title"]}</b></a>' if prev_c else '<span></span>')
    pn.append(f'<a class="pn pn--next" href="{num(n + 1)}.html"><span class="pn__k">Lecture {n + 1} <span aria-hidden="true">&rarr;</span></span><b>{next_c["title"]}</b></a>' if next_c else
              '<a class="pn pn--next" href="../syllabus.html#schedule"><span class="pn__k">Next <span aria-hidden="true">&rarr;</span></span><b>Student presentations</b></a>')
    jump_prev = (f'<a class="lec-jump__a" href="{nav_prev["top"]}" rel="prev"><span aria-hidden="true">&larr;</span> Lecture {n - 1}</a>' if nav_prev
                 else '<span class="lec-jump__a is-off" aria-hidden="true">&larr; Lecture</span>')
    jump_next = (f'<a class="lec-jump__a" href="{nav_next["href"]}" rel="next">Lecture {n + 1} <span aria-hidden="true">&rarr;</span></a>' if nav_next["n"]
                 else f'<a class="lec-jump__a" href="{nav_next["href"]}">Presentations <span aria-hidden="true">&rarr;</span></a>')
    nick = f'<p class="lec-nick">{c["nick"]}</p>' if c["nick"] else ""
    demos_btn = '<a class="btn btn--ghost" href="#demos">Demos</a>' if on_slides else ""
    first = slides[0]["a"] or f"Title slide of lecture {n}"
    readings = readings_html(c) or '<p class="muted">No readings were assigned for this class.</p>'
    body = f"""<section class="lec-head"><div class="wrap">
  <div class="lec-top">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html#lectures">Lectures</a><span aria-hidden="true">/</span><span>Lecture {n}</span></nav>
    <nav class="lec-jump" aria-label="Previous and next lecture">{jump_prev}<span class="lec-jump__n">{n} / {len(C.CLASSES)}</span>{jump_next}</nav>
  </div>
  <article class="lsheet u--{unit(c)}" aria-labelledby="lec-t">
    <div class="sheet__bar"><span class="sheet__n" aria-hidden="true">{num(n)}</span><time class="sheet__date" datetime="{c['date']}">{long_date(c['date'])}</time><span class="sheet__part">{c['part']}</span></div>
    <div class="lsheet__body">
      <div class="lsheet__main">
        <h1 class="lsheet__t" id="lec-t"><span class="vh">Lecture {n}: </span>{c['title']}</h1>
        {nick}
        {techlaw(c, "tl tl--lec")}
        <p class="lede">{c['desc']}</p>
        <div class="acts">
          <a class="btn btn--accent" href="#viewer">Slides ({N}){ARR}</a>
          <a class="btn" href="{r}{pdf_path(n)}" download>Download the slides (PDF, {pdf_mb(n)})</a>
          {demos_btn}
          <a class="btn btn--ghost" href="#readings">Readings</a>
        </div>
      </div>
      {deck_map(c, N)}
    </div>
  </article>
</div></section>
<section class="viewer" id="viewer" aria-label="Slides of lecture {n}"><div class="wrap">
  <div class="vw">
    <div class="vw-top"><div class="vw-chips" role="group" aria-label="Sections">{chips}</div></div>
    <div class="vw-body">
      <div class="vw-side vw-side--strip"><ol class="vw-strip" id="vw-strip">{''.join(strip)}</ol></div>
      <div class="vw-main">
        <div class="vw-stage" id="vw-stage">
          <figure class="vw-slide"><img id="vw-img" src="{r}{slide_src(n, 1)}" alt="{esc(first)}" width="1920" height="1080"><div class="vw-hot" id="vw-hot"></div></figure>
          <button class="vw-nav vw-nav--prev" type="button" data-step="-1" aria-label="Previous slide">&lsaquo;</button>
          <button class="vw-nav vw-nav--next" type="button" data-step="1" aria-label="Next slide">&rsaquo;</button>
        </div>
        <div class="vw-ctrl">
          <div class="vw-ctrl__row">
            <button class="btn btn--sm vw-prev" type="button" data-step="-1">&larr; Prev</button>
            <label class="vw-count">Slide <input id="vw-n" type="number" min="1" max="{N}" value="1" inputmode="numeric" aria-label="Slide number"> of {N}</label>
            <button class="btn btn--sm btn--accent vw-next" type="button" data-step="1">Next &rarr;</button>
            <button class="btn btn--sm btn--ghost" type="button" id="vw-full">Full screen</button>
          </div>
          <div class="vw-ctrl__meta">
            <span class="vw-sec" id="vw-sec"></span>
            <span class="vw-legend" aria-hidden="true"><span><i class="mk mk--item"></i>Demo</span><span><i class="mk mk--link"></i>Links</span></span>
            <span class="vw-keys">&larr; &rarr; keys</span>
          </div>
        </div>
      </div>
      <aside class="vw-side vw-side--panel" aria-label="About this slide"><div class="vw-panel" id="vw-panel" aria-live="polite"><noscript><p class="pn-empty">Turn on JavaScript to step through the slides here. Each thumbnail opens the full slide, and every link from the slides is listed below.</p></noscript></div></aside>
    </div>
  </div>
</div></section>
{items_html}
{also_html}
{links_html}
<section class="sec" id="readings"><div class="wrap">
  {sec_head("From the syllabus", "Readings")}
  {readings}
</div></section>
<nav class="wrap lec-pn" aria-label="Lectures">{''.join(pn)}</nav>
{templates}
<script type="application/json" id="lecture-data">{jdump(data)}</script>"""
    write(f"classes/{num(n)}.html", f"Lecture {n}: {strip_tags(c['title'])}",
          f"Slides, links, demos, and readings for lecture {n} of Computer Science and the Law: {strip_tags(c['title'])}. {strip_tags(c['desc'])}",
          body, current="lectures", extra_js=f'<script src="{r}assets/js/lecture.js" defer></script>\n')


# ---------------------------------------------------------------------------
# home
# ---------------------------------------------------------------------------
def lhead(idx, hid, title, note="", aside=""):
    """The head of a section of the home page."""
    nt = f'<p class="lhead__note">{note}</p>' if note else ""
    return (f'<header class="lhead"><span class="lhead__idx" aria-hidden="true">{idx}</span>'
            f'<div class="lhead__main"><h2 class="lhead__t" id="{hid}">{title}</h2>{nt}</div>{aside}</header>')


def lecture_row(c, r, max_slides):
    """A lecture on the home page, drawn as a sheet: the class's two parts, its title slide and its demos."""
    n = c["n"]
    N = nslides(n)
    page = f"{r}classes/{num(n)}.html"
    items = [it for it in C.ITEMS if it["lecture"] == n]
    chips = "".join(
        f'<li><a class="ichip ichip--{it["kind"]}" href="{page}{"#s" + str(it["at"]) if it["slides"] else "#also"}">'
        f'<span class="ichip__k">{KIND_SHORT[it["kind"]]}</span><span class="ichip__n">{it["plain"]}</span></a></li>'
        for it in items)
    chips_html = f'<ul class="ichips">{chips}</ul>' if chips else ""
    nick = f'<p class="sheet__nick">{c["nick"]}</p>' if c["nick"] else ""
    thumb, full = r + slide_src(n, 1, True), r + slide_src(n, 1)
    w = N / max_slides * 100
    return f"""<li class="sheet u--{unit(c)} rv" id="lecture-{n}">
  <article class="sheet__in" aria-labelledby="l{n}-t">
    <div class="sheet__bar"><span class="sheet__n" aria-hidden="true">{num(n)}</span><time class="sheet__date" datetime="{c['date']}">{long_date(c['date'])}</time><span class="sheet__part">{c['part']}</span></div>
    <div class="sheet__body">
      <div class="sheet__main">
        <h3 class="sheet__title" id="l{n}-t"><a href="{page}"><span class="vh">Lecture {n}: </span>{c['title']}</a></h3>
        {nick}
        {techlaw(c)}
        <p class="sheet__desc">{c['desc']}</p>
      </div>
      <div class="sheet__media">
        <a class="sheet__img" href="{page}" tabindex="-1" aria-hidden="true"><img src="{thumb}" srcset="{thumb} 384w, {full} 1920w" sizes="(min-width: 1241px) 384px, (min-width: 1041px) 340px, (min-width: 761px) 300px, calc(100vw - 74px)" width="384" height="216" loading="lazy" decoding="async" alt=""></a>
        <div class="dim" style="--w:{w:.1f}%"><span>{N} slides</span></div>
      </div>
      {chips_html}
    </div>
  </article>
</li>"""


def pres_sheet(r):
    P = C.PRESENTATIONS
    dates = [short_date(d) for d in P["dates"]]
    first = len(C.CLASSES) + 1
    rng = f"{first}&ndash;{first + len(dates) - 1}"
    sessions = "".join(f'<li><b>{first + k}</b><time datetime="{iso}">{d}</time></li>' for k, (d, iso) in enumerate(zip(dates, P["dates"])))
    s = shot("scheduler")
    media = ""
    if s:
        w, h = img_size(s)
        media = (f'<div class="sheet__media"><a class="sheet__img sheet__img--shot" href="{r}admin.html#scheduler" tabindex="-1" aria-hidden="true">'
                 f'<img src="{r}{s}" width="{w}" height="{h}" loading="lazy" decoding="async" alt=""></a></div>')
    return f"""<li class="sheet sheet--pres u--pres rv" id="presentations">
  <article class="sheet__in" aria-labelledby="pres-t">
    <div class="sheet__bar"><span class="sheet__n" aria-hidden="true">{rng}</span><span class="sheet__date">{", ".join(dates)}</span><span class="sheet__part">Paper &amp; presentation</span></div>
    <div class="sheet__body">
      <div class="sheet__main">
        <h3 class="sheet__title" id="pres-t">{P['title']}</h3>
        <p class="sheet__desc sheet__desc--lg">{P['desc']}</p>
        <ol class="sessions" aria-label="Classes">{sessions}</ol>
        <a class="lhead__link" href="{r}admin.html#scheduler">Scheduler: how the presentation days were assigned{ARR}</a>
      </div>
      {media}
    </div>
  </article>
</li>"""


def units_band():
    """The thirteen classes in a band: the parts of the course, its units, and each class."""
    first = len(C.CLASSES) + 1
    pres_dates = C.PRESENTATIONS["dates"]
    last = first + len(pres_dates) - 1
    parts, units = [], []
    for c in C.CLASSES:
        if parts and parts[-1][0] == c["part"]:
            parts[-1][2] = c["n"]
        else:
            parts.append([c["part"], c["n"], c["n"]])
        if units and units[-1][0] == unit_name(c):
            units[-1][3] = c["n"]
        else:
            units.append([unit_name(c), unit(c), c["n"], c["n"]])
    cells, solo = [], set()
    for o, (part, a, b) in enumerate(parts):
        order = 1 + 2 * o
        if a == b:
            solo.add(a)
        same = [u for u in units if u[2] == a and u[3] == b and u[0] == part]
        if same:
            cells.append(f'<span class="u u--part u--{same[0][1]}" style="grid-column:{a}/{b + 1};grid-row:1/3;--o:{order}">{part}</span>')
            continue
        cells.append(f'<span class="u u--part" style="grid-column:{a}/{b + 1};grid-row:1;--o:{order}">{part}</span>')
        for nm, slug, ua, ub in units:
            if a <= ua and ub <= b:
                cells.append(f'<span class="u u--unit u--{slug}" style="grid-column:{ua}/{ub + 1};grid-row:2;--o:99">{nm}</span>')
    po = 1 + 2 * len(parts)
    cells.append(f'<span class="u u--part u--pres" style="grid-column:{first}/{last + 1};grid-row:1;--o:{po}">Paper &amp; presentation</span>')
    cells.append(f'<span class="u u--unit u--pres" style="grid-column:{first}/{last + 1};grid-row:2;--o:99">{C.PRESENTATIONS["title"]}</span>')
    for c in C.CLASSES:
        n = c["n"]
        o = next(2 + 2 * k for k, p in enumerate(parts) if p[1] <= n <= p[2])
        extra = " u--solo" if n in solo else ""
        cells.append(f'<a class="u u--class u--{unit(c)}{extra}" href="#lecture-{n}" style="grid-column:{n};grid-row:3;--o:{o}" data-target="lecture-{n}">'
                     f'<b>{num(n)}</b><time datetime="{c["date"]}">{short_date(c["date"])}</time></a>')
    for k, d in enumerate(pres_dates):
        n = first + k
        cells.append(f'<a class="u u--class u--pres" href="#presentations" style="grid-column:{n};grid-row:3;--o:{po + 1}" data-target="presentations">'
                     f'<b>{n}</b><time datetime="{d}">{short_date(d)}</time></a>')
    return f'<nav class="units rv" aria-label="Classes" style="--cols:{last}">{"".join(cells)}</nav>'


def build_home():
    r = ""
    total = sum(nslides(c["n"]) for c in C.CLASSES)
    demos = [it for it in C.ITEMS if it["kind"] in DEMO_KINDS]
    kinds = {k: sum(1 for it in demos if it["kind"] == k) for k in DEMO_KINDS}
    stats = [(len(C.CLASSES), "lectures"), (total, "slides"), (len(demos), "demos"), (kinds["site"], "live websites"), (kinds["notebook"], "Colab notebooks")]
    stats_html = '<dl class="stats">' + "".join(f'<div class="stat"><dt>{l}</dt><dd>{v}</dd></div>' for v, l in stats) + "</dl>"
    strip = "".join(
        f'<li class="strip__i" style="--k:{k}"><a href="classes/{num(c["n"])}.html">'
        f'<span class="strip__meta"><b>{num(c["n"])}</b><time datetime="{c["date"]}">{short_date(c["date"])}</time></span>'
        f'<span class="strip__img"><img src="{slide_src(c["n"], 1, True)}" alt="" width="384" height="216" decoding="async"></span>'
        f'<span class="strip__t">{c["title"]}</span></a></li>'
        for k, c in enumerate(C.CLASSES))
    facts = [("Course", f"{C.COURSE['title']} ({C.COURSE['code']})"), ("School", C.COURSE["school"]),
             ("Term", f"{C.COURSE['term']}, {C.COURSE['meets']}"), ("Format", "Seminar: nine lectures, then four sessions of student presentations"),
             ("Grading", " &middot; ".join(f"{k} {v}%" for k, v in C.GRADING)),
             ("Instructor", f'<a href="{C.COURSE["profile"]}" target="_blank" rel="noopener">Nathan Reitinger{EXT}</a>')]
    facts_html = "".join(f'<div class="fact"><dt>{k}</dt><dd>{v}</dd></div>' for k, v in facts)
    mx = max(nslides(c["n"]) for c in C.CLASSES)
    sheets = "".join(lecture_row(c, r, mx) for c in C.CLASSES) + pres_sheet(r)
    order = sorted(demos, key=lambda it: (it["lecture"], it["at"] or 999))
    nd = len(order)
    tiles = "".join(item_tile(it, r, k, wide=(nd % 4 == 2 and k >= nd - 2)) for k, it in enumerate(order))
    demos_note = f"{len(demos)} demos <span aria-hidden=\"true\">&middot;</span> {kinds['site']} live websites <span aria-hidden=\"true\">&middot;</span> {kinds['notebook']} Colab notebooks"
    body = f"""<section class="hero" aria-labelledby="hero-title">
  {HATCH_DEFS}
  <div class="wrap hero__grid">
    <div class="hero__text">
      {meta_line([C.COURSE['code'], C.COURSE['school'], C.COURSE['term']], "hero__meta")}
      <h1 class="hero__title" id="hero-title"><span class="ln"><span>Computer Science</span></span> <span class="ln"><em>and the Law</em></span></h1>
      <p class="hero__lead">A seminar for law students. From the course description: it &ldquo;introduces foundational concepts underlying modern computing systems and pairs them with the legal questions they raise.&rdquo;</p>
      <p class="hero__sub">This site has the syllabus, the slides from the nine lectures with every link that was on them, and the demos used in class. The classroom apps are live websites, the notebooks open in Google Colab, and nothing needs to be installed.</p>
      <p class="hero__by">Created, designed, and taught by <a href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger</a>.</p>
      <div class="hero__acts"><a class="btn btn--accent btn--lg" href="syllabus.html">Syllabus{ARR}</a><a class="btn btn--lg" href="classes/01.html">Lecture 1{ARR}</a><a class="btn btn--ghost btn--lg" href="demos/">All demos{ARR}</a></div>
    </div>
    {stack_figure()}
    {stats_html}
    {stack_caption(r)}
  </div>
</section>
<section class="index" aria-label="The nine lectures"><div class="wrap"><ol class="strip">{strip}</ol></div></section>
<section class="layer-sec" id="course" aria-labelledby="course-h"><div class="wrap">
  {lhead("01", "course-h", "Course description", aside=f'<a class="lhead__link" href="syllabus.html">Syllabus{ARR}</a>')}
  <div class="course">
    <div class="course__abs"><p class="course__lead">{C.ABSTRACT}</p><p>{C.ABSTRACT_2}</p></div>
    <section class="objs rv" aria-labelledby="objs-h">
      <h3 class="objs__h" id="objs-h">Learning objectives</h3>
      <p class="objs__intro">By the end of the seminar, students should be able to:</p>
      {objectives_list()}
    </section>
  </div>
  <div class="factbox rv">
    <dl class="facts">{facts_html}</dl>
    <a class="more" href="syllabus.html"><span>The full syllabus: the paper, schedule, readings, and policies</span>{ARR}</a>
  </div>
</div></section>
<section class="layer-sec" id="lectures" aria-labelledby="lectures-h"><div class="wrap">
  {lhead("02", "lectures-h", "Lectures", note="Slides, links, and demos for each class", aside='<p class="lhead__aside">Each lecture page steps through the slides one at a time. The demos and links appear next to the slide where they were used.</p>')}
  {units_band()}
  <ol class="sheets">{sheets}</ol>
</div></section>
<section class="layer-sec" id="demos" aria-labelledby="demos-h"><div class="wrap">
  {lhead("03", "demos-h", "The demos used in class", note=demos_note, aside='<p class="lhead__aside">Each line says what the demo teaches. Open one directly, preview it here, or see it next to the slide where it was used.</p>')}
  <ul class="tiles">{tiles}</ul>
  <a class="more more--wide" href="demos/"><span>All demos, with what each teaches and how it was used</span>{ARR}</a>
</div></section>"""
    write("index.html", "CS&amp;Law: Computer Science and the Law",
          "The syllabus, slides, and demos from Computer Science and the Law, a seminar at Northwestern Pritzker School of Law created and taught by Nathan Reitinger.",
          body, current="")


# ---------------------------------------------------------------------------
# demos index
# ---------------------------------------------------------------------------
def build_demos_index():
    r = "../"
    groups, jumps = [], []
    demos = [it for it in C.ITEMS if it["kind"] in DEMO_KINDS]
    for c in C.CLASSES:
        n = c["n"]
        its = [it for it in demos if it["lecture"] == n]
        if not its:
            continue
        its.sort(key=lambda it: it["at"] or 999)
        count = f"{len(its)} {'demo' if len(its) == 1 else 'demos'}"
        jumps.append(f'<li><a href="#lecture-{n}"><b>{num(n)}</b><span>{c["title"]}</span></a></li>')
        groups.append(f"""<section class="dgroup u--{unit(c)}" id="lecture-{n}" aria-labelledby="dg-{n}">
  <div class="dgroup__head"><span class="dgroup__n" aria-hidden="true">{num(n)}</span><div class="dgroup__ht"><p class="dgroup__meta">Lecture {num(n)} &middot; {short_date(c['date'])}</p><h2 id="dg-{n}"><a href="../classes/{num(n)}.html">{c['title']}</a></h2></div><span class="dgroup__count">{count}</span></div>
  <div class="items">{''.join(item_card(it, r) for it in its)}</div>
</section>""")
    kinds = {k: sum(1 for it in demos if it["kind"] == k) for k in DEMO_KINDS}
    note = ('<div class="note"><span class="k">The classroom apps</span>In class, the pizza poll, Panopti, the Group Python lab, and the class poll ran on the instructor&rsquo;s laptop and were reached through temporary addresses. '
            'Each now runs as its own website on Cloudflare, so it stays up and works on phones. The pizza poll, the Python lab, and the class poll have class sessions: an instructor starts one from the bar at the bottom of the site and shares its link or QR code, and that class gets its own copy. '
            'They need no login. Gandalf&rsquo;s answer key is behind an instructor password; see <a href="../admin.html#instructors">Instructor access</a>.</div>')
    jump_html = f'<nav class="jumps" aria-label="Lectures"><ol>{"".join(jumps)}</ol></nav>'
    lede = (f"The {len(demos)} demos used in class, by lecture, each with what it teaches and how it was used. {kinds['site']} are live websites, "
            f"{kinds['notebook']} are notebooks that open in Google Colab, and {kinds['demo']} run on this site.")
    meta = [f"{len(demos)} demos", f"{kinds['site']} live websites", f"{kinds['notebook']} Colab notebooks", f"{kinds['demo']} on this site"]
    body = f"""{phead(meta, "All demos", lede, extra=note + jump_html)}
<div class="wrap dgroups">{''.join(groups)}</div>"""
    write("demos/index.html", "All demos",
          "Every demo used in Computer Science and the Law, with what each one teaches and where it was used.", body, current="demos")


# ---------------------------------------------------------------------------
# syllabus
# ---------------------------------------------------------------------------
def build_syllabus():
    toc = [("about", "Course description"), ("objectives", "Learning objectives"), ("paper", "The paper"),
           ("grading", "Grading"), ("schedule", "Schedule"), ("readings", "Readings"), ("policies", "Policies")]
    toc_html = "".join(f'<li><a href="#{k}"><span class="n">{i:02d}</span>{v}</a></li>' for i, (k, v) in enumerate(toc, 1))
    idx = {k: f"{i:02d}" for i, (k, _) in enumerate(toc, 1)}

    def h2(k, text):
        return f'<h2 class="ssec__h" id="{k}-t"><span class="ssec__n" aria-hidden="true">{idx[k]}</span>{text}</h2>'

    ptypes = "".join(f'<li><b>{t}</b><span>{d}</span></li>' for t, d in C.PAPER_TYPES)
    dl = "".join(f'<li><time class="d" datetime="{d}">{short_date(d)}</time><b>{t}</b>{f"<span>{x}</span>" if x else ""}</li>' for d, t, x in C.DEADLINES)
    sched = []

    def srow(c):
        n = c["n"]
        nick = f'<span class="sc__nick">{c["nick"]}</span>' if c["nick"] else ""
        return (f'<li class="sc u--{unit(c)}" id="class-{n}"><div class="sc__n" aria-hidden="true">{num(n)}</div>'
                f'<div class="sc__d"><b>{short_date(c["date"])}</b><span>{d8(c["date"]).strftime("%a")}</span></div>'
                f'<div class="sc__b"><p class="sc__part">Class {n} &middot; {c["part"]}</p>'
                f'<h3 class="sc__t"><a href="classes/{num(n)}.html">{c["title"]}</a>{nick}</h3>{techlaw(c, "tl tl--sched")}'
                f'<p class="sc__go"><a href="#readings-{n}">Readings</a><a href="classes/{num(n)}.html">Slides and demos{ARR}</a></p></div></li>')

    def aside(date, text, cls="sc--aside"):
        return f'<li class="sc {cls}"><div class="sc__n" aria-hidden="true"></div><div class="sc__d"><b>{date}</b></div><div class="sc__b"><p>{text}</p></div></li>'

    def pres(n, date, text):
        return (f'<li class="sc sc--pres u--pres" id="class-{n}"><div class="sc__n" aria-hidden="true">{n}</div><div class="sc__d"><b>{date}</b><span>Tue</span></div>'
                f'<div class="sc__b"><p class="sc__part">Class {n} &middot; Paper &amp; presentation</p><h3 class="sc__t">{text}</h3></div></li>')

    for c in C.CLASSES:
        sched.append(srow(c))
        if c["n"] == 8:
            sched.append(aside("Oct 20", "No class. Class 9 moved to a make-up session on Thursday, November 5."))
            sched.append(pres(10, "Oct 27", "Student presentations (a)"))
            sched.append(aside("Nov 3", "No class: day of civic service"))
    sched.append(pres(11, "Nov 10", "Student presentations (b) &middot; first draft due"))
    sched.append(pres(12, "Nov 17", "Student presentations (c)"))
    sched.append(pres(13, "Nov 24", "Student presentations (d)"))
    sched.append(aside("Dec 4", "Final paper due (end of the Law School reading period)", "sc--aside sc--due"))

    def rblock(c):
        n = c["n"]
        return (f'<article class="sylread u--{unit(c)}" id="readings-{n}" aria-labelledby="readings-{n}-t">'
                f'<header class="sylread__h"><span class="sylread__n" aria-hidden="true">{num(n)}</span>'
                f'<div class="sylread__ht"><p class="sylread__meta"><span>{long_date(c["date"])}</span> <span class="sylread__sep" aria-hidden="true">&middot;</span> <span>{c["part"]}</span></p>'
                f'<h3 id="readings-{n}-t"><a href="classes/{num(n)}.html">Class {n}: {c["title"]}</a></h3></div>'
                f'<a class="sylread__thumb" href="classes/{num(n)}.html" tabindex="-1" aria-hidden="true"><img src="{slide_src(n, 1, True)}" alt="" loading="lazy" width="384" height="216"></a></header>'
                f'<div class="sylread__body">{readings_html(c) or "<p class=muted>No readings.</p>"}</div></article>')

    reads = "".join(rblock(c) for c in C.CLASSES)
    grading = "".join(f'<li style="--w:{v}%"><b>{v}%</b><span>{k}</span></li>' for k, v in C.GRADING)
    lede = f"{C.COURSE['title']}, {C.COURSE['school']}. {C.COURSE['meets']} Created and taught by Nathan Reitinger."
    body = f"""{phead(["Syllabus", C.COURSE['code'], C.COURSE['term']], "Syllabus", lede)}
<div class="wrap syl">
  <nav class="syl__toc" aria-label="Sections"><ol>{toc_html}</ol></nav>
  <div class="syl__body">
    <section class="ssec" id="about" aria-labelledby="about-t">{h2("about", "Course description")}<div class="prose"><p>{C.ABSTRACT}</p><p>{C.ABSTRACT_2}</p></div></section>
    <section class="ssec" id="objectives" aria-labelledby="objectives-t">{h2("objectives", "Learning objectives")}<p class="muted">By the end of the seminar, students should be able to:</p>{objectives_list()}</section>
    <section class="ssec" id="paper" aria-labelledby="paper-t">{h2("paper", "The paper")}
      <div class="prose"><p>Each student writes a paper of at least 7,000 words that satisfies the research writing requirement: a topic proposal, a full first draft, written feedback from the professor, and a final draft that responds to it. Students present their papers in classes 10 through 13; the presentation days were assigned with the <a href="admin.html#scheduler">Scheduler</a>.</p></div>
      <ol class="deadlines" aria-label="Dates">{dl}</ol>
      <h3>Paper types</h3><p class="muted">From lecture 3, slide 62 (&ldquo;Empirical Law Papers&rdquo;).</p>
      <ul class="ptypes">{ptypes}</ul>
    </section>
    <section class="ssec" id="grading" aria-labelledby="grading-t">{h2("grading", "Grading")}<ul class="grading">{grading}</ul></section>
    <section class="ssec" id="schedule" aria-labelledby="schedule-t">{h2("schedule", "Schedule")}<p class="muted">Each class had a computer-science part (Tech) and a law part (Law).</p><ol class="scheds">{''.join(sched)}</ol></section>
    <section class="ssec" id="readings" aria-labelledby="readings-t">{h2("readings", "Readings, class by class")}
      <p class="rnote">These are the full readings: each link opens the whole work. In class, students read only the part listed with it (&ldquo;Assigned in class&rdquo;): a page range, sections, or the full paper.</p>
      {RLEGEND}{reads}</section>
    <section class="ssec" id="policies" aria-labelledby="policies-t">{h2("policies", "Policies")}<div class="prose policies">
      <p><b>Use of AI.</b> AI tools are permitted.</p>
      <p><b>Accessibility.</b> Students who anticipate or experience disability-related barriers work with AccessibleNU, Northwestern's accommodation office.</p>
      <p><b>Academic integrity.</b> Students follow Northwestern's academic integrity policies. Papers submitted for credit may be checked for plagiarism.</p>
      <p><b>Changes.</b> The syllabus may change with sufficient notice to students.</p>
    </div></section>
  </div>
</div>"""
    write("syllabus.html", "Syllabus", "The syllabus for Computer Science and the Law (BUSCOM 615), Northwestern Pritzker School of Law, Fall 2026.", body, current="syllabus")


SITE_REPO = "https://github.com/nathanReitinger/cs-and-law"


# ---------------------------------------------------------------------------
# admin: the tool used to run the course
# ---------------------------------------------------------------------------
def build_admin():
    S = C.SCHEDULER
    u = S["url"]
    pres = ", ".join(short_date(d) for d in C.PRESENTATIONS["dates"])
    steps = "".join(f"<li>{x}</li>" for x in S["steps"])
    hostfacts = "".join(f"<li><span>{k}</span><span>{v}</span></li>" for k, v in S["host"])

    def access_name(name, i):
        if not i:
            return name
        return f'<a href="{ITEM[i]["ext"]}" target="_blank" rel="noopener">{name}{EXT}</a>'
    access = "".join(f'<li><b>{access_name(name, i)}</b><span>{how}</span></li>' for name, i, how in C.INSTRUCTOR_ACCESS)
    shot_src = shot("scheduler")
    fig = ""
    if shot_src:
        w, h = img_size(shot_src)
        fig = (f'<figure class="admin__shot"><a href="{u}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img src="{shot_src}" alt="" width="{w}" height="{h}" loading="lazy"></a>'
               f'<figcaption>The Scheduler&rsquo;s home page: one box for students, who use their class&rsquo;s link or code, and one for instructors.</figcaption></figure>')
    lede = ("For instructors: the Scheduler, which made the schedule for the student presentations in classes 10 through 13, "
            "and how to get instructor access to the course&rsquo;s sites.")
    meta = ['<a href="#scheduler">Scheduler</a>', '<a href="#instructors">Instructor access</a>']
    body = f"""{phead(meta, "Admin", lede)}
<div class="wrap admin">
  <section class="admin__tool" id="scheduler" aria-labelledby="scheduler-t">
    <div class="admin__grid">
      <article class="item item--site">
        <div class="item__top"><span class="tag tag--site">Live site</span><a class="item__where" href="syllabus.html#schedule">Classes 10&ndash;13 &middot; {pres}</a></div>
        <h2 class="item__t" id="scheduler-t">Scheduler</h2>
        <p class="item__what">{S["what"]}</p>
        <p class="item__why"><span class="k">In this course</span>{S["course"]}</p>
        <p class="item__note"><span class="k">Who can use it</span>{S["who"]}</p>
        <p class="item__note"><span class="k">Your data</span>{S["data"]} The <a href="{u}/privacy" target="_blank" rel="noopener">Privacy page</a> lists what is stored.</p>
        <p class="item__note item__addr"><span class="k">Address</span><a href="{u}" target="_blank" rel="noopener">{bare(u)}</a></p>
        <div class="item__acts"><a class="btn btn--accent" href="{u}" target="_blank" rel="noopener">Open the Scheduler{EXT}</a><a class="btn" href="{u}/how-it-works" target="_blank" rel="noopener">How it works{EXT}</a><a class="btn btn--ghost" href="{S["repo"]}" target="_blank" rel="noopener">Source code{EXT}</a></div>
      </article>
      {fig}
    </div>
    <h3 class="admin__h">How a professor uses it</h3>
    <ol class="steps">{steps}</ol>
    <h3 class="admin__h">How it stays up</h3>
    <ul class="admin__facts">{hostfacts}</ul>
  </section>
  <section class="admin__access" id="instructors" aria-labelledby="instructors-t">
    <h2 class="admin__h2" id="instructors-t">Instructor access</h2>
    <p class="muted">Which of the course&rsquo;s sites have an instructor view, and how an instructor gets in.</p>
    <ul class="access">{access}</ul>
  </section>
</div>"""
    write("admin.html", "Admin", "The Scheduler, the app that made the schedule for the student presentations in Computer Science and the Law.", body, current="admin")


# ---------------------------------------------------------------------------
# demo shells and 404
# ---------------------------------------------------------------------------
def build_demo_pages():
    import demos as DM
    for page in DM.pages(C, ITEM):
        write(page["path"], page["title"], page["desc"], page["body"], current="demos",
              extra_head=page.get("head", ""), extra_js=page.get("js", ""))


def build_404():
    lede = ('There is no page at this address. The <a href="/cs-and-law/">home page</a> has the syllabus and every lecture, '
            'and <a href="/cs-and-law/demos/">All demos</a> lists every demo.')
    big = '<p class="phead__big" aria-hidden="true">404</p>'
    body = phead(["404"], "Page not found", lede, extra=big, cls="phead phead--404")
    write("404.html", "Not found", "Page not found.", body)
    p = ROOT / "404.html"
    s = p.read_text()
    s = s.replace('href="assets/', 'href="/cs-and-law/assets/').replace('src="assets/', 'src="/cs-and-law/assets/')
    s = re.sub(r'href="(index\.html|demos/|notebooks/|syllabus\.html|admin\.html|classes/|\./)', lambda m: 'href="/cs-and-law/' + ("" if m.group(1) == "./" else m.group(1)), s)
    p.write_text(s)


def main():
    build_home()
    for c in C.CLASSES:
        build_lecture(c)
    build_demos_index()
    build_syllabus()
    build_admin()
    build_demo_pages()
    build_404()
    print("built", len(list(ROOT.rglob("*.html"))), "html files")


if __name__ == "__main__":
    main()
