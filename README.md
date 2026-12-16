# CS&Law

**Computer Science and the Law** (BUSCOM 615), a seminar at Northwestern Pritzker School of Law, first taught in Fall 2026.
Designed, top to bottom, and taught by [Nathan Reitinger](https://www.law.northwestern.edu/faculty/profiles/nathanreitinger/).

**Site:** https://nathanreitinger.github.io/cs-and-law/

The site is the course, laid out so another instructor can pick it up: the outline of all thirteen sessions, the readings for each class, the syllabus, and every demo used in class, working.

## The demos

Eighteen demos, from nine classes. Every one of them works without installing anything.

| Kind | What it means | Demos |
| --- | --- | --- |
| **Runs here** | The real code runs inside the visitor's browser. No server, no setup. | Peek inside `print("hi")`, Pass the Ball, Re-identify the survey, Hello localhost, Pizza poll, Panopti, Group Python lab, Is this hacking? |
| **Live site** | Already online; open the link. | Roommates.com 2007 (Internet Archive), simsim, Gandalf, Dial-In 1986, Stack Smash Stepper |
| **Notebook** | Read it on the site, or run it with one click in Google Colab. | Data basics, Databases & re-identification, Encryption hands-on (plus the notebook version of Peek inside) |
| **In the room** | Unplugged activities, with instructions. | Spoons as an algorithm, Edit the page you are reading |

The four classroom apps (pizza poll, Panopti, group Python lab, hacking poll) are the same Flask apps used in class. On this site each visitor gets a private copy that runs in their own browser tab and resets on reload, so two visitors never see each other's votes. The demo page shows several students side by side (and, for the lab and the poll, the instructor), so one screen shows both ends of the system.

## How "runs here" works

Nothing on this site needs a server; GitHub Pages serves plain files.

- **The classroom apps** (`assets/js/flaskbox-*.js`, `demos/sw.js`). [Pyodide](https://pyodide.org) (Python compiled to WebAssembly, loaded from jsDelivr) runs in a Web Worker. Flask and its dependencies load from `vendor/wheels/`, and the app's own files from `demos/<id>/app/`. Each pane on the demo page is an iframe. A service worker routes the iframe's requests to the worker, where Flask's test client answers them, with one cookie jar per pane. The app code is unchanged except for the few small patches listed, with reasons, in `_build/sync_apps.py`.
- **The small demos** (`assets/js/pyrun*.js`, `assets/js/demo-*.js`) run short Python programs in a Pyodide worker that restarts itself after an endless loop.
- **Hello localhost** is a byte-exact replay of the Wireshark capture made in class, so it needs no network at all.

## Layout

```
index.html, syllabus.html, teach.html   built pages
classes/                                 one page per class
demos/                                   one page per demo; demos/<id>/app/ holds a classroom app's code
notebooks/                               the class notebooks (.ipynb) and their read-only previews
code/                                    small source files used by the demos
assets/                                  CSS, JS, fonts, images
vendor/wheels/                           Python wheels for the in-browser apps
_build/                                  the generator (Python standard library only)
```

## Rebuilding

The pages are generated from `_build/content.py` (the course: classes, readings, demos) by a standard-library Python script:

```bash
python3 _build/build.py
```

To refresh the classroom apps from their source repositories (this needs the course folder, which holds those repositories, next to this one):

```bash
python3 _build/sync_apps.py
```

It copies only git-tracked files and leaves out databases, secrets, deploy scripts, and tests.

## Privacy

No cookies, trackers, or analytics. Everything typed into a demo stays in the visitor's browser tab. The only third-party requests are for Pyodide (from jsDelivr) and, on a notebook's "Open in Colab" button, Google Colab.

## Third-party components

- Fonts: Instrument Serif, Newsreader, and JetBrains Mono, under the SIL Open Font License (texts in `assets/fonts/`).
- Pyodide (MPL 2.0), loaded from jsDelivr.
- Python wheels in `vendor/wheels/`, each with its license inside: Flask, Werkzeug, Jinja2, Click, ItsDangerous, python-dotenv (BSD-3-Clause), Blinker (MIT), ReportLab (BSD).
