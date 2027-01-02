"""Re-Audit Etappe 11 — D13: Fan-out-Cap, Router-Hop, Replan-Setzer, Budget."""
from __future__ import annotations

from pathlib import Path

from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def test_d13_fanout_cap_wired_in_chat():
    src = bereich_text("archon/routers/chat.py")
    block = src.split("payloads, invalid_blocks = _parse_delegation_blocks(", 1)[1][:200]
    assert "fanout_cap=" in block
    assert "invalid_blocks.fanout_cap = cap" in src


def test_d13_router_hop_no_traj_prefix_gate():
    src = bereich_text("backend/agent_router.py")
    assert 'if str(task_id or "").startswith("traj-"):' not in src
    assert "normalize_trajectory_id(" in src
    assert "allow_repeat=True" in src
    assert "task_id=turn.mission_task_id or turn.session_id" in bereich_text("archon/routers/chat.py")


def test_d13_reserve_hop_allow_repeat(tmp_path):
    from backend.trajectory_budget import normalize_trajectory_id, reserve_hop
    db = str(tmp_path / "t.db")
    tid = normalize_trajectory_id(None, root_ticket_id="ticket-hops")
    for _ in range(2):
        assert reserve_hop(tid, "coder", "llm_call:coder", db_path=db, allow_repeat=True)["allowed"]
    # Ohne allow_repeat ist die Wiederholung desselben Agenten ein Zyklus.
    assert reserve_hop(tid, "coder", "llm_call:coder", db_path=db)["reason"] == "CYCLE_DETECTED"


def test_d13_no_budget_minting():
    src = (ROOT / "archon" / "core" / "orchestration.py").read_text(encoding="utf-8")
    assert "* 60000" not in src
    assert '* 0.08' not in src
    assert "kein Budget-Minting" in src


def test_d13_max_hops_from_ticket_metadata(tmp_path, monkeypatch):
    import asyncio
    import uuid

    import backend.trajectory_budget as tb
    from backend.dag_run import run_workflow_dag
    from backend.dag_run_state import _requested_max_hops

    traj_db = str(tmp_path / "traj.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: traj_db)
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)

    # max_hops / trajectory_max_hops aus den Ticket-Metadaten werden auf die
    # SSOT geklemmt; ein zu hoher Wert wird nie durchgereicht.
    assert _requested_max_hops({"max_hops": 2}) == 2
    assert _requested_max_hops({"trajectory_max_hops": 2}) == 2
    assert _requested_max_hops({"max_hops": 50}) == tb.MAX_DELEGATION_DEPTH
    assert _requested_max_hops({}) == 0

    async def _executor(node, upstream):
        return {"status": "success", "content": "ok"}

    rid = f"d13-hops-{uuid.uuid4().hex[:8]}"
    dag = {
        "id": "wf-hops",
        "root_ticket_id": rid,
        "max_budget_eur": 1.0,
        "max_hops": 2,
        "nodes": [{"id": "n1", "type": "agent"}],
        "edges": [],
    }
    result = asyncio.run(run_workflow_dag(
        dag, executor_fn=_executor, run_id=rid, db_path=str(tmp_path / "dag.db")
    ))
    assert result["status"] == "completed", result
    row = tb.get_trajectory(result["trajectory_id"], db_path=traj_db)
    assert row is not None
    assert row["max_hops"] == 2
    assert row["max_hops"] <= tb.MAX_DELEGATION_DEPTH

    # Ein Wert oberhalb der SSOT ist ein harter Planfehler.
    rid2 = f"d13-hops-bad-{uuid.uuid4().hex[:8]}"
    bad = asyncio.run(run_workflow_dag(
        {**dag, "root_ticket_id": rid2, "max_hops": 50},
        executor_fn=_executor,
        run_id=rid2,
        db_path=str(tmp_path / "dag2.db"),
    ))
    assert bad["status"] == "failed"
    assert any(
        "max_hops" in error and "3" in error
        for error in bad.get("validation_errors", [])
    )


def test_d13_replan_endpoint_wired():
    src = (ROOT / "archon" / "routers" / "execution.py").read_text(encoding="utf-8")
    assert '@router.post("/api/execution/dag/replan")' in src
    assert "request_dag_replan(" in src
