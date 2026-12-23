# -*- coding: utf-8 -*-
"""H4b HIGH-Welle: DAG-HITL-Gate, Budget-Pool, Trajectory-Status, I/O-Caps, Rollen-SSOT.

Zuerst rot gegen den unveraenderten Code, dann Patch in den H4b-Dateien, dann gruen.
Es werden echte Produktivfunktionen mit monkeypatch aufgerufen (keine reinen
Quelltext-Pruefungen). Kein conftest, keine Tabu-Datei wird beschrieben.
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import sys
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------- N02-F03
def _privileged_dag(edges, *, own_hitl=False):
    node = {"id": "a", "type": "agent", "tool": "pay"}
    if own_hitl:
        node["require_hitl"] = True
    return {
        "id": "probe-priv",
        "max_budget_eur": 10,
        "nodes": [{"id": "g", "type": "gate"}, node],
        "edges": edges,
    }


def test_n02f03_validator_requires_gate_ancestor_for_privileged_tool():
    """Ein Gate irgendwo im DAG genuegt nicht: es muss Vorgahr des Tools sein."""
    from backend.dag_validation import gate_ancestors_for_node, validate_dag_def

    disconnected = validate_dag_def(_privileged_dag([]))
    assert disconnected["valid"] is False, disconnected
    assert any("HITL" in e for e in disconnected["errors"]), disconnected

    upstream = _privileged_dag([{"from": "g", "to": "a"}])
    assert validate_dag_def(upstream)["valid"] is True
    assert gate_ancestors_for_node(upstream, "a") == ["g"]

    downstream = validate_dag_def(_privileged_dag([{"from": "a", "to": "g"}]))
    assert downstream["valid"] is False, downstream

    own_gate = validate_dag_def(_privileged_dag([], own_hitl=True))
    assert own_gate["valid"] is True, own_gate


def test_n02f03_runtime_blocks_privileged_node_when_ancestor_gate_unapproved(monkeypatch):
    """Auch bei umgangener Validierung dispatcht der Runner kein privilegiertes Tool."""
    import backend.cancellation as cancellation
    import backend.dag_run as dr
    import backend.trajectory_budget as tb

    class _Token:
        cancelled = False

        def check(self):
            return None

    token = _Token()
    executed = []

    async def _exec(node, upstream, **kw):
        executed.append(node["id"])
        return {"status": "success", "cost_usd": 0.0}

    async def _noop_async(*a, **kw):
        return None

    async def _start(*a, **kw):
        return "trace-h4b"

    monkeypatch.setattr(cancellation, "get_token", lambda *a, **kw: token)
    monkeypatch.setattr(tb, "normalize_trajectory_id", lambda *a, **kw: "traj-h4b")
    monkeypatch.setattr(tb, "server_trajectory_id", lambda **kw: "traj-h4b")
    monkeypatch.setattr(tb, "ensure_trajectory", lambda *a, **kw: {"state": "active"})
    monkeypatch.setattr(tb, "inherit_replan_count", lambda *a, **kw: {"allowed": True, "replan_count": 0})
    monkeypatch.setattr(dr, "_load_run_gate_state_sync",
                        lambda *a, **kw: {"approvals": {"g": False}, "cached": {}})
    monkeypatch.setattr(dr, "_persist_node_state_sync", lambda *a, **kw: None)
    monkeypatch.setattr(dr, "_update_kanban_task_status", lambda *a, **kw: None)
    monkeypatch.setattr(dr, "_suspend_run_at_gate", lambda *a, **kw: {"suspended": True})
    monkeypatch.setattr(dr, "_otel_start", _start)
    monkeypatch.setattr(dr, "_otel_end", _noop_async)
    monkeypatch.setattr("backend.dag_node_run._otel_span", _noop_async)
    monkeypatch.setattr(dr, "_finalize_run_sync",
                        lambda *a, **kw: {"final_status": a[3], "cycle_error": None, "flight_flags": []})

    res = asyncio.run(dr.run_workflow_dag(
        _privileged_dag([{"from": "g", "to": "a"}]),
        executor_fn=_exec, run_id="run-h4b-runtime-gate", cancel_token=token,
        fencing_token="fence-h4b", kernel=object(), tenant_id="t-h4b",
    ))
    assert executed == [], f"privilegiertes Tool trotz abgelehntem Gate ausgefuehrt: {executed}"
    assert res["node_statuses"]["a"] == "awaiting_gate", res


# ---------------------------------------------------------------- N02-F04
def test_n02f04_budget_pool_never_exceeds_parent(tmp_path):
    """Zehn Kinder duerfen den Elternpool nicht durch 2000er-Minima ueberschreiten."""
    from backend.role_budget_engine import allocate_task_budget_to_subagents

    db = str(tmp_path / "h4b_budget.db")
    subs = [{"id": f"s{i}", "agent_id": "agent-x"} for i in range(10)]
    plan = allocate_task_budget_to_subagents(
        "probe-parent", 10_000, subs, total_cost_limit_eur=1.25, db_path=db,
    )
    assert plan.get("status") != "blocked", plan
    child_sum = sum(a["token_budget"] for a in plan["allocations"])
    assert plan["orchestrator_reserve_tokens"] + child_sum <= 10_000, plan
    with sqlite3.connect(db) as conn:
        rows = conn.execute(
            "SELECT task_id, token_budget, cost_limit_eur FROM task_budget_allocations"
        ).fetchall()
    child_rows = [r for r in rows if r[0] != "probe-parent"]
    assert len(child_rows) == 10, rows
    assert sum(int(r[1]) for r in child_rows) <= 10_000 - plan["orchestrator_reserve_tokens"], rows
    reserve_eur = round(1.25 * 0.15, 4)
    assert sum(float(r[2]) for r in child_rows) + reserve_eur <= 1.25 + 1e-4, rows


# ---------------------------------------------------------------- N08-F01
def test_n08f01_synthesis_artifact_read_is_capped_and_offloaded(tmp_path, monkeypatch):
    """Fan-in liest Artefakte gekappt IM Worker-Thread, nicht whole-file im Loop."""
    import backend.consensus_gate as cg
    import archon.core.orchestration as orch

    art = tmp_path / "report.md"
    art.write_text("x" * 120_000, encoding="utf-8")
    reader_calls = []

    def _reader(path, cap):
        reader_calls.append((path, cap, threading.get_ident()))
        return "y" * min(cap, 120_000)

    monkeypatch.setattr(orch, "_read_artifact_capped", _reader, raising=True)

    class _Stop(Exception):
        pass

    seen = []

    def _validate(statements):
        seen.append(statements)
        raise _Stop()

    monkeypatch.setattr(cg, "validate_debate_statements", _validate)

    data = {
        "tasks": [
            {"id": "p", "title": "Projekt", "result_summary": ""},
            {"id": "c1", "parent_project_id": "p", "agent_id": "agent-c",
             "title": "AP", "artifact_path": str(art)},
        ]
    }

    class _Dispatcher:
        async def dispatch_to_omniroute_or_container(self, **kw):
            return {"content": ""}

    loop_ident = threading.get_ident()
    try:
        asyncio.run(orch._run_synthesis_cascade(
            "p", dispatcher=_Dispatcher(),
            load_mc=lambda: json.loads(json.dumps(data)),
            save_mc=lambda d: None, update_mc=lambda fn: None,
            ticker=lambda *a, **kw: None, get_profiles=lambda: [],
            paths={"OBSIDIAN_VAULT_DIR": str(tmp_path / "vault"),
                   "WORKSPACE_DIR": str(tmp_path / "ws")},
            folder_namer=lambda d: "projekt", build_dossier=None,
            create_decision=None, finalize_approval=lambda *a, **kw: None,
            tg_ping=lambda *a, **kw: None,
        ))
    except _Stop:
        pass

    assert reader_calls, "Fan-in hat den gekappten Artefakt-Reader nie aufgerufen"
    assert reader_calls[0][0] == str(art)
    assert reader_calls[0][1] == 64_000, reader_calls
    assert reader_calls[0][2] != loop_ident, f"Artefakt im Event-Loop gelesen: {reader_calls}"
    assert seen and seen[0][0]["artifact_path"] == str(art), seen


def test_n08f01_read_artifact_capped_hard_limit(tmp_path):
    """Der echte Reader liefert hoechstens die SSOT-Grenze, mit sichtbarem Marker."""
    from archon.core.orchestration import _read_artifact_capped
    from backend.handoff_desk import mark_truncated

    art = tmp_path / "big.md"
    art.write_text("A" * 200_000, encoding="utf-8")
    content = _read_artifact_capped(str(art), 64_000)
    assert len(content) == 64_000, len(content)
    marker = mark_truncated(content, 4000, artifact=str(art))
    assert str(art) in marker, marker[:400]


# ---------------------------------------------------------------- N13-F01
def test_n13f01_finalize_maps_cancelled_and_paused(monkeypatch):
    """cancelled bleibt cancelled; pausiertes Run schliesst die Trajectory NICHT."""
    import backend.dag_persistence as dp
    import backend.flightlog_backtester as fb
    import backend.trajectory_budget as tb

    class _Conn:
        def execute(self, *a, **kw):
            return self

        def fetchall(self):
            return []

        def commit(self):
            return None

    class _Ctx:
        def __enter__(self):
            return _Conn()

        def __exit__(self, *a):
            return False

    closed = []
    monkeypatch.setattr(dp, "_connect", lambda *a, **kw: _Ctx())
    monkeypatch.setattr(dp, "_ledger_tenant", lambda: "t-h4b")
    monkeypatch.setattr(fb, "record_flight_event", lambda *a, **kw: None)
    monkeypatch.setattr(fb, "mirror_flight_event_to_trace", lambda *a, **kw: None)
    monkeypatch.setattr(fb, "detect_silent_failures", lambda *a, **kw: {"flags": []})
    monkeypatch.setattr(tb, "record_tokens", lambda *a, **kw: {"allowed": True})
    monkeypatch.setattr(tb, "close_trajectory", lambda tid, state="completed", **kw: closed.append((tid, state)))

    dp._finalize_run_sync(None, "r-cancel", "wf", "cancelled", None, "traj-h4b", {})
    assert closed[-1] == ("traj-h4b", "cancelled"), closed

    before = len(closed)
    dp._finalize_run_sync(None, "r-pause", "wf", "paused", None, "traj-h4b", {})
    assert len(closed) == before, f"HITL-Pause wurde als Terminalstatus geschlossen: {closed}"

    dp._finalize_run_sync(None, "r-block", "wf", "blocked", "x", "traj-h4b", {})
    assert closed[-1] == ("traj-h4b", "blocked"), closed
    dp._finalize_run_sync(None, "r-fail", "wf", "failed", "x", "traj-h4b", {})
    assert closed[-1] == ("traj-h4b", "failed"), closed
    dp._finalize_run_sync(None, "r-done", "wf", "completed", None, "traj-h4b", {})
    assert closed[-1] == ("traj-h4b", "completed"), closed


# ---------------------------------------------------------------- N13-F02
def test_n13f02_cancelled_error_closes_trajectory(monkeypatch):
    """CancelledError darf keine aktive Zombie-Trajectory hinterlassen."""
    import backend.dag_run as dr
    import backend.trajectory_budget as tb

    async def _boom(*a, **kw):
        raise asyncio.CancelledError()

    closed = []
    audits = []
    monkeypatch.setattr(dr, "_run_workflow_dag_impl", _boom)
    monkeypatch.setattr(dr, "_persist_run_cancelled_sync", lambda *a, **kw: {"updated": True})
    monkeypatch.setattr(dr, "_persist_node_states_cancelled_sync", lambda *a, **kw: {})
    monkeypatch.setattr(tb, "close_trajectory",
                        lambda tid, state="completed", **kw: closed.append((tid, state)))
    monkeypatch.setattr(dr, "_recovery_audit", lambda name, payload: audits.append((name, payload)))

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(dr.run_workflow_dag(
            {"id": "wf-cancel", "root_ticket_id": "root-h4b", "nodes": []},
            run_id="run-h4b-cancel", db_path=None,
        ))
    assert closed and closed[0][1] == "cancelled", closed
    assert not audits, audits


def test_n13f02_client_trajectory_id_cannot_reset_caps(monkeypatch):
    """Eine clientgelieferte traj-* ID darf keine frische Trajectory minten."""
    import backend.cancellation as cancellation
    import backend.dag_run as dr
    import backend.trajectory_budget as tb

    class _Token:
        cancelled = False

        def check(self):
            return None

    class _Kernel:
        """Minimaler CAS-Claim fuer den Initiallauf (Soll: backend/dag_run.py:221-241)."""

        def claim(self, run_id, **kw):
            return {"claimed": True, "fencing_token": "fence-initial"}

    token = _Token()
    ensured = []
    dispatched = []

    async def _exec(node, upstream, **kw):
        dispatched.append(node["id"])
        return {"status": "success", "cost_usd": 0.0}

    async def _noop_async(*a, **kw):
        return None

    monkeypatch.setattr(cancellation, "get_token", lambda *a, **kw: token)
    monkeypatch.setattr(tb, "server_trajectory_id", lambda **kw: "traj-server-h4b")
    monkeypatch.setattr(tb, "normalize_trajectory_id", lambda *a, **kw: "traj-frisch")
    monkeypatch.setattr(tb, "ensure_trajectory",
                        lambda tid, *a, **kw: ensured.append(tid) or {"state": "active"})
    monkeypatch.setattr(tb, "inherit_replan_count", lambda *a, **kw: {"allowed": True, "replan_count": 0})
    monkeypatch.setattr("backend.dag_run_state._persist_run_status_sync", lambda *a, **kw: None)
    monkeypatch.setattr(dr, "_persist_node_state_sync", lambda *a, **kw: None)
    monkeypatch.setattr(dr, "_load_run_gate_state_sync", lambda *a, **kw: {"approvals": {}, "cached": {}})
    monkeypatch.setattr(dr, "_otel_start", _noop_async)
    monkeypatch.setattr(dr, "_otel_end", _noop_async)
    monkeypatch.setattr("backend.dag_node_run._otel_span", _noop_async)
    monkeypatch.setattr(dr, "_finalize_run_sync",
                        lambda *a, **kw: {"final_status": "completed", "cycle_error": None, "flight_flags": []})

    dag = {
        "id": "wf-mismatch", "root_ticket_id": "root-h4b",
        "trajectory_id": "traj-frisch", "max_budget_eur": 1,
        "nodes": [{"id": "a", "type": "agent", "tool": "llm"}],
    }
    res = asyncio.run(dr.run_workflow_dag(
        # Soll (backend/dag_run.py:70-74): ohne Fencing-Token ist es ein
        # Initiallauf — eine clientgelieferte traj-* ID darf nicht uebernommen werden.
        dag, executor_fn=_exec, run_id="run-h4b-mismatch", cancel_token=token,
        fencing_token="", kernel=_Kernel(), tenant_id="t-h4b",
    ))
    assert res["status"] == "failed", res
    assert res.get("failure_reason") == "TRAJECTORY_MISMATCH", res
    assert "traj-frisch" not in ensured, ensured
    assert dispatched == [], dispatched

    # Der exakte Serverwert bleibt zulaessig (kein Over-Reject).
    res2 = asyncio.run(dr.run_workflow_dag(
        {**dag, "trajectory_id": "traj-server-h4b"}, executor_fn=_exec,
        run_id="run-h4b-match", cancel_token=token,
        fencing_token="fence-h4b", kernel=object(), tenant_id="t-h4b",
    ))
    assert res2["status"] != "failed" or res2.get("failure_reason") != "TRAJECTORY_MISMATCH", res2


# ---------------------------------------------------------------- N15-F04
def test_n15f04_nomination_identity_comes_from_profile_ssot():
    """Kein hartcodiertes Sandy-Alias: Name/Rolle/Prompt aus labor_law_hr_governance."""
    import archon.core.orchestration as orch

    profiles = json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
    prof = next(p for p in profiles if p.get("id") == "labor_law_hr_governance")

    class _Dispatcher:
        def __init__(self):
            self.kwargs = None

        async def dispatch_to_omniroute_or_container(self, **kw):
            self.kwargs = kw
            return {"content": ""}

    dispatcher = _Dispatcher()
    ticks = []
    asyncio.run(orch._trigger_sandy_staffing_nomination(
        {"id": "p-h4b", "title": "Projekt", "result_summary": "Strategie"},
        [prof], dispatcher=dispatcher,
        load_mc=lambda: {"tasks": [{"id": "p-h4b", "title": "Projekt"}]},
        save_mc=lambda data: None, update_mc=lambda fn: None,
        ticker=lambda *a, **kw: ticks.append(a), get_profiles=lambda: [],
        paperclip_hire=lambda *a, **kw: None,
    ))
    kw = dispatcher.kwargs
    assert kw is not None, "Nominierung wurde nicht dispatcht"
    assert kw["agent_name"] == prof["person_name"], kw
    assert kw["role"] == prof["name"], kw
    assert kw["system_prompt"] == prof["system_prompt"], kw
    assert "Sandy Hooks" not in json.dumps(kw, ensure_ascii=False), kw
    assert not any("Sandy Hooks" in str(t) for t in ticks), ticks
