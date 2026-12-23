"""Stufe-1-Profile (CEO und default) aktivieren, deaktivieren und delegieren. Alle anderen dürfen das nicht."""
import json
import sqlite3

import pytest

import backend.trajectory_budget as tb
from archon.core import delegation, delegation_identity, hermes_parking, profiles
from archon.routers import _profile_lock
from plugins.arcx import ceo_cadre_governance_bridge as kader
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
    monkeypatch.setattr(delegation, "_apex_ids", lambda: frozenset({CEO, "default"}))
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


def test_default_aktiviert_ebenfalls(welt):
    assert "automatisch aktiviert" in str(_delegiere("default", "default-1"))


def test_andere_profile_aktivieren_nicht(welt):
    assert "INACTIVE_TARGET" in str(_delegiere("video_lead", "andere-1"))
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
    monkeypatch.setattr(delegation, "_load_org_hierarchy_map", lambda: {CEO: {"tier": 1}, "video_lead": {"tier": 2}})
    assert "aktiviert sie" in delegation._get_delegation_prompt_for(CEO)
    assert "nehmen keine Aufträge an" in delegation._get_delegation_prompt_for("video_lead")


def _antwort(von, *aenderungen):
    """Antwort eines Profils mit Kaderblock; liefert die Quittungen für den Chat."""
    block = json.dumps({"reason": "Plan", "changes": list(aenderungen)})
    quittungen: list = []
    kader.append_cadre_receipt(quittungen, f"Mein Plan.\n```cadre_proposal\n{block}\n```", von)
    return "\n".join(quittungen)


@pytest.fixture
def auftraege(tmp_path, monkeypatch):
    """Kanban mit einer leeren Aufgabentabelle."""
    from backend import operations_api

    datei = tmp_path / "kanban.db"
    with sqlite3.connect(datei) as db:
        db.execute("CREATE TABLE tasks (id TEXT, assignee TEXT, status TEXT)")
    monkeypatch.setattr(operations_api, "_get_kanban_connection", lambda *a, **k: sqlite3.connect(datei))

    def anlegen(profil, status):
        with sqlite3.connect(datei) as db:
            db.execute("INSERT INTO tasks VALUES ('t', ?, ?)", (profil, status))

    return anlegen


@pytest.mark.parametrize("von", [CEO, "default"])
def test_stufe_1_schaltet_an_und_ab(welt, auftraege, von):
    assert "✅ Klara Schnitt (`video_editor`) aktiviert" in _antwort(von, {"agent_id": "video_editor", "status": "active"})
    assert _status() == "active" and not welt[1].exists()
    auftraege("video_editor", "done")
    assert "deaktiviert" in _antwort(von, {"agent_id": "video_editor", "status": "inactive"})
    assert _status() == "inactive" and welt[1].exists()


def test_laufender_auftrag_verhindert_das_abschalten(welt, auftraege):
    _antwort(CEO, {"agent_id": "video_editor", "status": "active"})
    auftraege("video_editor", "in_progress")
    assert "laufenden Auftrag" in _antwort(CEO, {"agent_id": "video_editor", "status": "inactive"})
    assert _status() == "active"


def test_ohne_lesbares_kanban_wird_nichts_abgeschaltet(welt, monkeypatch):
    from backend import operations_api

    _antwort(CEO, {"agent_id": "video_editor", "status": "active"})
    monkeypatch.setattr(operations_api, "_get_kanban_connection", lambda *a, **k: 1 / 0)
    assert "nicht prüfbar" in _antwort(CEO, {"agent_id": "video_editor", "status": "inactive"})
    assert _status() == "active"


@pytest.mark.parametrize("ziel", ["default", CEO])
def test_stufe_1_bleibt_immer_aktiv(welt, auftraege, monkeypatch, ziel):
    echt = profiles.api_get_hermes_profiles()
    monkeypatch.setattr(profiles, "api_get_hermes_profiles", lambda *a, **k: [*echt, {"id": CEO, "status": "active"}])
    for von in (CEO, "default"):
        assert "bleiben immer aktiv" in _antwort(von, {"agent_id": ziel, "status": "inactive"})


def test_modellwechsel_braucht_weiter_die_freigabe(welt, auftraege, monkeypatch):
    from archon.routers import decisions

    tore: dict = {}
    monkeypatch.setattr(decisions, "_load_permission_gates", lambda: tore)
    monkeypatch.setattr(decisions, "_save_permission_gates", lambda daten: None)
    text = _antwort(CEO, {"agent_id": "video_editor", "status": "active", "model": "teuer/modell"})
    assert "HITL-Freigabe angelegt" in text and _status() == "inactive"
    assert tore["gates"][0]["status"] == "pending"


def test_andere_profile_schalten_nichts(welt, auftraege):
    assert _antwort("video_lead", {"agent_id": "video_editor", "status": "active"}) == ""
    assert _status() == "inactive"


def test_ceo_ohne_stufe_1_muss_weiter_fragen(welt, auftraege, monkeypatch):
    from archon.routers import decisions

    monkeypatch.setattr(delegation, "_apex_ids", lambda: frozenset({"default"}))
    monkeypatch.setattr(decisions, "_load_permission_gates", dict)
    monkeypatch.setattr(decisions, "_save_permission_gates", lambda daten: None)
    assert "HITL-Freigabe" in _antwort(CEO, {"agent_id": "video_editor", "status": "active"})
    assert _status() == "inactive"
    assert "STATUS DIREKT" not in kader.get_ceo_cadre_prompt(CEO)
    assert "STATUS DIREKT" in kader.get_ceo_cadre_prompt("default")


def test_neuer_status_gilt_sofort_in_jeder_abfrage(welt, auftraege):
    """Frueher kam nach dem Verwerfen des Caches gelegentlich der alte Stand zurueck."""
    for runde in range(20):
        soll = "inactive" if runde % 2 else "active"
        _antwort(CEO, {"agent_id": "video_editor", "status": soll})
        assert [_status(), _status()] == [soll, soll]
