"""M6 — negative Regressions für Trajectory-/Budget-/Policy-Befunde (D13/D04).

Rot vor Patch, grün nach Patch; SQLite ausschließlich in tmp_path.
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def traj_db(tmp_path, monkeypatch):
    import backend.trajectory_budget as tb

    path = str(tmp_path / "trajectory.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: path)
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    return path


# ---------------------------------------------------------------------------
# B8 — legale Repeats am LLM-Chokepoint
# ---------------------------------------------------------------------------
def test_m6_llm_repeats_allowed_in_central_chokepoint(traj_db, monkeypatch):
    import archon.core.dispatch_budget_cache as dbc

    seen = []
    monkeypatch.setattr(dbc, "note_dispatch_without_root", lambda *a: seen.append(a))
    first = dbc._reserve_trajectory_budget_sync("ticket-m6-repeat", "agent-a", 100, "llm_call:agent-a")
    second = dbc._reserve_trajectory_budget_sync("ticket-m6-repeat", "agent-a", 100, "llm_call:agent-a")
    assert first["allowed"] is True, first
    assert second["allowed"] is True, second
    assert second["hop"].get("counted_repeat") is True
    assert second["hop"].get("repeat_steps") >= 1
    assert seen == []


def test_m6_repeat_cap_uses_explicit_code(traj_db):
    import backend.trajectory_budget as tb

    tid = tb.ensure_trajectory(root_ticket_id="ticket-m6-cap", db_path=traj_db)["trajectory_id"]
    reason = "llm_call:agent-a"
    tb.set_repeat_budget(tid, "agent-a", reason, 1, db_path=traj_db)
    assert tb.reserve_hop(tid, "agent-a", reason, allow_repeat=True, db_path=traj_db)["allowed"]
    assert tb.reserve_hop(tid, "agent-a", reason, allow_repeat=True, db_path=traj_db)["allowed"]
    blocked = tb.reserve_hop(
        tid, "agent-a", reason, allow_repeat=True, strict_reason=True, db_path=traj_db
    )
    assert blocked["allowed"] is False
    assert blocked["reason"] == "REPEAT_BUDGET_EXCEEDED"
    assert blocked["repeat_used"] == 1 and blocked["repeat_limit"] == 1

    # Ein echter A→B→A-Zyklus bleibt sofort blockiert.
    tid2 = tb.ensure_trajectory(root_ticket_id="ticket-m6-cycle", db_path=traj_db)["trajectory_id"]
    assert tb.reserve_hop(tid2, "a", "agent_switch", db_path=traj_db)["allowed"]
    assert tb.reserve_hop(tid2, "b", "agent_switch", db_path=traj_db)["allowed"]
    cycle = tb.reserve_hop(tid2, "a", "agent_switch", db_path=traj_db)
    assert cycle["reason"] == "CYCLE_DETECTED"


def test_m6_unrooted_dispatches_do_not_share_one_trajectory(traj_db, monkeypatch):
    import archon.core.dispatch_budget_cache as dbc

    seen = []
    monkeypatch.setattr(dbc, "note_dispatch_without_root", lambda *a: seen.append(a))
    results = [
        dbc._reserve_trajectory_budget_sync("", f"agent-{i}", 10, f"llm_call:agent-{i}")
        for i in range(4)
    ]
    assert [r["allowed"] for r in results] == [True] * 4, results
    assert len({r["trajectory_id"] for r in results}) == 4
    assert len(seen) == 4  # Negativsignal bleibt sichtbar


def test_m6_inherited_replan_count_is_clamped(traj_db):
    import backend.trajectory_budget as tb

    tid = tb.ensure_trajectory(root_ticket_id="ticket-m6-replan", max_replans=2, db_path=traj_db)["trajectory_id"]
    res = tb.inherit_replan_count(tid, "run-m6", {"_replan_count": 999}, db_path=traj_db)
    assert res["allowed"] is False
    assert res["reason"] == "replan_cap_reached"
    assert res["replan_count"] <= 2
    row = tb.get_trajectory(tid, db_path=traj_db)
    assert row["replans_used"] <= 2


def test_m6_cancelled_is_terminal_state(traj_db):
    import backend.trajectory_budget as tb

    tid = tb.ensure_trajectory(root_ticket_id="ticket-m6-cancel", db_path=traj_db)["trajectory_id"]
    assert tb.close_trajectory(tid, "cancelled", db_path=traj_db)["state"] == "cancelled"
    assert tb.get_trajectory(tid, db_path=traj_db)["state"] == "cancelled"
    src = (REPO_ROOT / "archon" / "core" / "delegation.py").read_text(encoding="utf-8")
    assert '"cancelled"' in src


def test_m6_trajectory_has_verified_creator(traj_db):
    import backend.trajectory_budget as tb

    tid = tb.ensure_trajectory(
        root_ticket_id="ticket-m6-creator", created_by="verified:actor", db_path=traj_db
    )["trajectory_id"]
    assert tb.get_trajectory(tid, db_path=traj_db)["created_by"] == "verified:actor"


def test_m6_reservations_settle_and_release_without_residual(traj_db):
    import backend.trajectory_budget as tb

    tid = tb.ensure_trajectory(root_ticket_id="ticket-m6-reserve", db_path=traj_db)["trajectory_id"]
    r1 = tb.reserve_tokens(tid, 100, reason="llm_dispatch_estimate", source_key="m6:settle", db_path=traj_db)
    assert r1["allowed"] is True
    settled = tb.finalize_tokens(tid, reservation_id=r1["reservation_id"], actual_tokens=80, db_path=traj_db)
    assert settled["status"] == "settled"
    r2 = tb.reserve_tokens(tid, 50, reason="llm_dispatch_estimate", source_key="m6:release", db_path=traj_db)
    assert r2["allowed"] is True
    released = tb.release_tokens(tid, reservation_id=r2["reservation_id"], db_path=traj_db)
    assert released["status"] == "settled"
    with tb._connect(traj_db) as conn:
        pending = conn.execute(
            "SELECT COUNT(*) FROM trajectory_token_reservations WHERE status='pending'"
        ).fetchone()[0]
    assert pending == 0


# ---------------------------------------------------------------------------
# DAG: fanout-Branches / max_hops / replan vor Ausführung
# ---------------------------------------------------------------------------
def test_m6_fanout_requires_branches_and_valid_quorum():
    from backend.dag_validation import validate_dag_def

    bad = validate_dag_def({
        "max_budget_eur": 10.0,
        "nodes": [{"id": "f", "type": "fanout", "agent_id": "a", "depends_on": []}],
        "edges": [],
    })
    assert bad["valid"] is False
    assert any("fanout" in e.lower() or "branches" in e.lower() for e in bad["errors"])

    wrong_quorum = validate_dag_def({
        "max_budget_eur": 10.0,
        "nodes": [{"id": "f", "type": "fanout", "branches": ["a", "b"], "quorum_min": 3}],
        "edges": [],
    })
    assert wrong_quorum["valid"] is False

    good = validate_dag_def({
        "max_budget_eur": 10.0,
        "nodes": [{"id": "f", "type": "fanout", "branches": ["a", "b"], "quorum_min": 2}],
        "edges": [],
    })
    assert good["valid"] is True


def test_m6_dag_run_never_completes_fanout_without_branches(tmp_path, traj_db):
    from backend.dag_run import run_workflow_dag

    dag = {
        "id": "fanout-m6",
        "max_budget_eur": 10.0,
        "nodes": [{"id": "f", "type": "fanout", "agent_id": "a", "depends_on": []}],
        "edges": [],
    }

    async def _exec(node, upstream):
        return {"status": "success", "content": "ok"}

    result = _run(run_workflow_dag(
        dag_def=dag, executor_fn=_exec, run_id="fanout-m6", db_path=str(tmp_path / "wf.db")
    ))
    assert result["status"] == "failed"
    assert result["node_statuses"].get("f") != "completed"
    assert any("fanout" in e.lower() or "branches" in e.lower() for e in result.get("validation_errors", []))


# ---------------------------------------------------------------------------
# D04 — Warrant-Aliae, RBAC-Actor/Tenant
# ---------------------------------------------------------------------------
def test_m6_all_amount_aliases_are_checked(monkeypatch):
    monkeypatch.setenv("ARCHON_WARRANT_SECRET", "m6-warrant-secret-0123456789")
    from backend.tool_warrants import issue_warrant, verify_warrant_for_call

    warrant = issue_warrant("m6-session", ["pay"], {"max_amount": 10}, secret="m6-warrant-secret-0123456789")
    assert verify_warrant_for_call(warrant, "m6-session", "pay", {"amount": 5, "value": 99999})["allowed"] is False
    assert verify_warrant_for_call(warrant, "m6-session", "pay", {"value": 5})["allowed"] is True


def test_m6_policy_engine_denies_viewer_and_uses_verified_actor(monkeypatch):
    from backend.delegation_isolation import policy_engine

    denied = policy_engine.decide(
        agent_id="kernel_admin", session_id="m6-rbac", tool_name="web_search",
        role="viewer", tenant_id="a",
    )
    assert denied["allowed"] is False
    assert denied["gate"] == "rbac"

    import backend.auth_service as auth_mod

    monkeypatch.setattr(
        auth_mod.auth_service, "get_user_by_identifier",
        lambda identifier: {"id": "u-v", "username": "vic", "role": "viewer"} if identifier == "vic" else None,
    )
    inferred = policy_engine.decide(
        agent_id="kernel_admin", session_id="m6-rbac", tool_name="web_search",
        requested_by="vic",
    )
    assert inferred["allowed"] is False
    assert inferred["gate"] == "rbac"
