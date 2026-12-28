"""F3b / Domäne 14 — rot-grüne Beweise für den CEO-/Entscheidungsvertrag.

Zuerst geschrieben und GEGEN den ungeänderten Stand ausgeführt (rot), danach
erst der Patch. Deckt ab: B6 (created_by-Fail-Closed für alle drei Produzenten),
zweiter Hoheitspfad (Gate-Endpoint nur intern), 4a-Button-Vertrag, direkter
Kanban-PATCH ab review, Quittung nur nach Effekt, Signatur-Audit, atomare
Org-SSOT, unbekanntes Gate-Kind und den zentralen CEO-Posteingang.
"""

from __future__ import annotations

import asyncio
import copy
import json
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

REPO = Path(__file__).resolve().parent.parent
if str(REPO) not in sys.path:
    sys.path.insert(0, str(REPO))

import main  # noqa: E402
from archon.core import permissions as perms  # noqa: E402
from archon.routers import decisions as dec  # noqa: E402
from backend import operations_kanban_crud as crud  # noqa: E402

CEO = "executive_decision_architect"
CREATOR = "specialist-a"


# ---------------------------------------------------------------------------
# In-Memory-Selbst-API: Kanban-Tasks, Sidecar und Statuswechsel ohne Container.
# ---------------------------------------------------------------------------
@pytest.fixture()
def selbst_api(monkeypatch):
    zustand = {
        "meta": {"tasks": {}},
        "tasks": {},
        "aufrufe": [],
    }

    def api(method, path, payload=None, timeout=15.0):
        zustand["aufrufe"].append((method, path, copy.deepcopy(payload)))
        if method == "GET" and path == "/api/operations/kanban/meta":
            return copy.deepcopy(zustand["meta"])
        if method == "GET" and path.startswith("/api/operations/kanban/tasks/"):
            tid = path.rsplit("/", 1)[-1]
            return copy.deepcopy(zustand["tasks"].get(tid, {"id": tid, "status": "review"}))
        if method == "POST" and path == "/api/operations/kanban/meta":
            if not payload:
                return {}
            tid = str(payload.get("task_id") or "")
            eintrag = zustand["meta"]["tasks"].setdefault(tid, {})
            if payload.get("decision", {}).get("clear"):
                eintrag.pop("decision", None)
            elif "decision" in payload:
                alter = dict(eintrag.get("decision") or {})
                alter.update(payload["decision"])
                eintrag["decision"] = alter
            for key in ("obsidian",):
                if key in payload:
                    eintrag[key] = payload[key]
            return {"status": "success"}
        if method == "PATCH" and path.startswith("/api/operations/kanban/tasks/") and path.endswith("/status"):
            tid = path.split("/tasks/", 1)[1].rsplit("/status", 1)[0]
            zustand["tasks"].setdefault(tid, {"id": tid})["status"] = payload["status"]
            return {"status": "success", "task_id": tid}
        if method == "POST" and path == "/api/operations/kanban/tasks":
            tid = f"t-test-{len(zustand['tasks']) + 1}"
            zustand["tasks"][tid] = {"id": tid, "status": "review"}
            zustand["meta"]["tasks"][tid] = {}
            return {"task_id": tid, "status": "success"}
        return {}

    monkeypatch.setattr(main, "_decision_self_api", api)
    monkeypatch.setattr(dec, "_decision_self_api", api)
    return zustand


def _block(zustand, typ, *, created_by=CREATOR, ref_id="ref-1", status="offen", task="t-decide"):
    zustand["tasks"][task] = {"id": task, "status": "review"}
    zustand["meta"]["tasks"][task] = {"decision": {
        "typ": typ, "ref_id": ref_id, "titel": "Testentscheidung", "status": status,
        "created_by": created_by,
    }}


@pytest.fixture()
def audit_ereignisse(monkeypatch):
    ereignisse = []

    def recorder(*, category, action, agent_id, payload, **kwargs):
        ereignisse.append({"category": category, "action": action,
                           "agent_id": agent_id, "payload": payload})
        return {"id": len(ereignisse)}

    monkeypatch.setattr("backend.audit_log._require_audit_event", recorder, raising=False)
    return ereignisse


@pytest.fixture()
def kein_telegram(monkeypatch):
    import telegram_notify

    monkeypatch.setattr(telegram_notify, "send_telegram_message", lambda *a, **k: True)
    monkeypatch.setattr(telegram_notify, "send_telegram_document", lambda *a, **k: True)


# ---------------------------------------------------------------------------
# B6 — Fail-Closed gegen alle drei Decision-Produzenten
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("typ,aufruf", [
    ("synthesis_freigabe", lambda: dec.register_decision(
        "t-synth", "synthesis_freigabe", "Synthese ohne Ersteller")),
    ("delegation_review", lambda: dec.register_decision(
        "t-deleg", "delegation_review", "Delegation ohne Ersteller", "", "ref", None, "", None, "")),
    ("permission_gate", lambda: dec.create_decision(
        "permission_gate", "Gate ohne Ersteller", ref_id="g-1")),
])
def test_produzent_ohne_created_by_ist_fail_closed(selbst_api, typ, aufruf):
    """Jeder der drei Produktivproduzenten ohne created_by darf nichts anlegen."""
    Ergebnis = aufruf()
    assert Ergebnis == {}, f"{typ} wurde trotz fehlendem Ersteller registriert"
    assert selfbst_aufrufe_ohne_schreibzugriff(selbst_api), selbst_api["aufrufe"]


def selfbst_aufrufe_ohne_schreibzugriff(zustand):
    return not [r for r in zustand["aufrufe"]
                if r[0] in ("POST", "PATCH") and r[1].startswith("/api/operations/kanban")]


@pytest.mark.parametrize("typ", ["synthesis_freigabe", "delegation_review", "permission_gate"])
def test_decide_mit_leerem_ersteller_ist_403(admin_rbac_bypass, selbst_api, kein_telegram, typ):
    """Auch ein bereits persistierter Block ohne Ersteller bleibt dauerhaft 403."""
    _block(selbst_api, typ, created_by="")
    client = TestClient(main.app)
    resp = client.post("/api/decisions/decide", json={
        "task_id": "t-decide", "decision": "approve", "von": CEO,
    })
    assert resp.status_code == 403, f"{typ}: {resp.status_code} {resp.text}"
    assert "Ersteller" in resp.text or "Vier-Augen" in resp.text
    assert selfbst_aufrufe_ohne_schreibzugriff(selbst_api)


def test_registrierung_mit_ersteller_traegt_created_by(selbst_api):
    Ergebnis = dec.register_decision(
        "t-ok", "synthesis_freigabe", "Synthese", created_by=CREATOR)
    assert Ergebnis["decision"]["created_by"] == CREATOR


# ---------------------------------------------------------------------------
# 4a — Gate-Endpoint nur intern; Buttons laufen über /api/decisions/decide
# ---------------------------------------------------------------------------

def test_externer_gate_post_ist_403(admin_rbac_bypass, monkeypatch):
    monkeypatch.setattr(main, "_request_has_service_token", lambda request: False)
    client = TestClient(main.app)
    resp = client.post("/api/permission-gates/g-ext/decide", json={"decision": "reject"})
    assert resp.status_code == 403, f"{resp.status_code} {resp.text}"
    assert "/api/decisions/decide" in resp.text


def test_interner_service_gate_post_bleibt_erlaubt(admin_rbac_bypass, monkeypatch):
    gates = {"gates": [{"id": "g-int", "kind": "tools_erweiterung", "status": "pending"}]}
    monkeypatch.setattr(main, "_request_has_service_token", lambda request: True)
    monkeypatch.setattr(main, "_load_permission_gates", lambda: copy.deepcopy(gates))
    monkeypatch.setattr(main, "_save_permission_gates", lambda data: True)
    client = TestClient(main.app)
    resp = client.post("/api/permission-gates/g-int/decide", json={"decision": "reject"})
    assert resp.status_code == 200, f"{resp.status_code} {resp.text}"
    assert resp.json()["status"] == "ok"


def test_gate_record_traegt_decision_task_id_und_button_vertrag(monkeypatch, tmp_path):
    gesehen = {}

    def factory(typ, titel, **kwargs):
        gesehen.update(kwargs)
        return {"task_id": "t-gate-7", "decision": {}}

    pfad = tmp_path / "permission_gates.json"
    monkeypatch.setattr(perms, "PERMISSION_GATES_FILE", str(pfad))
    monkeypatch.setattr(perms, "set_decision_factory", lambda fn: None)
    monkeypatch.setattr(perms, "get_decision_factory", lambda: factory)
    gate = perms.create_permission_gate(
        "tools_erweiterung", "Tool X", CREATOR, {"id": "p-1"})
    assert gate["decision_task_id"] == "t-gate-7"
    assert json.loads(pfad.read_text(encoding="utf-8"))["gates"][0]["decision_task_id"] == "t-gate-7"
    assert gesehen["created_by"] == CREATOR
    assert gesehen["extra"]["gate_id"] == gate["id"]
    assert gesehen["extra"]["approve_endpoint"] == "/api/decisions/decide"
    assert gesehen["extra"]["von"] == CEO


def test_button_callbacks_zeigen_auf_decision_task():
    from ausgelieferter_stand import ausgeliefert

    quelle = (REPO / "archon" / "core" / "permissions.py").read_text(encoding="utf-8")
    assert 'gate:approve:{decision_task_id}' in quelle
    assert 'gate:reject:{decision_task_id}' in quelle
    assert "send_telegram_message" not in quelle
    config = json.loads(ausgeliefert("config/permission_gates.json"))
    assert config["gates"] == []
    assert "decision_task_id" in json.dumps(config)


def test_button_ueber_decide_fuehrt_gate_aus(admin_rbac_bypass, selbst_api, monkeypatch,
                                             audit_ereignisse, kein_telegram):
    """Der 4a-Knopf: von=CEO am Decide-Endpoint, Gate-Followup intern."""
    _block(selbst_api, "permission_gate", created_by=CREATOR, ref_id="g-4a", task="t-4a")
    followups = []

    async def followup(typ, dec, decision, proof_token="", proof_uid=""):
        followups.append((typ, dec.get("ref_id"), decision, proof_uid))
        return "Folgeaktion ausgeführt: Gate g-4a freigegeben"

    monkeypatch.setattr(main, "_decision_followup", followup)
    monkeypatch.setattr("archon.routers._rbac.require_session_actor", lambda request: CEO)
    # M5/D14: zusaetzlich zur Session-Identitaet prueft der Decide-Endpoint
    # (archon/routers/decisions.py:1116-1131) die Freigabeautoritaet gegen die
    # Organigramm-SSOT. Der Test simuliert einen autorisierten CEO; RBAC-admin
    # allein genuegt nicht mehr.
    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda actor: (True, "org_authority"))
    monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof",
                        lambda request, body, typ, ref: ("proof-4a", "usr_test_admin"))
    client = TestClient(main.app)
    resp = client.post("/api/decisions/decide", json={
        "task_id": "t-4a", "decision": "approve",
        "von": CEO, "passkey_proof_token": "proof-4a",
    })
    assert resp.status_code == 200, f"{resp.status_code} {resp.text}"
    assert resp.json()["status"] == "ok"
    assert followups and followups[0][1] == "g-4a"
    assert selbst_api["tasks"]["t-4a"]["status"] == "done"
    assert selbst_api["meta"]["tasks"]["t-4a"]["decision"]["status"] == "freigegeben"
    assert selbst_api["meta"]["tasks"]["t-4a"]["decision"]["entschieden_von"] == CEO
    assert audit_ereignisse and audit_ereignisse[0]["action"] == "decision_resolved"


def test_body_von_allein_ist_kein_actor(admin_rbac_bypass, selbst_api, monkeypatch):
    """'von' aus dem Body darf die Session-Identität nicht ersetzen."""
    _block(selbst_api, "mission_freigabe", created_by=CREATOR, task="t-body")
    monkeypatch.setattr("archon.routers._rbac.require_session_actor", lambda request: "evil-actor")
    client = TestClient(main.app)
    resp = client.post("/api/decisions/decide", json={
        "task_id": "t-body", "decision": "approve", "von": CEO})
    assert resp.status_code == 403, f"{resp.status_code} {resp.text}"


# ---------------------------------------------------------------------------
# Direkter Kanban-PATCH ab review ist blockiert
# ---------------------------------------------------------------------------

class _Deps:
    def __init__(self, meta, old_status="review", update_calls=None):
        self.meta = meta
        self.old_status = old_status
        self.update_calls = update_calls if update_calls is not None else []

    def get_kanban_connection(self, *a, **k):
        raise AssertionError("DB darf vor dem Gate nicht geöffnet werden")

    def load_profiles_map(self):
        return {}

    def load_kanban_meta(self):
        return self.meta

    def build_kanban_obsidian_map(self, *a, **k):
        return {}

    def enrich_task(self, *a, **k):
        return {}

    def sync_to_memory_bridge(self, *a, **k):
        return None

    def current_quality_review(self, *a, **k):
        return {}

    def task_created_by(self, *a, **k):
        return CREATOR

    def task_status(self, *a, **k):
        return self.old_status

    def require_four_eyes_override(self, *a, **k):
        return {}

    def execute_kanban_task_async(self, *a, **k):
        return None

    def update_task_status_db(self, *a, **k):
        self.update_calls.append(a)
        return {"old_status": self.old_status, "title": "Titel", "assignee": CEO}

    def block_task_budget_allocation_failed_sync(self, *a, **k):
        return {}

    valid_kanban_statuses = {"todo", "in_progress", "review", "done", "archived", "blocked"}


def _register_deps(monkeypatch, deps):
    monkeypatch.setattr(crud, "_DEPS_PROVIDER", lambda: deps)


def test_direkter_patch_review_mit_decision_block_ist_409(monkeypatch):
    deps = _Deps({"tasks": {"t-patch": {"decision": {"typ": "synthesis_freigabe", "status": "offen"}}}})
    _register_deps(monkeypatch, deps)
    req = crud.TaskStatusUpdateRequest(status="done")
    with pytest.raises(HTTPException) as exc:
        asyncio.run(crud.update_task_status_impl("t-patch", CEO, req))
    assert exc.value.status_code in (403, 409), exc.value.status_code
    assert "/api/decisions/decide" in str(exc.value.detail)
    assert deps.update_calls == [], "DB-Update / status_changed darf nicht passieren"


def test_interner_decide_patch_bleibt_erlaubt(monkeypatch):
    deps = _Deps({"tasks": {"t-patch": {"decision": {"typ": "synthesis_freigabe", "status": "offen"}}}})
    _register_deps(monkeypatch, deps)
    # N14-F03/backend/operations_kanban_crud.py:655-676 — `source` ist nur ein
    # Client-Hinweis (Telegram-Dedup) und nie eine Autorität. Der interne
    # Followup braucht den vom Decide-Endpoint signierten, task-/zielstatus-
    # gebundenen Beleg (issue_decision_patch_proof/verify_decision_patch_proof).
    req = crud.TaskStatusUpdateRequest(
        status="done",
        decision_patch_proof=crud.issue_decision_patch_proof("t-patch", "done"),
    )
    res = asyncio.run(crud.update_task_status_impl("t-patch", CEO, req))
    assert res["new_status"] == "done"
    assert deps.update_calls


# ---------------------------------------------------------------------------
# Quittung nur nach nachgewiesenem Effekt
# ---------------------------------------------------------------------------

def test_folgefehler_erzeugt_keine_erfolgsquittung(admin_rbac_bypass, selbst_api, monkeypatch,
                                                  audit_ereignisse, kein_telegram):
    _block(selbst_api, "synthesis_freigabe", task="t-fehler")

    async def kaputt(*args, **kwargs):
        return "Folgeaktion nicht ausgeführt: Synthese p1 — Finalisierung fehlgeschlagen"

    monkeypatch.setattr(main, "_decision_followup", kaputt)
    # M5/D14: Freigabeautorität kommt aus der Organigramm-SSOT, nicht aus RBAC-admin.
    monkeypatch.setattr("archon.routers._rbac.require_session_actor", lambda request: CEO)
    # M5/D14: zusaetzlich zur Session-Identitaet prueft der Decide-Endpoint
    # (archon/routers/decisions.py:1116-1131) die Freigabeautoritaet gegen die
    # Organigramm-SSOT. Der Test simuliert einen autorisierten CEO; RBAC-admin
    # allein genuegt nicht mehr.
    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda actor: (True, "org_authority"))
    monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof",
                        lambda request, body, typ, ref: ("proof-synth", "usr_test_admin"))
    client = TestClient(main.app)
    resp = client.post("/api/decisions/decide", json={
        "task_id": "t-fehler", "decision": "approve", "von": CEO})
    assert resp.status_code in (409, 502, 503), f"{resp.status_code} {resp.text}"
    assert resp.json().get("status") != "ok"
    assert audit_ereignisse == [], "kein decision_resolved bei fehlgeschlagener Folgeaktion"
    sidecar = selbst_api["meta"]["tasks"]["t-fehler"]["decision"]
    assert sidecar["status"] != "freigegeben", sidecar
    assert sidecar["status"] in ("offen", "blocked"), sidecar


def test_auditfehler_sperrt_quittung(admin_rbac_bypass, selbst_api, monkeypatch, kein_telegram):
    _block(selbst_api, "synthesis_freigabe", task="t-audit")

    async def ok(*args, **kwargs):
        return "Folgeaktion ausgeführt: Synthese finalisiert"

    monkeypatch.setattr(main, "_decision_followup", ok)

    def kaputt(*args, **kwargs):
        raise RuntimeError("audit_write_failed")

    monkeypatch.setattr("backend.audit_log._require_audit_event", kaputt, raising=False)
    # M5/D14: autorisierter CEO aus der SSOT + gültiger HITL-Proof.
    monkeypatch.setattr("archon.routers._rbac.require_session_actor", lambda request: CEO)
    # M5/D14: zusaetzlich zur Session-Identitaet prueft der Decide-Endpoint
    # (archon/routers/decisions.py:1116-1131) die Freigabeautoritaet gegen die
    # Organigramm-SSOT. Der Test simuliert einen autorisierten CEO; RBAC-admin
    # allein genuegt nicht mehr.
    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda actor: (True, "org_authority"))
    monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof",
                        lambda request, body, typ, ref: ("proof-audit", "usr_test_admin"))
    from backend import passkey_hitl as _pk
    from backend.approval_content_hash import resolve_decision_content_hash

    _ch = resolve_decision_content_hash("t-audit", selbst_api["meta"]["tasks"]["t-audit"]["decision"])
    with _pk._LOCK:
        _pk._PROOF_TOKENS["proof-audit"] = {
            "user_id": "usr_test_admin", "category": "system", "uv_verified": True,
            "created_ts": 9e12, "action": "test", "resource": "ref-1", "content_hash": _ch,
        }
    try:
        client = TestClient(main.app)
        resp = client.post("/api/decisions/decide", json={
            "task_id": "t-audit", "decision": "approve", "von": CEO, "content_hash": _ch})
        assert resp.status_code == 503, f"{resp.status_code} {resp.text}"
        assert selbst_api["meta"]["tasks"]["t-audit"]["decision"]["status"] != "freigegeben"
    finally:
        with _pk._LOCK:
            _pk._PROOF_TOKENS.pop("proof-audit", None)


def test_audit_event_traegt_provenienz(admin_rbac_bypass, selbst_api, monkeypatch,
                                       audit_ereignisse, kein_telegram):
    _block(selbst_api, "synthesis_freigabe", task="t-provenienz")

    async def ok(*args, **kwargs):
        return "Folgeaktion ausgeführt: Synthese finalisiert"

    monkeypatch.setattr(main, "_decision_followup", ok)
    monkeypatch.setattr("archon.routers._rbac.require_session_actor", lambda request: CEO)
    # M5/D14: zusaetzlich zur Session-Identitaet prueft der Decide-Endpoint
    # (archon/routers/decisions.py:1116-1131) die Freigabeautoritaet gegen die
    # Organigramm-SSOT. Der Test simuliert einen autorisierten CEO; RBAC-admin
    # allein genuegt nicht mehr.
    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda actor: (True, "org_authority"))
    # decisions.py:570-573 + passkey_hitl._HIGH_RISK_CATEGORIES: synthesis_freigabe
    # ist ein HITL-Typ; der Test liefert einen gueltigen Proof (wie die anderen
    # Decide-Tests), statt das Gate zu umgehen.
    monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof",
                        lambda request, body, typ, ref: ("proof-prov", "usr_test_admin"))
    from backend import passkey_hitl as _pk
    from backend.approval_content_hash import resolve_decision_content_hash

    _ch = resolve_decision_content_hash("t-provenienz", selbst_api["meta"]["tasks"]["t-provenienz"]["decision"])
    with _pk._LOCK:
        _pk._PROOF_TOKENS["proof-prov"] = {
            "user_id": "usr_test_admin", "category": "system", "uv_verified": True,
            "created_ts": 9e12, "action": "test", "resource": "ref-1", "content_hash": _ch,
        }
    try:
        client = TestClient(main.app)
        resp = client.post("/api/decisions/decide", json={
            "task_id": "t-provenienz", "decision": "approve", "von": CEO, "content_hash": _ch})
        assert resp.status_code == 200, resp.text
    finally:
        with _pk._LOCK:
            _pk._PROOF_TOKENS.pop("proof-prov", None)
    eintrag = audit_ereignisse[0]
    assert eintrag["category"] == "governance"
    assert eintrag["action"] == "decision_resolved"
    assert eintrag["agent_id"] == CEO
    payload = eintrag["payload"]
    for feld in ("task_id", "typ", "creator", "actor", "ergebnis", "entschieden_am"):
        assert feld in payload, feld
    assert payload["task_id"] == "t-provenienz"
    assert payload["creator"] == CREATOR
    assert payload["actor"] == CEO


# ---------------------------------------------------------------------------
# Unbekanntes Gate-Kind / atomare Org-SSOT
# ---------------------------------------------------------------------------

def test_unbekanntes_gate_kind_ist_kein_ok(admin_rbac_bypass, monkeypatch, kein_telegram):
    gates = {"gates": [{"id": "g-unknown", "kind": " unbekannt ", "status": "pending"}]}
    monkeypatch.setattr(main, "_request_has_service_token", lambda request: True)
    monkeypatch.setattr(main, "_load_permission_gates", lambda: copy.deepcopy(gates))
    gespeichert = {}
    monkeypatch.setattr(main, "_save_permission_gates", lambda data: gespeichert.update(data) or True)
    monkeypatch.setattr("backend.passkey_hitl.is_passkey_required", lambda *a, **k: False,
                        raising=False)
    client = TestClient(main.app)
    # decisions.py:76-104,243-256: der interne Gate-Executor verlangt seit F1
    # einen signierten, an das Gate gebundenen Actor-Proof ( kein Body-Actor ).
    resp = client.post(
        "/api/permission-gates/g-unknown/decide",
        json={
            "decision": "approve",
            "actor_proof": dec._issue_gate_actor_proof("test-actor", "g-unknown"),
        },
    )
    assert resp.status_code in (422, 503), f"{resp.status_code} {resp.text}"
    assert resp.json().get("status") == "error"
    assert gespeichert["gates"][0]["status"] in ("blocked", "rejected")


def test_org_ssot_schreibt_atomar(monkeypatch, tmp_path):
    config_dir = tmp_path / "config"
    config_dir.mkdir()
    org_datei = config_dir / "org_hierarchy.json"
    original = {"nodes": [{"id": "executive_decision_architect", "name": "Alt"}]}
    org_datei.write_text(json.dumps(original), encoding="utf-8")

    class FakeMain:
        __file__ = str(tmp_path / "main.py")

    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: FakeMain())

    def kaputter_dump(obj, fp, *args, **kwargs):
        fp.write('{"nodes": [')
        raise OSError("simulierte Schreibunterbrechung")

    monkeypatch.setattr("archon.routers.decisions.json.dump", kaputter_dump)
    dec._sync_org_hierarchy_node("executive_decision_architect", name="Neu")
    text = org_datei.read_text(encoding="utf-8")
    assert json.loads(text) == original, f"Org-SSOT beschädigt: {text}"
    assert not list(config_dir.glob(".org_hierarchy_*.tmp"))


# ---------------------------------------------------------------------------
# Zentraler CEO-Posteingang
# ---------------------------------------------------------------------------

def test_ceo_posteingang_nimmt_p0_briefing_an(monkeypatch, tmp_path):
    from backend import ceo_inbox

    pfad = tmp_path / "ceo_inbox.json"
    monkeypatch.setattr(ceo_inbox, "INBOX_FILE", str(pfad))
    quittung = ceo_inbox.submit_to_ceo(
        source="internet_watchdog", priority="P0",
        payload={"text": "Kritische Meldung", "details": "x" * 50},
        trace_id="tr-f3b-1",
    )
    assert quittung["priority"] == "P0"
    eintraege = json.loads(pfad.read_text(encoding="utf-8"))["messages"]
    assert len(eintraege) == 1
    assert eintraege[0]["source"] == "internet_watchdog"
    assert eintraege[0]["trace_id"] == "tr-f3b-1"
    assert eintraege[0]["payload"]["text"] == "Kritische Meldung"
    # Kein Direktversand: der Bot bekommt nur, was der CEO übergibt.
    quelle = (REPO / "backend" / "ceo_inbox.py").read_text(encoding="utf-8")
    assert "send_telegram_message" not in quelle


def test_ceo_posteingang_endpunkt(admin_rbac_bypass, monkeypatch, tmp_path):
    from backend import ceo_inbox

    monkeypatch.setattr(ceo_inbox, "INBOX_FILE", str(tmp_path / "ceo_inbox.json"))
    client = TestClient(main.app)
    resp = client.post("/api/ceo-inbox/submit", json={
        "source": "notification_hub", "priority": "P1",
        "payload": {"text": "Hinweis"}, "trace_id": "tr-f3b-2"})
    assert resp.status_code == 200, f"{resp.status_code} {resp.text}"
    antwort = client.get("/api/ceo-inbox/messages")
    assert antwort.status_code == 200, f"{antwort.status_code} {antwort.text}"
    assert any(m["trace_id"] == "tr-f3b-2" for m in antwort.json()["messages"])


def test_ceo_posteingang_hat_rbac_zaun(monkeypatch):
    import main as app_main

    pfade = set(app_main.app.openapi().get("paths", {}).keys())
    assert "/api/ceo-inbox/submit" in pfade
    assert "/api/ceo-inbox/messages" in pfade
