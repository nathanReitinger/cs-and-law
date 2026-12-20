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
EXT = SH.EXT  # arrow, shared with the demo pages
SITE_REPO = "https://github.com/nathanReitinger/cs-and-law"
KIND_TAG = {
    "demo": "Demo &middot; on this site",
    "notebook": "Notebook &middot; Colab",
    "site": "Live site",
    "archive": "Archived site",
    "activity": "In-class activity",
    "video": "Video",
}
DEMO_KINDS = ("demo", "notebook", "site")  # what All demos lists
# Slides the site does not show, by lecture: lecture 8, slide 2 is redacted. The viewer keeps its
# number and shows a blank frame in its place; no picture of it is used anywhere.
OMIT = {8: (2,)}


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


def section_spans(c, N):
    """(name, first slide, last slide) for each section of a deck: a section runs until the next one starts."""
    secs = c["sections"]
    return [(nm, s, (secs[i + 1][1] - 1) if i + 1 < len(secs) else N) for i, (nm, s) in enumerate(secs)]


def colab_repo(nb):
    return f"https://colab.research.google.com/github/{C.COURSE['repo_slug']}/blob/{C.COURSE['branch']}/notebooks/{nb}.ipynb"


ENTITY = re.compile(r"&#?\w+;")


def split_lead(s):
    """Split a Tech or Law line at its first break (a colon, semicolon or comma and a space, or an
    opening parenthesis), outside tags and entities: the lead, the punctuation, and the rest."""
    depth, i, n = 0, 0, len(s)
    while i < n:
        ch = s[i]
        if ch == "<":
            j = s.find(">", i)
            if j < 0:
                break
            tag = s[i:j + 1]
            if tag.startswith("</"):
                depth -= 1
            elif not tag.endswith("/>"):
                depth += 1
            i = j + 1
            continue
        if ch == "&":
            m = ENTITY.match(s, i)
            if m:
                i = m.end()
                continue
        if depth == 0:
            if s.startswith(" (", i):
                return s[:i], "", s[i + 1:]
            if ch in ":;," and s.startswith(" ", i + 1):
                return s[:i], ch, s[i + 2:]
        i += 1
    return s, "", ""


def lead_rest(s):
    """A Tech or Law line as a large lead and a quieter rest. The punctuation between them is read
    out but not shown, since the two parts sit on separate lines."""
    lead, sep, rest = split_lead(s)
    if not rest:
        return f'<span class="lead">{lead}</span>'
    sep_html = f'<span class="vh">{sep}</span>' if sep else ""
    return f'<span class="lead">{lead}</span>{sep_html} <span class="rest">{rest}</span>'


# ---------------------------------------------------------------------------
# page chrome
# ---------------------------------------------------------------------------
HEAD_JS = ("(function(){var d=document.documentElement,t=null;try{t=localStorage.getItem('cslaw-theme');}catch(e){}"
           "if(!t&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)t='dark';if(t)d.setAttribute('data-theme',t);"
           "if(/[?&]embed=1/.test(location.search))d.classList.add('is-embed');d.classList.remove('no-js');d.classList.add('js');})();")
THEME_ICON = ('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
              '<circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.6"/>'
              '<path d="M12 3.75a8.25 8.25 0 0 1 0 16.5z" fill="currentColor"/></svg>')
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
<meta name="theme-color" content="#f2f3f6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#090a0e" media="(prefers-color-scheme: dark)">
<link rel="icon" href="{r}assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{r}assets/fonts/geist-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}assets/css/site.css">
<script>{HEAD_JS}</script>
{extra}</head>
"""


def header(r, current=""):
    links = []
    for key, href, label in NAV:
        cur = ' aria-current="page"' if key == current else ""
        links.append(f'<a href="{r}{href}"{cur}>{label}</a>')
    home = r or "./"
    return f"""<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap top__in">
  <a class="logo" href="{home}" aria-label="CS&amp;Law, home">CS<b>&amp;</b>Law</a>
  <nav class="nav" aria-label="Site">{''.join(links)}</nav>
  <button class="tgl" type="button" aria-label="Switch between light and dark" aria-pressed="false">{THEME_ICON}</button>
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
FONTS_USED = "Set in Geist and JetBrains Mono"


def footer(r, extra_js=""):
    lect = "".join(f'<li><a href="{r}classes/{num(c["n"])}.html"><span class="nums">{c["n"]}</span>{c["title"]}</a></li>' for c in C.CLASSES)
    site = (f'<a href="{r}syllabus.html">Syllabus</a><a href="{r}index.html#lectures">Lectures</a>'
            f'<a href="{r}demos/">All demos</a><a href="{r}admin.html">Admin</a>'
            f'<a class="ext" href="{C.COURSE["repo"]}" target="_blank" rel="noopener">Source on GitHub</a>')
    repos = "".join(f'<li><a class="ext" href="{u}" target="_blank" rel="noopener">{t}</a></li>' for t, u in REPOS)
    return f"""<footer class="foot"><div class="wrap">
  <div class="foot__in">
    <p class="foot__id"><b>{C.COURSE['title']}</b> ({C.COURSE['code']}), {C.COURSE['school']}. Course created, designed, and taught by <a class="ul" href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger</a>.</p>
    <nav class="foot__nav" aria-label="This site">{site}</nav>
  </div>
  <div class="foot__lists">
    <nav class="foot__list" aria-label="Lectures"><p class="foot__h">Lectures</p><ol class="foot__l foot__l--lec">{lect}</ol></nav>
    <div class="foot__list"><p class="foot__h">Demo source code</p><ul class="foot__l">{repos}</ul></div>
  </div>
  <p class="foot__base"><span>&copy; 2026 Nathan Reitinger</span><span>No analytics or trackers</span><span>{FONTS_USED}</span></p>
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


def page_head(mark, title, lede="", extra=""):
    """The head of a page other than the home page and the lectures."""
    mark_html = f'<p class="ph__mark">{mark}</p>' if mark else ""
    lede_html = f'<p class="ph__lede">{lede}</p>' if lede else ""
    return f"""<section class="wrap ph" aria-labelledby="page-t">
  {mark_html}
  <h1 class="ph__t" id="page-t">{title}</h1>
  {lede_html}{extra}
</section>"""


def lsec_head(hid, title, note=""):
    """The head of a section below a page's head: its title, and a short note on the right."""
    note_html = f"<p>{note}</p>" if note else ""
    return f'<div class="lsec__h"><h2 id="{hid}">{title}</h2>{note_html}</div>'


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
    """Where the item's title links to."""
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


def colab_icon(r, w=22):
    return f'<img class="colab" src="{r}assets/img/colab.svg" alt="" width="{w}" height="{round(w * 20 / 32)}">'


def kind_label(it, r):
    """The kind of material, with the Colab mark on notebooks."""
    return (colab_icon(r) if it["kind"] == "notebook" else "") + KIND_TAG[it["kind"]]


def item_pic(it, r):
    """A picture of the item: its screenshot, or else the slide it was used on (never a slide the site
    does not show). A notebook whose slide shows the short link and QR code used in class gets a plain
    tile instead: the Colab mark and the notebook's name. Returns the HTML and its kind ("shot",
    "slide" or "plain"), or two empty strings."""
    s = shot(it["id"])
    if s:
        w, h = img_size(s)
        return f'<img src="{r}{s}" alt="" width="{w}" height="{h}" loading="lazy" decoding="async">', "shot"
    if it["kind"] == "notebook" and it.get("short"):
        return (f'<span class="nbt" aria-hidden="true"><img src="{r}assets/img/colab.svg" alt="" width="48" height="30">'
                f'<span class="nbt__t">{it["title"]}</span></span>'), "plain"
    if it["slides"] and it["at"] not in OMIT.get(it["lecture"], ()):
        return f'<img src="{r}{slide_src(it["lecture"], it["at"], thumb=True)}" alt="" width="384" height="216" loading="lazy" decoding="async">', "slide"
    return "", ""


PIC_MOD = {"slide": "--slide", "plain": "--nb"}


def pic_box(cls, pic, kind):
    """The box that holds an item's picture, with a modifier for a slide or a plain tile."""
    mod = f" {cls}{PIC_MOD[kind]}" if kind in PIC_MOD else ""
    return f'<div class="{cls}{mod}">{pic}</div>'


NEW_TAB = '<span class="vh"> (opens in a new tab)</span>'


def item_acts(it, r, panel=False):
    """What can be done with an item: open it, preview it, and (on the cards) see its code."""
    k = it["kind"]
    acts = []
    if k == "notebook":
        acts.append(f'<a class="btn btn--ink" href="{esc(colab_url(it))}" target="_blank" rel="noopener">{colab_icon(r)}Open in Colab{NEW_TAB}</a>')
        acts.append(f'<a class="ul" href="{r}notebooks/{it["notebook"]}.ipynb" download>Download .ipynb</a>')
    if k == "demo":
        acts.append(f'<a class="btn btn--ink" href="{r}{it["href"]}">Open the demo</a>')
    if k in ("site", "archive"):
        acts.append(f'<a class="btn btn--ink" href="{esc(it["ext"])}" target="_blank" rel="noopener">Open the site{EXT}{NEW_TAB}</a>')
    if k == "video":
        acts.append(f'<a class="btn btn--ink" href="https://www.youtube.com/watch?v={it["yt"]}" target="_blank" rel="noopener">YouTube{EXT}{NEW_TAB}</a>')
    pv = preview_cfg(it, r)
    if pv:
        acts.append(f'<button class="btn" type="button" data-pop="{esc(jdump(pv))}">Preview</button>')
    if panel:
        return acts
    if it.get("hosted") and it.get("repo"):
        acts.append(f'<a class="ul ext" href="{it["repo"]}" target="_blank" rel="noopener">Code from class</a>')
        acts.append(f'<a class="ul ext" href="{SITE_REPO}/tree/main/{it["hosted"]}" target="_blank" rel="noopener">Code of this site</a>')
    elif it.get("hosted"):
        acts.append(f'<a class="ul ext" href="{SITE_REPO}/tree/main/{it["hosted"]}" target="_blank" rel="noopener">Source code</a>')
    elif it.get("repo"):
        acts.append(f'<a class="ul ext" href="{it["repo"]}" target="_blank" rel="noopener">Source code</a>')
    return acts


def mat_card(it, r, h="h3", on_page=False, wide=False):
    """A demo or other material, in full: what it is and teaches, how it was used, and its links."""
    n = it["lecture"]
    if it["slides"]:
        target = f"#s{it['at']}" if on_page else f"{r}classes/{num(n)}.html#s{it['at']}"
        where = f'<a class="mc__w" href="{target}" data-go="{it["at"]}">Lecture {n}, {slides_label(it["slides"])}</a>'
    else:
        where = f'<span class="mc__w">Lecture {n}, {it.get("folder", "course")} folder</span>'
    pic, kind = item_pic(it, r)
    pic_html = pic_box("mc__pic", pic, kind) if pic else ""
    paras = [("What it teaches", it["teaches"])]
    if it.get("inclass"):
        paras.append(("In class", it["inclass"]))
    if it.get("sessions"):
        paras.append(("With a class", C.SESSIONS_NOTE))
    if it.get("note"):
        paras.append(("Your data", it["note"]))
    if it.get("login"):
        paras.append(("Instructor login", it["login"]))
    if it.get("how"):
        paras.append(("To run it", it["how"]))
    if it["kind"] == "site" and it.get("hosted"):
        paras.append(("Address", f'<a class="ul" href="{esc(it["ext"])}" target="_blank" rel="noopener">{bare(it["ext"])}</a>'))
    body = "".join(f'<p class="mc__p"><b>{k}.</b> {v}</p>' for k, v in paras)
    urls = item_urls(it)
    if urls:
        lis = "".join(f'<li><a class="ul ext" href="{esc(u)}" target="_blank" rel="noopener">{bare(u)}</a></li>' for u, st in urls)
        body += f'<div class="mc__urls"><p class="mc__h">On the slide</p><ul>{lis}</ul></div>'
    acts = item_acts(it, r)
    acts_html = f'<p class="mc__acts">{"".join(acts)}</p>' if acts else ""
    cls = "mc glass" + (" mc--wide" if wide else "") + ("" if pic else " mc--nopic")
    return f"""<article class="{cls}" id="item-{it['id']}">
  <div class="mc__a">
    <div class="mc__top">{pic_html}<div class="mc__id"><p class="mc__k">{kind_label(it, r)}</p><{h} class="mc__t">{it['title']}</{h}>{where}</div></div>
    <p class="mc__what">{it['what']}</p>
  </div>
  <div class="mc__b">{body}{acts_html}</div>
</article>"""


def mat_grid(items, r, on_page=False):
    """Cards two to a row; a last card that would sit alone takes the whole row."""
    last = len(items) - 1
    return "".join(mat_card(it, r, on_page=on_page, wide=(len(items) % 2 == 1 and k == last)) for k, it in enumerate(items))


def panel_item(it, r):
    """An item in the panel next to the slide: what it is, how it was used, and the way to open it."""
    acts = item_acts(it, r, panel=True)
    acts.append(f'<a class="ul" href="#item-{it["id"]}">What it teaches</a>')
    note = f'<p class="pn-note">{it["inclass"]}</p>' if it.get("inclass") else ""
    return (f'<div class="pn-item"><p class="pn-k">{kind_label(it, r)}</p><h2 class="pn-t">{it["title"]}</h2>'
            f'<p class="pn-what">{it["what"]}</p>{note}<p class="pn-acts">{"".join(acts)}</p></div>')


def demo_tile(it, r):
    """A demo on the home page: its picture, what it teaches, and where it was used."""
    n = it["lecture"]
    href, attrs = item_href(it, r)
    pic, kind = item_pic(it, r)
    where = f"Lecture {n}, {slides_label(it['slides'])}" if it["slides"] else f"Lecture {n}, {it.get('folder', '')} folder"
    where_href = f"{r}classes/{num(n)}.html" + (f"#s{it['at']}" if it["slides"] else "#also")
    pv = preview_cfg(it, r)
    title_txt = esc(strip_tags(it["plain"]))
    pbtn = f'<button class="dc__pv" type="button" data-pop="{esc(jdump(pv))}" aria-label="Preview {title_txt}">Preview</button>' if pv else ""
    ext = ' class="ext"' if attrs else ""
    return f"""<li class="dc glass">
  {pic_box("dc__pic", pic, kind)}
  <div class="dc__body">
    <p class="dc__k">{kind_label(it, r)}</p>
    <h3 class="dc__t"><a href="{href}"{attrs}{ext}>{it['title']}</a></h3>
    <p class="dc__d">{it['gist']}</p>
    <p class="dc__foot"><a class="dc__w" href="{where_href}">{where}</a>{pbtn}</p>
  </div>
</li>"""


# ---------------------------------------------------------------------------
# readings
# ---------------------------------------------------------------------------
def reading(rd):
    bits = [x for x in (rd["a"], rd["s"]) if x]
    meta = []
    if rd["p"]:
        meta.append(f'<span class="rd__pg"><span class="rd__k">Assigned in class</span>{rd["p"]}</span>')
    if rd["u"]:
        u = html.unescape(rd["u"])
        meta.append(f'<a class="ext" href="{esc(u)}" target="_blank" rel="noopener">{host(u)}</a>')
    if rd.get("note"):
        meta.append(f'<span>{rd["note"]}</span>')
    meta_html = f'<p class="rd__m">{"".join(meta)}</p>' if meta else ""
    by = " &middot; ".join(bits)
    return f'<li><p class="rd__c"><i>{rd["t"]}</i><span class="rd__by">{by}</span></p>{meta_html}</li>'


RGROUPS = [  # (key, kind, label, note)
    ("readings", "req", "Required readings", ""),
    ("material", "covered", "Covered in class", "No reading was assigned for the first class; the instructor covered these in class."),
    ("optional", "opt", "Optional readings", ""),
    ("media", "media", "Media (optional)", "Podcasts, films, talks, and other media."),
    ("discussed", "disc", "Also discussed in class", "On the slides, not on the reading list."),
]
RMAIN = ("req", "covered")  # the readings a class was built on; the rest are extras


def rmark(kind):
    return f'<i class="rmk rmk--{kind}" aria-hidden="true"></i>'


def rgroup(kind, label, note, items):
    if not items:
        return ""
    note_html = f'<p class="rg__note">{note}</p>' if note else ""
    return (f'<div class="rg rg--{kind}"><p class="rd__h"><span class="rg__l">{rmark(kind)}{label}</span><span class="nums">{len(items)}</span></p>'
            f'{note_html}<ul class="rd__l">{"".join(reading(x) for x in items)}</ul></div>')


def readings_html(c):
    """A class's readings: the required (or covered) ones on the left, the optional ones and media on the right."""
    main = "".join(rgroup(kind, label, note, c[key]) for key, kind, label, note in RGROUPS if kind in RMAIN)
    side = "".join(rgroup(kind, label, note, c[key]) for key, kind, label, note in RGROUPS if kind not in RMAIN)
    if main and side:
        return f'<div class="rd"><div class="rd__main">{main}</div><div class="rd__side">{side}</div></div>'
    if main or side:
        return f'<div class="rd rd--one"><div class="rd__main">{main or side}</div></div>'
    return ""


RLEGEND = ('<ul class="rlegend" aria-label="Kinds of readings">'
           + "".join(f"<li>{rmark(k)}{t}</li>" for k, t in (("req", "Required"), ("covered", "Covered in class"), ("opt", "Optional"),
                                                            ("media", "Media (optional)"), ("disc", "Also discussed in class")))
           + "</ul>")


def techlaw(c, cls):
    """The class's computer-science part and its law part."""
    return (f'<dl class="{cls}"><div><dt>Tech</dt><dd>{lead_rest(c["tech"])}</dd></div>'
            f'<div><dt>Law</dt><dd>{lead_rest(c["law"])}</dd></div></dl>')


# ---------------------------------------------------------------------------
# lecture pages: the slides, slide by slide
# ---------------------------------------------------------------------------
def build_lecture(c):
    n = c["n"]
    r = "../"
    N = nslides(n)
    omit = OMIT.get(n, ())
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
        prev=nav_prev, next=nav_next, omit=list(omit),
    )

    # the sections of the deck, as a row of chips above the slide
    secs = []
    for nm, s, e in section_spans(c, N):
        rng = f"{s}&ndash;{e}" if e > s else str(s)
        secs.append(f'<li><a class="secs__b" href="#s{s}" data-go="{s}"><span>{nm}</span><span class="nums">{rng}</span></a></li>')

    # thumbnails, grouped by section: a column to the left of the slide (a strip under it on phones). The column
    # comes first in the deck, as on the screen; lecture.js makes it a single stop for the Tab key.
    def thumb(s):
        if s in omit:
            return (f'<li><a class="th th--omit" href="#s{s}" data-n="{s}" aria-label="Slide {s}">'
                    f'<span class="th__ph" aria-hidden="true"></span><span class="th__n">{s}</span></a></li>')
        marks = ""
        if s in per_slide:
            marks += '<i class="mk mk--item"></i>'
        shown = any(not links[h[4]].get("x") for h in slides[s - 1]["h"])
        if shown:
            marks += '<i class="mk mk--link"></i>'
        what = " (demo)" if s in per_slide else (" (links)" if shown else "")
        mk = f'<span class="th__mk">{marks}</span>' if marks else ""
        return (f'<li><a class="th" href="{r}{slide_src(n, s)}" data-n="{s}" aria-label="Slide {s}{what}">'
                f'<img src="{r}{slide_src(n, s, True)}" alt="" loading="lazy" decoding="async" width="384" height="216">'
                f'<span class="th__n">{s}</span>{mk}</a></li>')

    first_sec = c["sections"][0][1] if c["sections"] else N + 1
    groups = ([("Opening slides", 1, first_sec - 1)] if first_sec > 1 else []) + section_spans(c, N)
    strip = "".join(f'<div class="fs-g" role="group" aria-label="{esc(strip_tags(nm))}"><p>{nm}</p><ol>{"".join(thumb(s) for s in range(a, b + 1))}</ol></div>'
                    for nm, a, b in groups)

    # every link on the slides, once
    rows = []
    for L in sorted(links, key=lambda L: (L["slides"][0], L.get("t") or 0)):
        if L.get("x"):
            continue
        s0 = L["slides"][0]
        sl = slides_label(L["slides"]).capitalize()
        when = f'<span class="lk__t nums">{mmss(L["t"])}</span> ' if L.get("t") is not None and L["fam"] == "yt" else ""
        rows.append(f'<li class="lk"><a class="lk__s" href="#s{s0}" data-go="{s0}">{sl}</a>'
                    f'<span class="lk__l">{when}<a class="ul ext" href="{esc(L["u"])}" target="_blank" rel="noopener">{L["label"]}</a>'
                    f'<small>{bare(L["u"], 70)}</small></span></li>')
    links_html = f"""<section class="wrap lsec" id="links" aria-labelledby="links-h">
  {lsec_head("links-h", "Links", "On the slides")}
  <p class="lsec__lede">Every link on the slides of lecture {n}, in slide order.</p>
  <ul class="lks">{''.join(rows)}</ul>
</section>""" if rows else ""

    items_html = f"""<section class="wrap lsec" id="demos" aria-labelledby="demos-h">
  {lsec_head("demos-h", "Demos and other materials", "Used in this lecture")}
  <div class="mat">{mat_grid(on_slides, r, on_page=True)}</div>
</section>""" if on_slides else ""
    also_html = ""
    if also:
        folder = also[0].get("folder", "")
        also_html = f"""<section class="wrap lsec" id="also" aria-labelledby="also-h">
  {lsec_head("also-h", "From the course folder", "Also used in this class")}
  <p class="lsec__lede">Not linked from the slides. These are in the course&rsquo;s {folder} folder.</p>
  <div class="mat">{mat_grid(also, r)}</div>
</section>"""
    templates = "".join(f'<template id="tpl-{it["id"]}">{panel_item(it, r)}</template>' for it in on_slides)

    jump_prev = f'<a href="{nav_prev["top"]}" rel="prev"><span aria-hidden="true">&larr;</span> Lecture {n - 1}</a>' if nav_prev else ""
    jump_next = (f'<a href="{nav_next["href"]}" rel="next">Lecture {n + 1} <span aria-hidden="true">&rarr;</span></a>' if nav_next["n"]
                 else f'<a href="{nav_next["href"]}">Presentations <span aria-hidden="true">&rarr;</span></a>')
    pn_prev = (f'<a href="{num(n - 1)}.html" rel="prev"><span><span aria-hidden="true">&larr;</span> Lecture {n - 1}</span><b>{prev_c["title"]}</b></a>'
               if prev_c else "<span></span>")
    pn_next = (f'<a href="{num(n + 1)}.html" rel="next"><span>Lecture {n + 1} <span aria-hidden="true">&rarr;</span></span><b>{next_c["title"]}</b></a>' if next_c else
               '<a href="../syllabus.html#schedule"><span>Next <span aria-hidden="true">&rarr;</span></span><b>Student presentations</b></a>')
    nick = f'<p class="lh__nick">{c["nick"]}</p>' if c["nick"] else ""
    demos_href = "#demos" if on_slides else ("#also" if also else "")
    demos_link = f'<a class="ul" href="{demos_href}">Demos</a>' if demos_href else ""
    slides_link = f'<a class="ul" href="#viewer">Slides ({N})</a>'
    first = slides[0]["a"] or f"Title slide of lecture {n}"
    omit_html = '<div class="vw-omit" id="vw-omit" hidden><p>This slide is not shown here.</p></div>' if omit else ""
    readings = readings_html(c) or '<p class="muted">No readings were assigned for this class.</p>'
    noscript = ('<noscript><p class="pn-empty">Turn on JavaScript to step through the slides here. Each thumbnail opens the full slide, '
                'and every link from the slides is listed below.</p></noscript>')
    body = f"""<div class="wrap lt">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html#lectures">Lectures</a><span aria-hidden="true">/</span><span>Lecture {n}</span></nav>
  <nav class="jump" aria-label="Previous and next lecture">{jump_prev}<span class="jump__n nums">{n} / {len(C.CLASSES)}</span>{jump_next}</nav>
</div>
<section class="wrap lh" aria-labelledby="lec-t">
  <div class="lh__main">
    <h1 class="lh__t" id="lec-t"><span class="vh">Lecture {n}: </span>{c['title']}</h1>
    {nick}
    {techlaw(c, "lh__tl")}
  </div>
  <div class="lh__side">
    <p class="lh__lede">{c['desc']}</p>
    <p class="lh__acts">{slides_link}<a class="ul" href="{r}{pdf_path(n)}" download>Download the slides (PDF, {pdf_mb(n)})</a>{demos_link}<a class="ul" href="#readings">Readings</a></p>
  </div>
</section>
<section class="vw-wrap" id="viewer" aria-label="Slides of lecture {n}">
  <img class="vw-glow" src="{r}{slide_src(n, 1, True)}" alt="" width="384" height="216" decoding="async">
  <div class="vw glass">
    <nav class="secs" aria-label="Sections of the slides"><ol class="secs__l">{''.join(secs)}</ol></nav>
    <div class="vw-rail"><nav class="vw-strip" id="vw-strip" aria-label="All {N} slides">{strip}</nav></div>
    <div class="vw-stage" id="vw-stage">
      <figure class="vw-slide"><img id="vw-img" src="{r}{slide_src(n, 1)}" alt="{esc(first)}" width="1920" height="1080" fetchpriority="high">{omit_html}<div class="vw-hot" id="vw-hot"></div></figure>
      <button class="vw-hit vw-hit--prev" type="button" data-step="-1" tabindex="-1" aria-hidden="true"></button>
      <button class="vw-hit vw-hit--next" type="button" data-step="1" tabindex="-1" aria-hidden="true"></button>
    </div>
    <div class="vw-ctrl">
      <span class="vw-sec" id="vw-sec"></span>
      <span class="vw-legend" aria-hidden="true"><span><i class="mk mk--item"></i>Demo</span><span><i class="mk mk--link"></i>Links</span></span>
      <div class="vw-step">
        <button class="btn vw-prev" type="button" data-step="-1"><span aria-hidden="true">&larr;</span> Previous</button>
        <label class="vw-count"><span class="w">Slide</span> <input id="vw-n" type="number" min="1" max="{N}" value="1" inputmode="numeric" aria-label="Slide number"> of {N}</label>
        <button class="btn btn--accent vw-next" type="button" data-step="1">Next <span aria-hidden="true">&rarr;</span></button>
      </div>
      <div class="vw-tools"><button class="btn btn--q" type="button" id="vw-full">Full screen</button></div>
    </div>
    <div class="vw-side"><aside class="vw-panel" id="vw-panel" aria-label="About this slide" aria-live="polite">{noscript}</aside></div>
  </div>
</section>
{items_html}
{also_html}
{links_html}
<section class="wrap lsec" id="readings" aria-labelledby="readings-h">
  {lsec_head("readings-h", "Readings", "From the syllabus")}
  {readings}
</section>
<nav class="wrap" aria-label="Lectures"><div class="pn2">{pn_prev}{pn_next}</div></nav>
{templates}
<script type="application/json" id="lecture-data">{jdump(data)}</script>"""
    write(f"classes/{num(n)}.html", f"Lecture {n}: {strip_tags(c['title'])}",
          f"Slides, links, demos, and readings for lecture {n} of Computer Science and the Law: {strip_tags(c['title'])}. {strip_tags(c['desc'])}",
          body, current="lectures", extra_js=f'<script src="{r}assets/js/lecture.js" defer></script>\n')


# ---------------------------------------------------------------------------
# home
# ---------------------------------------------------------------------------
# Rows of the home page's index whose title slide is not marked lazy. The hero's grid above the index already
# fetches all nine title slides (the same files) when the page loads, so on the home page this changes nothing.
FIRST_ROWS = 2


def index_row(c, r):
    """A lecture in the home page's index: its title slide, its title, and its Tech and Law parts side by side.
    The title slide and the count of slides open the lecture's slides; the title opens the lecture's page."""
    n = c["n"]
    nd = sum(1 for it in C.ITEMS if it["lecture"] == n and it["kind"] in DEMO_KINDS)
    deck = f"{r}classes/{num(n)}.html#viewer"
    meta = (f'<a class="ul row__sl" href="{deck}">{nslides(n)} slides<span class="vh">, lecture {n}</span></a>'
            + (f" &middot; {nd} {'demo' if nd == 1 else 'demos'}" if nd else ""))
    nick = f' <span class="row__nick">&middot; {c["nick"]}</span>' if c["nick"] else ""
    lazy = ' loading="lazy"' if n > FIRST_ROWS else ""
    pic = (f'<a class="row__pic" href="{deck}" tabindex="-1" aria-hidden="true">'
           f'<img src="{r}{slide_src(n, 1, True)}" alt="" width="384" height="216"{lazy} decoding="async">'
           f'<span class="row__n">{num(n)}</span></a>')
    return f"""<li class="ix__row" id="lecture-{n}"><article class="row" aria-labelledby="l{n}-t">
  <h3 class="row__t" id="l{n}-t"><a href="{r}classes/{num(n)}.html"><span class="vh">Lecture {n}: </span>{c['title']}{nick}<span class="row__go" aria-hidden="true">&rarr;</span></a></h3>
  <p class="row__meta">{meta}</p>
  {pic}
  {techlaw(c, "row__dl")}
</article></li>"""


def hero_grid(r):
    """The nine lectures' title slides, three to a row, beside the hero's text (under it on narrow screens). Each
    opens the lecture's slides, as the title slide in its row of the index does. They are on the first screen, so
    they are not lazy; the rows use the same files, so each is fetched once."""
    tiles = "".join(
        f'<li><a class="hg__a" href="{r}classes/{num(c["n"])}.html#viewer">'
        f'<img src="{r}{slide_src(c["n"], 1, True)}" alt="Lecture {c["n"]}: {esc(strip_tags(c["title"]))}" width="384" height="216" decoding="async">'
        f'<span class="hg__n" aria-hidden="true">{num(c["n"])}</span></a></li>'
        for c in C.CLASSES)
    return f'<ol class="hg" aria-label="The nine lectures">{tiles}</ol>'


def build_home():
    r = ""
    demos = [it for it in C.ITEMS if it["kind"] in DEMO_KINDS]
    kinds = {k: sum(1 for it in demos if it["kind"] == k) for k in DEMO_KINDS}
    rows = "".join(index_row(c, r) for c in C.CLASSES)
    order = sorted(demos, key=lambda it: (it["lecture"], it["at"] or 999))
    tiles = "".join(demo_tile(it, r) for it in order)
    counts = f"{len(demos)} demos &middot; {kinds['site']} live websites &middot; {kinds['notebook']} Colab notebooks"
    body = f"""<section class="hero" id="course" aria-labelledby="hero-title">
  <div class="wrap cols hero__in">
    <div class="hero__txt">
      <h1 class="hero__t" id="hero-title"><span>Computer Science</span> <span>and the Law</span></h1>
      <p class="hero__p">A seminar for law students. From the course description: it &ldquo;introduces foundational concepts underlying modern computing systems and pairs them with the legal questions they raise.&rdquo;</p>
      <p class="hero__p hero__p--b">This site has the syllabus, the slides from the nine lectures with every link that was on them, and the demos used in class. <span class="hero__by">Created, designed, and taught by <a class="ul" href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger</a>.</span></p>
    </div>
    {hero_grid(r)}
  </div>
</section>
<section id="lectures" aria-labelledby="lectures-h">
  <div class="wrap">
    <h2 class="vh" id="lectures-h">Lectures</h2>
    <p class="ix-head" aria-hidden="true"><span>Tech</span><span>Law</span></p>
    <ol class="ix">{rows}</ol>
    <p class="ix-note">Each lecture page steps through the slides one at a time. The demos and links appear next to the slide where they were used.</p>
  </div>
</section>
<section class="sec" id="demos" aria-labelledby="demos-h">
  <div class="wrap">
    <header class="sec__h">
      <h2 id="demos-h">The demos used in class</h2>
      <p><b>{counts}</b> The classroom apps are live websites, the notebooks open in Google Colab, and nothing needs to be installed.</p>
    </header>
    <div class="sec__body">
      <ul class="dg">{tiles}
        <li class="dc dc--more"><a href="demos/">All demos, with what each teaches and how it was used <span aria-hidden="true">&rarr;</span></a></li>
      </ul>
    </div>
  </div>
</section>"""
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
        jumps.append(f'<li><a href="#lecture-{n}"><span class="nums">{n}</span>{c["title"]}</a></li>')
        title = f'<a href="../classes/{num(n)}.html">Lecture {n}: {c["title"]}</a>'
        head_html = lsec_head(f"dg-{n}", title, count)
        groups.append(f"""<section class="lsec dgrp" id="lecture-{n}" aria-labelledby="dg-{n}">
  {head_html}
  <div class="mat">{mat_grid(its, r)}</div>
</section>""")
    kinds = {k: sum(1 for it in demos if it["kind"] == k) for k in DEMO_KINDS}
    note = ('<div class="dnote"><p class="dnote__h">The classroom apps</p><p>In class, the pizza poll, Panopti, the Group Python lab, and the class poll ran on the instructor&rsquo;s laptop and were reached through temporary addresses. '
            'Each now runs as its own website on Cloudflare, so it stays up and works on phones. The pizza poll, the Python lab, and the class poll have class sessions: an instructor starts one from the bar at the bottom of the site and shares its link or QR code, and that class gets its own copy. '
            'They need no login. Gandalf&rsquo;s answer key is behind an instructor password; see <a class="ul" href="../admin.html#instructors">Instructor access</a>.</p></div>')
    jump_html = f'<nav class="jumps" aria-label="Lectures"><ol>{"".join(jumps)}</ol></nav>'
    lede = (f"The {len(demos)} demos used in class, by lecture, each with what it teaches and how it was used. {kinds['site']} are live websites, "
            f"{kinds['notebook']} are notebooks that open in Google Colab, and {kinds['demo']} run on this site.")
    mark = " &middot; ".join([f"{len(demos)} demos", f"{kinds['site']} live websites", f"{kinds['notebook']} Colab notebooks", f"{kinds['demo']} on this site"])
    body = f"""{page_head(mark, "All demos", lede)}
<div class="wrap">
  <div class="dtop">{note}{jump_html}</div>
  {''.join(groups)}
</div>"""
    write("demos/index.html", "All demos",
          "Every demo used in Computer Science and the Law, with what each one teaches and where it was used.", body, current="demos")


# ---------------------------------------------------------------------------
# syllabus
# ---------------------------------------------------------------------------
def build_syllabus():
    toc = [("about", "Course description"), ("objectives", "Learning objectives"), ("paper", "The paper"),
           ("grading", "Grading"), ("schedule", "Schedule"), ("readings", "Readings"), ("policies", "Policies")]
    toc_html = "".join(f'<li><a href="#{k}">{v}</a></li>' for k, v in toc)

    def h2(k, text):
        return f'<h2 class="ssec__h" id="{k}-t">{text}</h2>'

    facts = [("Course", f"{C.COURSE['title']} ({C.COURSE['code']})"), ("School", C.COURSE["school"]),
             ("Term", f"{C.COURSE['term']}, {C.COURSE['meets']}"), ("Format", "Seminar: nine lectures, then four sessions of student presentations"),
             ("Grading", " &middot; ".join(f"{k} {v}%" for k, v in C.GRADING)),
             ("Instructor", f'<a class="ul" href="{C.COURSE["profile"]}" target="_blank" rel="noopener">Nathan Reitinger</a>')]
    facts_html = "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in facts)
    objs = "".join(f"<li><h3>{t}</h3><p>{d}</p></li>" for t, d in C.OBJECTIVES)
    ptypes = "".join(f"<li><b>{t}</b><span>{d}</span></li>" for t, d in C.PAPER_TYPES)
    dl = "".join(f'<li><time class="nums" datetime="{d}">{short_date(d)}</time><b>{t}</b>{f"<span>{x}</span>" if x else ""}</li>' for d, t, x in C.DEADLINES)
    sched = []

    def srow(c):
        n = c["n"]
        nick = f' <span class="sc__nick">{c["nick"]}</span>' if c["nick"] else ""
        note = f'<p class="sc__note">{c["note"]}</p>' if c.get("note") else ""
        return (f'<li class="sc glass" id="class-{n}"><p class="sc__when"><b class="nums">{short_date(c["date"])}</b><span>{d8(c["date"]).strftime("%a")}</span></p>'
                f'<div class="sc__main"><p class="sc__k">Class {n} &middot; {c["part"]}</p>'
                f'<h3 class="sc__t"><a href="classes/{num(n)}.html">{c["title"]}</a>{nick}</h3>{techlaw(c, "sc__tl")}{note}'
                f'<p class="sc__go"><a class="ul" href="#readings-{n}">Readings</a><a class="ul" href="classes/{num(n)}.html">Slides and demos</a></p></div></li>')

    def aside(date, text, cls="sc-note"):
        return f'<li class="{cls}"><b class="nums">{date}</b><span>{text}</span></li>'

    def pres(n, date, text):
        return (f'<li class="sc sc--pres glass" id="class-{n}"><p class="sc__when"><b class="nums">{date}</b><span>Tue</span></p>'
                f'<div class="sc__main"><p class="sc__k">Class {n} &middot; Paper &amp; presentation</p><h3 class="sc__t">{text}</h3></div></li>')

    for c in C.CLASSES:
        sched.append(srow(c))
        if c["n"] == 8:
            sched.append(aside("Oct 20", "No class. Class 9 moved to a make-up session on Thursday, November 5."))
            sched.append(pres(10, "Oct 27", "Student presentations (a)"))
            sched.append(aside("Nov 3", "No class: day of civic service"))
    sched.append(pres(11, "Nov 10", "Student presentations (b) &middot; first draft due"))
    sched.append(pres(12, "Nov 17", "Student presentations (c)"))
    sched.append(pres(13, "Nov 24", "Student presentations (d)"))
    sched.append(aside("Dec 4", "Final paper due (end of the Law School reading period)", "sc-note sc-note--due"))

    def rblock(c):
        n = c["n"]
        return (f'<article class="sr glass" id="readings-{n}" aria-labelledby="readings-{n}-t">'
                f'<header class="sr__h"><div class="sr__ht"><p class="sr__k">{long_date(c["date"])} &middot; {c["part"]}</p>'
                f'<h3 id="readings-{n}-t"><a href="classes/{num(n)}.html">Class {n}: {c["title"]}</a></h3></div>'
                f'<a class="sr__thumb" href="classes/{num(n)}.html" tabindex="-1" aria-hidden="true"><img src="{slide_src(n, 1, True)}" alt="" loading="lazy" decoding="async" width="384" height="216"></a></header>'
                f'{readings_html(c) or "<p class=muted>No readings.</p>"}</article>')

    reads = "".join(rblock(c) for c in C.CLASSES)
    grading = "".join(f'<li><span>{k}</span><b class="nums">{v}%</b></li>' for k, v in C.GRADING)
    lede = f"{C.COURSE['title']}, {C.COURSE['school']}. {C.COURSE['meets']} Created and taught by Nathan Reitinger."
    mark = f"{C.COURSE['code']} &middot; {C.COURSE['term']}"
    body = f"""{page_head(mark, "Syllabus", lede)}
<div class="wrap syl">
  <nav class="syl__toc" aria-label="Sections"><ol>{toc_html}</ol></nav>
  <div class="syl__body">
    <section class="ssec" id="about" aria-labelledby="about-t">{h2("about", "Course description")}
      <div class="about">
        <div class="prose"><p class="prose__lead">{C.ABSTRACT}</p><p>{C.ABSTRACT_2}</p></div>
        <dl class="facts">{facts_html}</dl>
      </div>
    </section>
    <section class="ssec" id="objectives" aria-labelledby="objectives-t">{h2("objectives", "Learning objectives")}<p class="muted">By the end of the seminar, students should be able to:</p><ol class="objs">{objs}</ol></section>
    <section class="ssec" id="paper" aria-labelledby="paper-t">{h2("paper", "The paper")}
      <div class="prose"><p>Each student writes a paper of at least 7,000 words that satisfies the research writing requirement: a topic proposal, a full first draft, written feedback from the professor, and a final draft that responds to it. Students present their papers in classes 10 through 13; the presentation days were assigned with the <a class="ul" href="admin.html#scheduler">Scheduler</a>.</p></div>
      <ol class="dates" aria-label="Dates">{dl}</ol>
      <h3 class="ssec__h3">Paper types</h3><p class="muted">From lecture 3, slide 62 (&ldquo;Empirical Law Papers&rdquo;).</p>
      <ul class="ptypes">{ptypes}</ul>
    </section>
    <section class="ssec" id="grading" aria-labelledby="grading-t">{h2("grading", "Grading")}<ul class="grading">{grading}</ul></section>
    <section class="ssec" id="schedule" aria-labelledby="schedule-t">{h2("schedule", "Schedule")}<p class="muted">Each class had a computer-science part (Tech) and a law part (Law).</p><ol class="scheds">{''.join(sched)}</ol></section>
    <section class="ssec" id="readings" aria-labelledby="readings-t">{h2("readings", "Readings, class by class")}
      <p class="rnote">These are the full readings: each link opens the whole work. In class, students read only the part listed with it (&ldquo;Assigned in class&rdquo;): a page range, sections, or the full paper.</p>
      {RLEGEND}<div class="srs">{reads}</div></section>
    <section class="ssec" id="policies" aria-labelledby="policies-t">{h2("policies", "Policies")}<div class="prose policies">
      <p><b>Use of AI.</b> AI tools are permitted.</p>
      <p><b>Accessibility.</b> Students who anticipate or experience disability-related barriers work with AccessibleNU, Northwestern's accommodation office.</p>
      <p><b>Academic integrity.</b> Students follow Northwestern's academic integrity policies. Papers submitted for credit may be checked for plagiarism.</p>
      <p><b>Changes.</b> The syllabus may change with sufficient notice to students.</p>
    </div></section>
  </div>
</div>"""
    write("syllabus.html", "Syllabus", "The syllabus for Computer Science and the Law (BUSCOM 615), Northwestern Pritzker School of Law, Fall 2026.", body, current="syllabus")


# ---------------------------------------------------------------------------
# admin: the tool used to run the course
# ---------------------------------------------------------------------------
def build_admin():
    S = C.SCHEDULER
    u = S["url"]
    pres = ", ".join(short_date(d) for d in C.PRESENTATIONS["dates"])
    steps = "".join(f"<li>{x}</li>" for x in S["steps"])
    hostfacts = "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in S["host"])

    def access_name(name, i):
        if not i:
            return name
        return f'<a class="ext" href="{ITEM[i]["ext"]}" target="_blank" rel="noopener">{name}</a>'
    access = "".join(f'<li><h3>{access_name(name, i)}</h3><p>{how}</p></li>' for name, i, how in C.INSTRUCTOR_ACCESS)
    shot_src = shot("scheduler")
    fig = ""
    if shot_src:
        w, h = img_size(shot_src)
        fig = (f'<figure class="adm__shot glass"><a href="{u}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img src="{shot_src}" alt="" width="{w}" height="{h}" loading="lazy" decoding="async"></a>'
               f'<figcaption>The Scheduler&rsquo;s home page: one box for students, who use their class&rsquo;s link or code, and one for instructors.</figcaption></figure>')
    lede = ("For instructors: the Scheduler, which made the schedule for the student presentations in classes 10 through 13, "
            "and how to get instructor access to the course&rsquo;s sites.")
    mark = '<a href="#scheduler">Scheduler</a><span aria-hidden="true"> &middot; </span><a href="#instructors">Instructor access</a>'
    body = f"""{page_head(mark, "Admin", lede)}
<div class="wrap adm">
  <section class="adm__sec" id="scheduler" aria-labelledby="scheduler-t">
    <div class="adm__grid">
      <article class="mc glass adm__card">
        <p class="mc__k">Live site &middot; <a class="ul" href="syllabus.html#schedule">Classes 10&ndash;13 &middot; {pres}</a></p>
        <h2 class="mc__t" id="scheduler-t">Scheduler</h2>
        <p class="mc__what">{S["what"]}</p>
        <p class="mc__p"><b>In this course.</b> {S["course"]}</p>
        <p class="mc__p"><b>Who can use it.</b> {S["who"]}</p>
        <p class="mc__p"><b>Your data.</b> {S["data"]} The <a class="ul" href="{u}/privacy" target="_blank" rel="noopener">Privacy page</a> lists what is stored.</p>
        <p class="mc__p"><b>Address.</b> <a class="ul" href="{u}" target="_blank" rel="noopener">{bare(u)}</a></p>
        <p class="mc__acts"><a class="btn btn--ink" href="{u}" target="_blank" rel="noopener">Open the Scheduler{EXT}</a><a class="btn" href="{u}/how-it-works" target="_blank" rel="noopener">How it works{EXT}</a><a class="ul ext" href="{S["repo"]}" target="_blank" rel="noopener">Source code</a></p>
      </article>
      {fig}
    </div>
    <div class="adm__more">
      <div><h3 class="adm__h">How a professor uses it</h3><ol class="steps">{steps}</ol></div>
      <div><h3 class="adm__h">How it stays up</h3><dl class="facts facts--long">{hostfacts}</dl></div>
    </div>
  </section>
  <section class="adm__sec" id="instructors" aria-labelledby="instructors-t">
    {lsec_head("instructors-t", "Instructor access")}
    <p class="lsec__lede">Which of the course&rsquo;s sites have an instructor view, and how an instructor gets in.</p>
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
    lede = ('There is no page at this address. The <a class="ul" href="/cs-and-law/">home page</a> has the syllabus and every lecture, '
            'and <a class="ul" href="/cs-and-law/demos/">All demos</a> lists every demo.')
    body = page_head("404", "Page not found", lede)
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
