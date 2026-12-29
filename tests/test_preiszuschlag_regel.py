"""Preiszuschlag-Regel: hoechstens 2 Prozent UND hoechstens 100 Euro, sonst fragt Archon neu."""
from __future__ import annotations

import sqlite3
from decimal import Decimal

import pytest

from backend.price_tolerance import evaluate_surcharge, normalize_limit, parse_amount


def _check(approved, actual, **kw):
    return evaluate_surcharge(approved, actual, **{"percent": "2", "max_eur": "100.00", **kw})


@pytest.mark.parametrize(
    ("text", "value"),
    [
        ("4.800,00 €", "4800"), ("4800", "4800"), ("4.800", "4800"), ("4,800.50", "4800.50"), ("EUR 96,5", "96.5"),
        ("1 234,56 EUR", "1234.56"), ("119.9", "119.9"), (4800.0, "4800"),
        ("1,234", None), ("-5", None), ("ca. 50", None), ("", None), ("fehlt", None), (True, None),
        ("{{upstream.a.b}}", None), ("nan", None), ("1e5", None),
    ],
)
def test_betraege_lesen(text, value):
    assert parse_amount(text) == (Decimal(value) if value else None)


@pytest.mark.parametrize(
    ("approved", "actual", "needs_human"),
    [
        ("4800", "4920", True),     # die Geschichte aus dem Beitrag: 120 Euro, erlaubt sind 96
        ("4800", "4896", False),    # genau auf der Prozentgrenze
        ("4800", "4896,01", True),
        ("20000", "20100", False),  # genau auf der Eurogrenze
        ("20000", "20100,01", True),  # 0,5 Prozent, aber ueber 100 Euro
        ("40", "45", True),         # kleine Bestellung, 12,5 Prozent
        ("100", "80", False),       # guenstiger
        ("100", "100", False),
        ("", "100", True), ("0", "100", True), ("100", "", True), ("100", "0", True), ("100", "unklar", True),
    ],
)
def test_niedrigere_grenze_gewinnt(approved, actual, needs_human):
    assert _check(approved, actual)["needs_human"] is needs_human


def test_grenze_null_fragt_bei_jedem_aufschlag():
    assert _check("100", "100,01", percent="0")["needs_human"] is True
    assert _check("100", "100", percent="0", max_eur="0")["needs_human"] is False


def test_kaputte_grenzen_oeffnen_nichts():
    assert _check("100", "100", percent="", max_eur="")["needs_human"] is True


def test_nebenpruefungen_waehrung_und_beleg():
    assert _check("100", "100", checks={"Einkauf": "ja", "Controlling": "ja"})["needs_human"] is False
    assert _check("100", "100", checks={"Einkauf": "nein"})["needs_human"] is True
    assert _check("100", "100", checks={"Einkauf": "{{upstream.x.y}}"})["needs_human"] is True
    assert _check("100", "100", currency="USD")["needs_human"] is True
    beleg = "Netto 84,03 €, USt 15,97 €, Gesamt: 100,00 €."
    assert _check("100", "100", source_text=beleg)["needs_human"] is False
    assert _check("110", "101", source_text=beleg)["needs_human"] is True


def test_freigabetext_nennt_alle_zahlen():
    text = _check("4800", "4920")["text"]
    for part in ("4.800,00 €", "4.920,00 €", "120,00 € (2,50 Prozent)", "96,00 €"):
        assert part in text


def test_grenzen_einstellen_auch_in_bestehender_datenbank(tmp_path):
    from backend.approval_policy_engine import ApprovalPolicyEngine

    engine = ApprovalPolicyEngine(db_path=str(tmp_path / "a.db"))
    assert engine.get_surcharge_limits() == {"finance_surcharge_percent": "2", "finance_surcharge_max_eur": "100.00"}
    with sqlite3.connect(tmp_path / "a.db") as conn:
        # Lesen allein legt nichts an.
        assert conn.execute("SELECT COUNT(*) FROM approval_policies WHERE policy_key LIKE '%surcharge%'").fetchone()[0] == 0

    result = engine.update_policy("finance_surcharge_percent", "2,5", "michael")
    assert (result["old_value"], result["new_value"]) == ("2", "2.5")
    engine.update_policy("finance_surcharge_max_eur", "150", "michael")
    assert engine.get_surcharge_limits() == {"finance_surcharge_percent": "2.5", "finance_surcharge_max_eur": "150"}
    keys = [p["policy_key"] for p in engine.get_policies("finance")]
    assert len(keys) == len(set(keys))
    assert engine.verify_audit_integrity()["valid"] is True
    for bad in ("-1", "101", "viel", ""):
        with pytest.raises(ValueError):
            engine.update_policy("finance_surcharge_percent", bad, "michael")
    with pytest.raises(ValueError):
        normalize_limit("finance_surcharge_max_eur", "1e9")
