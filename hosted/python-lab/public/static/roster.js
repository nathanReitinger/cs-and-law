/* ------------------------------------------------------------------
   Instructor roster. Polls for changes so new groups and fresh edits
   appear without a reload, laid out task by task. (Hosted copy: see the
   notes above poll() for how it saves requests.)
   ------------------------------------------------------------------ */

(function () {
  "use strict";

  var cfg = window.ROSTER || {};
  var root = document.getElementById("roster");
  var countEl = document.getElementById("count");
  var pulseEl = document.getElementById("pulse");
  var emptyEl = document.getElementById("empty");

  var seen = {};            // group id -> updated_at, so only real changes flash
  var lastSignature = null; // skip the rebuild when nothing moved

  document.querySelectorAll(".group-card").forEach(function (card) {
    seen[card.dataset.id] = card.dataset.updated;
  });

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function plural(n, word) {
    return n + " " + word + (n === 1 ? "" : "s");
  }

  function card(group, isFresh) {
    var li = el("li", "group-card" + (isFresh ? " is-fresh" : ""));
    li.dataset.id = group.id;
    li.dataset.updated = group.updated_at;

    var link = el("a", "group-open");
    link.href = group.url;

    var chip = el("span", "chip");
    chip.appendChild(el("span", "chip-band", "group"));
    chip.appendChild(el("span", "chip-name", group.name));
    link.appendChild(chip);

    link.appendChild(el("span", "group-facts", group.started
      ? plural(group.lines, "line") + ", edited " + group.updated_human
      : "hasn't started yet"));
    li.appendChild(link);

    if (group.progress && group.progress.length) {
      var dots = el("span", "dots");
      dots.title = "which assignments they have touched";
      group.progress.forEach(function (step) {
        var dot = el("a", "dot" + (step.started ? " is-done" : "") +
                          (step.current ? " is-here" : ""), String(step.n));
        dot.href = step.url;
        dot.title = step.title;
        dots.appendChild(dot);
      });
      li.appendChild(dots);
    }

    if (group.preview) li.appendChild(el("pre", "group-preview", group.preview));

    var open = el("a", "btn btn-run group-run", "Open and run");
    open.href = group.url;
    li.appendChild(open);
    return li;
  }

  function section(data) {
    var wrap = el("section", "tasksection");
    wrap.dataset.task = data.id === null ? "none" : data.id;

    var head = el("div", "tasksection-head");
    head.appendChild(el("h2", "tasksection-title", data.title));
    head.appendChild(el("span", "tasksection-count", plural(data.groups.length, "group")));
    if (data.url) {
      var edit = el("a", "tasksection-edit", "Edit task");
      edit.href = data.url;
      head.appendChild(edit);
    }
    wrap.appendChild(head);

    if (!data.groups.length) {
      wrap.appendChild(el("p", "tasksection-empty", "Nobody on this one."));
      return wrap;
    }

    var list = el("ul", "roster");
    data.groups.forEach(function (group) {
      var known = Object.prototype.hasOwnProperty.call(seen, group.id);
      var moved = !known || seen[group.id] !== group.updated_at;
      list.appendChild(card(group, moved));
      seen[group.id] = group.updated_at;
    });
    wrap.appendChild(list);
    return wrap;
  }

  function signature(sections) {
    return sections.map(function (s) {
      return s.id + ":" + s.title + ":" + s.groups.map(function (g) {
        return g.id + "@" + g.updated_at + "@" + g.updated_human + "@" +
               g.progress.map(function (p) { return (p.started ? 1 : 0) + (p.current ? "c" : ""); }).join("");
      }).join(",");
    }).join("|");
  }

  function render(sections, groupCount) {
    // Rebuilding every few seconds would flicker and swallow clicks, so only
    // touch the DOM when something actually moved.
    var sig = signature(sections);
    if (sig === lastSignature) return;
    lastSignature = sig;

    countEl.textContent = plural(groupCount, "group");
    emptyEl.hidden = groupCount > 0;

    var fragment = document.createDocumentFragment();
    sections.forEach(function (data) { fragment.appendChild(section(data)); });
    root.replaceChildren(fragment);
  }

  /* Hosted copy: every request counts against a daily quota.
     - One refresh at a time. While nobody has used the page for 30 minutes
       (or it has been hidden for 2), the session bar holds the refresh
       until someone is back, so a forgotten tab sends nothing.
     - An answer that refreshing again cannot change (this browser is not
       the session's instructor, or the list is not there) stops the
       refreshes and says why.
     - After a failed refresh, the next waits twice as long, up to a minute. */
  var EVERY = cfg.pollMs || 4000;
  var FINAL = [401, 403, 404, 409, 410];
  var session = window.cslSession || null;
  var timer = null;
  var busy = false;
  var stopped = false;
  var failures = 0;

  function pulse(text, state) {
    pulseEl.textContent = text;
    pulseEl.setAttribute("data-state", state);
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = stopped ? null : setTimeout(poll, ms);
  }

  function stop(status, problem) {
    stopped = true;
    clearTimeout(timer);
    var why = status === 403
      ? "this browser is not this session's instructor any more. Open the instructor link to see the groups again."
      : (problem && problem.error) || "the server answered " + status + ". Reload the page to try again.";
    pulse("not updating: " + why, "stopped");
  }

  async function poll() {
    // A refresh asked for early (the tab was shown) replaces the one that
    // was waiting, so there is only ever one chain of refreshes.
    clearTimeout(timer);
    timer = null;
    if (stopped || busy || document.hidden) return;   // visibilitychange starts it again
    busy = true;
    if (session && session.idle()) pulse("paused after 30 minutes without activity", "paused");
    var next = EVERY;
    try {
      var res = await fetch(cfg.groupsUrl, { headers: { Accept: "application/json" } });
      if (FINAL.indexOf(res.status) >= 0) {
        var problem = null;
        try { problem = await res.json(); } catch (ignored) {}
        stop(res.status, problem);
        return;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      var data = await res.json();
      render(data.sections || [], data.group_count || 0);
      failures = 0;
      pulse("updating live", "live");
    } catch (err) {
      failures += 1;
      next = Math.min(60000, EVERY * Math.pow(2, failures));
      pulse("not updating, check the connection", "off");
    } finally {
      busy = false;
      if (!stopped) schedule(next);
    }
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) poll();
  });
  poll();
})();
