# CS&Law

**Computer Science and the Law** (BUSCOM 615), a seminar at Northwestern Pritzker School of Law, Fall 2026.
Created and designed, top to bottom, and taught by [Nathan Reitinger](https://www.law.northwestern.edu/faculty/profiles/nathanreitinger/).

**Site:** https://nathanreitinger.github.io/cs-and-law/

The site holds the course materials so another instructor can teach the course:

- **Lecture pages.** The slides from all nine lectures (665 slides; the backup slides at the end of lectures 1 and 6 are left out), shown one at a time with the links that were on each slide. Each demo, notebook, and site is attached to the slide where it was used, with a note on why it is shown and a preview. Each lecture's slides are also available as a PDF.
- **Demos.** Eight demos run in the browser with nothing to install.
- **Notebooks.** The four class notebooks, readable on the site one cell at a time or all at once, with a download button and links to the originals in Google Colab.
- **Syllabus**, with the reading list for every class.

## What is on the site

| Kind | Items |
| --- | --- |
| **Runs in the browser** | Peek inside `print("hi")`, Pass-the-Ball, Re-identify the survey, Hello, localhost (Wireshark replay), Pizza poll, Panopti, Group Python lab, Is it a hack? (class poll) |
| **Notebook** | Peek inside (notebook version), Data Basics, DBMS, Encryption |
| **Live site** | Roommates.com in the Wayback Machine, simsim, Gandalf, Dial-In 1986, Stack Smash Stepper |
| **Video** | Meredith Whittaker, NDSS 2024 keynote |
| **In-class activity** | Edit a web page in the browser, Spoons as an algorithm |

The four classroom apps (pizza poll, Panopti, group Python lab, class poll) are the Flask apps used in class. On this site each visitor gets a separate copy that runs in their own browser tab and resets on reload, so visitors do not see each other's entries. The demo page shows several students side by side (and, for the lab and the poll, the instructor), so one screen shows both ends of the app. To give a classroom one shared copy, run the app from its source code.

## How the in-browser demos work

GitHub Pages serves plain files; nothing on the site needs a server.

- **The classroom apps** (`assets/js/flaskbox-*.js`, `demos/sw.js`). [Pyodide](https://pyodide.org) (Python compiled to WebAssembly, loaded from jsDelivr) runs in a Web Worker. Flask and its dependencies load from `vendor/wheels/`, and the app's own files from `demos/<id>/app/`. Each pane on the demo page is an iframe. A service worker routes the iframe's requests to the worker, where Flask's test client answers them, with one cookie jar per pane. The app code is unchanged except for the small patches listed, with reasons, in `_build/sync_apps.py`.
- **The small demos** (`assets/js/pyrun*.js`, `assets/js/demo-*.js`) run short Python programs in a Pyodide worker that restarts itself after an endless loop.
- **Hello, localhost** is a byte-exact replay of the Wireshark capture made in class, so it needs no network.

## Slides

`slides/NN/NNN.webp` are the slides at 1920×1080, `slides/NN/t/` the thumbnails, and `slides/pdf/` image-only PDFs that keep the original link annotations. `_build/slides.json` holds each slide's links (URL and position) and text; the lecture pages use it to make the links on each slide clickable. The presentation schedule on lecture 8, slide 2 has the student names removed.

## Layout

```
index.html, syllabus.html, teach.html   built pages
classes/                                 one page per lecture (slide walkthrough)
slides/                                  slide images, thumbnails, and PDFs
demos/                                   one page per demo; demos/<id>/app/ holds a classroom app's code
notebooks/                               the class notebooks (.ipynb) and their pages
code/                                    small source files used by the demos
assets/                                  CSS, JS, font, images
vendor/wheels/                           Python wheels for the in-browser apps
_build/                                  the generator
```

## Rebuilding

The pages are generated from `_build/content.py` (classes, readings, demos, and the note on each item) and `_build/slides.json`. The notebook pages need mistune and Pygments:

```bash
pip install mistune pygments
python3 _build/build.py
```

To refresh the classroom apps from their source repositories (this needs the course folder, which holds those repositories, next to this one):

```bash
python3 _build/sync_apps.py
```

It copies only git-tracked files and leaves out databases, secrets, deploy scripts, and tests.

## Privacy

No cookies, analytics, or trackers. The site keeps the light/dark choice in the browser's local storage. Everything typed into a demo stays in the visitor's browser tab. Other sites are contacted only when a visitor uses something that needs them: Pyodide (jsDelivr) for the in-browser demos, YouTube (youtube-nocookie.com) to play the talk, a live site when it is previewed or opened, and Google Colab from an "Open in Colab" button.

## Third-party components

- Font: JetBrains Mono, under the SIL Open Font License (text in `assets/fonts/`).
- Pyodide (MPL 2.0), loaded from jsDelivr.
- Python wheels in `vendor/wheels/`, each with its license inside: Flask, Werkzeug, Jinja2, Click, ItsDangerous, python-dotenv (BSD-3-Clause), Blinker (MIT), ReportLab (BSD).
- Used only when building the notebook pages: mistune (BSD-3-Clause) and Pygments (BSD-2-Clause).
