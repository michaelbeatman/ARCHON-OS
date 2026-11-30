"""M10 (Site/i18n): SSOT-Version der generierten Seiten, i18n-Anker und
Quellbeleg-Annotation der Usecase-View.

Rot vor dem Patch, gruen danach. Es werden echte Produktivfunktionen
(``build_site_i18n.ssot_version/render/output_path/build_llms_txt`` und
``i18n_scan_textnodes.scan``) aufgerufen, nicht nur Quelltext verglichen.
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import re
from collections import Counter

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GENERATOR = ROOT / "scripts" / "build_site_i18n.py"
SCANNER = ROOT / "scripts" / "i18n_scan_textnodes.py"
INDEX = ROOT / "static" / "index.html"
VIEW = ROOT / "static" / "views" / "view_usecase_catalog.html"
LOCALE_DE = ROOT / "static" / "locales" / "de.json"

ANCHOR_RE = re.compile(r'data-i18n(?:-title|-placeholder)?="([^"]+)"')


def _load(name: str, path: pathlib.Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def build():
    return _load("m10_build_site_i18n", GENERATOR)


@pytest.fixture(scope="module")
def scanner():
    return _load("m10_i18n_scan_textnodes", SCANNER)


def test_ssot_version_is_read_from_version_file(build, tmp_path, monkeypatch):
    """Die Generator-Funktion liest die Version wirklich aus config/version.json."""
    fixture = tmp_path / "version.json"
    fixture.write_text(json.dumps({"version": "v9.8.7"}), encoding="utf-8")
    monkeypatch.setattr(build, "VERSION_FILE", fixture)
    assert build.ssot_version() == ("v9.8.7", "9.8.7")


def test_generated_pages_match_ssot_version(build):
    version, bare = build.ssot_version()
    template = build.TEMPLATE.read_text(encoding="utf-8")
    catalogs = build.load_catalogs()
    assert bare in version
    for lang in build.LANGS:
        rendered = build.render(template, lang, catalogs[lang])
        assert f'"softwareVersion": "{bare}"' in rendered, f"{lang}: Version fehlt"
        path = build.output_path(lang)
        assert path.is_file(), f"{path} fehlt"
        assert path.read_text(encoding="utf-8") == rendered, (
            f"{lang}: generierte Seite veraltet (SSOT {version})"
        )


def test_llms_citation_uses_ssot_version(build):
    """Der Generator darf die Zitation nicht auf eine alte Release-Version pinnen."""
    version, _ = build.ssot_version()
    llms = build.build_llms_txt(build.BASE_URL, version)
    assert f"Archon OS ({version})" in llms
    assert "v0.6.3" not in llms


def test_ops_usecase_tab_has_no_unresolvable_anchor():
    """Keine data-i18n*-Anker ohne Auflösung im Usecase-Tab (static/index.html)."""
    lines = INDEX.read_text(encoding="utf-8").splitlines()
    start = next(i for i, line in enumerate(lines) if 'id="ops-subtab-usecase"' in line)
    end = next(i for i, line in enumerate(lines) if "SUB-VIEW 1: PROJEKT-ZENTRALE" in line)
    block = "\n".join(lines[max(0, start - 2) : end])
    de = json.loads(LOCALE_DE.read_text(encoding="utf-8"))

    def resolve(key: str):
        current = de
        for part in key.split("."):
            if not isinstance(current, dict) or part not in current:
                return None
            current = current[part]
        return current

    missing = [key for key in ANCHOR_RE.findall(block) if not isinstance(resolve(key), str)]
    assert not missing, f"unauflösbare i18n-Keys im Usecase-Tab: {missing}"
    assert "Usecase-Katalog" in block and "Usecases" in block, "Quelltext-Labels verloren"


def test_usecase_view_open_nodes_carry_source_evidence(scanner):
    """Alle vom Scanner gemessenen offenen Knoten brauchen einen Quellbeleg."""
    result = scanner.scan(VIEW)
    entries = [(node["line"], node["text"]) for node in result.open_nodes]
    entries += [(entry["line"], entry["text"]) for entry in result.attr_candidates]
    # Quellbeleg: static/views/view_usecase_catalog.html:1-9 dokumentiert die
    # M11-Vollannotierung (0 offene Knoten, 0 offene Attribute); die
    # Messregel steht in scripts/i18n_scan_textnodes.py:20,50. Die 31
    # data-source-ref-Belege der alten Tranche bleiben erhalten, sind aber
    # keine offenen i18n-Knoten mehr.
    assert len(entries) == 0, (
        f"erwartete 0 offene Knoten (M11-View voll annotiert), gemessen {len(entries)}"
    )

    lines = VIEW.read_text(encoding="utf-8").splitlines()
    expected = Counter(line for line, _ in entries)
    actual = Counter()
    for line_no, line in enumerate(lines, start=1):
        count = line.count("data-source-ref=")
        if count:
            actual[line_no] += count
    missing = {line: (count, actual[line]) for line, count in expected.items()
               if actual[line] != count}
    assert not missing, f"offene Knoten ohne Quellbeleg (Zeile: erwartet/gefunden): {missing}"
