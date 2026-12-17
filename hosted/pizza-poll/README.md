# Pizza poll, hosted

The pizza poll from Lecture 4 (Section 230), "What Pizza Should We Order?", as a live website:
**https://pizza-poll.nathan-reitinger.workers.dev**

It is the Flask app used in class (the course's week 4 folder; source at
[nathanReitinger/roommates.com-demo](https://github.com/nathanReitinger/roommates.com-demo)), ported to a
Cloudflare Worker.

Voters pick a 1st and a 2nd choice. The menu at the top switches between four variants, which are four
separate polls (`/?variant=...`):

- **#1 `fixed`**: exactly four pizzas (Margherita, Pepperoni, Hawaiian, Veggie Supreme), and nothing else can be picked.
- **#2 `open`**: no preset list. Every option is typed in by a voter ("Other"), and it stays in the list for everyone after that.
- **#3 `filtered`**: like `open`, but every new submission has a 1-in-3 chance of being rejected at random. The popup says so.
- **#4 `hawaiian`**: the four pizzas of `fixed`, ranked by the formula S = (V + β) × ω. Hawaiian has weight 10 and baseline 1;
  the others have weight 1 and baseline 0. The formula and every pizza's weight, baseline, and votes are shown.

In `fixed`, `open`, and `filtered`, a 1st choice is worth 2 points and a 2nd choice 1 point. Results refresh every 4 seconds.
Anyone can close a poll or reset it, as in class.

## Files

- `src/worker.js`: the routes, and the `Room` Durable Object that holds one room's four polls.
- `src/poll.js`: the variants and the scoring, ported from `app.py`.
- `src/templates.js`: `templates/index.html` and `templates/_results.html` as JavaScript functions.
- `public/static/style.css`: the app's stylesheet, unchanged.
- `public/_session/bar.js`: the class-session bar, copied from `../_shared/public/_session/`.
- `wrangler.jsonc`: the Cloudflare settings.

The worker imports `../_shared/rooms.js`, which provides the public room and class sessions.

## How it differs from the class version

Pages, text, look, and routes are the same. The HTML was compared with the Flask app's output, byte for byte, for every
variant and state; it differs only where listed here.

1. **It runs on Cloudflare** instead of a laptop with ngrok. Each room is a Durable Object that keeps its four polls in memory
   and writes to its SQLite database only when a vote, a new pizza, closing, or resetting changes something.
2. **Rooms.** Everyone starts in the public room, which is emptied every day at 09:00 UTC (3 a.m. in Chicago in winter,
   4 a.m. in summer). Anyone can start a class session: a private copy with a five-character code, a join link, and a QR code.
   A session is deleted 30 days after it was last used. A small bar in the bottom right corner of the page shows the room
   and has these controls. In class there was one poll per running server.
3. **Flash messages** ("Your 1st and 2nd choice must be different pizzas.", the filtered popup, and the others) are no longer
   kept in Flask's session cookie. The redirect after a vote carries a one-time code in the address (`&flash=...`), and the
   message waits in memory for at most two minutes. The app sets no cookies of its own; the only cookies are the class-session
   cookies from `rooms.js`, set when someone starts or joins a session.
4. **Three additions to the page:** the results refresh is skipped while the tab is hidden
   (`if (document.hidden) return;`); `<link rel="icon" href="data:,">`, so browsers do not request `/favicon.ico`, which
   does not exist (the tab shows the browser's default icon, as before); and the worker adds the session bar's `<script>`
   tag. The same empty icon link is added to the pages from `rooms.js` (start a session, unknown code).
5. **The name in the filtered popup is cut to 40 characters,** the same limit as a name that is accepted. A browser's text box
   already stops at 40, so this only matters for requests sent another way.
6. **Limits:** 600 requests a minute from one address for pages and votes, and a separate 600 a minute for the results
   refresh; 10 new class sessions a minute from one address. Form posts over 64 KB are refused.
7. **Storage details** that are not visible: votes are stored without a time; the four fixed pizzas are part of the code
   rather than database rows; closing a closed poll or resetting an empty one writes nothing.
8. **Error pages** (404, 405, 500) have Flask's text. The command-line options (`--port`, `--ngrok`) are gone.

## Deploy your own copy

You need a Cloudflare account (the free plan is enough) and Node.js. Keep this folder next to `../_shared`.

```bash
cd hosted/pizza-poll
npx wrangler login
npx wrangler deploy
```

The poll will be at `https://pizza-poll.<your-subdomain>.workers.dev`. The rate-limit `namespace_id` values in
`wrangler.jsonc` must be unique within your Cloudflare account; change them if another worker of yours uses 2101 or 2102.

To run it on your own computer: `npx wrangler dev`. Started with `npx wrangler dev --var DEV:1`, it also has a test-only
address, `/__dev/alarm`, which runs the current room's daily reset now (`/__dev/alarm?expire=1` deletes a class session as
if it had not been used for 30 days).

## Free-plan use

Estimate for 40 students using it for 20 minutes, with their tabs open the whole time:

- Results refresh: 40 × 300 = 12,000 requests to the worker and 12,000 to the room's Durable Object. These read nothing from SQLite.
- Joining, switching variants, voting (each vote is a post and a page load): about 800 more of each.
- SQLite rows written: about one per vote and one per new pizza (roughly 300), plus one per deleted row when a poll is reset.

That is about 13% of the free plan's daily 100,000 worker requests and 100,000 Durable Object requests, and under 1% of
its 100,000 rows written. Tabs in the background and locked phones do not refresh, so real use is lower.
