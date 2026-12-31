"""Handbuch-Leseseiten und PDFs aus den Word-Dateien der Handbücher erzeugen.

Aufruf: python scripts/build_site_handbook.py <Handbuch-Ordner>
Der Ordner enthält de/ (quellen/, bilder/, *.pdf in pdf/ oder schon auf der Seite) und je Sprache
<sprache>/*.docx samt <sprache>/pdf/. Gebaut wird jede Sprache, die vollständig vorliegt.
Braucht pandoc und python-docx. Die Ausgaben werden eingecheckt. Texte: handbook_data.py.
"""

from __future__ import annotations

import hashlib
import html
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import build_site_i18n
import build_site_subpages
import handbook_data
import handbook_docx
from PIL import Image

SITE = build_site_i18n.SITE
# Die Bildschirmfotos sind in allen Sprachen dieselben und liegen nur einmal.
PICTURES = SITE / "de" / "handbuch" / "bilder"


def page_path(lang: str, index: int) -> str:
    """Zielseite eines Buchs. Fehlt es in der Sprache, gilt die englische Fassung."""
    if index not in handbook_data.own_books(lang):
        lang = "en"
    return f"{handbook_data.folder(lang)}/{handbook_data.books(lang)[index][0]}/"


def complete(root: Path, lang: str) -> bool:
    if lang == "de":
        return (root / "de" / "quellen").is_dir()
    books = handbook_data.books(lang)
    return all(
        (root / lang / f"{books[i][1]}.docx").is_file() and (root / lang / "pdf" / f"{books[i][1]}.pdf").is_file()
        for i in handbook_data.own_books(lang)
    )


def body_html(lang: str, markdown: str, rel: str) -> tuple[str, str]:
    """Markdown → (Inhaltsverzeichnis, Text). Rohes HTML in den Quellen bleibt Text."""
    lines = markdown.splitlines()
    while lines and lines[0].startswith("%"):
        lines.pop(0)
    out = subprocess.run(
        ["pandoc", "-f", "markdown-raw_html-raw_tex+pipe_tables", "-t", "html5", "--no-highlight", "--wrap=none"],
        input="\n".join(lines), capture_output=True, text=True, check=True,
    ).stdout
    pictures = "../" * rel.count("/") + "de/handbuch/bilder/"
    out = re.sub(r'<img src="(?:[^"]*/)?([^"/]+)\.png"', rf'<img loading="lazy" src="{pictures}\1.webp"', out)
    out = out.replace("<table", '<div class="table-wrap"><table').replace("</table>", "</table></div>")
    heads = re.findall(r'<h1 id="([^"]+)">(.*?)</h1>', out, flags=re.S)
    items = "".join(f'<li><a href="#{i}">{re.sub(r"<[^>]+>", "", t)}</a></li>' for i, t in heads)
    toc = handbook_data.UI[lang]["toc"]
    return f'<details class="doc-toc" open><summary>{toc}</summary><ol>{items}</ol></details>', out


def build_page(lang: str, index: int, markdown: str, langs: list[str]) -> None:
    books = handbook_data.books(lang)
    _, name, title, lead = books[index]
    ui = handbook_data.UI[lang]
    rel = page_path(lang, index)
    toc, text = body_html(lang, markdown, rel)
    others = ""
    for other in range(len(books)):
        if other != index:
            href = "../" * rel.count("/") + page_path(lang, other)
            extra = "" if other in handbook_data.own_books(lang) else f" ({ui['in_english']})"
            others += f'<li><a href="{href}">{html.escape(books[other][2])}{extra}</a></li>'
    note = f'<p class="version-note">{ui["note"]}</p>' if ui["note"] else ""
    body = f'<div class="doc">{note}{toc}{text}<h2>{ui["more"]}</h2><ul>{others}</ul></div>'
    available = {code: page_path(code, index) for code in langs if index in handbook_data.own_books(code)}
    page = build_site_subpages._render_shell(
        lang=lang, rel_path=rel, alt_en_rel=page_path("en", index), alt_de_rel=page_path("de", index),
        hreflang_map=available, title=f"{title} | Archon OS", description=lead, eyebrow=ui["eyebrow"],
        h1=title, lead=lead, body_html=body, schema_type="TechArticle",
        base_url=build_site_i18n.BASE_URL, lastmod=build_site_i18n.LASTMOD,
    )
    # Im Seitenkopf steht der Download statt „Loslegen“.
    cta = f'<div class="cta"><a class="btn primary" href="../pdf/{name}.pdf" download>{ui["download"]}</a></div>'
    page, hits = re.subn(r'<div class="cta">.*?</div>', cta, page, count=1, flags=re.S)
    if hits != 1:
        raise ValueError("Seitenkopf ohne Schaltflächen")
    (SITE / rel).mkdir(parents=True, exist_ok=True)
    (SITE / rel / "index.html").write_text(page, encoding="utf-8")


def save_picture(source: Path) -> None:
    image = Image.open(source)
    image.thumbnail((1600, 2400))
    image.save(PICTURES / f"{source.stem}.webp", quality=82, method=6)


def main(argv: list[str]) -> int:
    root = Path(argv[0]).resolve()
    langs = [lang for lang in handbook_data.LANGS if complete(root, lang)]
    PICTURES.mkdir(parents=True, exist_ok=True)
    originals = sorted((root / "de" / "bilder").glob("*.png"))
    known = {hashlib.sha256(p.read_bytes()).hexdigest(): p.stem for p in originals}
    for lang in langs:
        books = handbook_data.books(lang)
        with tempfile.TemporaryDirectory() as tmp:
            for index in handbook_data.own_books(lang):
                name = books[index][1]
                if lang == "de":
                    markdown = (root / "de" / "quellen" / f"{name}.md").read_text(encoding="utf-8")
                else:
                    markdown = handbook_docx.to_markdown(root / lang / f"{name}.docx", known, Path(tmp))
                for pic in re.findall(r"!\[[^\n]*\]\((?:[^)]*/)?([^)/]+)\.png\)", markdown):
                    if not (PICTURES / f"{pic}.webp").exists():
                        extracted = Path(tmp) / f"{pic}.png"
                        save_picture(extracted if extracted.exists() else root / "de" / "bilder" / f"{pic}.png")
                build_page(lang, index, markdown, langs)
                pdf = root / lang / "pdf" / f"{name}.pdf"
                if pdf.is_file():
                    target = SITE / handbook_data.folder(lang) / "pdf"
                    target.mkdir(parents=True, exist_ok=True)
                    shutil.copy(pdf, target / pdf.name)
        print(f"  Handbücher {lang}: fertig")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
