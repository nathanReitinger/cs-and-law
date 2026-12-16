"""Checks a Postgres connection string before it's used, without repeating it.

deploy.sh runs this on what you paste from Supabase:

    printf '%s\\n%s' "$pasted" "$password" | python3 dburl.py

It prints the finished connection string (password filled in) for deploy.sh to
save, and says on screen what it found, with the password hidden. The site uses
problem() so that a bad DATABASE_URL shows up in Vercel's logs as a plain reason
rather than a traceback that might quote it.

Standard library only, so deploy.sh can run it with any python3.
"""

from __future__ import annotations

import re
import sys
from urllib.parse import quote, urlsplit

PLACEHOLDER = "[YOUR-PASSWORD]"

# Escape codes some terminals wrap around a paste (bracketed paste mode).
_ESCAPES = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")


def clean(text: str) -> str:
    """The connection string inside whatever was pasted: no escape codes,
    spaces, line breaks, or quotes around it."""
    text = _ESCAPES.sub("", text)
    return "".join(text.split()).strip("'\"")


def fill_password(url: str, password: str) -> str:
    """Put the password where Supabase's copy says [YOUR-PASSWORD], encoded so
    that characters like @ or / in it can't break the string apart."""
    return url.replace(PLACEHOLDER, quote(password, safe=""))


def problem(url: str) -> str | None:
    """Why the site can't use this connection string, or None.
    Never quotes any of it: it holds the database password."""
    if PLACEHOLDER in url:
        return "it still says [YOUR-PASSWORD] where the password goes"
    try:
        parts = urlsplit(url)
        parts.port  # raises ValueError unless the port is a number
    except ValueError:
        return "the port after the host isn't a number (Supabase's pooler uses 6543)"
    if not parts.hostname:
        return "it has no host"
    if parts.netloc.endswith(":"):
        return "the port after the host is missing (Supabase's pooler uses 6543)"
    return None


def supabase_problem(url: str) -> str | None:
    """problem(), plus the pieces a connection string copied from Supabase always has."""
    if not re.match(r"postgres(ql)?://", url):
        return "it should start with postgresql:// (copy the URI, not the psql command)"
    found = problem(url)
    if found:
        return found
    parts = urlsplit(url)
    if parts.port is None:
        return "it has no port after the host (Supabase's pooler uses :6543)"
    if not parts.username:
        return "it has no user name"
    if not parts.password:
        return "it has no password between the : and the @"
    if not parts.path.strip("/"):
        return "it has no database name at the end (usually /postgres)"
    if parts.hostname.startswith("db.") and parts.hostname.endswith(".supabase.co"):
        return (
            "that's the direct connection, which Vercel can't reach. "
            "In Supabase's Connect panel, choose Transaction pooler instead"
        )
    return None


def masked(url: str) -> str:
    """The connection string with the password hidden, to show on screen."""
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.username}:••••@{parts.hostname}:{parts.port}{parts.path}"


def main() -> int:
    pasted, _, password = sys.stdin.read().partition("\n")
    url = clean(pasted)
    password = _ESCAPES.sub("", password).strip()
    if PLACEHOLDER in url and password:
        url = fill_password(url, password)
    found = supabase_problem(url)
    if found:
        print(f"That doesn't look right: {found}.", file=sys.stderr)
        return 1
    print(f"Got it: {masked(url)}", file=sys.stderr)
    sys.stdout.write(url)
    return 0


if __name__ == "__main__":
    sys.exit(main())
