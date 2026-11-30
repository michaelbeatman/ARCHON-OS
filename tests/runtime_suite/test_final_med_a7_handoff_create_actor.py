"""Final MED A7 (11-07): Handoff-Urheberschaft ist an den Session-Actor gebunden."""

from __future__ import annotations

from typing import cast

import pytest
from fastapi import HTTPException, Request

import archon.routers._rbac as rbac
import archon.routers.mesh as mesh

PAYLOAD = {
    "task_id": "task-1",
    "from_agent": "alice",
    "to_agent": "bob",
    "deliverables": {"result": "ok", "status": "done"},
    "acceptance_criteria": "laeuft",
}


def _request():
    """Minimal-Stub: require_session_actor wird im Test gepatcht."""

    class _Req:
        pass

    return cast(Request, _Req())


def test_forged_from_agent_is_rejected(monkeypatch):
    monkeypatch.setattr(rbac, "require_session_actor", lambda request: "alice")
    from backend.handoff_desk import StrictHandoffRequest

    payload = mesh.HandoffCreateRequest(**{**PAYLOAD, "from_agent": "mallory"})
    assert isinstance(payload, StrictHandoffRequest)
    with pytest.raises(HTTPException) as excinfo:
        mesh.api_create_handoff(_request(), payload)
    assert excinfo.value.status_code == 403


def test_actor_overrides_body_and_correlation_is_not_empty(monkeypatch):
    monkeypatch.setattr(rbac, "require_session_actor", lambda request: "alice")
    captured: dict = {}

    class _Desk:
        @staticmethod
        def create_handoff(**kwargs):
            captured.update(kwargs)
            return {"status": "ok"}

    import backend.handoff_desk as handoff_desk

    monkeypatch.setattr(handoff_desk, "handoff_desk", _Desk)
    payload = mesh.HandoffCreateRequest(**PAYLOAD)
    result = mesh.api_create_handoff(_request(), payload)
    assert result == {"status": "ok"}
    assert captured["from_agent"] == "alice"
    assert captured["session_id"] == "alice"
    assert captured["correlation_id"] == "task-1"
