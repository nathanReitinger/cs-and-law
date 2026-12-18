"""The two demos that run on this site: Pass-the-Ball (the class's two Python
programs, run in the page) and Hello, localhost (a replay of the Wireshark
capture from class).

Imported by demos.py. Each page dict: path, title, desc, body, js.
"""
import html
import json
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from shell import ARR, EXT  # noqa: E402,F401  (the arrow icons)


def shell(C, D, demo_id, stage, tries, how, built, scripts, acts="", source=""):
    import shell as SH
    d = D[demo_id]
    body = SH.bar(C, d, "py-status", acts) + "\n" + stage + "\n" + SH.about(C, d, tries, how, built, source=source)
    js = "".join(f'<script src="../../assets/js/{s}" defer></script>\n' for s in scripts)
    return dict(path=f"demos/{demo_id}/index.html", title=re.sub(r"<[^>]+>", "", d["plain"]), desc=re.sub(r"<[^>]+>", "", d["what"]), body=body, js=js)


# ---------------------------------------------------------------------------
# Pass-the-Ball: what it teaches, then the exercise in the order of lecture 2
# ---------------------------------------------------------------------------
BALL_STEPS = [
    ("The task", "slide 14"),
    ("A program", "v.py"),
    ("The program, with checks", "v_correct.py"),
    ("Was it discriminatory?", "slide 53"),
]


def ball(C, D):
    import shell as SH
    d = D["pass-the-ball"]
    nav = "".join(
        f'<li><button type="button" role="tab" id="pb-tab-{i}" aria-controls="pb-{i}" aria-selected="{"true" if i == 1 else "false"}" data-pb="{i}">'
        f'<span class="pb-nav__n">{i}</span><b>{t}</b><small>{sub}</small></button></li>'
        for i, (t, sub) in enumerate(BALL_STEPS, 1))
    slide = lambda n, alt: (f'<figure class="pb-slide"><a href="../../classes/02.html#s{n}"><img src="../../slides/02/{n:03d}.webp" alt="{alt}" width="1920" height="1080" loading="lazy"></a>'
                            f'<figcaption>Lecture 2, slide {n}. <a href="../../classes/02.html#s{n}">See it in the lecture</a></figcaption></figure>')
    runner = """<div class="ball" id="pb-runner" hidden>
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
        <button class="btn btn--accent" type="button" id="ball-run" disabled>Run""" + ARR + """</button>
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
    stage = f"""<section class="wrap pb-intro">
  <p class="lede">{d['what']}</p>
  <div class="dinfo__why"><span class="k">What it teaches</span><p>{d['teaches']}</p></div>
</section>
<section class="wrap pb" id="lecture" aria-label="The exercise as presented in lecture 2">
  <div class="pb-head"><p class="label">As in lecture 2</p><h2>The exercise, step by step</h2></div>
  <ol class="pb-nav" role="tablist" aria-label="Steps">{nav}</ol>

  <div class="pb-panel" id="pb-1" role="tabpanel" aria-labelledby="pb-tab-1">
    <div class="pb-split">
      {slide(14, "Slide 14: Pass-the-Ball. Write a program that produces these outputs. Four rosters of Bob, Alice, Mallory, and Jake, with the ball moving from Alice to Mallory to Jake to Bob.")}
      <div class="pb-text prose">
        <p>Slide 14 asks for a program that produces the four outputs on the right. In each, one person holds the ball (1) and the others do not (0). The ball moves from Alice to Mallory to Jake, then back to Bob at the top of the list.</p>
        <p>The rules on the slide:</p>
        <ul>
          <li>&ldquo;This is a sharing game, and it is fair. Fairness means that each person gets the football for one round of the game.&rdquo;</li>
          <li>The users can be hardcoded, but new users must be easy to add.</li>
          <li>Each user gets the ball once per epoch (one pass through the loop). Once everyone has had a turn, the program exits.</li>
        </ul>
        <p class="muted">Write your own version first, or go on to the program from the course files.</p>
      </div>
    </div>
  </div>

  <div class="pb-panel" id="pb-2" role="tabpanel" aria-labelledby="pb-tab-2" hidden>
    <div class="pb-text prose">
      <p><code>v.py</code> is the program from the course files. Press <b>Run</b>: it prints the four outputs from slide 14, in the same order, with a dashed line after each.</p>
      <p>The comment at the top of the file names the legal property the program should have, a fair allocation of resources. It lists the checks to make: that the loop runs from start to finish, that each user&rsquo;s state is right, and whether adding users or using long, short, or numeric names makes it crash. Then it asks: &ldquo;did my verifications guarantee fairness?&rdquo;</p>
    </div>
  </div>

  <div class="pb-panel" id="pb-3" role="tabpanel" aria-labelledby="pb-tab-3" hidden>
    <div class="pb-text prose">
      <p><code>v_correct.py</code> keeps the loop from <code>v.py</code> unchanged and wraps it in checks, which the file calls bugchecks: the roster has the right shape, exactly one person holds the ball after every pass, the loop visits everyone, and two checks of fairness. A failed check stops the program.</p>
      <p>Press <b>Run</b>, then <b>Play another round</b> a few times. Watch who holds the ball when each round ends, which is when a player who checks in would find out whose turn it is.</p>
    </div>
  </div>

  {runner}

  <div class="pb-panel" id="pb-4" role="tabpanel" aria-labelledby="pb-tab-4" hidden>
    <div class="pb-split">
      {slide(53, "Slide 53: COMPAS: was it discriminatory? Pass-the-Ball: was it discriminatory? What if you were busy when you had to take the ball? Linear data processing: random passing might be more fair? Who sets the initial participant list?")}
      <div class="pb-text prose">
        <p>The lecture returns to the game in its Accountable Algorithms part, after COMPAS and disparate impact. Slides 50&ndash;53 ask the same question of both: was it discriminatory? For Pass-the-Ball, slide 53 asks:</p>
        <ul>
          <li>What if you were busy when you had to take the ball?</li>
          <li>The ball moves in a fixed order (&ldquo;linear data processing&rdquo;). Might random passing be more fair?</li>
          <li>Who sets the initial participant list?</li>
        </ul>
        <p>Slide 54 asks whether technology can guarantee normative concepts, with privacy as the example. The class summary on slide 62: &ldquo;Software will not fix our problems for us&rdquo;; &ldquo;normative problems == normative solutions.&rdquo;</p>
      </div>
    </div>
  </div>

  <div class="pb-foot">
    <button class="btn btn--sm btn--ghost" type="button" id="pb-prev" disabled>&larr; Back</button>
    <span class="pb-count" id="pb-count" aria-live="polite">Step 1 of {len(BALL_STEPS)}</span>
    <button class="btn btn--sm btn--accent" type="button" id="pb-next">Next step{ARR}</button>
  </div>
</section>"""
    how = ('Both programs are the files from class, unchanged. They run here in <a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a>, '
           'real Python in a background thread of this page. The players above the code are drawn from the program\'s own printed output, so if you edit the roster, the picture follows. '
           'Edits stay in this tab; <b>Undo my edits</b> restores the original.')
    src = ('<a href="../../code/week2/v.py" download>v.py</a> &middot; <a href="../../code/week2/v_correct.py" download>v_correct.py</a>')
    body = SH.bar(C, d, "py-status") + "\n" + stage + "\n" + SH.about(C, d, [], how, "Python &middot; Pyodide", source=src, teaches=False)
    js = "".join(f'<script src="../../assets/js/{f}" defer></script>\n' for f in ("pyrun.js", "demo-ball.js"))
    return dict(path="demos/pass-the-ball/index.html", title="Pass-the-Ball", desc=re.sub(r"<[^>]+>", "", d["teaches"]), body=body, js=js)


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
    cfg_json = json.dumps(cfg).replace("</", "<\\/")
    stage = f"""<div class="wrap pkt">
  <div class="pkt-ctl">
    <button class="btn btn--sm btn--ghost" type="button" id="pkt-prev" aria-label="Previous packet">&larr; Back</button>
    <button class="btn btn--sm btn--accent" type="button" id="pkt-next">Next packet{ARR}</button>
    <button class="btn btn--sm btn--ghost" type="button" id="pkt-play">Play all</button>
    <button class="btn btn--sm btn--ghost" type="button" id="pkt-all">Show all</button>
    <span class="pkt-ctl__hint muted" id="pkt-hint">The packets from the capture made in class, in order.</span>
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
<script type="application/json" id="pkt-config">{cfg_json}</script>"""
    tries = [
        "Click <b>Next packet</b> to go through the capture one packet at a time, or <b>Play all</b>.",
        "Packets 55&ndash;57 are the three-way handshake (SYN, SYN-ACK, ACK).",
        "Packet 59 is the browser&rsquo;s HTTP request; packets 61 and 63 are the server&rsquo;s response, in two pieces.",
        "Packet 63 carries the HTML file; the page it draws is shown next to the bytes.",
        "<b>The capture as Wireshark listed it</b>, below the diagram, shows the same packets as a table.",
    ]
    how = ('This is a replay, not a live capture. The packet list, sizes, timings, and sequence numbers are copied from the Wireshark capture made in class. '
           'The response is shown byte for byte: the HTML file is the one served in class (285 bytes), and Python&rsquo;s standard headers come to exactly the 186 bytes the capture records. '
           'Of the browser&rsquo;s 455-byte request, only the lines the capture records are shown. Nothing here touches the network.')
    acts = ""
    src = '<a href="../../code/week4/index.html" download>index.html</a> (the page served in class)'
    return shell(C, D, "hello-localhost", stage, tries, how, "A Wireshark capture &middot; HTML &middot; JavaScript", ["demo-packets.js"], acts=acts, source=src)


def pages(C, D):
    return [ball(C, D), packets(C, D)]
