"""Welle F2d / D11-10 — Detail-Endpoint hinter dem Chat-Envelope-Renderer.

Der Chat bekommt in der Delegator-Session nur die Handoff-ID. Der Renderer
lädt message_id/payload_hash und die vollen Deliverables über
``GET /api/handoff/{id}`` aus ``handoff_desk.get_handoff()`` nach.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from archon.routers import mesh


def test_handoff_detail_returns_full_envelope(monkeypatch) -> None:
    envelope = {
        "handoff_id": "handoff-d11",
        "status": "pending_acceptance",
        "payload_hash": "hmac-sha256:abc123",
        "message_id": "msg-d11",
        "reply_to": "msg-prev",
        "correlation_id": "trace:d11",
        "to_agent": "default",
        "attachments": ["01_PROJEKTE/20261128-t-1/PROJEKT.md"],
        "deliverables": {"result": "x" * 5000, "status": "done"},
        "envelope": {"message_id": "msg-d11"},
    }
    monkeypatch.setattr(
        "backend.handoff_desk.handoff_desk.get_handoff", lambda hid: envelope
    )
    assert mesh.api_get_handoff("handoff-d11") is envelope


def test_handoff_detail_missing_is_http_404(monkeypatch) -> None:
    monkeypatch.setattr(
        "backend.handoff_desk.handoff_desk.get_handoff", lambda hid: None
    )
    with pytest.raises(HTTPException) as caught:
        mesh.api_get_handoff("handoff-unbekannt")
    assert caught.value.status_code == 404
