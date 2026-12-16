"""Is This Hacking? An anonymous yes/no poll for class.

Students open the site's address and answer one scenario per page. Each
browser gets a random ID in a cookie; no names, logins, or IP addresses are
stored. The instructor signs in at /instructor to watch results come in,
present them, and edit the questions.

Run it locally:
    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
    .venv/bin/python app.py          # then open http://127.0.0.1:5055
"""

from __future__ import annotations

import csv
import hashlib
import hmac
import io
import json
import math
import os
import random
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from functools import wraps
from pathlib import Path

from dotenv import load_dotenv

HERE = Path(__file__).resolve().parent
load_dotenv(HERE / ".env")

from flask import (  # noqa: E402
    Flask,
    Response,
    abort,
    g,
    jsonify,
    make_response,
    redirect,
    render_template,
    request,
    send_from_directory,
    session,
    url_for,
)
from werkzeug.middleware.proxy_fix import ProxyFix  # noqa: E402

import db  # noqa: E402
from markupsafe import Markup, escape  # noqa: E402

IS_VERCEL = bool(os.environ.get("VERCEL"))
FONT_DIR = HERE / "public" / "fonts"
SITE_FONTS = (
    "roslindale-variable.woff2",
    "yalenew-roman.woff2",
    "yalenew-italic.woff2",
    "yalenew-bold.woff2",
    "yalenew-bolditalic.woff2",
)
PRELOAD_FONTS = ("roslindale-variable.woff2", "yalenew-roman.woff2")
MAX_FONT_BYTES = 600 * 1024
THEMES = ("auto", "paper", "night", "legal", "blueprint", "purple", "terminal")
FONTS = ("yalenew", "roslindale", "sans", "georgia", "mono")
TEXT_SIZES = ("s", "m", "l", "xl")
PID_COOKIE = "hq_pid"
PID_RE = re.compile(r"[A-Za-z0-9_-]{16,64}")
QID_RE = re.compile(r"[A-Za-z0-9_-]{1,64}")
FIELD_LIMITS = {
    "tag": 40,
    "title": 400,
    "body": 2000,
    "extra": 2000,
    "notes": 2000,
    "case_name": 160,
    "event": 2000,
    "legal_question": 1200,
    "outcome": 1200,
    "open_questions": 2000,
    "cite": 300,
    "link": 500,
    "group": 60,
}
FIELD_NAMES = {
    "tag": "tag",
    "title": "question",
    "body": "details",
    "extra": "“more about this” text",
    "notes": "notes",
    "case_name": "real case’s name",
    "event": "“what really happened”",
    "legal_question": "CFAA question",
    "outcome": "“how it came out”",
    "open_questions": "“still open”",
    "cite": "citation",
    "link": "“learn more” link",
    "group": "group",
}
SETTING_LIMITS = {
    "course": 120,
    "title": 120,
    "intro": 600,
    "frame": 120,
    "warmup_label": 80,
    "warmup_next": 200,
    "scale_low": 60,
    "scale_mid": 60,
    "scale_high": 60,
}
REQUIRED_SETTINGS = {
    "title": "The welcome title can’t be empty.",
    "frame": "The question every scenario asks can’t be empty.",
}
MAX_QUESTIONS = 200

app = Flask(__name__, static_folder="public/static", static_url_path="/static")
app.config.update(
    SESSION_COOKIE_NAME="hq_instructor",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=IS_VERCEL,
    PERMANENT_SESSION_LIFETIME=timedelta(days=30),
    MAX_CONTENT_LENGTH=4 * 1024 * 1024,
)
app.json.sort_keys = False
app.json.ensure_ascii = False

# Every deploy gets its own version on the stylesheet and script addresses, so
# a phone that kept the page open loads the new ones instead of stale copies.
ASSET_VERSION = hashlib.sha256(
    (os.environ.get("VERCEL_DEPLOYMENT_ID") or os.environ.get("VERCEL_URL") or str(time.time())).encode()
).hexdigest()[:10]


@app.url_defaults
def _versioned_static(endpoint, values):
    if endpoint == "static" and "v" not in values:
        values["v"] = ASSET_VERSION
if IS_VERCEL:
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self' https://cdn.jsdelivr.net",
        "style-src 'self'",
        "font-src 'self'",
        "img-src 'self' data:",
        "connect-src 'self'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
    ]
)


# ------------------------------------------------------------------ plumbing


@app.before_request
def _prepare():
    db.ensure_ready()
    if not app.secret_key:
        app.secret_key = os.environ.get("SECRET_KEY") or db.get_setting("secret_key")
    # Every change goes through fetch() with this header. A form on another
    # site can't add it, so it can't make changes with a visitor's cookies.
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.path.startswith("/api/"):
        if request.headers.get("X-Requested-With") != "hq":
            return jsonify(error="bad_request", message="This request is missing a header the site needs."), 400
    return None


@app.after_request
def _headers(resp):
    resp.headers.setdefault("Content-Security-Policy", CSP)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    resp.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.endpoint not in ("static", "site_font"):
        resp.headers.setdefault("Cache-Control", "no-store")
    return resp


def settings() -> dict:
    if "settings" not in g:
        g.settings = db.get_settings()
    return g.settings


def default_theme() -> str:
    theme = settings().get("theme", "auto")
    return theme if theme in THEMES else "auto"


def instructor_password() -> str:
    return os.environ.get("INSTRUCTOR_PASSWORD", "")


def _password_tag(password: str) -> str:
    # Stored in the sign-in cookie. Changing INSTRUCTOR_PASSWORD changes the
    # tag, which signs everyone out.
    return hmac.new((app.secret_key or "").encode(), password.encode(), hashlib.sha256).hexdigest()[:24]


def is_instructor() -> bool:
    password = instructor_password()
    tag = session.get("instructor")
    return bool(password) and isinstance(tag, str) and hmac.compare_digest(tag, _password_tag(password))


def instructor_api(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not is_instructor():
            return jsonify(error="signed_out", message="You’re signed out. Reload the page and sign in again."), 401
        return view(*args, **kwargs)

    return wrapper


_fonts = {"at": -1e9, "local": frozenset(), "uploaded": frozenset()}


def _font_sources() -> dict:
    if time.monotonic() - _fonts["at"] > 60:
        local = frozenset(name for name in SITE_FONTS if (FONT_DIR / name).is_file())
        try:
            uploaded = frozenset(name for name in db.asset_names() if name in SITE_FONTS)
        except Exception:
            uploaded = frozenset()
        _fonts.update(at=time.monotonic(), local=local, uploaded=uploaded)
    return _fonts


def font_status() -> list[dict]:
    sources = _font_sources()
    return [
        {"name": name, "status": "folder" if name in sources["local"] else "uploaded" if name in sources["uploaded"] else "missing"}
        for name in SITE_FONTS
    ]


@app.context_processor
def _template_globals():
    try:
        s = settings()
    except Exception:  # an error page still renders when the database is down
        s = dict(db.DEFAULT_SETTINGS)
    sources = _font_sources()
    have = sources["local"] | sources["uploaded"]
    return {
        "default_theme": s["theme"] if s.get("theme") in THEMES else "auto",
        "default_font": s["font"] if s.get("font") in FONTS else "yalenew",
        "default_size": s["text_size"] if s.get("text_size") in TEXT_SIZES else "m",
        "preload_fonts": [url_for("site_font", name=name) for name in PRELOAD_FONTS if name in have],
        "s": s,
    }


def student_order(questions: list[dict], participant_id: str, shuffle: bool) -> list[dict]:
    """The order one student sees: the warm-ups first, as listed, then the
    scenarios, shuffled the same way every time for the same student, so a
    reload doesn't reshuffle."""
    warmups = [q for q in questions if q["kind"] == "warmup"]
    scenarios = [q for q in questions if q["kind"] != "warmup"]
    if shuffle:
        seed = int(hashlib.sha256(participant_id.encode()).hexdigest()[:16], 16)
        random.Random(seed).shuffle(scenarios)
    return warmups + scenarios


def public_questions(participant_id: str) -> list[dict]:
    """What a student's browser gets: the question itself. Tags, notes, and
    groups are the instructor's (groups would give the game away)."""
    questions = student_order(db.list_questions(), participant_id, settings()["shuffle"] == "1")
    return [{k: q[k] for k in ("id", "kind", "title", "body", "extra")} for q in questions]


def group_order(questions: list[dict]) -> list[str]:
    """Groups in the order they first appear among the scenarios."""
    seen = []
    for q in questions:
        if q["kind"] != "warmup" and q["group"] and q["group"] not in seen:
            seen.append(q["group"])
    return seen


def group_notes() -> dict:
    """The line under each group's name when presenting, by group."""
    try:
        notes = json.loads(settings()["group_notes"] or "{}")
    except ValueError:
        return {}
    return {str(k): str(v) for k, v in notes.items()} if isinstance(notes, dict) else {}


def results_payload() -> dict:
    data = db.results()
    s = settings()
    data["settings"] = {
        "course": s["course"],
        "title": s["title"],
        "intro": s["intro"],
        "frame": s["frame"],
        "warmup_label": s["warmup_label"],
        "warmup_next": s["warmup_next"],
        "scale_low": s["scale_low"],
        "scale_mid": s["scale_mid"],
        "scale_high": s["scale_high"],
        "group_notes": group_notes(),
        "theme": default_theme(),
        "font": s["font"] if s["font"] in FONTS else "yalenew",
        "text_size": s["text_size"] if s["text_size"] in TEXT_SIZES else "m",
        "accepting": s["accepting"] == "1",
        "shuffle": s["shuffle"] == "1",
        "share_results": s["share_results"] == "1",
    }
    data["groups"] = group_order([q for q in data["questions"] if not q["hidden"]])
    data["generated_at"] = db.now()
    return data


def participant_id_from_cookie() -> tuple[str, bool]:
    """The student's random ID, and whether it's new (needs a cookie set)."""
    participant_id = request.cookies.get(PID_COOKIE, "")
    if PID_RE.fullmatch(participant_id):
        return participant_id, False
    return secrets.token_urlsafe(16), True


def set_pid_cookie(resp, participant_id: str) -> None:
    resp.set_cookie(
        PID_COOKIE,
        participant_id,
        max_age=180 * 24 * 3600,
        httponly=True,
        samesite="Lax",
        secure=IS_VERCEL,
        path="/",
    )


# ------------------------------------------------------------------ students


@app.get("/")
def student():
    s = settings()
    # The ID cookie is set here so the shuffled order is fixed from the first
    # page load. The student isn't counted until the page's script checks in
    # (POST /api/session), so link previews in Canvas or Slack don't count.
    participant_id, is_new = participant_id_from_cookie()
    questions = public_questions(participant_id)
    boot = {
        "course": s["course"],
        "title": s["title"],
        "intro": s["intro"],
        "frame": s["frame"],
        "warmupLabel": s["warmup_label"],
        "warmupNext": s["warmup_next"],
        "accepting": s["accepting"] == "1",
        "shareResults": s["share_results"] == "1",
        "questions": questions,
    }
    words = s["title"].split()
    count = len(questions)
    scenarios = sum(1 for q in questions if q["kind"] != "warmup")
    resp = make_response(
        render_template(
            "student.html",
            boot=boot,
            count=count,
            scenarios=scenarios,
            warmups=count - scenarios,
            minutes=max(1, math.ceil(count * 12 / 60)),
            title_head=" ".join(words[:-1]),
            title_last=words[-1] if words else "",
        )
    )
    if is_new:
        set_pid_cookie(resp, participant_id)
    return resp


@app.get("/api/results")
def api_shared_results():
    """The class's totals, for students, once the instructor shares them."""
    if settings()["share_results"] != "1":
        return jsonify(shared=False)
    data = db.results()
    questions = [q for q in data["questions"] if not q["hidden"]]
    return jsonify(
        shared=True,
        groups=group_order(questions),
        questions=[
            {
                "id": q["id"],
                "kind": q["kind"],
                "tag": q["tag"],
                "title": q["title"],
                "group": q["group"],
                **data["counts"].get(q["id"], {"yes": 0, "no": 0}),
            }
            for q in questions
        ],
    )


@app.post("/api/session")
def api_session():
    participant_id, _ = participant_id_from_cookie()
    preview = is_instructor()
    db.ensure_participant(participant_id, preview)
    resp = jsonify(
        answers=db.answers_for(participant_id),
        preview=preview,
        accepting=settings()["accepting"] == "1",
    )
    set_pid_cookie(resp, participant_id)
    return resp


@app.put("/api/answers/<question_id>")
def api_answer(question_id):
    participant_id = request.cookies.get(PID_COOKIE, "")
    if not PID_RE.fullmatch(participant_id):
        return jsonify(error="no_session", message="Reload the page to keep answering."), 401
    if settings()["accepting"] != "1":
        return jsonify(error="closed", message="Answers are closed."), 403
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get("answer") not in ("yes", "no", None):
        return jsonify(error="bad_request", message="Answer yes or no."), 400
    if not QID_RE.fullmatch(question_id) or not db.is_visible_question(question_id):
        return jsonify(error="not_found", message="That question was removed."), 404
    db.set_answer(participant_id, question_id, data["answer"], preview=is_instructor())
    return jsonify(ok=True)


@app.delete("/api/answers")
def api_start_over():
    """A student's Start over: clears their own answers, and only theirs."""
    participant_id = request.cookies.get(PID_COOKIE, "")
    if not PID_RE.fullmatch(participant_id):
        return jsonify(error="no_session", message="Reload the page and try again."), 401
    if settings()["accepting"] != "1":
        return jsonify(error="closed", message="Answers are closed, so they can’t be cleared now."), 403
    return jsonify(ok=True, cleared=db.clear_answers_for(participant_id))


# ---------------------------------------------------------------- instructor


@app.get("/instructor")
def instructor():
    if not is_instructor():
        return render_template("login.html", configured=bool(instructor_password()), error=None)
    boot = {
        "student_url": request.url_root,
        "themes": THEMES,
        "fonts": font_status(),
        "data": results_payload(),
    }
    return render_template("instructor.html", boot=boot)


@app.post("/instructor/login")
def login():
    password = instructor_password()
    given = request.form.get("password", "")
    if password and hmac.compare_digest(given.encode(), password.encode()):
        session.clear()
        session["instructor"] = _password_tag(password)
        session.permanent = True
        return redirect(url_for("instructor"))
    time.sleep(1.0)  # slows down guessing
    error = "That password didn’t work." if password else None
    return render_template("login.html", configured=bool(password), error=error), 401


@app.post("/instructor/logout")
def logout():
    session.clear()
    return redirect(url_for("instructor"))


@app.get("/api/instructor/results")
@instructor_api
def api_results():
    return jsonify(results_payload())


def clean_question(raw, seen: set, stored: dict | None = None) -> dict:
    if not isinstance(raw, dict):
        raise ValueError("Each question must be a set of fields.")
    question_id = str(raw.get("id") or "")
    if not QID_RE.fullmatch(question_id) or question_id in seen:
        question_id = "q-" + secrets.token_hex(4)
    # A field the save leaves out (sent by a page opened before an update
    # added it, say) keeps its stored value instead of being blanked.
    old = (stored or {}).get(question_id) or {}
    raw = {**{k: v for k, v in old.items() if k not in raw}, **raw}
    q = {"id": question_id, "kind": raw.get("kind") if raw.get("kind") in db.KINDS else "scenario"}
    for field, limit in FIELD_LIMITS.items():
        value = raw.get(field)
        value = "" if value is None else str(value)
        value = value.replace("\r\n", "\n").strip()
        if field in ("group", "tag"):
            value = " ".join(value.split())
        if len(value) > limit:
            raise ValueError(f"The {FIELD_NAMES[field]} is {len(value)} characters long; the limit is {limit}.")
        q[field] = value
    if not q["title"]:
        raise ValueError("Every question needs its text.")
    if q["kind"] == "warmup":
        q["group"] = ""
    if q["link"] and not re.match(r"https?://", q["link"], re.I):
        if re.match(r"[\w.-]+\.[a-z]{2,}(/|$)", q["link"], re.I):
            q["link"] = "https://" + q["link"]
        else:
            raise ValueError("The “learn more” link should be a web address, like https://example.com/page.")
    q["verdict"] = raw.get("verdict") if raw.get("verdict") in db.VERDICTS else ""
    q["hidden"] = bool(raw.get("hidden"))
    return q


@app.put("/api/instructor/questions")
@instructor_api
def api_save_questions():
    payload = request.get_json(silent=True)
    items = payload.get("questions") if isinstance(payload, dict) else None
    if not isinstance(items, list):
        return jsonify(error="bad_request", message="Send the list of questions."), 400
    if len(items) > MAX_QUESTIONS:
        return jsonify(error="bad_request", message=f"Keep it to {MAX_QUESTIONS} questions or fewer."), 400
    cleaned, seen, group_names = [], set(), {}
    stored = {q["id"]: q for q in db.list_questions(True)}
    for index, raw in enumerate(items):
        try:
            q = clean_question(raw, seen, stored)
        except ValueError as err:
            return jsonify(error="invalid", index=index, message=f"Question {index + 1}: {err}"), 400
        if q["group"]:
            # "scraping" and "Scraping" are one group, spelled the first way.
            q["group"] = group_names.setdefault(q["group"].casefold(), q["group"])
        seen.add(q["id"])
        cleaned.append(q)
    removed = db.replace_questions(cleaned)
    return jsonify(ok=True, removed=sorted(removed), data=results_payload())


@app.put("/api/instructor/settings")
@instructor_api
def api_save_settings():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(error="bad_request", message="Send the settings to change."), 400
    updates = {}
    for key, limit in SETTING_LIMITS.items():
        if key in data:
            value = str(data[key] or "").replace("\r\n", "\n").strip()
            if key in REQUIRED_SETTINGS and not value:
                return jsonify(error="invalid", message=REQUIRED_SETTINGS[key]), 400
            if len(value) > limit:
                return jsonify(error="invalid", message=f"Keep the {key.replace('_', ' ')} under {limit} characters."), 400
            updates[key] = value
    choices = {
        "theme": (THEMES, "Pick one of the listed themes."),
        "font": (FONTS, "Pick one of the listed fonts."),
        "text_size": (TEXT_SIZES, "Pick one of the listed text sizes."),
    }
    for key, (allowed, message) in choices.items():
        if key in data:
            if data[key] not in allowed:
                return jsonify(error="invalid", message=message), 400
            updates[key] = data[key]
    if "group_notes" in data:
        notes = data["group_notes"]
        if not isinstance(notes, dict) or len(notes) > 50:
            return jsonify(error="invalid", message="Send each group’s line by its name."), 400
        cleaned = {}
        for name, line in notes.items():
            name = " ".join(str(name).split())[:60]
            line = " ".join(str(line or "").split())
            if len(line) > 160:
                return jsonify(error="invalid", message=f"Keep the line under {name} to 160 characters."), 400
            if name and line:
                cleaned[name] = line
        updates["group_notes"] = json.dumps(cleaned, ensure_ascii=False)
    for key in ("accepting", "shuffle", "share_results"):
        if key in data:
            updates[key] = "1" if data[key] else "0"
    db.set_settings(updates)
    g.pop("settings", None)
    return jsonify(ok=True, data=results_payload())


@app.post("/api/instructor/questions/reset")
@instructor_api
def api_reset_questions():
    """Swap the questions for the starting set in questions.json. Answers to
    questions that are kept stay; answers to the others go with them."""
    data = request.get_json(silent=True) or {}
    if data.get("confirm") != "reset":
        return jsonify(error="bad_request", message="Confirm before replacing the questions."), 400
    removed = db.replace_questions(db.seed_questions())
    return jsonify(ok=True, removed=sorted(removed), data=results_payload())


@app.post("/api/instructor/clear")
@instructor_api
def api_clear():
    data = request.get_json(silent=True) or {}
    if data.get("confirm") != "clear":
        return jsonify(error="bad_request", message="Confirm before clearing."), 400
    db.clear_responses()
    return jsonify(ok=True, data=results_payload())


def _csv_cell(value) -> str:
    value = "" if value is None else str(value)
    return "'" + value if value[:1] in ("=", "+", "-", "@") else value


@app.get("/instructor/responses.csv")
def responses_csv():
    if not is_instructor():
        return redirect(url_for("instructor"))
    data = db.results()
    questions = [q for q in data["questions"] if not q["hidden"]]
    out = io.StringIO()
    writer = csv.writer(out)
    headers = [
        f"{i}. {q['tag'] or q['title']}" + (f" [{q['group']}]" if q["group"] else " [warm-up]" if q["kind"] == "warmup" else "")
        for i, q in enumerate(questions, 1)
    ]
    writer.writerow(["Student", "Joined (UTC)"] + [_csv_cell(h) for h in headers])
    for person in data["grid"]:
        joined = person["joined"][:19].replace("T", " ")
        writer.writerow([person["n"], joined] + [person["answers"].get(q["id"], "") for q in questions])
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return Response(
        "﻿" + out.getvalue(),  # the BOM tells Excel the file is UTF-8
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="is-this-hacking-answers-{stamp}.csv"'},
    )


@app.get("/instructor/questions.json")
def questions_json():
    if not is_instructor():
        return redirect(url_for("instructor"))
    fields = ("id", "kind", "group", "tag", "title", "body", "extra", "notes", "case_name", "event", "legal_question",
              "outcome", "open_questions", "cite", "verdict", "link", "hidden")
    items = [{k: q[k] for k in fields} for q in db.list_questions(True)]
    body = json.dumps({"questions": items}, ensure_ascii=False, indent=2) + "\n"
    return Response(
        body,
        mimetype="application/json",
        headers={"Content-Disposition": 'attachment; filename="questions.json"'},
    )


@app.post("/api/instructor/fonts")
@instructor_api
def api_upload_fonts():
    saved, refused = [], []
    for upload in request.files.getlist("fonts"):
        name = (upload.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip().lower()
        data = upload.read(MAX_FONT_BYTES + 1)
        if name not in SITE_FONTS:
            refused.append(f"{name or 'A file'} isn’t one of the font files listed.")
        elif len(data) > MAX_FONT_BYTES or not data.startswith(b"wOF2"):
            refused.append(f"{name} isn’t a .woff2 font.")
        else:
            db.put_asset(name, "font/woff2", data)
            saved.append(name)
    _fonts["at"] = -1e9
    return jsonify(saved=saved, refused=refused, fonts=font_status())


@app.get("/fonts/<name>")
def site_font(name):
    if name not in SITE_FONTS:
        abort(404)
    if (FONT_DIR / name).is_file():
        return send_from_directory(FONT_DIR, name, mimetype="font/woff2", max_age=86400)
    asset = db.get_asset(name)
    if not asset:
        abort(404)
    resp = Response(asset["data"], mimetype=asset["content_type"])
    resp.headers["Cache-Control"] = "public, max-age=86400, s-maxage=86400"
    return resp


@app.template_filter("breaks")
def breaks(value):
    """Text as the instructor typed it: escaped, with its line breaks kept."""
    text = str(escape(str(value or "").strip().replace("\r\n", "\n")))
    return Markup(re.sub(r"\n{3,}", "\n\n", text).replace("\n", "<br>"))


@app.get("/favicon.ico")
def favicon():
    # Browsers ask for this on their own. On Vercel the file is served
    # straight from public/; this route is for running the site locally.
    return send_from_directory(HERE / "public", "favicon.ico", mimetype="image/vnd.microsoft.icon", max_age=7 * 24 * 3600)


@app.get("/healthz")
def healthz():
    return jsonify(ok=True, questions=len(db.list_questions()))


@app.errorhandler(404)
def not_found(_err):
    if request.path.startswith("/api/"):
        return jsonify(error="not_found", message="Nothing here."), 404
    return render_template("error.html", heading="Nothing here", message="That page doesn’t exist."), 404


@app.errorhandler(500)
def server_error(_err):
    if request.path.startswith("/api/"):
        return jsonify(error="server", message="Something went wrong on the server. Try again."), 500
    return render_template("error.html", heading="Something went wrong", message="Reload the page to try again."), 500


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "5055"))
    print(f"\n  Students:   http://{host}:{port}/\n  Instructor: http://{host}:{port}/instructor\n", flush=True)
    if not instructor_password():
        print("  Set INSTRUCTOR_PASSWORD in .env to sign in as the instructor.\n", flush=True)
    app.run(host=host, port=port, debug=os.environ.get("FLASK_DEBUG") == "1")
