"""Handbuch-Leseseiten und PDFs aus den Handbuch-Quellen erzeugen.

Aufruf: python scripts/build_site_handbook.py <Ordner mit quellen/, bilder/ und den .docx> [--pdf]
Braucht pandoc (und für --pdf LibreOffice). Die Ausgaben unter site/de/handbuch/ werden eingecheckt.
"""

from __future__ import annotations

import html
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import build_site_i18n
import build_site_subpages
from PIL import Image

SITE = build_site_i18n.SITE
OUT = SITE / "de" / "handbuch"

# Slug, Dateiname der Quelle, Titel, Vorspann
BOOKS = (
    ("erste-schritte", "01_erste_schritte", "Erste Schritte",
     "In einer halben Stunde von der Installation zur ersten erledigten Aufgabe."),
    ("benutzerhandbuch", "02_benutzerhandbuch", "Benutzerhandbuch",
     "Acht typische Aufgaben, Schritt für Schritt, und alle Bereiche erklärt."),
    ("funktionsuebersicht", "03_funktionsuebersicht", "Funktionsübersicht",
     "Was Archon kann und wofür du es brauchst."),
    ("boardroom-methoden", "05_boardroom_methoden", "Boardroom-Methoden",
     "82 Denkwerkzeuge, einfach erklärt, mit Beispiel."),
    ("technik-referenz", "04_technik_referenz", "Technik-Referenz",
     "Betrieb, Sicherheit und Schnittstellen für Administratoren und Entwickler."),
)


def body_html(source: Path) -> tuple[str, str]:
    """Markdown → (Inhaltsverzeichnis, Text). Rohes HTML in den Quellen bleibt Text."""
    lines = source.read_text(encoding="utf-8").splitlines()
    while lines and lines[0].startswith("%"):
        lines.pop(0)
    out = subprocess.run(
        ["pandoc", "-f", "markdown-raw_html-raw_tex+pipe_tables", "-t", "html5", "--no-highlight"],
        input="\n".join(lines), capture_output=True, text=True, check=True,
    ).stdout
    out = re.sub(r'<img src="(?:[^"]*/)?([^"/]+)\.png"', r'<img loading="lazy" src="../bilder/\1.webp"', out)
    out = out.replace("<table", '<div class="table-wrap"><table').replace("</table>", "</table></div>")
    heads = re.findall(r'<h1 id="([^"]+)">(.*?)</h1>', out, flags=re.S)
    items = "".join(f'<li><a href="#{i}">{re.sub(r"<[^>]+>", "", t)}</a></li>' for i, t in heads)
    return f'<details class="doc-toc" open><summary>Inhalt</summary><ol>{items}</ol></details>', out


def build_page(slug: str, name: str, title: str, lead: str, src: Path) -> None:
    rel = f"de/handbuch/{slug}/"
    toc, text = body_html(src / "quellen" / f"{name}.md")
    others = "".join(
        f'<li><a href="../{s}/">{html.escape(t)}</a></li>' for s, _, t, _ in BOOKS if s != slug
    )
    body = (
        f'<div class="doc">'
        f'{toc}{text}<h2>Weitere Handbücher</h2><ul>{others}</ul></div>'
    )
    page = build_site_subpages._render_shell(
        lang="de", rel_path=rel, alt_en_rel="", alt_de_rel=rel,
        title=f"{title} | Archon OS Handbuch", description=lead, eyebrow="Handbuch",
        h1=title, lead=lead, body_html=body, schema_type="TechArticle",
        base_url=build_site_i18n.BASE_URL, lastmod=build_site_i18n.LASTMOD,
    )
    # Es gibt die Seiten bisher nur auf Deutsch.
    page = re.sub(r'<link rel="alternate" hreflang="(en|x-default)"[^>]*>\n?', "", page)
    # Im Seitenkopf steht der Download statt „Loslegen“.
    cta = f'<div class="cta"><a class="btn primary" href="../pdf/{name}.pdf" download>Als PDF herunterladen</a></div>'
    page, hits = re.subn(r'<div class="cta">.*?</div>', cta, page, count=1, flags=re.S)
    if hits != 1:
        raise ValueError("Seitenkopf ohne Schaltflächen")
    (SITE / rel).mkdir(parents=True, exist_ok=True)
    (SITE / rel / "index.html").write_text(page, encoding="utf-8")


def main(argv: list[str]) -> int:
    src = Path(argv[0]).resolve()
    (OUT / "bilder").mkdir(parents=True, exist_ok=True)
    used: set[str] = set()
    for _, name, _, _ in BOOKS:
        used |= set(re.findall(r"!\[[^\]]*\]\((?:[^)]*/)?([^)/]+)\.png\)", (src / "quellen" / f"{name}.md").read_text(encoding="utf-8")))
    for pic in sorted(used):
        image = Image.open(src / "bilder" / f"{pic}.png")
        image.thumbnail((1600, 2400))
        image.save(OUT / "bilder" / f"{pic}.webp", quality=82, method=6)
    for book in BOOKS:
        build_page(*book, src)
    if "--pdf" in argv:
        (OUT / "pdf").mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            files = [str(src / f"{name}.docx") for _, name, _, _ in BOOKS]
            subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", tmp, *files], check=True)
            for _, name, _, _ in BOOKS:
                shutil.move(f"{tmp}/{name}.pdf", OUT / "pdf" / f"{name}.pdf")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
