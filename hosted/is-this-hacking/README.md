# Is it a hack? (hosted)

The class poll from lecture 9 (on the CFAA and hacking), running as a Cloudflare Worker at
<https://is-this-hacking.nathan-reitinger.workers.dev>. It replaces the address on the slides,
`is-this-hacking.vercel.app`, which no longer works.

An anonymous yes/no poll made for phones. Students open one link, answer a warm-up ("Have you ever
committed a “hack”?"), then get one scenario per screen, each asking **Is it hacking?** The
instructor's page at `/instructor` shows the results as they come in, presents them by group, and
has the Builder for editing the questions. The pages, the wording, the look, and the browser
scripts are the class version's (a Flask app, `week9/questions/` in the course folder).

## Public copy and class sessions

Everyone who opens the site starts in the **public copy**: one shared poll that anyone can use. It
is emptied every day at 09:00 UTC (questions, settings, and answers go back to the starting set).

Anyone can start a **class session** from the bar at the bottom of every page: at the left, except
on the student page on screens under 1000 pixels wide, where Back and Skip fill the bottom corners
and the bar sits between them. A class session
is a private copy of the poll for one class, with a five-character code. Students join at
`/join/<code>` or by scanning the QR code on the instructor page or in the bar. A class session is
deleted a year after it was last used, or at once when its instructor deletes it: in the browser
that started the session, or that opened its instructor link, the bar has a **Delete this session**
button, which deletes the session and everything in it, for everyone, after asking to confirm. The
sessions come from `../_shared/rooms.js`, which the course's other hosted apps share.

**Who sees the instructor view.** There is no password. In a class session, the person who started
it is its instructor, on the device they started it on; the bar's **Copy instructor link** opens the
session as its instructor on another device. Anyone else who opens `/instructor` in a class session
gets a short page saying the view belongs to whoever started the session, with a link to start
their own. In the public copy, anyone can open the instructor view, since that copy is shared and
emptied every day; a line on the page says so.

**Pages left open.** A page stays in the room it was opened in. If that room has been emptied since
(the public copy's daily reset), its session has been deleted, or this browser has since started,
joined, or left a session in another tab, the site refuses the page's next request. The page then
shows a notice, **This page is out of date**, with a Reload button, and sends nothing more, so an
old page never saves answers or edits into the wrong room (the instructor page's **Live** sign then
reads **Out of date**). The instructor page's download links (the answers CSV and the questions
file) name the room too: followed from an old page, they open a page saying it is out of date, and
nothing is downloaded, instead of another room's data under the same file name.

**Pages nobody is using.** When nobody has touched a page for 30 minutes, or it has been hidden for
2 minutes, its refreshes wait until someone moves the mouse, presses a key, touches the screen, or
shows the tab again. While they wait, the instructor page's **Live** sign reads **Paused**, and the
bar says "Paused after 30 minutes without activity. Move the mouse, touch the screen, or press a
key to continue." In full-screen Present, which shows neither, a line at the bottom of the screen
says so. Without this, a tab left open and forgotten would use up the free daily requests of the
Cloudflare account, which this app shares with the course's other hosted apps. Since the bar is
what holds the refreshes, the server answers the instructor page's results refresh only when it
comes through the bar. A dashboard whose bar didn't load, or one left open from before the bar held
refreshes, gets a 401 instead and stops refreshing until it is reloaded. A dashboard whose bar
didn't load then says "Part of this page didn’t load, so the results stopped updating. Reload the
page." and its **Live** sign reads **Stopped**. One left open from before reads **Signed out** and
says to reload the page.

## How it differs from the class version

Hosting:

- **Cloudflare instead of Flask on Vercel with Supabase.** `src/worker.js` serves the routes of
  `app.py`, `src/store.js` is `db.py`, and `src/pages.js` holds the Jinja templates as functions
  that produce the same HTML. Each room (the public copy, and each class session) is a Durable
  Object with its own SQLite database. The room keeps its questions, settings, participants, and
  answers in memory and writes each change through to SQLite, and the dashboard's results are
  computed once per change, so polling never reads the tables. `dburl.py`, `deploy.sh`,
  `vercel.json`, and the code that upgraded older databases are gone: every room starts with the
  current tables and the starting questions in `src/questions.json` (the class version's
  `questions.json`).
- **Class sessions and the session bar** (above). Each page gets the bar's script, added by the
  worker.
- **No instructor password.** The sign-in page, `INSTRUCTOR_PASSWORD`, the secret key, and the
  **Sign out** button in Settings are gone. `/instructor/login` redirects to `/instructor`, and
  `/instructor/logout` redirects to the student page. The instructor's API calls from anyone else
  in a class session get a 401 that says only the person who started the session can do that. The
  CSV and questions downloads stay instructor-only: anyone else is sent to `/instructor`.
- **Previews.** In a class session, the instructor's own answers on the student page are previews
  and aren't counted, as before. In the public copy anyone can open the instructor view, so every
  answer there counts.
- **The student link and QR code** on the instructor page are the session's join link in a class
  session, and the site's address in the public copy.
- **One line on the instructor page in the public copy**, under the student link: "This is the
  public copy, so anyone can open this instructor view, and everything in it is reset every day.
  For your own class, start a class session."
- **Fonts.** YaleNew and Roslindale are licensed and are not in this copy. The **Font files**
  panel in Settings, the font upload (`/api/instructor/fonts`), the font files route
  (`/fonts/<name>`), and the font preload links are gone, and `style.css` has no `@font-face` for
  them, so text uses the fallback faces already in the CSS font stacks. The YaleNew and Roslindale
  choices in the **Aa** menu and in Settings stay, and show those fallbacks.
- **The participant cookie** is kept per room: `hq_pid` in the public copy and `hq_pid_<code>` in a
  class session, so nothing links a student's answers in one room to another. It is still a random
  ID, and is now `Secure; HttpOnly; SameSite=None; Partitioned` (it was `SameSite=Lax`) so the poll
  also works inside the course site's frames. It lasts a year instead of 180 days, and each
  check-in from the student page renews it. That is as long as a class session can go unused, so a
  student who comes back to a session within a year of their last visit still has their answers.
- **The shuffled order** is still fixed per student by a SHA-256 of their ID, but it seeds a
  different generator (sfc32, not Python's `random`), so a given ID gets a different order than the
  class version would give it.
- **Content Security Policy.** Same as the class version except that `frame-ancestors 'none'` is
  gone (the course site shows the poll in a frame) and `style-src` allows inline styles, which the
  session bar uses.
- **Polling.** The instructor page still checks for new results every 3 seconds while it is
  visible. The students' last screen still checks for the shared results every 8 seconds (every 15
  while they aren't shared), but no longer while the page is hidden (a change to
  `public/static/student.js`). Both checks wait while nobody is using the page (see **Pages nobody
  is using** above).
- **Open student pages keep up.** The replies to the student page's check-in, saves, and results
  checks say whether answers are open, and carry a short fingerprint of the questions as the page
  shows them. When the fingerprint changes (the instructor saved the Builder, hid a question, or
  changed the shuffling or the question every scenario asks), the page fetches the current
  questions from `/api/student` and shows them in place, with a note that they changed. The page
  also asks `/api/student` when someone comes back to it after it sat idle, and every 30 seconds
  while answers are closed or there are no questions, so it opens up when the instructor opens
  answers. The status line says "Saved" only once the server has stored the answer; an answer the
  server refuses is taken back, and the status line says "Answers are closed" or "Not saved". A save
  that fails is tried again after 3 seconds, then 6, 12, and so on up to a minute, and not while
  nobody is using the page. The class version's page kept the questions it was loaded with, said
  "Saved" for an answer to a question that had been removed, and stayed closed until it was
  reloaded.
- **Browsers that don't keep cookies.** The participant cookie is what keeps one student's answers
  together. If the page's first check-in arrives without the cookie the page was just given, or a
  save is refused twice in a row for a missing cookie, the browser isn't keeping the poll's cookies
  (Safari in the course site's frame does this, and so does a browser with cookies turned off). The
  page then stops sending answers and says why; inside a frame, the note links to the poll in its
  own tab. The class version's page kept retrying, about once a second, for as long as it was open,
  and the server counted a new participant every 3 seconds.
- **Rate limits.** One network (one public IP address, which a whole classroom often shares) may
  send 600 requests a minute. The checks that the pages repeat (the students' last screen, the
  student page's check while answers are closed, and the instructor's dashboard) count separately,
  with another 600 a minute, so they never use up what answers and page loads need: 60 students
  waiting on the last screen with results shared make about 450 checks a minute. A check refused
  for too many requests is skipped, and the page tries again at its usual time. One network may
  start 10 class sessions a minute.
- **Scripts from other sites.** The QR code on the instructor page is drawn with the session bar's
  own encoder (`public/_session/qr.js`, served by this site) instead of `qrcode-generator` from
  jsDelivr. Highcharts, for the charts in Present and Trends, still comes from jsDelivr. If it can't
  load, the page tries again after 10, 30, and 90 seconds, then stops trying until it is reloaded;
  until the charts load, Present and Trends show their numbers without them.
- **Request size.** A request body may be at most 512 KB (the class version allowed 4 MB). A saved
  question list larger than that is refused.
- **Static files** are served by Cloudflare from `public/` at the same addresses (`/static/...`,
  `/favicon.ico`). The `?v=` on their addresses comes from the worker's version.

Changes to the class version's files:

- `public/static/instructor.js`: the font upload code is removed; a results refresh refused for too
  many requests is skipped instead of showing "Reconnecting"; the **Live** sign reads **Paused**
  while the session bar holds the refresh, and **Out of date** once the bar has stopped the page;
  showing the tab again restarts the 3-second timer after its refresh; the QR code comes from
  `/_session/qr.js`; Highcharts is loaded once, with the retries described above, instead of
  again on every refresh after a failed load; when a refresh is refused because this browser is
  no longer the session's instructor (a 401), the message says to open the session with its
  instructor link instead of to sign in again; and when a refresh is refused because the session
  bar didn't load, the page stops refreshing and the **Live** sign reads **Stopped** (see **Pages
  nobody is using**).
- `public/static/student.js`: the shared-results check pauses while the page is hidden, and a check
  refused for too many requests is skipped; **Start over** on a page that is out of date says that
  nothing was cleared instead of waiting; and the changes described in **Open student pages keep
  up** and **Browsers that don't keep cookies** above.
- `public/static/style.css`: the licensed fonts' `@font-face` rules are replaced by a comment, the
  welcome screen has room at the bottom for the session bar, and the **Live** sign has a gray dot
  for **Paused**, **Out of date**, and **Stopped**.
- Every other file in `public/static/` and `public/favicon.ico` is unchanged.
- `public/_session/bar.js` and `public/_session/qr.js` are copies of the files in
  `../_shared/public/_session/`.

Storage details with no visible effect: a question is rewritten only when it changed or moved, an
answer is rewritten only when it changed, and default settings are not stored (they are filled in
when read). Each answer, change of answer, and new participant writes one row.

## Deploy your own copy

You need a Cloudflare account (the free plan is enough) and Node.js. From this folder, inside the
course repository (the worker imports `../_shared/rooms.js`):

```bash
npx wrangler login      # once
npx wrangler deploy
```

The poll is then at `https://is-this-hacking.<your-subdomain>.workers.dev`. To use another name,
change `"name"` in `wrangler.jsonc`. The rate limits' `namespace_id`s only need to be numbers no
other worker on your account uses.

To run it on your computer:

```bash
npx wrangler dev --var DEV:1
```

then open <http://localhost:8787> for the student page and <http://localhost:8787/instructor> for
the instructor page. With `DEV` set to `1` (never set it in `wrangler.jsonc`), `/__dev/alarm` runs
the current room's alarm now: the public copy empties itself, and in a class session
`/__dev/alarm?expire=1` deletes the session as if it had not been used for a year.

## Files

| File | What it does |
| --- | --- |
| `wrangler.jsonc` | Cloudflare settings: the static files, the `Room` Durable Object, the rate limits |
| `src/worker.js` | The routes (the class version's `app.py`), and the `Room` Durable Object |
| `src/store.js` | Storage in each room's SQLite database (the class version's `db.py`) |
| `src/pages.js` | The student, instructor, and error pages (the class version's `templates/`) |
| `src/questions.json` | The starting questions, with their tags, notes, groups, and real cases |
| `public/static/` | The class version's stylesheet, scripts, Lady Justice pictures, and icons |
| `public/favicon.ico` | The tab icon, for browsers that ask for `/favicon.ico` on their own |
| `public/_session/bar.js` | The class-session bar (a copy of `../_shared/public/_session/bar.js`) |
| `public/_session/qr.js` | The QR code encoder the bar and the instructor page use (a copy of `../_shared/public/_session/qr.js`) |
