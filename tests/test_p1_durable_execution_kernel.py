"""Regressionstests fuer den Durable Execution Kernel."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def test_kernel_cas_claim_and_fencing(tmp_path):
    from backend.durable_execution_kernel import (
        COMPLETED,
        PENDING,
        DurableExecutionKernel,
        InvalidTransitionError,
        StaleFencingTokenError,
    )

    kernel = DurableExecutionKernel(db_path=str(tmp_path / "durable.db"))
    claim = kernel.claim("run-1", ttl_seconds=300, dag_fingerprint="{}")
    assert claim["claimed"] is True
    token = claim["fencing_token"]

    # Ein zweiter Worker darf denselben Run nicht gleichzeitig claimen.
    assert kernel.claim("run-1")["claimed"] is False

    # Ungueltige Transition (RUNNING -> PENDING) wird hart abgelehnt.
    with pytest.raises(InvalidTransitionError):
        kernel.transition("run-1", PENDING, token)

    # Veralteter Token darf nichts schreiben.
    with pytest.raises(StaleFencingTokenError):
        kernel.append_command("run-1", "node_done", {"n": 1}, "stale-token")
    with pytest.raises(StaleFencingTokenError):
        kernel.transition("run-1", COMPLETED, "stale-token")

    # Command-Log + Checkpoint + gueltige Transition.
    kernel.append_command("run-1", "node_started", {"node": "n1"}, token)
    kernel.checkpoint("run-1", 1, {"result": "ok"}, token)
    assert kernel.transition("run-1", COMPLETED, token)["to"] == COMPLETED

    state = kernel.get_state("run-1")
    assert state is not None
    assert state["state"] == COMPLETED
    assert state["state_data"] == {"result": "ok"}
    assert state["checkpoint_step"] == 1

    commands = kernel.command_log("run-1")
    types = [c["command_type"] for c in commands]
    assert "node_started" in types
    assert "checkpoint" in types
    assert "state_transition" in types
    assert [c["seq"] for c in commands] == sorted(c["seq"] for c in commands)


def test_kernel_renew_and_lease_expiry(tmp_path):
    from backend.durable_execution_kernel import RUNNING, DurableExecutionKernel

    kernel = DurableExecutionKernel(db_path=str(tmp_path / "lease.db"))
    claim = kernel.claim("run-2", ttl_seconds=30)
    token = claim["fencing_token"]
    assert kernel.renew("run-2", token, ttl_seconds=300) is True

    state = kernel.get_state("run-2")
    assert state is not None
    assert state["state"] == RUNNING
    assert state["claim_expires"] > claim["expires_at"]


def test_resume_wires_durable_kernel(tmp_path, monkeypatch):
    import asyncio
    import uuid

    import backend.durable_execution_kernel as dek
    from backend import trajectory_budget as tb
    from backend.dag_persistence import _kernel_for_run
    from backend.dag_resume import resume_workflow_run
    from backend.dag_run import run_workflow_dag
    from backend.durable_execution_kernel import (
        COMPLETED,
        SUSPENDED,
        DurableExecutionKernel,
    )

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "traj.db"))
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)

    # Ohne db_path bindet _kernel_for_run den globalen durable_kernel-Singleton.
    fake_global = DurableExecutionKernel(db_path=str(tmp_path / "global.db"))
    monkeypatch.setattr(dek, "durable_kernel", fake_global)
    assert _kernel_for_run(None) is fake_global

    db = str(tmp_path / "dag.db")
    rid = f"p1-kernel-{uuid.uuid4().hex[:8]}"

    async def _executor(node, upstream):
        return {"status": "success", "content": "ok"}

    dag = {
        "id": "wf-kernel",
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

    resumed = asyncio.run(resume_workflow_run(
        rid, gate_approvals={"g": True}, executor_fn=_executor, db_path=db
    ))
    assert resumed["status"] == "completed", resumed
    final = kernel.get_state(rid)
    assert final is not None
    assert final["state"] == COMPLETED
    transitions = [
        entry["payload"]
        for entry in kernel.command_log(rid)
        if entry.get("command_type") == "state_transition"
    ]
    assert any(t.get("to") == COMPLETED for t in transitions)

    # Ein zweiter Resume auf dem terminalen Run wird vom CAS-Claim abgelehnt.
    again = asyncio.run(resume_workflow_run(
        rid, gate_approvals={"g": True}, executor_fn=_executor, db_path=db
    ))
    assert again["status"] == "skipped"
    assert again["reason"] == "durable_claim_not_acquired"
