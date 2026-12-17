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
deleted 30 days after it was last used. The sessions come from `../_shared/rooms.js`, which the
course's other hosted apps share.

**Who sees the instructor view.** There is no password. In a class session, the person who started
it is its instructor, on the device they started it on; the bar's **Copy instructor link** opens the
session as its instructor on another device. Anyone else who opens `/instructor` in a class session
gets a short page saying the view belongs to whoever started the session, with a link to start
their own. In the public copy, anyone can open the instructor view, since that copy is shared and
emptied every day; a line on the page says so.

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
  ID that lasts 180 days, and is now `Secure; HttpOnly; SameSite=None; Partitioned` (it was
  `SameSite=Lax`) so the poll also works inside the course site's frames.
- **The shuffled order** is still fixed per student by a SHA-256 of their ID, but it seeds a
  different generator (sfc32, not Python's `random`), so a given ID gets a different order than the
  class version would give it.
- **Content Security Policy.** Same as the class version except that `frame-ancestors 'none'` is
  gone (the course site shows the poll in a frame) and `style-src` allows inline styles, which the
  session bar uses.
- **Polling.** The instructor page still checks for new results every 3 seconds while it is
  visible. The students' last screen still checks for the shared results every 8 seconds (every 15
  while they aren't shared), but no longer while the page is hidden (a change to
  `public/static/student.js`).
- **Rate limits.** One network (one public IP address, which a whole classroom often shares) may
  send 600 requests a minute. The results checks that the pages repeat (the students' last screen
  and the instructor's dashboard) count separately, with another 600 a minute, so they never use
  up what answers and page loads need: 60 students waiting on the last screen with results shared
  make about 450 checks a minute. A check refused for too many requests is skipped, and the page
  tries again at its usual time. One network may start 10 class sessions a minute.
- **Request size.** A request body may be at most 512 KB (the class version allowed 4 MB). A saved
  question list larger than that is refused.
- **Static files** are served by Cloudflare from `public/` at the same addresses (`/static/...`,
  `/favicon.ico`). The `?v=` on their addresses comes from the worker's version.

Changes to the class version's files:

- `public/static/instructor.js`: the font upload code is removed, and a results refresh refused
  for too many requests is skipped instead of showing "Reconnecting".
- `public/static/student.js`: the shared-results check pauses while the page is hidden, and a check
  refused for too many requests is skipped.
- `public/static/style.css`: the licensed fonts' `@font-face` rules are replaced by a comment, and
  the welcome screen has room at the bottom for the session bar.
- Every other file in `public/static/` and `public/favicon.ico` is unchanged.
- `public/_session/bar.js` is a copy of `../_shared/public/_session/bar.js`.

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
`/__dev/alarm?expire=1` deletes the session as if 30 days had passed.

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
