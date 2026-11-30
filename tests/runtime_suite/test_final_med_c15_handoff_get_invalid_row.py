"""Final MED C15 (11-06): GET /api/handoff/{id} lehnt schema-invalide Zeilen ab.

Eine manipulierte Handoff-Zeile darf keine HTTP-200-Erfolgskarte mit
defaulteten deliverabes/attachments/confidence liefern, solange
``verify_payload_hash()`` dieselbe Zeile ablehnt.
"""

from __future__ import annotations

import sqlite3

import pytest
from fastapi import HTTPException

import archon.routers.mesh as mesh
import backend.handoff_desk as hd


def _make_desk(tmp_path) -> hd.HandoffDesk:
    return hd.HandoffDesk(db_path=str(tmp_path / "handoff.db"))


def _insert_manipulated(desk: hd.HandoffDesk, handoff_id: str, deliverables_json: str = "not-json{") -> None:
    """Zeile mit schema-invalidem deliverables_json."""
    with sqlite3.connect(desk.db_path) as conn:
        conn.execute(
            """INSERT INTO agent_handoffs (
                   id, task_id, from_agent, to_agent, deliverables_json,
                   acceptance_criteria, payload_hash, status, message_id, reply_to,
                   correlation_id, confidence, attachments_json, trace_id, session_id, phase
               ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_acceptance', ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                handoff_id, "task-x", "alice", "bob", deliverables_json,
                "laeuft", "hmac-sha256:deadbeef",
                "msg-1", "", "task-x", 1.0, "[]", "tr-1", "sess-1", "result",
            ),
        )
        conn.commit()


def test_manipulated_row_is_rejected_with_409_or_422(monkeypatch, tmp_path):
    desk = _make_desk(tmp_path)
    _insert_manipulated(desk, "h-manip")
    monkeypatch.setattr(hd, "handoff_desk", desk)

    with pytest.raises(HTTPException) as excinfo:
        mesh.api_get_handoff("h-manip")
    assert excinfo.value.status_code in (409, 422), excinfo.value.status_code
    assert "envelope_schema_invalid" in str(excinfo.value.detail)


def test_get_handoff_flags_invalid_envelope(monkeypatch, tmp_path):
    desk = _make_desk(tmp_path)
    _insert_manipulated(desk, "h-manip")
    row = desk.get_handoff("h-manip")
    assert row is not None
    assert row.get("envelope") is None
    assert row.get("envelope_schema_invalid") is True


def test_wrong_type_deliverables_is_also_rejected(monkeypatch, tmp_path):
    desk = _make_desk(tmp_path)
    _insert_manipulated(desk, "h-array", deliverables_json="[1, 2, 3]")
    monkeypatch.setattr(hd, "handoff_desk", desk)
    with pytest.raises(HTTPException) as excinfo:
        mesh.api_get_handoff("h-array")
    assert excinfo.value.status_code in (409, 422)


def test_valid_row_still_returns_envelope(monkeypatch, tmp_path):
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "unit-test-key")
    desk = _make_desk(tmp_path)
    created = desk.create_handoff(
        task_id="task-ok", from_agent="alice", to_agent="bob",
        deliverables={"result": "fertig", "status": "done"},
        acceptance_criteria="laeuft",
    )
    monkeypatch.setattr(hd, "handoff_desk", desk)
    out = mesh.api_get_handoff(created["handoff_id"])
    assert out["envelope"] is not None
    assert out.get("envelope_schema_invalid") is False
    assert out["deliverables"]["result"] == "fertig"
