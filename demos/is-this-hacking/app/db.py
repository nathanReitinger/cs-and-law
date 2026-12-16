"""Storage for Is This Hacking?

Locally everything lives in a SQLite file (local.db) next to this one. Set
DATABASE_URL to a Postgres connection string (Supabase -> Connect ->
"Transaction pooler") and the same SQL runs there instead.

Nothing here knows who a student is: a participant is a random ID from a
cookie, plus when it first showed up.
"""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import create_engine, event, text
from sqlalchemy.pool import NullPool

import dburl

HERE = Path(__file__).resolve().parent
SEED_FILE = HERE / "questions.json"
SCHEMA_VERSION = "6"
KINDS = ("warmup", "scenario")
# What the real case came to: called hacking, not hacking, or still unsettled.
VERDICTS = ("hacking", "not", "unsettled", "")

# The starting questions as earlier versions seeded them. A database that
# still holds exactly one of these sets (nobody edited it) gets the current
# set when it upgrades; edited questions are always kept.
SEED_FINGERPRINTS = {
    "2": (("id", "title", "body", "ask", "source", "link", "grp", "hidden"),
          "ff7b2f566c768eaeec0660871e9b5eaa9ce5b2f39fa5d0cce9d6d0ce19112a69"),
    "3": (("id", "kind", "tag", "title", "body", "notes", "grp", "hidden"),
          "8b07e69d4116c6b86f314f9422006e1de045a81150abfd73d863f0650afb3de0"),
}

TABLES = ("hq_settings", "hq_questions", "hq_participants", "hq_answers", "hq_assets")

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS hq_settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS hq_questions (
        id         TEXT PRIMARY KEY,
        position   INTEGER NOT NULL,
        title      TEXT NOT NULL,
        body       TEXT NOT NULL DEFAULT '',
        ask        TEXT NOT NULL DEFAULT '',
        source     TEXT NOT NULL DEFAULT '',
        link       TEXT NOT NULL DEFAULT '',
        grp        TEXT NOT NULL DEFAULT '',
        hidden     INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        kind       TEXT NOT NULL DEFAULT 'scenario',
        tag        TEXT NOT NULL DEFAULT '',
        notes      TEXT NOT NULL DEFAULT '',
        extra      TEXT NOT NULL DEFAULT '',
        case_name  TEXT NOT NULL DEFAULT '',
        outcome    TEXT NOT NULL DEFAULT '',
        cite       TEXT NOT NULL DEFAULT '',
        verdict    TEXT NOT NULL DEFAULT '',
        event      TEXT NOT NULL DEFAULT '',
        legal_question TEXT NOT NULL DEFAULT '',
        open_questions TEXT NOT NULL DEFAULT ''
    )""",
    """CREATE TABLE IF NOT EXISTS hq_participants (
        id         TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        is_preview INTEGER NOT NULL DEFAULT 0
    )""",
    """CREATE TABLE IF NOT EXISTS hq_answers (
        participant_id TEXT NOT NULL,
        question_id    TEXT NOT NULL,
        answer         TEXT NOT NULL,
        answered_at    TEXT NOT NULL,
        PRIMARY KEY (participant_id, question_id)
    )""",
    "CREATE INDEX IF NOT EXISTS hq_answers_by_question ON hq_answers (question_id)",
    """CREATE TABLE IF NOT EXISTS hq_assets (
        name         TEXT PRIMARY KEY,
        content_type TEXT NOT NULL,
        data         {BLOB} NOT NULL,
        updated_at   TEXT NOT NULL
    )""",
)

DEFAULT_SETTINGS = {
    "course": "Computer Science and Law",
    "title": "Is this hacking?",
    "intro": "One scenario at a time. For each, answer yes or no. Go with your gut. We’ll argue about it in class.",
    "frame": "Is it hacking?",
    "warmup_label": "First, about you",
    "warmup_next": "On every question that follows, you’ll be asked whether the behavior described is hacking or not.",
    "scale_low": "Clearly not hacking",
    "scale_mid": "Questions of authorization",
    "scale_high": "Clearly hacking",
    "group_notes": json.dumps(
        {
            "Really just not": "Using a site the way it lets you.",
            "Scraping": "Copying what anyone can already see.",
            "Unauthorized": "Getting at things you weren’t given.",
            "Good question": "Bugs, glitches, and side effects.",
            "Malicious intent": "Getting in to do harm.",
        },
        ensure_ascii=False,
    ),
    "theme": "auto",
    "font": "yalenew",
    "text_size": "m",
    "accepting": "1",
    "shuffle": "1",
    "share_results": "0",
}

# Columns added after the first version, for databases made before them.
# (Version 2's ask, source, and link columns stay in the table, unused.)
ADDED_COLUMNS = (
    ("hq_questions", "grp", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "kind", "TEXT NOT NULL DEFAULT 'scenario'"),
    ("hq_questions", "tag", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "notes", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "extra", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "case_name", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "outcome", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "cite", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "verdict", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "event", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "legal_question", "TEXT NOT NULL DEFAULT ''"),
    ("hq_questions", "open_questions", "TEXT NOT NULL DEFAULT ''"),
)

QUESTION_COLUMNS = (
    "id, kind, tag, title, body, extra, notes, case_name, event, legal_question, outcome, open_questions, "
    "cite, verdict, link, grp, hidden"
)
# Every text field a question carries besides its id and group.
TEXT_FIELDS = (
    "tag", "title", "body", "extra", "notes", "case_name", "event", "legal_question", "outcome", "open_questions",
    "cite", "link",
)
# The parts of each real case added in version 6. An upgrade fills them in
# for the starting questions without touching anything the instructor wrote.
CASE_DETAILS = ("event", "legal_question", "open_questions")
# Version 5's outcomes, which told the whole story. Version 6 tells the
# story in `event` and keeps `outcome` to how it came out, so an outcome
# still exactly as version 5 wrote it is swapped for the shorter one.
OLD_OUTCOMES = {
    "reddit-protest": "a5968a9ce4c49e93d0e51f2b520fe8540d90652cfb08bf169a180aef5f7895e0",
    "clearview": "bb6df366159c8f977b653d58a3b4a527557e81fabb420b81a9b83920f2cac3df",
    "irs-browsing": "d1d35c3b94a267fb96dce2aa528e2e09ebd32196be1ca62ce43b979535c8fa2b",
    "database-downloads": "5654978d81403e98b9b8cc1551b510c35d71f2705cc732d8eb93fe1f20713f2d",
    "cafe-wifi": "b43849616b2ff6c655091626bebf9b8ba7424eacaec0db685133e1abdad68e1d",
    "zoom-ids": "1b2d5835597648dbe24abd3994e3903922f7cb6f2e378f4f71260ac6f757c3d1",
    "guessed-ids": "026d8d774de3d1a2bff30f5e5ca837d99e6f54733fc51612bfeeb14341816b1b",
    "url-decisions": "766b632b4edf95c615dea4d2597b27f7cbb5f6117f44aca4321cb6f1f6fb8b3a",
    "stolen-credentials": "69c555ce1d4d4173ab3087ecc404ea0af308f35cbe0ef0e21f05f0099eb611ef",
    "nomad": "8f04900e95a8ff15da42fced578db7cc482e9acdb961de216b1da7cf180a9bc2",
    "slowdown": "5c2308c1a488f0609d2079ef658680ece0bb91d8ff0163330c45e85707924421",
    "kill-switch": "1644263a495c04d3646984a49649c83d35a20e79017179abaff88c489ef2a5c2",
    "freezer": "404afff13329615f127285c06ef18d0a191d5cc6e2fe5441f1a3fe8a004e4bfd",
}

_engine = None
_engine_lock = threading.Lock()
_ready = False
_ready_lock = threading.Lock()
_write_lock = threading.Lock()


def now() -> str:
    # Microseconds, so students who open the link in the same second still
    # get numbered in the order they arrived.
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        path = os.environ.get("SQLITE_PATH") or str(HERE / "local.db")
        return "sqlite:///" + path
    if url.startswith(("postgres://", "postgresql://", "postgresql+")):
        found = dburl.problem(url)
        if found:
            # Say what's wrong without repeating the URL, which holds the password.
            raise RuntimeError(f"DATABASE_URL can't be used: {found}. Enter it again with ./deploy.sh --database.")
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def engine():
    global _engine
    if _engine is None:
        with _engine_lock:
            if _engine is None:
                url = database_url()
                if url.startswith("sqlite"):
                    eng = create_engine(url, connect_args={"check_same_thread": False, "timeout": 15}, pool_size=10, max_overflow=30)

                    @event.listens_for(eng, "connect")
                    def _sqlite_pragmas(dbapi_conn, _record):
                        cursor = dbapi_conn.cursor()
                        cursor.execute("PRAGMA journal_mode=WAL")
                        cursor.execute("PRAGMA busy_timeout=15000")
                        cursor.close()
                else:
                    # Supabase's transaction pooler hands each statement to whichever
                    # server connection is free, so prepared statements can't be
                    # reused, and the pooler does the pooling (NullPool here).
                    args = {"prepare_threshold": None, "connect_timeout": 10}
                    if "sslmode=" not in url and not any(h in url for h in ("@localhost", "@127.0.0.1")):
                        args["sslmode"] = "require"
                    eng = create_engine(url, poolclass=NullPool, connect_args=args, hide_parameters=True)
                _engine = eng
    return _engine



@contextmanager
def writing():
    """A write transaction. SQLite allows one writer at a time and makes the
    rest back off with growing sleeps, which a class answering at once would
    feel; queueing writers here avoids that. Postgres needs no queue."""
    eng = engine()
    if eng.dialect.name == "sqlite":
        with _write_lock, eng.begin() as c:
            yield c
    else:
        with eng.begin() as c:
            yield c


def reset_for_tests() -> None:
    global _engine, _ready
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _ready = False


def ensure_ready() -> None:
    """Create the tables and the starting questions, once per server."""
    global _ready
    if _ready:
        return
    with _ready_lock:
        if _ready:
            return
        try:
            with engine().connect() as c:
                version = c.execute(text("SELECT value FROM hq_settings WHERE key = 'schema_version'")).scalar()
        except Exception:
            version = None
        if version != SCHEMA_VERSION:
            _migrate()
        _ready = True


def _migrate() -> None:
    with writing() as c:
        pg = c.dialect.name == "postgresql"
        if pg:
            c.execute(text("SELECT pg_advisory_xact_lock(727501)"))
        for statement in SCHEMA:
            c.execute(text(statement.replace("{BLOB}", "BYTEA" if pg else "BLOB")))
        for table, column, ddl in ADDED_COLUMNS:
            if pg:
                c.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {ddl}"))
            elif column not in {row[1] for row in c.execute(text(f"PRAGMA table_info({table})"))}:
                c.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
        if pg:
            # Supabase publishes every table through its own web API unless
            # row-level security is on. The app connects as the owner, which
            # RLS doesn't limit, so turning it on with no policies shuts that
            # API out without affecting the site.
            for table in TABLES:
                c.execute(text(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY"))
        # Read the version again now that this server holds the lock: another
        # one may have finished the upgrade a moment ago.
        previous = c.execute(text("SELECT value FROM hq_settings WHERE key = 'schema_version'")).scalar()
        if _version_number(previous) > _version_number(SCHEMA_VERSION):
            # A newer version of the site already upgraded this database (an
            # older copy can still start up for a moment during a deploy).
            # Never undo its work.
            return
        insert = text("INSERT INTO hq_settings (key, value) VALUES (:k, :v) ON CONFLICT (key) DO NOTHING")
        for key, value in DEFAULT_SETTINGS.items():
            c.execute(insert, {"k": key, "v": value})
        c.execute(insert, {"k": "secret_key", "v": secrets.token_hex(32)})
        seeded = c.execute(text("SELECT value FROM hq_settings WHERE key = 'seeded'")).scalar()
        if not seeded:
            _replace(c, seed_questions())
            c.execute(insert, {"k": "seeded", "v": "1"})
        elif previous != SCHEMA_VERSION:
            _upgrade_questions(c, previous)
            _add_case_details(c)
        c.execute(
            text(
                "INSERT INTO hq_settings (key, value) VALUES ('schema_version', :v) "
                "ON CONFLICT (key) DO UPDATE SET value = excluded.value"
            ),
            {"v": SCHEMA_VERSION},
        )


def seed_questions() -> list[dict]:
    """The starting questions in questions.json, ready to store."""
    try:
        items = json.loads(SEED_FILE.read_text(encoding="utf-8")).get("questions", [])
    except (OSError, ValueError):
        items = []
    out = []
    for q in items:
        item = {field: q.get(field, "") for field in TEXT_FIELDS}
        item.update(
            id=q.get("id") or f"q-{secrets.token_hex(4)}",
            kind=q.get("kind") if q.get("kind") in KINDS else "scenario",
            verdict=q.get("verdict") if q.get("verdict") in VERDICTS else "",
            group=q.get("group", ""),
            hidden=bool(q.get("hidden")),
        )
        out.append(item)
    return out


def _fingerprint(rows, fields) -> str:
    canon = [[int(r[f]) if f == "hidden" else r[f] for f in fields] for r in rows]
    return hashlib.sha256(json.dumps(canon, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def _add_case_details(c) -> None:
    """Give each starting question the parts of its real case it's missing,
    by id. Only empty fields are filled, and an outcome is replaced only if
    nobody changed it, so the instructor's own words always stay."""
    rows = {r["id"]: r for r in c.execute(text(f"SELECT id, outcome, {', '.join(CASE_DETAILS)} FROM hq_questions")).mappings()}
    for q in seed_questions():
        row = rows.get(q["id"])
        if not row:
            continue
        for field in CASE_DETAILS:
            if not row[field] and q[field]:
                c.execute(text(f"UPDATE hq_questions SET {field} = :v WHERE id = :id"), {"v": q[field], "id": q["id"]})
        old = OLD_OUTCOMES.get(q["id"])
        if old and hashlib.sha256(row["outcome"].encode("utf-8")).hexdigest() == old:
            c.execute(text("UPDATE hq_questions SET outcome = :v WHERE id = :id"), {"v": q["outcome"], "id": q["id"]})


def _version_number(value) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _upgrade_questions(c, previous) -> None:
    """Starting questions nobody edited are swapped for the current set.
    Edited ones are kept; from version 2 they're also converted (a warm-up
    first, sources moved into notes)."""
    # Warm-ups never have a group. An earlier upgrade could wrongly mark
    # grouped scenarios as warm-ups; put them back.
    c.execute(text("UPDATE hq_questions SET kind = 'scenario' WHERE kind = 'warmup' AND grp <> ''"))
    rows = c.execute(
        text("SELECT id, kind, tag, title, body, notes, ask, source, link, grp, hidden FROM hq_questions ORDER BY position, id")
    ).mappings().all()
    for fields, fingerprint in SEED_FINGERPRINTS.values():
        if rows and _fingerprint(rows, fields) == fingerprint:
            _replace(c, seed_questions())
            return
    if previous not in (None, "1", "2"):
        return
    # Only version 2 data still has question lines ("Is it hacking?"); once
    # converted they're blank. Never convert twice.
    if not c.execute(text("SELECT 1 FROM hq_questions WHERE ask <> '' LIMIT 1")).scalar():
        return
    # Before version 3, a blank question line meant the scenario was itself
    # the question, as with the warm-up.
    c.execute(text("UPDATE hq_questions SET kind = CASE WHEN ask = '' THEN 'warmup' ELSE 'scenario' END"))
    c.execute(text("UPDATE hq_questions SET grp = '' WHERE kind = 'warmup'"))  # warm-ups never have a group
    c.execute(
        text(
            "UPDATE hq_questions SET notes = TRIM(source || CASE WHEN link <> '' THEN ' ' || link ELSE '' END) "
            "WHERE notes = ''"
        )
    )


# ---------------------------------------------------------------- settings


def get_settings() -> dict:
    with engine().connect() as c:
        rows = c.execute(text("SELECT key, value FROM hq_settings")).all()
    found = dict(rows)
    merged = dict(DEFAULT_SETTINGS)
    merged.update({k: v for k, v in found.items() if k in DEFAULT_SETTINGS})
    return merged


def get_setting(key: str) -> str | None:
    with engine().connect() as c:
        return c.execute(text("SELECT value FROM hq_settings WHERE key = :k"), {"k": key}).scalar()


def set_settings(updates: dict) -> None:
    if not updates:
        return
    with writing() as c:
        for key, value in updates.items():
            c.execute(
                text(
                    "INSERT INTO hq_settings (key, value) VALUES (:k, :v) "
                    "ON CONFLICT (key) DO UPDATE SET value = excluded.value"
                ),
                {"k": key, "v": value},
            )


# --------------------------------------------------------------- questions


def _questions(c, include_hidden: bool) -> list[dict]:
    sql = f"SELECT {QUESTION_COLUMNS} FROM hq_questions"
    if not include_hidden:
        sql += " WHERE hidden = 0"
    sql += " ORDER BY position, id"
    out = []
    for row in c.execute(text(sql)).mappings():
        q = dict(row, hidden=bool(row["hidden"]))
        q["group"] = q.pop("grp") or ""
        if q["kind"] not in KINDS:
            q["kind"] = "scenario"
        if q["verdict"] not in VERDICTS:
            q["verdict"] = ""
        if q["kind"] == "warmup":
            q["group"] = ""
        out.append(q)
    return out


def list_questions(include_hidden: bool = False) -> list[dict]:
    with engine().connect() as c:
        return _questions(c, include_hidden)


def is_visible_question(question_id: str) -> bool:
    with engine().connect() as c:
        found = c.execute(
            text("SELECT 1 FROM hq_questions WHERE id = :q AND hidden = 0"), {"q": question_id}
        ).scalar()
    return bool(found)


def replace_questions(items: list[dict]) -> set[str]:
    """Make the question list exactly `items`, in that order.

    Questions missing from `items` are deleted along with their answers.
    Returns the IDs that were deleted.
    """
    with writing() as c:
        return _replace(c, items)


def _replace(c, items: list[dict]) -> set[str]:
    existing = set(c.execute(text("SELECT id FROM hq_questions")).scalars())
    removed = existing - {q["id"] for q in items}
    for question_id in removed:
        c.execute(text("DELETE FROM hq_answers WHERE question_id = :q"), {"q": question_id})
        c.execute(text("DELETE FROM hq_questions WHERE id = :q"), {"q": question_id})
    ts = now()
    for position, q in enumerate(items):
        kind = q.get("kind") if q.get("kind") in KINDS else "scenario"
        values = {field: q.get(field, "") for field in TEXT_FIELDS}
        values.update(
            id=q["id"],
            pos=position,
            kind=kind,
            verdict=q.get("verdict") if q.get("verdict") in VERDICTS else "",
            grp="" if kind == "warmup" else q.get("group", ""),
            hidden=1 if q.get("hidden") else 0,
            ts=ts,
        )
        columns = ("kind",) + TEXT_FIELDS + ("verdict", "grp", "hidden")
        c.execute(
            text(
                f"INSERT INTO hq_questions (id, position, {', '.join(columns)}, updated_at) "
                f"VALUES (:id, :pos, {', '.join(':' + col for col in columns)}, :ts) "
                "ON CONFLICT (id) DO UPDATE SET position = excluded.position, "
                + ", ".join(f"{col} = excluded.{col}" for col in columns)
                + ", updated_at = excluded.updated_at, ask = '', source = ''"
            ),
            values,
        )
    return removed


# ---------------------------------------------------- participants, answers


def ensure_participant(participant_id: str, preview: bool) -> None:
    with writing() as c:
        _ensure_participant(c, participant_id, preview)


def _ensure_participant(c, participant_id: str, preview: bool) -> None:
    c.execute(
        text(
            "INSERT INTO hq_participants (id, created_at, is_preview) VALUES (:id, :ts, :p) "
            "ON CONFLICT (id) DO NOTHING"
        ),
        {"id": participant_id, "ts": now(), "p": 1 if preview else 0},
    )


def answers_for(participant_id: str) -> dict:
    with engine().connect() as c:
        rows = c.execute(
            text("SELECT question_id, answer FROM hq_answers WHERE participant_id = :p"), {"p": participant_id}
        ).all()
    return dict(rows)


def set_answer(participant_id: str, question_id: str, answer: str | None, preview: bool) -> None:
    with writing() as c:
        _ensure_participant(c, participant_id, preview)
        if answer is None:
            c.execute(
                text("DELETE FROM hq_answers WHERE participant_id = :p AND question_id = :q"),
                {"p": participant_id, "q": question_id},
            )
        else:
            c.execute(
                text(
                    "INSERT INTO hq_answers (participant_id, question_id, answer, answered_at) "
                    "VALUES (:p, :q, :a, :ts) "
                    "ON CONFLICT (participant_id, question_id) DO UPDATE SET "
                    "answer = excluded.answer, answered_at = excluded.answered_at"
                ),
                {"p": participant_id, "q": question_id, "a": answer, "ts": now()},
            )


def results() -> dict:
    """Everything the instructor's pages show. Preview answers are left out."""
    with engine().connect() as c:
        questions = _questions(c, include_hidden=True)
        people = c.execute(
            text("SELECT id, created_at FROM hq_participants WHERE is_preview = 0 ORDER BY created_at, id")
        ).all()
        rows = c.execute(
            text(
                "SELECT a.participant_id, a.question_id, a.answer FROM hq_answers a "
                "JOIN hq_participants p ON p.id = a.participant_id WHERE p.is_preview = 0"
            )
        ).all()

    visible = [q["id"] for q in questions if not q["hidden"]]
    visible_set = set(visible)
    counts = {q["id"]: {"yes": 0, "no": 0} for q in questions}
    by_person: dict[str, dict] = {}
    for participant_id, question_id, answer in rows:
        if question_id in counts and answer in ("yes", "no"):
            counts[question_id][answer] += 1
        by_person.setdefault(participant_id, {})[question_id] = answer

    grid, started, completed = [], 0, 0
    for number, (participant_id, joined) in enumerate(people, 1):
        answers = {q: a for q, a in by_person.get(participant_id, {}).items() if q in visible_set}
        if not answers:
            continue
        started += 1
        if visible and len(answers) == len(visible):
            completed += 1
        grid.append({"n": number, "joined": joined, "answers": answers})

    return {
        "questions": questions,
        "counts": counts,
        "grid": grid,
        "stats": {"opened": len(people), "started": started, "completed": completed},
    }


def clear_responses() -> None:
    with writing() as c:
        c.execute(text("DELETE FROM hq_answers"))
        c.execute(text("DELETE FROM hq_participants"))


def clear_answers_for(participant_id: str) -> int:
    """One student starting over: their answers go, and they stay counted as
    having opened the link. Returns how many answers were removed."""
    with writing() as c:
        return c.execute(text("DELETE FROM hq_answers WHERE participant_id = :p"), {"p": participant_id}).rowcount


# ------------------------------------------------------------------ assets


def put_asset(name: str, content_type: str, data: bytes) -> None:
    with writing() as c:
        c.execute(
            text(
                "INSERT INTO hq_assets (name, content_type, data, updated_at) VALUES (:n, :t, :d, :ts) "
                "ON CONFLICT (name) DO UPDATE SET content_type = excluded.content_type, "
                "data = excluded.data, updated_at = excluded.updated_at"
            ),
            {"n": name, "t": content_type, "d": data, "ts": now()},
        )


def get_asset(name: str) -> dict | None:
    with engine().connect() as c:
        row = c.execute(
            text("SELECT content_type, data, updated_at FROM hq_assets WHERE name = :n"), {"n": name}
        ).mappings().first()
    if not row:
        return None
    return {"content_type": row["content_type"], "data": bytes(row["data"]), "updated_at": row["updated_at"]}


def asset_names() -> list[str]:
    with engine().connect() as c:
        return list(c.execute(text("SELECT name FROM hq_assets")).scalars())
