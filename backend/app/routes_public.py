"""Public (unauthenticated) routes: Privacy Policy and Terms of Service.

Apple App Store and Play Store review require these to be reachable at
an HTTPS URL with no login. We serve them from the backend so the whole
surface is versioned in one place; the marketing site can always proxy
/v1/public/privacy -> /privacy if we want a prettier URL later.

The source Markdown lives under docs/. At serve time we wrap it in a
minimal HTML shell so the pages render cleanly in a browser (reviewers
open the URL in Safari) and so headings have anchors.
"""
from __future__ import annotations

import html
import re
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, Response

DOCS_DIR = Path(__file__).resolve().parents[2] / "docs"

public_router = APIRouter(prefix="/public", tags=["public"])


@lru_cache(maxsize=8)
def _load_md(name: str) -> str:
    path = DOCS_DIR / name
    if not path.exists():
        return f"# {name} not found"
    return path.read_text(encoding="utf-8")


def _markdown_to_html(title: str, md: str) -> str:
    """Tiny Markdown → HTML converter covering just the subset we use.

    We avoid pulling in a full Markdown dep for two files. If the policy
    text grows complex (tables inside tables, etc.) swap for `markdown`
    or `mistune` at that point.
    """
    lines = md.splitlines()
    out: list[str] = []
    in_list = False
    in_table = False
    table_headers: list[str] = []

    def _inline(s: str) -> str:
        s = html.escape(s)
        s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
        s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
        s = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", s)
        s = re.sub(
            r"\[([^\]]+)\]\(([^)]+)\)",
            lambda m: f'<a href="{html.escape(m.group(2))}">{html.escape(m.group(1))}</a>',
            s,
        )
        return s

    for raw in lines:
        line = raw.rstrip()

        if line.startswith("|") and line.endswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            # Separator row like |---|---|---|
            if all(re.fullmatch(r":?-+:?", c) for c in cells):
                continue
            if not in_table:
                in_table = True
                table_headers = cells
                out.append("<table>")
                out.append(
                    "<thead><tr>"
                    + "".join(f"<th>{_inline(c)}</th>" for c in cells)
                    + "</tr></thead><tbody>"
                )
            else:
                out.append(
                    "<tr>"
                    + "".join(f"<td>{_inline(c)}</td>" for c in cells)
                    + "</tr>"
                )
            continue
        if in_table:
            out.append("</tbody></table>")
            in_table = False
            table_headers = []

        if line.startswith("# "):
            out.append(f"<h1>{_inline(line[2:])}</h1>")
        elif line.startswith("## "):
            out.append(f"<h2>{_inline(line[3:])}</h2>")
        elif line.startswith("### "):
            out.append(f"<h3>{_inline(line[4:])}</h3>")
        elif line.startswith("- ") or line.startswith("* "):
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append(f"<li>{_inline(line[2:])}</li>")
        elif not line.strip():
            if in_list:
                out.append("</ul>")
                in_list = False
            out.append("")
        elif line.startswith("> "):
            out.append(f"<blockquote>{_inline(line[2:])}</blockquote>")
        else:
            if in_list:
                out.append("</ul>")
                in_list = False
            out.append(f"<p>{_inline(line)}</p>")

    if in_list:
        out.append("</ul>")
    if in_table:
        out.append("</tbody></table>")

    body = "\n".join(out)
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="index,follow">
  <title>{html.escape(title)} — Dressr</title>
  <style>
    :root {{ color-scheme: light; }}
    body {{
      font: 15px/1.6 -apple-system, 'SF Pro Text', Roboto, sans-serif;
      max-width: 720px;
      margin: 32px auto;
      padding: 0 20px 80px;
      color: #1A1A1A;
      background: #FAFAFA;
    }}
    h1 {{ font-size: 24px; font-weight: 500; margin: 24px 0 8px; }}
    h2 {{ font-size: 18px; font-weight: 500; margin: 24px 0 8px; color: #0C447C; }}
    h3 {{ font-size: 15px; font-weight: 500; margin: 20px 0 6px; }}
    p, li, td {{ color: #1A1A1A; }}
    a {{ color: #185FA5; }}
    code {{ background: #F1EFE8; padding: 1px 5px; border-radius: 4px; font-size: 13px; }}
    blockquote {{
      border-left: 3px solid #185FA5;
      background: #E6F1FB;
      padding: 8px 14px;
      margin: 16px 0;
      color: #0C447C;
    }}
    table {{ border-collapse: collapse; width: 100%; margin: 16px 0; font-size: 13px; }}
    th, td {{ border-bottom: 0.5px solid #D3D1C7; padding: 8px 10px; text-align: left; }}
    th {{ font-weight: 500; color: #666; }}
  </style>
</head>
<body>
{body}
</body>
</html>"""


@public_router.get("/privacy", response_class=Response)
async def privacy() -> Response:
    md = _load_md("PRIVACY.md")
    return Response(
        content=_markdown_to_html("Privacy Policy", md),
        media_type="text/html; charset=utf-8",
        headers={"Cache-Control": "public, max-age=300"},
    )


@public_router.get("/terms", response_class=Response)
async def terms() -> Response:
    md = _load_md("TERMS.md")
    return Response(
        content=_markdown_to_html("Terms of Service", md),
        media_type="text/html; charset=utf-8",
        headers={"Cache-Control": "public, max-age=300"},
    )


@public_router.get("/privacy.md", response_class=Response)
async def privacy_md() -> Response:
    return Response(
        content=_load_md("PRIVACY.md"),
        media_type="text/markdown; charset=utf-8",
        headers={"Cache-Control": "public, max-age=300"},
    )


@public_router.get("/terms.md", response_class=Response)
async def terms_md() -> Response:
    return Response(
        content=_load_md("TERMS.md"),
        media_type="text/markdown; charset=utf-8",
        headers={"Cache-Control": "public, max-age=300"},
    )
