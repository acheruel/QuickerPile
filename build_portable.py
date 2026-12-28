"""Write dist/version.js, the portable HTML and its checksum.

python build_portable.py
"""

import hashlib
import json
from pathlib import Path
import re

from quickerpile.version import APP_VERSION, AUTHOR, RELEASE_DATE

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
RELEASE = ROOT / "release"
PORTABLE_NAME = f"QuickerPile-v{APP_VERSION}-{RELEASE_DATE}.html"


def write(path, text):
    path.write_text(text, encoding="utf-8", newline="\n")


def portable_html():
    """Return index.html with its stylesheet and scripts inlined."""
    html = (DIST / "index.html").read_text(encoding="utf-8")

    def style(match):
        css = (DIST / match[1]).read_text(encoding="utf-8")
        css = css.replace('@charset "UTF-8";', "")
        return f"<style>{css}</style>"

    def script(match):
        source = (DIST / match[1]).read_text(encoding="utf-8")
        if "</script" in source:
            raise ValueError(f"{match[1]} contains a closing script tag")
        return f"<script{match[2]}>\n{source}</script>"

    html = re.sub(r'<link rel="stylesheet" href="\./([^"]+)">', style, html)
    html = re.sub(r'<script src="\./([^"]+)"([^>]*)></script>', script, html)
    if re.search(r'(?:src|href)="\./', html):
        raise ValueError("a local file is not inlined")
    # The portable page works without any network access.
    policy = (
        "default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; "
        "style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
    )
    return html.replace(
        "<title>",
        f'<meta http-equiv="Content-Security-Policy" content="{policy}">\n  <title>',
        1,
    )


def main():
    meta = {"version": APP_VERSION, "date": RELEASE_DATE, "author": AUTHOR}
    write(
        DIST / "version.js",
        f"const QP_META={json.dumps(meta, ensure_ascii=False)};\n",
    )
    for old in ROOT.glob("QuickerPile-v*.html"):
        old.unlink()
    portable = ROOT / PORTABLE_NAME
    write(portable, portable_html())
    RELEASE.mkdir(exist_ok=True)
    digest = hashlib.sha256(portable.read_bytes()).hexdigest()
    write(RELEASE / "SHA256SUMS.txt", f"{digest}  {PORTABLE_NAME}\n")
    print(f"{PORTABLE_NAME} ({portable.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
