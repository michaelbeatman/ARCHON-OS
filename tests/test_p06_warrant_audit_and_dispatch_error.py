# -*- coding: utf-8 -*-
"""Prompt 06 (Welle B): AuditDispatchError-Propagierung, Warrant-Audit-Events
und strikter Warrant-Lookup.

Audit-IDs: 05-01 (agent_router re-raised AuditDispatchError nicht),
05-02 (kein Audit-Event bei Warrant-Issue/-Verify),
04-02 (Lookup fiel still auf den "neuesten Treffer" zurueck).

Exklusiver Besitz: tests/test_p06_warrant_audit_and_dispatch_error.py.
Keine Produktiv-DB (conftest isoliert), keine Commits.
"""
from __future__ import annotations

import asyncio
from typing import Any, Dict, List
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

import backend.warrant_audit as wa
import backend.warrant_registry as wreg
from backend.llm_egress_guard import AuditDispatchError
from backend.tool_warrants import issue_warrant, register_warrant


@pytest.fixture(autouse=True)
def _clean_warrant_registry(monkeypatch: pytest.MonkeyPatch):
    """Registry-Isolation: kein Warrant/Widerruf leakt in andere Tests."""
    monkeypatch.setenv("ARCHON_WARRANT_SECRET", "p06-test-" + "b" * 48)
    monkeypatch.setattr(wreg, "_WARRANT_REGISTRY", {})
    monkeypatch.setattr(wreg, "_REVOKED_WARRANT_IDS", set())
    yield


# ---------------------------------------------------------------------------
# 05-01: AuditDispatchError darf NIE in den naechsten Fallback-Provider fallen
# ---------------------------------------------------------------------------


def _router_for_dispatch(monkeypatch: pytest.MonkeyPatch, fake_client: Any, cfg: Dict[str, Any]):
    from backend import agent_router
    from backend.agent_router import AgentRouter

    router = AgentRouter()
    monkeypatch.setattr(router, "_get_shared_client", lambda: fake_client)
    monkeypatch.setattr(router, "_daily_spend_usd", lambda: (0.0, True))
    async def _reserve(*_a: Any, **_k: Any) -> tuple:
        return "res-p06", 0, 0.0, "hop-p06"

    monkeypatch.setattr(router, "_reserve_task_budget", _reserve)
    monkeypatch.setattr(router, "_settle_task_budget", AsyncMock(return_value=None))
    monkeypatch.setattr(router, "_release_task_budget", AsyncMock(return_value=None))
    monkeypatch.setattr("backend.router_failures._detect_chat_silent_failure", lambda *_a, **_k: [])
    monkeypatch.setattr(
        "backend.compliance_engine.compliance_engine.check_activation_allowed",
        lambda *_a, **_k: {"allowed": True},
    )
    monkeypatch.setattr("backend.privacy_router.get_privacy_config", lambda *a, **k: dict(cfg))
    monkeypatch.setattr("backend.llm_egress_guard.get_privacy_config", lambda *a, **k: dict(cfg))
    return router


def _ok_response() -> MagicMock:
    resp = MagicMock()
    resp.status_code = 200
    resp.headers = {}
    resp.raise_for_status = MagicMock()
    resp.json.return_value = {"choices": [{"message": {"content": "Antwort"}}]}
    return resp


def _privacy_cfg() -> Dict[str, Any]:
    from backend import privacy_router as pr

    cfg = dict(pr.DEFAULT_PRIVACY_CONFIG)
    cfg["zero_egress_strict"] = False
    cfg["sensitive_local_routing"] = False
    return cfg


async def _raise_audit_error(**_kwargs: Any) -> Dict[str, Any]:
    raise AuditDispatchError("Audit-Kette nicht schreibbar (Test).")


def test_audit_dispatch_error_propagates_and_blocks_fallback(monkeypatch):
    """05-01: Der Audit-Verstoss erreicht den Aufrufer — kein Fallback-Call."""
    fake_client = MagicMock()
    fake_client.post = AsyncMock(return_value=_ok_response())
    router = _router_for_dispatch(monkeypatch, fake_client, _privacy_cfg())

    with patch("backend.llm_egress_guard.audit_dispatch_async", _raise_audit_error):
        with pytest.raises(AuditDispatchError):
            asyncio.run(
                router.chat_completion(
                    messages=[{"role": "user", "content": "Hallo Welt"}],
                    provider="openrouter",
                    model="deepseek/deepseek-chat",
                    api_keys={"OPENROUTER_API_KEY": "sk-test-dummy"},
                    agent_id="software_architect",
                    role="Engineering",
                    task_id="p06-audit-dispatch",
                )
            )
    # Genau ein Provider-Hop: der Audit-Fehler loest KEINEN Fallback aus.
    assert fake_client.post.await_count == 1


def test_audit_dispatch_error_is_not_swallowed_by_generic_handler(monkeypatch):
    """05-01: Ein Audit-Verstoss darf nicht als last_err weiterlaufen."""
    import inspect

    from backend import agent_router

    src = inspect.getsource(agent_router.AgentRouter._chat_completion_unreserved)
    assert "except (ZeroEgressBlockedError, AuditDispatchError):" in src
    # Der re-raise muss VOR dem generischen Exception-Handler stehen.
    assert src.index("except (ZeroEgressBlockedError, AuditDispatchError):") < src.index(
        "last_err = e"
    )


# ---------------------------------------------------------------------------
# 05-02: Warrant-Issue/-Verify schreiben ein strukturiertes Audit-Event
# ---------------------------------------------------------------------------


class _AuditSpy:
    def __init__(self) -> None:
        self.events: List[Dict[str, Any]] = []

    def record_event(self, category: str, action: str, agent_id: str, payload: Dict[str, Any], **_: Any) -> Dict[str, Any]:
        self.events.append(
            {"category": category, "action": action, "agent_id": agent_id, "payload": dict(payload)}
        )
        return {"ok": True}


@pytest.fixture
def audit_spy(monkeypatch: pytest.MonkeyPatch) -> _AuditSpy:
    spy = _AuditSpy()
    monkeypatch.setattr("backend.audit_log.chained_audit_log", spy)
    return spy


def _issue(client, tools=None, ttl=60):
    resp = client.post(
        "/api/v2/security/warrants/issue",
        json={"allowed_tools": tools or ["read_file"], "ttl_seconds": ttl},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_warrant_issue_writes_audit_event(admin_rbac_bypass, audit_spy):
    """05-02: Jede Ausgabe landet als ``warrant_issued`` in der Kette."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from archon.routers.v2_capabilities import router

    app = FastAPI()
    app.include_router(router)
    body = _issue(TestClient(app), ["read_file"], ttl=30)

    issued = [e for e in audit_spy.events if e["action"] == wa.WARRANT_ISSUED]
    assert len(issued) == 1
    event = issued[0]
    assert event["category"] == "security_warrant"
    assert event["payload"]["warrant_id"] == body["warrant"]["payload"]["warrant_id"]
    assert event["payload"]["allowed"] is True
    assert event["payload"]["ttl_seconds"] == 30
    assert event["payload"]["constraint_keys"] == []
    # Keine Secrets im Klartext: weder Signatur noch HMAC-Key.
    flat = repr(event)
    assert body["warrant"]["signature"] not in flat
    assert "p06-test-" not in flat


def test_warrant_verify_writes_audit_event_for_success_and_denial(admin_rbac_bypass, audit_spy):
    """05-02: Verify schreibt sowohl ``warrant_verified`` als auch ``warrant_denied``."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from archon.routers.v2_capabilities import router

    app = FastAPI()
    app.include_router(router)
    client = TestClient(app)
    body = _issue(client, ["read_file"])
    warrant = body["warrant"]

    ok = client.post(
        "/api/v2/security/warrants/verify",
        json={"warrant": warrant, "session_id": body["session_id"], "tool_name": "read_file"},
    )
    assert ok.status_code == 200 and ok.json()["allowed"] is True

    denied = client.post(
        "/api/v2/security/warrants/verify",
        json={"warrant": warrant, "session_id": body["session_id"], "tool_name": "pay"},
    )
    assert denied.status_code == 200 and denied.json()["allowed"] is False

    actions = [e["action"] for e in audit_spy.events]
    assert wa.WARRANT_VERIFIED in actions and wa.WARRANT_DENIED in actions
    denied_ev = next(e for e in audit_spy.events if e["action"] == wa.WARRANT_DENIED)
    assert denied_ev["payload"]["allowed"] is False
    assert denied_ev["payload"]["tool_name"] == "pay"
    assert denied_ev["payload"]["reason_code"] == "warrant_denied"
    assert denied_ev["payload"]["reason"]
    for ev in audit_spy.events:
        assert "signature" not in ev["payload"] and "sk-" not in repr(ev)


def test_warrant_audit_write_failure_is_fail_closed(monkeypatch):
    """05-02: Ein nicht schreibbares Audit-Event ist ein AuditDispatchError."""
    class _Broken:
        def record_event(self, *_a: Any, **_k: Any) -> Dict[str, Any]:
            raise RuntimeError("DB gesperrt")

    monkeypatch.setattr("backend.audit_log.chained_audit_log", _Broken())
    with pytest.raises(AuditDispatchError):
        wa.record_warrant_event(wa.WARRANT_ISSUED, actor="user:x", session_id="user:x")


# ---------------------------------------------------------------------------
# 04-02: Striktem (session, tool)-Lookup — kein stiller Ersatz-Treffer
# ---------------------------------------------------------------------------


def test_ambiguous_lookup_is_denied_instead_of_picking_latest(admin_rbac_bypass):
    """04-02: Zwei aktive Warrants = Mehrdeutigkeit ⇒ fail-closed."""
    from backend.tool_warrants import get_warrant_for_session

    first = issue_warrant("user:alice", ["read_file"], ttl_seconds=60)
    second = issue_warrant("user:alice", ["read_file"], ttl_seconds=60)
    register_warrant(first)
    register_warrant(second)

    assert get_warrant_for_session("user:alice", "read_file") is None
    res = wreg.lookup_warrant_strict("user:alice", "read_file")
    assert res["allowed"] is False
    assert res["reason_code"] == "warrant_lookup_ambiguous"


def test_explicit_warrant_id_is_exact_and_never_falls_back():
    """04-02: Explizite warrant_id liefert exakt dieses Warrant — oder nichts."""
    from backend.tool_warrants import get_warrant_for_session

    old = issue_warrant("user:bob", ["read_file"], ttl_seconds=1)
    register_warrant(old)
    new = issue_warrant("user:bob", ["read_file"], ttl_seconds=600)
    register_warrant(new)
    old_id = old["payload"]["warrant_id"]

    # Expired Warrant bleibt auch mit expliziter ID ungueltig …
    import time as _t

    wreg._WARRANT_REGISTRY["user:bob"][0]["payload"]["expires_at"] = _t.time() - 1
    assert get_warrant_for_session("user:bob", "read_file", old_id) is None
    # … und wird NICHT durch den gueltigen "neuesten" Treffer ersetzt.
    live = get_warrant_for_session("user:bob", "read_file")
    assert live is not None
    assert live["payload"]["warrant_id"] == new["payload"]["warrant_id"]


def test_expired_and_revoked_warrants_are_never_substituted():
    """04-02: Abgelaufen/widerrufen ⇒ kein Ersatz durch einen anderen Treffer."""
    from backend.tool_warrants import get_warrant_for_session

    expired = issue_warrant("user:carol", ["read_file"], ttl_seconds=1)
    expired["payload"]["expires_at"] = 1.0
    register_warrant(expired)
    assert get_warrant_for_session("user:carol", "read_file") is None
    assert wreg.lookup_warrant_strict("user:carol", "read_file")["reason_code"] == "warrant_not_found"

    live = issue_warrant("user:carol", ["read_file"], ttl_seconds=600)
    register_warrant(live)
    wid = live["payload"]["warrant_id"]
    assert get_warrant_for_session("user:carol", "read_file") is not None

    assert wreg.revoke_warrant(wid) is True
    assert get_warrant_for_session("user:carol", "read_file") is None
    revoked = wreg.lookup_warrant_strict("user:carol", "read_file", wid)
    assert revoked["allowed"] is False
    assert revoked["reason_code"] == "warrant_revoked"


def test_lookup_rejects_tool_mismatch_and_wildcard_does_not_cover_tools():
    """04-02: Nur exakt freigegebene Tools; fremde Session bleibt aussen vor."""
    from backend.tool_warrants import get_warrant_for_session

    w = issue_warrant("user:dave", ["read_file"], ttl_seconds=600)
    register_warrant(w)
    assert get_warrant_for_session("user:dave", "pay") is None
    assert get_warrant_for_session("user:erin", "read_file") is None

    star = issue_warrant("user:frank", ["*"], ttl_seconds=600)
    register_warrant(star)
    # Wildcard-Warrant wird nicht still als Tool-Warrant interpretiert.
    assert get_warrant_for_session("user:frank", "read_file") is None
