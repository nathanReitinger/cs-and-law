#!/usr/bin/env python3
"""Build the CS&Law site: python3 _build/build.py

Reads content.py (course, classes, demos, readings) and writes static HTML.
No dependencies beyond the standard library; notebook previews use
`jupyter nbconvert` when it is installed (they are skipped otherwise).
"""
import datetime as dt
import html
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import content as C  # noqa: E402

D = {d["id"]: d for d in C.DEMOS}
LAYER_NAME = dict(C.LAYERS)
KIND = {
    "here": ("Runs here", "badge--here", "chip--here"),
    "live": ("Live site", "badge--live", "chip--live"),
    "nb": ("Notebook", "badge--nb", "chip--nb"),
    "room": ("In the room", "badge--room", "chip--room"),
}
ARR = "&rarr;"
EXT = "&nearr;"


def esc(s):
    return html.escape(s, quote=True)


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


def cls_title(c, sep=": "):
    return c["title"] + (f"{sep}<em>{c['em']}</em>" if c["em"] else "")


def num(n):
    return f"{n:02d}"


def shot(demo_id):
    for ext in ("jpg", "png", "webp"):
        p = ROOT / "assets" / "img" / "shots" / f"{demo_id}.{ext}"
        if p.exists():
            return f"assets/img/shots/{demo_id}.{ext}"
    return ""


def demo_link(d, r):
    """(href, attrs) for a demo's main link."""
    if d.get("href"):
        return r + d["href"], ""
    return d["ext"], ' target="_blank" rel="noopener"'


def class_of(d):
    return next(c for c in C.CLASSES if c["n"] == d["n"])


# ---------------------------------------------------------------------------
# chrome
# ---------------------------------------------------------------------------
THEME_JS = "(function(){try{var t=localStorage.getItem('cslaw-theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();"
MOON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5a6.5 6.5 0 1 0 0 13V1.5Z" fill="currentColor"/><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>'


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
<meta name="theme-color" content="#f3efe6">
<link rel="icon" href="{r}assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{r}assets/fonts/instrument-serif-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{r}assets/fonts/newsreader-latin-standard-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}assets/css/site.css">
<script>{THEME_JS}</script>
{extra}</head>
"""


def header(r, current=""):
    def a(key, href, n, label):
        cur = ' aria-current="page"' if key == current else ""
        return f'<a href="{href}"{cur}><span class="n">{n}</span>{label}</a>'
    return f"""<a class="skip" href="#main">Skip to content</a>
<header class="site-head"><div class="wrap">
  <a class="logo" href="{r or './'}" aria-label="CS&amp;Law home"><span class="logo__mark">CS<i>&amp;</i>Law</span><span class="logo__meta">{C.COURSE['code']} / {C.COURSE['term']}</span></a>
  <nav class="nav" aria-label="Site">
    {a('course', (r or './') + '#course', '01', 'Course')}
    {a('lab', r + 'demos/', '02', 'Demo Lab')}
    {a('syllabus', r + 'syllabus.html', '03', 'Syllabus')}
    {a('teach', r + 'teach.html', '04', 'Teach it')}
  </nav>
  <div class="head-tools">
    <span class="clock" data-clock title="Local time where the seminar meets">Chicago <b>--:--:--</b></span>
    <button class="theme-toggle" type="button" aria-label="Switch between light and dark">{MOON}</button>
    <button class="menu-btn" type="button" aria-expanded="false">Menu</button>
  </div>
</div></header>
"""


def footer(r, extra_js=""):
    repos = [("Pizza poll", "https://github.com/nathanReitinger/roommates.com-demo"),
             ("Panopti", "https://github.com/nathanReitinger/privacyWaves"),
             ("Group Python lab", "https://github.com/nathanReitinger/ML-basics-groupCoding"),
             ("simsim", "https://github.com/nathanReitinger/simsim"),
             ("Gandalf", "https://github.com/nathanReitinger/gandalf"),
             ("Dial-In 1986", "https://github.com/nathanReitinger/dialin-1986"),
             ("Stack Smash Stepper", "https://github.com/nathanReitinger/smash")]
    li = "".join(f'<li><a href="{u}" target="_blank" rel="noopener">{t} {EXT}</a></li>' for t, u in repos)
    return f"""<footer class="site-foot"><div class="wrap">
  <div class="foot-grid">
    <div class="col-a">
      <p class="foot-credit">Computer Science and the Law was designed, top to bottom, and is taught by <a href="{C.COURSE['profile']}" target="_blank" rel="noopener">Nathan Reitinger</a>.</p>
      <p class="caps muted">{C.COURSE['school']} &middot; {C.COURSE['code']} &middot; first taught {C.COURSE['term']}</p>
    </div>
    <div class="col-b"><h4>This site</h4><ul>
      <li><a href="{r or './'}#course">Course outline</a></li>
      <li><a href="{r}demos/">The Demo Lab</a></li>
      <li><a href="{r}syllabus.html">Syllabus</a></li>
      <li><a href="{r}teach.html">Teach it</a></li>
      <li><a href="{C.COURSE['repo']}" target="_blank" rel="noopener">Source on GitHub {EXT}</a></li>
    </ul></div>
    <div class="col-c"><h4>Demo repositories</h4><ul>{li}</ul></div>
  </div>
  <div class="foot-mark" aria-hidden="true">CS<i>&amp;</i>Law</div>
  <div class="foot-base">
    <span>&copy; 2026 Nathan Reitinger</span>
    <span>No cookies &middot; no trackers &middot; no analytics</span>
    <span>Set in Instrument Serif, Newsreader &amp; JetBrains Mono</span>
  </div>
</div></footer>
<script src="{r}assets/js/site.js" defer></script>
{extra_js}</body>
</html>
"""


def write(path, title, desc, body, current="", extra_head="", extra_js="", bare=False):
    depth = path.count("/")
    r = "../" * depth
    out = head(title, desc, r, extra_head) + "<body>\n" + header(r, current) + f'<main id="main">\n{body}\n</main>\n'
    out += footer(r, extra_js)
    p = ROOT / path
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(out)
    return p


# ---------------------------------------------------------------------------
# shared fragments
# ---------------------------------------------------------------------------
def chip(d, r):
    label, _, cc = KIND[d["kind"]]
    href, attrs = demo_link(d, r)
    return f'<a class="chip {cc}" href="{href}"{attrs}><span class="k">{label}</span>{d["title"]}</a>'


def badge(kind):
    label, bc, _ = KIND[kind]
    return f'<span class="badge {bc}">{label}</span>'


def glyph(layer):
    keys = [k for k, _ in C.LAYERS]
    return '<span class="glyph" aria-hidden="true">' + "".join(
        f'<i class="{"on" if k == layer else ""}"></i>' for k in keys) + "</span>"


def demo_card(d, r, heading="h3"):
    href, attrs = demo_link(d, r)
    s = shot(d["id"])
    c = class_of(d)
    acts = []
    main_label = {"here": "Launch the demo", "live": "Open the live site", "nb": "Read the notebook", "room": "How to run it"}[d["kind"]]
    acts.append(f'<a class="btn btn--hl" href="{href}"{attrs}>{main_label} <span class="arr">{ARR}</span></a>')
    if d.get("notebook"):
        acts.append(f'<a class="btn" href="{colab_url(d["notebook"])}" target="_blank" rel="noopener">Open in Colab {EXT}</a>')
        if d["kind"] == "here":
            acts.append(f'<a class="btn btn--ghost" href="{r}notebooks/{d["notebook"]}.html">Notebook version</a>')
    if d.get("repo"):
        acts.append(f'<a class="btn btn--ghost" href="{d["repo"]}" target="_blank" rel="noopener">Source {EXT}</a>')
    if s:
        pic = f'<a class="dcard__shot" href="{href}"{attrs} style="background-image:url(\'{r}{s}\')" aria-label="Open {esc(strip_tags(d["title"]))}"></a>'
    else:
        pic = f'<a class="dcard__shot dcard__shot--blank" href="{href}"{attrs}><span>{KIND[d["kind"]][0]}</span></a>'
    return f"""<article class="dcard reveal" id="demo-{d['id']}">
  <div>
    <div class="dcard__top">{badge(d['kind'])}<span class="badge badge--class">&sect;{num(c['n'])} &middot; {c['short']}</span></div>
    <{heading}>{d['title']}</{heading}>
    <p>{d['what']}</p>
    <p class="why"><b>In class.</b> {d['use']}</p>
    {f'<p class="micro faint">{d["note"]}</p>' if d.get('note') else ''}
    <div class="dcard__acts">{''.join(acts)}</div>
  </div>
  {pic}
</article>"""


def colab_url(nb):
    return f"https://colab.research.google.com/github/{C.COURSE['repo_slug']}/blob/{C.COURSE['branch']}/notebooks/{nb}.ipynb"


def reading(rd):
    title = f'<i>{rd["t"]}</i>'
    bits = []
    if rd["a"]:
        bits.append(rd["a"])
    bits.append(rd["s"])
    meta = []
    if rd["p"]:
        meta.append(f'<span class="pages">Read: {rd["p"]}</span>')
    if rd["u"]:
        host = re.sub(r"^https?://(www\.)?", "", rd["u"]).split("/")[0]
        meta.append(f'<a href="{esc(html.unescape(rd["u"]))}" target="_blank" rel="noopener">{host} {EXT}</a>')
    if rd.get("note"):
        meta.append(f'<span>{rd["note"]}</span>')
    return f"""<li class="reading"><span class="cite">{title}<br><span class="muted">{' &middot; '.join(bits)}</span></span>{'<span class="meta">' + ''.join(meta) + '</span>' if meta else ''}</li>"""


def rgroup(label, items, count=True):
    if not items:
        return ""
    n = f"<span>{len(items)}</span>" if count else ""
    return f'<div class="rgroup"><div class="rgroup__t"><span>{label}</span>{n}</div><ul class="readings">{"".join(reading(x) for x in items)}</ul></div>'


# ---------------------------------------------------------------------------
# home
# ---------------------------------------------------------------------------
def hero_html():
    word = "CS&Law"
    codes = [ord(ch) for ch in word]
    bytes_html = "".join(
        f'<div class="byte{" amp" if ch == "&" else ""}"><span class="ch">{esc(ch)}</span><span class="hx">{b:02X}</span></div>'
        for ch, b in zip(word, codes))
    bits = [f"{b:08b}" for b in codes]
    def bitrow(seg, offset):
        return '<div class="row">' + "".join(
            f'<span class="{"amp" if offset + i == 2 else ""}">{x}</span>' for i, x in enumerate(seg)) + "</div>"
    bits_html = bitrow(bits[:3], 0) + bitrow(bits[3:], 3)
    sw = []
    for bi, b in enumerate(bits):
        for x in b:
            sw.append(f'<span data-bit="{x}" class="{"amp" if bi == 2 else ""}"></span>')
    caps = {
        5: "What a person sees: six characters on a screen. Every class in this course starts here, with what you see, and then goes down a layer.",
        4: "What the browser reads: markup. Even here the ampersand needs special handling, written as <code>&amp;amp;</code>. The law's favorite symbol is a special character in code.",
        3: "How it is stored: one number per character (UTF-8, in hexadecimal). The ampersand is byte <code>0x26</code>, which is 38.",
        2: "What the machine sees: each byte is eight bits, so six characters take forty-eight of them.",
        1: "What is physically there: forty-eight tiny switches, each on or off. Privacy, speech, copyright, and crime all run on this.",
    }
    rail = [(5, "People", "what you see"), (4, "Code", "what the browser reads"), (3, "Bytes", "how it is stored"),
            (2, "Bits", "what the machine sees"), (1, "Switches", "what is physically there")]
    rail_html = "".join(
        f'<div class="rail__item{" is-on" if lv == 5 else ""}" data-layer="{lv}"><span class="n">0{lv}</span><span class="t">{t}</span><span class="d">{d}</span></div>'
        for lv, t, d in rail)
    return f"""<section class="hero">
  <div class="wrap">
    <div class="hero__top"><span>{C.COURSE['school']}</span><span>{C.COURSE['code']} &middot; {C.COURSE['term']}</span><span class="hide-sm">Designed &amp; taught by {C.COURSE['instructor']}</span></div>
    <div class="hero__stage" data-morph>
      <div class="hero__left">
        <div class="morph">
          <div class="morph__layer is-on" data-layer="5" data-caption="{esc(caps[5])}">
            <h1 class="wordmark"><span class="sr-only">CS&amp;Law: Computer Science and the Law</span><span class="wordmark-wrap" aria-hidden="true">CS<i>&amp;</i>Law</span></h1>
          </div>
          <div class="morph__layer" data-layer="4" data-caption="{esc(caps[4])}" aria-hidden="true">
            <div class="code-layer"><span class="tag">&lt;h1&gt;</span>CS<span class="ent">&amp;amp;</span>Law<span class="tag">&lt;/h1&gt;</span></div>
          </div>
          <div class="morph__layer" data-layer="3" data-caption="{esc(caps[3])}" aria-hidden="true"><div class="bytes-layer">{bytes_html}</div></div>
          <div class="morph__layer" data-layer="2" data-caption="{esc(caps[2])}" aria-hidden="true"><div class="bits-layer">{bits_html}</div></div>
          <div class="morph__layer" data-layer="1" data-caption="{esc(caps[1])}" aria-hidden="true"><div class="switch-layer">{''.join(sw)}</div></div>
        </div>
        <p class="morph__caption" aria-live="polite">{caps[5]}</p>
      </div>
      <aside class="rail" aria-label="Pop the hood">
        <div class="rail__hint"><i class="blink"></i>Pop the hood &middot; drag, click, or use &uarr; &darr;</div>
        <div class="rail__track" role="slider" tabindex="0" aria-label="Layer of the computing stack" aria-orientation="vertical" aria-valuemin="1" aria-valuemax="5" aria-valuenow="5" aria-valuetext="People">
          <span class="rail__knob" aria-hidden="true"></span>
          {rail_html}
        </div>
      </aside>
    </div>
    <div class="hero__below">
      <div class="hero__lede">
        <p class="big">A law-school seminar that pops the hood on the technologies the law keeps colliding with.</p>
        <p>Thirteen sessions. Nine of them take one technology apart (data, databases, the internet, online tracking, machine learning, encryption, hacking) and pair it with the legal questions it raises. Every one of those classes is built around a demo that students run themselves. All of the demos are here, and all of them work, most of them right in your browser.</p>
        <div class="hero__ctas">
          <a class="btn btn--hl" href="demos/">Enter the Demo Lab <span class="arr">{ARR}</span></a>
          <a class="btn" href="#course">Read the outline <span class="arr">&darr;</span></a>
          <a class="btn btn--ghost" href="teach.html">Teach it yourself</a>
        </div>
      </div>
      <div class="byline">
        <span class="caps muted">Course designed &amp; taught by</span>
        <div class="who">{C.COURSE['instructor']}</div>
        <p>{C.COURSE['school']}. {C.COURSE['code']}, first taught in {C.COURSE['term']}. No computer science background expected.</p>
        <a class="arrow-link" href="{C.COURSE['profile']}" target="_blank" rel="noopener">Faculty profile <span class="arr">{EXT}</span></a>
      </div>
    </div>
  </div>
</section>"""


def stats_html():
    n_here = sum(1 for d in C.DEMOS if d["kind"] == "here")
    nbs = len(list((ROOT / "notebooks").glob("*.ipynb")))
    items = [("13", "sessions"), ("9", "technical classes"), (str(len(C.DEMOS)), "demos"), (str(n_here), "run in your browser"), (str(nbs), "notebooks")]
    return '<div class="wrap"><div class="stats">' + "".join(
        f'<div class="stat reveal"><b>{a}</b><span>{b}</span></div>' for a, b in items) + "</div></div>"


def ticker_html():
    words = ["Bits", "Decision trees", "COMPAS", "SQL", "Joins", "Re-identification", "Differential privacy", "TCP",
             "HTTP", "Wireshark", "&sect;&thinsp;230", "Cookies", "Fingerprinting", "GDPR", "Neural networks",
             "Memorization", "Diffusion", "SSCD", "Prompt injection", "AES", "RSA", "Diffie&ndash;Hellman",
             "Fifth Amendment", "Buffer overflows", "The CFAA", "<i>Van Buren</i>"]
    seq = "".join(f"<span>{w}</span><span><b>&amp;</b></span>" for w in words)
    return f'<div class="ticker" aria-hidden="true"><div class="ticker__inner">{seq}{seq}</div></div>'


def outline_html(r=""):
    layer_classes = {k: [] for k, _ in C.LAYERS}
    for c in C.CLASSES:
        layer_classes[c["layer"]].append(f"&sect;{num(c['n'])}")
    layer_classes["people"].append("&sect;10&ndash;13")
    li = "".join(
        f'<li data-key="{k}"><span class="lname">{name}</span><span class="lclasses">{" ".join(layer_classes[k])}</span></li>'
        for k, name in C.LAYERS)
    rows = []
    for c in C.CLASSES:
        chips = "".join(chip(D[i], r) for i in c["demos"])
        rows.append(f"""<article class="crow reveal" data-key="{c['layer']}" data-num="&sect;{num(c['n'])}" data-layername="{esc(strip_tags(LAYER_NAME[c['layer']]))}" data-short="{esc(strip_tags(c['short']))}" data-tech="{esc(strip_tags(c['tech']))}">
  <div class="crow__num">{num(c['n'])}<small>{short_date(c['date'])}</small></div>
  <div>
    <a class="crow__title" href="{r}classes/{num(c['n'])}.html">{cls_title(c)}</a>
    <p class="crow__tech">{c['tech']}</p>
    <p class="crow__desc">{c['desc']}</p>
    <div class="crow__demos">{chips}</div>
  </div>
  <div class="crow__side">{glyph(c['layer'])}<a class="crow__open" href="{r}classes/{num(c['n'])}.html">Open class {ARR}</a></div>
</article>""")
    p = C.PRESENTATIONS
    dates = ", ".join(short_date(x) for x in p["dates"])
    rows.append(f"""<article class="crow crow--quiet reveal" data-key="people" data-num="&sect;10&ndash;13" data-layername="People &amp; institutions" data-short="Research presentations" data-tech="Fifteen minutes each, then questions">
  <div class="crow__num">10<small>&ndash;13</small></div>
  <div>
    <a class="crow__title" href="{r}syllabus.html#paper">{p['title']}</a>
    <p class="crow__tech">{dates}</p>
    <p class="crow__desc">{p['desc']}</p>
  </div>
  <div class="crow__side">{glyph('people')}<a class="crow__open" href="{r}syllabus.html#paper">The paper {ARR}</a></div>
</article>""")
    return f"""<section class="sec" id="course">
  <div class="wrap">
    <div class="sec__label"><span class="idx">01</span><span class="grow">The course</span><span>Thirteen sessions &middot; Aug&ndash;Nov 2026</span></div>
    <div class="split" style="margin-bottom:clamp(40px,5vw,80px)">
      <h2 class="sec__title reveal" style="grid-column:1/span 7">Thirteen Tuesdays, <em>one stack.</em></h2>
      <p class="sec__intro reveal" style="grid-column:8/span 5;align-self:end">The semester walks down the computing stack, from the data people produce to the memory a program runs in, and stops at each layer where the law has trouble keeping up.</p>
    </div>
    <div class="outline">
      <aside class="stackmap" aria-label="Where each class sits in the stack">
        <div class="stackmap__title"><span>The stack</span><span>top &darr; bottom</span></div>
        <ol>{li}</ol>
        <div class="stackmap__now"><div class="k">&sect;01 &middot; People &amp; institutions</div><div class="v">Law on law</div><div class="tech">The computing stack &middot; algorithms</div></div>
      </aside>
      <div class="rows">{''.join(rows)}</div>
    </div>
  </div>
</section>"""


def lab_index_html(r=""):
    counts = {k: sum(1 for d in C.DEMOS if d["kind"] == k) for k in KIND}
    btns = [f'<button type="button" data-filter="all" aria-pressed="true">All<span class="count">{len(C.DEMOS)}</span></button>']
    btns += [f'<button type="button" data-filter="{k}" aria-pressed="false">{KIND[k][0]}<span class="count">{counts[k]}</span></button>' for k in KIND]
    rows = []
    for i, d in enumerate(C.DEMOS, 1):
        href, attrs = demo_link(d, r)
        c = class_of(d)
        s = shot(d["id"])
        ds = f' data-shot="{r}{s}"' if s else ""
        rows.append(f"""<a class="lrow" href="{href}"{attrs} data-kind="{d['kind']}"{ds}>
  <span class="lrow__n">{num(i)}</span>
  <span class="lrow__t">{d['title']}</span>
  <span class="lrow__d">{d['short']}</span>
  <span class="lrow__c">&sect;{num(c['n'])} &middot; {c['short']}</span>
  <span class="lrow__go">{badge(d['kind'])}<span aria-hidden="true">{EXT if attrs else ARR}</span></span>
</a>""")
    return f"""<div class="lab-filters" role="group" aria-label="Filter demos">{''.join(btns)}</div>
<div class="lab">{''.join(rows)}</div>
<div class="peek" aria-hidden="true"></div>"""


def weeks_html():
    start = dt.date(2026, 8, 25)
    marks = {
        "2026-08-25": ("d", "01"), "2026-09-01": ("d", "02"), "2026-09-08": ("d", "03"), "2026-09-15": ("d", "04"),
        "2026-09-22": ("d", "05"), "2026-09-29": ("d", "06"), "2026-10-06": ("d", "07"), "2026-10-13": ("d", "08"),
        "2026-10-20": ("x", "&rarr;"), "2026-10-27": ("p", "10"), "2026-11-03": ("d", "09"), "2026-11-10": ("p", "11"),
        "2026-11-17": ("p", "12"), "2026-11-24": ("p", "13"), "2026-12-01": ("", ""), "2026-12-08": ("", ""),
    }
    cells = []
    for i in range(16):
        day = start + dt.timedelta(weeks=i)
        k, label = marks.get(day.isoformat(), ("", ""))
        title = f"{day.strftime('%b')} {day.day}"
        cells.append(f'<span class="{k}" title="{title}">{label}</span>')
    return '<div class="weeks">' + "".join(cells) + "</div>"


def timeline_html():
    start, end = dt.date(2026, 8, 20), dt.date(2026, 12, 10)
    span = (end - start).days
    evs = []
    for i, (iso, label, sub) in enumerate(C.DEADLINES):
        x = (d8(iso) - start).days / span * 100
        cls = "hlv" if "due" in label.lower() or "approved" in label.lower() else ""
        low = " low" if i % 2 else ""
        pos = f"right:{100 - x:.2f}%" if x > 80 else f"left:{x:.2f}%"   # late labels hang left of their tick
        endc = " end" if x > 80 else ""
        evs.append(f'<div class="timeline__tick" style="left:{x:.2f}%"></div><div class="timeline__ev {cls}{low}{endc}" style="{pos}"><b>{label}</b>{short_date(iso)}{" &middot; " + sub if sub else ""}</div>')
    months = "".join(  # each month label sits at the first of its month (August at the left edge)
        f'<span style="left:{(max(start, dt.date(2026, m, 1)) - start).days / span * 100:.2f}%">{name}</span>'
        for m, name in [(8, "Aug"), (9, "Sep"), (10, "Oct"), (11, "Nov"), (12, "Dec")])
    return f'<div class="timeline"><div class="timeline__bar">{"".join(evs)}</div><div class="timeline__months">{months}</div></div>'


def grading_html():
    rows = "".join(
        f'<div class="grade__row"><span class="lab">{n}</span><span class="grade__bar{" paper" if n == "Paper" else ""}"><i style="--w:{v}%"></i></span><span class="pct">{v}%</span></div>'
        for n, v in C.GRADING)
    return f'<div class="grade">{rows}</div>'


def build_home():
    body = hero_html() + stats_html() + '<div style="height:clamp(40px,5vw,70px)"></div>' + ticker_html() + outline_html()
    body += f"""<section class="sec" id="lab" style="padding-top:0">
  <div class="wrap">
    <div class="sec__label"><span class="idx">02</span><span class="grow">The Demo Lab</span><span>{len(C.DEMOS)} demos</span></div>
    <div class="split" style="margin-bottom:clamp(30px,4vw,60px)">
      <h2 class="sec__title reveal" style="grid-column:1/span 7">Every demo <em>works.</em> Click one.</h2>
      <p class="sec__intro reveal" style="grid-column:8/span 5;align-self:end">The four classroom apps (a poll, a store, a coding lab, and a hacking survey) are already running. Click one and the real Python app starts inside your browser: no server, nothing to install.</p>
    </div>
    {lab_index_html()}
    <p style="margin-top:28px"><a class="arrow-link" href="demos/">Open the full Demo Lab, with screenshots and instructions <span class="arr">{ARR}</span></a></p>
  </div>
</section>
<section class="sec sec--ink" id="teach">
  <div class="wrap">
    <div class="sec__label"><span class="idx">03</span><span class="grow">Teach it</span><span>Fork it, adapt it, run it</span></div>
    <div class="split" style="margin-bottom:clamp(30px,4vw,60px)">
      <h2 class="sec__title reveal" style="grid-column:1/span 8">Make it <em>yours.</em></h2>
      <p class="sec__intro reveal" style="grid-column:9/span 4;align-self:end">Everything a new instructor needs is public: the outline, the readings, and the code for every demo.</p>
    </div>
    <div class="modes">
      <div class="mode reveal"><span class="n">01 &middot; In the browser</span><h3>Open a tab.</h3><p>Every demo marked <span class="badge badge--here">Runs here</span> works on this site, on any laptop, with nothing to install. Use them to prepare, or put them on the projector.</p></div>
      <div class="mode reveal"><span class="n">02 &middot; With the room</span><h3>Project it.</h3><p>Each classroom app opens with several students side by side, so the room watches a vote land, a tracker learn, or a roster fill in, from both ends at once. Students can open the same link on their own laptops and phones; each gets a private copy to explore.</p></div>
      <div class="mode reveal"><span class="n">03 &middot; In a notebook</span><h3>Code without installing.</h3><p>The notebooks open in Google Colab with one click, so students run real Python from the first week. They can also be read right here.</p></div>
    </div>
    <p style="margin-top:34px"><a class="btn btn--hl" href="teach.html">The instructor's guide <span class="arr">{ARR}</span></a></p>
  </div>
</section>
<section class="sec" id="structure">
  <div class="wrap">
    <div class="sec__label"><span class="idx">04</span><span class="grow">How the course works</span><span>Discussion, then research</span></div>
    <div class="split" style="margin-bottom:clamp(30px,4vw,56px)">
      <h2 class="sec__title reveal" style="grid-column:1/span 7">Nine layers, <em>one paper.</em></h2>
      <p class="sec__intro reveal" style="grid-column:8/span 5;align-self:end">Discussion classes first, each built on readings and a demo. Then the students take over with research of their own.</p>
    </div>
    <div class="split">
      <div style="grid-column:1/span 7">
        <p class="caps muted" style="margin-bottom:6px">The semester, week by week</p>
        {weeks_html()}
        <p class="micro faint" style="margin-top:10px">Black: discussion classes. Yellow: presentations. Class 9 met as a make-up session on Thursday, Nov 5; there was no class on Nov 3 (day of civic service).</p>
        {timeline_html()}
      </div>
      <div style="grid-column:9/span 4">
        <p class="caps muted" style="margin-bottom:14px">Grading</p>
        {grading_html()}
        <p style="margin-top:22px;font-size:var(--fs-small)" class="muted">A research paper of at least 7,000 words, written in stages: a topic proposal, a full draft with detailed feedback, and a final paper.</p>
        <a class="arrow-link" href="syllabus.html">The full syllabus <span class="arr">{ARR}</span></a>
      </div>
    </div>
  </div>
</section>"""
    write("index.html", "CS&amp;Law: Computer Science and the Law", "A law-school seminar that pops the hood on the technologies the law keeps colliding with, designed and taught by Nathan Reitinger. Outline, readings, and every demo, working.", body, current="")


# ---------------------------------------------------------------------------
# class pages
# ---------------------------------------------------------------------------
SPOONS = """<section id="spoons">
  <div class="h-label"><span class="idx">&rarr;</span>Activity: Spoons, as an algorithm</div>
  <div class="prose"><p>Deal four cards to each player and put one spoon fewer than the number of players in the middle of the table. Play a few fast rounds. Then ask the room to write the rules down precisely enough that a computer could follow them. Something like:</p></div>
<pre class="code"><span class="c"># n players, n - 1 spoons in the middle</span>
SPOONS(players):
    deal 4 cards to every player
    while more than one player remains:
        PLAY-ROUND(players)
        the player left without a spoon is out

PLAY-ROUND(players):
    repeat until every spoon is taken:
        the dealer draws a card, keeps one, passes one left
        every other player takes the card passed to them, keeps one, passes one left
        if your hand is four of a kind: take a spoon
        if you see anyone take a spoon: take one too, fast</pre>
  <div class="prose"><p>The last line is where it gets interesting. Everyone is acting at once, the spoons are a shared resource, and two hands can reach for the last spoon at the same moment. That is a <b>race condition</b>, the same class of bug behind double-spent bank balances and oversold concert tickets. The rules of a children's game turn out to need the same care as a database.</p></div>
</section>"""

INSPECT = """<section id="inspect">
  <div class="h-label"><span class="idx">&rarr;</span>Activity: edit the page you are reading</div>
  <div class="prose"><ol>
    <li>Open any news site in Chrome, Firefox, Safari, or Edge.</li>
    <li>Right-click a headline and choose <b>Inspect</b> (in Safari, first enable the Develop menu in Settings &rarr; Advanced).</li>
    <li>In the panel that opens, double-click the headline's text and type something new. Press Enter.</li>
    <li>The front page now says what you wrote, on your screen. Reload, and it is gone.</li>
  </ol>
  <p>The lesson: a web page is a document your computer received and is rendering for you. You can change your copy; you cannot change theirs. Ask what that means for screenshots offered as evidence, for &ldquo;what the website said,&rdquo; and for paywalls that are only a layer drawn on top of the article.</p></div>
</section>"""


def build_classes():
    for i, c in enumerate(C.CLASSES):
        r = "../"
        demos = "".join(demo_card(D[x], r) for x in c["demos"])
        agenda = "".join(f"<li><div>{a}</div></li>" for a in c["agenda"])
        prompts = "".join(f"<li>{q}</li>" for q in c["prompts"])
        extra = (SPOONS + INSPECT) if c["n"] == 1 else ""
        aside = (rgroup("Assigned reading", c["readings"]) + rgroup("Material", c["material"]) +
                 rgroup("Media (optional)", c["media"]) + rgroup("Optional", c["optional"]) +
                 rgroup("Discussed in class", c.get("discussed", [])))
        if not c["readings"]:
            aside = '<p class="note" style="margin-bottom:22px"><span class="k">No reading assigned</span>The first class has no assigned reading. The material below frames the discussion.</p>' + aside
        prev_c = C.CLASSES[i - 1] if i > 0 else None
        next_c = C.CLASSES[i + 1] if i + 1 < len(C.CLASSES) else None
        pager = '<nav class="pager wrap" aria-label="Classes">'
        pager += (f'<a href="{num(prev_c["n"])}.html"><span class="k">&larr; &sect;{num(prev_c["n"])}</span><br><span class="t">{prev_c["short"]}</span></a>' if prev_c
                  else f'<a href="../#course"><span class="k">&larr; Overview</span><br><span class="t">All classes</span></a>')
        pager += (f'<a href="{num(next_c["n"])}.html"><span class="k">&sect;{num(next_c["n"])} &rarr;</span><br><span class="t">{next_c["short"]}</span></a>' if next_c
                  else '<a href="../syllabus.html#paper"><span class="k">&sect;10&ndash;13 &rarr;</span><br><span class="t">Research presentations</span></a>')
        pager += "</nav>"
        body = f"""<header class="phead phead--class"><div class="wrap" style="position:relative">
  <span class="bignum" aria-hidden="true">{num(c['n'])}</span>
  <div class="phead__kicker"><a href="../#course">&larr; All classes</a><span>&sect;{num(c['n'])}</span><span>{long_date(c['date'])}</span></div>
  <h1>{cls_title(c, ':<br>')}</h1>
  <p class="phead__lede">{c['desc']}</p>
  <div class="tech-line"><span class="badge badge--class">{LAYER_NAME[c['layer']]}</span><span>{c['tech']}</span></div>
</div></header>
<div class="wrap cbody">
  <div class="cbody__main">
    <section><div class="h-label"><span class="idx">01</span>The demo{'s' if len(c['demos']) > 1 else ''}</div>{demos}</section>
    <section><div class="h-label"><span class="idx">02</span>In the room</div><ol class="agenda">{agenda}</ol></section>
    <section><div class="h-label"><span class="idx">03</span>For discussion</div><ol class="prompts">{prompts}</ol></section>
    {extra}
  </div>
  <aside class="aside" aria-label="Readings">{aside}</aside>
</div>
{pager}"""
        title = f"&sect;{num(c['n'])} {strip_tags(c['title'])}" + (f": {strip_tags(c['em'])}" if c["em"] else "")
        write(f"classes/{num(c['n'])}.html", esc(title).replace("&amp;sect;", "&sect;"), c["desc"], body, current="course")


# ---------------------------------------------------------------------------
# demo lab
# ---------------------------------------------------------------------------
def build_lab():
    r = "../"
    counts = {k: sum(1 for d in C.DEMOS if d["kind"] == k) for k in KIND}
    groups = []
    for c in C.CLASSES:
        cards = "".join(demo_card(D[x], r, heading="h3") for x in c["demos"])
        groups.append(f"""<section class="sec sec--tight" id="c{num(c['n'])}" style="padding-bottom:0">
  <div class="sec__label"><span class="idx">&sect;{num(c['n'])}</span><span class="grow"><a href="../classes/{num(c['n'])}.html" style="text-decoration:none">{cls_title(c)}</a></span><span>{short_date(c['date'])}</span></div>
  {cards}
</section>""")
    body = f"""<header class="phead"><div class="wrap">
  <div class="phead__kicker"><span>02</span><span>The Demo Lab</span><span>{len(C.DEMOS)} demos from nine classes</span></div>
  <h1>The Demo <em>Lab.</em></h1>
  <p class="phead__lede">{counts['here']} run right here in your browser, {counts['live']} are live sites, {counts['nb']} are notebooks you can open in Colab, and {counts['room']} need nothing but a room.</p>
</div></header>
<div class="wrap">
  <section class="sec sec--tight" style="padding-bottom:10px">
    {lab_index_html(r)}
  </section>
  <section class="sec sec--tight" style="padding-bottom:0">
    <div class="note note--hl"><span class="k">How the classroom apps run here</span>The pizza poll, Panopti, the group lab, and the hacking poll are the same Flask apps used in class. On this site they run inside your browser: <a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a> provides Python, and a small service worker hands each page request to the app instead of to a server. There is nothing to install or start. Each visitor gets a private copy that resets on reload, and nothing you type leaves your computer. For ideas on using each one with a room, see <a href="../teach.html#apps">Teach it</a>.</div>
  </section>
  {''.join(groups)}
  <div style="height:clamp(60px,8vw,120px)"></div>
</div>"""
    write("demos/index.html", "The Demo Lab", "Every demo from CS&amp;Law, working: in-browser versions of the classroom apps, live sites, notebooks, and unplugged activities.", body, current="lab")


# ---------------------------------------------------------------------------
# syllabus
# ---------------------------------------------------------------------------
def build_syllabus():
    r = ""
    toc = [("about", "About"), ("objectives", "Objectives"), ("rules", "Ground rules"), ("paper", "The paper"),
           ("grading", "Grading"), ("schedule", "Schedule"), ("readings", "Readings"), ("policies", "Policies")]
    toc_html = "".join(f'<li><a href="#{k}"><span class="n">{i:02d}</span>{v}</a></li>' for i, (k, v) in enumerate(toc, 1))
    objectives = "".join(f"<li><b>{t}</b><p>{d}</p></li>" for t, d in C.OBJECTIVES)
    rules = "".join(f"<li><div>{x}</div></li>" for x in C.GROUND_RULES)
    ptypes = "".join(f'<div class="ptype"><b>{t}</b><p>{d}</p></div>' for t, d in C.PAPER_TYPES)
    sched = []
    for c in C.CLASSES:
        sched.append(f'<tr><td class="n">{num(c["n"])}</td><td class="d">{short_date(c["date"])}</td><td class="t"><a href="classes/{num(c["n"])}.html">{cls_title(c)}</a><span class="tech">{c["tech"]}</span></td></tr>')
        if c["n"] == 8:
            sched.append('<tr class="pres"><td class="n"></td><td class="d">Oct 20</td><td class="t">No class; class 9 moved to Thursday, Nov 5</td></tr>')
            sched.append(f'<tr class="pres"><td class="n">10</td><td class="d">Oct 27</td><td class="t">Research presentations (a)</td></tr>')
            sched.append('<tr class="pres"><td class="n"></td><td class="d">Nov 3</td><td class="t">No class (day of civic service)</td></tr>')
    sched.append('<tr class="pres"><td class="n">11</td><td class="d">Nov 10</td><td class="t">Research presentations (b) &middot; first draft due</td></tr>')
    sched.append('<tr class="pres"><td class="n">12</td><td class="d">Nov 17</td><td class="t">Research presentations (c)</td></tr>')
    sched.append('<tr class="pres"><td class="n">13</td><td class="d">Nov 24</td><td class="t">Research presentations (d)</td></tr>')
    sched.append('<tr class="pres"><td class="n"></td><td class="d">Dec 4</td><td class="t">Final paper due (end of the reading period)</td></tr>')
    reads = []
    for c in C.CLASSES:
        groups = (rgroup("Assigned", c["readings"]) + rgroup("Material", c["material"]) + rgroup("Media", c["media"]) + rgroup("Optional", c["optional"]))
        reads.append(f'<div style="margin-bottom:46px"><h3 class="display" style="font-size:clamp(28px,2.6vw,42px);margin-bottom:12px"><a href="classes/{num(c["n"])}.html" style="text-decoration:none">&sect;{num(c["n"])} {cls_title(c)}</a></h3>{groups}</div>')
    body = f"""<header class="phead"><div class="wrap">
  <div class="phead__kicker"><span>03</span><span>Syllabus</span><span>{C.COURSE['code']} &middot; {C.COURSE['term']} &middot; {C.COURSE['meets']}</span></div>
  <h1>The <em>syllabus.</em></h1>
  <p class="phead__lede">Computer Science and the Law: a two-hour seminar for law students. No prior background in computer science expected.</p>
</div></header>
<div class="wrap syl">
  <ol class="toc">{toc_html}</ol>
  <div>
    <section id="about"><h2>About the course</h2><div class="prose"><p style="font-size:var(--fs-lede);line-height:1.3">{C.ABSTRACT}</p><p>{C.ABSTRACT_2}</p></div></section>
    <section id="objectives"><h2>By the end, students can&hellip;</h2><ol class="objectives">{objectives}</ol></section>
    <section id="rules"><h2>Ground rules</h2><ol class="rules">{rules}</ol></section>
    <section id="paper"><h2>The paper</h2>
      <div class="prose"><p>The seminar culminates in a research paper of at least 7,000 words that satisfies the writing requirement. It is built in stages, and the last four sessions turn the room into a workshop: each student presents a paper in progress for fifteen minutes, then takes questions.</p></div>
      {timeline_html()}
      <p class="caps muted" style="margin:40px 0 12px">Five kinds of paper, discussed in class</p>
      <div class="ptypes">{ptypes}</div>
    </section>
    <section id="grading"><h2>Grading</h2>{grading_html()}<p class="muted" style="margin-top:18px;font-size:var(--fs-small)">Participation covers the readings, engagement, and attendance. The presentation is the fifteen-minute talk on the paper in progress.</p></section>
    <section id="schedule"><h2>Schedule</h2><table class="sched"><thead><tr><th>#</th><th>Date</th><th>Topic</th></tr></thead><tbody>{''.join(sched)}</tbody></table></section>
    <section id="readings"><h2>Readings, class by class</h2>{''.join(reads)}</section>
    <section id="policies"><h2>Policies</h2><div class="prose">
      <p><b>Use of AI.</b> AI tools are permitted.</p>
      <p><b>Accessibility.</b> Students who anticipate or experience disability-related barriers work with the university's accommodation office (at Northwestern, AccessibleNU), ideally within the first two weeks of the term.</p>
      <p><b>Academic integrity.</b> Students follow the university's academic integrity policies; written work may be checked for plagiarism.</p>
      <p><b>Changes.</b> The syllabus may change with sufficient notice.</p>
    </div></section>
  </div>
</div>"""
    write("syllabus.html", "Syllabus", "The syllabus for Computer Science and the Law (BUSCOM 615), Northwestern Pritzker School of Law, Fall 2026.", body, current="syllabus")


# ---------------------------------------------------------------------------
# teach
# ---------------------------------------------------------------------------
CLASSROOM = [
    dict(id="pizza", title="Pizza poll (Section 230)",
         show="Start in the <b>Fixed list</b> version with the three phones on the projector. Vote and watch every phone update, then step through <b>Open list</b>, <b>Filtered</b>, and <b>Weighted</b>. At each step, ask whether the site is still a neutral tool.",
         tips="Bring in more phones with <b>+ Add a student</b>. Anyone can close or reset the poll, which is a discussion point of its own."),
    dict(id="panopti", title="Panopti (tracking &amp; the GDPR)",
         show="Shop for a minute with the narration panel open, then switch from <b>v1</b> (notice and choice) to <b>v2</b> (a GDPR-style regime) and exercise the rights. The access report downloads as a real PDF.",
         tips="Before opening the panel, ask the class to predict what the store has worked out about you."),
    dict(id="ml-lab", title="Group Python lab (neural networks)",
         show="Join as a team on the left and run assignment 0. The instructor's roster on the right updates as you go. Then work up through the table, the single neuron, and the training loop.",
         tips="The instructor pane is already signed in. Add a second team to show how the roster follows a whole room."),
    dict(id="is-this-hacking", title="Is this hacking? (class poll)",
         show="Answer the scenarios on the student's phone and watch the instructor's dashboard count them. Then open <b>Results</b> and argue about where the room splits: scraping, unauthorized access, intent.",
         tips="The instructor pane is already signed in, and its <b>Builder</b> rewrites or reorders the scenarios for your own class."),
]


def build_teach():
    runs = []
    for x in CLASSROOM:
        d = D[x["id"]]
        src = f'<a class="btn btn--ghost" href="{d["repo"]}" target="_blank" rel="noopener">Source {EXT}</a>' if d.get("repo") else ""
        sh = shot(x["id"])
        pic = f'<a class="dcard__shot" href="demos/{x["id"]}/" style="background-image:url(\'{sh}\')" aria-label="Launch {esc(strip_tags(x["title"]))}"></a>' if sh else ""
        runs.append(f"""<div class="dcard reveal" id="run-{x['id']}" style="grid-template-columns:minmax(0,1fr) minmax(200px,32%)">
  <div><h3>{x['title']}</h3><p>{x['show']}</p><p class="muted">{x['tips']}</p><div class="dcard__acts"><a class="btn btn--hl" href="demos/{x['id']}/">Launch <span class="arr">{ARR}</span></a>{src}</div></div>
  {pic}
</div>""")
    live_rows = []
    for i, d in enumerate([y for y in C.DEMOS if y["kind"] == "live"], 1):
        href, attrs = demo_link(d, "")
        c = class_of(d)
        sh = shot(d["id"])
        ds = f' data-shot="{sh}"' if sh else ""
        live_rows.append(f"""<a class="lrow" href="{href}"{attrs} data-kind="live"{ds}>
  <span class="lrow__n">{num(i)}</span>
  <span class="lrow__t">{d['title']}</span>
  <span class="lrow__d">{d['short']}</span>
  <span class="lrow__c">&sect;{num(c['n'])} &middot; {c['short']}</span>
  <span class="lrow__go">{badge('live')}<span aria-hidden="true">{EXT}</span></span>
</a>""")
    body = f"""<header class="phead"><div class="wrap">
  <div class="phead__kicker"><span>04</span><span>Teach it</span><span>An instructor's guide</span></div>
  <h1>Teach it <em>yourself.</em></h1>
  <p class="phead__lede">This course was built to be borrowed. Here is how to use the materials, run the demos with a room full of students, and adapt the assignments.</p>
</div></header>
<div class="wrap">
  <section class="sec sec--tight">
    <div class="sec__label"><span class="idx">01</span><span class="grow">Start here</span></div>
    <div class="split">
      <div class="prose" style="grid-column:1/span 7">
        <p style="font-size:var(--fs-lede);line-height:1.3">Each technical class pairs a layer of the computing stack with a body of law and a demo that students run themselves. Take the whole sequence, or lift single classes into a course you already teach.</p>
        <p>The pattern that works: assign the readings, collect a question from every student the night before, open class with the demo (students on their own devices whenever possible), and spend the second hour on the law with the demo still on the screen. The demo gives everyone the same concrete thing to argue about.</p>
        <p>No class assumes a programming background. The second and third classes teach just enough Python and SQL for everything that follows, and every later demo can be run without reading the code.</p>
      </div>
      <div style="grid-column:9/span 4">
        <ul class="kv">
          <li><span>Format</span><span>Two-hour seminar, thirteen sessions</span></li>
          <li><span>Students</span><span>Law students; no CS background</span></li>
          <li><span>Assessment</span><span>Paper 70% &middot; presentation 15% &middot; participation 15%</span></li>
          <li><span>Tools</span><span>A browser, and Colab for the notebooks. Nothing to install.</span></li>
          <li><span>AI use</span><span>Permitted</span></li>
        </ul>
      </div>
    </div>
  </section>
  <section class="sec sec--tight">
    <div class="sec__label"><span class="idx">02</span><span class="grow">Three ways to run a demo</span></div>
    <div class="modes">
      <div class="mode"><span class="n">01 &middot; On the projector</span><h3>Nothing to install.</h3><p>Every demo marked <span class="badge badge--here">Runs here</span> starts the real code in the browser of whoever opens it. The classroom apps open with several students side by side, so one screen shows both ends of the system.</p></div>
      <div class="mode"><span class="n">02 &middot; On their devices</span><h3>Everyone at once.</h3><p>Send students the link. Each one gets a private copy on their own laptop or phone, so the whole room can vote, shop, or code at the same time, then compare what they saw. (Private means private: two students do not see each other's votes.)</p></div>
      <div class="mode"><span class="n">03 &middot; In Colab</span><h3>Real Python, week one.</h3><p>Each notebook has an &ldquo;Open in Colab&rdquo; button. Colab runs it on Google's machines; students need only a Google account.</p></div>
    </div>
  </section>
  <section class="sec sec--tight">
    <div class="sec__label" id="apps"><span class="idx">03</span><span class="grow">The classroom apps, in class</span><span>Already running</span></div>
    {''.join(runs)}
  </section>
  <section class="sec sec--tight">
    <div class="sec__label"><span class="idx">04</span><span class="grow">The live sites</span></div>
    <div class="prose"><p>These are already online: open the link and teach. Nothing to set up. The Roommates.com pages are the Internet Archive's own captures.</p></div>
    <div class="lab" style="margin-top:18px">{''.join(live_rows)}</div>
    <div class="peek" aria-hidden="true"></div>
  </section>
  <section class="sec sec--tight" style="padding-bottom:clamp(60px,8vw,120px)">
    <div class="sec__label"><span class="idx">05</span><span class="grow">The paper and the presentations</span></div>
    <div class="prose"><p>The research paper carries most of the grade, and it is built in public: a short topic proposal in the fourth week, a fifteen-minute presentation of the work in progress, a full draft with detailed written feedback, and a final paper. Encourage papers that use the technical half of the course, such as measuring something, auditing a system, or building a tool, as well as doctrinal ones.</p></div>
    <div class="ptypes" style="margin-top:20px">{''.join(f'<div class="ptype"><b>{t}</b><p>{d}</p></div>' for t, d in C.PAPER_TYPES)}</div>
    <p style="margin-top:34px" class="muted">Teaching with these materials? Nathan would like to hear about it: <a href="{C.COURSE['profile']}" target="_blank" rel="noopener">faculty profile {EXT}</a>.</p>
  </section>
</div>"""
    write("teach.html", "Teach it", "An instructor's guide to Computer Science and the Law: how to run every demo with a class, and how to adapt the course.", body, current="teach")


# ---------------------------------------------------------------------------
# notebooks
# ---------------------------------------------------------------------------
NB_META = {
    "01-peek-inside": ("Peek inside print(\"hi\")", 1, "peek-inside"),
    "02-data-basics": ("Data basics", 2, "data-basics"),
    "03-databases": ("Databases &amp; re-identification", 3, "dbms"),
    "08-encryption": ("Encryption, hands-on", 8, "encryption"),
}


def build_notebooks():
    for name, (title, n, did) in NB_META.items():
        src = ROOT / "notebooks" / f"{name}.ipynb"
        if not src.exists():
            continue
        try:
            out = subprocess.run(["jupyter", "nbconvert", "--to", "html", "--template", "basic", "--stdout", str(src)],
                                 capture_output=True, text=True, check=True).stdout
        except Exception as e:  # nbconvert missing: link to GitHub's renderer instead
            print("  nbconvert unavailable for", name, e)
            out = f'<p><a href="{C.COURSE["repo"]}/blob/main/notebooks/{name}.ipynb">View this notebook on GitHub</a>.</p>'
        out = re.sub(r"(?s)^.*?<body[^>]*>|</body>.*$", "", out)
        d = D[did]
        c = next(x for x in C.CLASSES if x["n"] == n)
        drive = f'<a class="btn btn--ghost" href="{d["drive"]}" target="_blank" rel="noopener">Original Colab {EXT}</a>' if d.get("drive") else ""
        body = f"""<div class="dbar"><div class="wrap">
  <div><div class="dbar__k"><a href="../demos/">Demo Lab</a> &middot; <a href="../classes/{num(n)}.html">&sect;{num(n)} {c['short']}</a> &middot; Notebook</div><div class="dbar__t">{title}</div></div>
  <div class="dbar__acts"><a class="btn btn--hl" href="{colab_url(name)}" target="_blank" rel="noopener">Open in Colab {EXT}</a><a class="btn" href="{name}.ipynb" download>Download .ipynb</a>{drive}</div>
</div></div>
<div class="wrap nb-wrap"><div class="nbview">{out}</div></div>"""
        write(f"notebooks/{name}.html", f"{strip_tags(title)} (notebook)", f"{strip_tags(d['short'])} A notebook from CS&amp;Law, readable here or runnable in Colab.", body,
              current="lab", extra_head='<link rel="stylesheet" href="../assets/css/nb.css">\n')


# ---------------------------------------------------------------------------
# demo shells
# ---------------------------------------------------------------------------
def build_demo_pages():
    import demos as DM  # demo-shell definitions live in demos.py
    for page in DM.pages(C, D):
        write(page["path"], page["title"], page["desc"], page["body"], current="lab",
              extra_head=page.get("head", ""), extra_js=page.get("js", ""))


def build_404():
    body = """<header class="phead" style="border-bottom:0;padding-bottom:clamp(60px,8vw,120px)"><div class="wrap">
  <div class="phead__kicker"><span>404</span><span>Not found</span></div>
  <h1>Nothing at <em>this address.</em></h1>
  <p class="phead__lede">The server looked and came back empty-handed: HTTP status 404. Try the <a href="/cs-and-law/">course outline</a> or the <a href="/cs-and-law/demos/">Demo Lab</a>.</p>
</div></header>"""
    write("404.html", "Not found", "Page not found.", body)
    # 404.html can be served from any depth, so make its asset links absolute.
    p = ROOT / "404.html"
    s = p.read_text().replace('href="assets/', 'href="/cs-and-law/assets/').replace('src="assets/', 'src="/cs-and-law/assets/')
    s = re.sub(r'href="(demos/|syllabus\.html|teach\.html|\./)', lambda m: 'href="/cs-and-law/' + ("" if m.group(1) == "./" else m.group(1)), s)
    p.write_text(s)


def main():
    build_home()
    build_classes()
    build_lab()
    build_syllabus()
    build_teach()
    build_notebooks()
    if (HERE / "demos.py").exists():
        build_demo_pages()
    build_404()
    print("built", len(list(ROOT.rglob("*.html"))), "html files")


if __name__ == "__main__":
    main()
