"""pypdf: Version ohne bekannte Sicherheitsluecke, und Archon liest PDFs damit weiter."""
import re
from pathlib import Path

import pypdf
import pytest
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from backend.document_parser import DocumentParserEngine

ROOT = Path(__file__).resolve().parents[1]
# CVE-2026-150312 (Speicherverbrauch durch praeparierte Zeichentabellen) ist ab 7.2.0 behoben.
FIXED = (7, 2, 0)


def _version(text):
    return tuple(int(n) for n in text.split(".")[:3])


def test_pinned_and_installed_version_have_the_fix():
    lock = (ROOT / "requirements.lock.txt").read_text(encoding="utf-8")
    assert _version(re.search(r"^pypdf==([\d.]+)", lock, re.MULTILINE).group(1)) >= FIXED
    lowest = re.search(r"^pypdf>=([\d.]+)", (ROOT / "requirements.txt").read_text(encoding="utf-8"), re.MULTILINE)
    assert _version(lowest.group(1)) >= FIXED
    assert _version(pypdf.__version__) >= FIXED


@pytest.fixture()
def pdf(tmp_path):
    writer = pypdf.PdfWriter()
    for text in ("Rechnung 4711", "Seite zwei"):
        page = writer.add_blank_page(width=300, height=300)
        font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                                 NameObject("/BaseFont"): NameObject("/Helvetica")})
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 20 200 Td ({text}) Tj ET".encode())
        page[NameObject("/Contents")] = writer._add_object(stream)
    path = tmp_path / "probe.pdf"
    writer.write(path)
    return path


def test_archon_reads_every_page(pdf):
    result = DocumentParserEngine.parse_pdf(str(pdf))
    assert result["engine"] == "pypdf" and result["page_count"] == 2
    assert "Rechnung 4711" in result["text"] and "Seite zwei" in result["text"]
