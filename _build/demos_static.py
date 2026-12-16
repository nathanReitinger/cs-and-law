"""The four small demos that run in the page itself (no Flask): Peek inside,
Pass the Ball, Re-identify the survey, and Hello localhost.

Imported by demos.py. Each page dict: path, title, desc, body, js.
"""
import html
import json
from pathlib import Path
import datetime as _dt


def _nice_date(iso):
    d = _dt.date.fromisoformat(iso)
    return f"{d.strftime('%a')}, {d.strftime('%b')} {d.day}, {d.year}"

ROOT = Path(__file__).resolve().parent.parent
ARR, EXT = "&rarr;", "&nearr;"


def shell(C, D, demo_id, stage, tries, how, built, scripts, acts="", source=""):
    d = D[demo_id]
    c = next(x for x in C.CLASSES if x["n"] == d["n"])
    nb = ""
    if d.get("notebook"):
        nb = (f'<li><span>Notebook</span><span><a href="../../notebooks/{d["notebook"]}.html">Read it here</a> &middot; '
              f'<a href="https://colab.research.google.com/github/{C.COURSE["repo_slug"]}/blob/{C.COURSE["branch"]}/notebooks/{d["notebook"]}.ipynb" '
              f'target="_blank" rel="noopener">Open in Colab {EXT}</a></span></li>')
    body = f"""<div class="dbar"><div class="wrap">
  <div>
    <div class="dbar__k"><a href="../">Demo Lab</a> &middot; <a href="../../classes/{c['n']:02d}.html">&sect;{c['n']:02d} {c['short']}</a> &middot; Runs in your browser</div>
    <h1 class="dbar__t">{d['plain']}</h1>
  </div>
  <div class="dbar__acts">
    <span class="status is-boot" id="py-status"><i></i><span>Starting</span></span>
    {acts}
    <a class="btn btn--sm btn--ghost" href="#about">About this demo &darr;</a>
  </div>
</div></div>
{stage}
<section class="wrap dinfo" id="about">
  <div class="dinfo__main">
    <h2>{d['title']}</h2>
    <div class="prose"><p>{d['what']}</p></div>
    <h3>Try this</h3>
    <ol class="agenda">{''.join(f'<li><div>{t}</div></li>' for t in tries)}</ol>
    <h3>In class</h3>
    <div class="prose"><p>{d['use']}</p></div>
    <h3>How it runs on this page</h3>
    <div class="prose"><p>{how}</p></div>
  </div>
  <div class="dinfo__side">
    <ul class="kv">
      <li><span>Class</span><span><a href="../../classes/{c['n']:02d}.html">&sect;{c['n']:02d} {c['title']}{(': ' + c['em']) if c['em'] else ''}</a></span></li>
      <li><span>Date</span><span>{_nice_date(c['date'])}</span></li>
      <li><span>Built with</span><span>{built}</span></li>
      {nb}
      {f'<li><span>Source</span><span>{source}</span></li>' if source else ''}
      <li><span>Author</span><span>Nathan Reitinger</span></li>
    </ul>
    <p style="margin-top:22px"><a class="btn btn--hl" href="../../classes/{c['n']:02d}.html">Go to the class <span class="arr">{ARR}</span></a></p>
  </div>
</section>"""
    js = "".join(f'<script src="../../assets/js/{s}" defer></script>\n' for s in scripts)
    return dict(path=f"demos/{demo_id}/index.html", title=d["plain"], desc=d["short"], body=body, js=js)


# ---------------------------------------------------------------------------
# 1. Peek inside print("hi")
# ---------------------------------------------------------------------------
PEEK_EXAMPLES = ['print("hi")', "x = 2 + 3", 'print(len("CS&Law"))', '"law" in "lawyer"', "print(0.1 + 0.2)", 'print("hi" * 3)']


def peek(C, D):
    ex = "".join(f'<button type="button" class="pk-ex__b" data-ex="{html.escape(e, quote=True)}">{html.escape(e)}</button>' for e in PEEK_EXAMPLES)
    layers = [
        ("1", "Source code", "What you typed: text, for people.", "pk-source"),
        ("2", "Bytecode", "What Python compiles it to: numbers, for a machine.", "pk-bytes"),
        ("3", "Bits", "Every byte is eight switches, on or off.", "pk-bits"),
        ("4", "Assembly", "The same bytes, read back as instructions.", "pk-asm"),
        ("5", "Running it", "What happens when the instructions run.", "pk-run"),
    ]
    rows = "".join(f"""<li class="pk-layer" data-l="{n}">
      <div class="pk-layer__h"><span class="pk-layer__n">{n}</span><b>{t}</b><span>{sub}</span></div>
      <div class="pk-layer__b" id="{i}"><span class="pk-wait">&hellip;</span></div>
    </li>""" for n, t, sub, i in layers)
    stage = f"""<div class="wrap pk">
  <form class="pk-in" id="pk-form" autocomplete="off">
    <label class="pk-in__k" for="pk-src">A line of Python</label>
    <div class="pk-in__row">
      <span class="pk-in__p" aria-hidden="true">&gt;&gt;&gt;</span>
      <input id="pk-src" value='print("hi")' spellcheck="false" autocapitalize="off" aria-describedby="pk-ex">
      <button class="btn btn--hl" type="submit" id="pk-go" disabled>Take it apart <span class="arr">{ARR}</span></button>
    </div>
    <div class="pk-ex" id="pk-ex"><span class="caps muted">Or try</span>{ex}</div>
  </form>
  <ol class="pk-stack" id="pk-out" aria-live="polite">{rows}</ol>
  <p class="pk-foot muted">Hover over an instruction to see which bytes and bits it is made of. Bytecode differs a little between Python versions; this page runs Python <span data-pyver>3.12</span>.</p>
</div>"""
    tries = [
        'Start with <code>print("hi")</code>, the first line most programmers write. Find the word <code>print</code> in each layer. (Hint: by the bytecode it has become a number pointing into a list of names.)',
        "Hover over <code>CALL</code> in the assembly. Those few bytes are what actually makes the computer print.",
        "Try <code>x = 2 + 3</code>. Look for <code>5</code> in the constants: Python did the arithmetic before the program ever ran.",
        "Try <code>print(0.1 + 0.2)</code>. The answer is not 0.3. Why might a lawyer care how a computer stores numbers?",
        "Type something broken, like <code>print(\"hi\"</code>. The program never reaches the bytecode stage: the compiler refuses it.",
    ]
    how = ('<a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a> (CPython compiled to WebAssembly) runs in a background thread of this page. '
           'Your line is compiled with Python\'s own <code>compile()</code>, taken apart with the standard <code>dis</code> module, and then run. '
           'Nothing is installed and nothing is sent anywhere. The same steps are in the notebook version, which opens in Colab.')
    return shell(C, D, "peek-inside", stage, tries, how, "Python &middot; <code>dis</code> &middot; Pyodide",
                 ["pyrun.js", "demo-peek.js"])


# ---------------------------------------------------------------------------
# 2. Pass the Ball
# ---------------------------------------------------------------------------
def ball(C, D):
    stage = """<div class="wrap ball">
  <div class="ball-field" id="ball-field" aria-live="polite"></div>
  <p class="ball-cap" id="ball-cap">Press <b>Run</b> to play a round.</p>
  <div class="ball-tally" id="ball-tally" hidden></div>
  <div class="ball-grid">
    <div class="ball-code">
      <div class="ball-tabs" role="tablist" aria-label="Program">
        <button type="button" role="tab" aria-selected="true" data-file="v"><b>v.py</b><span>the game</span></button>
        <button type="button" role="tab" aria-selected="false" data-file="v_correct"><b>v_correct.py</b><span>the game, with checks</span></button>
      </div>
      <textarea id="ball-src" class="ball-src" spellcheck="false" autocapitalize="off" aria-label="Python source, editable"></textarea>
      <div class="ball-acts">
        <button class="btn btn--hl" type="button" id="ball-run" disabled>Run <span class="arr">&rarr;</span></button>
        <button class="btn btn--ghost" type="button" id="ball-again" hidden>Play another round</button>
        <button class="btn btn--ghost" type="button" id="ball-undo">Undo my edits</button>
        <a class="btn btn--ghost" id="ball-dl" href="../../code/week2/v.py" download>Download</a>
        <span class="caps muted ball-kbd">Ctrl+Enter runs</span>
      </div>
    </div>
    <div class="ball-term">
      <div class="ball-term__h"><span>Output</span><span id="ball-exit"></span></div>
      <pre id="ball-out" class="ball-out" tabindex="0"></pre>
    </div>
  </div>
</div>"""
    tries = [
        "Run <b>v.py</b>. Compare the output with the output the comment at the top says it should produce. Does the program work?",
        "Now look at when each pass happens. The ball goes around the whole circle in one run of the loop. Mallory and Jake hold it for no time at all.",
        "Switch to <b>v_correct.py</b> and run it. Every check passes. Then press <b>Play another round</b> a few times, and watch who has the ball each time anyone checks.",
        "The comment lists the verifications: the loop finishes, the state is valid, new players and odd names do not crash it. Did those checks guarantee fairness?",
        "Edit the code: add a fifth player, or give someone a very long or numeric name, then run again. What breaks, and what only looks fine?",
    ]
    how = ('Both programs are the files from class, unchanged, and both run here in <a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a>, '
           'real Python in a background thread of this page. The players above are drawn from the program\'s own printed output, so if you edit the roster, the picture follows. '
           'Edits stay in this tab; <b>Undo my edits</b> restores the original.')
    src = ('<a href="../../code/week2/v.py" download>v.py</a> &middot; <a href="../../code/week2/v_correct.py" download>v_correct.py</a>')
    return shell(C, D, "pass-the-ball", stage, tries, how, "Python &middot; Pyodide", ["pyrun.js", "demo-ball.js"], source=src)


# ---------------------------------------------------------------------------
# 3. Re-identify the survey
# ---------------------------------------------------------------------------
JOIN_30305 = """SELECT
    identified_registry.first_name,
    identified_registry.last_name,
    identified_registry.ssn,
    cookie_survey.favorite_cookie,
    cookie_survey.zip_code,
    cookie_survey.gender,
    cookie_survey.date_of_birth
FROM cookie_survey
JOIN identified_registry
    ON cookie_survey.zip_code = identified_registry.zip_code
   AND cookie_survey.gender = identified_registry.gender
   AND cookie_survey.date_of_birth = identified_registry.date_of_birth
WHERE cookie_survey.zip_code = '30305';"""

REID_STEPS = [
    dict(t="The anonymous survey", sql="SELECT * FROM cookie_survey;",
         x="A company publishes the results of its survey. No names, no Social Security numbers: just each person's favorite cookie, plus a ZIP code, gender, and birth date, kept &ldquo;for demographics.&rdquo; <code>SELECT *</code> means every column. Run it. Is this data anonymous?"),
    dict(t="Narrow it down", sql="SELECT *\nFROM cookie_survey\nWHERE zip_code = '30305';",
         x="<code>WHERE</code> keeps only the rows that match. One ZIP code, and thirty people become three. (Note the single <code>=</code>, and the quotes: a ZIP code is text, not a number.)"),
    dict(t="Narrower", sql="SELECT *\nFROM cookie_survey\nWHERE zip_code = '30305'\nAND gender = 'F';",
         x="Add a second condition with <code>AND</code>. Each fact you add shrinks the crowd. How many facts would it take to point at exactly one person?"),
    dict(t="A second dataset", sql="SELECT *\nFROM identified_registry\nWHERE zip_code = '30305';",
         x="Now a different table: a registry with names, like a voter roll or a motor-vehicle file. It holds the same three facts. In this mock data it also holds Social Security numbers, all fake: every one starts with 900&ndash;999, numbers that are never issued."),
    dict(t="The join", sql=JOIN_30305,
         x="<code>JOIN</code> lines up rows from both tables wherever ZIP code, gender, and birth date all match. Run it: the &ldquo;anonymous&rdquo; answers now have names, and Social Security numbers, attached. This is the attack Latanya Sweeney used in 1997 to find the governor of Massachusetts in &ldquo;anonymized&rdquo; hospital records."),
    dict(t="Everyone, and why", sql="SELECT zip_code, gender, date_of_birth, COUNT(*) AS people\nFROM cookie_survey\nGROUP BY zip_code, gender, date_of_birth\nORDER BY people DESC;",
         x="Delete the <code>WHERE</code> line from the join and all thirty people are unmasked. This query shows why: grouped by the three facts, every group has exactly one person in it. In the language of <i>k</i>-anonymity, <i>k</i> = 1. Sweeney estimated that ZIP code, gender, and birth date single out about 87% of Americans."),
]


def reid(C, D):
    steps = "".join(f'<li><button type="button" data-step="{i}" aria-pressed="{str(i == 0).lower()}"><span>{i + 1}</span>{s["t"]}</button></li>'
                    for i, s in enumerate(REID_STEPS))
    schema = """<div class="reid-tbl"><b>cookie_survey</b><span class="muted">the &ldquo;anonymous&rdquo; survey &middot; 30 rows</span>
        <ul><li>survey_id</li><li>favorite_cookie</li><li class="qi">zip_code</li><li class="qi">gender</li><li class="qi">date_of_birth</li></ul></div>
      <div class="reid-tbl"><b>identified_registry</b><span class="muted">names attached &middot; 30 rows</span>
        <ul><li>person_id</li><li class="id">first_name</li><li class="id">last_name</li><li class="id">ssn</li><li class="qi">zip_code</li><li class="qi">gender</li><li class="qi">date_of_birth</li></ul></div>
      <p class="reid-key"><span class="qi">underlined</span> columns appear in both tables. <span class="id">Highlighted</span> columns identify a person.</p>"""
    stage = f"""<div class="wrap reid">
  <ol class="reid-steps" id="reid-steps">{steps}</ol>
  <div class="reid-grid">
    <div class="reid-main">
      <div class="reid-task"><p class="caps muted" id="reid-k">Step 1 of {len(REID_STEPS)}</p><h2 id="reid-t"></h2><p id="reid-x"></p></div>
      <div class="reid-ed">
        <textarea id="reid-sql" spellcheck="false" autocapitalize="off" aria-label="SQL query, editable"></textarea>
        <div class="reid-acts">
          <button class="btn btn--hl" type="button" id="reid-run" disabled>Run query <span class="arr">{ARR}</span></button>
          <button class="btn btn--ghost" type="button" id="reid-undo">Reset this step</button>
          <button class="btn btn--ghost" type="button" id="reid-next">Next step <span class="arr">{ARR}</span></button>
          <span class="caps muted">Ctrl+Enter runs</span>
        </div>
      </div>
      <div class="reid-res"><div class="reid-res__h" id="reid-meta">Results appear here.</div><div class="reid-table" id="reid-table"></div></div>
    </div>
    <aside class="reid-side"><p class="caps" style="margin-bottom:12px">The two tables</p>{schema}
      <button class="btn btn--sm btn--ghost" type="button" id="reid-reset" style="margin-top:16px">Rebuild the database</button></aside>
  </div>
</div>
<script type="application/json" id="reid-config">{json.dumps({"seed": "seed.sql", "steps": [dict(t=s["t"], x=s["x"], sql=s["sql"]) for s in REID_STEPS]})}</script>"""
    tries = [
        "Go through the steps in order and run each query before reading ahead. Predict how many rows will come back.",
        "At the join, find the person whose favorite cookie is Shortbread in ZIP 30305. What else do you now know about her?",
        "In step 6, change the grouping to just <code>zip_code, gender</code>. How big are the groups now? Is the data anonymous with two facts instead of three?",
        "Write your own query. Which single column would you remove from the survey to protect people, and is that enough?",
    ]
    how = ('The database is SQLite, the same engine the notebook uses, running in <a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a> in a background thread of this page. '
           'The tables are built from the notebook\'s own setup script (<a href="seed.sql">seed.sql</a>). Every name is invented, and every Social Security number is in a range that is never issued. '
           'Change anything you like; <b>Rebuild the database</b> starts fresh.')
    return shell(C, D, "reidentify", stage, tries, how, "SQLite &middot; Python &middot; Pyodide",
                 ["pyrun.js", "demo-reid.js"], source='<a href="seed.sql">seed.sql</a> (from the class notebook)')


# ---------------------------------------------------------------------------
# 4. Hello, localhost: the Wireshark capture from class, replayed
# ---------------------------------------------------------------------------
B, S = "browser", "server"
PACKETS = [
    dict(no=55, t=13.602947, d=B, len=88, proto="TCP", flags="SYN", seq=0, ack=None, win=65535, plen=0, opts=24,
         info="58338 &rarr; 8000 [SYN] Seq=0 Win=65535 Len=0 MSS=16324 WS=64 SACK_PERM",
         say="I&rsquo;d like to open a connection.",
         note="<b>SYN</b> means synchronize. Safari picks a free port on its side (58338) and knocks on port 8000, where the server is listening. It also proposes the rules: how big a piece of data it can take at once (MSS) and how far to scale its window (WS)."),
    dict(no=56, t=13.603108, d=S, len=88, proto="TCP", flags="SYN, ACK", seq=0, ack=1, win=65535, plen=0, opts=24,
         info="8000 &rarr; 58338 [SYN, ACK] Seq=0 Ack=1 Win=65535 Len=0 MSS=16324 WS=64 SACK_PERM",
         say="OK. Let&rsquo;s start counting from zero.",
         note="The server agrees (<b>ACK</b>, acknowledge) and synchronizes its own counter. Wireshark shows both counters starting at 0; the real starting numbers are random, which makes connections harder to hijack."),
    dict(no=57, t=13.603178, d=B, len=76, proto="TCP", flags="ACK", seq=1, ack=1, win=407808, plen=0, opts=12,
         info="58338 &rarr; 8000 [ACK] Seq=1 Ack=1 Win=407808 Len=0",
         say="OK.",
         note="The <b>three-way handshake</b> is done: SYN, SYN-ACK, ACK. Nothing about the web page has been said yet. This is just two programs agreeing to talk."),
    dict(no=58, t=13.603209, d=S, len=76, proto="TCP", flags="ACK", seq=1, ack=1, win=407808, plen=0, opts=12, update=True,
         info="[TCP Window Update] 8000 &rarr; 58338 [ACK] Seq=1 Ack=1 Win=407808 Len=0",
         say="I have room for plenty of data.",
         note="A <b>window update</b>: the server announces how much data it can accept before it has to say &ldquo;got it.&rdquo; This is TCP&rsquo;s flow control, which keeps a fast sender from drowning a slow receiver."),
    dict(no=59, t=13.603862, d=B, len=531, proto="HTTP", flags=None, seq=1, ack=1, win=None, plen=455, opts=12, payload="request",
         info="GET / HTTP/1.1",
         say="Send me the page at /.",
         note="The first packet with a message inside. Of its 531 bytes, 455 are the <b>HTTP request</b>, plain text that a person can read; the rest are envelopes (TCP, IP, loopback) wrapped around it."),
    dict(no=60, t=13.603943, d=S, len=76, proto="TCP", flags="ACK", seq=1, ack=456, win=407360, plen=0, opts=12,
         info="8000 &rarr; 58338 [ACK] Seq=1 Ack=456 Win=407360 Len=0",
         say="Got your 455 bytes.",
         note="<b>Ack=456</b> means &ldquo;I have everything up to byte 455; send byte 456 next.&rdquo; TCP counts bytes, not messages. That is how it notices when something goes missing."),
    dict(no=61, t=13.605718, d=S, len=262, proto="TCP", flags="PSH, ACK", seq=1, ack=456, win=407360, plen=186, opts=12, payload="headers",
         info="8000 &rarr; 58338 [PSH, ACK] Seq=1 Ack=456 Win=407360 Len=186 [TCP PDU reassembled in 63]",
         say="Here it comes: 200 OK.",
         note="The server sends its reply in two pieces. This first piece is the <b>response headers</b>, 186 bytes: the status (200 means OK), the server&rsquo;s name and version, the date, and the size of what follows."),
    dict(no=62, t=13.605805, d=B, len=76, proto="TCP", flags="ACK", seq=456, ack=187, win=407680, plen=0, opts=12,
         info="58338 &rarr; 8000 [ACK] Seq=456 Ack=187 Win=407680 Len=0",
         say="Got the headers.",
         note="Safari acknowledges the first 186 bytes of the reply (Ack=187)."),
    dict(no=63, t=13.605929, d=S, len=361, proto="HTTP", flags=None, seq=187, ack=456, win=None, plen=285, opts=12, payload="body",
         info="HTTP/1.0 200 OK (text/html)",
         say="And here is the page itself.",
         note="The second piece: the 285-byte HTML file. Wireshark glues the two pieces back together (&ldquo;2 reassembled TCP segments, 471 bytes&rdquo;) and shows them as one HTTP response. This is the whole web page."),
    dict(no=64, t=13.605991, d=B, len=76, proto="TCP", flags="ACK", seq=456, ack=472, win=407424, plen=0, opts=12,
         info="58338 &rarr; 8000 [ACK] Seq=456 Ack=472 Win=407424 Len=0",
         say="Got it all.",
         note="186 + 285 = 471 bytes received, so Safari asks for byte 472 next. Safari now draws the page."),
    dict(no=65, t=13.606142, d=S, len=76, proto="TCP", flags="FIN, ACK", seq=472, ack=456, win=407360, plen=0, opts=12,
         info="8000 &rarr; 58338 [FIN, ACK] Seq=472 Ack=456 Win=407360 Len=0",
         say="I&rsquo;m done.",
         note="<b>FIN</b> means finished. Python&rsquo;s simple server speaks HTTP/1.0, which hangs up after every page."),
    dict(no=66, t=13.606209, d=B, len=76, proto="TCP", flags="ACK", seq=456, ack=473, win=407424, plen=0, opts=12,
         info="58338 &rarr; 8000 [ACK] Seq=456 Ack=473 Win=407424 Len=0",
         say="Understood.",
         note="Safari acknowledges the server&rsquo;s FIN. The FIN itself counts as one byte, so the acknowledgment number goes up by one."),
    dict(no=75, t=13.898283, d=B, len=76, proto="TCP", flags="FIN, ACK", seq=456, ack=473, win=407424, plen=0, opts=12,
         info="58338 &rarr; 8000 [FIN, ACK] Seq=456 Ack=473 Win=407424 Len=0",
         say="I&rsquo;m done too.",
         note="Almost three tenths of a second later (the rest of the exchange took about three thousandths), Safari closes its side. Packets 67 to 74, other traffic on the same computer, are filtered out of this view."),
    dict(no=76, t=13.898394, d=S, len=76, proto="TCP", flags="ACK", seq=473, ack=457, win=407360, plen=0, opts=12,
         info="8000 &rarr; 58338 [ACK] Seq=473 Ack=457 Win=407360 Len=0",
         say="Goodbye.",
         note="Connection closed. Fourteen packets, about 0.3 seconds, for one nine-line web page."),
]

RESPONSE_HEADERS = ["HTTP/1.0 200 OK", "Server: SimpleHTTP/0.6 Python/3.13.5", "Date: Tue, 15 Sep 2026 02:35:17 GMT",
                    "Content-type: text/html", "Content-Length: 285", "Last-Modified: Tue, 15 Sep 2026 02:16:34 GMT"]


def packets(C, D):
    page = (ROOT / "code" / "week4" / "index.html").read_text()
    hdr = "\r\n".join(RESPONSE_HEADERS) + "\r\n\r\n"
    assert len(hdr.encode()) == 186 and len(page.encode()) == 285, (len(hdr.encode()), len(page.encode()))
    cfg = {"packets": PACKETS, "page": page, "headers": hdr}
    stage = f"""<div class="wrap pkt">
  <div class="pkt-ctl">
    <button class="btn btn--sm btn--ghost" type="button" id="pkt-prev" aria-label="Previous packet">&larr; Back</button>
    <button class="btn btn--sm btn--hl" type="button" id="pkt-next">Next packet <span class="arr">{ARR}</span></button>
    <button class="btn btn--sm btn--ghost" type="button" id="pkt-play">Play all</button>
    <button class="btn btn--sm btn--ghost" type="button" id="pkt-all">Show all</button>
    <span class="pkt-ctl__hint muted" id="pkt-hint">Before each click: what should the next packet say?</span>
  </div>
  <div class="pkt-grid">
    <div class="pkt-seq" id="pkt-seq">
      <div class="pkt-seq__h"><div><b>Safari</b><span>::1 port 58338</span></div><div><b>python3 -m http.server</b><span>::1 port 8000</span></div></div>
      <ol class="pkt-rows" id="pkt-rows"></ol>
    </div>
    <div class="pkt-detail" id="pkt-detail" aria-live="polite"></div>
  </div>
  <details class="pkt-list"><summary><span>The capture as Wireshark listed it</span><span class="muted">filtered to this conversation &middot; 14 of 90 packets</span></summary>
    <div class="pkt-list__scroll"><table><thead><tr><th>No.</th><th>Time</th><th>Source</th><th>Destination</th><th>Protocol</th><th>Length</th><th>Info</th></tr></thead><tbody id="pkt-table"></tbody></table></div>
  </details>
</div>
<script type="application/json" id="pkt-config">{json.dumps(cfg).replace("</", "<\\/")}</script>"""
    tries = [
        "Step through one packet at a time, and say aloud what each side will send next before you click.",
        "Find the three-way handshake (SYN, SYN-ACK, ACK). How many packets go by before anyone mentions a web page?",
        "Open packet 59, the request. What does the browser tell the server about itself? What would a website learn from that?",
        "Open packet 63. Compare the bytes with the rendered page next to them. They are the same thing.",
        "Count the envelopes: of the 531 bytes in the request packet, how many are the message, and how many are wrapping?",
    ]
    how = ('This is a replay, not a live capture. The packet list, sizes, timings, and sequence numbers are copied from the Wireshark capture made in class. '
           'The response is shown byte for byte: the HTML file is the one served in class (285 bytes), and Python&rsquo;s standard headers come to exactly the 186 bytes the capture records. '
           'Of the browser&rsquo;s 455-byte request, only the lines the capture records are shown. Nothing here touches the network.')
    acts = ""
    src = '<a href="../../code/week4/index.html" download>index.html</a> (the page served in class)'
    return shell(C, D, "hello-localhost", stage, tries, how, "A Wireshark capture &middot; HTML &middot; JavaScript", ["demo-packets.js"], acts=acts, source=src)


def pages(C, D):
    return [peek(C, D), ball(C, D), reid(C, D), packets(C, D)]
