"""Der CEO weckt inaktive Profile, indem er an sie delegiert. Alle anderen dürfen das nicht."""
import json

import pytest

import backend.trajectory_budget as tb
from archon.core import delegation, delegation_identity, hermes_parking, profiles
from archon.routers import _profile_lock
from tests.test_pilot_p1_team_activation import _make_ro_app_and_rw_data

CEO = "executive_decision_architect"
AUFTRAG = {"ziel_agent": "video_editor", "auftrag": "Schneide das Kurzvideo", "acceptance_criteria": "Datei liegt vor"}


@pytest.fixture
def welt(tmp_path, monkeypatch):
    """Profil ``video_editor`` ist inaktiv und im Hermes-Ordner geparkt; der Worker startet nicht wirklich."""
    app_dir, data_dir, _ = _make_ro_app_and_rw_data(tmp_path, monkeypatch)
    ordner = data_dir / "hermes_profiles"
    (ordner / "video_editor").mkdir()
    monkeypatch.setattr(hermes_parking, "CONTAINER_PROFILES", str(ordner))
    hermes_parking.sync_parked_profiles(json.loads((app_dir / "agent_profiles.json").read_text(encoding="utf-8")))
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "t.db"))
    monkeypatch.setattr(delegation, "_check_delegation_permission", lambda von, an: (True, "APEX"))
    for schritt in ("_isolate_child_scope", "_open_child_scope", "_build_signed_handoff", "_seed_child_session",
                    "_allocate_child_budget"):
        monkeypatch.setattr(delegation, schritt, lambda run: None)
    beauftragt = []

    def anlegen(run):
        beauftragt.append((run.ziel, _status()))
        run.task_id = "t-test"

    monkeypatch.setattr(delegation, "_insert_delegation_task", anlegen)
    monkeypatch.setattr(delegation, "_file_child_envelope", lambda run: None)
    monkeypatch.setattr(delegation, "_start_delegation_worker", lambda run: None)
    monkeypatch.setattr(delegation.delegation_store, "_spawn_background", lambda coro, name="": coro.close())
    marke = ordner / "video_editor" / hermes_parking.PARKED_MARKER
    assert marke.exists() and _status() == "inactive"
    return beauftragt, marke


def _status(profil="video_editor"):
    return next(p["status"] for p in profiles.api_get_hermes_profiles() if p["id"] == profil)


def _delegiere(von, sitzung, **felder):
    return delegation._execute_delegation(von, {**AUFTRAG, **felder}, "anbieter", {}, sitzung)


def test_ceo_aktiviert_und_delegiert_sofort(welt):
    beauftragt, marke = welt
    quittung = str(_delegiere(CEO, "ceo-1"))
    assert beauftragt == [("video_editor", "active")]
    assert "DELEGATION QUITTUNG" in quittung and "automatisch aktiviert" in quittung
    assert not marke.exists() and "video_editor" not in _profile_lock.locked_ids()
    assert "automatisch aktiviert" not in str(_delegiere(CEO, "ceo-2"))


def test_ceo_weckt_auch_standby(welt):
    from archon.core.orchestration import _set_agent_profile_status

    _set_agent_profile_status("video_editor", "standby")
    _delegiere(CEO, "ceo-3")
    assert welt[0] == [("video_editor", "active")]


@pytest.mark.parametrize("von", ["default", "video_lead"])
def test_andere_profile_aktivieren_nicht(welt, von):
    assert "INACTIVE_TARGET" in str(_delegiere(von, f"andere-{von}"))
    assert welt[0] == [] and _status() == "inactive"


def test_veraltete_profile_bleiben_gesperrt(welt):
    assert "DEPRECATED_TARGET" in str(_delegiere(CEO, "ceo-4", ziel_agent="legacy_bot"))
    assert welt[0] == []


@pytest.mark.parametrize("sperre", ["rechte", "pruefung", "budget"])
def test_abgelehnter_auftrag_aktiviert_nichts(welt, monkeypatch, sperre):
    if sperre == "rechte":
        monkeypatch.setattr(delegation, "_check_delegation_permission", lambda von, an: (False, "fremdes Team"))
    elif sperre == "pruefung":
        monkeypatch.setattr(delegation, "_check_delegation_eval_gate", lambda ziel, prof: (False, "nicht bestanden"))
    else:
        monkeypatch.setattr(tb, "reserve_hop", lambda *a, **k: {"allowed": False, "reason": "HOP_CAP_REACHED"})
    assert "❌" in str(_delegiere(CEO, f"ceo-{sperre}"))
    assert welt[0] == [] and _status() == "inactive" and welt[1].exists()


def test_gescheiterte_aktivierung_stoppt_den_auftrag(welt, monkeypatch):
    from archon.core import orchestration

    monkeypatch.setattr(orchestration, "_set_agent_profile_status", lambda *a, **k: False)
    assert "ACTIVATION_FAILED" in str(_delegiere(CEO, "ceo-5"))
    assert welt[0] == []


def test_agentenliste_zeigt_den_status(welt, monkeypatch):
    liste = delegation_identity._build_kader_roster_summary()
    assert "video_editor (Klara Schnitt | Video Editor) [inaktiv]" in liste
    assert "[veraltet]" in liste and "default (Hermes Default | Hermes Default)" in liste
    monkeypatch.setattr(delegation, "_load_org_hierarchy_map", lambda: {CEO: {"tier": 2}, "video_lead": {"tier": 2}})
    assert "aktiviert sie" in delegation._get_delegation_prompt_for(CEO)
    assert "nehmen keine Aufträge an" in delegation._get_delegation_prompt_for("video_lead")
