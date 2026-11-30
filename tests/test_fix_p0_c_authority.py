# -*- coding: utf-8 -*-
"""Fix-C / BLOCKER B6: Freigabeautoritaet ist ein menschlicher Principal.

Ruht echte Produktivfunktionen auf: archon.core.profiles, backend.approval_engine,
backend.approval_policy_engine und archon.routers.decisions. Keine fremde Datei
wird geschrieben; die Delegation wird in einer temporaeren Engine geprueft.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def test_authority_ids_are_human_principals_only():
    from archon.core.profiles import get_approval_authority_ids
    from backend.approval_policy_engine import is_agent_or_system_identity

    ids = get_approval_authority_ids()
    assert isinstance(ids, (frozenset, set))
    assert "admin" in ids
    assert "executive_decision_architect" not in ids
    assert all(str(value).strip() for value in ids)
    assert all(not is_agent_or_system_identity(value) for value in ids)


def test_decide_authority_check_accepts_seeded_session_actor():
    from archon.routers.decisions import _decision_authority_check

    ok, reason = _decision_authority_check("admin")
    assert (ok, reason) == (True, "org_authority")
    agent_ok, agent_reason = _decision_authority_check("executive_decision_architect")
    assert agent_ok is False
    assert agent_reason != "org_authority"


def test_only_active_human_delegation_is_resolved(monkeypatch, tmp_path):
    from backend import approval_policy_engine as ape
    from backend.approval_engine import active_delegated_principals

    engine = ape.ApprovalPolicyEngine(db_path=str(tmp_path / "approvals.db"))
    monkeypatch.setattr(ape, "approval_engine", engine)
    conn = engine._get_conn()
    try:
        conn.execute(
            "CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, "
            "role TEXT, is_active INTEGER)"
        )
        for uid, username, display in (
            ("usr_admin_test", "admin", "Michael Keller"),
            ("usr_micha_test", "micha", "Michael Keller (Operator)"),
        ):
            conn.execute(
                "INSERT INTO users (id, username, display_name, role, is_active) "
                "VALUES (?, ?, ?, 'admin', 1)",
                (uid, username, display),
            )
        conn.commit()
    finally:
        conn.close()

    engine.set_delegation(
        "admin", True, "micha", "Michael Keller (Operator)", domain="governance"
    )
    assert "micha" in active_delegated_principals(frozenset({"admin"}))

    engine.set_delegation(
        "admin", False, "micha", "Michael Keller (Operator)", domain="governance"
    )
    assert active_delegated_principals(frozenset({"admin"})) == frozenset()


def test_self_approval_stays_blocked_for_human_authority(monkeypatch):
    import archon.core.provider_registry as registry
    import archon.routers._rbac as rbac
    from archon.routers import decisions

    meta = {
        "tasks": {
            "task-b6": {
                "decision": {
                    "status": "offen",
                    "typ": "mission_freigabe",
                    "created_by": "admin",
                    "ref_id": "mission-b6",
                }
            }
        }
    }
    app_main = SimpleNamespace(
        _decision_self_api=lambda *_args, **_kwargs: meta,
    )
    monkeypatch.setattr(registry, "get_provider", lambda _name: app_main)
    monkeypatch.setattr(rbac, "require_session_actor", lambda _request: "admin")

    request = SimpleNamespace(headers={}, state=SimpleNamespace(user={"id": "admin"}))
    with pytest.raises(HTTPException) as exc:
        asyncio.run(decisions.api_decide_decision(
            request, {"task_id": "task-b6", "decision": "approve"}
        ))
    assert exc.value.status_code == 403
    assert "Vier-Augen" in str(exc.value.detail)
