"""Re-Audit Etappe MED-2/C — Orchestrierung, Konsens, Handoff, Trajectory.

Deckt die verbleibenden MED-Funde aus domain_02/11/12/13/14 in den Dateien
ab, die diesem Agenten gehoeren. Kein Replay, keine Migration.
"""
from __future__ import annotations

import asyncio
import sys
import uuid
from pathlib import Path

from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# --- D11: extra="forbid" ist fuer Dict-Eingaben echt -------------------------

def test_debate_statement_forbid_rejects_shadow_field():
    from backend.consensus_gate import validate_debate_statements

    ok = validate_debate_statements([
        {
            "type": "agent_response", "round": 1, "agent_id": "senior_coder",
            "agent_name": "Coder", "role": "Expert", "content": "KONSENS_ERREICHT",
        }
    ])
    assert len(ok) == 1 and not ok[0].policy_violation

    shadowed = validate_debate_statements([
        {"agent_id": "senior_coder", "content": "ZUSTIMME", "shadow_field": "x"}
    ])
    assert len(shadowed) == 1
    assert shadowed[0].policy_violation is True


def test_policy_veto_uses_structured_guardrail_result():
    from backend.consensus_gate import resolve_debate_consensus

    result = resolve_debate_consensus([
        {"agent_id": "senior_coder", "content": "ZUSTIMME", "guardrail_violation": True}
    ])
    assert result["verdict"] == "NO_CONSENSUS_POLICY_VIOLATION"
    assert result["consensus_reached"] is False


def test_missing_critique_is_not_fabricated(monkeypatch):
    import core_dispatcher
    from backend.consensus_gate import review_task_output

    async def _fake_dispatch(**kwargs):
        # Gueltiges JSON, aber ohne das Pflichtfeld `critique`.
        return {"content": '{"approved": true, "score": 9, "verdict": "APPROVED"}'}

    monkeypatch.setattr(
        core_dispatcher, "dispatch_to_omniroute_or_container", _fake_dispatch
    )
    out = asyncio.run(review_task_output("t-critique", "Test", "output"))
    assert out["approved"] is False
    assert out["evaluation_failed"] is True
    assert "keine gravierenden" not in out["critique"].lower()


# --- D11: reply_to-Kette aus SQLite, Korrelation aus Trace -------------------

def test_handoff_reply_to_lookup_uses_sqlite(tmp_path):
    from backend.handoff_desk import HandoffDesk

    desk = HandoffDesk(db_path=str(tmp_path / "handoff.db"))
    first = desk.create_handoff("parent-task", "a", "b", {"result": "x"}, "K", trace_id="tr")
    second = desk.create_handoff("parent-task", "b", "c", {"result": "y"}, "K", trace_id="tr")
    assert desk.latest_handoff_id_for_task("parent-task") == second["handoff_id"]
    assert first["handoff_id"] != second["handoff_id"]
    assert desk.latest_handoff_id_for_task("") == ""
    assert desk.latest_handoff_id_for_task("unknown") == ""


def test_delegation_has_no_ram_handoff_dict_and_no_removed_profile():
    src = bereich_text("archon/core/delegation.py")
    assert "_HANDOFF_IDS_BY_TASK" not in src
    assert "latest_handoff_id_for_task" in src
    assert '"micha"' not in src
    assert "trace_id=_handoff_trace" in src
    assert "session_id=str(origin_sess_id" in src


# --- D11: replan_count ist ein funktionierender Alias -----------------------

def test_replan_count_alias_survives_budget_caps_and_reload():
    from archon.core import mission_control as mc

    meta = mc.enforce_task_budget_caps({"replans_used": 2, "max_replans": 3})
    assert meta["replan_count"] == 2
    reverse = mc.enforce_task_budget_caps({"replan_count": 1, "max_replans": 3})
    assert reverse["replans_used"] == 1


# --- D13: Token-Cap zur Laufzeit --------------------------------------------

def test_reserve_tokens_enforces_cap_during_run(tmp_path):
    from backend.trajectory_budget import (
        close_trajectory,
        ensure_trajectory,
        get_trajectory,
        record_tokens,
        reserve_tokens,
    )

    db = str(tmp_path / "traj.db")
    tid = ensure_trajectory(max_tokens=100, root_ticket_id="ticket-runtime", db_path=db)["trajectory_id"]
    assert reserve_tokens(tid, 60, db_path=db)["allowed"] is True
    blocked = reserve_tokens(tid, 60, db_path=db)
    assert blocked["allowed"] is False and blocked["reason"] == "TOKEN_CAP_REACHED"
    # Abschluss darf die Reservierung nicht verdoppeln und nicht aufheben.
    final = record_tokens(tid, 60, db_path=db, set_total=True)
    assert final["allowed"] is True and final["tokens_used"] == 60
    assert close_trajectory(tid, "completed", db_path=db)["state"] == "blocked"
    blocked_row = get_trajectory(tid, db_path=db)
    assert blocked_row is not None
    assert blocked_row["state"] == "blocked"


def test_dag_wires_runtime_reservation_and_30s_heartbeat(tmp_path, monkeypatch):
    import backend.dag_execution as dag_execution
    import backend.dag_persistence as dp
    import backend.dag_run as dag_run
    import backend.trajectory_budget as tb
    import core_dispatcher

    traj_path = str(tmp_path / "traj.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: traj_path)
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)

    assert dp.HEARTBEAT_INTERVAL_SEC == 30
    assert dp.LEASE_TTL_SEC >= 3 * dp.HEARTBEAT_INTERVAL_SEC

    # Heartbeat wird im Initiallauf mit Run-ID, Kernel, Token und LeaseGuard gestartet.
    heartbeat_calls: list[tuple] = []

    async def _fake_heartbeat(run_id, kernel, token, guard):
        heartbeat_calls.append((run_id, kernel, token, guard))

    monkeypatch.setattr(dag_run, "_lease_heartbeat", _fake_heartbeat)

    async def _executor(node, upstream):
        return {"status": "success", "content": "ok", "input_tokens": 60, "output_tokens": 0}

    rid = f"med2-hb-{uuid.uuid4().hex[:8]}"
    result = asyncio.run(dag_run.run_workflow_dag(
        {
            "id": "wf-hb",
            "root_ticket_id": rid,
            "max_budget_eur": 1.0,
            "nodes": [{"id": "n1", "type": "agent"}],
            "edges": [],
        },
        executor_fn=_executor,
        run_id=rid,
        db_path=str(tmp_path / "hb.db"),
    ))
    assert result["status"] == "completed", result
    assert len(heartbeat_calls) == 1
    called_rid, called_kernel, called_token, called_guard = heartbeat_calls[0]
    assert called_rid == rid
    assert called_kernel is not None
    assert called_token
    assert isinstance(called_guard, dp._LeaseGuard)

    # Echter Heartbeat: 30s-Konstante steuert das Intervall, Renew-Fehler setzt
    # guard.lost (fail-closed). Kurzes Intervall nur fuer den Test.
    renew_calls: list[tuple] = []

    class _HeartbeatKernel:
        def renew(self, run_id, token, ttl_seconds=300):
            renew_calls.append((run_id, token, ttl_seconds))
            return False

    guard = dp._LeaseGuard()
    monkeypatch.setattr(dp, "HEARTBEAT_INTERVAL_SEC", 0.01)
    asyncio.run(asyncio.wait_for(
        dp._lease_heartbeat(rid, _HeartbeatKernel(), "tok-hb", guard), timeout=1.0
    ))
    assert guard.lost.is_set()
    assert renew_calls == [(rid, "tok-hb", dp.LEASE_TTL_SEC)]

    # Laufzeit-Reservierung vor dem Dispatch: tatsaechlicher Verbrauch wird
    # abgerechnet, der naechste Dispatch ueber dem Cap wird vorab blockiert.
    tid = tb.ensure_trajectory(
        root_ticket_id=f"med2-res-{uuid.uuid4().hex[:8]}", max_tokens=100, db_path=traj_path
    )["trajectory_id"]
    dispatched: list[dict] = []

    async def _fake_dispatch(**kwargs):
        dispatched.append(kwargs)
        return {"status": "success", "content": "ok", "input_tokens": 60, "output_tokens": 0}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", _fake_dispatch)
    node = {"id": "n1", "_trajectory_id": tid}
    out, blocked = asyncio.run(dag_execution._dispatch_with_node_budget(
        node, {"input_tokens": 0, "output_tokens": 0}, "deepseek/deepseek-chat", agent_id="a"
    ))
    assert blocked is False and out["status"] == "success"
    row = tb.get_trajectory(tid, db_path=traj_path)
    assert row is not None
    assert row["tokens_used"] == 60
    assert row["reserved_tokens"] == 0

    # Cap erreicht (100/100), Projektion 1 Token -> reserve_tokens blockiert
    # den Dispatch, ohne den Dispatcher erneut zu rufen.
    tb.record_tokens(tid, 100, set_total=True, db_path=traj_path)
    blocked_out, blocked_flag = asyncio.run(dag_execution._dispatch_with_node_budget(
        node, {"input_tokens": 0, "output_tokens": 0}, "deepseek/deepseek-chat", agent_id="a"
    ))
    assert blocked_flag is True
    assert blocked_out["error"] == "TRAJECTORY_TOKEN_CAP"
    assert len(dispatched) == 1

    # set_total=True im Run-Abschluss: offene Reservierung wird abgerechnet,
    # nicht doppelt gebucht und der Lauf bleibt completed.
    rid_tok = f"med2-tok-{uuid.uuid4().hex[:8]}"
    tid_tok = tb.stable_trajectory_id(rid_tok)
    tb.ensure_trajectory(tid_tok, rid_tok, max_tokens=100, db_path=traj_path)
    pre = tb.reserve_tokens(tid_tok, 60, reason="test_pre", db_path=traj_path)
    assert pre["allowed"] is True
    tok_result = asyncio.run(dag_run.run_workflow_dag(
        {
            "id": "wf-tok",
            "root_ticket_id": rid_tok,
            "max_budget_eur": 1.0,
            "nodes": [{"id": "n1", "type": "agent", "token_budget": 100}],
            "edges": [],
        },
        executor_fn=_executor,
        run_id=rid_tok,
        db_path=str(tmp_path / "tok.db"),
    ))
    assert tok_result["status"] == "completed", tok_result
    assert tok_result["trajectory_id"] == tid_tok
    tok_row = tb.get_trajectory(tid_tok, db_path=traj_path)
    assert tok_row is not None
    assert tok_row["tokens_used"] == 60
    assert tok_row["state"] == "completed"


def test_initial_dag_run_has_durable_claim(tmp_path, monkeypatch):
    import backend.dag_run as dag_run
    import backend.trajectory_budget as tb
    from backend.dag_persistence import _LeaseGuard
    from backend.durable_execution_kernel import RUNNING, DurableExecutionKernel

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "traj.db"))
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    db = str(tmp_path / "dag.db")
    rid = f"med2-claim-{uuid.uuid4().hex[:8]}"
    calls: list[str] = []

    async def _executor(node, upstream):
        calls.append(node["id"])
        return {"status": "success", "content": "ok"}

    def _dag():
        return {
            "id": "wf-claim",
            "root_ticket_id": rid,
            "max_budget_eur": 1.0,
            "nodes": [{"id": "n1", "type": "agent"}],
            "edges": [],
        }

    original_claim = dag_run._claim_kernel_run
    claim_calls: list[tuple] = []

    def _spy_claim(*args, **kwargs):
        claim_calls.append((args, kwargs))
        return original_claim(*args, **kwargs)

    monkeypatch.setattr(dag_run, "_claim_kernel_run", _spy_claim)

    first = asyncio.run(dag_run.run_workflow_dag(
        _dag(), executor_fn=_executor, run_id=rid, db_path=db
    ))
    assert first["status"] == "completed", first
    assert len(claim_calls) == 1
    assert calls == ["n1"]

    kernel = DurableExecutionKernel(db_path=db)
    state = kernel.get_state(rid)
    assert state is not None
    assert state["state"] == RUNNING
    assert state["fencing_token"]

    # Zweiter Initiallauf ohne Fencing-Token wird vom CAS-Claim abgelehnt.
    second = asyncio.run(dag_run.run_workflow_dag(
        _dag(), executor_fn=_executor, run_id=rid, db_path=db
    ))
    assert second["status"] == "skipped"
    assert second["reason"] == "durable_claim_not_acquired"
    assert len(claim_calls) == 2
    assert calls == ["n1"]

    # Resume mit mitgebrachtem Fencing-Token claimt nicht erneut.
    resumed = asyncio.run(dag_run.run_workflow_dag(
        _dag(), executor_fn=_executor, run_id=rid, db_path=db,
        fencing_token=state["fencing_token"], lease_guard=_LeaseGuard(),
    ))
    assert resumed["status"] == "completed", resumed
    assert len(claim_calls) == 2
    assert calls == ["n1"]

    # Kernel nicht verfuegbar -> fail-closed, kein Node-Dispatch.
    def _no_kernel(*args, **kwargs):
        raise RuntimeError("kernel unavailable")

    monkeypatch.setattr(dag_run, "_kernel_for_run", _no_kernel)
    failed = asyncio.run(dag_run.run_workflow_dag(
        _dag(), executor_fn=_executor, run_id=f"{rid}-2", db_path=str(tmp_path / "dag2.db")
    ))
    assert failed["status"] == "skipped"
    assert failed["reason"] == "durable_kernel_unavailable"
    assert calls == ["n1"]


# --- D13: HANDOFF-Vertraege (Guard-Fenster, Zombie-Lease) --------------------

def test_guard_window_and_zombie_lease_contracts():
    from backend.trajectory_budget import guard_window_size, zombie_eligible

    assert guard_window_size({"max_steps_per_task": 15}) == 16
    now = 1_000_000.0
    assert zombie_eligible(
        {"status": "in_progress", "claim_expires": now + 100}, now=now
    ) is False
    assert zombie_eligible(
        {"status": "in_progress", "claim_expires": now - 100}, now=now
    ) is True


def test_reserve_replan_cap_in_pytest(tmp_path):
    from backend.trajectory_budget import ensure_trajectory, reserve_replan

    db = str(tmp_path / "replan.db")
    tid = ensure_trajectory(max_replans=2, root_ticket_id="ticket-replan", db_path=db)["trajectory_id"]
    assert reserve_replan(tid, run_id="r1", db_path=db)["allowed"] is True
    assert reserve_replan(tid, run_id="r2", db_path=db)["allowed"] is True
    third = reserve_replan(tid, run_id="r3", db_path=db)
    assert third["allowed"] is False and third["reason"] == "replan_cap_reached"
