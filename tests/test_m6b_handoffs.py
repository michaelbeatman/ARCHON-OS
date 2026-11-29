"""M6b — negative Regressions für die verbleibenden Trajectory-/Context-/Tool-Handoffs.

Rot vor Patch, grün nach Patch. SQLite/Handoffs ausschliesslich in ``tmp_path``;
keine Produktiv-DB, kein Netz, keine echten Dispatches.
"""
from __future__ import annotations

import asyncio
import importlib
import importlib.util
import sys
import types
from pathlib import Path

import pytest
from fastapi import HTTPException
from starlette.requests import Request

REPO_ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def _canonical_trajectory_module(monkeypatch):
    """W3-C manipuliert ``sys.modules``; das ``backend``-Paket behält einen
    veralteten Attribut-Cache. Alle M6b-Proben patchen deshalb kanonisch.
    """
    import backend as backend_pkg

    tb = sys.modules.get("backend.trajectory_budget")
    if not isinstance(tb, types.ModuleType):
        sys.modules.pop("backend.trajectory_budget", None)
        tb = importlib.import_module("backend.trajectory_budget")
    monkeypatch.setitem(sys.modules, "backend.trajectory_budget", tb)
    monkeypatch.setattr(backend_pkg, "trajectory_budget", tb, raising=False)
    return tb


def _request(*, actor=None, scope="private"):
    headers = [(b"x-archon-session", b"session-token")]
    if scope:
        headers.append((b"x-scope", scope.encode("utf-8")))
    req = Request({"type": "http", "method": "GET", "path": "/api/context-packages",
                   "headers": headers, "query_string": b""})
    return req, actor


# ---------------------------------------------------------------------------
# 1. cancelled ist terminal, kein failed (delegation_trajectory.py:136)
# ---------------------------------------------------------------------------
def test_m6b_cancelled_is_terminal_in_delegation_trajectory(_canonical_trajectory_module, monkeypatch):
    import archon.core.delegation_trajectory as dt

    seen = {}
    monkeypatch.setattr(
        _canonical_trajectory_module, "close_trajectory",
        lambda tid, state, **kw: seen.update(tid=tid, state=state),
    )
    dt._finalize_trajectory("traj-m6b-cancel", "task-m6b-cancel", status="cancelled")
    assert seen == {"tid": "traj-m6b-cancel", "state": "cancelled"}


# ---------------------------------------------------------------------------
# 2. acceptance_criteria im typisierten A2A-Feedback (:214)
# ---------------------------------------------------------------------------
def test_m6b_typed_a2a_feedback_carries_acceptance_criteria(monkeypatch, tmp_path):
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "m6b-handoff-key-0123456789abcdef")
    import json

    import archon.core.delegation_trajectory as dt
    from backend.handoff_desk import HandoffDesk

    desk = HandoffDesk(db_path=str(tmp_path / "handoffs.db"))
    created = desk.create_handoff(
        "task-m6b-a2a", "default", "finance_lead",
        {"result": "Bewertung liegt vor", "status": "done"},
        "Kriterium M6b: Summe und Quelle geprueft",
    )
    card = dt._typed_a2a_feedback(created)
    assert "```json" in card
    payload = json.loads(card.split("```json\n", 1)[1].split("\n```", 1)[0])
    assert payload["acceptance_criteria"] == "Kriterium M6b: Summe und Quelle geprueft"


# ---------------------------------------------------------------------------
# 3. verifizierte Identität im Context-Router
# ---------------------------------------------------------------------------
def test_m6b_context_router_forwards_verified_identity(monkeypatch):
    import archon.routers.auth as auth_router
    import archon.routers.context_packages as router
    import backend.context_packages as cp

    req, _ = _request()
    monkeypatch.setattr(
        auth_router, "get_current_user_from_request",
        lambda request: {"username": "alice", "role": "admin",
                         "auth_enabled": True, "is_service": False},
    )
    seen = {}
    monkeypatch.setattr(cp, "list_packages",
                        lambda **kwargs: seen.update(kwargs) or [])
    monkeypatch.setattr(cp, "get_package",
                        lambda ctx_id, **kwargs: seen.update(ctx_id=ctx_id, **kwargs) or {"id": ctx_id})

    out = router.api_list_context_packages(req, scope="private")
    assert out["status"] == "ok"
    assert seen.get("agent_id") == "alice", seen
    assert seen.get("scope") == "private", seen

    seen.clear()
    router.api_get_context_package(req, "ctx-m6b")
    assert seen.get("agent_id") == "alice", seen
    assert seen.get("ctx_id") == "ctx-m6b"


def test_m6b_context_router_denies_without_verified_identity(monkeypatch):
    import archon.routers.auth as auth_router
    import archon.routers.context_packages as router
    import backend.context_packages as cp

    req, _ = _request()
    monkeypatch.setattr(
        auth_router, "get_current_user_from_request",
        lambda request: {"username": "anonymous", "role": "anonymous",
                         "auth_enabled": True, "is_service": False},
    )
    called = []
    monkeypatch.setattr(cp, "list_packages", lambda **kw: called.append(kw) or [])

    with pytest.raises(HTTPException) as exc:
        router.api_list_context_packages(req, scope="private")
    assert exc.value.status_code in (401, 403, 503)
    assert called == [], "ohne Identität darf kein Backend-Zugriff erfolgen"


# ---------------------------------------------------------------------------
# 4. explizites role/tenant_id am Tool-Gate
# ---------------------------------------------------------------------------
def test_m6b_tool_runtime_passes_explicit_role_and_tenant(monkeypatch):
    import backend.delegation_isolation as di
    import backend.tool_runtime as tr

    seen = {}
    monkeypatch.setattr(
        di.policy_engine, "decide",
        lambda **kwargs: seen.update(kwargs) or {
            "allowed": False, "reason": "rbac", "gate": "rbac",
        },
    )
    monkeypatch.setattr(tr, "_emit_tool_event", lambda *a, **k: True)

    out = tr.enforce_tool_execution(
        agent_id="kernel_admin", tool_name="pay", role="viewer", tenant_id="tenant-b",
    )
    assert out["allowed"] is False
    assert seen.get("role") == "viewer", seen
    assert seen.get("tenant_id") == "tenant-b", seen


def test_m6b_execute_agent_tool_forwards_explicit_principal(monkeypatch):
    import backend.delegation_isolation as di
    import backend.tool_runtime as tr

    seen = {}
    monkeypatch.setattr(
        di.policy_engine, "decide",
        lambda **kwargs: seen.update(kwargs) or {
            "allowed": False, "reason": "rbac", "gate": "rbac",
        },
    )
    monkeypatch.setattr(tr, "_emit_tool_event", lambda *a, **k: True)
    monkeypatch.setattr(tr, "_record_tool_flight_event", lambda **kw: True)

    out = asyncio.run(tr.execute_agent_tool(
        tool_name="pay", agent_id="kernel_admin", role="viewer", tenant_id="tenant-b",
    ))
    assert out["status"] == "blocked"
    assert seen.get("role") == "viewer", seen
    assert seen.get("tenant_id") == "tenant-b", seen


# ---------------------------------------------------------------------------
# 5. ordnungsabhängiger Flake: veralteter Paket-Attribut-Cache
# ---------------------------------------------------------------------------
def test_m6b_flightlog_escalation_survives_stale_package_attribute(tmp_path):
    """W3-C setzt ``sys.modules[...] = None``; ``backend.trajectory_budget``
    bleibt als Attribut auf dem Paket hängen. Der Chokepoint importiert aus
    ``sys.modules`` — der Test muss denselben Modul polysuchen.
    """
    path = REPO_ROOT / "tests" / "test_fix_w3_d_trajectory_dag.py"
    spec = importlib.util.spec_from_file_location("_m6b_w3d_target", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules["_m6b_w3d_target"] = module
    try:
        spec.loader.exec_module(module)
        import backend as backend_pkg

        stale = types.ModuleType("backend.trajectory_budget")
        with pytest.MonkeyPatch.context() as mp:
            mp.setattr(backend_pkg, "trajectory_budget", stale, raising=False)
            module.test_flightlog_audit_failure_is_escalated(tmp_path, mp)
    finally:
        sys.modules.pop("_m6b_w3d_target", None)
