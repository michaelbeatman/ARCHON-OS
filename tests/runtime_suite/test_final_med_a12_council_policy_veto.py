"""Final MED A12 (14-01): ein Policy-Veto kann nicht durch LLM-Zustimmung ueberstimmt werden."""

from __future__ import annotations

import asyncio

import backend.consensus_gate as cg
import core_dispatcher


def _vote_json(approved: bool = True) -> str:
    return (
        '{"juror": "x", "approved": %s, "score": 9, "reason": "sieht gut aus"}'
        % ("true" if approved else "false")
    )


def _patch(monkeypatch, *, policy_violation: bool, approved: bool = True):
    async def _dispatch(**kwargs):
        return {
            "content": _vote_json(approved),
            "guardrail_result": {
                "policy_violation": policy_violation,
                "severity": "high" if policy_violation else None,
            },
        }

    monkeypatch.setattr(
        core_dispatcher, "dispatch_to_omniroute_or_container", _dispatch
    )
    monkeypatch.setattr(cg, "_record_decision", lambda *a, **k: (True, None))
    monkeypatch.setattr(
        cg, "_persistence_outcome", lambda result: (True, None)
    )


def test_policy_violation_forces_rejection(monkeypatch):
    _patch(monkeypatch, policy_violation=True)
    result = asyncio.run(
        cg.run_tri_agent_council("task-1", "Titel", "Ergebnis", model="test/model")
    )
    assert result["policy_veto"] is True
    assert result["approved"] is False
    assert result["verdict"] != "COUNCIL_APPROVED"
    assert result["needs_human_review"] is True


def test_without_policy_violation_a_unanimous_approval_still_works(monkeypatch):
    _patch(monkeypatch, policy_violation=False)
    result = asyncio.run(
        cg.run_tri_agent_council("task-2", "Titel", "Ergebnis", model="test/model")
    )
    assert result["policy_veto"] is False
    assert result["approved"] is True
    assert result["verdict"] == "COUNCIL_APPROVED"
