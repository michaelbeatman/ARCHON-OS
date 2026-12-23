# -*- coding: utf-8 -*-
"""R3/F4 — Negativtests für Orchestrierung, Delegation, Hedging (D02/D07).

Jeder Test bildet einen der sieben HIGH-Befunde des F4-Scopes ab und muss
gegen den Working Tree VOR dem Fix rot sein. Tabu-Dateien werden nicht
geändert; der create_task-Handoff wird mechanisch geprüft.
"""
from __future__ import annotations

import ast
import asyncio
import functools
import types
from pathlib import Path

import pytest
from fastapi import HTTPException
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _async_test(fn):
    @functools.wraps(fn)
    def _wrapper(*args, **kwargs):
        return asyncio.run(fn(*args, **kwargs))
    return _wrapper


def _src(rel: str) -> str:
    return bereich_text(rel)


def _fn_source(rel: str, name: str) -> str:
    tree = ast.parse(_src(rel))
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
            return ast.get_source_segment(_src(rel), node) or ""
    raise AssertionError(f"{name} fehlt in {rel}")


# ---------------------------------------------------------------------------
# 02-01 — unbekannte agent_id / Nominierungen gegen Profil-SSOT
# ---------------------------------------------------------------------------

def test_r3_02_01_unknown_agent_id_blocks_without_dispatch(monkeypatch):
    import archon.core.orchestration as orch

    task = {"id": "t-r3f4-01", "agent_id": "halluzinierter_agent", "status": "approval",
            "capture_input": "Test", "title": "Test"}
    store = {"tasks": [task]}
    profiles = [{"id": "default", "person_name": "Root"},
                {"id": "system_architect_orchestrator", "person_name": "Orchestrator"}]

    class _Dispatcher:
        async def dispatch_to_omniroute_or_container(self, **kwargs):
            raise AssertionError("unbekannte agent_id darf nie dispatched werden")

    class _Supervisor:
        def acquire_lease(self, *_a, **_kw):
            return {"acquired": False, "task_exists": False}

    import backend.deadlock_supervisor as ds
    monkeypatch.setattr(ds, "deadlock_supervisor", _Supervisor())

    asyncio.run(orch._execute_mission_control_task(
        "t-r3f4-01", dispatcher=_Dispatcher(), load_mc=lambda: store,
        update_mc=lambda mutator: mutator(store), get_profiles=lambda: profiles,
        sync_obsidian=lambda _t: "", ticker=lambda *_a, **_kw: None,
        trigger_sandy=lambda *_a, **_kw: None, fan_in=lambda *_a, **_kw: None,
    ))
    assert task["status"] == "blocked", task
    assert "UNKNOWN_AGENT_ID" in str(task.get("failure_reason", "")), task
    assert task.get("agent_id") == "halluzinierter_agent"


def test_r3_02_01_nominations_validated_against_profile_ssot():
    import archon.core.orchestration as orch

    profiles = [{"id": "default"}, {"id": "red_team_challenger"}]
    noms = [types.SimpleNamespace(agent_id="red_team_challenger", role="QA", mandate="m"),
            types.SimpleNamespace(agent_id="erfunden", role="QA", mandate="m"),
            types.SimpleNamespace(agent_id="<unknown>", role="QA", mandate="m")]
    valid = orch._filter_known_nominations(noms, profiles)
    assert [n.agent_id for n in valid] == ["red_team_challenger"]
    for path in ("archon/core/orchestration.py",):
        src = _src(path)
        assert src.count("_filter_known_nominations(") >= 3  # Definition + 2 Produzenten


# ---------------------------------------------------------------------------
# 02-02 — Timeout-Watcher bricht Cancel-Scope inkl. Kinder/Tasks ab
# ---------------------------------------------------------------------------

def test_r3_02_02_timeout_cancels_children_registered_tasks_and_persists(monkeypatch):
    import archon.core.delegation as delegation
    from backend import cancellation

    seen = {}

    class _Task:
        def __init__(self):
            self.cancelled = False

        def done(self):
            return False

        def add_done_callback(self, _cb):
            return None

        def cancel(self):
            self.cancelled = True

    root = cancellation.get_token("task:r3f4-root")
    child = cancellation.get_task_child_token("r3f4-root", "r3f4-child")
    worker = _Task()
    child.register_task(worker)

    real_cancel_scope = cancellation.cancel_scope

    def _spy(scope, reason="", *, strict=False):
        seen.setdefault("scopes", []).append((scope, reason, strict))
        return real_cancel_scope(scope, reason, strict=strict)

    monkeypatch.setattr(cancellation, "cancel_scope", _spy)
    monkeypatch.setattr(delegation, "_mark_delegation_task_timed_out",
                        lambda tid, reason: seen.update(persist=(tid, reason)) or True)
    monkeypatch.setattr(delegation, "_enqueue_delegation_failure",
                        lambda *a, **kw: seen.update(dlq=a))
    monkeypatch.setattr("archon.core.delegation_store._save_message_to_db", lambda *a, **kw: None)

    asyncio.run(delegation._handle_delegation_timeout(
        "r3f4-child", "sess-r3f4", "target_r3f4", 30.0,
        worker=worker, child_scope="task:r3f4-child",
    ))

    assert child.cancelled is True, "Kind-Scope blieb aktiv"
    assert worker.cancelled is True, "registrierter Worker blieb aktiv"
    assert root.cancelled is False, "Parent-Scope darf nicht abgebrochen werden"
    assert any(scope in ("task:r3f4-child",) and strict is True
               for scope, _reason, strict in seen.get("scopes", [])), seen
    assert seen.get("persist", (None, ""))[0] == "r3f4-child", seen


# ---------------------------------------------------------------------------
# 02-03 — Envelope-Fehler: echte Quittung statt verschlucktem NameError
# ---------------------------------------------------------------------------

def test_r3_02_03_envelope_failure_writes_receipt(monkeypatch):
    import archon.core.delegation as delegation

    seen = {}

    def _fake_receipt(tid, ziel, chain, reason, detail):
        seen["receipt"] = (tid, ziel, list(chain), reason, detail)
        return f"DELEGATION BLOCKIERT: {reason}: {detail}"

    monkeypatch.setattr(delegation, "_block_receipt", _fake_receipt)
    monkeypatch.setattr("archon.core.delegation_store._save_message_to_db",
                        lambda *a, **kw: seen.update(saved=(a, kw)))

    receipt = delegation._receipt_for_envelope_failure(
        "traj-r3f4", "target_r3f4", ["default", "target_r3f4"],
        RuntimeError("HMAC konnte nicht erzeugt werden"), session_id="sess-r3f4",
    )
    assert seen["receipt"][0] == "traj-r3f4", seen
    assert seen["receipt"][1] == "target_r3f4", seen
    assert seen["receipt"][3] == "HANDOFF_ENVELOPE_FAILED", seen
    assert "DELEGATION BLOCKIERT" in str(receipt)
    assert seen["saved"][0][0] == "sess-r3f4", seen


def test_r3_02_03_watcher_has_no_undefined_receipt_names():
    src = "\n\n".join(
        _fn_source("archon/core/delegation.py", name)
        for name in ("_watch_delegated_task", "_send_delegator_feedback", "_create_result_envelope")
    )
    tree = ast.parse(src)
    loaded = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)}
    for forbidden in ("_tid", "ziel", "_persisted_chain"):
        assert forbidden not in loaded, f"Watcher referenziert undefinierten Namen {forbidden}"
    assert "_receipt_for_envelope_failure(" in src
    assert "_block_receipt(" not in src, "Watcher ruft _block_receipt weiter direkt auf"


# ---------------------------------------------------------------------------
# 02-04 — Synthese-Lease / Heartbeat / Fencing
# ---------------------------------------------------------------------------

def test_r3_02_04_fresh_heartbeat_prevents_duplicate_cascade():
    import datetime

    import archon.core.orchestration as orch

    fresh = (datetime.datetime.now() - datetime.timedelta(seconds=5)).isoformat()
    store = {"tasks": [{"id": "p-r3f4", "synthesis_started": True,
                        "synthesis_finalized": False,
                        "synthesis_started_at": "2020-01-01T00:00:00",
                        "synthesis_heartbeat_at": fresh,
                        "synthesis_run_id": "run-r3f4-1"}]}
    stale = orch.recover_stale_synthesis(lambda: store, lambda mutator: mutator(store), ttl_seconds=30)
    assert stale == [], f"laufende Kaskade wurde als verwaist markiert: {stale}"


def test_r3_02_04_heartbeat_respects_fencing_token():
    import archon.core.orchestration as orch

    store = {"tasks": [{"id": "p-r3f4", "synthesis_started": True,
                        "synthesis_finalized": False,
                        "synthesis_run_id": "run-2",
                        "synthesis_heartbeat_at": "alt"}]}

    def _update(mutator):
        mutator(store)

    assert orch._synthesis_touch("p-r3f4", "run-1", update_mc=_update) is False
    assert store["tasks"][0]["synthesis_heartbeat_at"] == "alt"
    assert orch._synthesis_touch("p-r3f4", "run-2", update_mc=_update) is True
    assert store["tasks"][0]["synthesis_heartbeat_at"] != "alt"
    src = _src("archon/core/orchestration.py")
    assert "_synthesis_touch(" in _fn_source("archon/core/orchestration.py", "_run_synthesis_cascade")


# ---------------------------------------------------------------------------
# 02-05 — modell aus Profil-SSOT, keine Freitext-Overrides aus dem LLM
# ---------------------------------------------------------------------------

def test_r3_02_05_llm_model_cannot_override_profile_ssot():
    import archon.core.delegation as delegation

    prof = {"id": "target_r3f4", "model": "deepseek/deepseek-v4-flash-0731",
            "category": "engineering", "role": "Engineer"}
    for requested in ("gpt-4o", "anthropic/claude-3-opus", "openai/gpt-4.1"):
        model = delegation._resolve_delegation_model(requested, prof)
        assert model == prof["model"], (requested, model)
    assert delegation._resolve_delegation_model("auto/best-reasoning", prof) == prof["model"]
    assert "gpt-4o" not in _fn_source("archon/core/delegation.py", "_execute_delegation")


# ---------------------------------------------------------------------------
# 07-01 — Hedger: Fallback bei Primärfehler, failed bei Fallbackfehler
# ---------------------------------------------------------------------------

@_async_test
async def test_r3_07_01_dispatcher_blocked_falls_back(monkeypatch, tmp_path):
    import backend.speculative_hedger as sh

    sh.DB_PATH = str(tmp_path / "hedge_r3f4.db")
    sh._init_db()

    async def _primary():
        raise RuntimeError("dispatcher_blocked: primär blockiert")

    async def _fallback():
        return "ECHTE-FALLBACK-ANTWORT"

    res = await sh.speculative_hedger.execute_hedged_call(
        prompt="test", hedge_delay_override=0.01,
        primary_coro_fn=_primary, fallback_coro_fn=_fallback,
    )
    assert res["status"] == "success", res
    assert res["response"] == "ECHTE-FALLBACK-ANTWORT", res
    assert res["winning_source"] == "hedged_fallback", res
    assert res["hedge_triggered"] is True, res


@_async_test
async def test_r3_07_01_fallback_failure_is_failed_not_exception(monkeypatch, tmp_path):
    import backend.speculative_hedger as sh

    sh.DB_PATH = str(tmp_path / "hedge_r3f4_fail.db")
    sh._init_db()

    async def _primary():
        raise RuntimeError("dispatcher_blocked: primär blockiert")

    async def _fallback():
        raise RuntimeError("dispatcher_blocked: fallback blockiert")

    res = await sh.speculative_hedger.execute_hedged_call(
        prompt="test", hedge_delay_override=0.01,
        primary_coro_fn=_primary, fallback_coro_fn=_fallback,
    )
    assert res["status"] == "failed", res
    assert res["error_code"], res
    assert res["response"] == "", res


def test_r3_07_01_endpoint_maps_upstream_failure_to_502_503(monkeypatch):
    import archon.routers.routergate as rg
    import backend.speculative_hedger as sh

    async def _failed(**_kw):
        return {"status": "failed", "error_code": "dispatcher_blocked", "response": ""}

    monkeypatch.setattr(sh.speculative_hedger, "execute_hedged_call", _failed)
    payload = rg.HedgedCompletionRequest(prompt="test", demo=False)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(rg.api_hedged_completion(payload=payload))
    assert exc.value.status_code in (502, 503), exc.value.status_code


# ---------------------------------------------------------------------------
# 07-02 — task_registry.spawn als SSOT; Tabu-Dateien nur als Handoff
# ---------------------------------------------------------------------------

@_async_test
async def test_r3_07_02_spawn_exported_and_handoff_documents_naked_calls():
    import archon.core.task_registry as tr

    assert "spawn" in tr.__all__
    src = _src("archon/core/task_registry.py")
    handoff = [f for f in (
        "archon/routers/decisions.py",
        "archon/routers/v2_capabilities.py",
        "backend/dag_resume.py",
        "archon/routers/operations_calendar.py",
        "backend/plugin_manager.py",
    ) if any(marker in src for marker in (f"{f}:", f.replace("/", "\\") + ":"))]
    assert len(handoff) == 5, f"Handoff unvollständig: {handoff}"

    async def _boom():
        raise ValueError("r3f4-task-registry")

    task = tr.spawn(_boom(), name="r3f4_probe")
    assert "r3f4_probe" in tr.pending()
    await asyncio.sleep(0)
    assert "r3f4_probe" not in tr.pending()
