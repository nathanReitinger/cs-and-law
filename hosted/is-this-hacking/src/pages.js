// The class version's Jinja templates (templates/*.html), as functions that return the same
// HTML. Every value from the room's data is escaped, except the boot JSON (made safe for a
// <script> block, as Jinja's tojson filter does) and the intro (escaped, then given <br>s,
// as the class version's `breaks` filter does).

import { escapeHtml as esc } from "../../_shared/rooms.js";

export const THEMES = ["auto", "paper", "night", "legal", "blueprint", "purple", "terminal"];
export const FONTS = ["yalenew", "roslindale", "sans", "georgia", "mono"];
export const TEXT_SIZES = ["s", "m", "l", "xl"];

// JSON made safe for <script type="application/json">, as Jinja's tojson filter writes it.
export function htmlSafeJson(text) {
  return text.replace(/[<>&']/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}
export function tojson(value) {
  return htmlSafeJson(JSON.stringify(value));
}

// Text as the instructor typed it: escaped, with its line breaks kept.
export function breaks(value) {
  const text = esc(String(value || "").trim().replace(/\r\n/g, "\n"));
  return text.replace(/\n{3,}/g, "\n\n").replace(/\n/g, "<br>");
}

// /static/<name>?v=<version>, as url_for('static', ...) wrote it.
function asset(v, name) {
  return `/static/${name}?v=${esc(v)}`;
}

// _icon.html: Lady Justice. icon.js swaps among the settled versions (frames), with a
// quick burst of glitch frames between them; the -full ones are the dashboard's.
const FRAMES = ["lady-justice.webp", "lady-justice-b.webp", "lady-justice-c.webp"];
const GLITCH = ["lady-justice-g1.webp", "lady-justice-g2.webp", "lady-justice-g3.webp"];
const FULL = ["lady-justice-full.webp", "lady-justice-full-b.webp", "lady-justice-full-c.webp", "lady-justice-full-d.webp"];
const FULL_GLITCH = ["lady-justice-full-g1.webp", "lady-justice-full-g2.webp"];

function icon(v) {
  const list = (names) => names.map((n) => asset(v, n)).join(" ");
  return `<img class="hq-icon" src="${asset(v, FRAMES[0])}" width="188" height="150" alt=""
  data-frames="${list(FRAMES)}"
  data-glitch="${list(GLITCH)}"
  data-full="${asset(v, FULL[0])}"
  data-full-frames="${list(FULL)}"
  data-full-glitch="${list(FULL_GLITCH)}">`;
}

// The template globals: the students' starting look, from the settings.
function look(s) {
  return {
    theme: THEMES.includes(s.theme) ? s.theme : "auto",
    font: FONTS.includes(s.font) ? s.font : "yalenew",
    size: TEXT_SIZES.includes(s.text_size) ? s.text_size : "m",
  };
}

// base.html. (The class version also preloaded the licensed font files here when it had them.)
function base({ v, s, page = "", title, bodyClass = "", body, scripts = "" }) {
  const l = look(s);
  return `<!doctype html>
<html lang="en" data-page="${page}" data-default-theme="${l.theme}" data-default-font="${l.font}" data-default-size="${l.size}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" content="#ffffff">
  <meta name="format-detection" content="telephone=no">
  <title>${esc(title ?? s.title)}</title>
  <link rel="icon" href="${asset(v, "favicon.png")}" type="image/png" sizes="64x64">
  <link rel="apple-touch-icon" href="${asset(v, "apple-touch-icon.png")}">
  <script src="${asset(v, "theme-init.js")}"></script>
  <script src="${asset(v, "icon.js")}" defer></script>
  <link rel="stylesheet" href="${asset(v, "style.css")}">
</head>
<body class="${bodyClass}">
${body}
<script src="${asset(v, "theme.js")}"></script>
<script src="${asset(v, "pen.js")}"></script>
${scripts}
</body>
</html>
`;
}

// student.html
export function studentPage({ v, s, boot, count, scenarios, warmups, minutes, titleHead, titleLast }) {
  const lock = `<svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.8"/><path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7"/></svg>`;
  const body = `<canvas class="warm-pixels" id="warm-pixels" aria-hidden="true"></canvas>
<div class="progress" aria-hidden="true"><span id="progress-fill"></span></div>
<div class="s-app" id="app" data-view="welcome">
  <div class="banner" id="banner" role="status" hidden></div>

  <header class="topbar" id="topbar" data-glitchy>
    <a class="home-icon" href="./" id="home-link" title="${esc(s.title)}" aria-label="${esc(s.title)}: back to the start">${icon(v)}</a>
    <div class="topbar-end">
      <span class="counter" id="counter"></span>
      <span class="anon-chip" title="Your answers are anonymous">${lock}<span class="anon-word">Anonymous</span></span>
      <button class="look-btn" type="button" data-theme-button aria-haspopup="dialog" aria-expanded="false" aria-label="Text and colors"><span aria-hidden="true">Aa</span></button>
    </div>
  </header>

  <main class="stage" id="stage">
    <section class="view welcome" id="welcome-view" aria-labelledby="welcome-title">
      <div class="welcome-main">
        <p class="course">${esc(s.course)}</p>
        <h1 class="welcome-title" id="welcome-title" tabindex="-1">${titleHead ? `${esc(titleHead)} ` : ""}<span class="circled" data-pen-draw>${esc(titleLast)}</span></h1>
        <p class="lede">${breaks(s.intro)}</p>
      </div>
      <div class="welcome-foot">
        <p class="anon-note">${lock}<span><b>This is anonymous.</b> The site never asks who you are, and it saves no names, logins, or IP addresses.</span></p>
        <button class="pill primary" type="button" id="begin" ${count ? "" : "disabled"}>
          <span class="begin-label">${count ? "Start" : "No questions yet"}</span>${count ? `<span class="arrow" aria-hidden="true">&rarr;</span>` : ""}
        </button>
        <p class="resume" id="resume" hidden></p>
        <button class="text-btn start-over" type="button" id="welcome-reset" hidden>Start over</button>
        <p class="meta">${warmups ? "A warm-up, then " : ""}${scenarios} scenario${scenarios !== 1 ? "s" : ""} &middot; about ${minutes} minute${minutes !== 1 ? "s" : ""} &middot; answers save as you go</p>
      </div>
    </section>
  </main>

  <footer class="dock" id="dock" hidden>
    <div class="dock-inner">
      <p class="ask" id="ask"></p>
      <div class="choices" id="choices" role="group" aria-labelledby="ask">
        <button type="button" class="choice yes" data-value="yes" aria-pressed="false"><span class="choice-word">Yes</span></button>
        <button type="button" class="choice no" data-value="no" aria-pressed="false"><span class="choice-word">No</span></button>
      </div>
      <div class="dock-nav">
        <button class="nav-btn" type="button" id="prev"><span aria-hidden="true">&larr;</span> Back</button>
        <p class="status" id="status" aria-live="polite"></p>
        <button class="nav-btn" type="button" id="next">Skip <span aria-hidden="true">&rarr;</span></button>
      </div>
    </div>
  </footer>
</div>

<dialog class="confirm" id="reset-dialog" aria-labelledby="reset-title" aria-describedby="reset-text">
  <div class="confirm-box">
    <h2 class="confirm-title" id="reset-title">Are you sure?</h2>
    <p class="confirm-text" id="reset-text">This clears your answers and takes you back to the start. It can&rsquo;t be undone.</p>
    <p class="confirm-error" id="reset-error" role="alert" hidden></p>
    <div class="confirm-actions">
      <button class="pill" type="button" id="reset-cancel">Cancel</button>
      <button class="pill danger" type="button" id="reset-yes">Yes, start over</button>
    </div>
  </div>
</dialog>
<script type="application/json" id="boot">${tojson(boot)}</script>`;
  const scripts = `<script src="${asset(v, "trend.js")}"></script>
<script src="${asset(v, "student.js")}"></script>`;
  return base({ v, s, page: "student", bodyClass: "student", body, scripts });
}

// error.html. Hosted copy: `link` can point somewhere other than the questions.
export function errorPage({ v, s, heading, message, link = { href: "/", text: "Go to the questions" } }) {
  const body = `<header class="topbar">
  <a class="home-icon" href="/" title="${esc(s.title)}" aria-label="${esc(s.title)}: the questions">${icon(v)}</a>
</header>
<main class="login-wrap">
  <h1 class="login-title">${esc(heading)}</h1>
  <p class="lede">${esc(message)}</p>
  <p class="login-foot"><a href="${esc(link.href)}">${esc(link.text)}</a></p>
</main>`;
  return base({ v, s, title: `${heading} · ${s.title}`, bodyClass: "login", body });
}

// New for the hosted copy, in place of login.html: what someone other than the person who
// started a class session sees at /instructor.
export function notYoursPage({ v, s }) {
  const body = `<header class="topbar">
  <a class="home-icon" href="/" title="${esc(s.title)}" aria-label="${esc(s.title)}: the questions">${icon(v)}</a>
  <div class="topbar-end">
    <button class="look-btn" type="button" data-theme-button aria-haspopup="dialog" aria-expanded="false" aria-label="Text and colors"><span aria-hidden="true">Aa</span></button>
  </div>
</header>
<main class="login-wrap">
  <h1 class="login-title">Instructor</h1>
  <div class="note">
    <p>The instructor view of this class session belongs to whoever started the session.</p>
    <p>To run the poll with your own class, <a href="/session/new">start your own class session</a>.</p>
  </div>
  <p class="login-foot">Students answer on <a href="/">the main page</a>.</p>
</main>`;
  return base({ v, s, title: `Instructor · ${s.title}`, bodyClass: "login", body });
}

// The one line the instructor page shows in the public room.
const PUBLIC_NOTE = `<p class="hint">This is the public copy, so anyone can open this instructor view, and everything in it is reset every day. For your own class, <a href="/session/new">start a class session</a>.</p>`;

// instructor.html, without the "Font files" panel and the "Sign out" button.
// bootJson is the boot data, already as JSON. Hosted copy: `room` is this room and its
// generation, "<code>.<generation>"; the download links name it, so a link from a page left open
// after this browser moved to another room, or after the room was emptied, downloads nothing
// (see worker.js).
export function instructorPage({ v, s, bootJson, isPublic, room }) {
  const download = (name) => esc(`/instructor/${name}${room ? `?room=${encodeURIComponent(room)}` : ""}`);
  const body = `<header class="i-header">
  <a class="i-brand" href="#results" title="${esc(s.title)}" aria-label="${esc(s.title)}, instructor: results">
    <span class="home-icon">${icon(v)}</span>
    <span class="i-role">Instructor</span>
  </a>
  <nav class="tabs" aria-label="Sections">
    <a class="tab" href="#results" data-tab="results">Results</a>
    <a class="tab" href="#present" data-tab="present">Present</a>
    <a class="tab" href="#builder" data-tab="builder">Builder</a>
    <a class="tab" href="#settings" data-tab="settings">Settings</a>
  </nav>
  <div class="i-tools">
    <span class="live" id="live" data-state="live"><span class="live-dot" aria-hidden="true"></span><span class="live-text">Live</span></span>
    <a class="text-link" href="/" target="_blank" rel="noopener">Student page <span aria-hidden="true">&nearr;</span></a>
    <button class="look-btn" type="button" data-theme-button aria-haspopup="dialog" aria-expanded="false" aria-label="Text and colors"><span aria-hidden="true">Aa</span></button>
  </div>
</header>

<main class="i-main" id="main">

  <!-- Results -->
  <section class="i-view" id="view-results" data-view="results" aria-labelledby="h-results">
    <div class="share">
      <div class="share-text">
        <p class="eyebrow">Send students to</p>
        <p class="share-url" id="share-url"></p>
        <div class="share-actions">
          <button class="btn" type="button" id="copy-link">Copy link</button>
          <label class="switch">
            <input type="checkbox" id="accepting-results" data-accepting>
            <span class="track" aria-hidden="true"><span class="thumb"></span></span>
            <span class="switch-label">Accepting answers</span>
          </label>
        </div>
        ${isPublic ? PUBLIC_NOTE : ""}
      </div>
      <div class="qr-tile" id="share-qr" data-qr aria-hidden="true" hidden></div>
    </div>

    <div class="rwrap">
      <div class="rtabs" role="tablist" aria-label="Results">
        <button class="rtab" type="button" role="tab" id="rt-overview" data-rtab="overview" aria-controls="rp-overview" aria-selected="true">Overview</button>
        <button class="rtab" type="button" role="tab" id="rt-votes" data-rtab="votes" aria-controls="rp-votes" aria-selected="false" tabindex="-1">Results</button>
        <button class="rtab" type="button" role="tab" id="rt-trends" data-rtab="trends" aria-controls="rp-trends" aria-selected="false" tabindex="-1">Trends</button>
        <button class="rtab" type="button" role="tab" id="rt-cases" data-rtab="cases" aria-controls="rp-cases" aria-selected="false" tabindex="-1">Cases</button>
      </div>

      <!-- Overview: who has taken it, how far along they are, what stands out -->
      <section class="rpanel" id="rp-overview" role="tabpanel" aria-labelledby="rt-overview" tabindex="-1">
        <h1 class="sr-only" id="h-results">Results</h1>
        <section class="progress-panel" aria-label="Progress">
          <div class="stats" role="group" aria-label="Totals">
            <div class="stat"><span class="stat-num" id="stat-opened">0</span><span class="stat-label">opened the link</span></div>
            <div class="stat"><span class="stat-num" id="stat-started">0</span><span class="stat-label">answered at least one</span></div>
            <div class="stat"><span class="stat-num" id="stat-completed">0</span><span class="stat-label">answered everything</span></div>
            <div class="stat"><span class="stat-num" id="stat-answers">0</span><span class="stat-label">answers in all</span></div>
          </div>
          <div class="class-progress" id="class-progress" hidden>
            <p class="cp-head"><span class="kicker">How far along the class is</span><b class="cp-pct" id="cp-pct"></b></p>
            <div class="cp-bar" aria-hidden="true"><span id="cp-fill"></span></div>
          </div>
          <div class="strip-wrap" id="strip-wrap" hidden>
            <div class="strip" id="strip" role="img"></div>
            <p class="strip-note" id="strip-note"></p>
          </div>
        </section>

        <section class="warmup-panel" id="warmup-panel" aria-labelledby="h-warmup" hidden>
          <h2 class="kicker" id="h-warmup">Warm-up</h2>
          <div class="wu-list" id="wu-list"></div>
        </section>

        <section class="highlights" id="highlights" aria-labelledby="h-highlights" hidden>
          <h2 class="kicker" id="h-highlights">What stands out</h2>
          <div class="hl-grid" id="hl-grid"></div>
        </section>

      <details class="grid-panel" id="grid-panel">
        <summary>
          <span class="summary-title">Each student&rsquo;s answers</span>
          <span class="summary-note" id="grid-note">One row per anonymous student, numbered in the order they opened the link.</span>
        </summary>
        <div class="matrix-wrap" id="matrix-wrap"></div>
        <p class="legend"><span class="cell yes" aria-hidden="true"></span> Yes <span class="cell no" aria-hidden="true"></span> No <span class="cell none" aria-hidden="true"></span> Skipped</p>
      </details>

        <p class="downloads"><a href="${download("responses.csv")}">Download answers (CSV)</a></p>
      </section>

      <!-- Results: every scenario as a tile, in blocks along the scale -->
      <section class="rpanel" id="rp-votes" role="tabpanel" aria-labelledby="rt-votes" tabindex="-1" hidden>
        <div class="rp-head">
          <h2 class="section-title">How the class voted</h2>
          <p class="view-note">Each block is one of your groups, in order along the scale. Each tile is a scenario, with the share of the class that called it hacking and the exact yes and no counts. Click a tile to read its real case.</p>
        </div>
        <div class="glass" id="tiles"></div>
        <p class="empty" id="tiles-empty" hidden>No scenarios are showing. Add or unhide some in the Builder.</p>
      </section>

      <!-- Trends: the class against the courts, and across the groups -->
      <section class="rpanel" id="rp-trends" role="tabpanel" aria-labelledby="rt-trends" tabindex="-1" hidden>
        <div class="rp-head">
          <h2 class="section-title">The class and the courts</h2>
          <p class="view-note" id="align-note"></p>
        </div>
        <div class="align-cards" id="align-cards"></div>
        <div class="tr-charts" id="tr-charts">
          <figure class="tr-fig tr-wide">
            <figcaption><h3 class="tr-title">Every vote, and how its case came out</h3>
              <p class="tr-note">On the left, every yes and no on a scenario with a real case. On the right, how those cases came out. Purple flows match the outcome, gray ones don’t, and pale ones went to cases that were never settled.</p></figcaption>
            <div class="chart-box ch-sankey" id="ch-r-sankey"></div>
          </figure>
          <figure class="tr-fig">
            <figcaption><h3 class="tr-title">The trend across your groups</h3>
              <p class="tr-note">The share who called it hacking in each group, on average, for everyone and split by the warm-up answer.</p></figcaption>
            <div class="chart-box" id="ch-r-trend"></div>
          </figure>
          <figure class="tr-fig">
            <figcaption><h3 class="tr-title">How closely each of you matched the courts</h3>
              <p class="tr-note">Each student’s share of answers that matched how a decided case came out. Cases that were never settled don’t count.</p></figcaption>
            <div class="chart-box" id="ch-r-match"></div>
          </figure>
          <figure class="tr-fig tr-wide">
            <figcaption><h3 class="tr-title">How strict each of you was</h3>
              <p class="tr-note">How many scenarios each student called hacking.</p></figcaption>
            <div class="chart-box" id="ch-r-hist"></div>
          </figure>
        </div>
        <p class="empty" id="tr-off" hidden>The charts couldn’t load. The page tries again a few times on its own. If they still don’t appear, check the internet connection, then reload the page.</p>
      </section>

      <!-- Cases: what really happened in each scenario's real case -->
      <section class="rpanel" id="rp-cases" role="tabpanel" aria-labelledby="rt-cases" tabindex="-1" hidden>
        <div class="cases">
          <nav class="case-list" id="case-list" aria-label="Scenarios"></nav>
          <article class="case-detail" id="case-detail"></article>
        </div>
      </section>
    </div>
  </section>

  <!-- Present: the results dashboard, for showing the class -->
  <section class="i-view dash" id="view-present" data-view="present" aria-label="Present" hidden>
    <header class="dash-head">
      <div class="dh-text">
        <p class="kicker" id="dh-course"></p>
        <h1 class="dh-title" id="dh-title"></h1>
        <p class="dh-sub" id="dh-sub"></p>
      </div>
      <div class="dh-join"><div class="qr-tile" data-qr aria-hidden="true" hidden></div><p class="dh-url" id="dh-url"></p></div>
    </header>
    <div class="dash-nav">
      <div class="dash-tabs" role="tablist" aria-label="Results">
        <button class="dash-tab" type="button" role="tab" id="dt-hacker" aria-controls="dp-hacker" aria-selected="true" data-dash="hacker"><span class="dt-num">1</span>Who&rsquo;s a hacker?</button>
        <button class="dash-tab" type="button" role="tab" id="dt-scale" aria-controls="dp-scale" aria-selected="false" tabindex="-1" data-dash="scale"><span class="dt-num">2</span>The scale</button>
        <button class="dash-tab" type="button" role="tab" id="dt-courts" aria-controls="dp-courts" aria-selected="false" tabindex="-1" data-dash="courts"><span class="dt-num">3</span>The courts</button>
        <button class="dash-tab" type="button" role="tab" id="dt-insights" aria-controls="dp-insights" aria-selected="false" tabindex="-1" data-dash="insights"><span class="dt-num">4</span>Insights</button>
      </div>
      <button class="btn quiet dash-full" type="button" id="dash-full">Full screen</button>
    </div>
    <div class="dash-panel" role="tabpanel" id="dp-hacker" aria-labelledby="dt-hacker" tabindex="0"></div>
    <div class="dash-panel" role="tabpanel" id="dp-scale" aria-labelledby="dt-scale" tabindex="0" hidden></div>
    <div class="dash-panel" role="tabpanel" id="dp-courts" aria-labelledby="dt-courts" tabindex="0" hidden></div>
    <div class="dash-panel" role="tabpanel" id="dp-insights" aria-labelledby="dt-insights" tabindex="0" hidden></div>
    <p class="present-help"><kbd>&rarr;</kbd> and <kbd>&larr;</kbd> (or a clicker) move between the tabs. On <b>The courts</b>, the first <kbd>&rarr;</kbd> reveals what the courts said. <kbd>F</kbd> is full screen. Numbers update live as answers come in.</p>
    <p class="present-paused" id="present-paused" role="status" hidden></p>
  </section>

  <!-- Builder -->
  <section class="i-view" id="view-builder" data-view="builder" aria-labelledby="h-builder" hidden>
    <div class="view-head">
      <div>
        <h1 class="section-title" id="h-builder">Builder</h1>
        <p class="view-note">Write what students see, and watch the preview as you type. Tags, notes, and groups are for you alone. Students get your changes when they next answer a question or open the page. Put <code>*asterisks*</code> around words to italicize them.</p>
      </div>
      <a class="btn" href="/" target="_blank" rel="noopener">Open the student page <span aria-hidden="true">&nearr;</span></a>
    </div>
    <div class="b-wrap">
      <div class="b-main" id="builder"></div>
      <aside class="b-preview" aria-label="Preview">
        <p class="b-preview-label">Preview <span class="b-preview-what" id="pv-what"></span></p>
        <div class="phone"><div class="pv" id="pv"></div></div>
      </aside>
    </div>
    <datalist id="group-names"></datalist>
  </section>

  <!-- Settings -->
  <section class="i-view" id="view-settings" data-view="settings" aria-labelledby="h-settings" hidden>
    <h1 class="section-title" id="h-settings">Settings</h1>

    <div class="panel">
      <h2 class="panel-title">Answers</h2>
      <label class="switch big">
        <input type="checkbox" id="accepting-settings" data-accepting>
        <span class="track" aria-hidden="true"><span class="thumb"></span></span>
        <span class="switch-label"><b>Accepting answers</b><small>Turn this off to freeze the results. Students can still read the scenarios.</small></span>
      </label>
      <label class="switch big">
        <input type="checkbox" id="set-shuffle" data-setting="shuffle">
        <span class="track" aria-hidden="true"><span class="thumb"></span></span>
        <span class="switch-label"><b>Shuffle the scenarios for each student</b><small>The warm-up always comes first. Each student keeps the same order if they reload.</small></span>
      </label>
      <label class="switch big">
        <input type="checkbox" id="set-share" data-setting="share_results">
        <span class="track" aria-hidden="true"><span class="thumb"></span></span>
        <span class="switch-label"><b>Show students the results</b><small>Their last screen shows how the class leaned, grouped your way, and updates on its own. Turn it on when you&rsquo;re ready to reveal.</small></span>
      </label>
    </div>

    <div class="panel">
      <h2 class="panel-title">How the student page looks</h2>
      <p class="panel-note">Students start with these. Each of them can change their own screen from the <b>Aa</b> button, and so can you, without changing these.</p>
      <p class="look-label" id="l-theme">Colors</p>
      <div class="look-themes wide" id="default-theme" role="radiogroup" aria-labelledby="l-theme"></div>
      <p class="look-label" id="l-font">Font</p>
      <div class="look-fonts" id="default-font" role="radiogroup" aria-labelledby="l-font"></div>
      <p class="look-label" id="l-size">Text size</p>
      <div class="look-sizes narrow" id="default-size" role="radiogroup" aria-labelledby="l-size"></div>
    </div>

    <div class="panel">
      <h2 class="panel-title">Your data</h2>
      <p class="panel-note">Download the answers before you clear them. The questions file is a backup you can keep with your class notes.</p>
      <p class="downloads"><a href="${download("responses.csv")}">Download answers (CSV)</a> <a href="${download("questions.json")}">Download questions (JSON)</a></p>
      <div class="danger-row">
        <button class="btn danger" type="button" id="clear-answers">Clear all answers</button>
        <p class="hint" id="clear-hint">Removes every student&rsquo;s answers so you can start fresh. The questions stay.</p>
      </div>
      <div class="danger-row">
        <button class="btn danger" type="button" id="reset-questions">Load the starting questions</button>
        <p class="hint" id="reset-hint">Replaces the questions with the set that comes with the site, real cases included. Answers to questions that stay are kept.</p>
      </div>
    </div>
  </section>
</main>

<div class="savebar" id="savebar" role="region" aria-label="Unsaved changes" hidden>
  <p class="savebar-text" id="savebar-text">Unsaved changes</p>
  <button class="btn quiet" type="button" id="discard">Discard</button>
  <button class="btn primary" type="button" id="save">Save changes</button>
</div>
<div class="toasts" id="toasts" aria-live="polite"></div>
<script type="application/json" id="boot">${htmlSafeJson(bootJson)}</script>`;
  // The QR encoder is the session bar's (public/_session/qr.js), served by this site.
  const scripts = `<script src="/_session/qr.js" id="qr-lib" async></script>
<script src="${asset(v, "trend.js")}"></script>
<script src="${asset(v, "instructor.js")}"></script>`;
  return base({ v, s, page: "instructor", title: `Instructor · ${s.title}`, bodyClass: "instructor", body, scripts });
}
