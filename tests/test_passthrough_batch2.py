"""Batch 2: explizite Schemas statt PassthroughBody (15 Handler).

Je Handler ein Happy-Path ueber HTTP und ein 422-Negativtest (falscher Typ).
Zusaetzlich: Passkey-/Proof-Felder der Decision-Endpunkte kommen im Schema an.
"""

from __future__ import annotations

import copy
import hashlib
import sys
import types
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

REPO = Path(__file__).resolve().parent.parent
if str(REPO) not in sys.path:
    sys.path.insert(0, str(REPO))

import main  # noqa: E402
from archon.routers import (  # noqa: E402
    boardroom,
    containers,
    decisions,
    inbox_tools,
    marketplace,
    skills,
    vault,
)


@pytest.fixture(autouse=True)
def _guards(admin_rbac_bypass, monkeypatch):
    """Admin-/RBAC-Zaeune fuer alle Batch-2-Tests ausschalten (echte Logik bleibt)."""
    for mod in (boardroom, containers, marketplace, skills, vault):
        if hasattr(mod, "require_admin_or_503"):
            monkeypatch.setattr(mod, "require_admin_or_503", lambda *a, **k: None)
    monkeypatch.setattr(inbox_tools, "_require_session_actor", lambda request: "test-actor")
    monkeypatch.setattr(main, "add_ticker", lambda *a, **k: None, raising=False)
    return admin_rbac_bypass


def _client() -> TestClient:
    return TestClient(main.app)


# ---------------------------------------------------------------------------
# 1. boardroom.api_save_boardroom_frameworks
# ---------------------------------------------------------------------------


def test_boardroom_frameworks_happy(monkeypatch):
    import core_dispatcher

    monkeypatch.setattr(core_dispatcher, "CATEGORIZED_FRAMEWORKS", {"alt": {"a": "b"}}, raising=False)
    monkeypatch.setattr(boardroom, "_save_json", lambda *a, **k: None)
    resp = _client().post("/api/boardroom/frameworks", json={"cat": {"fw": "prompt"}})
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"
    assert core_dispatcher.CATEGORIZED_FRAMEWORKS == {"cat": {"fw": "prompt"}}


def test_boardroom_frameworks_wrong_type_422():
    resp = _client().post("/api/boardroom/frameworks", json=["kein-dict"])
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 2. ceo_inbox.api_submit_to_ceo
# ---------------------------------------------------------------------------


def test_ceo_inbox_submit_happy(monkeypatch, tmp_path):
    from backend import ceo_inbox

    monkeypatch.setattr(ceo_inbox, "INBOX_FILE", str(tmp_path / "ceo_inbox.json"))
    resp = _client().post("/api/ceo-inbox/submit", json={
        "source": "notification_hub", "priority": "P1",
        "payload": {"text": "Hinweis"}, "trace_id": "tr-batch2",
    })
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "ok"


def test_ceo_inbox_submit_wrong_type_422():
    resp = _client().post("/api/ceo-inbox/submit", json={"priority": ["P1"]})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 3. containers.save_container_settings / inject_container_config
# ---------------------------------------------------------------------------


def test_container_settings_happy(monkeypatch):
    captured: dict[str, Any] = {}
    monkeypatch.setattr(
        containers, "save_agent_config",
        lambda name, cfg: captured.update({"name": name, "cfg": cfg}),
    )
    resp = _client().post(
        "/api/v1/container/settings", params={"container_name": "agent-a"},
        json={"web_ui_port": 8082, "model": "m", "prompt": "p"},
    )
    assert resp.status_code == 200, resp.text
    assert captured == {
        "name": "agent-a",
        "cfg": {"web_ui_port": 8082, "model": "m", "prompt": "p"},
    }


def test_container_settings_wrong_type_422():
    resp = _client().post(
        "/api/v1/container/settings", params={"container_name": "agent-a"},
        json={"web_ui_port": "kein-port"},
    )
    assert resp.status_code == 422


class _FakeResp:
    status_code = 200

    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict:
        return {"ok": True}


class _FakeAsyncClient:
    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def post(self, url, json=None):
        return _FakeResp()


def test_container_inject_config_happy(monkeypatch):
    import utils.egress_guard as egress

    monkeypatch.setattr(egress, "check_target_url", lambda *a, **k: None)
    monkeypatch.setattr(containers.httpx, "AsyncClient", _FakeAsyncClient)
    resp = _client().post(
        "/api/v1/container/inject_config", params={"container_name": "hermes"},
        json={"model": "m", "system_prompt": "p"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"


def test_container_inject_config_wrong_type_422():
    resp = _client().post(
        "/api/v1/container/inject_config", params={"container_name": "hermes"},
        json={"model": ["kein-str"]},
    )
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 4. context_help.api_ask_help_assistant
# ---------------------------------------------------------------------------


def test_help_assistant_happy(monkeypatch):
    import api_provider
    from backend.agent_router import router_instance

    monkeypatch.setattr(api_provider, "collect_keys", lambda: {})

    async def _answer(*_a, **_k):
        return "Echte Antwort"

    monkeypatch.setattr(router_instance, "chat_completion", _answer)
    resp = _client().post("/api/help/ask", json={"view_id": "operations", "question": "Was tun?"})
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"


def test_help_assistant_wrong_type_422():
    resp = _client().post("/api/help/ask", json={"view_id": "operations", "question": ["x"]})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 5. core_settings.api_test_jev
# ---------------------------------------------------------------------------


def test_jev_test_happy(monkeypatch):
    import jev_router
    import utils.egress_guard as egress

    monkeypatch.setattr(egress, "check_public_url", lambda url: url)
    monkeypatch.setattr(jev_router, "test_jev_connection", lambda **k: {"status": "connected"})
    resp = _client().post("/api/v1/jev/test", json={
        "base_url": "https://example.org/api", "api_key": "key",
    })
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "connected"


def test_jev_test_wrong_type_422():
    resp = _client().post("/api/v1/jev/test", json={"base_url": ["kein-str"]})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 6. decisions.api_decide_permission_gate / api_decide_decision
# ---------------------------------------------------------------------------


def test_permission_gate_decision_schema_haelt_proof_felder():
    body = decisions.PermissionGateDecisionBody(
        decision="approve", actor_proof="actor-1", passkey_proof_token="proof-1",
    )
    dumped = body.model_dump()
    assert dumped["actor_proof"] == "actor-1"
    assert dumped["passkey_proof_token"] == "proof-1"


def test_decision_decide_schema_haelt_proof_und_hash_felder():
    body = decisions.DecisionDecideBody(
        task_id="t-1", decision="approve", passkey_proof_token="proof-1",
        actor_proof="actor-1", content_hash="a" * 64,
    )
    dumped = body.model_dump()
    assert dumped["passkey_proof_token"] == "proof-1"
    assert dumped["actor_proof"] == "actor-1"
    assert dumped["content_hash"] == "a" * 64


def test_permission_gate_reject_happy(monkeypatch):
    gates = {"gates": [{"id": "g-b2", "kind": "tools_erweiterung", "status": "pending", "payload": {}}]}
    gespeichert: dict[str, Any] = {}
    monkeypatch.setattr(main, "_request_has_service_token", lambda request: True)
    monkeypatch.setattr(main, "_load_permission_gates", lambda: copy.deepcopy(gates))
    monkeypatch.setattr(
        main, "_save_permission_gates", lambda data: gespeichert.update(data) or True,
    )
    monkeypatch.setitem(sys.modules, "telegram_notify", types.SimpleNamespace(
        send_telegram_message=lambda *a, **k: True))
    resp = _client().post("/api/permission-gates/g-b2/decide", json={"decision": "reject"})
    assert resp.status_code == 200, resp.text
    assert gespeichert["gates"][0]["status"] == "rejected"


def test_permission_gate_approve_reicht_actor_und_passkey_durch(monkeypatch):
    gates = {"gates": [{
        "id": "g-cap", "kind": "tools_erweiterung", "status": "pending", "payload": {"id": "p1"},
    }]}
    seen: dict[str, Any] = {}
    monkeypatch.setattr(main, "_request_has_service_token", lambda request: True)
    monkeypatch.setattr(main, "_load_permission_gates", lambda: copy.deepcopy(gates))
    monkeypatch.setattr(main, "_save_permission_gates", lambda data: True)
    monkeypatch.setattr(main, "save_profile", lambda payload: {"ok": True}, raising=False)
    monkeypatch.setattr(decisions, "_verify_gate_actor_proof", lambda proof, gate_id: (
        seen.update({"actor_proof": proof}) or "svc-actor"
    ))
    import backend.passkey_hitl as pk

    monkeypatch.setattr(pk, "is_passkey_required", lambda *a, **k: True)
    monkeypatch.setattr(pk, "consume_hitl_proof_token", lambda token, *a, **k: (
        seen.update({"passkey_proof_token": token}) or True
    ))
    monkeypatch.setitem(sys.modules, "telegram_notify", types.SimpleNamespace(
        send_telegram_message=lambda *a, **k: True))
    resp = _client().post("/api/permission-gates/g-cap/decide", json={
        "decision": "approve", "actor_proof": "actor-token", "passkey_proof_token": "proof-token",
    })
    assert resp.status_code == 200, resp.text
    assert seen == {"actor_proof": "actor-token", "passkey_proof_token": "proof-token"}


def test_permission_gate_missing_decision_bleibt_400(monkeypatch):
    monkeypatch.setattr(main, "_request_has_service_token", lambda request: True)
    resp = _client().post("/api/permission-gates/g-b2/decide", json={})
    assert resp.status_code == 400
    assert "decision muss approve oder reject sein" in resp.text


def test_permission_gate_wrong_type_422(monkeypatch):
    monkeypatch.setattr(main, "_request_has_service_token", lambda request: True)
    resp = _client().post("/api/permission-gates/g-b2/decide", json={"decision": ["approve"]})
    assert resp.status_code == 422


def test_decide_decision_happy_reicht_proof_felder_durch(monkeypatch):
    captured: dict[str, Any] = {}

    def fake_cas(turn):
        captured.update(turn.body)
        return {"dec": {"typ": "mission_freigabe", "ref_id": "ref-1", "status": "offen"}}

    async def _empty(*a, **k):
        return ""

    monkeypatch.setattr(decisions, "_cas_claim", fake_cas)
    monkeypatch.setattr(decisions, "_patch_decided_status", _empty)
    monkeypatch.setattr(decisions, "_run_decided_followup", _empty)
    monkeypatch.setattr(decisions, "_verify_decided_status", _empty)
    monkeypatch.setattr(decisions, "_audit_decision", _empty)
    monkeypatch.setattr(decisions, "_write_decision_receipt", _empty)
    monkeypatch.setattr(decisions, "_send_decision_ping", lambda *a, **k: None)
    resp = _client().post("/api/decisions/decide", json={
        "task_id": "t-b2", "decision": "approve",
        "passkey_proof_token": "proof-b2", "actor_proof": "actor-b2",
        "content_hash": "b" * 64,
    })
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "ok"
    assert captured["passkey_proof_token"] == "proof-b2"
    assert captured["actor_proof"] == "actor-b2"
    assert captured["content_hash"] == "b" * 64


def test_decide_decision_missing_decision_bleibt_400(monkeypatch):
    async def _empty(*a, **k):
        return ""

    monkeypatch.setattr(decisions, "_patch_decided_status", _empty)
    resp = _client().post("/api/decisions/decide", json={"task_id": "t-b2"})
    assert resp.status_code == 400
    assert "decision muss approve oder reject sein" in resp.text


def test_decide_decision_wrong_type_422():
    resp = _client().post("/api/decisions/decide", json={"task_id": ["t-b2"], "decision": "approve"})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 7. inbox_tools
# ---------------------------------------------------------------------------


def test_inbox_watcher_config_happy(monkeypatch):
    from backend import inbox_watcher

    monkeypatch.setattr(inbox_watcher, "get_inbox_config", lambda: {
        "enabled": True, "watch_folder": "/alt", "processed_folder": "/alt/proc",
        "interval_seconds": 10, "auto_assignee": "hermes-researcher",
    })
    gespeichert: dict[str, Any] = {}
    monkeypatch.setattr(inbox_watcher, "save_inbox_config", lambda cfg: (
        gespeichert.update(cfg) or True
    ))
    resp = _client().post("/api/inbox-watcher/config", json={
        "enabled": False, "watch_folder": "/neu",
    })
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"
    assert gespeichert["enabled"] is False and gespeichert["watch_folder"] == "/neu"
    assert gespeichert["interval_seconds"] == 10


def test_inbox_watcher_config_wrong_type_422():
    resp = _client().post("/api/inbox-watcher/config", json={"interval_seconds": "zehn"})
    assert resp.status_code == 422


def test_tool_proposal_create_happy(monkeypatch):
    import backend.tool_permission_manager as tpm

    captured: dict[str, Any] = {}

    class _FakeMgr:
        @staticmethod
        def propose_tool_installation(**kwargs):
            captured.update(kwargs)
            return {"status": "success", "permission_id": "p-1"}

    monkeypatch.setattr(tpm, "tool_permission_manager", _FakeMgr())
    monkeypatch.setattr(tpm, "request_owner_approval", lambda proposal, actor: None)
    resp = _client().post("/api/tools/proposals", json={
        "tool_name": "requests", "tool_type": "pip",
        "reason": "brauche ich", "command": "pip install requests",
    })
    assert resp.status_code == 200, resp.text
    assert captured["tool_name"] == "requests"
    assert captured["requested_by"] == "test-actor"


def test_tool_proposal_create_wrong_type_422():
    resp = _client().post("/api/tools/proposals", json={"tool_name": ["x"]})
    assert resp.status_code == 422


def test_tool_proposal_resolve_happy(monkeypatch):
    import backend.tool_permission_manager as tpm

    seen: dict[str, Any] = {}

    class _FakeMgr:
        @staticmethod
        def resolve_proposal(permission_id, action="grant"):
            seen.update({"id": permission_id, "action": action})
            return {"status": "success", "action": action}

    monkeypatch.setattr(tpm, "tool_permission_manager", _FakeMgr())
    resp = _client().post("/api/tools/proposals/p-1/resolve", json={"action": "reject"})
    assert resp.status_code == 200, resp.text
    assert seen == {"id": "p-1", "action": "reject"}


def test_tool_proposal_resolve_wrong_type_422():
    resp = _client().post("/api/tools/proposals/p-1/resolve", json={"action": ["reject"]})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 8. marketplace
# ---------------------------------------------------------------------------


def test_marketplace_assign_happy(monkeypatch, tmp_path):
    canonical = tmp_path / "canonical" / "email" / "SKILL.md"
    canonical.parent.mkdir(parents=True)
    canonical.write_text("ECHTE SKILL", encoding="utf-8")
    profiles = [{"id": "hr_recruiter", "name": "HR", "skills": ["research"]}]
    monkeypatch.setattr(marketplace, "require_admin_or_503", lambda *a, **k: None)
    monkeypatch.setattr("archon.routers._profile_lock.locked_ids", set)
    monkeypatch.setattr(marketplace, "api_get_hermes_profiles", lambda: copy.deepcopy(profiles))
    monkeypatch.setattr(marketplace, "invalidate_hermes_profiles_cache", lambda: None)
    monkeypatch.setattr(marketplace, "resolve_wired_skills", lambda names: (list(names), []))
    monkeypatch.setattr(marketplace, "_marketplace_wired_skill_path", lambda name: str(canonical))
    saved: list[Any] = []
    monkeypatch.setitem(marketplace._DEPS, "save_all_agent_profiles", lambda rows: saved.append(rows))
    from scripts import sync_soul_modes as sync

    monkeypatch.setattr(sync, "sync_single_agent_capabilities_to_soul", lambda *a, **k: None, raising=False)
    monkeypatch.setattr(
        sync, "refresh_soul_pin_for_agents",
        lambda target_agent_id=None: {"pin_refreshed": True}, raising=False,
    )
    monkeypatch.setattr(marketplace, "HERMES_PROFILES_DIR", str(tmp_path / "runtime"))
    monkeypatch.setattr(marketplace, "HERMES_PROFILES_BASE", str(tmp_path / "base"))
    monkeypatch.setattr(
        marketplace.os.path, "expanduser",
        lambda p: str(tmp_path / "host") if "hermes/profiles" in p.replace("\\", "/") else p,
    )
    resp = _client().post("/api/marketplace/skills/assign", json={
        "profile_id": "hr_recruiter", "skill_name": "email",
    })
    assert resp.status_code == 200, resp.text
    assert resp.json()["assigned_skill"] == "email"
    assert saved and "email" in saved[-1][0]["skills"]


def test_marketplace_assign_wrong_type_422():
    resp = _client().post("/api/marketplace/skills/assign", json={"profile_id": ["hr"], "skill_name": "x"})
    assert resp.status_code == 422


def test_marketplace_recruit_happy(monkeypatch, tmp_path):
    import backend.eu_ai_act_inventory as inv
    from scripts import sync_soul_modes as sync

    prompt = "Du bist ein Recruiter."
    runtime = tmp_path / "runtime"
    base = tmp_path / "base"
    host = tmp_path / "host"
    workspace = tmp_path / "workspace"
    host.mkdir()
    monkeypatch.setattr(marketplace, "HERMES_PROFILES_DIR", str(runtime))
    monkeypatch.setattr(marketplace, "HERMES_PROFILES_BASE", str(base))
    monkeypatch.setattr(inv, "WORKSPACE_DIR", str(workspace))
    monkeypatch.setattr(
        marketplace.os.path, "expanduser",
        lambda p: str(host) if "hermes/profiles" in p.replace("\\", "/") else p,
    )
    monkeypatch.setattr(marketplace, "_require_marketplace_backend", lambda name: None)
    monkeypatch.setattr(marketplace, "resolve_wired_skills", lambda names: (list(names), []))
    monkeypatch.setattr(marketplace, "_marketplace_negative_scope_guard", lambda pid, p: None)
    monkeypatch.setattr(marketplace, "get_template_detail", lambda src, tid: {
        "name": "HR Recruiter", "category": "1. Strategie", "description": "Test",
        "system_prompt": prompt, "skills": ["email"],
    })
    monkeypatch.setattr(marketplace, "api_get_hermes_profiles", lambda: [])
    monkeypatch.setattr(marketplace, "invalidate_hermes_profiles_cache", lambda: None)
    monkeypatch.setitem(marketplace._DEPS, "save_all_agent_profiles", lambda rows: None)
    monkeypatch.setattr(
        sync, "refresh_soul_pin_for_agents",
        lambda target_agent_id=None: {"pin_refreshed": True}, raising=False,
    )
    expected_hash = hashlib.sha256(prompt.encode("utf-8")).hexdigest()
    monkeypatch.setattr(inv, "compute_live_soul_sha256", lambda pid: expected_hash)
    resp = _client().post("/api/marketplace/recruit", json={
        "source": "fabric", "template_id": "email", "name": "Test Recruiter",
    })
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"


def test_marketplace_recruit_wrong_type_422():
    resp = _client().post("/api/marketplace/recruit", json={"source": ["fabric"]})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 9. skills.api_skills_rag_store
# ---------------------------------------------------------------------------


def test_skills_rag_store_happy(monkeypatch):
    captured: dict[str, Any] = {}

    class _Rag:
        @staticmethod
        def store_system_metric(payload):
            captured.update(payload)
            return {"status": "ok"}

    monkeypatch.setitem(
        skills._DEPS, "skills_engine", types.SimpleNamespace(rag=_Rag()),
    )
    resp = _client().post("/api/v1/skills/rag/store", json={"metric": "cpu", "value": 42})
    assert resp.status_code == 200, resp.text
    assert captured == {"metric": "cpu", "value": 42}


def test_skills_rag_store_wrong_type_422():
    resp = _client().post("/api/v1/skills/rag/store", json=["kein-dict"])
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# 10. vault.api_edit_vault_file_direct
# ---------------------------------------------------------------------------


def test_vault_edit_happy(monkeypatch, tmp_path):
    monkeypatch.setattr(vault, "_tenant_vault_context", lambda: ("default", str(tmp_path)))
    monkeypatch.setattr(vault, "_audit_vault_mutation", lambda *a, **k: None)
    target = tmp_path / "note.md"
    resp = _client().post("/api/vault/edit", json={"path": str(target), "content": "# neu"})
    assert resp.status_code == 200, resp.text
    assert target.read_text(encoding="utf-8") == "# neu"


def test_vault_edit_wrong_type_422():
    resp = _client().post("/api/vault/edit", json={"path": ["x"], "content": "y"})
    assert resp.status_code == 422
