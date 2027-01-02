"""Regressionstests: Cancel-Token-Kette Mission Control → Dispatch → DAG → Boardroom."""
from __future__ import annotations

import asyncio
import sqlite3
import sys
import uuid
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def _src(rel: str) -> str:
    return (REPO_ROOT / rel).read_text(encoding="utf-8")


def test_p2_boardroom_disconnect_cancels_dispatch():
    src = _src("archon/routers/boardroom.py")
    assert "from backend.cancellation import clear_scope, get_child_token" in src
    assert 'get_child_token("boardroom", f"boardroom:' in src
    assert "cancel_token=cancel_token" in src
    assert 'cancel_token.cancel("client_disconnect")' in src
    assert "clear_scope(cancel_token.scope)" in src


def test_p2_mission_control_cancel_endpoint_and_children():
    src = _src("archon/routers/mission_control.py")
    assert 'from backend.cancellation import cancel_scope, get_child_token, get_token' in src
    assert '@router.post("/api/mission-control/tasks/{task_id}/cancel")' in src
    assert 'cancel_scope(f"task:{task_id}", why)' in src
    assert 'get_child_token(f"task:{req.task_id}", f"dispatch:{req.task_id}")' in src
    assert 'get_child_token(f"task:{req.task_id}", f"run:{req.task_id}")' in src
    assert 'broadcast_event("task_cancelled"' in src


def test_p2_dag_runner_honours_cancel_token(tmp_path, monkeypatch):
    import threading

    import backend.dag_run as dag_run
    from backend import trajectory_budget as tb
    from backend.cancellation import CancelToken, get_token, reset_scope

    run_workflow_dag = dag_run.run_workflow_dag

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "traj.db"))
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)

    # 1. Explizit uebergebener, bereits abgebrochener Token: kein Dispatch,
    #    CancelledError und persistierter Status 'cancelled'.
    rid1 = f"p2-cancel-explicit-{uuid.uuid4().hex[:8]}"
    token = CancelToken(f"run:{rid1}")
    token.cancel("operator")
    db1 = str(tmp_path / "cancel1.db")
    ran1: list[str] = []

    async def _executor1(node, upstream):
        ran1.append(node["id"])
        return {"status": "success", "content": "ok"}

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(run_workflow_dag(
            {
                "id": "wf-cancel",
                "root_ticket_id": rid1,
                "max_budget_eur": 1.0,
                "nodes": [{"id": "n1", "type": "agent"}],
                "edges": [],
            },
            executor_fn=_executor1,
            run_id=rid1,
            db_path=db1,
            cancel_token=token,
        ))
    assert ran1 == []
    with sqlite3.connect(db1) as conn:
        status1 = conn.execute(
            "SELECT status FROM workflow_runs WHERE run_id = ?", (rid1,)
        ).fetchone()[0]
    assert status1 == "cancelled"

    # 2. Zentraler Run-Token (run:<rid>): waehrend ein Node laeuft abgebrochen,
    #    werden laufende Nodes gecancelt und der Run terminal persistiert.
    rid2 = f"p2-cancel-run-{uuid.uuid4().hex[:8]}"
    scope = f"run:{rid2}"
    token2 = get_token(scope)
    assert token2 is not None
    db2 = str(tmp_path / "cancel2.db")
    from backend.dag_persistence import _connect

    with _connect(db2):
        pass
    # Zwei parallele Node-Threads schreiben in dieselbe SQLite-Datei; auf
    # Windows serialisiert der Test die Ledger-Writes (echte Helper bleiben aktiv).
    ledger_lock = threading.Lock()
    original_persist_node = dag_run._persist_node_state_sync

    def _locked_persist_node(*args, **kwargs):
        with ledger_lock:
            return original_persist_node(*args, **kwargs)

    monkeypatch.setattr(dag_run, "_persist_node_state_sync", _locked_persist_node)
    ran2: list[str] = []
    slow_cancelled: list[str] = []

    async def _executor2(node, upstream):
        ran2.append(node["id"])
        if node["id"] == "fast":
            await asyncio.sleep(0.1)
            token2.cancel("operator")
            return {"status": "success", "content": "ok"}
        try:
            await asyncio.sleep(0.5)
        except asyncio.CancelledError:
            slow_cancelled.append(node["id"])
            raise
        return {"status": "success", "content": "ok"}

    dag2 = {
        "id": "wf-cancel-run",
        "root_ticket_id": rid2,
        "max_budget_eur": 1.0,
        "max_concurrent_tasks": 2,
        "nodes": [
            {"id": "fast", "type": "agent"},
            {"id": "slow", "type": "agent"},
        ],
        "edges": [],
    }
    try:
        with pytest.raises(asyncio.CancelledError):
            asyncio.run(asyncio.wait_for(
                run_workflow_dag(
                    dag2, executor_fn=_executor2, run_id=rid2, db_path=db2
                ),
                timeout=5.0,
            ))
    finally:
        reset_scope(scope)

    assert "fast" in ran2
    assert "slow" in ran2
    assert "slow" in slow_cancelled
    with sqlite3.connect(db2) as conn:
        status2 = conn.execute(
            "SELECT status FROM workflow_runs WHERE run_id = ?", (rid2,)
        ).fetchone()[0]
        slow_status = conn.execute(
            "SELECT status FROM workflow_node_states WHERE run_id = ? AND node_id = 'slow'",
            (rid2,),
        ).fetchone()[0]
    assert status2 == "cancelled"
    assert slow_status == "cancelled"


def test_p2_dispatch_checks_cancel_token_before_llm_call():
    src = _src("archon/core/orchestration.py")
    assert '_get_cancel_token(f"dispatch:{task_id}")' in src
    assert "# Echter LLM-Dispatch — vorher Cancel-Token pruefen." in src
    assert "cancel_token.check()" in src
