/* CS&Law demo: Hello, localhost. The class's Wireshark capture, replayed packet by packet. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var cfg = JSON.parse($("pkt-config").textContent);
  var P = cfg.packets, rows = $("pkt-rows"), detail = $("pkt-detail"), status = $("py-status");
  var shown = 0, cur = -1, timer = null;
  var T0 = P[0].t;

  status.className = "status is-ok";
  status.lastChild.textContent = "Replay · no network";

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function ms(t) { return ((t - T0) * 1000).toFixed(3) + " ms"; }

  // ---- the request and response text
  var REQUEST = "GET / HTTP/1.1\r\nHost: localhost:8000\r\n";
  var enc = new TextEncoder();

  function hexdump(text, limit) {
    var b = enc.encode(text), out = [];
    var n = limit ? Math.min(b.length, limit) : b.length;
    for (var o = 0; o < n; o += 16) {
      var hex = [], asc = "";
      for (var i = o; i < o + 16; i++) {
        if (i < n) {
          hex.push((b[i] < 16 ? "0" : "") + b[i].toString(16));
          asc += b[i] >= 32 && b[i] < 127 ? String.fromCharCode(b[i]) : "·";
        } else hex.push("  ");
      }
      out.push('<span class="o">' + ("000" + o.toString(16)).slice(-4) + "</span>  " + hex.slice(0, 8).join(" ") + "  " + hex.slice(8).join(" ") + "  " + '<span class="a">' + esc(asc) + "</span>");
    }
    return out.join("\n");
  }

  // ---- the sequence diagram
  P.forEach(function (p, i) {
    var li = document.createElement("li");
    li.className = "pkt-row pkt-row--" + p.d + (p.proto === "HTTP" ? " is-http" : "");
    li.setAttribute("data-i", i);
    li.innerHTML = '<button type="button" aria-label="Packet ' + p.no + '"><span class="pkt-row__no">' + p.no + "</span>" +
      '<span class="pkt-row__arrow"><span class="pkt-row__lab">' + (p.proto === "HTTP" ? esc(p.info.replace(/ \(text\/html\)/, "")) : (p.update ? "WINDOW UPDATE" : esc(p.flags))) + "</span></span>" +
      '<span class="pkt-row__say">&ldquo;' + p.say + "&rdquo;</span></button>";
    li.querySelector("button").addEventListener("click", function () { stop(); select(i); });
    rows.appendChild(li);
  });

  // ---- the Wireshark-style list
  $("pkt-table").innerHTML = P.map(function (p) {
    return "<tr><td>" + p.no + "</td><td>" + p.t.toFixed(6) + "</td><td>::1</td><td>::1</td><td>" + p.proto + "</td><td>" + p.len + "</td><td>" + p.info + "</td></tr>";
  }).join("");

  function reveal(n) {
    shown = Math.max(shown, n);
    rows.querySelectorAll(".pkt-row").forEach(function (li, i) { li.classList.toggle("is-shown", i < shown); });
    $("pkt-next").disabled = shown >= P.length && cur >= P.length - 1;
  }

  function select(i) {
    if (i < 0 || i >= P.length) return;
    cur = i;
    reveal(i + 1);
    rows.querySelectorAll(".pkt-row").forEach(function (li, j) { li.classList.toggle("is-cur", j === i); });
    var row = rows.children[i];
    if (row && row.scrollIntoView && window.matchMedia("(min-width: 981px)").matches) row.scrollIntoView({ block: "nearest", behavior: "smooth" });
    detail.innerHTML = render(P[i]);
    $("pkt-prev").disabled = i === 0;
    $("pkt-next").disabled = i >= P.length - 1;
    $("pkt-hint").textContent = i >= P.length - 1 ? "That is the whole conversation." : "Before each click: what should the next packet say?";
  }

  function layers(p) {
    var tcp = 20 + p.opts, parts = [
      ["Loopback", 4, "lo"], ["IPv6", 40, "ip"], ["TCP", tcp, "tcp"]
    ];
    if (p.plen) parts.push([p.proto === "HTTP" || p.payload ? "HTTP data" : "data", p.plen, "data"]);
    return parts;
  }

  function render(p) {
    var parts = layers(p);
    var bar = '<div class="pkt-bar" role="img" aria-label="' + p.len + ' bytes: ' + parts.map(function (x) { return x[0] + " " + x[1]; }).join(", ") + '">' +
      parts.map(function (x) { return '<span class="pkt-bar__' + x[2] + '" style="flex:' + x[1] + '"><b>' + x[0] + "</b><i>" + x[1] + "</i></span>"; }).join("") + "</div>";
    var who = p.d === "browser" ? "Safari &rarr; server" : "Server &rarr; Safari";
    var kv = [
      ["When", ms(p.t) + " after the first packet"],
      ["Direction", who + (p.d === "browser" ? " (port 58338 &rarr; 8000)" : " (port 8000 &rarr; 58338)")],
      ["Size", p.len + " bytes on the wire (" + p.len * 8 + " bits)"],
      ["TCP flags", p.flags ? (p.update ? "ACK (window update)" : p.flags) : "carries data"],
      ["Seq / Ack", "Seq=" + p.seq + (p.ack !== null ? " &middot; Ack=" + p.ack : "") + (p.plen ? " &middot; " + p.plen + " bytes of data" : " &middot; no data")]
    ];
    if (p.win) kv.push(["Window", p.win.toLocaleString() + " bytes"]);
    var html = '<div class="pkt-d__head"><span class="pkt-d__no">Packet ' + p.no + '</span><span class="pkt-d__proto">' + p.proto + "</span></div>" +
      '<p class="pkt-d__say">&ldquo;' + p.say + "&rdquo;</p>" +
      '<p class="pkt-d__note">' + p.note + "</p>" + bar +
      '<ul class="kv pkt-d__kv">' + kv.map(function (x) { return "<li><span>" + x[0] + "</span><span>" + x[1] + "</span></li>"; }).join("") + "</ul>";
    if (p.payload === "request") {
      html += '<p class="caps pkt-d__k">The request (455 bytes)</p><pre class="pkt-text">' + esc(REQUEST) +
        '<span class="muted">&hellip; then Safari&rsquo;s other headers (User-Agent, Accept, Accept-Language, Accept-Encoding, Connection), and a blank line</span></pre>' +
        '<p class="caps pkt-d__k">The first 16 bytes, the request line, byte by byte</p><pre class="pkt-hex">' + hexdump("GET / HTTP/1.1\r\n") + "</pre>";
    } else if (p.payload === "headers") {
      html += '<p class="caps pkt-d__k">The response headers (186 bytes)</p><pre class="pkt-text">' + esc(cfg.headers.replace(/\r\n$/, "")) + "</pre>" +
        '<p class="caps pkt-d__k">Byte by byte</p><pre class="pkt-hex">' + hexdump(cfg.headers) + "</pre>";
    } else if (p.payload === "body") {
      html += '<div class="pkt-split"><div><p class="caps pkt-d__k">The page (285 bytes, 9 lines)</p><pre class="pkt-text">' + esc(cfg.page) + "</pre></div>" +
        '<div><p class="caps pkt-d__k">What Safari drew</p><iframe class="pkt-frame" sandbox="" title="The page as the browser renders it" srcdoc="' + esc(cfg.page) + '"></iframe></div></div>' +
        '<p class="caps pkt-d__k">Byte by byte (first 128 of 285)</p><pre class="pkt-hex">' + hexdump(cfg.page, 128) + "</pre>";
    }
    return html;
  }

  // ---- controls
  function stop() { clearInterval(timer); timer = null; $("pkt-play").textContent = "Play all"; }
  $("pkt-next").addEventListener("click", function () { stop(); select(cur + 1); });
  $("pkt-prev").addEventListener("click", function () { stop(); select(cur - 1); });
  $("pkt-all").addEventListener("click", function () { stop(); reveal(P.length); if (cur < 0) select(0); });
  $("pkt-play").addEventListener("click", function () {
    if (timer) return stop();
    if (cur >= P.length - 1) cur = -1;
    $("pkt-play").textContent = "Pause";
    select(cur + 1);
    timer = setInterval(function () {
      if (cur >= P.length - 1) return stop();
      select(cur + 1);
    }, 1600);
  });
  document.addEventListener("keydown", function (e) {
    if (e.target.closest("input, textarea, select")) return;
    if (e.key === "ArrowRight") { stop(); select(cur + 1); }
    if (e.key === "ArrowLeft") { stop(); select(cur - 1); }
  });

  // start on the first packet, with the rest hidden until asked for
  select(0);
})();
