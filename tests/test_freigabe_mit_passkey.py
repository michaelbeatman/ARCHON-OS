"""Rechte-Gates auf der Freigabe-Seite brauchen einen Passkey; Paket-Installationen
laufen ueber dieselbe Freigabe wie neue Tools (Seite, Pop-up, Telegram)."""

from __future__ import annotations

import json
import sys
import time
import types

import pytest
from fastapi import HTTPException
from starlette.requests import Request

import backend.passkey_hitl as pk
import backend.tool_permission_manager as tpm
from archon.core import permissions
from archon.routers import inbox_tools, operations_approvals
from backend.passkey_hitl import decision_proof_action

GATE = "gate-20261228-ab12"


def _request(headers=None):
    import main

    raw = [(k.encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({
        "type": "http", "http_version": "1.1", "method": "POST", "scheme": "http",
        "path": "/", "raw_path": b"/", "query_string": b"", "root_path": "", "headers": raw,
        "client": ("127.0.0.1", 1), "server": ("testserver", 80), "app": main.app,
    })


def _gates():
    return permissions.load_permission_gates()["gates"]


def _proof(gate_id):
    from backend.approval_content_hash import resolve_request_content_hash

    token = f"proof-{time.time_ns()}"
    with pk._LOCK:
        pk._PROOF_TOKENS[token] = {
            "user_id": "owner", "category": "all", "uv_verified": True, "created_ts": time.time(),
            "action": decision_proof_action("permission_gate", gate_id), "resource": gate_id,
            "content_hash": resolve_request_content_hash(gate_id),
        }
    return token


@pytest.fixture()
def freigabe(monkeypatch, tmp_path):
    import main

    monkeypatch.setattr(permissions, "PERMISSION_GATES_FILE", str(tmp_path / "gates.json"))
    monkeypatch.setattr(permissions, "get_decision_factory", lambda: None)
    monkeypatch.setitem(sys.modules, "telegram_notify", types.SimpleNamespace(
        send_telegram_message=lambda *a, **k: True, send_telegram_decision=lambda *a, **k: True))
    monkeypatch.setattr(
        "archon.routers.auth.get_current_user_from_request",
        lambda _req: {"id": "owner", "username": "owner", "role": "admin", "is_service": False})
    monkeypatch.setattr(main, "require_admin", lambda r: {"role": "admin"})
    monkeypatch.setattr(main, "add_ticker", lambda *a, **k: None)
    # Der Followup ruft den Gate-Executor sonst per HTTP auf dem eigenen Server.
    monkeypatch.setattr(main, "_decision_self_api", lambda m, p, payload=None, timeout=None: (
        main.api_decide_permission_gate(_request(), p.split("/")[3], payload)))

    orig = tpm.ToolPermissionManager
    monkeypatch.setattr(tpm, "ToolPermissionManager", lambda: orig(db_path=str(tmp_path / "perm.db")))
    return tpm.ToolPermissionManager()


def _schreibe_gate(kind, payload, gate_id=GATE):
    permissions.save_permission_gates({"gates": [{
        "id": gate_id, "kind": kind, "status": "pending", "payload": payload, "requested_by": "agent"}]})


@pytest.mark.parametrize("kind", ["tools_erweiterung", "profil_loeschen", "paket_installation"])
def test_rechte_gate_ohne_passkey_wird_abgelehnt(freigabe, kind):
    _schreibe_gate(kind, {})
    with pytest.raises(HTTPException) as exc:
        operations_approvals.api_approve_request(_request(), GATE)
    assert exc.value.status_code == 403 and "Passkey" in str(exc.value.detail)
    assert _gates()[0]["status"] == "pending"


def test_kader_modellwechsel_bleibt_ein_klick(freigabe):
    _schreibe_gate("cadre_model_change", {})
    assert operations_approvals._is_rights_gate(GATE) is False
    assert operations_approvals._is_rights_gate("apr-1") is False


def _antrag(freigabe):
    antrag = freigabe.propose_tool_installation("requests", "pip", command="pip install requests")
    gate_id = tpm.request_owner_approval(antrag, "dev_agent")
    return antrag["permission_id"], gate_id


def test_wiederholter_antrag_erzeugt_nur_eine_freigabe(freigabe):
    assert _antrag(freigabe) == _antrag(freigabe)
    assert len(_gates()) == 1
    assert _gates()[0]["kind"] == "paket_installation"
    assert "pip install requests" in _gates()[0]["detail"]


def test_installation_startet_erst_nach_passkey(freigabe, monkeypatch):
    pid, gate_id = _antrag(freigabe)
    befehle = []
    monkeypatch.setattr(tpm.subprocess, "run", lambda args, **k: (
        befehle.append(args) or types.SimpleNamespace(returncode=0, stdout="ok", stderr="")))
    threads = []
    orig = tpm.start_approved_installation
    monkeypatch.setattr(
        "archon.routers.decisions.start_approved_installation", lambda p: threads.append(orig(p)))

    with pytest.raises(HTTPException):
        operations_approvals.api_approve_request(_request(), gate_id)
    assert befehle == [] and threads == []

    res = operations_approvals.api_approve_request(_request({"x-passkey-proof": _proof(gate_id)}), gate_id)
    assert res["result"]["status"] == "approved", json.dumps(res)
    threads[0].join(10)
    assert befehle == [["pip", "install", "requests"]]
    assert freigabe.list_proposals()[0]["status"] == "installed"
    assert freigabe.list_proposals()[0]["id"] == pid


def test_ablehnen_schliesst_den_antrag(freigabe):
    _, gate_id = _antrag(freigabe)
    from plugins.arcx.ceo_cadre_governance_bridge import decide_unified_request

    decide_unified_request(gate_id, "reject", actor="owner", reason="nein")
    assert freigabe.list_proposals()[0]["status"] == "rejected"
    assert _gates()[0]["status"] == "rejected"


def test_alter_weg_installiert_nicht_mehr_ohne_passkey(freigabe):
    pid, _ = _antrag(freigabe)
    with pytest.raises(HTTPException) as exc:
        inbox_tools.api_resolve_tool_proposal(_request(), pid, {"action": "grant"})
    assert exc.value.status_code == 403


@pytest.fixture()
def systemantrag(freigabe, monkeypatch):
    from backend.approval_policy_engine import approval_engine

    freigegeben = []
    satz = {"id": "apr-1", "domain": "system", "requester_id": "mcp"}
    monkeypatch.setattr(approval_engine, "get_request", lambda rid: satz)
    monkeypatch.setattr(approval_engine, "get_requests", lambda: [satz])
    monkeypatch.setattr(approval_engine, "approve_request", lambda rid, approver_id: (
        freigegeben.append(rid) or {"status": "approved"}))
    return satz, freigegeben


def test_systemantrag_braucht_passkey_andere_nicht(systemantrag):
    satz, freigegeben = systemantrag
    with pytest.raises(HTTPException) as exc:
        operations_approvals.api_approve_request(_request(), "apr-1")
    assert exc.value.status_code == 403 and "Passkey" in str(exc.value.detail)
    assert freigegeben == []

    proof = _proof("apr-1")
    operations_approvals.api_approve_request(_request({"x-passkey-proof": proof}), "apr-1")
    with pytest.raises(HTTPException):  # Nachweis gilt genau einmal
        operations_approvals.api_approve_request(_request({"x-passkey-proof": proof}), "apr-1")

    from backend.approval_content_hash import resolve_request_content_hash

    satz["domain"] = "agent_dispatch"
    operations_approvals.api_approve_request(
        _request({"x-content-hash": resolve_request_content_hash("apr-1")}), "apr-1"
    )
    assert freigegeben == ["apr-1", "apr-1"]


def test_telegram_und_token_geben_keinen_systemantrag_frei():
    from archon.routers._approval_passkey import deny_without_passkey

    with pytest.raises(HTTPException):
        deny_without_passkey({"domain": "system"})
    deny_without_passkey({"domain": "email"})
    # Stufe Guard ist der Standard: Geld braucht den Passkey, also nicht per Telegram.
    with pytest.raises(HTTPException):
        deny_without_passkey({"domain": "finance"})
