// The Flask app's Jinja templates (templates/*.html), as functions that return the same
// HTML. Every value from a student or an instructor goes through esc() or tojson().

import { esc, tojson, pyStr, stripNumber, humanize } from "./text.js";

const s = (n) => (n === 1 ? "" : "s");

// base.html
function base({ title, bodyClass = "", vendorCss = "", content = "", scripts = "" }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,500;12..96,700&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
  ${vendorCss}
  <link rel="stylesheet" href="/static/style.css">
</head>
<body class="${bodyClass}">
  ${content}
  ${scripts}
</body>
</html>`;
}

const CODEMIRROR_CSS = `<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.css">`;

// _editor_scripts.html
const EDITOR_SCRIPTS = `<script src="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/python/python.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/edit/matchbrackets.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/edit/closebrackets.min.js"></script>
<script src="https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js"></script>
<script src="/static/runner.js"></script>
<script src="/static/textsize.js"></script>
<script src="/static/confetti.js"></script>
<script src="/static/yjs-bundle.js"></script>
<script src="/static/collab.js"></script>
<script src="/static/workspace.js"></script>`;

// --- index.html ----------------------------------------------------------------------------

export function indexPage({ current, names, error }) {
  const rejoin = names.length
    ? `
      <form class="rejoin" method="post" action="/">
        <label class="rejoin-label" for="existing">Been here before? Pick your group back up.</label>
        <div class="rejoin-row">
          <select id="existing" name="existing" required>
            <option value="" selected disabled>choose your group</option>
            ${names.map((name) => `
              <option value="${esc(name)}">${esc(name)}</option>`).join("")}
          </select>
          <button class="btn btn-quiet" type="submit">Rejoin</button>
        </div>
        <p class="rejoin-note">
          Every group in the room is in this list. Please only open your own.
        </p>
      </form>`
    : "";

  return base({
    title: "Name your group — Python Lab",
    bodyClass: "entry",
    content: `
<main class="entry-main">

  <div class="entry-left">
    <div class="tag">
      <div class="tag-band">
        <span class="tag-band-text">this group is called</span>
        <span class="tag-pin" aria-hidden="true"></span>
      </div>

      <form class="tag-body" method="post" action="/" autocomplete="off">
        <label class="visually-hidden" for="group_name">Group name</label>
        <input
          id="group_name"
          name="group_name"
          class="tag-input"
          type="text"
          maxlength="40"
          placeholder="The Semicolons"
          value="${esc(current || "")}"
          spellcheck="false"
          autofocus
          required>
        ${error ? `<p class="tag-error">${esc(error)}</p>` : ""}
        <button class="tag-go" type="submit">Open the lab</button>
      </form>
    </div>
${rejoin}
  </div>

  <aside class="entry-note">
    <h1>Python Lab</h1>
    <p>
      Pick a name and you get a workspace. Write Python, press Run, read the
      output in the terminal underneath, and poke around in the shell beside it.
    </p>
    <p>
      Everyone who types the same name lands in the same workspace, so your
      teammates can pick up where you left off. Your code saves as you type,
      and your browser remembers the group next time.
    </p>
    <p class="entry-instructor">
      <a class="btn btn-quiet" href="/instructor/login">Instructor</a>
    </p>
  </aside>

</main>`,
    scripts: `
<script>
  // Remember the last group this browser used, so the dropdown opens on it.
  (function () {
    var picker = document.getElementById("existing");
    if (!picker) return;
    try {
      var last = localStorage.getItem("lab.group");
      if (!last) return;
      for (var i = 0; i < picker.options.length; i++) {
        if (picker.options[i].value === last) {
          picker.selectedIndex = i;
          return;
        }
      }
    } catch (ignored) { /* private browsing, never mind */ }
  })();
</script>`,
  });
}

// --- the instructions pane, shared by lab.html and demo.html --------------------------------

function blocksHtml(blocks) {
  if (!blocks.length) return "";
  const body = blocks.slice(1).map((b) => {
    if (b.kind === "code") return `<pre class="task-code">${esc(b.body)}</pre>`;
    if (b.kind === "hint") {
      const inner = b.body.map((sub) => (sub.kind === "code" ? `<pre class="task-code">${esc(sub.body)}</pre>` : `<p>${esc(sub.body)}</p>`)).join("");
      return `<details class="hint"><summary>${esc(b.title)}</summary><div class="hint-body">${inner}</div></details>`;
    }
    if (b.kind === "list") {
      const tag = b.ordered ? "ol" : "ul";
      return `<${tag} class="task-list-items">${b.body.map((item) => `<li>${esc(item)}</li>`).join("")}</${tag}>`;
    }
    return `<p>${esc(b.body)}</p>`;
  });
  return `
        <p class="task-sub">${esc(pyStr(blocks[0].body))}</p>
        <div class="task-body">
          ${body.join("\n            ")}
        </div>`;
}

const WORKSPACE = `
      <section class="pane pane-editor">
        <textarea id="code">\u0000</textarea>
      </section>

      <div class="grip" id="grip" role="separator" aria-orientation="horizontal" tabindex="0"
           aria-label="Resize the editor and output"></div>

      <section class="pane pane-term">
        <div class="pane-head">
          <span class="pane-head-name">Output</span>
          <span class="pane-actions">
            <button id="copy-term" class="pane-btn" type="button">Copy</button>
            <button id="clear" class="pane-btn" type="button">Clear</button>
          </span>
        </div>
        <pre id="terminal" class="terminal" aria-live="polite" aria-label="Program output"></pre>
      </section>
    </div>

    <div class="vgrip" id="vgrip" role="separator" aria-orientation="vertical" tabindex="0"
         aria-label="Resize the shell"></div>

    <aside class="pane pane-shell" id="shellpane">
      <div class="pane-head">
        <span class="pane-head-name">Shell</span>
        <span class="pane-actions">
          <button id="copy-shell" class="pane-btn" type="button">Copy</button>
          <button id="shell-clear" class="pane-btn" type="button">Clear</button>
        </span>
      </div>
      <pre id="shell-out" class="terminal" aria-live="polite" aria-label="Shell output"></pre>
      <div class="shell-row">
        <span class="shell-caret" aria-hidden="true">&gt;</span>
        <label class="visually-hidden" for="shell-input">Shell command</label>
        <input id="shell-input" class="shell-input" type="text" spellcheck="false"
               autocomplete="off" placeholder="ls, pip install pandas, help">
      </div>
    </aside>
  </main>
</div>`;

function workspaceHtml(code) {
  // split, not replace(), so nothing in the code is read as a replacement pattern
  const [before, after] = WORKSPACE.split("\u0000");
  return before + esc(code) + after;
}

const TEXT_SIZE = `<span class="textsize" role="group" aria-label="Text size">
      <button id="text-smaller" type="button" aria-label="Smaller text">A</button>
      <span id="text-size" class="textsize-readout">100%</span>
      <button id="text-bigger" type="button" aria-label="Bigger text">A</button>
    </span>`;

// --- lab.html --------------------------------------------------------------------------------

export function labPage({ room, group, code, task, taskId, tasks, nextTask, blocks }) {
  const tabs = tasks.length
    ? `
<nav class="tabs" aria-label="Assignments">
  ${tasks.map((t, i) => `
    <a class="tab ${t.id === taskId ? "is-current" : ""}"
       href="/lab/${t.id}" data-tab="1"
       ${t.id === taskId ? `aria-current="page"` : ""}>
      <span class="tab-n">${i + 1}</span>
      <span class="tab-t">${esc(stripNumber(t.title))}</span>
    </a>`).join("")}
</nav>`
    : "";

  const taskPane = task
    ? `
    <section class="task" id="task">
      <div class="task-head">
        <span class="task-label">assignment</span>
        <span class="task-title">${esc(stripNumber(task.title))}</span>
      </div>${blocksHtml(blocks)}
      ${task.starter_code.trim() ? `
        <div class="task-actions">
          <button id="load-starter" class="btn btn-quiet" type="button">Start this one over</button>
        </div>` : ""}
    </section>

    <div class="task-grip" id="task-grip" role="separator" aria-orientation="horizontal"
         tabindex="0" aria-label="Resize the instructions"></div>`
    : "";

  return base({
    title: `${esc(group)} — Python Lab`,
    bodyClass: "lab",
    vendorCss: CODEMIRROR_CSS,
    content: `
<header class="bar">
  <div class="bar-left">
    <span class="chip">
      <span class="chip-band">group</span>
      <span class="chip-name">${esc(group)}</span>
    </span>
    <span id="save-state" class="save-state" data-state="saved">saved</span>
    <span class="here" id="here" hidden></span>
  </div>

  <div class="bar-right">
    <span id="status" class="status">starting Python</span>
    ${TEXT_SIZE}
    ${task ? `<button id="task-toggle" class="btn btn-quiet" type="button" aria-pressed="true">Hide instructions</button>` : ""}
    <button id="shell-toggle" class="btn btn-quiet" type="button" aria-pressed="false">Shell</button>
    <button id="run" class="btn btn-run btn-go" type="button" disabled>Run</button>
    <form method="post" action="/leave">
      <button class="btn btn-quiet" type="submit">Switch group</button>
    </form>
  </div>
</header>
<p class="lab-note" id="lab-note" role="alert" hidden></p>
<div class="lab-note lab-restore" id="restore" hidden>
  <span id="restore-text"></span>
  <button id="restore-yes" class="note-btn" type="button">Put it back</button>
  <button id="restore-no" class="note-btn" type="button">Discard it</button>
</div>
${tabs}

<div class="below" id="below">${taskPane}

  <main class="workspace" id="workspace">
    <div class="stack" id="stack">${workspaceHtml(code)}

<div class="solved" id="solved" hidden>
  <p class="solved-text" id="solved-text">Nice work.</p>
  ${nextTask ? `<a class="btn btn-go" href="/lab/${nextTask.id}">
      Next: ${esc(stripNumber(nextTask.title))}
    </a>` : `<span class="solved-text">That was the last one.</span>`}
  <button class="solved-close" id="solved-close" type="button" aria-label="Dismiss">&times;</button>
</div>`,
    scripts: `
  ${EDITOR_SCRIPTS}
  <script>
    window.LAB = {
      room: ${tojson(room)},
      group: ${tojson(group)},
      saveUrl: ${tojson("/api/save")},
      taskId: ${tojson(taskId)},
      starter: ${tojson(task ? task.starter_code : "")},
      nextTitle: ${tojson(nextTask ? nextTask.title : null)}
    };
  </script>
  <script src="/static/lab.js"></script>`,
  });
}

// --- instructor.html --------------------------------------------------------------------------

function groupCard(g) {
  const dots = g.progress.length
    ? `
                <span class="dots" title="which assignments they have touched">
                  ${g.progress.map((step) => `
                    <a class="dot ${step.started ? "is-done" : ""}${step.current ? " is-here" : ""}"
                       href="${esc(step.url)}" title="${esc(step.title)}">${step.n}</a>`).join("")}
                </span>`
    : "";
  return `
              <li class="group-card" data-id="${g.id}" data-updated="${esc(g.updated_at)}">
                <a class="group-open" href="${esc(g.url)}">
                  <span class="chip">
                    <span class="chip-band">group</span>
                    <span class="chip-name">${esc(g.name)}</span>
                  </span>
                  <span class="group-facts">${g.started ? `${g.lines} line${s(g.lines)}, edited ${esc(g.updated_human)}` : "hasn't started yet"}</span>
                </a>${dots}
                ${g.preview ? `<pre class="group-preview">${esc(g.preview)}</pre>` : ""}
                <a class="btn btn-run group-run" href="${esc(g.url)}">Open and run</a>
              </li>`;
}

export function rosterPage({ sections, groupCount, taskCount, pollMs, isPublic }) {
  const note = isPublic
    ? `
  <p class="field-hint" style="margin:-8px 0 22px">This is the public copy, shared by everyone who opens the lab and emptied every day, so these instructor pages are open to anyone.</p>
`
    : "";
  return base({
    title: "Groups — Python Lab",
    bodyClass: "entry",
    content: `
<main class="roster-page">

  <header class="roster-head">
    <div>
      <h1>The room</h1>
      <p class="roster-meta">
        <span id="count">${groupCount} group${s(groupCount)}</span>
        <span>${taskCount} task${s(taskCount)}</span>
        <span id="pulse" class="pulse">updating live</span>
      </p>
    </div>
    <div class="roster-actions">
      <a class="btn btn-quiet" href="/instructor/tasks">Tasks</a>
    </div>
  </header>
${note}
  <p id="empty" class="empty" ${groupCount ? "hidden" : ""}>
    No groups yet. Share the link and they'll appear here as students name themselves.
  </p>

  <div id="roster">
    ${sections.map((section) => `
      <section class="tasksection" data-task="${section.id === null ? "none" : section.id}">
        <div class="tasksection-head">
          <h2 class="tasksection-title">${esc(section.title)}</h2>
          <span class="tasksection-count">
            ${section.groups.length} group${s(section.groups.length)}
          </span>
          ${section.url ? `<a class="tasksection-edit" href="${esc(section.url)}">Edit task</a>` : ""}
        </div>
        ${section.groups.length ? `
          <ul class="roster">${section.groups.map(groupCard).join("")}
          </ul>` : `<p class="tasksection-empty">Nobody on this one.</p>`}
      </section>`).join("")}
  </div>

</main>`,
    scripts: `
  <script>
    window.ROSTER = {
      groupsUrl: ${tojson("/api/instructor/groups")},
      pollMs: ${tojson(pollMs)}
    };
  </script>
  <script src="/static/roster.js"></script>`,
  });
}

// --- demo.html ---------------------------------------------------------------------------------

export function demoPage(v) {
  const { group, code, task, taskId, tasks, blocks, viewingTheirPage, sections, position, total, prevRow, nextRow, prevUrl, nextUrl, groupUrl } = v;

  const jump = total > 1
    ? `
      <label class="visually-hidden" for="jump">Jump to a group</label>
      <select id="jump" class="jump">
        ${sections.filter(([, members]) => members.length).map(([t, members]) => `
            <optgroup label="${esc(t ? t.title : "No task assigned")}">
              ${members.map((g) => `
                <option value="/instructor/group/${g.id}"
                        ${g.id === group.id ? "selected" : ""}>${esc(g.name)}</option>`).join("")}
            </optgroup>`).join("")}
      </select>
      <span class="counter">${position + 1} of ${total}</span>`
    : "";

  const tabs = tasks.length
    ? `
<nav class="tabs tabs-demo" aria-label="Their assignments">
  ${tasks.map((t, i) => `
    <a class="tab ${t.id === taskId ? "is-current" : ""}"
       href="/instructor/group/${group.id}/${t.id}">
      <span class="tab-n">${i + 1}</span>
      <span class="tab-t">${esc(stripNumber(t.title))}</span>
    </a>`).join("")}
  ${viewingTheirPage ? "" : `<span class="tab-note">they have another one open</span>`}
</nav>`
    : "";

  const taskPane = task
    ? `
    <section class="task" id="task">
      <div class="task-head">
        <span class="task-label">assignment</span>
        <span class="task-title">${esc(task.title)}</span>
      </div>${blocksHtml(blocks)}
      <div class="task-actions">
        <a class="btn btn-quiet" href="/instructor/tasks/${task.id}">Edit this assignment</a>
      </div>
    </section>

    <div class="task-grip" id="task-grip" role="separator" aria-orientation="horizontal"
         tabindex="0" aria-label="Resize the instructions"></div>`
    : "";

  return base({
    title: `${esc(group.name)} — instructor view`,
    bodyClass: "lab demo",
    vendorCss: CODEMIRROR_CSS,
    content: `
<header class="bar">
  <div class="bar-left">
    <a class="btn btn-quiet" href="/instructor">All groups</a>

    <span class="stepper">
      ${prevRow ? `<a class="btn btn-step" href="/instructor/group/${prevRow.id}"
           title="${esc(prevRow.name)} — left arrow, or Alt+left while typing">
          &#8592; Previous
        </a>` : ""}

      <span class="chip">
        <span class="chip-band">group</span>
        <span class="chip-name">${esc(group.name)}</span>
      </span>

      ${nextRow ? `<a class="btn btn-step" href="/instructor/group/${nextRow.id}"
           title="${esc(nextRow.name)} — right arrow, or Alt+right while typing">
          Next &#8594;
        </a>` : ""}
    </span>
${jump}
  </div>

  <div class="bar-right">
    <span id="status" class="status">starting Python</span>
    ${TEXT_SIZE}
    ${task ? `<button id="task-toggle" class="btn btn-quiet" type="button" aria-pressed="true">Hide instructions</button>` : ""}
    <button id="shell-toggle" class="btn btn-quiet" type="button" aria-pressed="false">Shell</button>
    <button id="run" class="btn btn-run btn-go" type="button" disabled>Run</button>
  </div>
</header>

<div class="subbar">
  <form class="taskpick" method="post" action="/instructor/group/${group.id}/task">
    <label for="task_id">Task</label>
    <select id="task_id" name="task_id" onchange="this.form.submit()">
      <option value="" ${task ? "" : "selected"}>no task</option>
      ${tasks.map((t) => `
        <option value="${t.id}" ${task && t.id === task.id ? "selected" : ""}>
          ${esc(t.title)}
        </option>`).join("")}
    </select>
    <noscript><button class="btn btn-quiet" type="submit">Move</button></noscript>
  </form>

  <span class="subbar-note">
    Their code, running here. Edits stay on this screen unless you save them back.
  </span>
  <span id="edited" class="subbar-edited"></span>
  <button id="stale" class="subbar-stale" type="button" hidden>
    They've edited since you opened this. Load their latest
  </button>
  <span id="watching" class="subbar-stopped" role="status" hidden></span>
  <button id="pull" class="btn btn-quiet" type="button">Reload their code</button>
  <button id="push" class="btn btn-quiet" type="button">Save to group</button>
</div>
${tabs}

<div class="below" id="below">${taskPane}

  <main class="workspace" id="workspace">
  <div class="stack" id="stack">${workspaceHtml(code)}`,
    scripts: `
  ${EDITOR_SCRIPTS}
  <script>
    window.DEMO = {
      groupName: ${tojson(group.name)},
      groupUrl: ${tojson(groupUrl)},
      groupId: ${tojson(group.id)},
      taskId: ${tojson(taskId)},
      updatedAt: ${tojson(group.updated_at)},
      prevUrl: ${tojson(prevUrl)},
      nextUrl: ${tojson(nextUrl)}
    };
  </script>
  <script src="/static/demo.js"></script>`,
  });
}

// --- tasks.html --------------------------------------------------------------------------------

export function tasksPage({ tasks, groupCount }) {
  const list = tasks.length
    ? `
    <ul class="task-list">
      ${tasks.map((t) => `
        <li class="task-row">
          <a href="/instructor/tasks/${t.id}">
            <span class="task-row-name">${esc(t.title)}</span><br>
            <span class="task-row-meta">
              ${t.groups ? `on ${t.groups} group${s(t.groups)}` : "not handed out"}
              · edited ${esc(humanize(t.updated_at))}
            </span>
          </a>
          <a class="btn btn-quiet" href="/instructor/tasks/${t.id}"
             style="text-decoration:none">Open</a>
        </li>`).join("")}
    </ul>`
    : `
    <p class="empty">
      Nothing written yet. A task gives every group the same instructions and the
      same starting code, so nobody spends the first ten minutes typing boilerplate.
    </p>`;

  return base({
    title: "Tasks — Python Lab",
    bodyClass: "entry",
    content: `
<main class="task-page">
  <h1>Tasks</h1>
  <p class="crumbs">
    <a href="/instructor">Groups</a>
    <span>${groupCount} group${s(groupCount)} in the room</span>
  </p>

  <p class="field-hint">
    A task is the assignment plus the code students start from. Write the
    starter half-finished and they fill in the rest.
  </p>

  <div class="form-actions" style="margin-bottom: 26px;">
    <a class="btn btn-run" href="/instructor/tasks/new" style="text-decoration:none">Write a task</a>
    ${tasks.length ? `<form method="post" action="/instructor/tasks/unassign">
        <button class="btn btn-quiet" type="submit">Clear the assignment from every group</button>
      </form>` : ""}
  </div>
${list}
</main>`,
  });
}

// --- task_edit.html ------------------------------------------------------------------------------

// Jinja's |int filter: a whole number, or 0.
function jinjaInt(value) {
  const text = String(value ?? "").trim();
  if (/^[+-]?\d+(_\d+)*$/.test(text)) return Number.parseInt(text.replace(/_/g, ""), 10);
  const f = Number(text);
  return Number.isFinite(f) ? Math.trunc(f) : 0;
}

export function taskEditPage({ task, groupCount, assigned = 0, args, error = "" }) {
  const hasId = Boolean(task && task.id);
  let notice = "";
  if (args.get("assigned")) {
    const filled = args.get("filled");
    notice = `
    <p class="notice">
      Handed out to ${groupCount} group${s(groupCount)}.
      ${jinjaInt(filled) ? `${esc(filled ?? "None")} answers reset to the starter.` : ""}
      Students see it on their next reload.
    </p>`;
  }

  const assign = hasId
    ? `
    <section class="assign">
      <h2>Hand it to the class</h2>
      <p>
        Switches every group's tab to this assignment. Their work on the other
        assignments is untouched either way; the second option throws away what
        they have written on <em>this</em> one, so pick it before they start.
      </p>
      <form method="post" action="/instructor/tasks/${task.id}/assign" class="form-actions">
        <label class="visually-hidden" for="mode">What to do with their code</label>
        <select name="mode" id="mode">
          <option value="move" selected>Open this assignment for everyone, keep their work</option>
          <option value="reset">Open it and wipe their answers back to the starter</option>
        </select>
        <button class="btn btn-run" type="submit">
          Hand out to ${groupCount} group${s(groupCount)}
        </button>
      </form>
      ${assigned ? `<p style="margin:14px 0 0; color: var(--muted); font-size:.9rem">
          ${assigned} group${s(assigned)} currently on this task.
        </p>` : ""}
    </section>

    <div class="form-actions" style="margin-top:22px">
      <form method="post" action="/instructor/tasks/${task.id}/delete"
            onsubmit="return confirm('Delete this task? Groups keep their code, they just lose the instructions.')">
        <button class="btn danger" type="submit">Delete task</button>
      </form>
    </div>`
    : "";

  return base({
    title: `${esc(task && task.title ? task.title : "New task")} — Python Lab`,
    bodyClass: "entry",
    content: `
<main class="task-page">
  <h1>${hasId ? "Edit task" : "Write a task"}</h1>
  <p class="crumbs">
    <a href="/instructor">Groups</a>
    <a href="/instructor/tasks">Tasks</a>
  </p>
${notice}
  ${error ? `<p class="tag-error" style="margin-bottom:18px">${esc(error)}</p>` : ""}

  <form method="post"
        action="${hasId ? `/instructor/tasks/${task.id}` : "/instructor/tasks"}">

    <label class="field">
      <span class="field-label">Title</span>
      <span class="field-hint">What students see at the top of their screen.</span>
      <input type="text" name="title" maxlength="120" required
             value="${esc(task ? task.title : "")}"
             placeholder="Fahrenheit to Celsius">
    </label>

    <label class="field">
      <span class="field-label">Instructions</span>
      <span class="field-hint">
        Plain text, line breaks kept. This sits above their editor, collapsible,
        so it can be as long as it needs to be.
      </span>
      <textarea name="instructions" rows="8"
                placeholder="Finish the convert() function so it turns Fahrenheit into Celsius.&#10;&#10;Check your work: 212 should give 100.0, and -40 should give -40.0.">${esc(task ? task.instructions : "")}</textarea>
    </label>

    <label class="field">
      <span class="field-label">Starter code</span>
      <span class="field-hint">
        What lands in their editor. Leave the interesting part unfinished and
        keep the scaffolding, so they start on the actual problem.
      </span>
      <textarea name="starter_code" rows="16" class="code" spellcheck="false"
                placeholder="def convert(fahrenheit):&#10;    # your code here&#10;    pass&#10;&#10;print(convert(212))">${esc(task ? task.starter_code : "")}</textarea>
    </label>

    <div class="form-actions">
      <button class="btn btn-run" type="submit">Save task</button>
      <a class="btn btn-quiet" href="/instructor/tasks" style="text-decoration:none">Back to tasks</a>
      <button class="btn btn-quiet" type="button" id="example">Fill in an example</button>
    </div>
  </form>
${assign}
</main>`,
    scripts: `
<script>
  document.getElementById("example").addEventListener("click", function () {
    var form = document.forms[0];
    if (form.title.value || form.instructions.value || form.starter_code.value) {
      if (!confirm("Overwrite what's in the form with an example?")) return;
    }
    form.title.value = "Fahrenheit to Celsius";
    form.instructions.value =
      "Finish the convert() function so it turns Fahrenheit into Celsius.\\n\\n" +
      "The formula is (F - 32) * 5 / 9.\\n\\n" +
      "Check your work: 212 should print 100.0, and -40 should print -40.0.\\n" +
      "When those both work, add a loop that converts every value in readings.";
    form.starter_code.value =
      "readings = [212, 98.6, 32, -40]\\n\\n\\n" +
      "def convert(fahrenheit):\\n" +
      "    # your code here\\n" +
      "    pass\\n\\n\\n" +
      "print(convert(212))\\n" +
      "print(convert(-40))\\n";
    form.title.focus();
  });
</script>`,
  });
}

// --- new for the hosted copy: an instructor page opened by someone else in a class session ------

export function notInstructorPage() {
  return base({
    title: "Instructor — Python Lab",
    bodyClass: "entry",
    content: `
<main class="gate-main">
  <div class="gate">
    <h1>Instructor</h1>
    <p>The instructor view of this class session belongs to whoever started the session.</p>
    <p>To get an instructor view of your own, start a class session. It is a private copy of the lab with its own link for students.</p>
    <a class="btn btn-run" href="/session/new" style="text-decoration:none">Start a class session</a>
    <p class="gate-foot"><a href="/">Back to the student page</a></p>
  </div>
</main>`,
  });
}

// --- Flask's own error pages ---------------------------------------------------------------------

export const NOT_FOUND = `<!doctype html>
<html lang=en>
<title>404 Not Found</title>
<h1>Not Found</h1>
<p>The requested URL was not found on the server. If you entered the URL manually please check your spelling and try again.</p>
`;

export const METHOD_NOT_ALLOWED = `<!doctype html>
<html lang=en>
<title>405 Method Not Allowed</title>
<h1>Method Not Allowed</h1>
<p>The method is not allowed for the requested URL.</p>
`;
