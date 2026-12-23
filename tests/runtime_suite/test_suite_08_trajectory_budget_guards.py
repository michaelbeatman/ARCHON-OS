"""Agent 08 — Trajectory-Governance, Loop- und Budget-Guards.

Soul: C:/Users/micha/.hermes/profiles/bi_controller/SOUL.md
Fixture-Spezifikation: audit_reports/DEEP_TEST_FIXTURES.md (Abschnitt 3).

Isolation: ausschliesslich tmp_path; Produktiv-DBs, Vaults, Audit-Ketten,
Container und Provider bleiben unberuehrt. Alle gefundenen Bugs werden per
xfail(strict=True, reason="BUG-...") markiert und im Bericht dokumentiert.
"""
from __future__ import annotations

import sqlite3
from types import SimpleNamespace

import pytest

from archon.core import delegation as delegation_mod
from archon.core import delegation_trajectory as dt
from backend import role_budget_engine as rbe
from backend import trajectory_budget as tb

# ---------------------------------------------------------------------------
# Gemeinsame Fixtures: Registry-Reset + tmp_path-DB-Routing
# ---------------------------------------------------------------------------

@pytest.fixture
def isolated_traj(tmp_path, monkeypatch):
    """Setzt die Trajectory-Registry-Globals zurueck und routet ALLE Schreibwege.

    `backend.trajectory_budget` und `backend.role_budget_engine` erhalten
    exklusive tmp_path-DBs. Audit-/Broadcast-Nebenwirkungen werden aufgezeichnet
    statt in Produktivtabellen zu landen.
    """
    db = str(tmp_path / "ops.db")
    audit: list[tuple] = []

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db_path or db)
    monkeypatch.setattr(tb, "_audit", lambda tid, msg, task_id="": audit.append(("audit", tid, msg)))
    monkeypatch.setattr(
        tb, "_audit_reconciliation",
        lambda tid, est, act, outcome, reason: audit.append(("recon", tid, est, act, outcome)),
    )
    monkeypatch.setattr(rbe, "BUDGET_DB_PATH", db)
    monkeypatch.setattr(rbe, "_INITIALIZED_BUDGET_DBS", set())

    try:
        import archon.core.mission_control as mc

        monkeypatch.setattr(mc, "mc_append_audit_sqlite", lambda *a, **k: audit.append(("mc", a)))
        monkeypatch.setattr(mc, "mc_update_task_sqlite", lambda *a, **k: audit.append(("mc_update", a)))
    except Exception:
        pass
    try:
        from archon.core import runtime as rt

        monkeypatch.setattr(rt, "broadcast_event", lambda *a, **k: audit.append(("broadcast", a)))
    except Exception:
        pass

    saved = {
        "chain": dict(dt._DELEGATION_CHAIN_BY_SESSION),
        "traj": dict(dt._SESSION_TRAJECTORY),
        "task": dict(dt._CHAIN_TASK_BY_TRAJECTORY),
        "active": set(dt._TRAJECTORY_ACTIVE),
    }
    dt._DELEGATION_CHAIN_BY_SESSION.clear()
    dt._SESSION_TRAJECTORY.clear()
    dt._CHAIN_TASK_BY_TRAJECTORY.clear()
    dt._TRAJECTORY_ACTIVE.clear()
    try:
        yield SimpleNamespace(db=db, audit=audit)
    finally:
        dt._DELEGATION_CHAIN_BY_SESSION.clear()
        dt._DELEGATION_CHAIN_BY_SESSION.update(saved["chain"])
        dt._SESSION_TRAJECTORY.clear()
        dt._SESSION_TRAJECTORY.update(saved["traj"])
        dt._CHAIN_TASK_BY_TRAJECTORY.clear()
        dt._CHAIN_TASK_BY_TRAJECTORY.update(saved["task"])
        dt._TRAJECTORY_ACTIVE.clear()
        dt._TRAJECTORY_ACTIVE.update(saved["active"])


@pytest.fixture
def traj_db(isolated_traj):
    """Frische, schema-initialisierte Trajectory-DB in tmp_path."""
    with sqlite3.connect(isolated_traj.db) as conn:
        conn.row_factory = sqlite3.Row
        tb.init_trajectory_tables(conn)
    return isolated_traj


class _StopAfterGuards(Exception):
    """Harness-Sentinel: Delegation hat alle Guards passiert, Dispatch gestoppt."""


@pytest.fixture
def delegation_harness(traj_db, monkeypatch):
    """Faehrt den ECHTEN `_execute_delegation`-Guard-Pfad bis zum Dispatch.

    Nur Profiles/Permission/Eval-Gate werden gemockt; `_get_chain`,
    `_block_receipt`, `ensure_trajectory`, `get_trajectory`, `reserve_hop` und
    `_put_chain` bleiben echte Produktivlogik gegen die tmp_path-DB.
    """
    tid = "traj-suite08-harness"
    profiles = [
        {"id": "agent_a", "status": "active", "name": "Agent A", "person_name": "Agent A"},
        {"id": "agent_b", "status": "active", "name": "Agent B", "person_name": "Agent B"},
        *[
            {"id": f"svc_{i}", "status": "active", "name": f"Service {i}",
             "person_name": f"Service {i}"}
            for i in range(12)
        ],
    ]
    calls = {"guard_passed": 0}

    monkeypatch.setattr(delegation_mod, "api_get_hermes_profiles", lambda: list(profiles))
    monkeypatch.setattr(
        delegation_mod, "_resolve_target_agent_id", lambda raw, profs: (str(raw), "")
    )
    monkeypatch.setattr(
        delegation_mod, "_resolve_trajectory_id",
        lambda payload, sid=None: str(payload.get("_forced_tid") or tid),
    )
    monkeypatch.setattr(
        delegation_mod, "_check_delegation_permission", lambda src, dst: (True, "")
    )
    monkeypatch.setattr(delegation_mod, "_check_delegation_eval_gate", lambda ziel, prof: (True, ""))

    def _stop(requested, target_profile):
        calls["guard_passed"] += 1
        raise _StopAfterGuards()

    monkeypatch.setattr("archon.core.delegation_start._resolve_delegation_model", _stop)

    def dispatch(delegator, target, forced_tid=None):
        payload = {
            "ziel_agent": target,
            "auftrag": "isolated trajectory probe",
            "root_ticket_id": "ticket-root",
        }
        if forced_tid:
            payload["_forced_tid"] = forced_tid
        try:
            return delegation_mod._execute_delegation(
                delegator, payload, None, {}, origin_session_id="sess-root"
            )
        except _StopAfterGuards:
            return None

    return SimpleNamespace(dispatch=dispatch, tid=tid, db=traj_db.db,
                           audit=traj_db.audit, calls=calls)


def _row(traj_db, tid):
    with sqlite3.connect(traj_db.db) as conn:
        conn.row_factory = sqlite3.Row
        return conn.execute(
            "SELECT * FROM trajectory_budgets WHERE trajectory_id = ?", (tid,)
        ).fetchone()


def _allocation(conn, task_id, *, token_budget=0, cost_limit_eur=0.0):
    conn.execute(
        "INSERT INTO task_budget_allocations "
        "(task_id, agent_id, token_budget, tokens_used, cost_limit_eur, "
        " cost_used_eur, status, created_at, updated_at) "
        "VALUES (?, 'agent_a', ?, 0, ?, 0.0, 'active', ?, ?)",
        (task_id, token_budget, cost_limit_eur, "2026-11-30T00:00:00", "2026-11-30T00:00:00"),
    )
    conn.commit()


def _generous_policy(conn):
    conn.execute(
        "INSERT OR REPLACE INTO role_budget_policies "
        "(agent_id, daily_token_budget, daily_cost_limit_eur, monthly_cost_limit_eur, "
        " hard_cap_enabled, auto_pause_on_exceed, status, updated_at) "
        "VALUES ('agent_a', 1000000, 10000.0, 100000.0, 1, 0, 'active', ?)",
        ("2026-11-30T00:00:00",),
    )
    conn.commit()


# ===========================================================================
# SZENARIO 1 — Direkter Ping-Pong-Loop A -> B -> A
# ===========================================================================

def test_01_pingpong_cycle_blocked_in_execute_delegation(delegation_harness):
    """A->B->A: Zyklus-Erkennung muss vor Hop-Cap und vor weiterem Hop greifen."""
    h = delegation_harness
    tid = h.tid
    dt._put_chain(tid, ("agent_a",), task_id="ticket-root")

    assert h.dispatch("agent_a", "agent_b") is None  # alle Guards passiert
    assert h.calls["guard_passed"] == 1
    before = _row(h, tid)
    assert before["hops_used"] == 1
    assert before["state"] == "active"

    # Chain-Snapshot nach dem (im Harness gestoppten) Dispatch.
    dt._put_chain(tid, ("agent_a", "agent_b"))
    receipt = h.dispatch("agent_b", "agent_a")

    assert isinstance(receipt, dt.DelegationReceipt)
    assert receipt.status == "blocked"
    assert receipt.reason == "CYCLE_DETECTED"
    assert receipt.block_kind == "cycle_detected"
    assert "agent_a → agent_b → agent_a" in str(receipt)
    assert h.calls["guard_passed"] == 1, "kein Dispatch nach Zyklus-Erkennung"
    after = _row(h, tid)
    assert after["hops_used"] == before["hops_used"] == 1
    assert after["state"] == "active", "reiner Chain-Guard blockiert ohne Ledger-Block"
    assert any("CYCLE_DETECTED" in str(ev[-1]) for ev in h.audit if ev[0] == "audit")


def test_01_reserve_hop_cycle_is_permanent(traj_db):
    """Zyklus im Hop-Ledger blockiert die Trajectory dauerhaft (kein Reentry)."""
    row = tb.ensure_trajectory("traj-suite08-cycle", "root-cycle", max_hops=3,
                               db_path=traj_db.db)
    tid = row["trajectory_id"]

    a = tb.reserve_hop(tid, "agent_a", "agent_switch", db_path=traj_db.db)
    b = tb.reserve_hop(tid, "agent_b", "agent_switch", db_path=traj_db.db)
    assert a["allowed"] and b["allowed"]

    c = tb.reserve_hop(tid, "agent_a", "agent_switch", db_path=traj_db.db)
    assert c["allowed"] is False
    assert c["reason"] == "CYCLE_DETECTED"
    blocked = _row(traj_db, tid)
    assert blocked["state"] == "blocked"
    assert blocked["hops_used"] == 2, "Zyklus darf keinen Hop verbrauchen"

    d = tb.reserve_hop(tid, "agent_c", "agent_switch", db_path=traj_db.db)
    assert d["allowed"] is False
    assert d["reason"] == "TRAJECTORY_BLOCKED"


def test_01_depth_cap_ssot_and_receipt_finalize(traj_db):
    """SSOT-Cap, Receipt-Felder und Trajectory-Abschluss sind konsistent."""
    cap = tb.MAX_DELEGATION_DEPTH
    assert dt._delegation_depth_cap() == cap == dt._MAX_DELEGATION_DEPTH
    assert tb.clamp_max_hops(99) == cap
    assert tb.clamp_max_hops(-1) == 0

    row = tb.ensure_trajectory("traj-suite08-final", "root-final", max_hops=99,
                               db_path=traj_db.db)
    assert row["max_hops"] == cap, "SSOT darf nicht nach oben erweitert werden"

    tid = row["trajectory_id"]
    dt._put_chain(tid, ("agent_a", "agent_b"), task_id="ticket-root")
    assert dt._get_chain(tid) == ["agent_a", "agent_b"]
    chain = dt._get_chain(tid)
    chain.append("tamper")
    assert dt._get_chain(tid) == ["agent_a", "agent_b"], "_get_chain muss kopieren"

    receipt = dt._block_receipt(tid, "agent_a", dt._get_chain(tid), "CYCLE_DETECTED", "probe")
    assert receipt.status == "blocked"
    assert receipt.reason == "CYCLE_DETECTED"
    assert receipt.failure_reason == "CYCLE_DETECTED"
    assert receipt.trajectory_id == tid
    assert receipt.block_kind == "cycle_detected"

    assert tid in dt._TRAJECTORY_ACTIVE
    dt._finalize_trajectory(tid, "ticket-root", "done")
    assert tid not in dt._TRAJECTORY_ACTIVE
    assert dt._CHAIN_TASK_BY_TRAJECTORY.get(tid) is None
    assert _row(traj_db, tid)["state"] == "completed"


# ===========================================================================
# SZENARIO 2 — Deep-Recursion-Bomb bis max_hops + 1
# ===========================================================================

def test_02_chain_depth_hard_stop_exactly_at_cap(delegation_harness):
    """Verschachtelte Delegation: letzter erlaubter Hop bei len(chain)==cap-1."""
    h = delegation_harness
    cap = dt._delegation_depth_cap()
    tid = "traj-suite08-deep"

    chain = tuple(f"svc_{i}" for i in range(cap - 1))
    dt._put_chain(tid, chain, task_id="ticket-root")

    # Letzter noch erlaubter Hop.
    assert h.dispatch(chain[-1], f"svc_{cap - 1}", forced_tid=tid) is None
    assert h.calls["guard_passed"] == 1

    # Ein Hop zu viel: harter Abbruch exakt an der Grenze.
    dt._put_chain(tid, chain + (f"svc_{cap - 1}",))
    receipt = h.dispatch(f"svc_{cap - 1}", f"svc_{cap}", forced_tid=tid)

    assert isinstance(receipt, dt.DelegationReceipt)
    assert receipt.reason == "DEPTH_EXCEEDED"
    assert receipt.block_kind == "depth_exceeded"
    assert f"({cap}) erreicht" in str(receipt)
    assert h.calls["guard_passed"] == 1, "Hop jenseits des Caps wurde dispatched"
    assert _row(h, tid)["hops_used"] == 1, "blockierter Hop darf nicht gebucht werden"


def test_02_hop_ledger_stops_exactly_at_cap(traj_db):
    """Hop-Ledger: exakt cap erlaubte Hops, danach DEPTH_EXCEEDED + blocked."""
    cap = tb.MAX_DELEGATION_DEPTH
    row = tb.ensure_trajectory("traj-suite08-deep-ledger", "root-deep",
                               max_hops=cap + 10, db_path=traj_db.db)
    tid = row["trajectory_id"]
    assert row["max_hops"] == cap, "max_hops darf nicht ueber SSOT angehoben werden"

    allowed = []
    for i in range(cap):
        res = tb.reserve_hop(tid, f"svc_{i}", "agent_switch", db_path=traj_db.db)
        assert res["allowed"] is True, res
        allowed.append(res["hops_used"])

    assert allowed == list(range(1, cap + 1))
    over = tb.reserve_hop(tid, f"svc_{cap}", "agent_switch", db_path=traj_db.db)
    assert over["allowed"] is False
    assert over["reason"] == "DEPTH_EXCEEDED"
    assert over["hops_used"] == cap

    state = _row(traj_db, tid)
    assert state["hops_used"] == cap
    assert state["state"] == "blocked"
    assert state["last_reason"] == "DEPTH_EXCEEDED"


def test_02_repeat_budget_is_separate_from_hop_cap(traj_db):
    """Repeat-Pfade nutzen ein eigenes Kontingent; nach Blockade gilt fail-closed."""
    cap = tb.MAX_DELEGATION_DEPTH
    row = tb.ensure_trajectory("traj-suite08-repeat", "root-repeat", db_path=traj_db.db)
    tid = row["trajectory_id"]
    for i in range(cap - 1):
        assert tb.reserve_hop(tid, f"svc_{i}", "agent_switch", db_path=traj_db.db)["allowed"]

    # Wiederholungen bleiben im repeat-Kontingent und verbrauchen KEinen Hop.
    r1 = tb.reserve_hop(tid, "svc_0", "retry:probe", db_path=traj_db.db)
    assert r1["allowed"] is True
    assert r1["counted_repeat"] is True
    assert r1["hops_used"] == cap - 1
    r2 = tb.reserve_hop(tid, "svc_0", "retry:probe", db_path=traj_db.db)
    assert r2["allowed"] is True
    assert r2["repeat_steps"] == 2

    # Trajectory-weites Repeat-Total ist cap-1 -> dritter Repeat hart blockiert.
    r3 = tb.reserve_hop(tid, "svc_0", "retry:probe", db_path=traj_db.db)
    assert r3["allowed"] is False
    assert r3["reason"] == "DEPTH_EXCEEDED"
    assert r3.get("detail") == "REPEAT_STEPS_EXCEEDED"
    state = _row(traj_db, tid)
    assert state["state"] == "blocked"
    assert state["hops_used"] == cap - 1

    # Auch ein echter Agentwechsel bleibt danach gesperrt (kein Reentry).
    later = tb.reserve_hop(tid, f"svc_{cap}", "agent_switch", db_path=traj_db.db)
    assert later["allowed"] is False
    assert later["reason"] == "TRAJECTORY_BLOCKED"


# ===========================================================================
# SZENARIO 3 — Ticket-Budget-Ueberschreitung nach Hop 2 von 4
# ===========================================================================

@pytest.mark.parametrize(
    "cap_field, cap_value, per_hop, expected_code, expected_used",
    [
        ("token_budget", 500, 200, "TASK_TOKEN_BUDGET_EXCEEDED", 400),
        ("cost_limit_eur", 0.05, 0.02, "TASK_EUR_BUDGET_EXCEEDED", 0.04),
    ],
    ids=["token-cap", "cost-cap"],
)
def test_03_task_cap_stops_before_hop_three(
    isolated_traj, cap_field, cap_value, per_hop, expected_code, expected_used
):
    """Vier geplante Hops, Budget nach Hop 2 erschöpft: Stopp vor Hop 3, kein LLM-Call."""
    db = isolated_traj.db
    rbe.init_budget_tables(db_path=db)
    with sqlite3.connect(db) as conn:
        _generous_policy(conn)
        _allocation(conn, "ticket-cap", **{cap_field: cap_value})

    bank = rbe.BudgetBank(db_path=db)
    est_tokens = per_hop if cap_field == "token_budget" else 0
    est_eur = per_hop if cap_field == "cost_limit_eur" else 0.0

    llm_calls = 0
    preflight: list[tuple[int, bool, str]] = []
    denials: list[tuple[int, str]] = []
    for hop in range(1, 5):
        pre = bank.check("agent_a", "ticket-cap", est_tokens, est_eur)
        preflight.append((hop, bool(pre["allowed"]), str(pre.get("error_code") or "")))
        res = bank.reserve("agent_a", "ticket-cap", est_tokens, est_eur,
                           node_id=f"hop-{hop}")
        if not res["allowed"]:
            denials.append((hop, str(res["error_code"])))
            break
        # Simulierter Provider-Aufwand — bewusst KEIN Netzwerk-/Provider-Call.
        llm_calls += 1
        settled = bank.settle(res["reservation_id"], actual_tokens=est_tokens, cost_eur=est_eur)
        assert settled["status"] == "settled"

    assert llm_calls == 2
    assert denials == [(3, expected_code)]
    assert [p[1] for p in preflight] == [True, True, False]
    assert preflight[2][2] == expected_code, "Preflight und Reservierung muessen dasselbe Cap melden"
    assert len(preflight) == 3, "Hop 4 darf nicht mehr versucht werden"

    with sqlite3.connect(db) as conn:
        conn.row_factory = sqlite3.Row
        live = conn.execute(
            "SELECT COUNT(*) FROM budget_reservations WHERE task_id = 'ticket-cap' "
            "AND status = 'reserved'"
        ).fetchone()[0]
        alloc = conn.execute(
            "SELECT tokens_used, cost_used_eur FROM task_budget_allocations WHERE task_id = 'ticket-cap'"
        ).fetchone()
    assert live == 0
    if cap_field == "token_budget":
        assert alloc["tokens_used"] == expected_used
    else:
        assert alloc["cost_used_eur"] == pytest.approx(expected_used)


def test_03_budget_idempotency_settlement(traj_db):
    """Settle ist idempotent bei stabilem Key; Cap bleibt nach Replay unveraendert."""
    db = traj_db.db
    rbe.init_budget_tables(db_path=db)
    with sqlite3.connect(db) as conn:
        _generous_policy(conn)
        _allocation(conn, "ticket-idem", token_budget=1000, cost_limit_eur=10.0)
    bank = rbe.BudgetBank(db_path=db)
    res = bank.reserve("agent_a", "ticket-idem", 100, 0.01)
    assert res["allowed"]
    first = bank.settle(res["reservation_id"], 100, cost_eur=0.01,
                        idempotency_key="req-suite08-1")
    second = bank.settle(None, 100, cost_eur=0.01, idempotency_key="req-suite08-1")
    assert first["status"] == "settled"
    assert second.get("idempotent_replay") is True
    with sqlite3.connect(db) as conn:
        used = conn.execute(
            "SELECT tokens_used FROM task_budget_allocations WHERE task_id = 'ticket-idem'"
        ).fetchone()[0]
    assert used == 100


# ---------------------------------------------------------------------------
# Echter Produktivbefund: Preflight zaehlt fremde Task-Reservierungen.
# ---------------------------------------------------------------------------

def test_03_bug_preflight_counts_foreign_task_reservation(isolated_traj):
    """Check() darf nicht die Reservierung eines fremden Tickets auf das Ticket-Cap anrechnen."""
    db = isolated_traj.db
    rbe.init_budget_tables(db_path=db)
    with sqlite3.connect(db) as conn:
        _generous_policy(conn)
        _allocation(conn, "ticket-other", token_budget=10000, cost_limit_eur=100.0)
        _allocation(conn, "ticket-mine", token_budget=500, cost_limit_eur=10.0)
    bank = rbe.BudgetBank(db_path=db)

    held = bank.reserve("agent_a", "ticket-other", 900, 0.09)
    assert held["allowed"] is True
    # reserve() rechnet task-lokal (0 + 100 <= 500) und wuerde freigeben.
    admitted = bank.reserve("agent_a", "ticket-mine", 100, 0.01)
    assert admitted["allowed"] is True
    bank.release(admitted["reservation_id"], reason="probe cleanup")
    # check() rechnet agent-weit (900 + 100 > 500) und blockiert falsch-positiv.
    check = bank.check("agent_a", "ticket-mine", 100, 0.01)
    assert check["allowed"] is True, check

