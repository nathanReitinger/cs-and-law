# Panopti, hosted

Panopti, the privacy demo from Lecture 5, as a live website:
**https://panopti.nathan-reitinger.workers.dev**

It is the Flask app used in class (the course's week 5 folder), ported to a Cloudflare Worker. In the words of
the class README, it is "a two-version demonstration of online profiling, built to show the two waves of privacy
law as framed by Ari Waldman" ([The New Privacy Law](https://lawreview.law.ucdavis.edu/archives/55/online/new-privacy-law)).

Panopti is a mock NFT marketplace. The panel on the right shows, as it happens, what the server has collected about
the visitor and what it concluded from it. The buttons at the top switch versions:

- **v1 (notice and choice)**: a consent wall where closing counts as accepting, checkout fields stored as they are
  typed, inferences, and data passed to partners that are not named.
- **v2 (managerial)**: optional purposes off until switched on, checkout fields sent only when the order is placed,
  named recipients, and a *Your rights* tab that carries out Articles 13 to 22 (information, access as a PDF,
  rectification, erasure, restriction, portability as a JSON file, objection, automated decisions, withdrawing
  consent).

Every visitor has their own data. Nothing is shared between visitors, and there are no class sessions.

## Files

- `src/worker.js`: the routes, rate limits, and the visitor cookie. Every request for app data goes to the
  visitor's Durable Object.
- `src/visitor.js`: the `Visitor` Durable Object, one per visitor: the routes of `app.py`, retention, and erasure.
- `src/store.js`: the tables of `store.py`, held in memory and written to the Durable Object's SQLite database in
  batches.
- `src/profiler.js`, `src/narrate.js`, `src/ads.js`, `src/partners.js`, `src/policy_text.js`: ported from
  `profiler.py`, `narrate.py`, `ads.py`, `partners.py`, and `policy_text.py`, with the same wording.
- `src/pages.js`: `templates/index.html` and `templates/policy.html` as JavaScript functions.
- `src/util.js`, `src/json.js`: the Python behaviour the output depends on (`round()`, `"%.1f"`, `json.dumps`,
  `strftime`, and Flask's sorted JSON keys).
- `build.py`, `build/catalog.py`: `build/catalog.py` is the class `catalog.py`, unchanged. `python3 build.py`
  writes the 44 token pictures to `public/art/` and the rest of the catalogue to `src/catalog.json`. Rerun it after
  changing `build/catalog.py`, then deploy.
- `public/static/css/panopti.css`: unchanged.
- `public/static/js/panopti.js`, `public/static/js/observer.js`: the class scripts, with the changes listed below.
- `public/static/js/sar.js`: new. Draws the Article 15 pack in the browser.
- `wrangler.jsonc`: the Cloudflare settings.

The worker imports cookie and HTML helpers from `../_shared/rooms.js`.

## How it differs from the class version

Pages, text, look, and routes are the same. The JSON of every route was compared with the Flask app's output for
the same sequence of requests (both versions, every right, erasure, reset), and the policy pages and the Article 15
pack were compared as text. They differ only where listed here.

1. **It runs on Cloudflare** instead of a laptop with ngrok. Each visitor has a Durable Object with its own SQLite
   database, instead of one `panopti.db` for everyone. The page still calls it `panopti.db`. The row counts in the
   panel and `/api/db` are that visitor's rows; order numbers count that visitor's orders.
2. **The visitor cookie.** A random 32-character id in a cookie named `panopti_visitor` (7 days, renewed with every
   response, so it lasts as long as the visitor's data) replaces Flask's session cookie. The page also keeps the id
   in `sessionStorage` and sends it with its own requests in an `X-Panopti-Visitor` header, which stands in for the
   cookie where a browser blocks it inside a frame; a privacy notice or terms page opened from such a frame loads
   itself again with that id. Without an id, the server meets a stranger.
3. **Deletion.** Everything a visitor generated is deleted 7 days after their last visit. Erasure (Art. 17) runs the
   same steps and shows the same results as in class, including the rows it reports as retained, and then deletes the
   visitor's whole database, retained orders and suppression hash included. One row is left, the time erasure ran, so
   that for the next 7 days a page of the visitor still open in another tab cannot start the visitor again; it is
   deleted then. The browser is then a stranger, and the next request from it starts a new visitor, unless that
   request is a batch of what a page had collected (see below). A sentence under the top bar says this: "What you do
   on this page is sent to the course's server and deleted after 7 days, or when you use erasure (v2, Your rights);
   use made-up details at checkout."

   A page that is still open when its visitor's data is deleted reloads at its next poll or batch (`/api/feed` and
   `/api/observe` say when the visitor's session started), which for a hidden or unused page is when it is next shown
   or used, and starts as a first visit, consent wall included; the same happens when another tab of the same visitor
   resets the session, switches version, or uses erasure. If that happens again within a minute of the page's last
   such reload, the page shows the consent wall and the new session's state without reloading, and its running
   measures (scroll depth, mouse travel, and the like) carry on into the new visit. What such a page had waiting to
   be sent is dropped, not added to the new visit. After a reset or a version switch in another tab, a page in use
   learns of the change from the answer to a batch, and that batch has by then been stored in the new session.

   After erasure, the server drops a batch that carries the erased visitor's id (one already on its way, or one from
   a page in another tab), and a batch from a page whose visitor is not the one the browser's cookie names now
   (another tab has started a new visitor since). Its answer tells the page that its session has ended, and the page
   drops what it holds and reloads, as above. An answer to any other request that names a visitor other than the
   page's counts as such a change too; what the page sent on purpose with that request (a token opened, a checkout
   field typed in) goes to the visitor that answers it. If that request is the page's own reset or version switch,
   the page drops what it holds and carries on as the visitor that answered, without reloading, unless an answer to
   another of its requests then names yet another visitor. A page whose visitor was erased may have several requests
   on their way at once. While the browser sends no cookie (the tab that used erasure has not reloaded yet, or the
   browser refuses the cookie), each of them other than a batch is answered by a new visitor, and the page goes on as
   the last of them to answer; what a POST stored for the others (the device record, a cart change, or the reset
   itself) is not used and is deleted after 7 days. A page that has just loaded as a stranger (after erasure in
   another tab, say), with a new cookie, but uses the id its tab had kept is not such a page: until its first answer,
   its requests say so in an `X-Panopti-Kept` header, and what it sends goes to the new cookie's visitor.

   The tab that used erasure reloads when its receipt is closed in any way; in class, only Done reloaded it. From the
   moment erasure's last step is sent until that reload, the page sends nothing, so the visitor after the reload
   starts with nothing from before it. In class the page kept sending while the receipt was open, and the reload
   joined the new visitor those requests had started.
4. **Location and IP address** come from Cloudflare: the IP address the request came from, and Cloudflare's lookup of
   it (city, region, country, postal code). The approximate location in the panel uses that lookup, and the device
   record has one more entry, `ip_lookup`, with everything the lookup returned (including coordinates, network, and
   data centre). Where the lookup has no city, the browser's own guess from its time zone is used, as in class.
5. **Times** are shown in the time zone the visitor's browser reports (until it has, the one from Cloudflare's
   lookup), not the server's clock (Cloudflare's servers run on UTC). Appendix A of the access pack says
   "Timestamps are in the time zone your browser reported." instead of "Timestamps are server time."
6. **Fewer requests.** In class the page sent observations to `/api/observe` every 0.9 seconds, its cursor and scroll
   measurements to `/api/track` every 1.2 seconds (even when nothing had changed), and polled `/api/feed` and
   `/api/rewards` every 2 seconds. Now the measurements travel with the observations in one request to
   `/api/observe`, at most every 3 seconds and only when something is waiting. When the tab is hidden or the page is
   left (another address, Back or Forward, closing the tab, or closing the course site's preview), a last batch is
   sent at once with `keepalive`, even an empty one if a batch went out since the last such batch, so that the server
   writes what it holds (item 7). The activity-log poll runs every 3 seconds, is skipped while a panel update has
   just arrived or the previous poll has not answered (a poll gives up after 30 seconds), and stops while the tab is
   hidden. After 30 minutes without input (moving or clicking the mouse, the wheel, a key, a touch, or switching back
   to the window), the page sends the same last batch, and then the poll and the batches wait; the next input, or
   showing the tab, brings the poll back at once, and the batches once it has answered. Scrolling and focus inside
   the page do not count as input, because the panel's own updates can cause them with nobody there. This is the rule
   the course's other hosted apps follow (`../_shared/public/_session/bar.js`), except that a hidden tab stops at
   once instead of after 2 minutes. `/api/feed` now also returns the points meter, and the whole panel when the log
   has moved or a minute has passed, so `/api/rewards` and `/api/state` are no longer polled. As a result the panel's
   cursor readout moves every 3 seconds instead of every 1.2. `/api/track` and `/api/rewards` still work.
7. **Tracking data is written in batches.** Signals and the cursor, scroll, view, and search measurements
   (`/api/observe`, `/api/track`) are kept in memory and written to SQLite during a later request: when the page's
   next request comes 20 seconds or more after it last sent something, when the page is hidden, left, or unused for
   30 minutes (its last batch says so), or 2 minutes after the first unwritten change if the page never goes quiet.
   Everything else that changes a visitor's data is written before the response is sent: opening a token, the cart,
   v1 checkout keystrokes, the wallet, ad impressions and clicks, the device record, a version switch, reset, consent
   choice, order, reward, export, access pack, and every right. Cloudflare drops a Durable Object from memory about
   10 seconds after its last request, so if a page stops without sending its last batch (a browser crash or a lost
   connection, say), or Cloudflare restarts the object (after a deploy, for example), up to 2 minutes of tracking
   data is not written. Point awards for the same reason between two writes share one row, so the `points` row counts
   (in the database panel and in erasure's results) are lower than in class; the point totals are the same.
8. **Limits.** At most, per visitor: 300 identity values, 500 searches, 200 orders, 3,000 events, 50 exports, 3,000
   point awards, 3,000 ad events, 3,000 observations, and 400 distinct signals (120 per request). The device record
   keeps only the fields the page sends, with long values cut. Requests over 512 KB are refused. Page loads, and
   requests from a browser without an id, are limited to 600 a minute from one address; everything a known visitor's
   page sends is limited to 300 a minute per visitor, so a classroom behind one address does not share one
   allowance. Over a limit, API routes answer `429` with a JSON error, which the page ignores (the next batch carries
   the data). A POST from another site (`Origin` not this site) is refused with `403`.
9. **Downloads.** The Art. 20 export and the Art. 15 pack are fetched by the page and saved as files, so they carry
   the visitor id where the cookie is blocked. The export is the same file, `panopti-data-export.json`.
10. **The Art. 15 pack is drawn in the browser.** In class, `sar_pdf.py` built it on the server with reportlab. Here
    `/api/rights/sar.json` (new) returns the same data, and `public/static/js/sar.js` draws it with
    [jsPDF](https://github.com/parallax/jsPDF) 4.2.1, which the page loads from jsDelivr, with a fixed version and an
    integrity hash, only when someone asks for a pack. Sections, appendices, and wording are those of `sar_pdf.py`
    (except the sentence in item 5), with the same page size, margins, fonts, colours, and tables. Compared with the
    class pack for the same visit, every line breaks at the same word, and 99% of words are within 1.5 points of
    their place in the class pack; the packs differ where the data differs (the `ip_lookup` entry of item 4, which
    in that test added a page, and the location). Characters the standard PDF fonts cannot print (emoji, for
    example) print as `?`. The file's producer field names jsPDF instead of ReportLab. The reference number is
    taken from a hash of the visitor id instead of Python's `hash()`, which changed every time the server
    restarted. Appendix H lists the tables and columns from the table definitions, since a table is created only
    when something is first written to it. `/api/rights/sar.pdf` now returns a page that builds the pack and
    downloads it.
11. **Token pictures** are made once by `build.py` and served as files from `/art/<id>.svg`, instead of drawn on each
    request.
12. **Smaller changes.** In v1, the page sends its keystroke requests one at a time, in order; sent all at once over
    the internet, they could arrive out of order, and a partly typed value would be the one kept. `/favicon.ico`
    answers `204` instead of `404`, so the browser console stays clean. Flask's alphabetical JSON key order is kept,
    so the panel lists sections in the same order. `config.py` and `tunnel.py` (the port, the ngrok tunnel, and
    Flask's secret key) are gone.

## Deploy your own copy

You need a Cloudflare account (the free plan is enough) and Node.js. Keep this folder next to `../_shared`.

```bash
cd hosted/panopti
npx wrangler login
npx wrangler deploy
```

The site will be at `https://panopti.<your-subdomain>.workers.dev`. The rate-limit `namespace_id` values in
`wrangler.jsonc` must be unique within your Cloudflare account; change them if another worker of yours uses 2201
or 2203.

To run it on your own computer: `npx wrangler dev`. Started with `npx wrangler dev --var DEV:1`, it also has
test-only addresses for the current visitor: `/__dev/stats` (rows written and table sizes), `/__dev/flush`,
`/__dev/evict` (drop what is held in memory), `/__dev/age?days=8` (pretend the last visit was 8 days ago), and
`/__dev/alarm` (run the deletion check now).

## Free-plan use

The free plan allows, each day: 100,000 worker requests; and for Durable Objects 100,000 requests, 100,000 rows
written, 5 million rows read, and 13,000 GB-s of duration. The allowances are shared by every app on the account.

Measured with `wrangler dev` and headless Chrome acting as one student for 20 minutes: 3 minutes of browsing, a v1
checkout typed at a normal pace, v2 with four rights, then 13 minutes of listening with the tab open, an occasional
mouse movement, and three 30-second visits to another tab. The page made 423 requests to the app (227 activity-log
polls, 121 observation batches, 53 checkout keystrokes in v1, 22 others), each one worker request and one Durable
Object request, and the visitor's database had 297 rows written. Scripts, styles, and token pictures are static
files, which do not run the worker and are not counted. That measurement was made before deliberate actions were
written at once (item 7), which adds rows: in a shorter scripted session with the same 53-keystroke v1 checkout,
two tokens added to the cart, one token opened, and four rights, the visitor's database had 245 rows written
before that change and 375 to 380 after, mostly one more row per checkout keystroke. The rows-written line below
adds that difference, about 135 rows per student.

| For 40 students, 20 minutes each | Use | Share of the daily allowance |
|---|---|---|
| Worker requests | about 17,000 | 17% |
| Durable Object requests | about 17,000 | 17% |
| Rows written | about 17,000 | 17% |
| Rows read | under 50,000 | under 1% |
| Duration | under 100 GB-s | under 1% |

A tab that is hidden, or visible but untouched for 30 minutes, sends nothing after its last batch until it is shown
or used again. A visitor who never stops moving the mouse and clicking sends about 23 requests a minute; in a
6-minute test such a visitor's rows were written at a rate of about 1,700 an hour. The Durable Object sets no timers,
so between requests it can hibernate and is not billed for duration.
