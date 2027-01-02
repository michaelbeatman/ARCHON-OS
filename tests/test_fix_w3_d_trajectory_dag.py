"""W3-D — Trajectory-SSOT, Repeat-Budget, DAG-Recovery, Budget-Fail-Closed.

ALLE Tests arbeiten ausschliesslich mit ``tmp_path``/expliziten DB-Pfaden.
Es wird NEVER gegen ``./data`` geschrieben (Produktiv-DBs sind tabu).
"""
from __future__ import annotations

import asyncio
import logging
import sqlite3
import time
import uuid
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


# ---------------------------------------------------------------------------
# D13-MED / F032: Depth-SSOT + kein Expand-Pfad
# ---------------------------------------------------------------------------

def test_depth_ssot_is_three_and_cannot_be_widened(tmp_path):
    from backend import trajectory_budget as tb

    assert tb.MAX_DELEGATION_DEPTH == 3
    assert tb.DEFAULT_MAX_HOPS == tb.MAX_DELEGATION_DEPTH
    assert tb.clamp_max_hops(50) == 3
    assert tb.clamp_max_hops(None) == 0

    db = str(tmp_path / "traj.db")
    first = tb.ensure_trajectory(max_hops=50, root_ticket_id="ssot-ticket", db_path=db)
    assert first["max_hops"] == 3
    second = tb.ensure_trajectory(max_hops=50, root_ticket_id="ssot-ticket", db_path=db)
    assert second["max_hops"] == 3  # ensure_trajectory verschaeft nur


def test_dag_validator_rejects_hops_above_ssot():
    from backend.workflow_dag_runner import validate_dag_def

    base = {"nodes": [{"id": "a"}], "max_budget_eur": 1.0}
    bad = validate_dag_def({**base, "max_hops": 50})
    assert bad["valid"] is False
    assert any("max_hops" in e and "3" in e for e in bad["errors"]), bad["errors"]
    good = validate_dag_def({**base, "max_hops": 3})
    assert good["valid"] is True, good["errors"]


def test_no_runtime_widener_left_in_dag_source(tmp_path, monkeypatch):
    import backend.trajectory_budget as tb
    from backend.dag_run import run_workflow_dag
    from backend.dag_run_state import _requested_max_hops

    traj_db = str(tmp_path / "traj.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: traj_db)
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)

    # Parser-Guard: unsinnig hohe Eingaben werden sofort auf die SSOT geklemmt.
    assert _requested_max_hops({"max_hops": 50}) == tb.MAX_DELEGATION_DEPTH
    assert _requested_max_hops({"max_hops": 2}) == 2
    assert _requested_max_hops({}) == 0

    async def _executor(node, upstream):
        return {"status": "success", "content": "ok"}

    # Ein bereits enger gesetzter Hop-Cap darf zur Laufzeit nicht wieder
    # erweitert werden (kein Expand-Pfad auf 50).
    rid = f"w3d-widen-{uuid.uuid4().hex[:8]}"
    tid = tb.stable_trajectory_id(rid)
    tb.ensure_trajectory(tid, rid, max_hops=2, db_path=traj_db)
    dag = {
        "id": "wf-widen",
        "root_ticket_id": rid,
        "max_budget_eur": 1.0,
        "max_hops": 3,
        "nodes": [{"id": "n1", "type": "agent"}],
        "edges": [],
    }
    result = asyncio.run(run_workflow_dag(
        dag, executor_fn=_executor, run_id=rid, db_path=str(tmp_path / "dag.db")
    ))
    assert result["status"] == "completed", result
    assert result["trajectory_id"] == tid
    row = tb.get_trajectory(tid, db_path=traj_db)
    assert row is not None
    assert row["max_hops"] == 2

    # Ein frischer Lauf mit max_hops=2 persistiert genau diesen Wert.
    rid2 = f"w3d-widen-fresh-{uuid.uuid4().hex[:8]}"
    fresh_dag = {**dag, "root_ticket_id": rid2, "max_hops": 2}
    fresh = asyncio.run(run_workflow_dag(
        fresh_dag, executor_fn=_executor, run_id=rid2, db_path=str(tmp_path / "dag2.db")
    ))
    assert fresh["status"] == "completed", fresh
    fresh_row = tb.get_trajectory(fresh["trajectory_id"], db_path=traj_db)
    assert fresh_row is not None
    assert fresh_row["max_hops"] == 2


# ---------------------------------------------------------------------------
# D13-MED: gezaehltes Repeat-Budget statt Präfix-Whitelist
# ---------------------------------------------------------------------------

def test_tool_call_is_visible_in_visited_set(tmp_path, monkeypatch):
    from backend import trajectory_budget as tb

    audits = []
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: audits.append(a))
    db = str(tmp_path / "traj.db")
    tid = tb.ensure_trajectory(root_ticket_id="tool-cycle", db_path=db)["trajectory_id"]
    first = tb.reserve_hop(tid, "agent_a", "dag_node_start", db_path=db)
    second = tb.reserve_hop(tid, "agent_a", "tool:search", db_path=db)
    assert first["allowed"] is True and second["allowed"] is True
    assert "agent_a::tool:search" in second["visited_agents"]

    # A -> tool -> A (echter Agentwechsel) bleibt sofort CYCLE_DETECTED.
    third = tb.reserve_hop(tid, "agent_a", "agent_switch", db_path=db)
    assert third["allowed"] is False and third["reason"] == "CYCLE_DETECTED"
    assert audits, "Cycle muss auditiert werden"


def test_repeat_budget_caps_llm_call_even_with_allow_repeat(tmp_path, monkeypatch):
    from backend import trajectory_budget as tb

    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    db = str(tmp_path / "traj.db")
    tid = tb.ensure_trajectory(root_ticket_id="repeat-cap", db_path=db)["trajectory_id"]
    tb.set_repeat_budget(tid, "agent-r", "llm_call:agent-r", 1, db_path=db)

    results = [
        tb.reserve_hop(tid, "agent-r", "llm_call:agent-r", allow_repeat=True, db_path=db)
        for _ in range(3)
    ]
    assert results[0]["allowed"] is True
    assert results[1]["allowed"] is True
    assert results[2]["allowed"] is False
    assert results[2]["reason"] == "CYCLE_DETECTED"
    assert results[2]["detail"] == "REPEAT_BUDGET_EXCEEDED"

    status = tb.repeat_budget_status(tid, "agent-r", "llm_call:agent-r", db_path=db)
    assert status["used"] == 1 and status["limit"] == 1


def test_retry_prefix_is_no_longer_a_blanket_exemption(tmp_path, monkeypatch):
    from backend import trajectory_budget as tb

    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    db = str(tmp_path / "traj.db")
    tid = tb.ensure_trajectory(root_ticket_id="retry-cap", db_path=db)["trajectory_id"]
    tb.set_repeat_budget(tid, "agent-r", "retry", 1, db_path=db)
    tb.reserve_hop(tid, "agent-r", "agent_switch", db_path=db)         # erster Besuch
    assert tb.reserve_hop(tid, "agent-r", "retry:1", db_path=db)["allowed"] is True
    blocked = tb.reserve_hop(tid, "agent-r", "retry:2", db_path=db)
    assert blocked["allowed"] is False and blocked["reason"] == "CYCLE_DETECTED"


# ---------------------------------------------------------------------------
# D07: Cancelled-Persistenz, Flightlog-Audit, Lease-Recovery
# ---------------------------------------------------------------------------

def test_cancelled_error_persists_status_through_threadpool(tmp_path, monkeypatch):
    import backend.workflow_dag_runner as dag

    db = str(tmp_path / "dag.db")
    with dag._connect(db) as conn:
        conn.execute(
            "INSERT INTO workflow_runs (run_id, workflow_id, status, created_at, updated_at) "
            "VALUES (?, ?, 'running', ?, ?)",
            ("run-cancel", "wf", time.time(), time.time()),
        )
        conn.commit()

    async def _boom(*args, **kwargs):
        raise asyncio.CancelledError()

    monkeypatch.setattr(dag, "_run_workflow_dag_impl", _boom)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(dag.run_workflow_dag({"nodes": []}, run_id="run-cancel", db_path=db))

    with dag._connect(db) as conn:
        status = conn.execute(
            "SELECT status FROM workflow_runs WHERE run_id = ?", ("run-cancel",)
        ).fetchone()[0]
    assert status == "cancelled"


def test_flightlog_audit_failure_is_escalated(tmp_path, monkeypatch):
    import importlib
    import sys
    import types

    import backend as backend_pkg

    # W3-C setzt ``sys.modules["backend.trajectory_budget"]`` auf None und
    # entfernt den Eintrag danach; im ``backend``-Paket bleibt ein veralteter
    # Attribut-Cache stehen. ``from backend import trajectory_budget`` liefert
    # dann ein ANDERES Modul als der Produktiv-Chokepoint
    # (``from backend.trajectory_budget import _audit``) — das monkeypatchte
    # Audit-Boom blieb dadurch unwirksam. Kanonisch ueber sys.modules holen
    # und das Paket-Attribut fuer die Testdauer angleichen; monkeypatch stellt
    # beides sauber wieder her. Assertion bleibt unveraendert.
    tb = sys.modules.get("backend.trajectory_budget")
    if not isinstance(tb, types.ModuleType):
        sys.modules.pop("backend.trajectory_budget", None)
        tb = importlib.import_module("backend.trajectory_budget")
    monkeypatch.setitem(sys.modules, "backend.trajectory_budget", tb)
    monkeypatch.setattr(backend_pkg, "trajectory_budget", tb, raising=False)

    fb = importlib.import_module("backend.flightlog_backtester")
    dag = importlib.import_module("backend.workflow_dag_runner")
    dp = importlib.import_module("backend.dag_persistence")

    monkeypatch.setattr(fb, "record_flight_event", lambda **kwargs: None)
    monkeypatch.setattr(fb, "mirror_flight_event_to_trace", lambda **kwargs: None)
    monkeypatch.setattr(fb, "detect_silent_failures", lambda *a, **k: {"flags": ["loop"]})
    monkeypatch.setattr(tb, "close_trajectory", lambda *a, **k: {})
    monkeypatch.setattr(tb, "record_tokens", lambda *a, **k: {"allowed": True})

    def _audit_boom(*args, **kwargs):
        raise RuntimeError("audit unavailable")

    monkeypatch.setattr(tb, "_audit", _audit_boom)
    escalations = []

    def escalation(action, payload):
        escalations.append(action)

    monkeypatch.setattr(dp, "_recovery_audit", escalation)
    monkeypatch.setattr(dag, "_recovery_audit", escalation)

    db = str(tmp_path / "dag.db")
    out = dag._finalize_run_sync(db, "run-flight", "wf", "completed", None, "traj-x", {})
    # Entscheidung 2d: Flightlog-Funde warnen sichtbar, stoppen den Lauf aber nicht.
    assert out["final_status"] == "completed"
    assert out["flight_flags"] == ["loop"]
    assert any("loop" in w for w in out["warnings"])
    # Der ausgefallene Audit-Eintrag muss weiterhin eskaliert werden ...
    assert "audit_write_failed" in escalations

    # ... und im strikten Audit-Modus den Abschluss hart abbrechen.
    monkeypatch.setenv("ARCHON_AUDIT_STRICT", "1")
    with pytest.raises(RuntimeError, match="ARCHON_AUDIT_STRICT"):
        dag._finalize_run_sync(db, "run-flight-strict", "wf", "completed", None, "traj-y", {})


def test_recover_orphaned_runs_terminates_expired_lease(tmp_path):
    import backend.workflow_dag_runner as dag

    kernel_db = str(tmp_path / "kernel.db")
    conn = sqlite3.connect(kernel_db)
    conn.execute(
        "CREATE TABLE durable_executions (run_id TEXT PRIMARY KEY, state TEXT, "
        "fencing_token TEXT, claim_expires REAL)"
    )
    conn.execute(
        "INSERT INTO durable_executions VALUES (?, ?, ?, ?)",
        ("orphan-1", "RUNNING", "old-token", time.time() - 10.0),
    )
    conn.commit()
    conn.close()

    class FakeKernel:
        def __init__(self):
            self.db_path = kernel_db
            self.transitions = []

        def claim(self, run_id, ttl_seconds=300, dag_fingerprint="", fencing_token=None):
            return {"claimed": True, "fencing_token": fencing_token or "fresh-token"}

        def transition(self, run_id, to_state, token, reason=""):
            self.transitions.append((run_id, to_state, reason))
            return {"status": "transitioned"}

    kernel = FakeKernel()
    out = dag.recover_orphaned_runs(
        db_path=str(tmp_path / "dag.db"), kernel=kernel, only_run_id="orphan-1",
    )
    assert out["scanned"] == 1
    assert out["recovered"][0]["run_id"] == "orphan-1"
    assert kernel.transitions == [("orphan-1", "FAILED", "lease_lost")]


def test_recovery_errors_are_not_swallowed_in_source(tmp_path, monkeypatch, caplog):
    import backend.dag_persistence as dp
    import backend.dag_resume as dag_resume
    import backend.dag_run as dag_run
    import backend.flightlog_backtester as fb
    import backend.trajectory_budget as tb

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "traj.db"))
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)

    async def _noop_executor(node, upstream):
        return {"status": "success", "content": "ok"}

    def _paused_run(db: str, rid: str):
        dag = {
            "id": "wf-w3d",
            "root_ticket_id": rid,
            "max_budget_eur": 1.0,
            "nodes": [{"id": "g", "type": "gate"}],
            "edges": [],
        }
        res = asyncio.run(dag_run.run_workflow_dag(
            dag, executor_fn=_noop_executor, run_id=rid, db_path=db
        ))
        assert res["status"] == "paused", res

    class _FailingKernel:
        def claim(self, run_id, ttl_seconds=300, dag_fingerprint="", fencing_token=None):
            return {"claimed": True, "fencing_token": fencing_token or "tok-w3d"}

        def transition(self, run_id, to_state, token, reason=""):
            raise RuntimeError("kernel transition down")

        def renew(self, *args, **kwargs):
            return True

    # Pausierte Runs fuer die Resume-Szenarien vorab anlegen, bevor der
    # Initiallauf fuer den Cancel-Test gepatcht wird.
    db1 = str(tmp_path / "resume-status.db")
    rid1 = f"w3d-status-{uuid.uuid4().hex[:8]}"
    _paused_run(db1, rid1)
    db2 = str(tmp_path / "resume-terminal.db")
    rid2 = f"w3d-terminal-{uuid.uuid4().hex[:8]}"
    _paused_run(db2, rid2)
    db3 = str(tmp_path / "resume-lease.db")
    rid3 = f"w3d-lease-{uuid.uuid4().hex[:8]}"
    _paused_run(db3, rid3)

    # 1. Cancel-Persistenzfehler wird auf ERROR geloggt und auditiert.
    async def _cancel_boom(*args, **kwargs):
        raise asyncio.CancelledError()

    def _persist_boom(*args, **kwargs):
        raise RuntimeError("ledger locked")

    cancel_audits: list[tuple[str, dict]] = []
    monkeypatch.setattr(dag_run, "_run_workflow_dag_impl", _cancel_boom)
    monkeypatch.setattr(dag_run, "_persist_run_cancelled_sync", _persist_boom)
    monkeypatch.setattr(
        dag_run, "_recovery_audit", lambda action, payload: cancel_audits.append((action, payload))
    )
    with caplog.at_level(logging.ERROR, logger="archon.workflow_dag"):
        with pytest.raises(asyncio.CancelledError):
            asyncio.run(dag_run.run_workflow_dag(
                {"nodes": []}, run_id="w3d-cancel-fail", db_path=str(tmp_path / "c.db")
            ))
    assert any(action == "cancel_status_persist_failed" for action, _ in cancel_audits)
    assert "Cancelled-Status nicht persistierbar" in caplog.text

    # 2. Fehlgeschlagene FAILED-Transition beim Resume wird nicht verschluckt.
    resume_audits: list[tuple[str, dict]] = []
    monkeypatch.setattr(dag_resume, "_kernel_for_run", lambda db_path=None: _FailingKernel())
    monkeypatch.setattr(
        dag_resume, "_recovery_audit", lambda action, payload: resume_audits.append((action, payload))
    )
    monkeypatch.setattr(
        "backend.content_machine.finalize_assets_for_workflow_run",
        lambda *a, **k: {"updated": 0},
    )

    async def _raise_run(**kwargs):
        raise RuntimeError("run exploded")

    monkeypatch.setattr(dag_resume, "run_workflow_dag", _raise_run)
    caplog.clear()
    with caplog.at_level(logging.ERROR, logger="archon.workflow_dag"):
        with pytest.raises(RuntimeError, match="run exploded"):
            asyncio.run(dag_resume.resume_workflow_run(
                rid1, executor_fn=_noop_executor, db_path=db1
            ))
    assert any(action == "status_transition_failed" for action, _ in resume_audits)
    assert "status_transition_failed" in caplog.text

    # 3. Fehlgeschlagene Terminal-Transition liefert sichtbares Result + Audit.
    async def _ok_run(**kwargs):
        await asyncio.sleep(0)
        return {"status": "completed", "run_id": kwargs.get("run_id"), "outputs": {}}

    monkeypatch.setattr(dag_resume, "run_workflow_dag", _ok_run)
    resume_audits.clear()
    caplog.clear()
    with caplog.at_level(logging.ERROR, logger="archon.workflow_dag"):
        result = asyncio.run(dag_resume.resume_workflow_run(
            rid2, gate_approvals={"g": True}, executor_fn=_noop_executor, db_path=db2
        ))
    assert result["kernel_state"] == "unpersisted"
    assert any("terminal_transition_failed" in item for item in result.get("failed_cancels", []))
    assert any(action == "terminal_transition_failed" for action, _ in resume_audits)
    assert "Durable-Kernel Transition fehlgeschlagen" in caplog.text

    # 4. Lease-Verlust, dessen Recovery keinen Run rettet, wird auditiert.
    async def _lose_lease(run_id, kernel, token, guard):
        guard.lost.set()
        await asyncio.sleep(60)

    monkeypatch.setattr(dag_resume, "_lease_heartbeat", _lose_lease)
    monkeypatch.setattr(
        dag_resume, "recover_orphaned_runs",
        lambda *args, **kwargs: {"scanned": 1, "recovered": [], "skipped": [{"run_id": rid3}]},
    )
    resume_audits.clear()
    result3 = asyncio.run(dag_resume.resume_workflow_run(
        rid3, executor_fn=_noop_executor, db_path=db3
    ))
    assert result3["status"] == "failed"
    assert result3["error"] == "lease_lost"
    assert any(action == "lease_lost_unrecovered" for action, _ in resume_audits)

    # 5. Flightlog-Flags-Auditfehler wird geloggt und auditiert (nicht verschluckt).
    monkeypatch.setattr(fb, "record_flight_event", lambda **kwargs: None)
    monkeypatch.setattr(fb, "mirror_flight_event_to_trace", lambda **kwargs: None)
    monkeypatch.setattr(fb, "detect_silent_failures", lambda *a, **k: {"flags": ["loop"]})

    def _audit_boom(*args, **kwargs):
        raise RuntimeError("audit unavailable")

    monkeypatch.setattr(tb, "_audit", _audit_boom)
    persist_audits: list[tuple[str, dict]] = []
    monkeypatch.setattr(
        dp, "_recovery_audit", lambda action, payload: persist_audits.append((action, payload))
    )
    caplog.clear()
    with caplog.at_level(logging.ERROR, logger="archon.workflow_dag"):
        out = dp._finalize_run_sync(
            str(tmp_path / "final.db"), "w3d-flight", "wf", "completed", None, "traj-x", {}
        )
    assert out["final_status"] == "completed"
    assert out["flight_flags"] == ["loop"]
    assert any("loop" in warning for warning in out["warnings"])
    assert any(action == "audit_write_failed" for action, _ in persist_audits)
    assert "flightlog_flags fehlgeschlagen" in caplog.text


# ---------------------------------------------------------------------------
# D07/F7: SSE-Broadcast-Fehler sichtbar (Log + Metrik)
# ---------------------------------------------------------------------------

def test_scheduler_broadcast_failure_is_logged_and_counted(tmp_path, monkeypatch, caplog):
    import archon.core.runtime as runtime
    import backend.workflow_scheduler as ws

    monkeypatch.setattr(ws, "SCHEDULES_DB_PATH", str(tmp_path / "sched.db"))
    monkeypatch.setattr(ws, "_EVENT_BUS_BROADCAST_FAILED", 0)
    telemetry = []
    monkeypatch.setattr(ws, "_enqueue_telemetry", lambda *a, **k: telemetry.append(a[0]))

    def _boom(*args, **kwargs):
        raise RuntimeError("sse bus down")

    monkeypatch.setattr(runtime, "broadcast_event", _boom)
    with caplog.at_level(logging.WARNING, logger="backend.workflow_scheduler"):
        out = ws.dispatch_workflow_event("manual", "test_event", title="t", tenant_id="default")
    assert out["event_id"]
    assert ws.event_bus_broadcast_failed_count() == 1
    assert "event_bus_broadcast_failed" in telemetry
    assert "SSE-Event-Broadcast" in caplog.text


# ---------------------------------------------------------------------------
# D13-MED: Task-Cap fail-closed in BudgetBank.reserve
# ---------------------------------------------------------------------------

def test_budget_reserve_fails_closed_without_task_allocation(tmp_path):
    from backend.role_budget_engine import BudgetBank

    db = str(tmp_path / "budget.db")
    bank = BudgetBank(db_path=db)
    denied = bank.reserve(
        "agent-x", task_id="unregistered-task", estimated_tokens=10, estimated_cost_eur=0.01,
    )
    assert denied["allowed"] is False
    assert denied["error_code"] == "TASK_BUDGET_NOT_REGISTERED"

    now = time.time()
    conn = sqlite3.connect(db)
    conn.execute(
        "INSERT INTO task_budget_allocations "
        "(task_id, agent_id, token_budget, tokens_used, cost_limit_eur, cost_used_eur, created_at, updated_at) "
        "VALUES (?, ?, ?, 0, ?, 0.0, ?, ?)",
        ("registered-task", "agent-x", 1000, 10.0, now, now),
    )
    conn.commit()
    conn.close()
    allowed = bank.reserve(
        "agent-x", task_id="registered-task", estimated_tokens=10, estimated_cost_eur=0.01,
    )
    assert allowed["allowed"] is True, allowed
