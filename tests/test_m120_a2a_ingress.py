"""Tests fuer M120 Phase 2 (A2A-Task-Ingress mit HITL-Gate)."""

from __future__ import annotations

from backend.a2a_task_ingress import (
    decide_a2a_task,
    get_a2a_task,
    is_a2a_ingress_enabled,
    list_a2a_tasks,
    submit_a2a_task,
)


def test_m120_a2a_ingress_opt_in_default_false(monkeypatch):
    monkeypatch.delenv("ARCHON_A2A_INGRESS_ENABLED", raising=False)
    assert is_a2a_ingress_enabled() is False
    monkeypatch.setenv("ARCHON_A2A_INGRESS_ENABLED", "1")
    assert is_a2a_ingress_enabled() is True


def test_m120_a2a_task_ingress_enforces_hitl_and_decisions(tmp_path):
    db = tmp_path / "a2a.db"

    # High-risk skill -> zwingend input-required (HITL) auch wenn requires_hitl=False uebergeben wird
    risky = submit_a2a_task(
        sender_agent="external-marketing-bot",
        on_behalf_of="user:micha",
        skill_id="linkedin-publish",
        prompt="Veröffentliche Produktankündigung",
        requires_hitl=False,
        db_path=db,
    )
    assert risky["state"] == "input-required"
    assert risky["hitl_required"] is True

    # Low-risk read task mit explizit requires_hitl=False -> submitted
    safe = submit_a2a_task(
        sender_agent="research-peer",
        skill_id="read_summary",
        prompt="Fasse den aktuellen Status zusammen",
        requires_hitl=False,
        db_path=db,
    )
    assert safe["state"] == "submitted"
    assert safe["hitl_required"] is False

    # HITL-Freigabe
    approved = decide_a2a_task(risky["task_id"], decision="approve", decision_by="micha", note="Passt", db_path=db)
    assert approved is not None
    assert approved["state"] == "submitted"
    assert approved["hitl_decision"] == "approve"
    assert approved["decision_by"] == "micha"

    assert len(list_a2a_tasks(db_path=db)) == 2
    assert get_a2a_task(risky["task_id"], db_path=db) is not None
