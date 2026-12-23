"""M11 (i18n-Tranche Usecase-View): echte Keys statt PENDING-Quellbelege.

Rot vor dem Patch, gruen danach. Aufgerufen werden die Produktivfunktionen
``i18n_scan_textnodes.scan`` sowie die Messfunktionen der bestehenden
Parittaetstests (``test_f5a_locale_leaf_parity`` /
``test_locale_parity``) - nicht nur Quelltextvergleiche.
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import re

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
VIEW = ROOT / "static" / "views" / "view_usecase_catalog.html"
LOCALES = ROOT / "static" / "locales"
LANGS = ("de", "en", "es", "fr", "it", "ja", "ko", "nl", "pt", "ru", "zh")

ANCHOR_RE = re.compile(r'data-i18n(?:-title|-placeholder)?="(view\.usecase_catalog\.[a-z0-9_]+)"')
EXPECTED_NEW_KEYS = 30
# Soll: v0.6.8.3 hat 14 weitere i18n-Leaf-Keys in allen 11 Katalogen ergaenzt
# (Inbox-Marker, Settings-Fullscreen, App-Frame-Studio Raster/Resize, Dashboard-Tooltip);
# gemessen in test_f5a_locale_leaf_parity.py (5815).
# 23.12.2026: 5931 + 12 Keys der Vorschau vor dem Veroeffentlichen (ui.release_push) = 5943.
EXPECTED_REFERENCE_KEYS = 5943


def _load(name: str, path: pathlib.Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def scanner():
    return _load("m11_i18n_scan_textnodes", ROOT / "scripts" / "i18n_scan_textnodes.py")


@pytest.fixture(scope="module")
def leaf():
    return _load("m11_f5a_locale_leaf_parity", ROOT / "tests" / "test_f5a_locale_leaf_parity.py")


@pytest.fixture(scope="module")
def parity():
    return _load("m11_locale_parity", ROOT / "tests" / "test_locale_parity.py")


def _resolve(document: object, key: str):
    current = document
    for part in key.split("."):
        if not isinstance(current, dict) or part not in current:
            return None
        current = current[part]
    return current


def test_usecase_view_has_no_open_nodes(scanner):
    """Der Scanner ist die Messquelle: 0 offene Knoten und 0 offene Attribute."""
    result = scanner.scan(VIEW)
    assert result.open_nodes == [], (
        f"{len(result.open_nodes)} offene Textknoten: "
        f"{[(node['line'], node['text']) for node in result.open_nodes]}"
    )
    assert result.attr_candidates == [], (
        f"{len(result.attr_candidates)} offene Attribute: "
        f"{[(entry['line'], entry['attr']) for entry in result.attr_candidates]}"
    )


def test_all_usecase_anchors_resolve_in_every_locale():
    source = VIEW.read_text(encoding="utf-8")
    anchors = ANCHOR_RE.findall(source)
    assert len(anchors) == 31, f"erwartet 31 Anker (26 Knoten + 5 Attribute), gemessen {len(anchors)}"
    keys = set(anchors)
    assert len(keys) == EXPECTED_NEW_KEYS, (
        f"erwartet {EXPECTED_NEW_KEYS} eindeutige Keys, gemessen {len(keys)}"
    )
    for lang in LANGS:
        catalog = json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))
        for key in sorted(keys):
            value = _resolve(catalog, key)
            assert isinstance(value, str) and value.strip(), f"{lang}:{key} leer oder fehlend"


def test_usecase_view_moved_to_done(parity):
    assert "view_usecase_catalog.html" in parity.VIEWS_DONE
    assert "view_usecase_catalog.html" not in parity.VIEWS_PENDING


def test_leaf_key_count_has_measurement_evidence(leaf):
    assert leaf.EXPECTED_REFERENCE_KEYS == EXPECTED_REFERENCE_KEYS, (
        f"test_f5a_locale_leaf_parity.py meldet {leaf.EXPECTED_REFERENCE_KEYS}, "
        f"erwartet {EXPECTED_REFERENCE_KEYS}"
    )
    assert len(leaf.load_flat("de")) == EXPECTED_REFERENCE_KEYS


def test_source_evidence_survives_anchor_migration():
    """Alle 31 Quellbelege der M10-Tranche bleiben auch mit Ankern erhalten."""
    source = VIEW.read_text(encoding="utf-8")
    assert source.count("data-source-ref=") == 31, "Quellbelege der M10-Tranche verloren"
    for token in ("USECASE_KATALOG_GUIDE.md", "usecase_catalog.json", "usecase_catalog.js"):
        assert token in source, f"Quellbeleg {token} fehlt"
