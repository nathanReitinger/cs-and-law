/* ------------------------------------------------------------------
   Instructor demo view.

   Same run engine the students use, pointed at one group's code. Edits
   here stay local unless the instructor deliberately pushes them back,
   so poking at a group's code on the projector never overwrites their work.
   ------------------------------------------------------------------ */

(function () {
  "use strict";

  var cfg = window.DEMO || {};
  var pullBtn = document.getElementById("pull");
  var pushBtn = document.getElementById("push");
  var jump = document.getElementById("jump");
  var staleEl = document.getElementById("stale");
  var editedEl = document.getElementById("edited");
  var watchingEl = document.getElementById("watching");

  // Hosted copy: answers that asking again will not change (this browser is
  // not the session's instructor, the group or the assignment is gone).
  var FINAL = [401, 403, 404, 409, 410];

  // Hosted copy: the server's own explanation of a refusal, if it gave one.
  async function reason(res) {
    try {
      var data = await res.json();
      if (data && data.error) return data.error;
    } catch (ignored) {}
    return "The server answered " + res.status + ".";
  }

  var loadedCode = document.getElementById("code").value;
  var loadedStamp = cfg.updatedAt;

  var runner = Runner.create({
    textarea: document.getElementById("code"),
    terminal: document.getElementById("terminal"),
    runButton: document.getElementById("run"),
    clearButton: document.getElementById("clear"),
    statusEl: document.getElementById("status"),
    readyMessage: "Press Run to show the class what this does.",
    onReady: function () { shell.greet(); }
  });

  // the projector wants bigger type than a laptop does
  var shell = Workspace(runner, { textStart: 7 });

  /* ---------------------------------------------------------------
     local edits vs. the group's saved copy
     --------------------------------------------------------------- */

  function dirty() {
    return runner.editor.getValue() !== loadedCode;
  }

  function refreshEdited() {
    editedEl.textContent = dirty() ? "your changes are not saved to the group" : "";
  }

  runner.editor.on("change", refreshEdited);

  async function pull(force) {
    if (!force && dirty()) {
      var ok = window.confirm(
        "You've changed this code here. Loading the group's latest version will " +
        "discard your changes. Continue?"
      );
      if (!ok) return;
    }
    try {
      var res = await fetch(cfg.groupUrl, { headers: { Accept: "application/json" } });
      if (FINAL.indexOf(res.status) >= 0) {
        runner.write("Could not reload this group: " + (await reason(res)) + "\n", "err");
        return;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      var data = await res.json();
      runner.setCode(data.code);
      loadedCode = data.code;
      loadedStamp = data.updated_at;
      staleEl.hidden = true;
      refreshEdited();
      runner.meta("Loaded the group's latest version, edited " + data.updated_human + ".");
    } catch (err) {
      runner.write("Could not reach the server to reload this group.\n", "err");
    }
  }

  /* A quiet copy of the group's shared document. Nothing is bound to the
     editor and no cursor is sent, so watching a group on the projector
     does not put a teacher's caret in their file. It exists only so that
     "send to group" lands in front of them straight away. (Hosted copy: a
     view with no assignment has no shared document, so it has none.) */
  var hasTask = cfg.taskId !== null && cfg.taskId !== undefined;
  // Hosted copy: a view with no assignment (the room has none) has no saved
  // code to reload and nowhere to save, so both buttons are off.
  if (!hasTask) {
    pullBtn.disabled = true;
    pushBtn.disabled = true;
    pullBtn.title = pushBtn.title =
      "This view has no assignment open, so there is no saved code to reload and nowhere to save.";
  }
  var shared = window.Collab && cfg.groupId && hasTask ? window.Collab.create({
    editor: runner.editor,
    detached: true,
    url: "/api/doc/" + cfg.groupId + "/" + cfg.taskId
  }) : null;

  pullBtn.addEventListener("click", function () { pull(false); });

  pushBtn.addEventListener("click", async function () {
    var code = runner.editor.getValue();
    if (!window.confirm("Replace " + cfg.groupName + "'s saved code with what's on screen?")) return;
    pushBtn.disabled = true;
    try {
      var res = await fetch(cfg.groupUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code })
      });
      if (res.status >= 400 && res.status < 500) {
        runner.write("Could not save to the group: " + (await reason(res)) + "\n", "err");
        return;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      var data = await res.json();
      loadedCode = code;
      loadedStamp = data.saved_at;
      staleEl.hidden = true;
      refreshEdited();
      if (shared && !shared.stopped()) {
        // put it straight into their editor, rather than waiting for a
        // reload that the shared document would have overwritten anyway
        shared.replaceAll(code);
        runner.meta("Sent to " + cfg.groupName + ". It is on their screen now.");
      } else {
        runner.meta("Saved to " + cfg.groupName + ". They'll see it when they reload.");
      }
    } catch (err) {
      runner.write("Could not save to the group.\n", "err");
    } finally {
      pushBtn.disabled = false;
    }
  });

  /* Watch for the group editing while it is up on the projector.
     Hosted copy:
     - One check at a time, every 5 seconds. After a failed check the next
       waits twice as long, up to a minute.
     - While nobody has used the page for 30 minutes, the session bar holds
       the check until someone is back. A hidden tab does not check, and
       checks as soon as it is shown.
     - An answer that checking again cannot change stops the checks and
       says why. A view with no assignment has nothing to check. */
  var WATCH_EVERY = 5000;
  var watchTimer = null;
  var watchBusy = false;
  var watchStopped = !hasTask;
  var watchFailures = 0;

  function scheduleWatch(ms) {
    clearTimeout(watchTimer);
    watchTimer = watchStopped ? null : setTimeout(watch, ms);
  }

  async function watch() {
    // A check asked for early (the tab was shown) replaces the one that was
    // waiting, so there is only ever one chain of checks.
    clearTimeout(watchTimer);
    watchTimer = null;
    if (watchStopped || watchBusy || document.hidden) return;
    watchBusy = true;
    var next = WATCH_EVERY;
    try {
      var res = await fetch(cfg.groupUrl, { headers: { Accept: "application/json" } });
      if (FINAL.indexOf(res.status) >= 0) {
        watchStopped = true;
        if (watchingEl) {
          watchingEl.textContent = "Stopped checking for their edits: " + (await reason(res));
          watchingEl.hidden = false;
        }
        return;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      var data = await res.json();
      watchFailures = 0;
      staleEl.hidden = data.updated_at === loadedStamp;
    } catch (ignored) {
      // quietly keep the current copy, and wait longer before the next check
      watchFailures += 1;
      next = Math.min(60000, WATCH_EVERY * Math.pow(2, watchFailures));
    } finally {
      watchBusy = false;
      if (!watchStopped) scheduleWatch(next);
    }
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) watch();
  });
  scheduleWatch(WATCH_EVERY);

  staleEl.addEventListener("click", function () { pull(false); });

  /* ---------------------------------------------------------------
     moving between groups
     --------------------------------------------------------------- */

  if (jump) {
    jump.addEventListener("change", function () {
      window.location.href = jump.value;
    });
  }

  /* Plain left/right step between groups whenever you aren't typing, which
     is most of the time while presenting. Alt+left/right works even with the
     cursor in the editor, for when you've been mid-edit. */
  function typing() {
    var el = document.activeElement;
    if (!el) return false;
    if (el.isContentEditable) return true;
    return el.tagName === "INPUT" || el.tagName === "TEXTAREA" ||
           el.tagName === "SELECT";
  }

  document.addEventListener("keydown", function (e) {
    if (e.ctrlKey || e.metaKey) return;
    if (!e.altKey && typing()) return;
    if (e.key === "ArrowLeft" && cfg.prevUrl) {
      e.preventDefault();
      window.location.href = cfg.prevUrl;
    }
    if (e.key === "ArrowRight" && cfg.nextUrl) {
      e.preventDefault();
      window.location.href = cfg.nextUrl;
    }
  });

  refreshEdited();
  runner.boot();
})();
