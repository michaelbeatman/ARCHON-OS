"""F5a / D09: strikte Leaf-Key-Parität aller 11 Locale-Kataloge gegen de.json.

Der bestehende ``tests/test_locale_parity.py`` faltt Plural-Objekte zu EINER
Nachricht zusammen und prüft nur 9 Sprachen — dadurch blieben it/nl und die
fehlenden ``plural.*.one``-Formen in ja/ko/zh unsichtbar. Dieser Test vergleicht
jeden Blatt-Key (inkl. Pluralkategorie) und alle 11 Kataloge.

Rot vor dem Fix (gemessen 2026-11-28): it -5, nl -3, ja/ko/zh je -10, ru +20.
Zaehlquelle der Referenz: ``static/locales/de.json`` (SSOT der Leaf-Keys).
Nach dem User-Umbau der Landing Page (hero.buttonDemo entfernt, demoCta auf
Status-Link reduziert, 'commercial' entschaerft; ``scripts/build_site_i18n.py``
neu laufen lassen) am 28.11.2026 ERNEUT gemessen: de = 5700 Leaf-Keys,
ru = 5720 (20 dokumentierte CLDR-Zusatzformen). Der Wert ist nicht der
alte Ratchet-Wert, sondern der Stand der neu generierten Kataloge.
"""

from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
LOCALES_DIR = REPO_ROOT / "static" / "locales"
REFERENCE_LANG = "de"
LANGUAGES = (
    "de", "en", "es", "fr", "it", "ja", "ko", "nl", "pt", "ru", "zh",
)
# Messbeleg v0.6.8.3 (07.12.2026): 5801 + 14 neue i18n-Leaf-Keys (Inbox-Marker,
# Settings-Fullscreen, App-Frame-Studio Raster/Resize, Dashboard-Tooltip) = 5815.
# 23.12.2026: 5931 + 12 Keys der Vorschau vor dem Veroeffentlichen (ui.release_push) = 5943.
EXPECTED_REFERENCE_KEYS = 5943

# Dokumentierte CLDR-Ausnahme: Russisch benötigt zusätzlich ``few``/``many``.
# Diese 20 Blätter sind abschlossene Positivliste — jede neue Abweichung ist rot.
ALLOWED_EXTRA: dict[str, frozenset[str]] = {
    "ru": frozenset(
        f"plural.{noun}.{form}"
        for noun in (
            "agent_count", "contact_count", "error_count", "file_count",
            "item_count", "message_count", "page_count", "result_count",
            "task_count", "warning_count",
        )
        for form in ("few", "many")
    ),
}


def flatten(node: object, prefix: str = "") -> dict[str, object]:
    """Liefert {vollständiger Punkt-Pfad: Blattwert} — Pluralformen inklusive."""
    leaves: dict[str, object] = {}
    if isinstance(node, dict):
        for key, value in node.items():
            path = f"{prefix}.{key}" if prefix else str(key)
            leaves.update(flatten(value, path))
    elif isinstance(node, list):
        for index, value in enumerate(node):
            leaves.update(flatten(value, f"{prefix}[{index}]"))
    else:
        leaves[prefix] = node
    return leaves


def load_flat(lang: str) -> dict[str, object]:
    path = LOCALES_DIR / f"{lang}.json"
    with path.open(encoding="utf-8") as fh:
        return flatten(json.load(fh))


def test_reference_catalog_has_measured_leaf_keys() -> None:
    reference = load_flat(REFERENCE_LANG)
    assert len(reference) == EXPECTED_REFERENCE_KEYS, (
        f"Referenzkatalog hat {len(reference)} statt {EXPECTED_REFERENCE_KEYS} Keys"
    )


def test_no_locale_is_missing_a_leaf_key() -> None:
    reference = set(load_flat(REFERENCE_LANG))
    problems: list[str] = []
    for lang in LANGUAGES:
        missing = sorted(reference - set(load_flat(lang)))
        if missing:
            problems.append(f"{lang}: {len(missing)} fehlend: {missing}")
    assert not problems, "Locale-Parität verletzt:\n" + "\n".join(problems)


def test_extra_leaf_keys_are_only_documented_cldr_forms() -> None:
    reference = set(load_flat(REFERENCE_LANG))
    problems: list[str] = []
    for lang in LANGUAGES:
        extra = set(load_flat(lang)) - reference
        undocumented = extra - ALLOWED_EXTRA.get(lang, frozenset())
        if undocumented:
            problems.append(f"{lang}: {len(undocumented)} undokumentiert: {sorted(undocumented)}")
    assert not problems, "Nicht erlaubte Extra-Keys:\n" + "\n".join(problems)
