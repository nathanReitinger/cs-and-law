# Is This Hacking?

An anonymous yes/no poll for class, made for phones. Students open one link, answer a warm-up
("Have you ever committed a “hack”?"), then get one scenario per screen, each asking **Is it
hacking?** They tap **Yes** (purple) or **No** (gray) in the dock at the bottom of the screen,
can go back and forward, and their answers save as they go. You sign in at `/instructor` to
watch the class lean one way or the other, present the results by group, and write the
questions in the Builder.

- **Anonymous.** Each browser gets a random ID in a cookie, so you can see each student's set of
  answers without knowing who they are. The site stores no names, emails, logins, or IP
  addresses. (Vercel keeps its own short-lived request logs, as every host does.) A student who
  switches devices or clears cookies shows up as a new student.
- **Shuffled, then grouped.** The warm-up comes first, on a friendly cream page of its own (a warm
  taupe in the dark themes, with a faint field of pixels drifting behind it) so it reads as a
  different kind of question; then each student sees the scenarios in
  their own random order, and keeps that order if they reload. Your results come back grouped:
  Really just not, Scraping, Unauthorized, Good question, Malicious intent. Students never see
  the groups, the tags, or your notes.
- **Your previews don't count.** While you're signed in as the instructor, anything you answer on
  the student page is marked as a preview and left out of the results.
- **Students choose how it looks.** The **Aa** button opens colors (Paper, Night, Legal pad,
  Blueprint, Purple, Terminal, or "Match device"), the font for all the text (YaleNew,
  Roslindale, a sans serif, Georgia, or a typewriter face; titles and the Yes and No buttons stay
  in Roslindale), and four text sizes. Students start with what you pick under Settings, and
  each choice stays on their own phone.
- **It says so.** The welcome screen tells students their answers are anonymous, and a small
  "Anonymous" label stays at the top of every screen.
- **Starting over.** A student can clear their own answers and begin again, from the last screen
  or the welcome screen, after an "Are you sure?". It's off once you close answers, so frozen
  results stay frozen. They still count as having opened the link.

## Run it on your computer

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env          # then put a password after INSTRUCTOR_PASSWORD=
.venv/bin/python app.py
```

Students: <http://127.0.0.1:5055>. You: <http://127.0.0.1:5055/instructor>. With no
`DATABASE_URL`, answers go in `local.db` in this folder. The fonts load from `public/fonts/`.

## Put it online for class

The same setup as the scheduler: Supabase holds the answers and Vercel runs the site. Both are
free at this size. It takes about five minutes.

1. **Supabase.** At [supabase.com/dashboard](https://supabase.com/dashboard), make a new
   project, or reuse the scheduler's: every table here starts with `hq_`, so nothing collides.
   Click **Connect**, choose **Transaction pooler**, and copy the URI. It's fine if it still says
   `[YOUR-PASSWORD]`.
2. **Run the deploy script** from this folder:

   ```bash
   ./deploy.sh
   ```

   It opens a browser so you can log in to Vercel, then asks for the URI from step 1, and for
   your database password if the URI still says `[YOUR-PASSWORD]`. It checks the connection
   string before saving it. It makes an instructor password (it prints it, and saves it in `.env`
   as `LIVE_INSTRUCTOR_PASSWORD`), publishes the site with the fonts, and then checks that the
   live site can reach the database. The student link is `https://is-this-hacking.vercel.app`.
   Run it again to publish changes. If the live site ever says "Something went wrong," run
   `./deploy.sh --database` to enter the connection string again.
3. **Before class**, open the student link yourself, then sign in at `/instructor`. Your own
   answers are previews and don't count. If anyone else tried it, use **Settings → Clear all
   answers**.

`vercel.json` runs the site in Vercel's Portland region (`pdx1`), next to a Supabase database in
Oregon (`us-west-2`). Every page talks to the database several times, so the two should be close:
if your database is somewhere else, change `pdx1` to the
[nearest Vercel region](https://vercel.com/docs/regions).

The site creates its tables and loads `questions.json` the first time it runs. Changing
`INSTRUCTOR_PASSWORD` later (Vercel → the project → Settings → Environment Variables) signs
everyone out.

**Don't roll back to an old deployment.** Vercel keeps every earlier version of the site, and
they all share one database. An older version can rewrite the questions in its own format when it
starts. Once, during a deploy, that left every scenario marked as a warm-up. The current version
never undoes a newer version's upgrade, and it repairs that damage the next time it starts. To
publish a fix, change the code and run `./deploy.sh` again rather than using Vercel's Instant
Rollback. If the questions ever look wrong, **Settings → Load the starting questions** puts the
starting set back, but it replaces any edits you made in the Builder, so download the questions
file first.

**On GitHub.** The code is in a private repository,
[nathanReitinger/is-this-hacking](https://github.com/nathanReitinger/is-this-hacking). The fonts,
`.env`, and `local.db` stay on this computer. To have Vercel redeploy on every push instead of
running `./deploy.sh`, import that repository in Vercel and add `DATABASE_URL` and
`INSTRUCTOR_PASSWORD` as environment variables. Then upload the five `.woff2` files from
`presentations/scheduler/roslindale-web-fonts/` under **Settings → Fonts** on `/instructor`,
since a deploy from GitHub won't have them.

**Without the internet.** `.venv/bin/python app.py` runs the whole thing on this computer. Set
`HOST=0.0.0.0` in `.env` to let phones on the same Wi-Fi reach it at this computer's address
(campus Wi-Fi often blocks that).

## In class

- **Results** shows the link and a QR code, with four tabs below them. Everything updates every
  few seconds.
  - **Overview**: how many opened the link, answered at least one question, and answered
    everything, and how many answers in all; how far along the class is, with a bar per student
    that fills as they go; the warm-up's answer; **What stands out** (the most divided scenario,
    the ones most and fewest called hacking, and the one furthest from the courts); each
    student's answers; and the CSV download.
  - **Results**: a frosted-glass block for each of your groups, in order along the scale, with a
    tile for each scenario: its tag, the share who called it hacking, the exact yes and no
    counts, and which way it leaned (60% or more is "most called it hacking," 40% or less is
    "most said it isn't," and anything between is a split). Click a tile to read its real case.
  - **Trends**: the class against the courts. How many cases the class's majority got right,
    a flow chart of every vote to how its case came out, the trend across your groups (split by
    the warm-up answer), how closely each student matched the courts, and how strict each
    student was.
  - **Cases**: each scenario's real story, to read or show: what students were asked and how
    the class voted, what really happened, the CFAA question, how it came out, what current law
    still leaves open, the citation, and a "Learn more" link. Your notes are tucked underneath.
    **←**/**→** step through them.
- **Present** is the results dashboard to show the class, with the QR code and live counts at
  the top and four tabs: **Who's a hacker?** (the warm-up, one dot per student), **The scale**
  (a bar per scenario from clearly not hacking to clearly hacking, in your groups, then a card
  per scenario with its exact count), **The courts** (the class next to how each real case came
  out, with the citation and a "Learn more" link; the first **→** reveals the courts), and
  **Insights** (the trend across your groups, split by the warm-up answer, how strict each
  student was, and a few computed takeaways). **→**/**←** or a clicker move between tabs, and
  **F** is full screen. The charts use [Highcharts](https://www.highcharts.com), which is free
  for non-commercial and educational use; they load from a CDN, and if they can't, the cards
  still show every number.
- **Show students the results** (Settings) puts how the class leaned, grouped your way and
  labeled with your tags, on each student's last screen, next to their own answers. It updates
  on its own, so you can turn it on at the end of class and everyone sees it on their phone.
- **Accepting answers** freezes the results when you turn it off.
- **Download answers (CSV)** gives one row per anonymous student and one column per question.

## The Builder

The **Builder** tab holds everything students see, with a phone preview that follows what you're
editing: the welcome screen's text, the warm-up with the line above it ("First, about you") and the
line below it (what every question after it asks), the
question every scenario asks ("Is it hacking?"), and the scenarios, grouped. Each question has
a **tag** (a short name for your results), the text students see, optional details (always
shown), **more about this** (background students can open with a button), **notes for you**
(what to ask), and **the real case** (what it was, what really happened, the CFAA question,
whether it was hacking, how it came out, what's still open under current law, a citation,
and a "Learn more" link), which shows under Results, Cases, and on Present. Students never see tags,
notes, groups, or the real cases while they answer. Each group can have a line under its name,
and the scale's three labels are editable too. Rename a group by typing over its name, move groups and questions up and down, add a
scenario to a group, or start a new one; hide a question to keep its answers, or delete it to
remove them. **Save changes**, or ⌘S from any tab, saves it all at once. Line breaks you type show
on the site, and a blank line starts a new paragraph. Put `*asterisks*` around words to
italicize them.

**Settings → Load the starting questions** swaps your questions for the set in `questions.json`,
real cases included (answers to questions that stay are kept).

`questions.json` is only the starting set. To change the defaults for a fresh database, edit that
file. **Settings → Download questions (JSON)** saves the current set in the same format.

## Files

| File | What it does |
| --- | --- |
| `app.py` | The site: pages, the answer API, the shuffle, instructor sign-in, CSV download, fonts |
| `db.py` | Storage: SQLite locally, Postgres when `DATABASE_URL` is set |
| `dburl.py` | Checks a database connection string, for `deploy.sh` and the site |
| `questions.json` | The starting questions, with their tags, notes, and groups |
| `templates/` | The student page, the instructor page, sign-in, and `_icon.html` (the Lady Justice icon) |
| `public/static/lady-justice*.webp`, `favicon.png`, `apple-touch-icon.png` | Lady Justice, cut out of the instructor's drawing and made cyberpunk (a neon hologram grade, an RGB split, glitch lines, a robe that breaks into pixels, and on the dashboard a targeting box with a CFAA readout): settled versions (`-b`, `-c`, …), glitch frames (`-g1`, …), and the browser-tab and phone icons |
| `public/static/icon.js` | On the students' welcome screen only, flickers Lady Justice through a glitch burst every few seconds and onto another version of herself; she holds still everywhere else, and for anyone who asks for reduced motion |
| `public/favicon.ico` | The tab icon, for browsers that ask for `/favicon.ico` on their own |
| `public/static/style.css` | All styling, including the six themes |
| `public/static/student.js` | The one-question-per-page flow |
| `public/static/instructor.js` | Results, presenting, the Builder, and settings |
| `public/static/trend.js` | The trend chart, shared by the instructor and student pages |
| `public/static/pen.js` | The hand-drawn circle around the title's last word |
| `public/static/theme*.js` | The **Aa** menu (colors, font, text size), applied before the page appears |
| `deploy.sh`, `vercel.json`, `.vercelignore` | Publishing to Vercel |
| `tests/` | `.venv/bin/pip install -r requirements-dev.txt && .venv/bin/python -m pytest` |
