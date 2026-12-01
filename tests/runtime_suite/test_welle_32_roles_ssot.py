"""WELLE-32: `/api/roles` darf die SSOT nicht durch eine veraltete Kopie schatten.

Aus dem Scan: `GET /api/roles` lieferte `labor_law_hr_governance.runtime_status =
null` (die SSOT führt dort "active") und für **alle** 72 Rollen fehlten die
Budget-Felder (`monthly_cost_limit_eur`, `daily_cost_limit_eur`,
`daily_token_budget`) — sie standen nur in der SSOT. Ursache: `load_roles()`
nahm `roles.json` als Primärquelle und die SSOT-Projektion nur als Fallback;
`DEFAULT_ROLES_FIELDS` kannte die Felder zusätzlich gar nicht.

Jetzt: die SSOT bestimmt die Rollendaten, `roles.json` liefert nur UI-Zustand
nach (Avatar-data-URI, Favorit) und Rollen ohne SSOT-Profil.
"""

from __future__ import annotations

import json

import pytest

SSOT_FELDER = (
    "runtime_status",
    "monthly_cost_limit_eur",
    "daily_cost_limit_eur",
    "daily_token_budget",
)


def _ssot_rolle_mit_budget():
    """Kandidat direkt aus der SSOT-Datei (nicht aus der Projektion) — sonst
    ueberspringt der Test im Vorher-Stand und beweist nichts."""
    import os

    from archon.core.runtime import APP_ROOT

    with open(os.path.join(APP_ROOT, "agent_profiles.json"), encoding="utf-8") as fh:
        daten = json.load(fh)
    return next(
        (r for r in daten if isinstance(r, dict) and r.get("runtime_status") and r.get("monthly_cost_limit_eur")),
        None,
    )


def test_welle_32_projektion_kennt_die_ssot_felder():
    from archon.core.roles_data import DEFAULT_ROLES_FIELDS, load_default_roles

    for feld in SSOT_FELDER:
        assert feld in DEFAULT_ROLES_FIELDS, f"{feld} fehlt in der Rollenprojektion"

    rollen = load_default_roles()
    assert rollen, "SSOT-Projektion ist leer"
    assert any(r.get("monthly_cost_limit_eur") for r in rollen), (
        "keine einzige Rolle mit Budget-Grenze projiziert — /api/roles zeigt leere Kostenfelder"
    )


def test_welle_32_ssot_wert_schlaegt_veraltete_roles_json(monkeypatch, tmp_path):
    from archon.core import settings_state as ss

    kandidat = _ssot_rolle_mit_budget()
    if kandidat is None:
        pytest.skip("SSOT führt keine Rolle mit runtime_status UND Budget-Grenze")

    veraltet = tmp_path / "roles.json"
    veraltet.write_text(
        json.dumps(
            [
                {
                    "id": kandidat["id"],
                    "runtime_status": None,
                    "monthly_cost_limit_eur": 1,
                    "avatar_url": "data:image/png;base64,AAAA",
                    "is_favorite": True,
                }
            ]
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(ss, "ROLES_FILE", str(veraltet))
    ss.invalidate_ttl_cache(ss.load_roles)

    zeilen = {r["id"]: r for r in ss.load_roles()}
    assert kandidat["id"] in zeilen, "Rolle aus der SSOT fehlt in /api/roles"
    zeile = zeilen[kandidat["id"]]

    assert zeile["runtime_status"] == kandidat["runtime_status"], (
        "veralteter roles.json-Wert (null) schattiert die SSOT"
    )
    assert zeile["monthly_cost_limit_eur"] == kandidat["monthly_cost_limit_eur"], (
        "veralteter Budget-Wert aus roles.json schattiert die SSOT"
    )


def test_welle_32_ui_zustand_bleibt_erhalten(monkeypatch, tmp_path):
    """Avatar-data-URI und Favorit sind UI-Zustand und dürfen nicht überschrieben werden."""
    from archon.core import settings_state as ss

    kandidat = ss.load_default_roles()[0]
    veraltet = tmp_path / "roles.json"
    veraltet.write_text(
        json.dumps(
            [
                {
                    "id": kandidat["id"],
                    "avatar_url": "data:image/png;base64,AAAA",
                    "is_favorite": True,
                }
            ]
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(ss, "ROLES_FILE", str(veraltet))
    ss.invalidate_ttl_cache(ss.load_roles)

    zeile = {r["id"]: r for r in ss.load_roles()}[kandidat["id"]]

    assert zeile["avatar_url"] == "data:image/png;base64,AAAA"
    assert zeile["is_favorite"] is True


def test_welle_32_rolle_ohne_ssot_profil_bleibt_erhalten(monkeypatch, tmp_path):
    """Rollen, die nur in roles.json stehen, dürfen nicht verschwinden."""
    from archon.core import settings_state as ss

    veraltet = tmp_path / "roles.json"
    veraltet.write_text(
        json.dumps([{"id": "nur_in_roles_json", "name": "Sonderrolle"}]), encoding="utf-8"
    )
    monkeypatch.setattr(ss, "ROLES_FILE", str(veraltet))
    ss.invalidate_ttl_cache(ss.load_roles)

    ids = {r["id"] for r in ss.load_roles()}

    assert "nur_in_roles_json" in ids
