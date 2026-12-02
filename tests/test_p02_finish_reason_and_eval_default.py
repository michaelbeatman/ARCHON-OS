# -*- coding: utf-8 -*-
"""Prompt 02 — Audit 12-01/12-07: Finish-Reason-Truncation-Guard und
fail-closed Anti-Slop-Default in eval_gates.

Rein implementierend: keine DB-Writes, keine Provider-Calls.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Dict

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.llm_finish_guard import (  # noqa: E402
    TRUNCATION_REASONS,
    extract_finish_reason,
    inspect_llm_completion,
    is_truncated_reason,
)


def _openai(reason: str) -> Dict[str, Any]:
    return {
        "choices": [
            {"index": 0, "message": {"role": "assistant", "content": "Text"}, "finish_reason": reason}
        ],
        "usage": {"prompt_tokens": 10, "completion_tokens": 20},
    }


# ---------------------------------------------------------------------------
# 12-01 — Finish-Reason-Normalisierung
# ---------------------------------------------------------------------------

def test_openai_length_is_truncated() -> None:
    payload = _openai("length")
    res = inspect_llm_completion(payload, "Text")
    assert extract_finish_reason(payload) == "length"
    assert res["finish_reason"] == "length"
    assert res["truncated"] is True
    assert res["warning"] and "length" in res["warning"]


def test_anthropic_max_tokens_is_truncated() -> None:
    payload = {
        "content": [{"type": "text", "text": "Text"}],
        "stop_reason": "max_tokens",
        "stop_sequence": None,
    }
    res = inspect_llm_completion(payload, "Text")
    assert res["finish_reason"] == "max_tokens"
    assert res["truncated"] is True
    assert res["warning"] is not None


def test_ollama_length_is_truncated() -> None:
    payload = {"model": "llama3", "response": "Text", "done": True, "done_reason": "length"}
    res = inspect_llm_completion(payload, "Text")
    assert res["finish_reason"] == "length"
    assert res["truncated"] is True


def test_normal_stop_reasons_are_not_truncated() -> None:
    for payload in (_openai("stop"), {"stop_reason": "end_turn", "content": []}):
        res = inspect_llm_completion(payload, "Eine vollstaendige Antwort.")
        assert res["truncated"] is False, payload
        assert res["warning"] is None


def test_missing_or_malformed_payload_yields_empty_reason() -> None:
    assert extract_finish_reason({}) == ""
    assert extract_finish_reason({"choices": []}) == ""
    assert extract_finish_reason({"choices": "kaputt"}) == ""
    assert extract_finish_reason(None) == ""
    assert extract_finish_reason("kein dict") == ""
    assert is_truncated_reason("") is False
    assert is_truncated_reason("STOP") is False


def test_reason_is_normalized_to_lowercase() -> None:
    assert extract_finish_reason(_openai("LENGTH")) == "length"
    assert extract_finish_reason({"stop_reason": " Max_Tokens "}) == "max_tokens"
    assert is_truncated_reason("MAX_TOKENS") is True


def test_all_declared_truncation_reasons_are_detected() -> None:
    for reason in TRUNCATION_REASONS:
        assert is_truncated_reason(reason) is True


def test_truncation_warning_is_logged(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level("WARNING", logger="llm_finish_guard"):
        inspect_llm_completion(_openai("length"), "kurz")
    assert any("finish_reason=length" in rec.message for rec in caplog.records)
    assert any("text_len=4" in rec.message for rec in caplog.records)


# ---------------------------------------------------------------------------
# 12-01 — Router-Verdrahtung (ohne echten Provider-Call)
# ---------------------------------------------------------------------------

def test_router_exposes_truncation_metadata_field() -> None:
    from backend.agent_router import AgentRouter

    router = AgentRouter()
    assert router.last_completion_meta == {}


# ---------------------------------------------------------------------------
# 12-07 — Anti-Slop-Default ist fail-closed
# ---------------------------------------------------------------------------

def _item() -> Dict[str, Any]:
    return {
        "id": "p02-12-07",
        "min_length": 10,
        "expected_keywords": [],
        "forbidden_patterns": [],
        "schema_required": [],
        "min_score": 0.0,
    }


def test_eval_gates_missing_anti_slop_score_is_not_a_free_pass(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """score=None darf NICHT als perfekter 100.0-Score durchgehen (frueher der Fall)."""
    from backend import content_machine, eval_gates

    monkeypatch.setattr(
        content_machine,
        "evaluate_asset_quality",
        lambda _asset: {"passed": True, "score": None, "issues": [], "suggestions": []},
    )

    res = eval_gates._evaluate_text_item(
        _item(), "Eine hinreichend lange, saubere Antwort ohne Slop.", latency_ms=1.0, cost_usd=0.0
    )

    assert res["anti_slop_score"] == 0.0
    assert res["score_missing"] is True
    assert res["passed"] is False
    assert any("Anti-Slop-Score fehlt" in f for f in res["failures"])


def test_eval_gates_missing_score_key_is_fail_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    """Auch ein fehlender 'score'-Key (statt None) ist fail-closed."""
    from backend import content_machine, eval_gates

    monkeypatch.setattr(content_machine, "evaluate_asset_quality", lambda _asset: {"issues": []})

    res = eval_gates._evaluate_text_item(
        _item(), "Eine hinreichend lange, saubere Antwort ohne Slop.", latency_ms=1.0, cost_usd=0.0
    )

    assert res["anti_slop_score"] == 0.0
    assert res["score_missing"] is True
    assert res["passed"] is False


def test_eval_gates_real_score_is_still_trusted(monkeypatch: pytest.MonkeyPatch) -> None:
    """Regression: ein echter Score bleibt echter Score (kein Ratchet-Bruch nach oben)."""
    from backend import content_machine, eval_gates

    monkeypatch.setattr(content_machine, "evaluate_asset_quality", lambda _asset: {"score": 92.0})

    res = eval_gates._evaluate_text_item(
        _item(), "Eine hinreichend lange, saubere Antwort ohne Slop.", latency_ms=1.0, cost_usd=0.0
    )

    assert res["anti_slop_score"] == 92.0
    assert res["score_missing"] is False
    assert res["passed"] is True


def test_eval_gates_score_zero_is_not_treated_as_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    """0.0 ist ein berechneter Wert, kein Missing-Fall — bleibt aber gesperrt."""
    from backend import content_machine, eval_gates

    monkeypatch.setattr(content_machine, "evaluate_asset_quality", lambda _asset: {"score": 0.0})

    res = eval_gates._evaluate_text_item(
        _item(), "Eine hinreichend lange, saubere Antwort ohne Slop.", latency_ms=1.0, cost_usd=0.0
    )

    assert res["score_missing"] is False
    assert res["anti_slop_score"] == 0.0
    assert res["passed"] is False
