"""Final MED A9 (01-07): kein unkorreliertes Bandit-Outcome.

Ein leerer Body bzw. ein manipuliertes ``success=True`` ohne ``call_id`` darf
die Modellwahl (bandit_model_stats -> Reward) nicht beeinflussen.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

import archon.routers.routergate as rg
import backend.bandit_model_router as bmr


class _Spy:
    def __init__(self):
        self.calls: list[dict] = []

    def record_outcome(self, **kwargs):
        self.calls.append(kwargs)
        return {"enabled": True, "selected_model": "unchanged", "leaderboard": []}


def _patch(monkeypatch) -> _Spy:
    spy = _Spy()
    monkeypatch.setattr(bmr, "bandit_model_router", spy)
    return spy


def test_empty_body_is_rejected_and_ranking_unchanged(monkeypatch):
    spy = _patch(monkeypatch)
    with pytest.raises(HTTPException) as exc:
        rg.api_bandit_record_outcome(rg.BanditOutcomeRequest())
    assert exc.value.status_code in (400, 422)
    assert "call_id" in str(exc.value.detail)
    assert spy.calls == [], "abgelehntes Outcome darf die Statistik nicht schreiben"


def test_spoofed_success_without_call_id_is_rejected(monkeypatch):
    spy = _patch(monkeypatch)
    with pytest.raises(HTTPException) as exc:
        rg.api_bandit_record_outcome(
            rg.BanditOutcomeRequest(model_id="deepseek/deepseek-chat", success=True, latency_ms=1.0)
        )
    assert exc.value.status_code in (400, 422)
    assert spy.calls == []


def test_with_call_id_records_outcome(monkeypatch):
    spy = _patch(monkeypatch)
    res = rg.api_bandit_record_outcome(
        rg.BanditOutcomeRequest(model_id="m/x", success=True, latency_ms=12.0, call_id="call-1")
    )
    assert res["selected_model"] == "unchanged"
    assert spy.calls and spy.calls[0]["call_id"] == "call-1"
