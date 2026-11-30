"""Final MED C17 (14-02): ein als "approved" archivierter Boardroom-Konsens
traegt eine echte decision_id — sonst wird er auf "pending" zurueckgestuft.

Vorher setzte der Konsenspfad ``decision_status="approved"`` und uebersprang
``create_decision()``: die Historie und das ``dispatch_workflow_event("decision")``
trugen eine leere ``decision_id``.
"""

from __future__ import annotations

import archon.routers.boardroom as boardroom
import archon.routers.decisions as decisions
import backend.workflow_scheduler as workflow_scheduler


def _patch_side_effects(monkeypatch, captured: dict) -> None:
    monkeypatch.setattr(
        boardroom, "save_boardroom_history_item",
        lambda item, actor_id="system": None,
    )

    def _dispatch(**kwargs):
        captured["workflow"] = kwargs
        return {"event_id": "evt-1"}

    monkeypatch.setattr(workflow_scheduler, "dispatch_workflow_event", _dispatch)


def _approved_entry() -> dict:
    return {
        "id": "deb_test_1",
        "task": "Freigabe fuer Produktions-Deploy",
        "framework": "moa",
        "consensus_status": "CONSENSUS_REACHED",
        "consensus_verdict": "CONSENSUS_REACHED",
        "consensus": {"verdict": "CONSENSUS_REACHED"},
        "decision_status": "approved",
    }


def _persist(entry: dict) -> dict:
    return boardroom._persist_boardroom_result_sync(
        entry,
        actor_id="alice",
        task=entry["task"],
        framework="moa",
        dispatch_workflow=True,
        workflow_summary="ok",
        escalate=False,
        res={"synthesis": "ok", "consensus_verdict": "CONSENSUS_REACHED"},
    )


def test_approved_consensus_gets_a_real_decision_id(monkeypatch):
    captured: dict = {}
    _patch_side_effects(monkeypatch, captured)
    monkeypatch.setattr(
        decisions, "create_decision",
        lambda *a, **k: {"task_id": "DEC-777", "decision": {"id": "DEC-777"}},
    )

    entry = _approved_entry()
    result = _persist(entry)

    assert entry["decision_status"] == "approved"
    assert entry["decision_id"] == "DEC-777"
    assert result["decision_id"] == "DEC-777"
    assert captured["workflow"]["payload"]["decision_id"] == "DEC-777"
    assert captured["workflow"]["event_type"] == "decision"


def test_approved_without_decision_is_downgraded_to_pending(monkeypatch):
    captured: dict = {}
    _patch_side_effects(monkeypatch, captured)
    monkeypatch.setattr(decisions, "create_decision", lambda *a, **k: {})

    entry = _approved_entry()
    result = _persist(entry)

    # Kriterium: approved ⇒ decision_id nicht leer, sonst Status pending.
    assert entry["decision_status"] == "pending"
    assert entry["decision_id"] == ""
    assert result["decision_id"] == ""
    # kein Workflow-Event mehr, wenn keine Decision quittiert wurde
    assert "workflow" not in captured


def test_cancelled_entry_creates_no_decision(monkeypatch):
    captured: dict = {}
    _patch_side_effects(monkeypatch, captured)
    called = {"n": 0}

    def _boom(*a, **k):
        called["n"] += 1
        return {"task_id": "DEC-X"}

    monkeypatch.setattr(decisions, "create_decision", _boom)

    entry = {
        "id": "deb_cancel_1",
        "task": "abgebrochen",
        "framework": "moa",
        "consensus_status": "CANCELLED",
        "decision_status": "cancelled",
        "cancel_reason": "kill_switch",
    }
    result = boardroom._persist_boardroom_result_sync(
        entry, actor_id="alice", task=entry["task"], framework="moa",
        dispatch_workflow=False, consensus_status="CANCELLED", escalate=False,
        res={"status": "cancelled"},
    )

    assert called["n"] == 0
    assert result["decision_id"] == ""
    assert entry["decision_status"] == "cancelled"
