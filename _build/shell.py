"""Shared parts of the demo pages: the top bar and the "About this demo" section.

Used by demos.py (the Flask apps) and demos_static.py (the small demos).
"""
import datetime as _dt
import re

ARR = '<span class="arr" aria-hidden="true">&rarr;</span>'
EXT = '<span class="ext" aria-hidden="true">&nearr;</span>'


def _date(iso):
    d = _dt.date.fromisoformat(iso)
    return f"{d.strftime('%A')}, {d.strftime('%B')} {d.day}, {d.year}"


def _ranges(nums):
    nums = sorted(set(nums))
    out, i = [], 0
    while i < len(nums):
        j = i
        while j + 1 < len(nums) and nums[j + 1] == nums[j] + 1:
            j += 1
        out.append(str(nums[i]) if i == j else (f"{nums[i]} and {nums[j]}" if j == i + 1 else f"{nums[i]}&ndash;{nums[j]}"))
        i = j + 1
    return out[0] if len(out) == 1 else ", ".join(out[:-1]) + " and " + out[-1]


def slides_label(slides):
    if not slides:
        return ""
    return ("slides " if len(slides) > 1 else "slide ") + _ranges(slides)


def lecture(C, d):
    return next(c for c in C.CLASSES if c["n"] == d["lecture"])


def bar(C, d, status_id, acts=""):
    n = d["lecture"]
    return f"""<div class="dbar"><div class="wrap dbar__in">
  <div class="dbar__id">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="../">All demos</a><span>/</span><a href="../../classes/{n:02d}.html#s{d['at']}">Lecture {n}</a><span>/</span><span>On this site</span></nav>
    <h1 class="dbar__t">{d['plain']}</h1>
  </div>
  <div class="dbar__acts">
    <span class="status is-boot" id="{status_id}"><i></i><span>Starting</span></span>
    {acts}
    <a class="btn btn--sm btn--ghost dbar__about" href="#about">About this demo &darr;</a>
  </div>
</div></div>"""


def about(C, d, tries, how, built, source="", extra_kv="", teaches=True):
    c = lecture(C, d)
    n = c["n"]
    steps = "".join(f"<li>{t}</li>" for t in tries)
    origin = f'<p class="dinfo__note"><span class="k">In class</span>{d["inclass"]}</p>' if d.get("inclass") else ""
    cl = ""
    if d.get("classlink"):
        bare = re.sub(r"^https?://", "", d["classlink"]).rstrip("/")
        cl = f'<li><span>Link on the slide</span><span>{bare} <em class="muted">(no longer works)</em></span></li>'
    src = f"<li><span>Source</span><span>{source}</span></li>" if source else ""
    return f"""<section class="wrap dinfo" id="about">
  <div class="dinfo__main">
    <p class="label">About this demo</p>
    <h2>{d['title']}</h2>
    {f"""<p class="lede">{d['what']}</p>
    <div class="dinfo__why"><span class="k">What it teaches</span><p>{d['teaches']}</p>
      <a class="btn btn--sm" href="../../classes/{n:02d}.html#s{d['at']}">Lecture {n}, {slides_label(d['slides'])} {ARR}</a></div>""" if teaches else ""}
    {origin}
    {f'<h3>Using it</h3><ol class="steps">{steps}</ol>' if tries else ''}
    <h3>How it runs on this page</h3>
    <div class="prose"><p>{how}</p></div>
  </div>
  <aside class="dinfo__side">
    <ul class="kv">
      <li><span>Lecture</span><span><a href="../../classes/{n:02d}.html">{n}: {c['title']}</a></span></li>
      <li><span>Date</span><span>{_date(c['date'])}</span></li>
      <li><span>Slides</span><span><a href="../../classes/{n:02d}.html#s{d['at']}">{slides_label(d['slides']).capitalize()}</a></span></li>
      {cl}
      <li><span>Built with</span><span>{built}</span></li>
      {src}{extra_kv}
      <li><span>Author</span><span>Nathan Reitinger</span></li>
    </ul>
  </aside>
</section>"""
