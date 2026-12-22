# CS&Law

**Computer Science and the Law** (BUSCOM 615), a seminar at Northwestern Pritzker School of Law, Fall 2026.
Created and designed, top to bottom, and taught by [Nathan Reitinger](https://www.law.northwestern.edu/faculty/profiles/nathanreitinger/).

**Site:** https://nathanreitinger.github.io/cs-and-law/

The site holds the course materials so another instructor can teach the course:

- **Syllabus.** The nine classes, each with its Tech and Law parts, and the reading list for every class.
- **Lectures.** The slides from all nine lectures (647 slides; the backup slides at the end of lectures 1 and 6 and the housekeeping slides on course logistics are left out), shown one at a time with the links that were on each slide. Each demo is attached to the slide where it was used. Each lecture's slides are also available as a PDF.
- **All demos.** The 14 demos used in class, listed by lecture, each with what it teaches and how it was used in class.
- **Admin.** The Scheduler, the app that made the schedule for the student presentations (classes 10 through 13), and how an instructor gets access to each of the course's sites.

## The demos

| Kind | Demos |
| --- | --- |
| **Live site** | Pizza poll, Panopti, Group Python lab, Is it a hack? (class poll), simsim, Gandalf, Dial-In 1986, Stack Smash Stepper |
| **Notebook** (opens in Google Colab) | Peek inside `print("hi")`, Data Basics, DBMS, Encryption |
| **On this site** | Pass-the-Ball, Hello, localhost (Wireshark replay) |

The lecture pages also show material that is not a demo: Roommates.com in the Wayback Machine, Meredith Whittaker's NDSS 2024 keynote, editing a web page in the browser, and Spoons as an algorithm.

## The classroom apps (`hosted/`)

In class, the pizza poll, Panopti, the Group Python lab, and the class poll were Flask apps that ran on the instructor's laptop and were reached through temporary ngrok addresses. Each is now its own website on Cloudflare Workers, with its data in a Durable Object:

| App | Lecture | Address | Folder | Class version | Class sessions |
| --- | --- | --- | --- | --- | --- |
| Pizza poll | 4 | https://pizza-poll.nathan-reitinger.workers.dev | `hosted/pizza-poll` | [roommates.com-demo](https://github.com/nathanReitinger/roommates.com-demo) | Yes |
| Panopti | 5 | https://panopti.nathan-reitinger.workers.dev | `hosted/panopti` | [privacyWaves](https://github.com/nathanReitinger/privacyWaves) | No; each visitor has a separate copy |
| Group Python lab | 6 | https://python-lab.nathan-reitinger.workers.dev | `hosted/python-lab` | [ML-basics-groupCoding](https://github.com/nathanReitinger/ML-basics-groupCoding) | Yes |
| Is it a hack? (class poll) | 9 | https://is-this-hacking.nathan-reitinger.workers.dev | `hosted/is-this-hacking` | — | Yes |

**Class sessions.** The pizza poll, the Group Python lab, and the class poll have class sessions. The instructor opens the site, presses **Start a class session** in the bar at the bottom of the page, and shares the session's link, five-character code, or QR code with the class. Each session is a separate copy of the app, and the person who started it gets the instructor view. Without a session, everyone shares the public copy, which is emptied every day at 09:00 UTC. A class session is deleted a year after it was last used, or when its instructor deletes it from the bar. Panopti gives each visitor a separate copy.

**Pages left open.** A page nobody uses stops refreshing: after 30 minutes without mouse movement, a click, a key press, a mouse-wheel scroll, or a touch, or after 2 minutes in a hidden tab, it waits until someone uses it again. The four apps share Cloudflare's free daily allowance (100,000 requests) with each other, so a forgotten tab must not use it up. If the browser has since moved to another class session in another tab, or the session has ended or been emptied, a page left open shows a notice with a Reload button and saves nothing more.

`hosted/_shared/` holds the session code the three apps share (`rooms.js`), the session bar (`public/_session/bar.js`), and the QR code encoder the bar uses (`public/_session/qr.js`). Each app's folder has a README that lists what changed from the version used in class and how to deploy it. Deploying needs a Cloudflare account; the free plan is enough. For example:

```bash
cd hosted/pizza-poll
npx wrangler deploy
```

## Instructor access

- **Gandalf:** its answer key (every password, a message that beat each level, and why each defense fails) is behind an instructor password. Instructors can get the password by emailing Nathan Reitinger; the address is on his [faculty profile](https://www.law.northwestern.edu/faculty/profiles/nathanreitinger/). Once it is entered, that browser stays unlocked until "Lock it again".
- **Pizza poll, Group Python lab, and Is it a hack?:** no login. Whoever starts a class session is its instructor; the bar's **Copy instructor link** opens the session as its instructor on another device. In the public copy, the instructor pages are open to everyone.
- **Panopti:** no instructor view; each visitor gets their own copy.
- **Scheduler:** each professor signs in with their own school email and a one-time code; there is no shared login.

## Admin: the Scheduler

The Admin page (`admin.html`) describes the [Scheduler](https://scheduler-lottery.vercel.app), the app that made the schedule for the student presentations: students rank the presentation days, and deferred acceptance (via the [`matching`](https://github.com/daffidwilde/matching) package) gives each student a day as high on their list as the seats allow. Any professor with a school email can use it. Its code is at [scheduler-lottery/scheduler](https://github.com/scheduler-lottery/scheduler); it runs on Vercel with a Supabase database, separately from this repository.

Supabase's free plan pauses a database after a week with too little activity. Besides the Scheduler's own daily job, `hosted/scheduler-keepalive/` is a Cloudflare Worker with no address of its own that opens the Scheduler's health page every hour; each visit queries the database and records the visit. Its README explains why, and what is still not certain.

## The demos on this site

- **Pass-the-Ball** runs the class's two programs (`code/week2/v.py` and `v_correct.py`) in the browser with [Pyodide](https://pyodide.org) (Python compiled to WebAssembly, loaded from jsDelivr) in a Web Worker that restarts itself after an endless loop (`assets/js/pyrun*.js`, `assets/js/demo-ball.js`).
- **Hello, localhost** is a byte-exact replay of the Wireshark capture made in class (`assets/js/demo-packets.js`, `code/week4/index.html`), so it needs no network.

## Notebooks

`notebooks/` holds the four class notebooks (.ipynb). The site links each one to Google Colab: notebooks 02, 03, and 08 to the Colab copies linked on the slides, and notebook 01 (transcribed from lecture 1, slides 60–62, since no link to it was shared in class) through Colab's GitHub viewer. Each can also be downloaded.

## Slides

`slides/NN/NNN.webp` are the slides at 1920×1080, `slides/NN/t/` the thumbnails, and `slides/pdf/` image-only PDFs that keep the original link annotations. `_build/slides.json` holds each slide's links (URL and position) and text; the lecture pages use it to make the links on each slide clickable. The housekeeping slides are left off the site: lecture 1's Housekeeping section (slides 2–12: an introduction of the instructor and the course, the paper, grading, and communications), slide 2 of lectures 2, 4, 5, and 8, lecture 6's slides 2–3, and lecture 7's slide 3, all on course logistics. Their pictures are not in `slides/`, their text and links are blank in `_build/slides.json`, the PDFs leave them out, and the viewer skips them. The other slides keep their numbers, in the PDFs as page labels (`HIDDEN` in `_build/build.py`).

## Layout

```
index.html, syllabus.html,  built pages
admin.html
classes/                    one page per lecture (slide walkthrough)
slides/                     slide images, thumbnails, and PDFs
demos/                      the "All demos" page and the two demos that run on this site
notebooks/                  the class notebooks (.ipynb)
code/                       source files used by the demos on this site
hosted/                     the four classroom apps, each a Cloudflare Workers site
assets/                     CSS, JS, fonts, images
_build/                     the generator
```

## Rebuilding

The pages are generated from `_build/content.py` (classes, readings, demos, and what each demo teaches) and `_build/slides.json`, using only the Python standard library (Python 3.9 or later):

```bash
python3 _build/build.py
```

`python3 _build/check_links.py` checks that every link, image, and script inside the site exists, including the #anchors and slide numbers that links point to.

## Privacy

The course site sets no cookies and has no analytics or trackers. It keeps the light/dark choice in the browser's local storage. What a visitor types into Pass-the-Ball stays in their browser tab. Other sites are contacted only when a visitor uses something that needs them: Pyodide (jsDelivr) for Pass-the-Ball, YouTube (youtube-nocookie.com) to play the talk, a live site when it is previewed or opened, and Google Colab from an "Open in Colab" button.

The classroom apps store what their pages send them, in Cloudflare Durable Objects:

- **Pizza poll:** the votes (without a time) and the pizza names voters type in.
- **Group Python lab:** group names, each group's code and submissions, and the assignments as the instructor edits them.
- **Class poll:** the answers, each tied to a random participant id kept in a cookie. It stores no names and no IP addresses.
- **Panopti:** what its page collects about the visitor, which is what the demo is about: device details, clicks, cursor and scroll measurements, searches, the cart, checkout fields, the IP address, and Cloudflare's estimate of where that address is. All of it is deleted 7 days after the visitor's last visit, or at once when the visitor uses the erasure right.

The public copies are emptied every day at 09:00 UTC, and a class session is deleted a year after it was last used, or at once when its instructor deletes it. Request logs (Workers observability) are off for all four apps. The rate limits count requests per IP address in Cloudflare's rate limiter; apart from Panopti's visitor records, the apps do not store addresses. The cookies are the class-session cookies (`room`, `rk`), the lab's group name, the class poll's participant id (`hq_pid`), and Panopti's visitor id (`panopti_visitor`). The pizza poll, Panopti, and the lab load fonts from Google Fonts, and the apps load scripts from jsDelivr and cdnjs (listed below); those services receive the visitor's IP address.

## Third-party components

- Fonts: Geist and JetBrains Mono, served from this site under the SIL Open Font License (texts in `assets/fonts/`).
- Pyodide (MPL 2.0), loaded from jsDelivr by Pass-the-Ball and the Group Python lab.

The classroom apps also use:

- qrcode 1.5.4 (lib/core) and dijkstrajs 1.0.3 (MIT), bundled in `hosted/_shared/public/_session/qr.js` for the session bar's QR codes.
- KaTeX 0.16.9 (MIT), loaded from jsDelivr by the pizza poll.
- jsPDF 4.2.1 (MIT), loaded from jsDelivr by Panopti when a visitor asks for the access pack.
- CodeMirror 5.65.16 (MIT), loaded from cdnjs by the Group Python lab.
- Yjs and its CodeMirror binding (MIT), bundled in `hosted/python-lab/public/static/yjs-bundle.js`, as in the class version.
- Highcharts 11.4.8, loaded from jsDelivr by the class poll. Highcharts is not open source; non-commercial use falls under Highsoft's separate non-commercial terms (see https://www.highcharts.com/license).
- Fonts from Google Fonts (SIL Open Font License): Sora and Work Sans (pizza poll); Playfair Display, Source Sans 3, and IBM Plex Mono (Panopti); Bricolage Grotesque and JetBrains Mono (Group Python lab).
