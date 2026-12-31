"""Handbuch-Leseseiten und PDFs aus den Handbuch-Quellen erzeugen.

Aufruf: python scripts/build_site_handbook.py <de|en> <Ordner mit quellen/ und bilder/> [<Ordner mit PDFs>]
Braucht pandoc. Die Ausgaben unter site/de/handbuch/ und site/handbook/ werden eingecheckt.
Die Titel stehen in build_site_i18n.HANDBOOKS.
"""

from __future__ import annotations

import html
import re
import shutil
import subprocess
import sys
from pathlib import Path

import build_site_i18n
import build_site_subpages
from PIL import Image

SITE = build_site_i18n.SITE
BOOKS = build_site_i18n.HANDBOOKS
# Die Bildschirmfotos sind in beiden Sprachen dieselben und liegen nur einmal.
PICTURES = SITE / "de" / "handbuch" / "bilder"
UI = {
    "de": {"toc": "Inhalt", "more": "Weitere Handbücher", "pdf": "Als PDF herunterladen", "eyebrow": "Handbuch", "note": ""},
    "en": {"toc": "Contents", "more": "More manuals", "pdf": "Download PDF", "eyebrow": "Manual",
           "note": "Screenshots and some code comments are in German."},
}


def page_path(lang: str, slug: str) -> str:
    return f"{'de/' if lang == 'de' else ''}{build_site_i18n.HANDBOOK_DIR[lang]}/{slug}/"


def body_html(lang: str, source: Path) -> tuple[str, str]:
    """Markdown → (Inhaltsverzeichnis, Text). Rohes HTML in den Quellen bleibt Text."""
    lines = source.read_text(encoding="utf-8").splitlines()
    while lines and lines[0].startswith("%"):
        lines.pop(0)
    out = subprocess.run(
        ["pandoc", "-f", "markdown-raw_html-raw_tex+pipe_tables", "-t", "html5", "--no-highlight"],
        input="\n".join(lines), capture_output=True, text=True, check=True,
    ).stdout
    pictures = "../bilder/" if lang == "de" else "../../de/handbuch/bilder/"
    out = re.sub(r'<img src="(?:[^"]*/)?([^"/]+)\.png"', rf'<img loading="lazy" src="{pictures}\1.webp"', out)
    out = out.replace("<table", '<div class="table-wrap"><table').replace("</table>", "</table></div>")
    heads = re.findall(r'<h1 id="([^"]+)">(.*?)</h1>', out, flags=re.S)
    items = "".join(f'<li><a href="#{i}">{re.sub(r"<[^>]+>", "", t)}</a></li>' for i, t in heads)
    return f'<details class="doc-toc" open><summary>{UI[lang]["toc"]}</summary><ol>{items}</ol></details>', out


def build_page(lang: str, index: int, src: Path) -> None:
    slug, name, title, lead = BOOKS[lang][index]
    ui = UI[lang]
    rel = page_path(lang, slug)
    toc, text = body_html(lang, src / "quellen" / f"{name}.md")
    others = "".join(
        f'<li><a href="../{s}/">{html.escape(t)}</a></li>' for s, _, t, _ in BOOKS[lang] if s != slug
    )
    note = f'<p class="version-note">{ui["note"]}</p>' if ui["note"] else ""
    body = f'<div class="doc">{note}{toc}{text}<h2>{ui["more"]}</h2><ul>{others}</ul></div>'
    page = build_site_subpages._render_shell(
        lang=lang, rel_path=rel,
        alt_en_rel=page_path("en", BOOKS["en"][index][0]), alt_de_rel=page_path("de", BOOKS["de"][index][0]),
        title=f"{title} | Archon OS", description=lead, eyebrow=ui["eyebrow"],
        h1=title, lead=lead, body_html=body, schema_type="TechArticle",
        base_url=build_site_i18n.BASE_URL, lastmod=build_site_i18n.LASTMOD,
    )
    # Im Seitenkopf steht der Download statt „Loslegen“.
    cta = f'<div class="cta"><a class="btn primary" href="../pdf/{name}.pdf" download>{ui["pdf"]}</a></div>'
    page, hits = re.subn(r'<div class="cta">.*?</div>', cta, page, count=1, flags=re.S)
    if hits != 1:
        raise ValueError("Seitenkopf ohne Schaltflächen")
    (SITE / rel).mkdir(parents=True, exist_ok=True)
    (SITE / rel / "index.html").write_text(page, encoding="utf-8")


def main(argv: list[str]) -> int:
    lang, src = argv[0], Path(argv[1]).resolve()
    PICTURES.mkdir(parents=True, exist_ok=True)
    used: set[str] = set()
    for _, name, _, _ in BOOKS[lang]:
        text = (src / "quellen" / f"{name}.md").read_text(encoding="utf-8")
        used |= set(re.findall(r"!\[[^\n]*\]\((?:[^)]*/)?([^)/]+)\.png\)", text))
    for pic in sorted(used):
        if not (PICTURES / f"{pic}.webp").exists() or lang == "de":
            image = Image.open(src / "bilder" / f"{pic}.png")
            image.thumbnail((1600, 2400))
            image.save(PICTURES / f"{pic}.webp", quality=82, method=6)
    for index in range(len(BOOKS[lang])):
        build_page(lang, index, src)
    if len(argv) > 2:
        target = SITE / page_path(lang, "pdf")
        target.mkdir(parents=True, exist_ok=True)
        for _, name, _, _ in BOOKS[lang]:
            shutil.copy(Path(argv[2]) / f"{name}.pdf", target / f"{name}.pdf")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
