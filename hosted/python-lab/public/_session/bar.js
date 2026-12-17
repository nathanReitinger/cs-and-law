// The class-session bar shared by the course's hosted apps (see ../../rooms.js).
// The worker adds this script to every page, with the room's details in data-* attributes.
(function () {
  var script = document.currentScript;
  if (!script || document.getElementById("csl-session")) return;
  var d = script.dataset;
  var room = d.room || "";
  var isInstructor = d.instructor === "1";
  // data-pos: "left" (the default), "right", or "narrow-center": bottom center on screens
  // under 1000px wide and bottom left on wider ones, for a page whose buttons fill both
  // bottom corners on phones but sit in a centered column on wide screens.
  var pos = d.pos === "right" || d.pos === "narrow-center" ? d.pos : "left";
  var at = pos === "right" ? "right:12px" : "left:12px";
  var panelAt = pos === "right" ? "right:0" : "left:0";

  var css =
    "#csl-session{position:fixed;bottom:12px;" + at + ";z-index:2147483000;" +
    "font:12.5px/1.4 ui-monospace,'JetBrains Mono',Menlo,Consolas,monospace;color:#1a1714;text-align:left}" +
    "#csl-session *{box-sizing:border-box;font:inherit;letter-spacing:0}" +
    "#csl-session .csl-pill{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border:0;border-radius:999px;" +
    "background:rgba(26,23,20,.92);color:#fffaf2;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.18)}" +
    "#csl-session .csl-pill:focus-visible{outline:2px solid #c8875a;outline-offset:2px}" +
    "#csl-session .csl-dot{width:8px;height:8px;border-radius:50%;background:#c8875a;flex:none}" +
    "#csl-session .csl-panel{position:absolute;bottom:40px;" + panelAt + ";width:min(340px,calc(100vw - 24px));" +
    "max-height:calc(100vh - 70px);overflow:auto;padding:14px 14px 12px;background:#fffaf2;color:#1a1714;" +
    "border:2px solid #1a1714;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.22)}" +
    "#csl-session .csl-panel[hidden]{display:none}" +
    "#csl-session h2{margin:0 26px 6px 0;font-size:13.5px;font-weight:700}" +
    "#csl-session p{margin:0 0 9px}" +
    "#csl-session a{color:#1a1714;text-decoration:underline;text-underline-offset:2px}" +
    "#csl-session .csl-x{position:absolute;top:8px;right:8px;width:24px;height:24px;border:0;border-radius:6px;" +
    "background:transparent;color:#1a1714;cursor:pointer;font-size:16px;line-height:1}" +
    "#csl-session .csl-btn{display:inline-block;margin:0 6px 8px 0;padding:6px 11px;border:2px solid #1a1714;border-radius:9px;" +
    "background:#c8875a;color:#1a1714;cursor:pointer;text-decoration:none;font-weight:700}" +
    "#csl-session .csl-btn.csl-plain{background:transparent;font-weight:400}" +
    "#csl-session .csl-row{display:flex;gap:6px;margin:0 0 9px}" +
    "#csl-session input{flex:1;min-width:0;padding:6px 8px;border:2px solid #1a1714;border-radius:9px;background:#fff;color:#1a1714;text-transform:uppercase}" +
    "#csl-session .csl-url{display:block;padding:6px 8px;margin:0 0 8px;border-radius:8px;background:rgba(200,135,90,.16);word-break:break-all;font-weight:700}" +
    "#csl-session .csl-qr{width:150px;height:150px;margin:0 0 8px;background:#fff}" +
    "#csl-session .csl-qr svg{display:block;width:100%;height:100%}" +
    "#csl-session .csl-note{color:#5a524b;font-size:11.5px}" +
    "#csl-session hr{border:0;border-top:1px solid rgba(26,23,20,.2);margin:10px 0}" +
    "@media print{#csl-session{display:none}}" +
    (pos === "narrow-center" ? "@media (max-width:999px){#csl-session,#csl-session .csl-panel{left:50%;transform:translateX(-50%)}}" : "");

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var app = esc(d.app || "this app");
  var html;
  if (!room) {
    html =
      "<h2>Public copy</h2>" +
      "<p>Everyone who opens " + app + " without a session code uses this copy. It is emptied every day.</p>" +
      '<form method="post" action="/session/new"><button class="csl-btn" type="submit">Start a class session</button></form>' +
      '<p class="csl-note">A class session is a private copy for one class, with its own link and QR code for students. ' +
      "It is deleted 30 days after it was last used.</p><hr>" +
      '<form class="csl-row" method="get" action="/join"><input name="code" maxlength="5" placeholder="Session code" ' +
      'aria-label="Session code" autocomplete="off" autocapitalize="characters" spellcheck="false">' +
      '<button class="csl-btn csl-plain" type="submit" style="margin:0">Join</button></form>';
  } else {
    html =
      "<h2>Class session " + esc(room) + "</h2>" +
      "<p>Students join at</p>" +
      '<a class="csl-url" href="' + esc(d.join) + '" target="_blank" rel="noopener">' + esc(d.join.replace(/^https?:\/\//, "")) + "</a>" +
      '<div class="csl-qr" hidden></div>' +
      '<button class="csl-btn csl-plain" type="button" data-copy="' + esc(d.join) + '">Copy link</button>';
    if (isInstructor) {
      html +=
        "<hr><p>You started this session.</p>" +
        (d.instructorPath && d.instructorPath !== "/" && location.pathname !== d.instructorPath
          ? '<a class="csl-btn" href="' + esc(d.instructorPath) + '">Instructor view</a>'
          : "") +
        (d.instructorLink
          ? '<button class="csl-btn csl-plain" type="button" data-copy="' + esc(d.instructorLink) + '">Copy instructor link</button>' +
            '<p class="csl-note">The instructor link opens this session as its instructor on another device. Keep it private.</p>'
          : "");
    }
    html +=
      '<hr><a class="csl-btn csl-plain" href="/session/leave">Leave this session</a>' +
      '<p class="csl-note">Leaving returns this browser to the public copy. The session is deleted 30 days after it was last used.</p>';
  }
  html +=
    '<hr><p class="csl-note">From the course <a href="' + esc(d.course) + '" target="_blank" rel="noopener">' +
    "Computer Science and the Law</a>.</p>";

  var box = document.createElement("div");
  box.id = "csl-session";
  box.innerHTML =
    "<style>" + css + "</style>" +
    '<div class="csl-panel" role="dialog" aria-label="Class session" hidden>' +
    '<button class="csl-x" type="button" aria-label="Close">×</button>' + html + "</div>" +
    '<button class="csl-pill" type="button" aria-expanded="false"><span class="csl-dot" aria-hidden="true"></span>' +
    (room ? "Session " + esc(room) : "Public copy") + "</button>";
  document.body.appendChild(box);

  var panel = box.querySelector(".csl-panel");
  var pill = box.querySelector(".csl-pill");
  var qrDrawn = false;

  function drawQR() {
    var tile = box.querySelector(".csl-qr");
    if (!tile || qrDrawn) return;
    qrDrawn = true;
    function draw() {
      try {
        var qr = window.qrcode(0, "M");
        qr.addData(d.join);
        qr.make();
        var n = qr.getModuleCount(), path = "";
        for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) path += "M" + c + " " + r + "h1v1h-1z";
        var size = n + 4;
        tile.innerHTML = '<svg viewBox="-2 -2 ' + size + " " + size + '" shape-rendering="crispEdges" role="img" aria-label="QR code for the join link">' +
          '<rect x="-2" y="-2" width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + path + '" fill="#111"/></svg>';
        tile.hidden = false;
      } catch (e) {
        tile.hidden = true;
      }
    }
    if (typeof window.qrcode === "function") return draw();
    var s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
    s.async = true;
    s.onload = draw;
    document.head.appendChild(s);
  }

  function setOpen(open) {
    panel.hidden = !open;
    pill.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && room) drawQR();
  }
  pill.addEventListener("click", function () { setOpen(panel.hidden); });
  box.querySelector(".csl-x").addEventListener("click", function () { setOpen(false); pill.focus(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) setOpen(false); });
  document.addEventListener("click", function (e) { if (!panel.hidden && !box.contains(e.target)) setOpen(false); });

  box.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-copy]") : null;
    if (!b) return;
    var text = b.getAttribute("data-copy");
    var label = b.textContent;
    function done() {
      b.textContent = "Copied";
      setTimeout(function () { b.textContent = label; }, 1400);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { window.prompt("Copy this link:", text); });
    } else {
      window.prompt("Copy this link:", text);
    }
  });
})();
