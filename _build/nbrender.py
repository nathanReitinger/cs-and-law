"""Render a Jupyter notebook to HTML, one <section class="cell"> per cell.

Used by build.py for the notebook pages. Needs mistune and Pygments
(IPython, if installed, adds highlighting for %magics and !shell lines).
"""
import html
import json
import re

import mistune
from pygments import highlight
from pygments.formatters import HtmlFormatter

try:
    from IPython.lib.lexers import IPython3Lexer as _Lexer
except Exception:  # IPython not installed
    from pygments.lexers import PythonLexer as _Lexer

LEXER = _Lexer()
FORMATTER = HtmlFormatter(nowrap=True)
MD = mistune.create_markdown(escape=False, plugins=["strikethrough", "table", "url", "task_lists"])
ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def _text(v):
    return "".join(v) if isinstance(v, list) else (v or "")


def _clean_html(s):
    s = re.sub(r"(?is)<script\b.*?</script>", "", s)
    s = re.sub(r"(?is)<style\b.*?</style>", "", s)
    s = re.sub(r"(?i)\s+on[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", s)
    s = re.sub(r'(?i)\sstyle="None"', "", s)
    return s


def _slug(s):
    return re.sub(r"[^a-z0-9]+", "-", html.unescape(re.sub(r"<[^>]+>", "", s)).lower()).strip("-")[:60]


def _markdown(src):
    out = MD(src)
    out = re.sub(r"<img(?![^>]*\bloading=)", '<img loading="lazy"', out)
    out = re.sub(r'<a href="(https?://[^"]+)"', r'<a href="\1" target="_blank" rel="noopener"', out)
    return out


def _output(o):
    kind = o.get("output_type")
    if kind == "stream":
        cls = " out--err" if o.get("name") == "stderr" else ""
        return f'<pre class="out out--stream{cls}">{html.escape(ANSI.sub("", _text(o.get("text"))))}</pre>'
    if kind in ("execute_result", "display_data"):
        data = o.get("data", {})
        if "text/html" in data:
            return f'<div class="out out--html">{_clean_html(_text(data["text/html"]))}</div>'
        for mime in ("image/png", "image/jpeg", "image/gif"):
            if mime in data:
                b64 = _text(data[mime]).replace("\n", "")
                return f'<div class="out out--img"><img loading="lazy" alt="Cell output" src="data:{mime};base64,{b64}"></div>'
        if "image/svg+xml" in data:
            return f'<div class="out out--img">{_clean_html(_text(data["image/svg+xml"]))}</div>'
        if "text/plain" in data:
            return f'<pre class="out">{html.escape(ANSI.sub("", _text(data["text/plain"])))}</pre>'
        return ""
    if kind == "error":
        tb = ANSI.sub("", "\n".join(o.get("traceback", [])))
        head = f'<b>{html.escape(o.get("ename", "Error"))}</b>: {html.escape(o.get("evalue", ""))}'
        more = f'<details><summary>Traceback</summary><pre>{html.escape(tb)}</pre></details>' if tb.strip() else ""
        return f'<div class="out out--error"><p>{head}</p>{more}</div>'
    return ""


def render(path):
    """Return (cells_html, toc, count). toc: list of (cell_number, level, text)."""
    nb = json.loads(open(path, encoding="utf-8").read())
    parts, toc = [], []
    for i, cell in enumerate(nb.get("cells", []), 1):
        src = _text(cell.get("source"))
        kind = cell.get("cell_type")
        if kind == "markdown":
            body = _markdown(src)
            for m in re.finditer(r"<h([1-3])>(.*?)</h\1>", body, re.S):
                text = html.unescape(re.sub(r"<[^>]+>", "", m.group(2))).strip()
                if text:
                    toc.append((i, int(m.group(1)), text))
            parts.append(f'<section class="cell cell--md" id="cell-{i}" data-i="{i}"><span class="cell__n" aria-hidden="true">{i}</span><div class="cell__md">{body}</div></section>')
        elif kind == "code":
            n = cell.get("execution_count")
            code = highlight(src, LEXER, FORMATTER).rstrip("\n")
            outs = "".join(_output(o) for o in cell.get("outputs", []))
            label = f"[{n}]" if n else "[ ]"
            parts.append(
                f'<section class="cell cell--code" id="cell-{i}" data-i="{i}"><span class="cell__n" aria-hidden="true">{i}</span>'
                f'<div class="cell__in"><span class="cell__ex">{label}</span><pre class="code hl"><code>{code}</code></pre></div>'
                + (f'<div class="cell__out">{outs}</div>' if outs else "") + "</section>")
        else:
            parts.append(f'<section class="cell cell--raw" id="cell-{i}" data-i="{i}"><span class="cell__n" aria-hidden="true">{i}</span><pre class="out">{html.escape(src)}</pre></section>')
    return "\n".join(parts), toc, len(parts)
