# Group Python lab (hosted)

The Group Python lab from lecture 6 (machine learning), running as a Cloudflare Worker at
<https://python-lab.nathan-reitinger.workers.dev>.

Students name their group and get a Python editor with a Run button, an output panel, and a shell.
Everyone who types the same group name shares one editor, and each page shows what the others type
without a reload. Python runs in each visitor's browser (Pyodide, loaded from jsDelivr); the server
never runs code. The instructor's pages at `/instructor` list every group by assignment, open and
run any group's code, save code back to a group, and write and hand out the assignments. The four
starting assignments (Hello, Hardcoded, Variables, ML) and their checks are the class version's.

The pages, the wording, the look, and the browser scripts are the class version's: a Flask app,
`week6/code-env/ML-basics-groupCoding/` in the course folder.

## Public copy and class sessions

Everyone who opens the site starts in the **public copy**: one shared lab that anyone can use. It is
emptied every day at 09:00 UTC (groups, code, and edited assignments go back to the four starting
assignments).

Anyone can start a **class session** from the bar at the bottom left of every page. A class session
is a private copy of the lab for one class, with a five-character code. Students join at
`/join/<code>` or by scanning the QR code in the bar. A class session is deleted a year after it
was last used, or when its instructor presses **Delete this session** in the bar. That button asks
first, then deletes the session's groups, code, and assignments at once and returns the
instructor's browser to the public copy. The sessions come from `../_shared/rooms.js`, which the
course's other hosted apps share.

**Idle pages.** A page that nobody has used for 30 minutes (no key press, click, touch, mouse-wheel
scroll, mouse movement, or switching to the window) sends nothing: the lab page stops checking in
and does not retry failed saves, and the instructor's roster and view of a group stop refreshing.
The lab page and the roster say "paused after 30 minutes without activity"; on the roster and the
view of a group, the bar also says "Paused after 30 minutes without activity. Move the mouse, touch
the screen, or press a key to continue." while it holds back a refresh. Everything starts again as
soon as someone moves the mouse, touches the screen, presses a key, or switches to the window. A
hidden tab also stops checking in, refreshing, and retrying, and catches up when it is shown.

**Out-of-date pages.** If the public copy is emptied, the class session is deleted, or the browser
joins or leaves a class session in another tab after a page was opened, the page's next request is
refused and the bar says "This page is out of date." with the reason and a **Reload** button. The
page then sends nothing more, so an old page cannot put its code into the new copy. The editor keeps
its text, so it can be copied before reloading. If the page is out of date because the public copy
was emptied, the lab page also keeps that text in the browser when it is closed and offers it back
on that group's page for that assignment once the group has joined again. After the browser moved
to another room, the old room still has what was saved, and the page keeps only typing the server
had not confirmed, as any page does (see **A copy in the browser** below). A deleted class session
has no page to offer it on, so copy the code before reloading.

**Who sees the instructor view.** There is no password. In a class session, the person who started
it is its instructor, on the device they started it on; the bar's **Copy instructor link** opens the
session as its instructor on another device. Anyone else who opens an instructor page in a class
session gets a short page saying the instructor view belongs to whoever started the session, with a
link to start their own. In the public copy, anyone can open the instructor pages, since that copy
is shared and emptied every day; a line on the roster says so.

## How it differs from the class version

Hosting:

- **Cloudflare instead of Flask, a `lab.db` file, and an ngrok tunnel.** `src/room.js` serves the
  routes of `app.py`, `src/pages.js` holds the Jinja templates as functions that produce the same
  HTML (with the additions listed below), `src/text.js` has `app.py`'s helpers, and `src/docs.js`
  is `collab.py`. Each room (the public copy, and each class session) is a Durable Object with its
  own SQLite database. The room reads its tables once when it starts and keeps everything in
  memory. A new group, a task written, edited, deleted, or handed out, an autosave, and a
  live-editing request that carries typing are written to SQLite before the answer goes back, so a
  restart loses nothing a page was told was saved. If an autosave or a live edit cannot be written,
  the page gets a 503 and tries again. An autosave of the code that is already saved writes nothing.
  A group switching assignments and the time of its last edit are written in one batch at most
  every 5 seconds. The tunnel, the start-up banner, the port check, `start.command`, and
  `requirements.txt` are gone.
- **The starting assignments** in `src/starters/` (the class version's `starters/`, unchanged) are
  loaded once, when a room is created, and in the public copy again after each daily reset. The
  class version loaded them whenever the task list was empty when the app started.
- **Class sessions and the session bar** (above). The worker adds the bar's script to every page.
- **No instructor password.** The sign-in page, `INSTRUCTOR_PASSWORD`, `SECRET_KEY`, and the
  **Sign out** button on the roster are gone. `/instructor/login` redirects to the instructor
  address in its `next` value, or to `/instructor`, and `POST /instructor/logout` redirects to the
  student page. In a class session, anyone but the instructor gets the page described above on
  every `/instructor` page, and a 403 with "The instructor view belongs to whoever started this
  session." from every instructor API (the class version's 403 said "Instructor session expired.").
- **One line on the roster in the public copy**, under the heading: "This is the public copy, shared
  by everyone who opens the lab and emptied every day, so these instructor pages are open to
  anyone."
- **The group cookie.** The class version kept the group in Flask's signed session cookie. Here it
  is a cookie per room, `group_public` in the public copy and `group_<code>` in a class session,
  holding the group's name for a year, `Secure; HttpOnly; SameSite=None; Partitioned`, so a
  browser can be in a different group in each room. In a class session it is renewed each time the
  lab page opens, as the session's own cookies are, so it lasts as long as the session. It is not
  signed; as before, anyone can open any group by typing or picking its name.
- **Limits.** A room holds at most 200 groups and 40 tasks, and at most 8,000,000 characters of saved
  code and task text. Joining as a new group past the limit shows "This copy of the lab already has
  200 groups, the most it can hold. Pick your group from the list below."; writing a 41st task shows
  the same kind of message; a save that would pass the text limit gets a 413 with "This copy of the
  lab has no room for more code." A request body may be at most 512 KB. The class version's limits
  on names, code, titles, and instructions are unchanged.
- **Assignments that do not exist.** Live editing (`/api/doc/<task>`, `/api/doc/<group>/<task>`) and
  **Save to group** (`POST /api/instructor/groups/<group>/<task>`) for a task number that does not
  exist answer 404 "No such task." An autosave for an assignment deleted after the page was opened
  gets 410 "This assignment was deleted after this page was opened." and is not saved. The class
  version kept a document, or saved an answer, for any number, and saved such an autosave as the
  group's answer to whichever assignment it had open. An autosave from a lab page opened when the
  room had no assignments gets 409 "This page has no assignment open, so there is nowhere to save
  its code." The class version answered that it was saved, but no page ever showed that code again.
- **Pages of another group.** An autosave or live edit from a page opened for one group, in a
  browser that has since joined another group in another tab, gets 409 ("This page is for the group
  …, but this browser has since joined …, maybe in another tab.") and is not saved. The class version
  saved it as the other group's code.
- **The instructor's view of a group when there are no tasks at all** opens; in the class version it
  failed with a server error.
- **`/favicon.ico`** answers with an empty 204 (the class version answered 404, which browsers log
  as an error on every page).
- **Rate limits.** One network (one public IP address, which a whole classroom often shares) may
  send 600 requests a minute. A group's live-editing requests have their own 600 a minute from that
  network, and so do its autosaves, so open lab pages never use up what page loads and the
  instructor need: every open lab page checks in every 2 seconds (30 a minute), so 20 students on
  one network would otherwise fill the whole allowance. A live-editing request refused for too many
  requests is skipped and tried again 5 seconds later; nothing typed is lost. One network may start
  10 class sessions a minute. Because the group comes from a cookie, all live-editing requests and
  autosaves from one network together may not pass 4,000 a minute (about 70 students typing).
  (This is `limitRequest()` from `rooms.js` with those changes, in `src/worker.js`.)

Live editing (the class version's `collab.py`, now `src/docs.js`, and `static/collab.js`):

- **The protocol is the same**: `POST /api/doc/<task>` with `{"since", "update"}` returns
  `{"seq", "updates"}`, over plain HTTP. Each document's edits are kept in the room's memory, and a
  request that changes a document writes it to SQLite, as one row, before it answers (the class
  version wrote every 3 seconds).
- **Edit numbers only go up.** When a page hands in its whole document to shorten the list of edits,
  the edits it covers are replaced and the rest keep their numbers. In the class version the list
  was renumbered from 1, and a page that had not caught up could miss edits.
- **Restarts.** When a room starts again (after a deploy, or after it was idle), numbering resumes
  past the last saved edit. A page hears of an edit only after it is written, so a restart loses
  none; a page that still holds edits the room does not have (one left open from an older version
  of the app) is asked to send its whole document again.
- **"Open it and wipe their answers back to the starter" now also clears the live documents** for
  that assignment. Pages still open on it stop live editing ("Live editing stopped. This assignment
  was reset. Reload the page."), their autosaves are refused with 409 "This assignment was reset
  after this page was opened.", and a reload shows the starter. In the class version the wipe
  deleted the saved answers, but the live document kept the old code and the next autosave saved
  it again.
- **Putting the starter in.** One page at a time is told to put the starter text into a new
  document; the others wait for it, checking every half second. If nothing arrives within 10
  seconds (the page was closed), another page is told. In the class version a page that was told
  and then closed left the document empty until the app restarted. Two pages that put in the same
  text make the same edit, so the text appears once.
- **Size.** A document's list of edits may hold 1,000,000 characters of encoded edits, and a room's
  24,000,000. A page whose document is full hands in its whole document, which shortens the list.
- **Check-ins every 2 seconds** instead of every half second, and typing is sent at most once a
  second instead of 0.12 seconds after a key press. A request that sends typing also brings back
  what others typed and counts as the check-in. In tests, typing reached the other page in 1 to 2
  seconds. A request with no answer after 25 seconds counts as failed.
- **Hidden tabs.** A page checks in only while its tab is visible (as before), and catches up as soon
  as the tab is shown again.
- **Quiet pages.** After 10 minutes with no change on the page, it checks in every 10 seconds, and
  after an hour every 60 seconds. A key press, a click, or a change from a groupmate brings it back
  to every 2 seconds. After 30 minutes without activity (see **Idle pages** above), it stops
  checking in and says "paused after 30 minutes without activity"; it checks in at once when
  someone is back.
- **When to stop.** When the server answers that asking again cannot help (the group or the class
  session is gone, the assignment was reset or deleted, the document is full), the page stops, says
  "not syncing", and a line above the editor gives the server's reason. After 4 failed requests it
  says "not syncing, still trying" and tries again every 10 seconds, or less often on a quiet page.
  The class version kept trying every half second.
- **No blank editor.** If the server cannot be reached when the page opens, the editor keeps its text
  (the class version emptied it). Anything typed while the page waited is kept once it connects.
- The last typing before a tab closes is sent with `navigator.sendBeacon`. The beacon carries the
  page's room, so one from an out-of-date page is refused.

Autosave (the class version's `static/lab.js`):

- **One save at a time.** Typing while a save is on its way saves again when it is back. Only the
  server's own `{"ok": true}` counts as saved.
- **Refused saves are not retried.** When the server refuses a save for a reason that trying again
  cannot change (400, 401, 403, 404, 409, 410, or 413: the group or the assignment is gone, the
  assignment was reset, the page is for another group or has no assignment, the room is full), the
  page says "not saved" and a line above the editor gives the reason and says to copy the code
  before reloading.
- **Failed saves are retried.** A save that gets no answer within 25 seconds, cannot reach the server,
  or gets 408, 429, or a server error says "not saved, will retry" and is tried again after 5
  seconds, then 10, 20, 40, and every 60 seconds. No retry is sent while the tab is hidden or the page
  is idle; it is sent at once when the tab is shown or someone is back. The class version tried every
  failed save again every 5 seconds, whatever the server had answered.
- **A copy in the browser.** While a page holds typing of its own that the server has not confirmed,
  it keeps the editor's code in the browser's `localStorage`, one copy per room, group, assignment,
  and open page. A groupmate's edits alone are not kept; their own page keeps and saves them. If a
  page opens and finds copies left by earlier pages of that assignment that differ from the saved
  code, a line above the editor offers the newest ("This browser kept a copy of this assignment's code
  from … that differs from the saved code.") with **Put it back** and **Discard it**, then the next. A
  copy is offered only while the saved code is still what the page that made it had last loaded or
  saved (checked when a page opens and each time it saves a groupmate's edits). Once the saved code
  has changed, the copy is removed instead: by then its typing may have reached the server (by an
  autosave, the beacon, or live editing) and the group gone on from there, and putting it back would
  replace the group's later work, or an answer the instructor wiped. Typing that never reached the
  server is removed too if groupmates changed the saved code in the meantime. If the page saves its
  own new typing while a copy is on offer, the copy stays on offer, with "The saved code has changed
  since then; putting the copy back replaces it.", until it is put back or discarded; a page opened
  later removes it. A copy is also removed when the server confirms its code, when it is put back or
  discarded, or when a page opens and the saved code is the same. Copies nobody came back for are
  removed after a year. A page that is out of date because the public copy was emptied keeps its last
  code there when it is closed, saved or not, and that copy is offered even though the saved code has
  changed, with "The saved code has changed since then; putting the copy back replaces it."
- **Switching assignments** waits at most 4 seconds for the save before it opens the other
  assignment; the class version waited for the answer however long it took. The copy in the browser
  and the beacon sent as the page closes cover a save that had no answer by then.

Changes to the class version's files:

- `public/static/collab.js`: the live-editing changes above, and the same live editing for the plain
  text box below.
- `public/static/lab.js`: the autosave changes above. An edit that arrives from a groupmate is
  autosaved 5 seconds after their edits stop, instead of 0.9 seconds after each one; the
  groupmate's page saves it too. A page's own typing still saves after 0.9 seconds.
- `public/static/roster.js`: one refresh at a time. When the server answers 401, 403, 404, 409, or
  410, the roster stops refreshing and says why ("not updating: …"). After a failed refresh the next
  waits twice as long, up to a minute. While the page is idle it says "paused after 30 minutes
  without activity".
- `public/static/demo.js` (the instructor's view of a group): one check for the group's edits at a
  time. When the server answers 401, 403, 404, 409, or 410, the checks stop and the page says
  "Stopped checking for their edits:" with the server's reason. After a failed check the next waits
  twice as long, up to a minute; a hidden tab checks as soon as it is shown. A view with no
  assignment (the room has none) makes no checks and no live-editing requests, and its **Reload
  their code** and **Save to group** buttons are off. **Reload their code** and **Save to group**
  show the server's reason when it refuses.
- `public/static/runner.js`: if the code editor (CodeMirror, from cdnjs) does not load, the page uses
  a plain text box and says "The code editor did not load, so this is a plain text box. Everything
  else works as usual." Run, autosave, live editing, and the instructor's buttons work with it.
- `public/static/style.css`: styles for the lines and buttons above and for the plain text box.
- `src/pages.js`: the lab page has the line above the editor and the offer of a kept copy, and its
  settings include the room; the instructor's view of a group has the line that says its checks
  stopped.
- Every other file in `public/static/` and every file in `src/starters/` is unchanged.
- `public/_session/bar.js` and `public/_session/qr.js` are copies of the files in
  `../_shared/public/_session/`.

## Requests and storage

Every page load, autosave, and live-editing check-in is one Worker request and one Durable Object
request; the stylesheet and scripts are static files and are not counted. An open lab page makes
about 30 requests a minute, about 55 while someone types in it, and an autosave when typing pauses.
The instructor's roster makes 15 a minute, and the instructor's view of a group about 42. A page
nobody has used for 30 minutes, or in a hidden tab, stops making them.

A class of 40 students with the lab open for 20 minutes, each typing about a quarter of the time,
makes about 30,000 to 35,000 requests, most of them the every-2-seconds check-ins, and writes about
12,000 to 15,000 rows to SQLite: one for each live-editing request that carries typing (at most one
a second per page), one for each autosave that changes the code, and one per group whose assignment
or last-edit time changed, at most every 5 seconds. Check-ins without typing write nothing. In a
test, one page typing without a break for 30 seconds wrote about 30 rows. Cloudflare's free plan
allows 100,000 Worker requests, 100,000 Durable Object requests, and 100,000 rows written a day,
shared by every worker on the account, so requests run out before rows do.

## Deploy your own copy

You need a Cloudflare account (the free plan is enough) and Node.js. From this folder, inside the
course repository (the worker imports `../_shared/rooms.js`):

```bash
npx wrangler login      # once
npx wrangler deploy
```

The lab is then at `https://python-lab.<your-subdomain>.workers.dev`. To use another name, change
`"name"` in `wrangler.jsonc`. The rate limits' `namespace_id`s only need to be numbers no other
worker on your account uses.

To run it on your computer:

```bash
npx wrangler dev --var DEV:1
```

then open <http://localhost:8787> for the student page and <http://localhost:8787/instructor> for
the instructor pages. With `DEV` set to `1` (never set it in `wrangler.jsonc`), three test routes
answer for the current room: `POST /__dev/alarm` runs the room's alarm now (the public copy empties
itself; a class session is deleted with `POST /__dev/alarm?expire=1`, as if unused for a year),
`POST /__dev/flush` writes the pending batch (groups' assignments and last-edit times) at once, and
`GET /__dev/state` shows what the room holds and how many rows it has written.

## Files

| File | What it does |
| --- | --- |
| `wrangler.jsonc` | Cloudflare settings: the static files, the `Room` Durable Object, the rate limits |
| `src/worker.js` | Entry point: session routes, rate limits, passing each request to its room |
| `src/room.js` | The `Room` Durable Object: the routes and storage of the class version's `app.py` |
| `src/docs.js` | Live editing: one document's list of edits (the class version's `collab.py`) |
| `src/pages.js` | The pages (the class version's `templates/`) |
| `src/text.js` | Limits, timestamps, names, and the instruction text, from `app.py` |
| `src/starters.js`, `src/starters/` | The four starting assignments (the class version's `starters/`) |
| `public/static/` | The class version's stylesheet and scripts, with the changes above |
| `public/_session/bar.js`, `qr.js` | The class-session bar and its QR code (copies of `../_shared/public/_session/`) |
