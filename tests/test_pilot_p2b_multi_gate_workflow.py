"""Arbeitspaket 2, Teil B: Mehrere Haltepunkte in einem Workflow.

Prueft:
1. Ein Workflow mit 4 gate-Knoten und simuliertem Executor laeuft ueber alle
   vier Freigaben hinweg sauber bis ``completed`` ohne am 3. Haltepunkt durch
   ``SILENT_FAILURE: tool_loop:dag_run_complete`` blockiert zu werden.
2. Jeder Arbeitsschritt wird ueber alle Freigaben hinweg genau einmal ausgefuehrt.
3. Echte Werkzeugschleifen (args_hash-Streak, Frequenz, Zyklus) werden weiter erkannt.
"""
from __future__ import annotations

import asyncio
from collections import Counter

import pytest


def _four_gate_dag():
    return {
        "id": "pilot_four_gates",
        "name": "Four Gate Pilot DAG",
        "max_budget_eur": 2.0,
        "nodes": [
            {"id": "g1", "type": "gate", "label": "Plan freigeben"},
            {"id": "work1", "type": "research", "agent_id": "research_scout", "prompt": "Recherchiere"},
            {"id": "work2", "type": "agent", "agent_id": "video_script_architect", "prompt": "Schreibe Skript"},
            {"id": "g2", "type": "gate", "label": "Skript freigeben"},
            {"id": "g3", "type": "gate", "label": "Material liegt bereit"},
            {"id": "work3", "type": "agent", "agent_id": "content_repurposing_specialist", "prompt": "Erstelle Paket"},
            {"id": "g4", "type": "gate", "label": "Endabnahme"},
        ],
        "edges": [
            {"from": "g1", "to": "work1"},
            {"from": "work1", "to": "work2"},
            {"from": "work2", "to": "g2"},
            {"from": "g2", "to": "g3"},
            {"from": "g3", "to": "work3"},
            {"from": "work3", "to": "g4"},
        ],
    }


def test_four_gate_workflow_completes_without_false_tool_loop_and_runs_work_once(tmp_path, monkeypatch):
    """4 Gate-Knoten duerfen kein tool_loop:dag_run_complete ausloesen; jeder Arbeitsschritt laeuft genau 1x."""
    import backend.dag_persistence as dp
    import backend.dag_resume as dres
    import backend.dag_run as dr
    import backend.durable_execution_kernel as dek
    import backend.flightlog_backtester as fb
    import backend.trajectory_budget as tb

    wf_db = str(tmp_path / "workflows.db")
    fl_db = str(tmp_path / "flightlog.db")
    tb_db = str(tmp_path / "trajectory.db")
    dk_db = str(tmp_path / "durable.db")

    monkeypatch.setattr(fb, "DEFAULT_DB_PATH", fl_db)
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db_path or tb_db)
    monkeypatch.setattr(dp, "_kernel_for_run", lambda db_path=None: dek.DurableExecutionKernel(db_path=dk_db))
    monkeypatch.setattr(dres, "_kernel_for_run", lambda db_path=None: dek.DurableExecutionKernel(db_path=dk_db))
    monkeypatch.setattr(dr, "_update_kanban_task_status", lambda *a, **kw: None)
    monkeypatch.setattr(dr, "_register_hitl_gate_decision", lambda *a, **kw: f"dec-{a[2]['id']}")

    call_counts: Counter[str] = Counter()

    async def _sim_executor(node, upstream, **kw):
        nid = str(node["id"])
        call_counts[nid] += 1
        return {
            "status": "success",
            "content": f"Ergebnis fuer {nid}",
            "cost_usd": 0.01,
            "input_tokens": 50,
            "output_tokens": 50,
        }

    async def _run_all():
        dag = _four_gate_dag()
        # Start -> haelt an g1
        r1 = await dr.run_workflow_dag(dag, executor_fn=_sim_executor, run_id="run-four-gates", db_path=wf_db)
        assert r1["status"] == "paused", r1
        assert r1["node_statuses"]["g1"] == "awaiting_gate", r1

        # Freigabe g1 -> fuehrt work1 + work2 aus, haelt an g2
        r2 = await dres.resume_workflow_run("run-four-gates", gate_approvals={"g1": True}, executor_fn=_sim_executor, db_path=wf_db)
        assert r2["status"] == "paused", r2
        assert r2["node_statuses"]["work1"] == "completed", r2
        assert r2["node_statuses"]["work2"] == "completed", r2
        assert r2["node_statuses"]["g2"] == "awaiting_gate", r2

        # Freigabe g2 -> haelt an g3 (3. Pause!)
        r3 = await dres.resume_workflow_run("run-four-gates", gate_approvals={"g2": True}, executor_fn=_sim_executor, db_path=wf_db)
        assert r3["status"] == "paused", f"3. Haltepunkt fehlgeschlagen: {r3}"
        assert r3["node_statuses"]["g3"] == "awaiting_gate", r3

        # Freigabe g3 -> fuehrt work3 aus, haelt an g4 (4. Pause!)
        r4 = await dres.resume_workflow_run("run-four-gates", gate_approvals={"g3": True}, executor_fn=_sim_executor, db_path=wf_db)
        assert r4["status"] == "paused", f"4. Haltepunkt fehlgeschlagen: {r4}"
        assert r4["node_statuses"]["work3"] == "completed", r4
        assert r4["node_statuses"]["g4"] == "awaiting_gate", r4

        # Freigabe g4 -> completed
        r5 = await dres.resume_workflow_run("run-four-gates", gate_approvals={"g4": True}, executor_fn=_sim_executor, db_path=wf_db)
        assert r5["status"] == "completed", f"Abschluss fehlgeschlagen: {r5}"
        assert r5["node_statuses"]["g4"] == "completed", r5

    asyncio.run(_run_all())

    assert dict(call_counts) == {"work1": 1, "work2": 1, "work3": 1}, f"Mehrfachausfuehrung erkannt: {dict(call_counts)}"


def test_real_tool_loops_are_still_detected(tmp_path):
    """Echte Werkzeugschleifen werden weiterhin zuverlaessig erkannt, waehrend dag_run_complete ignoriert wird."""
    from backend.flightlog_backtester import detect_silent_failures, record_flight_event

    fl_db = str(tmp_path / "flightlog_real_loops.db")

    # 1. Nur dag_run_complete (4x) -> KEIN tool_loop
    for i in range(4):
        record_flight_event(
            run_id="run-gates-only",
            agent_id="workflow_engine",
            tool_name="dag_run_complete",
            args={"status": "paused", "step": i},
            tool_ok=True,
            db_path=fl_db,
        )
    res_gates = detect_silent_failures("run-gates-only", final_status="paused", db_path=fl_db)
    assert not any("tool_loop" in f for f in res_gates["flags"]), res_gates

    # 2. Echter args_hash-Streak (3x gleiches Tool + gleiche Args) -> erkannt
    for _ in range(3):
        record_flight_event(
            run_id="run-streak",
            agent_id="research_scout",
            tool_name="web_search",
            args={"q": "winter rezepte"},
            tool_ok=True,
            db_path=fl_db,
        )
    res_streak = detect_silent_failures("run-streak", final_status="success", db_path=fl_db)
    assert any(f.startswith("tool_loop:web_search") for f in res_streak["flags"]), res_streak

    # 3. Zyklische Schleife (A->x->B->y->A->x->B->y) -> erkannt
    for _ in range(2):
        record_flight_event(run_id="run-cycle", agent_id="agent_a", tool_name="read_file", args={"p": "1"}, tool_ok=True, db_path=fl_db)
        record_flight_event(run_id="run-cycle", agent_id="agent_b", tool_name="write_file", args={"p": "2"}, tool_ok=True, db_path=fl_db)
    res_cycle = detect_silent_failures("run-cycle", final_status="success", db_path=fl_db)
    assert any("tool_loop:cycle:" in f for f in res_cycle["flags"]), res_cycle
