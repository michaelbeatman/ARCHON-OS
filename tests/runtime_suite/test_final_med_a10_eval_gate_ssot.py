"""Final MED A10 (14-04): Eval-Bestehensschwelle und Gold-Dataset sind
serverseitige SSOT.

Vorher kamen ``min_pass_score`` und ``gold_dataset`` beide aus demselben
Request: ``min_pass_score=0`` plus ein kriterienloses Client-Dataset ergaben
einen ``score=100``-Start und ``passed=True`` ohne externe SSOT.
"""

from __future__ import annotations

import asyncio
from typing import cast

import pytest
from fastapi import HTTPException, Request

import archon.routers.v2_capabilities as v2
import backend.eval_gates as eval_gates


def _request() -> Request:
    class _Req:
        pass

    return cast(Request, _Req())


def test_min_pass_score_zero_is_clamped_to_server_floor(monkeypatch):
    captured: dict = {}

    async def _fake_run(**kwargs):
        captured.update(kwargs)
        return {"status": "success", "passed": True}

    monkeypatch.setattr(v2, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(eval_gates, "run_evaluation", _fake_run)

    req = v2.EvalRunRequest(target_type="profile", target_id="default", min_pass_score=0)
    asyncio.run(v2.api_v2_eval_run(_request(), req))

    assert captured["min_pass_score"] >= eval_gates.EVAL_MIN_PASS_SCORE_FLOOR
    assert captured["min_pass_score"] >= 70.0


def test_client_dataset_without_approval_is_rejected(monkeypatch):
    monkeypatch.setattr(v2, "require_admin_or_503", lambda request: None)
    req = v2.EvalRunRequest(
        target_type="profile", target_id="default",
        gold_dataset=[{"id": "x"}], min_pass_score=0,
    )
    with pytest.raises(HTTPException) as excinfo:
        asyncio.run(v2.api_v2_eval_run(_request(), req))
    assert excinfo.value.status_code == 403


def test_client_dataset_with_audit_approval_is_accepted(monkeypatch):
    captured: dict = {}

    async def _fake_run(**kwargs):
        captured.update(kwargs)
        return {"status": "success", "passed": True}

    monkeypatch.setattr(v2, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(eval_gates, "run_evaluation", _fake_run)

    dataset = [{"id": "custom", "min_length": 10}]
    approval_id = eval_gates.approve_gold_dataset(dataset, approved_by="admin")
    req = v2.EvalRunRequest(
        target_type="profile", target_id="default",
        gold_dataset=dataset, gold_dataset_approval_id=approval_id, min_pass_score=0,
    )
    res = asyncio.run(v2.api_v2_eval_run(_request(), req))

    assert captured["gold_dataset"] == dataset
    assert captured["min_pass_score"] >= eval_gates.EVAL_MIN_PASS_SCORE_FLOOR
    assert res["passed"] is True


def test_engine_clamps_threshold_for_direct_callers(monkeypatch, tmp_path):
    """Defense in depth: auch ein direkter ``run_evaluation``-Aufruf darf die
    Schwelle nicht unter den Server-Mindestwert senken (avg 65 < Floor 70)."""
    monkeypatch.setattr(eval_gates, "init_eval_db", lambda *a, **k: None)
    monkeypatch.setattr(eval_gates, "_persist_eval_run", lambda *a, **k: None)
    monkeypatch.setattr(
        eval_gates, "get_default_gold_dataset", lambda *a, **k: [{"id": "g"}]
    )
    monkeypatch.setattr(
        eval_gates, "_evaluate_text_item",
        lambda item, text, lat, cost: {
            "item_id": item.get("id"), "passed": True, "score": 65.0,
            "anti_slop_score": 100.0, "schema_ok": True, "latency_ms": 1.0,
            "cost_usd": 0.0, "failures": [],
        },
    )
    monkeypatch.setattr(
        "archon.core.profiles.get_hermes_profiles_base_dirs", lambda: [str(tmp_path)]
    )
    monkeypatch.setattr("backend.llm_kernel.estimate_model_cost_usd", lambda *a, **k: 0.0)

    async def _dispatch(**kwargs):
        return {"content": "antwort", "input_tokens": 1, "output_tokens": 1}

    import core_dispatcher
    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", _dispatch)

    res = asyncio.run(
        eval_gates.run_evaluation(
            "profile", "default", gold_dataset=[{"id": "g"}], min_pass_score=0
        )
    )
    assert res["overall_score"] == 65.0
    assert res["passed"] is False
