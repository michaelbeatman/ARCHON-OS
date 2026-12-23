"""M8a — negative regression tests (red before patch, green after).

Covers: service-token scope claims, tool-gate callers passing role/tenant_id,
explicit webhook ack, Suno empty track_url, simulated watchdog alarms,
calendar clientState HMAC, silent failures in health/voice/provider and
quota/verification escalation consumption in AgentRouter.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import sys
import types
from pathlib import Path

import pytest
from starlette.requests import Request

ROOT = Path(__file__).resolve().parents[1]


def _request(token: str = "") -> Request:
    headers = [(b"x-archon-service-token", token.encode("utf-8"))] if token else []
    return Request({
        "type": "http", "method": "POST", "path": "/api/operations/gdpr/audit-log",
        "headers": headers, "query_string": b"", "scheme": "http",
        "server": ("test", 80), "client": ("test", 1234),
    })


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _forge_token(bearer: str, payload: dict, key: str) -> str:
    raw = _b64(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = (bearer + "." + raw).encode("ascii")
    signature = _b64(hmac.new(key.encode("utf-8"), signing_input, hashlib.sha256).digest())
    return bearer + "." + raw + "." + signature


# ---------------------------------------------------------------------------
# 1. main.py — service token carries verified scope claims
# ---------------------------------------------------------------------------


def test_m8a_service_token_claims_are_signed_and_readable(monkeypatch):
    import main as app_main

    monkeypatch.setenv("ARCHON_SERVICE_TOKEN_SCOPE_KEY", "m8a-scope-key")
    token = app_main._issue_service_token(
        "bearer-token", ["kanban_rw"], tenant_id="acme"
    )
    claims = app_main._verify_service_token_claims(token, signing_key="m8a-scope-key")
    assert claims["verified"] is True
    assert claims["claims_verified"] is True
    assert "kanban_rw" in claims["scopes"]
    assert claims["tenant_id"] == "acme"


def test_m8a_forged_scope_claims_are_rejected(monkeypatch):
    import main as app_main

    monkeypatch.setenv("ARCHON_SERVICE_TOKEN_SCOPE_KEY", "m8a-scope-key")
    monkeypatch.setattr(app_main, "_get_service_token", lambda: "bearer-token")
    forged = _forge_token(
        "bearer-token",
        {"v": 1, "iss": "archon-service-token", "scopes": ["admin_full"], "tenant_id": "acme"},
        "attacker-key",
    )
    claims = app_main._verify_service_token_claims(forged, signing_key="m8a-scope-key")
    assert claims["verified"] is False
    assert app_main._request_has_service_token(_request(forged), required_scope="admin_full") is False


def test_m8a_scope_gap_is_denied_even_for_valid_token(monkeypatch):
    import main as app_main

    monkeypatch.setenv("ARCHON_SERVICE_TOKEN_SCOPE_KEY", "m8a-scope-key")
    token = app_main._issue_service_token("bearer-token", ["read_only"])
    monkeypatch.setattr(app_main, "_get_service_token", lambda: token)
    assert app_main._request_has_service_token(_request(token), required_scope="read_only") is True
    assert app_main._request_has_service_token(_request(token), required_scope="admin_full") is False


def test_m8a_scoped_token_without_signing_key_fails_closed(monkeypatch):
    import main as app_main

    monkeypatch.delenv("ARCHON_SERVICE_TOKEN_SCOPE_KEY", raising=False)
    token = app_main._issue_service_token(
        "bearer-token", ["admin_full"], signing_key="temporary-key"
    )
    assert app_main._verify_service_token_claims(token)["verified"] is False


def test_m8a_legacy_plain_token_still_accepted(monkeypatch):
    import main as app_main

    monkeypatch.delenv("ARCHON_SERVICE_TOKEN_SCOPE_KEY", raising=False)
    monkeypatch.setattr(app_main, "_get_service_token", lambda: "plain-legacy-token")
    assert app_main._request_has_service_token(_request("plain-legacy-token")) is True


# ---------------------------------------------------------------------------
# 2. Tool-gate callers must pass explicit role/tenant_id
# ---------------------------------------------------------------------------


def _capturing_gate(capture: dict):
    def _gate(**kwargs):
        capture.update(kwargs)
        return {"allowed": False, "reason": "capture_only"}
    return _gate


def _install_gate(monkeypatch, capture):
    import backend.tool_runtime as tr
    import backend.tool_warrants as tw

    monkeypatch.setattr(tr, "enforce_tool_execution", _capturing_gate(capture))
    monkeypatch.setattr(tw, "get_warrant_for_session", lambda *a, **k: None)


def test_m8a_plugins_tool_gate_passes_role_and_tenant(monkeypatch):
    import archon.routers.auth as auth_mod
    import archon.routers.plugins as plugins
    import backend.tenant_context as tc

    capture: dict = {}
    _install_gate(monkeypatch, capture)
    monkeypatch.setattr(plugins, "require_admin_or_503", lambda _req: None)
    monkeypatch.setattr(plugins, "get_session_actor", lambda _req: "alice")
    monkeypatch.setattr(auth_mod, "get_current_user_from_request", lambda _req: {"role": "admin"})
    monkeypatch.setattr(tc, "get_request_tenant_id", lambda: "acme")
    with pytest.raises(Exception):
        asyncio.run(plugins.api_execute_plugin_tool(
            _request(), plugins.PluginToolExecuteRequest(tool_name="demo_tool", args={})
        ))
    assert capture.get("role") == "admin"
    assert capture.get("tenant_id") == "acme"


def test_m8a_sysops_tool_gate_passes_role_and_tenant(monkeypatch):
    import archon.routers.auth as auth_mod
    import archon.routers.operations_sysops as sysops
    import backend.tenant_context as tc

    capture: dict = {}
    _install_gate(monkeypatch, capture)
    monkeypatch.setattr(sysops, "require_admin_or_503", lambda _req: None)
    monkeypatch.setattr(sysops, "get_session_actor", lambda _req: "alice")
    monkeypatch.setattr(auth_mod, "get_current_user_from_request", lambda _req: {"role": "admin"})
    monkeypatch.setattr(tc, "get_request_tenant_id", lambda: "acme")
    with pytest.raises(Exception):
        sysops.api_call_mcp_tool(
            _request(), sysops.McpToolCallRequest(name="archon__list_specialists", agent_id=None, approval_id=None)
        )
    assert capture.get("role") == "admin"
    assert capture.get("tenant_id") == "acme"


def test_m8a_mcp_gateway_tool_gate_passes_role_and_tenant(monkeypatch):
    from backend.mcp_gateway import ArchonMcpGateway

    capture: dict = {}
    _install_gate(monkeypatch, capture)
    gw = ArchonMcpGateway()
    monkeypatch.setattr("backend.mcp_gateway.is_demo_mode", lambda: False)
    monkeypatch.setattr(gw, "_check_hitl_gate", lambda *a, **k: (True, None))
    code, _payload = gw.execute_tool(
        "archon__list_specialists", {},
        {"scopes": ["read_only"], "session_id": "mcp-session", "name": "key",
         "role": "admin", "tenant_id": "acme"},
    )
    assert code == -32003
    assert capture.get("role") == "admin"
    assert capture.get("tenant_id") == "acme"


def test_m8a_workflow_plugin_gate_passes_role_and_tenant(monkeypatch):
    import backend.workflow_node_plugins as wnp

    capture: dict = {}
    _install_gate(monkeypatch, capture)
    out = asyncio.run(wnp.execute_workflow_node_plugin(
        "suno", {"id": "node-1", "role": "admin", "tenant_id": "acme"}
    ))
    assert out.get("status") == "error"
    assert capture.get("role") == "admin"
    assert capture.get("tenant_id") == "acme"


# ---------------------------------------------------------------------------
# 3. Webhook ack and Suno track_url
# ---------------------------------------------------------------------------


def test_m8a_workflow_template_n8n_ack_is_explicit(monkeypatch):
    import backend.event_mesh as em
    import backend.workflow_templates as wt

    calls: dict = {}

    def _emit(url, event, payload, **kwargs):
        calls.update(kwargs)
        return {"status": "delivered", "http_status": 200}

    monkeypatch.setattr(em.event_mesh, "emit_outbound_event", _emit)
    out = wt._trigger_n8n_webhook("http://n8n:5678/webhook/archon-execution", {"run_id": "r1"})
    assert out.get("triggered") is True
    assert calls.get("ack_required") is True


def test_m8a_suno_empty_track_url_is_error(monkeypatch):
    import backend.workflow_node_plugins as wnp

    monkeypatch.setenv("SUNO_API_ENDPOINT", "http://suno.local/generate")
    monkeypatch.setenv("SUNO_API_KEY", "unit-test-key")
    monkeypatch.setattr(
        "utils.safe_http.safe_http_json",
        lambda *_a, **_k: {"error": "rate_limited", "status": "error"},
    )
    out = asyncio.run(wnp._run_suno_plugin({"title": "Track"}, {}, {}))
    assert out.get("status") == "error"
    assert out.get("track_url", "") == ""


# ---------------------------------------------------------------------------
# 4. Watchdog simulated flag and calendar clientState
# ---------------------------------------------------------------------------


def test_m8a_watchdog_simulated_alarm_is_marked(monkeypatch, tmp_path):
    import watchdog_daemon as wd

    target = tmp_path / "alarms.json"
    monkeypatch.setattr(wd, "ALARMS_FILE", str(target))
    from typing import Any, cast

    holder = cast(Any, types.SimpleNamespace(load_alarms=lambda: []))
    wd.WatchdogDaemon.save_alarm(
        holder, "unit-test", "simulated incident", {"source": "manual_test"},
        aborted_successfully=False, simulated=True,
    )
    alarms = json.loads(target.read_text(encoding="utf-8"))
    assert alarms[0]["simulated"] is True
    assert alarms[0]["is_test"] is True


def test_m8a_calendar_rejects_channel_id_without_client_state():
    from backend.calendar_webhook import CalendarWebhookMixin

    source = {
        "id": "src-1", "enabled": True, "watch_id": "channel-public",
        "client_state": "secret-client-state",
    }
    holder = types.SimpleNamespace(
        list_sources=lambda: [source],
        sync_source=lambda _id: {"imported": 1},
    )
    holder.handle_webhook_push = CalendarWebhookMixin.handle_webhook_push.__get__(holder)
    denied = holder.handle_webhook_push(channel_id="channel-public", client_state="")
    assert denied["matched"] is False
    ok = holder.handle_webhook_push(
        channel_id="channel-public", client_state="secret-client-state"
    )
    assert ok["matched"] is True
    wrong = holder.handle_webhook_push(
        channel_id="channel-public", client_state="forged-state"
    )
    assert wrong["matched"] is False


# ---------------------------------------------------------------------------
# 5. Health / voice / provider silent failures
# ---------------------------------------------------------------------------


class _FakeResponse:
    def __init__(self, status: int, body: bytes):
        self.status = status
        self._body = body

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return self._body


def test_m8a_health_probe_empty_body_is_not_live(monkeypatch):
    import archon.services.health_probes as hp

    monkeypatch.setattr(
        hp.urllib.request, "urlopen",
        lambda _url, timeout=None: _FakeResponse(200, b""),
    )
    assert hp._probe_external_dependency("omniroute", "http://omniroute/models") != ""


def test_m8a_health_probe_empty_model_list_is_not_live(monkeypatch):
    import archon.services.health_probes as hp

    monkeypatch.setattr(
        hp.urllib.request, "urlopen",
        lambda _url, timeout=None: _FakeResponse(200, b'{"data": []}'),
    )
    assert hp._probe_external_dependency("omniroute", "http://omniroute/v1/models") != ""


def test_m8a_voice_empty_response_names_real_error(monkeypatch):
    import backend.voice_pipeline as vp

    monkeypatch.setattr(vp, "GROQ_API_KEY", "g-key")
    monkeypatch.setattr(vp, "OPENAI_API_KEY", "")
    monkeypatch.setattr(vp, "GOOGLE_API_KEY", "")
    monkeypatch.setattr(vp, "_audit_voice_dispatch", lambda *_a, **_k: None)
    monkeypatch.setattr(vp, "_gate_cloud_voice_dispatch", lambda *_a, **_k: {})
    monkeypatch.setattr(
        "backend.privacy_router.get_privacy_config", lambda: {"zero_egress_strict": False},
        raising=False,
    )

    class _Resp:
        status_code = 200

        def json(self):
            return {"text": ""}

    class _Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def post(self, *_a, **_k):
            return _Resp()

    monkeypatch.setitem(sys.modules, "httpx", types.SimpleNamespace(AsyncClient=_Client))
    out = asyncio.run(vp.transcribe_audio_bytes(b"ogg", filename="a.ogg"))
    assert "TRANSCRIPTION_UNAVAILABLE" in out
    assert "kein Whisper- oder Gemini-API-Key konfiguriert" not in out


def test_m8a_provider_static_fallback_is_not_default_model(monkeypatch):
    import api_provider as ap

    static = ap.ProviderModelList(
        ["auto/best-chat"], source="static_fallback", verified_at=None,
        status="degraded",
    )
    monkeypatch.setattr(ap, "list_provider_models", lambda _pid: static)
    with pytest.raises(RuntimeError, match="model_list_unverified"):
        ap.find_default_model_for_provider("omniroute")


def test_m8a_provider_no_config_write_without_verified_model(monkeypatch):
    import api_provider as ap

    writes: list = []

    def _fake_set_block(*a, **k):
        writes.append((a, k))
        return True

    monkeypatch.setattr(ap, "provider_api_url", lambda _p: "http://omniroute:20128")
    monkeypatch.setattr(ap, "_set_model_block", _fake_set_block)
    monkeypatch.setattr(ap, "find_default_model_for_provider", lambda _p: None)
    with pytest.raises(RuntimeError, match="model_list_unverified"):
        ap.set_provider_model("omniroute")
    assert writes == []


# ---------------------------------------------------------------------------
# 6. agent_router — quota/verification escalation consumed in production
# ---------------------------------------------------------------------------


def _router_with_policy(monkeypatch, policy: dict):
    from backend.agent_router import AgentRouter

    router = AgentRouter()
    monkeypatch.setattr(router, "_get_guardian_policy", lambda: policy)
    monkeypatch.setattr(router, "check_loop_or_circuit_breaker", lambda *a, **k: {"tripped": False})

    async def _no_det(*_a, **_k):
        return None

    async def _reserve(*_a, **_k):
        return "res-1", 0, 0.0, "hop-1"

    async def _settle(*_a, **_k):
        return None

    async def _release(*_a, **_k):
        return None

    monkeypatch.setattr(router, "_check_deterministic_execution_layer", _no_det)
    monkeypatch.setattr(router, "_reserve_task_budget", _reserve)
    monkeypatch.setattr(router, "_settle_task_budget", _settle)
    monkeypatch.setattr(router, "_release_task_budget", _release)
    return router


def test_m8a_quota_threshold_escalation_is_consumed(monkeypatch):
    seen: dict = {}

    async def _completion(_self, _messages, _provider, model, *_a, **_k):
        seen["model"] = model
        return "text"

    monkeypatch.setattr(
        "backend.agent_router.AgentRouter._chat_completion_unreserved", _completion
    )
    monkeypatch.setattr(
        "backend.router_failures._detect_chat_silent_failure", lambda *_a, **_k: []
    )
    router = _router_with_policy(
        monkeypatch, {"daily_budget": 100.0, "current_spend": 60.0, "token_clipper_enabled": False}
    )
    out = asyncio.run(router.chat_completion(
        messages=[{"role": "user", "content": "hi"}],
        provider="openrouter", model="anthropic/claude-sonnet-4",
        api_keys={}, task_id="m8a-quota",
    ))
    assert out == "text"
    assert seen["model"] == "deepseek/deepseek-chat"


def test_m8a_verification_failure_escalates_to_frontier(monkeypatch):
    import backend.agent_router as ar

    calls: list = []

    async def _completion(_self, _messages, _provider, model, *_a, **_k):
        calls.append(model)
        return "text"

    monkeypatch.setattr(ar.AgentRouter, "_chat_completion_unreserved", _completion)
    flags = iter([["EMPTY_RESPONSE"], []])
    monkeypatch.setattr("backend.router_failures._detect_chat_silent_failure", lambda *_a, **_k: next(flags))
    router = _router_with_policy(
        monkeypatch, {"daily_budget": 0.0, "current_spend": 0.0, "token_clipper_enabled": False}
    )
    out = asyncio.run(router.chat_completion(
        messages=[{"role": "user", "content": "hi"}],
        provider="openrouter", model="deepseek/deepseek-chat",
        api_keys={}, task_id="m8a-verification",
    ))
    assert out == "text"
    assert calls == ["deepseek/deepseek-chat", "anthropic/claude-sonnet-4"]
