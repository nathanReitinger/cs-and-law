#!/usr/bin/env python3
"""Build the CS&Law site: python3 _build/build.py

Reads content.py (course, lectures, demos, readings) and slides.json (the
links and text of every slide) and writes static HTML. Notebook pages need
mistune and Pygments (see nbrender.py).
"""
import datetime as dt
import html
import hashlib
import json
import re
import sys
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import content as C  # noqa: E402

SLIDES = json.loads((HERE / "slides.json").read_text())
ITEM = C.ITEM
CLASS = {c["n"]: c for c in C.CLASSES}
EXT = '<span class="ext" aria-hidden="true">&nearr;</span>'
ARR = '<span class="arr" aria-hidden="true">&rarr;</span>'
KIND_TAG = {
    "demo": "Demo &middot; runs in your browser",
    "notebook": "Notebook",
    "site": "Live site",
    "activity": "In-class activity",
    "video": "Video",
}
NB_ITEM = {it["notebook"]: it for it in C.ITEMS if it.get("notebook")}
NB_NOTE = {
    "01-peek-inside": "Transcribed from slides 60&ndash;62 of lecture 1. In class, the code ran in a new Colab notebook; no link to that notebook was shared.",
    "02-data-basics": "A copy of the notebook linked from the slides, saved with this site.",
    "03-databases": "A copy of the notebook linked from the slides, saved with this site.",
    "08-encryption": "A copy of the notebook linked from the slides, saved with this site. Its two photos were converted from HEIC to JPEG so that browsers can show them.",
}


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


def colab_repo(nb):
    return f"https://colab.research.google.com/github/{C.COURSE['repo_slug']}/blob/{C.COURSE['branch']}/notebooks/{nb}.ipynb"


def lecture_title(c):
    return c["title"] + (f' <span class="nick">({c["nick"]})</span>' if c["nick"] else "")


# ---------------------------------------------------------------------------
# page chrome
# ---------------------------------------------------------------------------
HEAD_JS = ("(function(){var d=document.documentElement,t=null;try{t=localStorage.getItem('cslaw-theme');}catch(e){}"
           "if(!t&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)t='dark';if(t)d.setAttribute('data-theme',t);"
           "if(/[?&]embed=1/.test(location.search))d.classList.add('is-embed');d.classList.remove('no-js');d.classList.add('js');})();")
SUN = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="currentColor"/><g stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.2 3.2l1.1 1.1M11.7 11.7l1.1 1.1M3.2 12.8l1.1-1.1M11.7 4.3l1.1-1.1"/></g></svg>'
NAV = [("lectures", "index.html#lectures", "Lectures"), ("demos", "demos/", "Demos"), ("notebooks", "notebooks/", "Notebooks"),
       ("syllabus", "syllabus.html", "Syllabus"), ("teach", "teach.html", "Teaching")]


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
<meta property="og:image" content="https://nathanreitinger.github.io/cs-and-law/assets/img/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#fffaf2">
<link rel="icon" href="{r}assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{r}assets/fonts/jetbrains-mono-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}assets/css/site.css">
<script>{HEAD_JS}</script>
{extra}</head>
"""


def header(r, current=""):
    links = []
    for key, href, label in NAV:
        cur = ' aria-current="page"' if key == current else ""
        links.append(f'<a href="{r}{href}"{cur}>{label}</a>')
    return f"""<a class="skip" href="#main">Skip to content</a>
<header class="site-head"><div class="wrap site-head__in">
  <a class="logo" href="{r or './'}" aria-label="CS&amp;Law, home"><span class="logo__mark">CS&amp;Law</span></a>
  <nav class="nav" id="site-nav" aria-label="Site">{''.join(links)}</nav>
  <div class="head-tools">
    <button class="icon-btn theme-toggle" type="button" aria-label="Switch between light and dark">{SUN}</button>
    <button class="icon-btn menu-btn" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Menu"><span></span><span></span></button>
  </div>
</div></header>
"""


REPOS = [("Pizza poll", "https://github.com/nathanReitinger/roommates.com-demo"),
         ("Panopti", "https://github.com/nathanReitinger/privacyWaves"),
         ("Group Python lab", "https://github.com/nathanReitinger/ML-basics-groupCoding"),
         ("simsim", "https://github.com/nathanReitinger/simsim"),
         ("Gandalf", "https://github.com/nathanReitinger/gandalf"),
         ("Dial-In 1986", "https://github.com/nathanReitinger/dialin-1986"),
         ("Stack Smash Stepper", "https://github.com/nathanReitinger/smash")]


def footer(r, extra_js=""):
    lect = "".join(f'<li><a href="{r}classes/{num(c["n"])}.html"><span class="n">{num(c["n"])}</span>{c["title"]}</a></li>' for c in C.CLASSES)
    repos = "".join(f'<li><a href="{u}" target="_blank" rel="noopener">{t} {EXT}</a></li>' for t, u in REPOS)
    return f"""<footer class="site-foot"><div class="wrap">
  <div class="foot-grid">
    <div class="foot-about">
      <a class="logo" href="{r or './'}"><span class="logo__mark">CS&amp;Law</span></a>
      <p><b>{C.COURSE['title']}</b> ({C.COURSE['code']}), {C.COURSE['school']}, {C.COURSE['term']}.</p>
      <p>Course created, designed, and taught by <a href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger</a>.</p>
    </div>
    <div><p class="label">Lectures</p><ul class="foot-list">{lect}</ul></div>
    <div><p class="label">This site</p><ul class="foot-list">
      <li><a href="{r}demos/">Demos</a></li><li><a href="{r}notebooks/">Notebooks</a></li>
      <li><a href="{r}syllabus.html">Syllabus</a></li><li><a href="{r}teach.html">Teaching with these materials</a></li>
      <li><a href="{C.COURSE['repo']}" target="_blank" rel="noopener">Source on GitHub {EXT}</a></li></ul>
      <p class="label" style="margin-top:22px">Demo source code</p><ul class="foot-list">{repos}</ul></div>
  </div>
  <div class="foot-base"><span>&copy; 2026 Nathan Reitinger</span><span>No analytics or trackers</span><span>Set in JetBrains Mono</span></div>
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


# ---------------------------------------------------------------------------
# links on the slides
# ---------------------------------------------------------------------------
def resolve(u):
    """Look up a URL from a slide. Returns None for text that only looks like a link."""
    info = C.LINKS.get(u) or C.LINKS.get(u.rstrip("/"))
    if info is not None:
        if info.get("skip"):
            return None
        return dict(o=u, u=info.get("href", u), label=info.get("label"), item=info.get("item"), st=info.get("status", ""), fam="")
    if u.startswith("https://www.law.cornell.edu/definitions/uscode.php"):
        return dict(o=u, u=u, label=None, item=None, st="", fam="lii")
    if u.startswith("https://youtu.be/XA2fRRO4qug"):
        t = urllib.parse.parse_qs(urllib.parse.urlparse(u).query).get("t", ["0"])[0]
        return dict(o=u, u=u, label=None, item="whittaker", st="", fam="yt", t=int(re.sub(r"\D", "", t) or 0))
    return dict(o=u, u=u, label=None, item=None, st="", fam="")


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


def dead_note(L):
    if L["st"] == "class":
        return "worked only during class"
    if L["st"] == "down":
        return "now returns an error"
    return ""


# ---------------------------------------------------------------------------
# items (demos, notebooks, sites, activities, video)
# ---------------------------------------------------------------------------
def preview_cfg(it, r):
    k = it["kind"]
    if k == "demo":
        return dict(t=strip_tags(it["plain"]), k="Demo", src=f"{r}{it['href']}?embed=1", open=f"{r}{it['href']}")
    if k == "notebook":
        nb = it["notebook"]
        return dict(t=strip_tags(it["plain"]), k="Notebook", src=f"{r}notebooks/{nb}.html?embed=1", open=f"{r}notebooks/{nb}.html")
    if k == "site":
        return dict(t=strip_tags(it["plain"]), k="Live site", src=it["frame"], open=it["ext"])
    if k == "video":
        return dict(t=strip_tags(it["plain"]), k="Video", src=f"https://www.youtube-nocookie.com/embed/{it['yt']}?rel=0", open=f"https://www.youtube.com/watch?v={it['yt']}", video=it["yt"])
    return None


def item_urls(it):
    """The raw links for this item that appear on the slides."""
    seen, out = set(), []
    for u, info in C.LINKS.items():
        if info.get("item") != it["id"] or info.get("skip"):
            continue
        key = u.rstrip("/")
        if key in seen:
            continue
        seen.add(key)
        out.append((info.get("href", u), info.get("status", "")))
    return out


def item_card(it, r, h="h3", on_page=False):
    n = it["lecture"]
    k = it["kind"]
    acts = []
    pv = preview_cfg(it, r)
    if pv:
        acts.append(f'<button class="btn btn--accent" type="button" data-pop="{esc(jdump(pv))}">Preview</button>')
    if k == "demo":
        acts.append(f'<a class="btn" href="{r}{it["href"]}">Open the demo {ARR}</a>')
    if it.get("notebook"):
        nb = it["notebook"]
        acts.append(f'<a class="btn" href="{r}notebooks/{nb}.html">{"Read it here" if k == "notebook" else "Notebook version"} {ARR}</a>')
        if it.get("colab"):
            acts.append(f'<a class="btn" href="{esc(it["colab"])}" target="_blank" rel="noopener">Original in Colab {EXT}</a>')
        else:
            acts.append(f'<a class="btn" href="{colab_repo(nb)}" target="_blank" rel="noopener">Open in Colab {EXT}</a>')
        acts.append(f'<a class="btn btn--ghost" href="{r}notebooks/{nb}.ipynb" download>Download .ipynb</a>')
    if k == "site":
        acts.append(f'<a class="btn" href="{esc(it["ext"])}" target="_blank" rel="noopener">Open the site {EXT}</a>')
    if k == "video":
        acts.append(f'<a class="btn" href="https://www.youtube.com/watch?v={it["yt"]}" target="_blank" rel="noopener">YouTube {EXT}</a>')
    if it.get("repo"):
        acts.append(f'<a class="btn btn--ghost" href="{it["repo"]}" target="_blank" rel="noopener">Source code {EXT}</a>')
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
            if st:
                note = "worked only during class" if st == "class" else "now returns an error"
                lis.append(f'<li><span class="dead">{bare(u)}</span> <span class="dead-note">{note}</span></li>')
            else:
                lis.append(f'<li><a href="{esc(u)}" target="_blank" rel="noopener">{bare(u)}</a></li>')
        url_html = f'<div class="item__urls"><span class="k">On the slide</span><ul>{"".join(lis)}</ul></div>'
    if k == "video":
        url_html = f'<div class="item__urls"><span class="k">On the slides</span><ul><li>The timeline on slides 20&ndash;64 links to points in the talk.</li></ul></div>'
    extra = ""
    if it.get("origin"):
        extra += f'<p class="item__note">{it["origin"]}</p>'
    if it.get("how"):
        extra += f'<p class="item__note"><span class="k">To run it</span>{it["how"]}</p>'
    img = ""
    return f"""<article class="item item--{k}" id="item-{it['id']}">
  <div class="item__top"><span class="tag tag--{k}">{KIND_TAG[k]}</span>{where}</div>
  <{h} class="item__t">{it['title']}</{h}>
  <p class="item__what">{it['what']}</p>
  <p class="item__why"><span class="k">Why it is shown</span>{it['why']}</p>
  {extra}{url_html}
  {f'<div class="item__acts">{"".join(acts)}</div>' if acts else ''}{img}
</article>"""


def item_tile(it, r):
    """Compact card with a picture, for the home page."""
    n = it["lecture"]
    s = shot(it["id"])
    pic = f"{r}{s}" if s else (f"{r}{slide_src(n, it['at'], thumb=True)}" if it["slides"] else "")
    if it["kind"] == "demo":
        href, attrs = f"{r}{it['href']}", ""
    elif it.get("notebook"):
        href, attrs = f"{r}notebooks/{it['notebook']}.html", ""
    elif it["kind"] == "site":
        href, attrs = it["ext"], ' target="_blank" rel="noopener"'
    else:
        href, attrs = f"{r}classes/{num(n)}.html#s{it['at']}", ""
    where = f"Lecture {n}, {slides_label(it['slides'])}" if it["slides"] else f"Lecture {n}, {it.get('folder', '')} folder"
    pv = preview_cfg(it, r)
    pbtn = f'<button class="tile__pv" type="button" data-pop="{esc(jdump(pv))}" aria-label="Preview {esc(strip_tags(it["plain"]))}">Preview</button>' if pv else ""
    sents, first = re.split(r"(?<=\.)\s+(?=[A-Z<(])", strip_tags(it["what"])), ""
    for sent in sents:
        first = (first + " " + sent).strip()
        if len(first) >= 90:
            break
    pic_html = (f'<img src="{pic}" alt="" loading="lazy">' if pic else f'<span class="tile__ph">{it["title"]}</span>')
    return f"""<article class="tile tile--{it['kind']}">
  <a class="tile__pic" href="{href}"{attrs} tabindex="-1" aria-hidden="true">{pic_html}</a>
  <div class="tile__body">
    <div class="item__top"><span class="tag tag--{it['kind']}">{KIND_TAG[it['kind']].split(' &middot;')[0]}</span>{pbtn}</div>
    <h3 class="tile__t"><a href="{href}"{attrs}>{it['title']}</a></h3>
    <p class="tile__d">{esc(first)}</p>
    <a class="tile__where" href="{r}classes/{num(n)}.html{'#s' + str(it['at']) if it['slides'] else '#also'}">{where}</a>
  </div>
</article>"""


# ---------------------------------------------------------------------------
# readings
# ---------------------------------------------------------------------------
def reading(rd):
    bits = [x for x in (rd["a"], rd["s"]) if x]
    meta = []
    if rd["p"]:
        meta.append(f'<span class="pages">Pages {rd["p"]}</span>')
    if rd["u"]:
        meta.append(f'<a href="{esc(html.unescape(rd["u"]))}" target="_blank" rel="noopener">{host(html.unescape(rd["u"]))} {EXT}</a>')
    if rd.get("note"):
        meta.append(f'<span>{rd["note"]}</span>')
    meta_html = f'<span class="meta">{"".join(meta)}</span>' if meta else ""
    by = " &middot; ".join(bits)
    return f'<li class="reading"><span class="cite"><i>{rd["t"]}</i><span class="by">{by}</span></span>{meta_html}</li>'


def rgroup(label, items):
    if not items:
        return ""
    return f'<div class="rgroup"><p class="label">{label} <span class="count">{len(items)}</span></p><ul class="readings">{"".join(reading(x) for x in items)}</ul></div>'


def readings_html(c):
    return (rgroup("Assigned readings", c["readings"]) + rgroup("Material", c["material"]) + rgroup("Media", c["media"])
            + rgroup("Optional", c["optional"]) + rgroup("Also discussed in class", c["discussed"]))


# ---------------------------------------------------------------------------
# lecture pages: the slides, slide by slide
# ---------------------------------------------------------------------------
def build_lecture(c):
    n = c["n"]
    r = "../"
    N = nslides(n)
    links, slides = deck_links(n)
    items = [it for it in C.ITEMS if it["lecture"] == n]
    on_slides = [it for it in items if it["slides"]]
    also = [it for it in items if not it["slides"]]
    per_slide = {}
    for it in on_slides:
        for s in it["slides"]:
            per_slide.setdefault(s, []).append(it["id"])
    pops = {it["id"]: preview_cfg(it, r) for it in items if preview_cfg(it, r)}
    data = dict(
        n=n, count=N, dir=f"{r}slides/{num(n)}/", sections=[[nm, s] for nm, s in c["sections"]], backup=c["backup"],
        links=[dict(u=L["u"], label=L["label"], h=host(L["u"]), st=L["st"], item=L["item"], t=L.get("t")) for L in links],
        slides=slides, items={str(k): v for k, v in per_slide.items()}, pops=pops,
        at={it["id"]: it["at"] for it in on_slides}, titles={it["id"]: strip_tags(it["plain"]) for it in items},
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
        if slides[s - 1]["h"]:
            marks += '<i class="mk mk--link"></i>'
        what = " (demo)" if s in per_slide else (" (links)" if slides[s - 1]["h"] else "")
        strip.append(f'<li><a class="th" href="{r}{slide_src(n, s)}" data-n="{s}" aria-label="Slide {s}{what}">'
                     f'<img src="{r}{slide_src(n, s, True)}" alt="" loading="lazy" width="384" height="216"><span class="th__n">{s}</span>'
                     + (f'<span class="th__mk">{marks}</span>' if marks else "") + '</a></li>')
    chips = "".join(f'<button type="button" class="chip" data-go="{s}"><span>{s}</span>{nm}</button>' for nm, s in c["sections"])

    # every link on the slides, once
    rows = []
    for L in sorted(links, key=lambda L: (L["slides"][0], L.get("t") or 0)):
        sl = slides_label(L["slides"]).capitalize()
        go = f'<a class="lk__s" href="#s{L["slides"][0]}" data-go="{L["slides"][0]}">{sl}</a>'
        when = f'<span class="lk__t">{mmss(L["t"])}</span> ' if L.get("t") is not None and L["fam"] == "yt" else ""
        if L["st"]:
            item = ITEM.get(L["item"]) if L["item"] else None
            repl = f' <a class="lk__repl" href="#item-{item["id"]}">Use the copy on this site {ARR}</a>' if item else ""
            rows.append(f'<li class="lk lk--dead">{go}<span class="lk__l">{L["label"]}<span class="lk__u">{bare(L["o"], 70)} &middot; {dead_note(L)}</span></span>{repl}</li>')
        else:
            rows.append(f'<li class="lk">{go}<span class="lk__l">{when}<a href="{esc(L["u"])}" target="_blank" rel="noopener">{L["label"]} {EXT}</a><span class="lk__u">{bare(L["u"], 70)}</span></span></li>')
    links_html = f"""<section class="sec" id="links"><div class="wrap">
  <div class="sec__head"><p class="label">On the slides</p><h2>Links</h2><p class="sec__lede">Every link on the slides of lecture {n}, in slide order. Links that worked only during class point to the copy on this site.</p></div>
  <ul class="lks">{''.join(rows)}</ul>
</div></section>""" if rows else ""

    cards = "".join(item_card(it, r, on_page=True) for it in on_slides)
    items_html = f"""<section class="sec sec--items" id="demos"><div class="wrap">
  <div class="sec__head"><p class="label">Used in this lecture</p><h2>Demos, notebooks, and sites</h2></div>
  <div class="items">{cards}</div>
</div></section>""" if on_slides else ""
    also_html = ""
    if also:
        also_html = f"""<section class="sec" id="also"><div class="wrap">
  <div class="sec__head"><p class="label">Also used in this class</p><h2>From the course folder</h2><p class="sec__lede">Not linked from the slides. These are in the course's {also[0].get('folder', '')} folder.</p></div>
  <div class="items">{''.join(item_card(it, r) for it in also)}</div>
</div></section>"""
    templates = "".join(f'<template id="tpl-{it["id"]}">{item_card(it, r, h="h4", on_page=True)}</template>' for it in on_slides)

    prev_c, next_c = CLASS.get(n - 1), CLASS.get(n + 1)
    pn = []
    pn.append(f'<a class="pn pn--prev" href="{num(n - 1)}.html"><span class="label">&larr; Lecture {n - 1}</span><b>{prev_c["title"]}</b></a>' if prev_c else '<span></span>')
    pn.append(f'<a class="pn pn--next" href="{num(n + 1)}.html"><span class="label">Lecture {n + 1} &rarr;</span><b>{next_c["title"]}</b></a>' if next_c else
              f'<a class="pn pn--next" href="../syllabus.html#schedule"><span class="label">Next &rarr;</span><b>Student presentations</b></a>')
    first = slides[0]["a"] or f"Title slide of lecture {n}"
    body = f"""<section class="lec-head"><div class="wrap">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html#lectures">Lectures</a><span>/</span><span>Lecture {n}</span></nav>
  <p class="label">Lecture {num(n)} &middot; {long_date(c['date'])} &middot; {c['part']}</p>
  <h1>{c['title']}</h1>
  {f'<p class="lec-nick">{c["nick"]}</p>' if c['nick'] else ''}
  <p class="lec-tech"><span>Tech</span>{c['tech']}</p>
  <p class="lede">{c['desc']}</p>
  <div class="acts">
    <a class="btn btn--accent" href="#viewer">Slides ({N}) {ARR}</a>
    <a class="btn" href="{r}{pdf_path(n)}" download>Download the slides (PDF, {pdf_mb(n)})</a>
    {'<a class="btn btn--ghost" href="#demos">Demos and notebooks</a>' if on_slides else ''}
    <a class="btn btn--ghost" href="#readings">Readings</a>
  </div>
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
          <button class="btn btn--sm" type="button" data-step="-1">&larr; Prev</button>
          <label class="vw-count">Slide <input id="vw-n" type="number" min="1" max="{N}" value="1" inputmode="numeric" aria-label="Slide number"> of {N}</label>
          <button class="btn btn--sm btn--accent" type="button" data-step="1">Next &rarr;</button>
          <span class="vw-sec" id="vw-sec"></span>
          <span class="vw-keys">&larr; &rarr; keys</span>
          <button class="btn btn--sm btn--ghost" type="button" id="vw-full">Full screen</button>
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
  <div class="sec__head"><p class="label">From the syllabus</p><h2>Readings</h2></div>
  {readings_html(c) or '<p class="muted">No readings were assigned for this class.</p>'}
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
def lecture_row(c, r=""):
    n = c["n"]
    items = [it for it in C.ITEMS if it["lecture"] == n]
    chips = "".join(
        f'<a class="ichip ichip--{it["kind"]}" href="{r}classes/{num(n)}.html{"#s" + str(it["at"]) if it["slides"] else "#also"}">{it["plain"]}</a>'
        for it in items)
    return f"""<li class="lrow">
  <a class="lrow__thumb" href="{r}classes/{num(n)}.html" tabindex="-1" aria-hidden="true"><img src="{r}{slide_src(n, 1, True)}" alt="" loading="lazy" width="384" height="216"></a>
  <div class="lrow__body">
    <p class="lrow__meta"><span class="lrow__n">{num(n)}</span><span>{short_date(c['date'])}</span><span>{c['part']}</span><span>{nslides(n)} slides</span></p>
    <h3 class="lrow__t"><a href="{r}classes/{num(n)}.html">{lecture_title(c)}</a></h3>
    <p class="lrow__tech"><span>Tech</span>{c['tech']}</p>
    <p class="lrow__d">{c['desc']}</p>
    {f'<p class="lrow__items">{chips}</p>' if chips else ''}
  </div>
</li>"""


def build_home():
    r = ""
    total = sum(nslides(c["n"]) for c in C.CLASSES)
    kinds = {k: sum(1 for it in C.ITEMS if it["kind"] == k) for k in KIND_TAG}
    tiles = "".join(f'<a class="hero-slide" href="classes/{num(c["n"])}.html" style="--i:{i}"><img src="{slide_src(c["n"], 1, True)}" alt="Lecture {c["n"]}: {esc(strip_tags(c["title"]))}" width="384" height="216"><span>{num(c["n"])}</span></a>'
                    for i, c in enumerate(C.CLASSES))
    rows = "".join(lecture_row(c, r) for c in C.CLASSES)
    pres = C.PRESENTATIONS
    pres_dates = ", ".join(short_date(d) for d in pres["dates"])
    order = sorted(C.ITEMS, key=lambda it: (it["lecture"], it["at"] or 999))
    tiles_items = "".join(item_tile(it, r) for it in order if it["kind"] != "activity")
    objectives = "".join(f"<li><b>{t}</b><span>{d}</span></li>" for t, d in C.OBJECTIVES)
    body = f"""<section class="hero"><div class="wrap hero__in">
  <div class="hero__text">
    <p class="pill-label">{C.COURSE['code']} &middot; {C.COURSE['school']} &middot; {C.COURSE['term']}</p>
    <h1>Computer Science <span class="accent">and the Law</span></h1>
    <p class="hero__p">A seminar for law students. From the course description: it &ldquo;introduces foundational concepts underlying modern computing systems and pairs them with the legal questions they raise.&rdquo;</p>
    <p class="hero__p">This site has the slides from the nine lectures, with every link that was on them, and working copies of the demos and notebooks used in class. The demos run in your browser, so there is nothing to install.</p>
    <p class="hero__by">Created, designed, and taught by <a href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger</a>.</p>
    <div class="acts"><a class="btn btn--accent btn--lg" href="classes/01.html">Lecture 1 {ARR}</a><a class="btn btn--lg" href="demos/">Demos and notebooks</a><a class="btn btn--lg btn--ghost" href="syllabus.html">Syllabus</a></div>
  </div>
  <div class="hero__slides" aria-label="The nine lectures">{tiles}</div>
</div>
<div class="wrap"><ul class="stats">
  <li><b>9</b><span>lectures</span></li><li><b>{total}</b><span>slides</span></li><li><b>{kinds['demo']}</b><span>demos that run in your browser</span></li>
  <li><b>{len(NB_ITEM)}</b><span>notebooks</span></li><li><b>{kinds['site']}</b><span>live sites</span></li></ul></div>
</section>
<section class="sec" id="lectures"><div class="wrap">
  <div class="sec__head"><p class="label">Lectures</p><h2>Slides, links, and demos for each class</h2><p class="sec__lede">Each lecture page steps through the slides one at a time. The demos, notebooks, and links appear next to the slide where they were used.</p></div>
  <ol class="lrows">{rows}
    <li class="lrow lrow--pres"><div class="lrow__thumb lrow__thumb--blank" aria-hidden="true"><span>10&ndash;13</span></div><div class="lrow__body">
      <p class="lrow__meta"><span class="lrow__n">10&ndash;13</span><span>{pres_dates}</span><span>Paper &amp; presentation</span></p>
      <h3 class="lrow__t">{pres['title']}</h3><p class="lrow__d">{pres['desc']}</p></div></li>
  </ol>
</div></section>
<section class="sec sec--tint" id="demos"><div class="wrap">
  <div class="sec__head"><p class="label">Demos, notebooks, and sites</p><h2>Everything used in class</h2><p class="sec__lede">Open any of them directly, or preview it here. Each one links to the slide where it was used.</p></div>
  <div class="tiles">{tiles_items}</div>
  <p class="more"><a class="btn" href="demos/">All demos, with why each is shown {ARR}</a></p>
</div></section>
<section class="sec" id="about"><div class="wrap about">
  <div class="sec__head"><p class="label">About the course</p><h2>Course description</h2></div>
  <div class="about__grid">
    <div class="prose"><p>{C.ABSTRACT}</p><p>{C.ABSTRACT_2}</p></div>
    <div class="card about__card">
      <p class="label">Learning objectives</p>
      <p class="muted small">By the end of the seminar, students should be able to:</p>
      <ol class="objs">{objectives}</ol>
    </div>
  </div>
  <ul class="facts">
    <li><span>Course</span>{C.COURSE['title']} ({C.COURSE['code']})</li>
    <li><span>School</span>{C.COURSE['school']}</li>
    <li><span>Term</span>{C.COURSE['term']}, {C.COURSE['meets']}</li>
    <li><span>Format</span>Seminar: nine lectures, then four sessions of student presentations</li>
    <li><span>Grading</span>{' &middot; '.join(f'{k} {v}%' for k, v in C.GRADING)}</li>
    <li><span>Instructor</span><a href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger {EXT}</a></li>
  </ul>
</div></section>"""
    write("index.html", "CS&amp;Law: Computer Science and the Law",
          "Slides, demos, notebooks, and readings from Computer Science and the Law, a seminar at Northwestern Pritzker School of Law created and taught by Nathan Reitinger.",
          body, current="lectures")


# ---------------------------------------------------------------------------
# demos index
# ---------------------------------------------------------------------------
def build_demos_index():
    r = "../"
    groups = []
    for c in C.CLASSES:
        its = [it for it in C.ITEMS if it["lecture"] == c["n"]]
        if not its:
            continue
        its.sort(key=lambda it: it["at"] or 999)
        groups.append(f"""<section class="dgroup" id="lecture-{c['n']}">
  <div class="dgroup__head"><p class="label">Lecture {num(c['n'])} &middot; {short_date(c['date'])}</p><h2><a href="../classes/{num(c['n'])}.html">{c['title']}</a></h2></div>
  <div class="items">{''.join(item_card(it, r) for it in its)}</div>
</section>""")
    kinds = {k: sum(1 for it in C.ITEMS if it["kind"] == k) for k in KIND_TAG}
    body = f"""<section class="phead"><div class="wrap">
  <p class="label">Demos, notebooks, and sites</p>
  <h1>Everything used in class</h1>
  <p class="lede">Listed by lecture, each with the slide where it was used and why it is shown there. {kinds['demo']} demos run in your browser, {len(NB_ITEM)} notebooks can be read here or opened in Google Colab, and {kinds['site']} live sites open directly.</p>
  <div class="note"><span class="k">About the in-browser demos</span>The pizza poll, Panopti, the group Python lab, and the class poll are the Flask apps used in class. Here they run inside your browser: <a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a> provides Python, and a service worker passes each page request to the app. There is nothing to install or start. Each visitor gets a separate copy that resets on reload, and nothing typed into it leaves the browser.</div>
</div></section>
<div class="wrap dgroups">{''.join(groups)}</div>"""
    write("demos/index.html", "Demos, notebooks, and sites",
          "Every demo, notebook, and site used in Computer Science and the Law, with the slide where each was used and why.", body, current="demos")


# ---------------------------------------------------------------------------
# notebooks
# ---------------------------------------------------------------------------
def build_notebooks():
    import nbrender
    r = "../"
    cards = []
    for nb, it in sorted(NB_ITEM.items()):
        src = ROOT / "notebooks" / f"{nb}.ipynb"
        cells, toc, count = nbrender.render(src)
        n = it["lecture"]
        title = "Peek inside print(&ldquo;hi&rdquo;)" if nb == "01-peek-inside" else it["title"]
        acts = []
        if it.get("colab"):
            acts.append(f'<a class="btn btn--accent" href="{esc(it["colab"])}" target="_blank" rel="noopener">Open the original in Colab {EXT}</a>')
            acts.append(f'<a class="btn" href="{colab_repo(nb)}" target="_blank" rel="noopener">Open this copy in Colab {EXT}</a>')
        else:
            acts.append(f'<a class="btn btn--accent" href="{colab_repo(nb)}" target="_blank" rel="noopener">Open in Colab {EXT}</a>')
        acts.append(f'<a class="btn" href="{nb}.ipynb" download>Download .ipynb</a>')
        if it["kind"] == "demo":
            acts.append(f'<a class="btn btn--ghost" href="{r}{it["href"]}">In-browser version {ARR}</a>')
        acts.append(f'<a class="btn btn--ghost" href="{r}classes/{num(n)}.html#s{it["at"]}">In the slides {ARR}</a>')
        toc_html = "".join(f'<li class="l{lv}"><a href="#cell-{i}" data-cell="{i}">{esc(t)}</a></li>' for i, lv, t in toc)
        body = f"""<section class="phead phead--nb"><div class="wrap">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="./">Notebooks</a><span>/</span><span>{title}</span></nav>
  <p class="label">Notebook &middot; Lecture {num(n)}, {slides_label(it['slides'])} &middot; {count} cells</p>
  <h1>{title}</h1>
  <p class="lede">{it['what']}</p>
  <p class="nb-why"><span class="k">Why it is shown</span>{it['why']}</p>
  <div class="acts">{''.join(acts)}</div>
  <p class="micro muted">{NB_NOTE.get(nb, '')}</p>
</div></section>
<section class="nbv" id="nbv" data-count="{count}"><div class="wrap">
  <div class="nbv-bar">
    <div class="seg" role="group" aria-label="View"><button type="button" data-mode="step" aria-pressed="true">Step through</button><button type="button" data-mode="all" aria-pressed="false">All cells</button></div>
    <div class="nbv-step">
      <button class="btn btn--sm" type="button" data-nb="prev">&larr; Previous</button>
      <span class="nbv-count" id="nbv-count">{count} cells</span>
      <button class="btn btn--sm btn--accent" type="button" data-nb="next">Next cell &rarr;</button>
    </div>
    <span class="nbv-keys">&larr; &rarr; keys</span>
    <a class="btn btn--sm btn--ghost nbv-dl" href="{nb}.ipynb" download>Download .ipynb</a>
    <div class="nbv-prog" aria-hidden="true"><i id="nbv-prog"></i></div>
  </div>
  <div class="nbv-grid">
    {f'<nav class="nbv-toc" aria-label="Notebook outline"><p class="label">Outline</p><ol>{toc_html}</ol></nav>' if toc_html else '<div></div>'}
    <div class="nbv-cells" id="nbv-cells">{cells}</div>
  </div>
</div></section>"""
        write(f"notebooks/{nb}.html", f"{strip_tags(title)} (notebook)", f"{strip_tags(it['what'])}", body, current="notebooks",
              extra_js=f'<script src="{r}assets/js/nbview.js" defer></script>\n')
        open_btn = (f'<a class="btn" href="{esc(it["colab"])}" target="_blank" rel="noopener">Original in Colab {EXT}</a>' if it.get("colab")
                    else f'<a class="btn" href="{colab_repo(nb)}" target="_blank" rel="noopener">Open in Colab {EXT}</a>')
        cards.append(f"""<article class="item item--notebook">
  <div class="item__top"><span class="tag tag--notebook">Notebook &middot; {count} cells</span><a class="item__where" href="{r}classes/{num(n)}.html#s{it['at']}">Lecture {n}, {slides_label(it['slides'])}</a></div>
  <h2 class="item__t"><a href="{nb}.html">{title}</a></h2>
  <p class="item__what">{it['what']}</p>
  <p class="item__note">{NB_NOTE.get(nb, '')}</p>
  <div class="item__acts"><a class="btn btn--accent" href="{nb}.html">Read it here {ARR}</a>{open_btn}<a class="btn btn--ghost" href="{nb}.ipynb" download>Download .ipynb</a></div>
</article>""")
    body = f"""<section class="phead"><div class="wrap">
  <p class="label">Notebooks</p>
  <h1>The notebooks from class</h1>
  <p class="lede">Each notebook can be read here one cell at a time, downloaded, or opened in Google Colab to run. The &ldquo;original&rdquo; links are the ones on the slides.</p>
</div></section>
<div class="wrap"><div class="items items--one">{''.join(cards)}</div></div>"""
    write("notebooks/index.html", "Notebooks", "The Jupyter notebooks used in Computer Science and the Law: read them here, download them, or open them in Colab.", body, current="notebooks")


# ---------------------------------------------------------------------------
# syllabus
# ---------------------------------------------------------------------------
def build_syllabus():
    toc = [("about", "Course description"), ("objectives", "Learning objectives"), ("rules", "Ground rules"), ("paper", "The paper"),
           ("grading", "Grading"), ("schedule", "Schedule"), ("readings", "Readings"), ("policies", "Policies")]
    toc_html = "".join(f'<li><a href="#{k}"><span class="n">{i:02d}</span>{v}</a></li>' for i, (k, v) in enumerate(toc, 1))
    objectives = "".join(f"<li><b>{t}</b><span>{d}</span></li>" for t, d in C.OBJECTIVES)
    rules = "".join(f"<li>{x}</li>" for x in C.GROUND_RULES)
    ptypes = "".join(f'<li><b>{t}</b><span>{d}</span></li>' for t, d in C.PAPER_TYPES)
    dl = "".join(f'<li><span class="d">{short_date(d)}</span><b>{t}</b>{f"<span>{x}</span>" if x else ""}</li>' for d, t, x in C.DEADLINES)
    sched = []
    for c in C.CLASSES:
        sched.append(f'<tr><td class="n">{num(c["n"])}</td><td class="d">{short_date(c["date"])}</td><td class="t"><a href="classes/{num(c["n"])}.html">{c["title"]}</a>'
                     f'<span class="part">{c["part"]}{(" &middot; " + c["nick"]) if c["nick"] else ""}</span><span class="tech">Tech: {c["tech"]}</span></td></tr>')
        if c["n"] == 8:
            sched.append('<tr class="aside"><td class="n"></td><td class="d">Oct 20</td><td class="t">No class. Class 9 moved to a make-up session on Thursday, November 5.</td></tr>')
            sched.append('<tr class="pres"><td class="n">10</td><td class="d">Oct 27</td><td class="t">Student presentations (a)</td></tr>')
            sched.append('<tr class="aside"><td class="n"></td><td class="d">Nov 3</td><td class="t">No class: day of civic service</td></tr>')
    sched.append('<tr class="pres"><td class="n">11</td><td class="d">Nov 10</td><td class="t">Student presentations (b) &middot; first draft due</td></tr>')
    sched.append('<tr class="pres"><td class="n">12</td><td class="d">Nov 17</td><td class="t">Student presentations (c)</td></tr>')
    sched.append('<tr class="pres"><td class="n">13</td><td class="d">Nov 24</td><td class="t">Student presentations (d)</td></tr>')
    sched.append('<tr class="aside"><td class="n"></td><td class="d">Dec 4</td><td class="t">Final paper due (end of the Law School reading period)</td></tr>')
    reads = "".join(f'<div class="sylread"><h3><a href="classes/{num(c["n"])}.html">{num(c["n"])} &middot; {c["title"]}</a> <span class="muted">{short_date(c["date"])}</span></h3>{readings_html(c) or "<p class=muted>No readings.</p>"}</div>'
                    for c in C.CLASSES)
    grading = "".join(f'<li style="--w:{v}%"><b>{v}%</b><span>{k}</span></li>' for k, v in C.GRADING)
    body = f"""<section class="phead"><div class="wrap">
  <p class="label">Syllabus &middot; {C.COURSE['code']} &middot; {C.COURSE['term']}</p>
  <h1>Syllabus</h1>
  <p class="lede">{C.COURSE['title']}, {C.COURSE['school']}. {C.COURSE['meets']} Created and taught by Nathan Reitinger.</p>
</div></section>
<div class="wrap syl">
  <nav class="syl__toc" aria-label="Sections"><ol>{toc_html}</ol></nav>
  <div class="syl__body">
    <section id="about"><h2>Course description</h2><div class="prose"><p>{C.ABSTRACT}</p><p>{C.ABSTRACT_2}</p></div></section>
    <section id="objectives"><h2>Learning objectives</h2><p class="muted">By the end of the seminar, students should be able to:</p><ol class="objs">{objectives}</ol></section>
    <section id="rules"><h2>Ground rules</h2><ul class="rules">{rules}</ul></section>
    <section id="paper"><h2>The paper</h2>
      <div class="prose"><p>Each student writes a paper of at least 7,000 words that satisfies the research writing requirement: a topic proposal, a full first draft, written feedback from the professor, and a final draft that responds to it. Students present their papers in classes 10 through 13.</p></div>
      <ul class="deadlines">{dl}</ul>
      <h3>Paper types</h3><p class="muted">From lecture 3, slide 62 (&ldquo;Empirical Law Papers&rdquo;).</p>
      <ul class="ptypes">{ptypes}</ul>
    </section>
    <section id="grading"><h2>Grading</h2><ul class="grading">{grading}</ul></section>
    <section id="schedule"><h2>Schedule</h2><table class="sched"><thead><tr><th>#</th><th>Date</th><th>Class</th></tr></thead><tbody>{''.join(sched)}</tbody></table></section>
    <section id="readings"><h2>Readings, class by class</h2>{reads}</section>
    <section id="policies"><h2>Policies</h2><div class="prose">
      <p><b>Use of AI.</b> AI tools are permitted.</p>
      <p><b>Accessibility.</b> Students who anticipate or experience disability-related barriers work with AccessibleNU, Northwestern's accommodation office.</p>
      <p><b>Academic integrity.</b> Students follow Northwestern's academic integrity policies. Papers submitted for credit may be checked for plagiarism.</p>
      <p><b>Changes.</b> The syllabus may change with sufficient notice to students.</p>
    </div></section>
  </div>
</div>"""
    write("syllabus.html", "Syllabus", "The syllabus for Computer Science and the Law (BUSCOM 615), Northwestern Pritzker School of Law, Fall 2026.", body, current="syllabus")


# ---------------------------------------------------------------------------
# teaching notes
# ---------------------------------------------------------------------------
SITE_REPO = "https://github.com/nathanReitinger/cs-and-law"


def teach_source(it):
    """Where the code or file behind an item can be downloaded or read."""
    if it.get("repo"):
        return f'<a href="{it["repo"]}" target="_blank" rel="noopener">{it["repo"].split("github.com/")[-1]} {EXT}</a>'
    if it.get("notebook"):
        return f'<a href="notebooks/{it["notebook"]}.ipynb" download>{it["notebook"]}.ipynb</a>'
    files = {
        "pass-the-ball": '<a href="code/week2/v.py" download>v.py</a>, <a href="code/week2/v_correct.py" download>v_correct.py</a>',
        "reidentify": '<a href="demos/reidentify/seed.sql" download>seed.sql</a> (from the DBMS notebook)',
        "hello-localhost": '<a href="code/week4/index.html" download>index.html</a> (the page served in class)',
    }
    if it["id"] in files:
        return files[it["id"]]
    if it["kind"] == "demo" and (ROOT / "demos" / it["id"] / "app").is_dir():
        return f'<a href="{SITE_REPO}/tree/main/demos/{it["id"]}/app" target="_blank" rel="noopener">The app&rsquo;s code {EXT}</a>'
    return '<span class="muted">&mdash;</span>'


def build_teach():
    rows = []
    for it in sorted(C.ITEMS, key=lambda it: (it["lecture"], it["at"] or 999)):
        k = it["kind"]
        if k == "demo":
            runs = f'<a href="demos/{it["id"]}/">Runs on this site</a>'
        elif k == "notebook":
            runs = f'<a href="notebooks/{it["notebook"]}.html">Read here</a>; run in Colab'
        elif k == "site":
            runs = f'<a href="{esc(it["ext"])}" target="_blank" rel="noopener">Hosted site {EXT}</a>'
        elif k == "video":
            runs = f'<a href="https://www.youtube.com/watch?v={it["yt"]}" target="_blank" rel="noopener">YouTube {EXT}</a>'
        else:
            runs = it.get("how", "In the room")
        src = teach_source(it)
        where = f'<a href="classes/{num(it["lecture"])}.html#s{it["at"]}">{it["lecture"]} &middot; {slides_label(it["slides"])}</a>' if it["slides"] else f'{it["lecture"]} &middot; {it.get("folder", "")} folder'
        rows.append(f'<tr><td class="t"><b>{it["plain"]}</b><span class="tag tag--{k}">{KIND_TAG[k].split(" &middot;")[0]}</span></td><td>{where}</td><td>{runs}</td><td>{src}</td></tr>')
    body = f"""<section class="phead"><div class="wrap">
  <p class="label">Teaching</p>
  <h1>Teaching with these materials</h1>
  <p class="lede">What is on this site, and what each demo needs in a classroom.</p>
</div></section>
<div class="wrap teach">
  <section class="sec sec--flat"><h2>What is here</h2>
    <ul class="ticks">
      <li>The slides from lectures 1&ndash;9, on each lecture page and as PDF downloads. The links on the slides work.</li>
      <li>Each demo, notebook, and site used in class, attached to the slide where it was used, with a note on why it is shown.</li>
      <li>The syllabus, including the reading list for every class.</li>
    </ul>
  </section>
  <section class="sec sec--flat"><h2>Running the demos with a class</h2>
    <div class="prose">
      <p><b>Demos that run in your browser</b> need no setup. Each visitor gets a separate copy, so votes and entries are not shared between devices. The classroom apps open with several simulated students side by side, so one screen can show what each person sees.</p>
      <p><b>A shared copy for a room.</b> In class, students reached the pizza poll, Panopti, and the group Python lab through temporary ngrok addresses, and the class poll at is-this-hacking.vercel.app. Those addresses no longer work. To give a room one shared copy, run the app from its source code on a computer or server that students can reach.</p>
      <p><b>Notebooks</b> open in Google Colab, which needs a Google account. The &ldquo;original&rdquo; links are the ones on the slides; each notebook page also has a copy saved with this site.</p>
      <p><b>Live sites</b> (Dial-In 1986, Stack Smash Stepper, simsim, and Gandalf) are hosted and open directly.</p>
    </div>
  </section>
  <section class="sec sec--flat"><h2>Every demo, notebook, and site</h2>
    <div class="table-wrap"><table class="ttable"><thead><tr><th>Item</th><th>Lecture &middot; slides</th><th>How it runs</th><th>Source</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>
  </section>
  <section class="sec sec--flat"><h2>Contact</h2>
    <div class="prose"><p>The course was created and designed by Nathan Reitinger. <a href="{C.COURSE['profile']}" target="_blank" rel="noopener">Faculty profile {EXT}</a></p></div>
  </section>
</div>"""
    write("teach.html", "Teaching with these materials", "How to use the slides, demos, and notebooks from Computer Science and the Law in a class.", body, current="teach")


# ---------------------------------------------------------------------------
# demo shells and 404
# ---------------------------------------------------------------------------
def build_demo_pages():
    import demos as DM
    for page in DM.pages(C, ITEM):
        write(page["path"], page["title"], page["desc"], page["body"], current="demos",
              extra_head=page.get("head", ""), extra_js=page.get("js", ""))


def build_404():
    body = """<section class="phead phead--404"><div class="wrap">
  <p class="label">404</p>
  <h1>Page not found</h1>
  <p class="lede">There is no page at this address. The <a href="/cs-and-law/">home page</a> lists every lecture, and the <a href="/cs-and-law/demos/">demos page</a> lists every demo and notebook.</p>
</div></section>"""
    write("404.html", "Not found", "Page not found.", body)
    p = ROOT / "404.html"
    s = p.read_text()
    s = s.replace('href="assets/', 'href="/cs-and-law/assets/').replace('src="assets/', 'src="/cs-and-law/assets/')
    s = re.sub(r'href="(index\.html|demos/|notebooks/|syllabus\.html|teach\.html|classes/|\./)', lambda m: 'href="/cs-and-law/' + ("" if m.group(1) == "./" else m.group(1)), s)
    p.write_text(s)


def main():
    build_home()
    for c in C.CLASSES:
        build_lecture(c)
    build_demos_index()
    build_notebooks()
    build_syllabus()
    build_teach()
    build_demo_pages()
    build_404()
    print("built", len(list(ROOT.rglob("*.html"))), "html files")


if __name__ == "__main__":
    main()
