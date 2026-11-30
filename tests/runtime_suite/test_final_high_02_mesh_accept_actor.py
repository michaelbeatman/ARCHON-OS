"""Final HIGH 11-02: Handoff-Accept bindet den verifizierten Session-Actor."""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from archon.routers import mesh
from archon.routers.mesh import HandoffAcceptRequest


class _FakeRow:
    def fetchone(self):
        return ("alice",)


class _FakeConn:
    def execute(self, *args, **kwargs):
        return _FakeRow()

    def close(self):
        return None


def _prepare(monkeypatch, actor: str):
    import archon.routers.auth as auth
    import backend.handoff_desk as desk
    import backend.operations_api as ops

    monkeypatch.setattr(
        auth,
        "get_current_user_from_request",
        lambda request: {"username": actor, "role": "admin", "auth_enabled": True},
    )
    monkeypatch.setattr(
        desk.handoff_desk, "get_handoff", lambda handoff_id: {"task_id": "t1", "to_agent": "alice"}
    )
    monkeypatch.setattr(ops, "_get_kanban_connection", lambda: _FakeConn())
    accepted = []
    monkeypatch.setattr(
        desk.handoff_desk,
        "accept_handoff",
        lambda **kwargs: accepted.append(kwargs) or kwargs,
    )
    return accepted


def test_foreign_session_cannot_accept_with_correct_body_claim(monkeypatch):
    accepted = _prepare(monkeypatch, "angreifer")
    with pytest.raises(HTTPException) as excinfo:
        mesh.api_accept_handoff(
            object(), "h1", HandoffAcceptRequest(receiving_agent="alice")
        )
    assert excinfo.value.status_code == 403
    assert accepted == []


def test_verified_actor_may_accept_own_handoff(monkeypatch):
    accepted = _prepare(monkeypatch, "alice")
    result = mesh.api_accept_handoff(
        object(), "h1", HandoffAcceptRequest(receiving_agent="alice")
    )
    assert accepted and accepted[0]["receiving_agent"] == "alice"
    assert result["handoff_id"] == "h1"
