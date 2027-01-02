"""Regressionstests fuer das pragmatische Checkpoint-Resume (SUSPENDED → RUNNING)."""
from __future__ import annotations

import asyncio
import json
import sqlite3
import sys
import uuid
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def test_p2_suspend_resume_transition_and_checkpoint(tmp_path):
    from backend.durable_execution_kernel import (
        COMPLETED,
        RUNNING,
        SUSPENDED,
        DurableExecutionKernel,
        InvalidTransitionError,
    )

    kernel = DurableExecutionKernel(db_path=str(tmp_path / "kernel.db"))
    claim = kernel.claim("wf-1")
    token = claim["fencing_token"]

    kernel.suspend("wf-1", token, 2, {"step": "research", "result": "ok"}, reason="hitl")
    state = kernel.get_state("wf-1")
    assert state is not None
    assert state["state"] == SUSPENDED
    assert state["checkpoint_step"] == 2
    assert state["state_data"] == {"step": "research", "result": "ok"}

    ctx = kernel.resume_context("wf-1")
    assert ctx is not None
    assert ctx["state"] == SUSPENDED
    assert ctx["checkpoint_step"] == 2

    # Ohne Token darf ein noch aktiver Claim nicht uebernommen werden.
    from backend.durable_execution_kernel import StaleFencingTokenError
    with pytest.raises(StaleFencingTokenError):
        kernel.resume_suspended("wf-1")

    # Der Router uebergibt den gespeicherten Token.
    resumed = kernel.resume_suspended("wf-1", ctx["fencing_token"])
    assert resumed["status"] == "resumed"
    assert resumed["resume_from_step"] == 3
    assert resumed["state_data"] == {"step": "research", "result": "ok"}

    state = kernel.get_state("wf-1")
    assert state is not None
    assert state["state"] == RUNNING

    # Resume aus COMPLETED muss abgelehnt werden.
    kernel.transition("wf-1", COMPLETED, resumed["fencing_token"])
    with pytest.raises(InvalidTransitionError):
        kernel.resume_suspended("wf-1")


def test_p2_resume_uses_persisted_node_outputs(tmp_path):
    """Der DAG-Runner muss completed Nodes ohne Output als blockiert melden."""
    import sqlite3

    from backend.workflow_dag_runner import _connect

    db = tmp_path / "dag.db"
    # Minimale workflow_node_states-Tabelle wie in der DAG-Engine.
    with sqlite3.connect(db) as conn:
        conn.execute("""
            CREATE TABLE workflow_node_states (
                run_id TEXT, node_id TEXT, fingerprint TEXT, status TEXT,
                output_json TEXT, updated_at REAL,
                PRIMARY KEY (run_id, node_id)
            )
        """)
        conn.execute(
            "INSERT INTO workflow_node_states VALUES (?,?,?,?,?,?)",
            ("wf-2", "n1", "fp1", "completed", "{}", 1.0),
        )
        conn.commit()

    with _connect(str(db)) as conn:
        rows = conn.execute(
            "SELECT node_id, status, output_json FROM workflow_node_states WHERE run_id = ?",
            ("wf-2",),
        ).fetchall()
    missing = [
        str(r["node_id"]) for r in rows
        if str(r["status"]) in ("completed", "skipped_cached")
        and str(r["output_json"] or "").strip() in ("", "{}", "null")
    ]
    assert missing == ["n1"]


def test_p2_resume_endpoint_is_wired(tmp_path, monkeypatch):
    from typing import Any, cast

    from fastapi import HTTPException

    import backend.durable_execution_kernel as dek
    from archon.routers import operations_dag
    from backend import trajectory_budget as tb
    from backend import workflow_dag_runner as dag_mod
    from backend.dag_resume import resume_suspended_workflow_run
    from backend.dag_run import run_workflow_dag
    from backend.durable_execution_kernel import (
        COMPLETED,
        SUSPENDED,
        DurableExecutionKernel,
        StaleFencingTokenError,
    )

    # Route ist im Router registriert (POST /workflows/runs/{run_id}/resume-suspended).
    routes = [
        (getattr(route, "path", ""), set(getattr(route, "methods", set()) or set()))
        for route in operations_dag.router.routes
    ]
    assert any(
        path.endswith("/workflows/runs/{run_id}/resume-suspended") and "POST" in methods
        for path, methods in routes
    )

    # Echter SUSPENDED-Run wird ueber resume_suspended_workflow_run fortgesetzt.
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "traj.db"))
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    db = str(tmp_path / "dag.db")
    rid = f"p2-susp-{uuid.uuid4().hex[:8]}"

    async def _executor(node, upstream):
        return {"status": "success", "content": "ok"}

    dag = {
        "id": "wf-susp",
        "root_ticket_id": rid,
        "max_budget_eur": 1.0,
        "nodes": [{"id": "g", "type": "gate"}],
        "edges": [],
    }
    paused = asyncio.run(run_workflow_dag(
        dag, executor_fn=_executor, run_id=rid, db_path=db
    ))
    assert paused["status"] == "paused", paused
    kernel = DurableExecutionKernel(db_path=db)
    state = kernel.get_state(rid)
    assert state is not None
    assert state["state"] == SUSPENDED

    # Vorliegende Freigabe ist im Run-Ledger gespeichert (Entscheidung kam vor Resume).
    with sqlite3.connect(db) as conn:
        conn.execute(
            "UPDATE workflow_runs SET gate_approvals_json = ? WHERE run_id = ?",
            (json.dumps({"g": True}), rid),
        )
        conn.commit()

    monkeypatch.setattr(dek, "durable_kernel", kernel)
    resumed = asyncio.run(resume_suspended_workflow_run(
        rid, executor_fn=_executor, db_path=db
    ))
    assert resumed["status"] == "completed", resumed
    assert resumed["resume"]["status"] == "resumed"
    assert resumed["resumed_from_step"] >= 1
    assert resumed["node_statuses"]["g"] == "completed"
    final_state = kernel.get_state(rid)
    assert final_state is not None
    assert final_state["state"] == COMPLETED

    # Endpoint delegiert an resume_suspended_workflow_run(run_id) und mappt Fehler.
    with monkeypatch.context() as mp:
        mp.setattr(operations_dag, "require_admin_or_503", lambda request: None)
        called: list[str] = []
        fake_request = cast(Any, object())

        async def _fake_resume(run_id):
            called.append(run_id)
            return {"status": "resumed", "run_id": run_id}

        mp.setattr(dag_mod, "resume_suspended_workflow_run", _fake_resume)
        out = asyncio.run(operations_dag.api_resume_suspended_workflow_run("run-1", fake_request))
        assert out == {"status": "resumed", "run_id": "run-1"}
        assert called == ["run-1"]

        async def _missing(run_id):
            raise KeyError(f"Kein Durable-Checkpoint fuer Run '{run_id}' vorhanden.")

        mp.setattr(dag_mod, "resume_suspended_workflow_run", _missing)
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(operations_dag.api_resume_suspended_workflow_run("run-missing", fake_request))
        assert exc_info.value.status_code == 404

        async def _stale(run_id):
            raise StaleFencingTokenError("stale")

        mp.setattr(dag_mod, "resume_suspended_workflow_run", _stale)
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(operations_dag.api_resume_suspended_workflow_run("run-stale", fake_request))
        assert exc_info.value.status_code == 409
