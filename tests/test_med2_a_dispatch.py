"""Re-Audit-MED-Welle 2A — Dispatch-/Router-Reste in eigenen Dateien.

Deckt die noch offenen MED-Funde aus domain_01/05/07/08/12/13 ab, die in
core_dispatcher.py, backend/agent_router.py und backend/llm_kernel.py liegen.
Kein Replay, keine Migration, keine DB-abhängigen Fixtures.
"""
from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return bereich_text(rel)


async def _events(*items):
    for item in items:
        yield item


# ---------------------------------------------------------------------------
# D01: leere Boardroom-Debatte darf kein "success" sein
# ---------------------------------------------------------------------------

def _run_boardroom(monkeypatch, events):
    import core_dispatcher

    monkeypatch.setattr(
        core_dispatcher,
        "stream_boardroom_debate",
        lambda *a, **k: _events(*events),
    )
    return asyncio.run(
        core_dispatcher.run_boardroom_debate(
            task="Testauftrag", max_rounds=2, chairman_id="c", active_agents=[]
        )
    )


def test_boardroom_empty_stream_is_incomplete(monkeypatch):
    res = _run_boardroom(monkeypatch, [])
    assert res["status"] == "incomplete"
    assert res["incomplete_reason"] == "no_done_event"
    assert res["synthesis"] == ""


def test_boardroom_done_without_synthesis_is_incomplete(monkeypatch):
    res = _run_boardroom(monkeypatch, [{
        "type": "done",
        "synthesis": "   ",
        "consensus_verdict": "CONSENSUS_REACHED",
    }])
    assert res["status"] == "incomplete"
    assert res["incomplete_reason"] == "empty_synthesis"


def test_boardroom_done_with_consensus_and_synthesis_is_success(monkeypatch):
    res = _run_boardroom(monkeypatch, [{
        "type": "done",
        "synthesis": "Eine echte Synthese.",
        "consensus_verdict": "CONSENSUS_REACHED",
        "consensus_reached": True,
    }])
    assert res["status"] == "success"
    assert res["is_final_decision"] is True


def test_boardroom_no_consensus_keeps_no_consensus(monkeypatch):
    res = _run_boardroom(monkeypatch, [{
        "type": "done",
        "synthesis": "Kein Konsens erreicht.",
        "consensus_verdict": "NO_CONSENSUS",
    }])
    assert res["status"] == "no_consensus"
    assert res["is_final_decision"] is False


# ---------------------------------------------------------------------------
# D13: Boardroom-Guard-Fenster + Fail-Closed
# ---------------------------------------------------------------------------

def test_boardroom_guard_uses_policy_window_and_fails_closed():
    stream_src = _src("archon/core/dispatch_boardroom_stream.py")
    cd_src = _src("core_dispatcher.py")
    assert "guard_window_size()" in cd_src
    assert "debate_statements[-8:]" not in cd_src
    assert "debate_statements[-8:]" not in stream_src
    assert "logger.error" in stream_src
    assert "circuit_breaker_unavailable" in stream_src


# ---------------------------------------------------------------------------
# D07: Eskalation wird reverifiziert; ohne Verifier nie "bestanden"
# ---------------------------------------------------------------------------

def _fake_router(second_reply: str):
    class _Router:
        def __init__(self):
            self.models = []

        async def chat_completion(self, messages, provider, model, api_keys, **kwargs):
            self.models.append(model)
            return "bad" if "deepseek" in model else second_reply

    return _Router()


def _escalate(router, verifier):
    from backend.agent_router import chat_with_verification_escalation

    return asyncio.run(chat_with_verification_escalation(
        router_instance=router,
        messages=[{"role": "user", "content": "hi"}],
        provider="omniroute",
        primary_model="deepseek/deepseek-chat",
        api_keys={},
        verifier_fn=verifier,
    ))


def test_escalation_output_is_reverified():
    verifier_calls = []

    def verifier(text):
        verifier_calls.append(text)
        return text == "verified-good"

    router = _fake_router("verified-good")
    out = _escalate(router, verifier)
    assert router.models == ["deepseek/deepseek-chat", "anthropic/claude-sonnet-4"]
    # erster Call + eskalierter Call => der Verifier sah BEIDE Antworten
    assert verifier_calls == ["bad", "verified-good"]
    assert out["status"] == "success"
    assert out["verification"] == "passed"


def test_escalation_failure_is_not_success():
    router = _fake_router("still-bad")
    out = _escalate(router, lambda text: text == "verified-good")
    assert out["escalated"] is True
    assert out["status"] == "verification_failed"
    assert out["needs_human"] is True
    assert out["verification"] == "failed"


def test_missing_verifier_is_marked_unverified(monkeypatch):
    from backend import agent_router

    async def first_only(self, messages, provider, model, api_keys, **kwargs):
        return "irgendwas"

    monkeypatch.setattr(agent_router.AgentRouter, "chat_completion", first_only)
    out = _escalate(object.__new__(agent_router.AgentRouter), None)
    assert out["verification"] == "unverified"
    assert out["status"] == "unverified"


# ---------------------------------------------------------------------------
# D01: suspend_task ist kein Fake-Erfolg mehr
# ---------------------------------------------------------------------------

def test_suspend_task_raises_instead_of_fake_success():
    from backend.agent_router import AgentRouter

    with pytest.raises(NotImplementedError, match="durable_execution_kernel.suspend"):
        AgentRouter.suspend_task(object.__new__(AgentRouter), "task-1")


# ---------------------------------------------------------------------------
# D12/D05/D07/D08: Kosten-Marker, Audit-Log-Level, Deadline, to_thread
# ---------------------------------------------------------------------------

def test_dispatch_cost_fallback_is_marked_unverified():
    src = _src("archon/core/dispatch_orchestrator_settle.py")
    assert "estimate_model_cost_usd" in src
    assert 'res["cost_unverified"] = est_cost_unverified' in src
    assert "0.00000015" in src  # nur noch letzte Fallback-Schätzung


def test_audit_and_receipt_errors_use_error_level(monkeypatch, tmp_path, caplog):
    """G7-Migration (D5-C3): prueft ERROR-Level sowohl fuer core_dispatcher als auch real fuer Usage-Audit-Log."""
    import logging
    import sqlite3

    import backend.db_paths as dbp_mod
    import backend.execution_receipt_ledger as erl_mod
    import core_dispatcher

    combined = "\n".join(
        _src(rel)
        for rel in (
            "core_dispatcher.py",
            "archon/core/dispatch_budget_cache.py",
            "archon/core/dispatch_containers.py",
            "archon/core/dispatch_silent_guards.py",
            "archon/core/dispatch_orchestrator_settle.py",
        )
    )
    for marker in (
        "Silent-Failure-Audit fehlgeschlagen",
        "Receipt fehlgeschlagen",
        "Usage-Audit-Log fehlgeschlagen",
        "Cache-Content-Cleanup fehlgeschlagen",
    ):
        line = next(l for l in combined.splitlines() if marker in l)
        assert "logger.error" in line

    # Echte Verhaltensprobe fuer _log_dispatcher_usage_sync bei Receipt-Fehler -> ERROR-Log
    db_file = tmp_path / "state.db"
    with sqlite3.connect(db_file) as conn:
        conn.execute(
            "CREATE TABLE sessions (id TEXT PRIMARY KEY, source TEXT, display_name TEXT, title TEXT, "
            "model TEXT, profile_name TEXT, started_at REAL, message_count INT, input_tokens INT, "
            "output_tokens INT, estimated_cost_usd REAL, actual_cost_usd REAL)"
        )
        conn.execute(
            "CREATE TABLE session_model_usage (session_id TEXT, model TEXT, billing_provider TEXT, "
            "billing_base_url TEXT, billing_mode TEXT, task TEXT, api_call_count INT, input_tokens INT, "
            "output_tokens INT, cache_read_tokens INT, cache_write_tokens INT, reasoning_tokens INT, "
            "estimated_cost_usd REAL, actual_cost_usd REAL, first_seen REAL, last_seen REAL, "
            "PRIMARY KEY (session_id, model, billing_provider, billing_base_url, billing_mode, task))"
        )
    monkeypatch.setattr(dbp_mod, "resolve_db", lambda _name: str(db_file))
    monkeypatch.setattr(
        erl_mod.execution_receipt_ledger,
        "issue_receipt",
        lambda **_kw: (_ for _ in ()).throw(RuntimeError("receipt disk fail")),
    )
    with caplog.at_level(logging.ERROR):
        core_dispatcher._log_dispatcher_usage_sync("coder", "deepseek/deepseek-chat", 10, 20, "t-err")
    assert any(
        rec.levelno >= logging.ERROR and "Usage-Audit-Log fehlgeschlagen" in rec.getMessage()
        for rec in caplog.records
    )


def test_cache_cleanup_failure_does_not_return_success():
    src = _src("archon/core/dispatch_orchestrator_settle.py")
    block = src.split("if cache_hit and cache_hit.get(\"hit\"):", 3)[-1].split(
        "def enforce_structured_output", 1
    )[0]
    assert "Cache-Content-Cleanup fehlgeschlagen" in block
    assert "return cache_scope, None" in block


def test_fallback_chain_has_global_deadline():
    src = _src("backend/agent_router.py")
    block = src.split("chain_deadline = time.monotonic()", 1)[1].split(
        "async def stream_chat_completion", 1
    )[0]
    assert "FALLBACK_CHAIN_DEADLINE" in block
    assert "timeout=min(90.0" in block
    # Der Backoff zwischen zwei Hops läuft in beiden Pfaden gegen die Deadline.
    assert src.count("await _backoff_within_deadline(") == 2
    backoff = src.split("async def _backoff_within_deadline", 1)[1].split("\ndef ", 1)[0]
    assert "asyncio.wait_for" in backoff


def test_receipt_cost_never_claims_zero_on_estimation_error():
    src = _src("backend/agent_router.py")
    assert '["cost_unverified"] if est_cost_unverified' in src
    assert '["cost_unverified"] if _stream_cost_unverified' in src
    assert "est_cost = round((p_toks * 0.00000015)" in src


def test_key_scan_is_offloaded_to_thread():
    prep = _src("archon/core/dispatch_llm_prepare.py")
    ports = _src("archon/core/dispatch_ports_leaf.py")
    kernel = _src("backend/llm_kernel.py")
    assert "await asyncio.to_thread(cd._llm_collect_api_keys)" in prep
    assert "api_provider.collect_keys()" in ports
    assert "await asyncio.to_thread(api_provider.collect_keys)" in kernel
