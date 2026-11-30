# -*- coding: utf-8 -*-
"""Belegt: ein teilbefuelltes Spiegel-Verzeichnis darf die JSON-SSOT nicht kuerzen.

Fund 30.11.2026 (Reihenfolge-Fehlschlag in tests/test_med_d01_d02_d05.py):
Wird der Profil-Cache invalidiert, waehrend das Hermes-Spiegelverzeichnis nur
einen Teil der Rollen enthaelt, lieferte api_get_hermes_profiles() die
abgeschnittene Liste — und cachte sie fuer die TTL-Dauer. Die Rollen-Aufloesung
im Capture-Pfad fiel danach fail-closed auf 'default' zurueck
(archon/routers/mission_control.py:362-368).
"""
from __future__ import annotations


def test_partial_mirror_dir_does_not_truncate_ssot(tmp_path, monkeypatch):
    import archon.core.profiles as cp

    mirror = tmp_path / "profiles"
    (mirror / "agile_scrum_master").mkdir(parents=True)

    monkeypatch.setattr(cp, "get_primary_hermes_profiles_dir", lambda: str(mirror))
    cp.invalidate_hermes_profiles_cache()

    profs = cp.api_get_hermes_profiles() or []
    ids = {str(p.get("id")) for p in profs}

    assert "agile_scrum_master" in ids, "Rolle aus dem Spiegelverzeichnis fehlt"
    assert "labor_law_hr_governance" in ids, (
        "SSOT-Rolle fehlt: der unvollstaendige Spiegel-Scan hat die JSON-SSOT gekuerzt"
    )
    assert len(ids) >= 60, f"nur {len(ids)} Profile geladen — SSOT wurde abgeschnitten"


def test_stale_mirror_dir_without_ssot_role_is_ignored(tmp_path, monkeypatch):
    """Ein Ordner ohne SSOT-Rolle (z. B. das entfernte 'alpha') erzeugt keine Rolle."""
    import archon.core.profiles as cp

    mirror = tmp_path / "profiles"
    (mirror / "agile_scrum_master").mkdir(parents=True)
    (mirror / "zz_stale_gone").mkdir(parents=True)

    monkeypatch.setattr(cp, "get_primary_hermes_profiles_dir", lambda: str(mirror))
    cp.invalidate_hermes_profiles_cache()

    ids = {str(p.get("id")) for p in (cp.api_get_hermes_profiles() or [])}
    assert "agile_scrum_master" in ids
    assert "zz_stale_gone" not in ids, "verwaister Ordner ohne SSOT-Rolle wurde als Rolle ausgeliefert"
