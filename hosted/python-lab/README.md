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
`/join/<code>` or by scanning the QR code in the bar. A class session is deleted 30 days after it
was last used. The sessions come from `../_shared/rooms.js`, which the course's other hosted apps
share.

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
  HTML, `src/text.js` has `app.py`'s helpers, and `src/docs.js` is `collab.py`. Each room (the
  public copy, and each class session) is a Durable Object with its own SQLite database. The room
  reads its tables once when it starts and keeps everything in memory. A new group, a task written,
  edited, deleted, or handed out, and the first edit of a live document are written at once.
  Autosaves, live edits, and a group switching assignments are written in one batch at most every
  5 seconds, one row per changed answer, document, and group. The tunnel, the start-up banner, the
  port check, `start.command`, and `requirements.txt` are gone.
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
  holding the group's name for 30 days, `Secure; HttpOnly; SameSite=None; Partitioned`, so a
  browser can be in a different group in each room. It is not signed; as before, anyone can open
  any group by typing or picking its name.
- **Limits.** A room holds at most 200 groups and 40 tasks, and at most 8,000,000 characters of saved
  code and task text. Joining as a new group past the limit shows "This copy of the lab already has
  200 groups, the most it can hold. Pick your group from the list below."; writing a 41st task shows
  the same kind of message; a save that would pass the text limit gets a 413 with "This copy of the
  lab has no room for more code." A request body may be at most 512 KB. The class version's limits
  on names, code, titles, and instructions are unchanged.
- **Assignments that do not exist.** Live editing (`/api/doc/<task>`, `/api/doc/<group>/<task>`) and
  **Save to group** (`POST /api/instructor/groups/<group>/<task>`) for a task number that does not
  exist answer 404 "No such task." The class version kept a document, or saved an answer, for any
  number.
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
  `{"seq", "updates"}`, over plain HTTP. Each document's edits are kept in the room's memory and
  written to SQLite as one row per changed document at most every 5 seconds (the class version
  wrote every 3 seconds).
- **Edit numbers only go up.** When a page hands in its whole document to shorten the list of edits,
  the edits it covers are replaced and the rest keep their numbers. In the class version the list
  was renumbered from 1, and a page that had not caught up could miss edits.
- **Restarts.** When a room starts again (after a deploy, or after it was idle), numbering resumes
  past the last saved edit, and a page holding edits the room lost (at most 5 seconds' worth) is
  asked to send its whole document again.
- **"Open it and wipe their answers back to the starter" now also clears the live documents** for
  that assignment. Pages still open on it say "not syncing — reload the page" and show the starter after a
  reload. In the class version the wipe deleted the saved answers, but the live document kept the
  old code and the next autosave saved it again.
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
  seconds.
- **Hidden tabs.** A page checks in only while its tab is visible (as before), and catches up as soon
  as the tab is shown again.
- **Quiet pages.** After 10 minutes with no change on the page, it checks in every 10 seconds, and
  after an hour every 60 seconds. A key press, a click, or a change from a groupmate brings it back
  to every 2 seconds.
- **When to stop.** When the server answers that asking again cannot help (the group or the class
  session is gone, the assignment was reset or deleted, the document is full), the page stops and
  says "not syncing — reload the page". After 4 failed requests it says the same and tries again
  every 10 seconds. The class version kept trying every half second.
- **No blank editor.** If the server cannot be reached when the page opens, the editor keeps its text
  (the class version emptied it). Anything typed while the page waited is kept once it connects.
- The last typing before a tab closes is sent with `navigator.sendBeacon`.

Changes to the class version's files:

- `public/static/collab.js`: the live-editing changes above.
- `public/static/lab.js`: an edit that arrives from a groupmate is autosaved 5 seconds after their
  edits stop, instead of 0.9 seconds after each one; the groupmate's page saves it too. A page's own
  typing still saves after 0.9 seconds.
- Every other file in `public/static/` and every file in `src/starters/` is unchanged.
- `public/_session/bar.js` is a copy of `../_shared/public/_session/bar.js`.

## Requests and storage

Every page load, autosave, and live-editing check-in is one Worker request and one Durable Object
request; the stylesheet and scripts are static files and are not counted. An open lab page makes
about 30 requests a minute, about 55 while someone types in it, and an autosave when typing pauses.
The instructor's roster makes 15 a minute, and the instructor's view of a group about 42.

A class of 40 students with the lab open for 20 minutes, each typing about a quarter of the time,
makes about 30,000 to 35,000 requests, most of them the every-2-seconds check-ins, and writes a few
thousand rows to SQLite (at most one row per changed document, answer, and group every 5 seconds;
nothing while nobody types). Cloudflare's free plan allows 100,000 Worker requests, 100,000 Durable
Object requests, and 100,000 rows written a day, shared by every worker on the account.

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
itself), `POST /__dev/flush` writes pending changes at once, and `GET /__dev/state` shows what the
room holds and how many rows it has written.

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
| `public/static/` | The class version's stylesheet and scripts |
| `public/_session/bar.js` | The class-session bar (a copy of `../_shared/public/_session/bar.js`) |
