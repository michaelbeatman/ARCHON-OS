"""Übersetzte Handbuch-Word-Dateien zurück in Markdown wandeln (Aufbau wie vom Handbuch-Generator)."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

import docx
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph


def _escape(text: str) -> str:
    return re.sub(r"([\\`*_\[\]$|<>#~^])", r"\\\1", text)


def _inline(paragraph: Any, plain: bool = False) -> str:
    groups: list[list[str]] = []
    for run in paragraph.runs:
        kind = "code" if run.font.name == "Consolas" else ("b" if run.bold and not plain else "")
        if groups and groups[-1][0] == kind:
            groups[-1][1] += run.text
        else:
            groups.append([kind, run.text])
    out = ""
    for kind, text in groups:
        if kind == "code" and text:
            out += "`" + text.replace("|", "\\|") + "`"
        elif kind == "b" and text.strip():
            lead, tail = text[: len(text) - len(text.lstrip())], text[len(text.rstrip()):]
            out += f"{lead}**{_escape(text.strip())}**{tail}"
        else:
            out += _escape(text)
    return out.replace("\n", " ").strip()


def _numbered(paragraph: Any) -> str:
    """Nummer am Anfang entfernen, Fettdruck des Restes behalten."""
    text = re.sub(r"^\*\*\d+\.\*\*\s*", "", _inline(paragraph))
    text = re.sub(r"^\*\*\d+\.\s+", "**", text)
    return re.sub(r"^\d+\.\s*", "", text)


def _style(paragraph: Any) -> str:
    return str(paragraph.style.name)


def _table(table: Any, element: Any) -> str:
    shading = element.find(".//" + qn("w:shd"))
    fill = shading.get(qn("w:fill")) if shading is not None else ""
    if len(table.columns) == 1 and len(table.rows) == 1:
        cell = table.rows[0].cells[0]
        if fill == "F4F4F4":
            return f"````\n{cell.text}\n````"
        return "> " + " ".join(_inline(p) for p in cell.paragraphs)
    rows = [
        [" ".join(_inline(p, plain=i == 0) for p in cell.paragraphs) for cell in row.cells]
        for i, row in enumerate(table.rows)
    ]
    lines = ["| " + " | ".join(rows[0]) + " |", "|" + "---|" * len(rows[0])]
    return "\n".join(lines + ["| " + " | ".join(row) + " |" for row in rows[1:]])


def to_markdown(source: Path, known: dict[str, str], extract: Path) -> str:
    """Ab der ersten Überschrift bis vor die Schlussseite „Über Archon und den Autor“.

    Bilder, die es schon als deutsches Original gibt, behalten dessen Namen; andere landen in ``extract``.
    """
    document = docx.Document(str(source))
    headings = [p for p in document.paragraphs if _style(p) == "Heading 1"]
    about = headings[-1]._p  # die Schlussseite ist immer das letzte Kapitel
    out: list[str] = []
    started, picture = False, ""

    def add_item(item: str, pattern: str) -> None:
        if out and re.match(pattern, out[-1]):
            out[-1] += "\n" + item
        else:
            out.append(item)

    for element in document.element.body.iterchildren():
        if element is about:
            break
        if element.tag == qn("w:tbl") and started:
            out.append(_table(Table(element, document._body), element))
        if element.tag != qn("w:p"):
            continue
        paragraph = Paragraph(element, document._body)
        style = _style(paragraph)
        if style.startswith("Heading"):
            started = True
            out.append("#" * int(style.split()[-1]) + " " + _escape(paragraph.text))
            continue
        if not started:
            continue
        blips = element.findall(".//" + qn("a:blip"))
        if blips:
            blob = document.part.related_parts[blips[0].get(qn("r:embed"))].blob
            digest = hashlib.sha256(blob).hexdigest()
            picture = known.get(digest, "")
            if not picture:
                picture = f"doc_{digest[:10]}"
                (extract / f"{picture}.png").write_bytes(blob)
            continue
        if picture:
            caption = _escape(paragraph.text) if style == "Caption" else ""
            out.append(f"![{caption}]({picture}.png)")
            picture = ""
            if style == "Caption":
                continue
        if not paragraph.text.strip():
            continue
        number = re.match(r"^(\d+)\.\s{2}", paragraph.text)
        if style.startswith("List Bullet"):
            indent = "    " if style.endswith("2") else ""
            add_item(f"{indent}- {_inline(paragraph)}", r"^\s*(-|\d+\.) ")
        elif number:
            add_item(f"{number.group(1)}. {_numbered(paragraph)}", r"^\d+\. ")
        else:
            out.append(_inline(paragraph))
    # Sternchen-Hervorhebungen aus den Vorlagen (*so*) wieder wirksam machen.
    return re.sub(r"\\\*(?![\s\\])([^*\n]+?)(?<!\s)\\\*", r"*\1*", "\n\n".join(out)) + "\n"
