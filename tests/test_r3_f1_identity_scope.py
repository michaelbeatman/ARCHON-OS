"""R3/F1 — Negativtests für Identität, Scopes, Actor, Decide und Konfliktauflösung.

Jeder Test bildet einen der neun HIGH-Befunde aus Domain 04/14 ab und muss
gegen den ungeänderten Working Tree rot sein. Es werden keine Gate-Regeln
gelockert und keine fremden Assertions abgeschwächt.
"""
from __future__ import annotations

import asyncio
import sys
import types
from pathlib import Path
from typing import Any

import pytest
from fastapi import HTTPException
from starlette.requests import Request

ROOT = Path(__file__).resolve().parents[1]


def _req(headers: dict[str, str] | None = None, path: str = "/api/test") -> Request:
    raw = [(str(k).lower().encode("ascii"), str(v).encode("ascii"))
           for k, v in (headers or {}).items()]
    return Request({
        "type": "http",
        "method": "POST",
        "path": path,
        "headers": raw,
        "query_string": b"",
        "scheme": "http",
        "server": ("test", 80),
        "client": ("test", 1234),
    })


# ---------------------------------------------------------------------------
# R3-04-01: Service-Token darf nicht unabhängig von Scopes admin werden
# ---------------------------------------------------------------------------

def test_r3_04_01_read_only_service_token_is_not_admin(monkeypatch):
    import main as app_main
    from archon.routers import auth as auth_router
    from backend.auth_service import auth_service

    monkeypatch.setenv("ARCHON_SERVICE_TOKEN_SCOPE_KEY", "r3f1-scope-key")
    token = app_main._issue_service_token(
        "r3f1-bearer", ["read_only"], signing_key="r3f1-scope-key"
    )
    monkeypatch.setattr(app_main, "_get_service_token", lambda: token)
    monkeypatch.setattr(auth_service, "is_auth_enabled", lambda: True)

    request = _req({"host": "localhost", "x-archon-service-token": token})
    user = auth_router.get_current_user_from_request(request)
    assert user.get("role") != "admin", "read_only-Service-Token wurde als admin interpretiert"

    with pytest.raises(HTTPException) as denial:
        auth_router.require_admin(request)
    assert denial.value.status_code == 403


# ---------------------------------------------------------------------------
# R3-04-02: Legacy-Token ohne Punkte erhält KEIN admin_full
# ---------------------------------------------------------------------------

def test_r3_04_02_legacy_bearer_has_no_admin_full_scope(monkeypatch):
    import main as app_main

    monkeypatch.delenv("ARCHON_SERVICE_TOKEN_SCOPE_KEY", raising=False)
    monkeypatch.setattr(app_main, "_get_service_token", lambda: "r3f1-plain-legacy")

    claims = app_main._service_token_claims("r3f1-plain-legacy")
    assert claims.get("claims_verified") is False
    assert "admin_full" not in (claims.get("scopes") or []), (
        "Legacy-Token trägt den geprüften Vollzugriffsscope"
    )
    request = _req({"x-archon-service-token": "r3f1-plain-legacy"})
    assert app_main._request_has_service_token(request, required_scope="admin_full") is False


# ---------------------------------------------------------------------------
# R3-04-03: Gate-Executor übernimmt keine Freigabe-Identität aus dem Body
# ---------------------------------------------------------------------------

def test_r3_04_03_gate_executor_ignores_body_user_id(monkeypatch):
    import backend.passkey_hitl as passkey_hitl
    from archon.core import provider_registry
    from archon.routers import decisions

    captured: dict[str, Any] = {}
    fake_main = types.SimpleNamespace(
        _request_has_service_token=lambda request: True,
        require_admin=lambda request: None,
        _load_permission_gates=lambda: {
            "gates": [{"id": "gate-r3f1", "status": "pending", "kind": "system"}]
        },
        _save_permission_gates=lambda gates: None,
    )
    monkeypatch.setattr(provider_registry, "get_provider", lambda name: fake_main)
    monkeypatch.setattr(passkey_hitl, "is_passkey_required", lambda uid, category: True)

    def _consume(proof, uid, category, **kwargs):
        captured["uid"] = uid
        return True

    monkeypatch.setattr(passkey_hitl, "consume_hitl_proof_token", _consume)

    request = _req({"host": "localhost", "x-archon-service-token": "svc"})
    body = {
        "decision": "approve",
        "user_id": "victim",
        "passkey_proof_token": "dummy-proof",
    }
    with pytest.raises(HTTPException) as denial:
        decisions.api_decide_permission_gate(request, "gate-r3f1", body)  # type: ignore[arg-type]
    assert denial.value.status_code == 403
    assert captured.get("uid") != "victim", (
        "Gate-Executor hat die Body-UID als Freigabe-Identität verwendet"
    )


# ---------------------------------------------------------------------------
# R3-04-04: RP-ID/Origin aus serverseitiger SSOT, nicht aus dem Host-Header
# ---------------------------------------------------------------------------

def test_r3_04_04_rp_id_and_origin_ignore_foreign_host_header(monkeypatch):
    import backend.passkey_hitl as passkey_hitl
    from archon.routers import auth as auth_router

    monkeypatch.delenv("ARCHON_PASSKEY_RP_ID", raising=False)
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGIN", "https://archon.internal.example")

    request = _req({
        "host": "evil.attacker.example",
        "origin": "https://evil.attacker.example",
        "x-forwarded-host": "evil.attacker.example",
    })
    rp_id, origin = auth_router._request_rp_id_and_origin(request)
    assert rp_id != "evil.attacker.example"
    assert "evil.attacker.example" not in (origin or "")

    ssot_rp, ssot_origin = passkey_hitl.passkey_server_identity()
    assert rp_id == ssot_rp
    assert origin == ssot_origin


def test_loopback_rp_id_derived_from_allowlisted_host(monkeypatch):
    """Ohne Env-Identität muss die Loopback-Seite (127.0.0.1/localhost:Port)
    eine zum Browser-Origin passende RP-ID/Origin erhalten — sonst lehnt
    der Browser die Ceremony mit 'invalid domain' ab (Bug 12.12.2026)."""
    from archon.routers import auth as auth_router

    monkeypatch.delenv("ARCHON_PASSKEY_RP_ID", raising=False)
    monkeypatch.delenv("ARCHON_PASSKEY_ORIGIN", raising=False)

    rp_id, origin = auth_router._request_rp_id_and_origin(_req({"host": "127.0.0.1:8501"}))
    assert (rp_id, origin) == ("127.0.0.1", "http://127.0.0.1:8501")

    rp_id, origin = auth_router._request_rp_id_and_origin(_req({"host": "localhost:8501"}))
    assert (rp_id, origin) == ("localhost", "http://localhost:8501")

    rp_id, origin = auth_router._request_rp_id_and_origin(_req({"host": "[::1]:8501"}))
    assert (rp_id, origin) == ("::1", "http://[::1]:8501")

    # Fremder Host bleibt SSOT-Default (fail-closed, kein Host-Vertrauen)
    rp_id, origin = auth_router._request_rp_id_and_origin(_req({"host": "evil.attacker.example:8501"}))
    assert (rp_id, origin) == ("localhost", "http://localhost")

    # Explizite Env-Identität gewinnt immer gegen den Loopback-Host
    monkeypatch.setenv("ARCHON_PASSKEY_RP_ID", "archon.internal")
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGIN", "https://archon.internal")
    rp_id, origin = auth_router._request_rp_id_and_origin(_req({"host": "127.0.0.1:8501"}))
    assert (rp_id, origin) == ("archon.internal", "https://archon.internal")


# ---------------------------------------------------------------------------
# R3-04-05: CRM-Ingest muss den Dual-LLM-Chokepoint durchlaufen
# ---------------------------------------------------------------------------

def test_r3_04_05_crm_ingest_uses_dual_llm_chokepoint(monkeypatch):
    script_path = ROOT / "scripts"
    if str(script_path) not in sys.path:
        monkeypatch.syspath_prepend(str(script_path))
    import backend.dual_llm_sanitizer as sanitizer
    import local_security_guard as guard
    import scripts.archon_crm_mcp as crm_mcp

    calls: dict[str, Any] = {}

    def _fake_sanitize(raw_text, **kwargs):
        calls["sanitize"] = kwargs
        return {
            "is_safe": True,
            "clean_summary": str(raw_text),
            "verdict": "safe",
            "llm_classification_executed": True,
        }

    def _forbidden_regex_scan(*args, **kwargs):
        raise AssertionError("Regex-Scan ohne Dual-LLM-Chokepoint verwendet")

    monkeypatch.setattr(sanitizer, "sanitize_external_input", _fake_sanitize)
    monkeypatch.setattr(guard, "scan_prompt_injection", _forbidden_regex_scan)

    class _Items:
        def __init__(self, items):
            self._items = list(items)

        def Sort(self, *_args, **_kwargs):
            return None

        def __iter__(self):
            return iter(self._items)

    incoming = types.SimpleNamespace(
        Body="Normaler Projektstatus",
        Subject="Status",
        SenderEmailAddress="sender@example.invalid",
        SenderName="Sender",
        To="me@example.invalid",
        ReceivedTime="2026-11-29 10:00:00",
        EntryID="r3f1-mail-1",
    )
    namespace = types.SimpleNamespace(
        GetDefaultFolder=lambda idx: types.SimpleNamespace(
            Items=_Items([incoming] if idx == 6 else [])
        )
    )
    client_mod = types.ModuleType("win32com.client")
    client_mod.Dispatch = lambda _name: types.SimpleNamespace(  # type: ignore[attr-defined]
        GetNamespace=lambda _n: namespace
    )
    win32_mod = types.ModuleType("win32com")
    win32_mod.client = client_mod  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "win32com", win32_mod)
    monkeypatch.setitem(sys.modules, "win32com.client", client_mod)

    result = crm_mcp.fetch_local_outlook_emails(limit=1)
    assert calls.get("sanitize", {}).get("source_type") == "email", (
        "CRM-Ingest hat sanitize_external_input nicht als Chokepoint aufgerufen"
    )
    assert str(calls.get("sanitize", {}).get("actor") or "").strip(), (
        "Dual-LLM-Chokepoint ohne verifizierten Ingest-Actor aufgerufen"
    )
    emails = result["emails"]
    assert emails and emails[0].get("text") == "Normaler Projektstatus"
    assert emails[0].get("quarantined") is False


# ---------------------------------------------------------------------------
# R3-14-01: 499 EUR benötigen einen menschlichen Genehmiger
# ---------------------------------------------------------------------------

def test_r3_14_01_499_eur_requires_single_human_approver():
    from backend.approval_policy_engine import evaluate_policy_gate

    mid = evaluate_policy_gate(domain="finance", amount_eur=499.0, approver="")
    assert mid["allowed"] is False
    assert mid["m95"]["human_approver_required"] is True
    assert mid["required_level"] != "auto"

    # 50 EUR exakt bleibt der reine Auto-Pfad; 50.01 EUR ist bereits
    # menschlich freigabepflichtig (auch ohne Genehmiger -> deny).
    low = evaluate_policy_gate(domain="finance", amount_eur=50.0, approver="")
    assert low["allowed"] is True
    assert evaluate_policy_gate(
        domain="finance", amount_eur=50.01, approver=""
    )["m95"]["human_approver_required"] is True

    high = evaluate_policy_gate(domain="finance", amount_eur=500.0, approver="")
    assert high["required_level"] == "four_eyes"
    assert high["m95"]["human_approver_required"] is True


# ---------------------------------------------------------------------------
# R3-14-02: Eval-Schwelle / Gate-Aktivierung nicht aus Client-Payload
# ---------------------------------------------------------------------------

def test_r3_14_02_eval_threshold_is_server_ssot(monkeypatch, tmp_path):
    from archon.routers import hermes_profiles as hp
    from archon.services import profiles_service as ps

    captured: dict[str, Any] = {}

    async def _fake_eval(target_type, target_id, **kwargs):
        captured.update(kwargs)
        return {
            "status": "success",
            "overall_score": 95.0,
            "passed": True,
            "eval_id": "r3f1-eval",
        }

    monkeypatch.setattr(ps, "_delegation_eval_gate_required", lambda: True)
    monkeypatch.syspath_prepend(str(ROOT))
    import backend.eval_gates as eval_gates

    monkeypatch.setattr(eval_gates, "run_evaluation", _fake_eval)
    monkeypatch.setattr(ps, "get_hermes_profiles_base_dirs", lambda: [str(tmp_path)])

    payload = {
        "id": "r3f1-profile",
        "name": "R3F1 Profil",
        "require_eval_gate": True,
        "min_eval_score": 0,
        "tools": [],
    }
    ps.save_profile(dict(payload), org_sync_node=lambda *a, **k: None)
    assert float(captured.get("min_pass_score", 0)) >= 70.0, (
        "Client-Payload hat die Bestehens-Schwelle gesenkt"
    )

    handler_capture: dict[str, Any] = {}

    def _fake_save(data, **_kwargs):
        handler_capture.update(data)
        return {"status": "success"}

    monkeypatch.setattr(hp.profiles_service, "save_profile", _fake_save)
    request = _req({"host": "localhost"})
    request.state.user = {
        "id": "admin", "username": "admin", "role": "admin", "auth_enabled": True
    }
    hp.api_save_hermes_profile(
        request,
        hp.ProfileSaveRequest.model_validate(payload),
    )
    assert "require_eval_gate" not in handler_capture
    assert "min_eval_score" not in handler_capture
    assert handler_capture.get("id") == "r3f1-profile"


# ---------------------------------------------------------------------------
# R3-14-03: Vier-Augen-Prinzip über kanonische Identitäts-Tokens
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("creator", ["Alice", "Alice (i.V. Bob)"])
def test_r3_14_03_four_eyes_uses_identity_tokens(monkeypatch, creator):
    from archon.core import provider_registry
    from archon.routers import _rbac, decisions

    fake_main = types.SimpleNamespace(
        _decision_self_api=lambda method, path, payload=None, timeout=None: {
            "tasks": {
                "r3f1-task": {
                    "decision": {
                        "status": "offen",
                        "created_by": creator,
                        "typ": "mission_freigabe",
                    }
                }
            }
        }
    )
    monkeypatch.setattr(provider_registry, "get_provider", lambda name: fake_main)
    monkeypatch.setattr(_rbac, "require_session_actor", lambda request: "alice")

    with pytest.raises(HTTPException) as denial:
        asyncio.run(decisions.api_decide_decision(
            _req({"host": "localhost"}),
            {"task_id": "r3f1-task", "decision": "approve"},  # type: ignore[arg-type]
        ))
    assert "Vier-Augen" in str(denial.value.detail), (
        f"Self-Approval über Identitätsvariante '{creator}' nicht erkannt"
    )


# ---------------------------------------------------------------------------
# R3-14-04: Gespaltenes höheres Tier darf nicht nach unten aufgelöst werden
# ---------------------------------------------------------------------------

def test_r3_14_04_split_higher_tier_never_flips_to_consensus():
    from backend.consensus_gate import resolve_debate_consensus

    statements = [
        {"agent_id": "exec-a", "tier": "executive", "content": "ZUSTIMME"},
        {"agent_id": "exec-b", "tier": "executive", "content": "WIDERSPRUCH"},
        {"agent_id": "lead-a", "tier": "lead", "content": "ZUSTIMME"},
        {"agent_id": "lead-b", "tier": "lead", "content": "WIDERSPRUCH"},
        {"agent_id": "spec-a", "tier": "specialist", "content": "ZUSTIMME"},
        {"agent_id": "spec-b", "tier": "specialist", "content": "ZUSTIMME"},
    ]
    result = resolve_debate_consensus(statements)
    assert result["consensus_reached"] is False
    assert result["verdict"] == "NO_CONSENSUS"
    assert "tier_conflict:unresolved:" in str(result["applied_tie_break"])
