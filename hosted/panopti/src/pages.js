// The two HTML pages, converted from the class version's Jinja templates (templates/index.html
// and templates/policy.html). The markup is the same; every interpolated value is escaped.
//
// Added for hosting, and only on the main page:
//   - a <meta> tag with the visitor id and a small script that sends it with the page's own
//     requests, for browsers that block cookies inside the course site's iframe;
//   - one sentence in the header saying where the data goes and when it is deleted.

import { escapeHtml as esc } from "../../_shared/rooms.js";
import { V1_PRIVACY, V1_TERMS, V2_PURPOSES, V2_RIGHTS, V2_TERMS } from "./policy_text.js";
import { ADVERTISER_NOTE, forConsent } from "./partners.js";
import { sortedJson } from "./json.js";

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n' +
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
  '<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;0,800;1,500&family=Source+Sans+3:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">';

export const NOTICE = "What you do on this page is sent to the course’s server and deleted after 7 days, " +
  "or when you use erasure (v2, Your rights); use made-up details at checkout.";

// Flask's |tojson: sorted keys, and <, >, &, ' escaped so the JSON is safe inside <script>.
function tojson(v) {
  return sortedJson(v).replace(/[<>&']/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

// Runs before panopti.js. It keeps the visitor id the server assigned and adds it to the
// page's own requests, so the app still works where the browser refuses the cookie.
// A page served without the cookie uses the id its tab kept, if any (the cookie may be refused
// in a frame). Until the first answer says which visitor the page is, its requests carry
// X-Panopti-Kept, so that the worker does not drop its first batch for naming a visitor other
// than the cookie's. After that, an answer for another visitor than the page's (its visitor was
// erased, or another tab started a new one) is a session change for panopti.js: what the page
// holds belongs to the visitor it had, so it is dropped and the page reloads (unless the page's
// own reset or version switch is under way: see sessionMoved in panopti.js). The id follows every
// answer, as the browser's cookie does, so the two stay in step: while the browser sends no
// cookie, several requests in flight to an erased visitor are each answered by a new one, and the
// last to answer is the cookie's.
const SHIM = `<script>
(function () {
  var KEY = "panopti.visitor", re = /^[0-9a-f]{32}$/;
  var m = document.querySelector('meta[name="panopti-visitor"]');
  var id = m ? m.content : "", unchecked = false;
  try {
    var kept = sessionStorage.getItem(KEY);
    if (m && m.getAttribute("data-cookie") !== "1" && kept && re.test(kept) && kept !== id) { id = kept; unchecked = true; }
  } catch (e) {}
  function keep(v) {
    var was = id;
    id = re.test(v) ? v : "";
    try { if (id) sessionStorage.setItem(KEY, id); else sessionStorage.removeItem(KEY); } catch (e) {}
    if (was && id && was !== id && !unchecked && window.PanoptiSessionCheck && window.PanoptiEpoch)
      window.PanoptiSessionCheck(null, window.PanoptiEpoch());
  }
  keep(id);
  var orig = window.fetch.bind(window), waiting = null;
  function sameOrigin(u) {
    try { return new URL(u, location.href).origin === location.origin; } catch (e) { return false; }
  }
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || String(input);
    if (!sameOrigin(url)) return orig(input, init);
    if (!id && waiting) return waiting.then(function () { return window.fetch(input, init); });
    var opts = Object.assign({}, init || {});
    var h = new Headers(opts.headers || {});
    if (id) h.set("X-Panopti-Visitor", id);
    if (unchecked) h.set("X-Panopti-Kept", "1");
    opts.headers = h;
    opts.credentials = "same-origin";
    var p = orig(input, opts).then(function (r) {
      var v = r.headers.get("X-Panopti-Visitor");
      if (v !== null) keep(v);
      unchecked = false;
      return r;
    });
    if (!id) waiting = p.then(function () { waiting = null; }, function () { waiting = null; });
    return p;
  };
})();
</script>`;

const HOST_STYLE = "<style>.hostnote{flex-basis:100%;margin:0;font-size:calc(11px * var(--fs));" +
  "line-height:1.45;opacity:.72}</style>";

export function indexPage({ catalog, state, tokenCount, visitorId, hadCookie }) {
  const v = Number(state.version) === 2 ? 2 : 1;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Panopti — mint anything, be seen entirely</title>
${FONTS}
<link rel="stylesheet" href="/static/css/panopti.css">
<meta name="panopti-visitor" content="${esc(visitorId)}" data-cookie="${hadCookie ? "1" : "0"}">
${HOST_STYLE}
${SHIM}
</head>
<body data-version="${esc(state.version)}" data-pane="shop" data-tab="market" data-watch="on">

<div id="app">
  <header class="chrome">
    <h1>Panopti <span>— the same marketplace, two ways of treating you</span></h1>
    <div class="vswitch" role="group" aria-label="Choose version">
      <button id="v1" aria-pressed="${v === 1 ? "true" : "false"}">v1</button>
      <button id="v2" aria-pressed="${v === 2 ? "true" : "false"}">v2</button>
    </div>
    <span class="spacer"></span>
    <span class="a11y-label">Text size</span>
    <div class="a11y" role="group" aria-label="Text size">
      <button id="fsDown" class="sm" title="Smaller text" aria-label="Smaller text">A</button>
      <button id="fsReset" class="md" title="Default text size" aria-label="Default text size"
              aria-pressed="true">A</button>
      <button id="fsUp" class="lg" title="Larger text" aria-label="Larger text">A</button>
    </div>
    <button class="panetoggle" id="paneToggle" aria-pressed="true"
            aria-controls="watchPane" title="Show or hide the data panel">
      <svg class="eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
           aria-hidden="true"><path d="M1.5 12S5 5 12 5s10.5 7 10.5 7-3.5 7-10.5 7S1.5 12 1.5 12z"/>
      <circle cx="12" cy="12" r="3"/></svg>
      <span id="paneToggleLabel">Hide panel</span>
    </button>
    <span class="dbchip" id="dbChip" title="Live row counts in panopti.db">db: <b>0</b> rows</span>
    <button id="resetBtn">Reset session</button>
    <p class="hostnote">${esc(NOTICE)}</p>
  </header>

  <nav class="mobile-tabs" role="group" aria-label="Pane">
    <button id="paneShop" aria-pressed="true">Marketplace</button>
    <button id="paneWatch" aria-pressed="false">What we know</button>
  </nav>

  <div class="split">
    <main class="pane-shop" id="shopPane">
      <div class="shop-head">
        <h1 class="logo"><span class="eye"><i></i></span>Panopti</h1>
        <div class="searchwrap">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
          <input id="search" type="search" placeholder="Search" autocomplete="off" aria-label="Search">
        </div>
        <span class="ptschip" id="ptsChip" title="Points are worth nothing."></span>
        <button class="cartbtn" id="openCart">Cart <span class="count" id="cartCount">0</span></button>
      </div>

      <nav class="tabbar" role="tablist" aria-label="Sections">
        <button role="tab" id="tabMarket" aria-selected="true" data-tab="market">Marketplace</button>
        <button role="tab" id="tabRights" aria-selected="false" data-tab="rights" class="attention">
          <span class="tabdot"></span>Your rights <span class="tabbadge">8</span>
        </button>
      </nav>

      <!-- ---------------- marketplace ---------------- -->
      <section class="shop-body" id="viewMarket">
        <div class="pitch">
          <h2>The only place to <span class="hl">buy NFT</span>.</h2>
          <p>Nine collections. Each artwork is generated from its own SHA-256 digest, so no two
             are alike and you can check the hash yourself on the card.</p>
        </div>
        <div class="adslot" id="adSlot"></div>
        <div class="countline" id="countline"></div>
        <div id="collections"></div>
      </section>

      <!-- ---------------- rights ---------------- -->
      <section class="shop-body" id="viewRights" hidden>
        <div class="rh">
          <span class="rh-count">8 rights, all of them live</span>
          <h2>These are your rights. Every button here actually works.</h2>
          <p class="lede">No forms to print, no address to hunt for, no waiting on a reply.
             Each one runs against the real database behind this app. Watch the panel on the
             right, and the row counts in the header, change as you use them.</p>
          <div class="rh-grid" id="rhGrid"></div>
          <div class="rh-foot">
            You can also <button data-right="withdraw">withdraw your consent</button> at any
            moment — it has to be as easy as giving it was. If we get any of this wrong you can
            <button data-right="complain">complain to your regulator</button> directly, free of
            charge, without asking us first.
          </div>
        </div>
        <div class="rh-db">
          <h3>What is actually in the database right now</h3>
          <p>One row per thing we know. This is read straight from <code>panopti.db</code>.</p>
          <div class="dbgrid" id="dbGrid"></div>
        </div>
      </section>

      <footer class="sitefoot">
        <div class="sf-links">
          <a href="/privacy">Privacy notice</a>
          <a href="/terms">Terms of service</a>
          <a href="/privacy" id="partnersLink">Who we share with</a>
        </div>
        <p class="sf-note" id="footNote"></p>
      </footer>
    </main>

    <div class="resizer" id="resizer" role="separator" aria-orientation="vertical"
         tabindex="0" aria-label="Resize the data panel. Use the left and right arrow keys."></div>

    <!-- ---------------- watcher ---------------- -->
    <aside class="pane-watch" id="watchPane">
      <div class="w-head">
        <div class="t">
          <h2 id="wTitle">What we know (and are happy to sell)</h2>
          <span class="sys" id="wSys">PAN-DMP v4.2</span>
          <span style="flex:1"></span>
          <span class="live" id="wLive"><span class="dot"></span>COLLECTING</span>
        </div>
        <p id="wSub">Assembled from this browser and stored on the server. Nothing here was
           typed into a form on purpose.</p>
        <div class="w-stats">
          <span>fields <b id="stFields">0</b></span>
          <span>events <b id="stEvents">0</b></span>
          <span>buyers <b id="stParty">0</b></span>
          <span>on page <b id="stTime">0 min</b></span>
        </div>
      </div>
      <div class="w-body" id="wBody"></div>
    </aside>
  </div>
</div>

<div class="drawer-back" id="drawerBack"></div>
<section class="drawer" id="drawer" aria-label="Cart">
  <div class="drawer-head">
    <h3 id="drawerTitle">Your cart</h3>
    <button id="closeCart" aria-label="Close cart">✕</button>
  </div>
  <div class="drawer-body" id="drawerBody"></div>
  <div class="drawer-foot" id="drawerFoot"></div>
</section>

<div class="wall" id="wall"><div class="wall-inner" id="wallInner"></div></div>
<div class="modal-back" id="modalBack"><div class="modal" id="modal"></div></div>
<div class="nag" id="nag"></div>
<div class="sheet-back" id="sheetBack"><div class="sheet" id="sheet"></div></div>
<button class="showpanel" id="showPanel">Show data panel</button>
<button class="cookiebtn" id="cookieBtn" title="Your privacy choices"
        aria-label="Open your privacy choices">&#127850;</button>
<div class="viewer-back" id="viewerBack"><div class="viewer" id="viewer"></div></div>
<div class="toast" id="toast"></div>

<script>
  window.CATALOG = ${tojson(catalog)};
  window.INITIAL_STATE = ${tojson(state)};
  window.TOKEN_COUNT = ${Number(tokenCount) || 0};
</script>
<script src="/static/js/panopti.js"></script>
<script src="/static/js/observer.js"></script>
</body>
</html>`;
}

const POLICY_STYLE = `<style>
  body{overflow:auto}
  .doc{max-width:860px;margin:0 auto;padding:34px 24px 90px}
  .docback{display:inline-block;margin-bottom:20px;font-weight:700;
    color:var(--shop-brand);text-decoration:underline;text-underline-offset:4px}
  .doc h1{font-family:var(--shop-font);font-weight:800;letter-spacing:-.01em;
    font-size:calc(38px * var(--fs));line-height:1.12;margin:0 0 6px}
  .doc .updated{font-family:var(--mono);font-size:calc(11px * var(--fs));
    color:var(--shop-ink-soft);margin:0 0 22px}
  .doc h2{font-family:var(--shop-font);font-weight:700;letter-spacing:-.006em;
    font-size:calc(23px * var(--fs));margin:32px 0 8px;line-height:1.2}
  .doc h3{font-size:calc(15.5px * var(--fs));margin:20px 0 6px;font-weight:700}
  .doc p,.doc li{font-size:calc(15px * var(--fs));line-height:1.62;
    color:var(--shop-ink);margin:0 0 12px}
  .doc .lede{font-size:calc(17px * var(--fs));line-height:1.55;color:var(--shop-ink-soft)}
  .doc ul,.doc ol{padding-left:22px;margin:0 0 14px}
  .doc a{color:var(--shop-brand);text-decoration:underline;text-underline-offset:3px}
  .panel{background:var(--glass);backdrop-filter:var(--blur);
    -webkit-backdrop-filter:var(--blur);border:1px solid var(--glass-edge);
    border-radius:var(--r-l);padding:20px 22px;margin:18px 0}
  .panel.flag{border-color:color-mix(in srgb, var(--w-flag) 45%, transparent);
    background:linear-gradient(150deg, rgba(220,60,70,.1), var(--glass) 60%)}
  .ptable{width:100%;border-collapse:collapse;margin:14px 0 20px;
    font-size:calc(13px * var(--fs))}
  .ptable th{text-align:left;padding:9px 11px;background:var(--glass-strong);
    border-bottom:2px solid var(--glass-edge);font-size:calc(11.5px * var(--fs));
    text-transform:uppercase;letter-spacing:.05em;color:var(--shop-ink-soft)}
  .ptable td{padding:10px 11px;border-bottom:1px solid var(--glass-edge);
    vertical-align:top;line-height:1.45}
  .ptable tr:last-child td{border-bottom:0}
  .rcard{border:1px solid var(--glass-edge);border-radius:14px;padding:16px 18px;
    margin-bottom:12px;background:var(--glass)}
  .rcard h3{margin:0 0 3px}
  .rcard .rmeta{font-family:var(--mono);font-size:calc(10.5px * var(--fs));
    color:var(--shop-ink-soft);margin:0 0 10px}
  .rcard dl{display:grid;grid-template-columns:150px 1fr;gap:5px 14px;margin:0;
    font-size:calc(13px * var(--fs))}
  .rcard dt{font-family:var(--mono);font-size:calc(10.5px * var(--fs));
    color:var(--shop-ink-soft);text-transform:uppercase;letter-spacing:.04em;
    padding-top:2px}
  .rcard dd{margin:0;line-height:1.45}
  .legal-dense{font-size:calc(12.5px * var(--fs));line-height:1.5;
    color:var(--shop-ink-soft)}
  .legal-dense p{font-size:inherit;color:inherit;margin:0 0 9px}
  .docfoot{margin-top:40px;padding-top:18px;border-top:1px solid var(--glass-edge);
    font-size:calc(12.5px * var(--fs));color:var(--shop-ink-soft)}
  .docfoot a{margin-right:16px}
  .teachnote{margin-top:26px;padding:15px 18px;border-radius:14px;
    border-left:4px solid var(--shop-brand);background:var(--glass);
    font-size:calc(13px * var(--fs));line-height:1.55;color:var(--shop-ink-soft)}
  .teachnote b{color:var(--shop-ink)}
  @media (max-width:620px){.rcard dl{grid-template-columns:1fr}
    .rcard dt{padding-top:8px}}
</style>`;

// A page rendered for a request that carried no visitor id. Where the browser refused the
// cookie but the main page kept the id, fetch this page again with the id and show that one.
const STRANGER_POLICY = `<script>
(function () {
  try {
    var id = sessionStorage.getItem("panopti.visitor");
    if (!id || !/^[0-9a-f]{32}$/.test(id)) return;
    fetch(location.pathname, { headers: { "X-Panopti-Visitor": id }, credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (h) { if (h) { document.open(); document.write(h); document.close(); } })
      .catch(function () {});
  } catch (e) {}
})();
</script>`;

function sectionsHtml(sections) {
  return sections.map(([h, body]) => `\n          <h2>${esc(h)}</h2>\n          ` +
    body.map((para) => `<p>${esc(para)}</p>`).join("")).join("");
}

// doc: "privacy" or "terms"
export function policyPage({ doc, version, consent, stranger = false }) {
  const titles = { privacy: "Privacy notice", terms: "Terms of service" };
  const title = titles[doc];
  version = Number(version) === 2 ? 2 : 1;
  const updated = version === 2 ? "14 March 2026" : "3 August 2019";
  let main;
  if (version === 1) {
    if (doc === "privacy") {
      main = `
      <p class="lede">Panopti Ltd (&ldquo;we&rdquo;, &ldquo;us&rdquo;) respects your privacy. This notice explains
        our approach to personal data in accordance with applicable law.</p>
      <div class="legal-dense">${sectionsHtml(V1_PRIVACY)}
      </div>`;
    } else {
      main = `
      <p class="lede">These terms govern your use of the Panopti marketplace.</p>
      <div class="legal-dense">${sectionsHtml(V1_TERMS)}
      </div>`;
    }
  } else if (doc === "privacy") {
    const purposes = V2_PURPOSES.map((row) =>
      `\n          <tr><td>${esc(row[0])}</td><td>${esc(row[1])}</td><td>${esc(row[2])}</td><td>${esc(row[3])}</td></tr>`).join("");
    const recipients = forConsent(consent, version).map((r) => `
        <div class="rcard">
          <h3>${esc(r.name)}</h3>
          <p class="rmeta">${esc(r.role)} &middot; ${esc(r.sector)} &middot; ${esc(r.location)}
            ${r.shares === "necessary" ? " &middot; always" : " &middot; only with your consent"}</p>
          <dl>
            <dt>Receives</dt><dd>${esc(r.receives)}</dd>
            <dt>Purpose</dt><dd>${esc(r.purpose)}</dd>
            <dt>Lawful basis</dt><dd>${esc(r.basis)}</dd>
            <dt>Transfers</dt><dd>${esc(r.transfer)}</dd>
            <dt>Retention</dt><dd>${esc(r.retention)}</dd>
          </dl>
        </div>`).join("");
    const rights = V2_RIGHTS.map(([name, art, text]) =>
      `\n          <li><b>${esc(name)}</b> (${esc(art)}) &mdash; ${esc(text)}</li>`).join("");
    main = `
      <p class="lede">The short version: we need very little to run a shop, we ask before
        taking anything else, and everyone who receives your data is named below.</p>

      <div class="panel">
        <h3 style="margin-top:0">At a glance</h3>
        <ul style="margin-bottom:0">
          <li><b>Who we are.</b> Panopti Ltd, 4 Pocklington Yard, London EC1A 4XY.
            Data protection officer: <a href="mailto:dpo@panopti.example">dpo@panopti.example</a>.</li>
          <li><b>What we always collect.</b> Your session, your cart, and basic device and
            network data. Needed to serve the page and keep it secure.</li>
          <li><b>What we only collect if you agree.</b> Analytics, advertising, profiling,
            and sharing with partners. All off unless you switch them on.</li>
          <li><b>Who receives it.</b> Six organisations, named in section 4, with what each
            one gets and why.</li>
          <li><b>How long.</b> Six years for order records because tax law says so.
            Everything optional is 13 to 14 months.</li>
          <li><b>Your rights.</b> Section 7, and every one of them works from the
            <a href="/#rights">Your rights</a> tab without emailing anyone.</li>
        </ul>
      </div>

      <h2>1. Who is responsible</h2>
      <p>Panopti Ltd is the controller for the processing described here. Our data
        protection officer can be reached at
        <a href="mailto:dpo@panopti.example">dpo@panopti.example</a> or at the postal
        address above. You can contact the DPO about anything in this notice, and you
        do not have to go through us before complaining to a regulator.</p>

      <h2>2. What we collect, and why</h2>
      <table class="ptable">
        <thead><tr><th>Data</th><th>Purpose</th><th>Lawful basis</th><th>Kept for</th></tr></thead>
        <tbody>${purposes}
        </tbody>
      </table>
      <p>Where the basis is consent you may withdraw it at any time, from the cookie
        button at the bottom-left of any page. Withdrawal is as easy as giving it was,
        and it takes effect immediately. It does not affect processing already carried
        out.</p>

      <h2>3. Strictly necessary processing</h2>
      <p>Some processing happens whatever you choose, because the site cannot work
        without it: keeping your session, remembering your cart, balancing load,
        preventing fraud, and recording what you consented to so we can prove it. We
        keep this category as narrow as we can, and we do not use it to smuggle in
        analytics or advertising. If you reject everything else, this is all that runs.</p>

      <h2>4. Who receives your data</h2>
      <p>Article 13(1)(e) of the GDPR requires us to tell you the recipients, or the
        categories of recipients, of your personal data. The European Data Protection
        Board's transparency guidelines say the default should be actual names, and
        that a controller using categories instead must still say what type of
        organisation, in what industry and sector, and where. We have named them.</p>
      <p>A recipient only appears here once the purpose it belongs to is switched on.
        With everything optional rejected, only the three marked
        <b>always</b> receive anything.</p>
${recipients}

      <div class="panel">
        <h3 style="margin-top:0">Advertisers</h3>
        <p style="margin-bottom:0">${esc(ADVERTISER_NOTE)}</p>
      </div>

      <h2>5. Transfers outside the EEA</h2>
      <p>Two recipients are outside the EEA, and both are named above with the mechanism
        that covers them: the EU&ndash;US Data Privacy Framework for NorthBeam Audiences,
        and standard contractual clauses (Commission Decision 2021/914) plus a transfer
        impact assessment for Veridia Risk Signals. A copy of the clauses is available
        from the DPO on request.</p>

      <h2>6. Automated decision-making</h2>
      <p>If you consent to profiling, we order collections by predicted relevance and
        choose which advertisement to show. This has no legal or similarly significant
        effect on you, so Article 22(1) does not apply, but you can see the inputs and
        ask a person to review the outcome from the Your rights tab.</p>

      <h2>7. Your rights</h2>
      <ul>${rights}
      </ul>
      <p>Use any of them from the <a href="/#rights">Your rights</a> tab. We must respond
        within one month, and we may extend that by two further months only for complex
        requests, telling you why.</p>

      <h2>8. Complaints</h2>
      <p>You may complain to your supervisory authority at any time, free of charge, and
        you do not need to contact us first. In the UK that is the Information
        Commissioner's Office (ico.org.uk). In the EU it is the authority in the member
        state where you live, where you work, or where the problem happened.</p>
`;
  } else {
    main = `
      <p class="lede">Plain terms for a shop that sells imaginary things.</p>${sectionsHtml(V2_TERMS).replace(/\n {10}/g, "\n      ")}
`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} — Panopti</title>
${FONTS}
<link rel="stylesheet" href="/static/css/panopti.css">
${POLICY_STYLE}
${stranger ? STRANGER_POLICY : ""}
</head>
<body data-version="${version}" data-watch="off">
<div class="doc">
  <a class="docback" href="/">&larr; Back to Panopti</a>
  <h1>${esc(title)}</h1>
  <p class="updated">Version ${version} &middot; last updated ${esc(updated)}</p>
${main}
  <div class="teachnote">
    <b>This is a teaching demonstration.</b> Panopti is not a real company and
    nothing here is a real legal document. The two versions of this page exist to be
    compared: version 1 is written the way most notices are, and version 2 is written
    to the standard the GDPR and the EDPB's transparency guidelines actually ask for.
    Switch versions on the main page and reload this one to see the difference.
  </div>

  <div class="docfoot">
    <a href="/">Marketplace</a>
    <a href="/privacy">Privacy notice</a>
    <a href="/terms">Terms of service</a>
    <span>&copy; Panopti Ltd</span>
  </div>
</div>
</body>
</html>`;
}

// The page /api/rights/sar.pdf serves when opened directly: it builds the same PDF in the
// browser (see static/js/sar.js) from /api/rights/sar.json and downloads it.
export function sarPage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Subject access pack — Panopti</title>
<link rel="stylesheet" href="/static/css/panopti.css">
<style>body{overflow:auto}.doc{max-width:640px;margin:0 auto;padding:34px 24px;font-size:calc(15px * var(--fs));line-height:1.6}</style>
</head>
<body data-version="2" data-watch="off">
<div class="doc">
  <p id="sarStatus">Building your access pack in this browser…</p>
  <p><a href="/">Back to Panopti</a></p>
</div>
<script src="/static/js/sar.js"></script>
<script>
  window.PanoptiSAR.download().then(function () {
    document.getElementById("sarStatus").textContent = "Your access pack has been downloaded.";
  }, function () {
    document.getElementById("sarStatus").textContent = "The access pack could not be built.";
  });
</script>
</body>
</html>`;
}
