# -*- coding: utf-8 -*-
"""Suite 08 (Agent 08, Soul: bi_controller) — Trajectory-Governance:

Loop- & Budget-Guard-Tests gegen
  * archon/core/delegation_trajectory.py  (_delegation_depth_cap, _get_chain/_put_chain,
    DelegationReceipt, _block_receipt, _finalize_trajectory, delegation_chain_metrics)
  * archon/core/delegation.py             (Handoff-Pfad: _execute_delegation-Chain-Admission,
    _create_child_handoff_envelope)
  * backend/role_budget_engine.py         (check_budget_gate, BudgetBank,
    _finalize_bank_trajectory_tokens, allocate_task_budget_to_subagents)
  * core_dispatcher.py                    (_settle_confirmed, _mark_budget_settlement_failed)
  * archon/core/dispatch_budget_cache.py  (_reserve_trajectory_budget_sync)

Szenarien (DEEP_TEST_FIXTURES.md, Phase 0):
  S1  Direkter Ping-Pong-Loop (A->B->A bzw. B->A->B): Zyklus-Abbruch VOR max_hops.
  S2  Deep-Recursion-Bomb: harter Abbruch exakt an der max_hops-Grenze.
  S3  Token-/Cost-Cap-Ueberschreitung mitten im Lauf (Hop 3 von 4):
      sofortiger Stopp vor dem naechsten LLM-Call (Dispatch-Stub zaehlt mit).

STOP-REGELN (DEEP_TEST_FIXTURES.md Abschnitt 2): produktiv read-only, Isolation
ausschliesslich ueber pytest-tmp_path (Resolver-Patch auf tmp_path-DBs), kein
ARCHON_TEST_DB_ISOLATION=0, keine echten Netzwerk-/LLM-Calls (nur Zaehler-Stubs),
keine Fixes — echte Befunde werden dokumentiert.
"""

from __future__ import annotations

import os
import sys
import uuid

import pytest

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if REPO_ROOT not in sys.path:  # pragma: no cover - Sicherstellen bei Direkt-Aufruf
    sys.path.insert(0, REPO_ROOT)

import core_dispatcher  # noqa: E402
from archon.core import (  # noqa: E402
    delegation,  # noqa: E402
    dispatch_budget_cache,  # noqa: E402
)
from archon.core import delegation_trajectory as traj_mod  # noqa: E402
from backend import role_budget_engine as rbe  # noqa: E402
from backend import trajectory_budget as tb  # noqa: E402
from backend.handoff_desk import HandoffEnvelope, handoff_desk  # noqa: E402

# ---------------------------------------------------------------------------
# Hilfsbausteine
# ---------------------------------------------------------------------------

def _unique(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


class LlmCallStub:
    """Dispatch-Stub statt echtem LLM-Call: zaehlt nur mit (STOP-REGEL: kein Netzwerk)."""

    def __init__(self) -> None:
        self.calls = 0

    def __call__(self, *args, **kwargs) -> str:
        self.calls += 1
        return "stub-ok"


@pytest.fixture()
def ops_db(tmp_path, monkeypatch):
    """Trajectory-ops.db isoliert in tmp_path.

    Patcht ``backend.trajectory_budget.resolve_trajectory_db_path`` so, dass
    auch DEFAULT-Pfad-Aufrufe (ensure_trajectory/get_trajectory/reserve_hop/
    _known_trajectory_root/_finalize_trajectory aus delegation.py heraus)
    in die tmp_path-DB gehen — der conftest-Default bleibt unberuehrt.
    """
    ops = str(tmp_path / "ops_08.db")
    # DB einmal anlegen, damit der Resolver-Pfad auch ohne Kandidaten-Scan existiert
    with tb._connect(ops) as conn:  # noqa: SLF001 - Test-Isolation
        conn.execute("SELECT 1")

    def _patched(db_path=None):
        if db_path:
            return os.path.abspath(str(db_path))
        return ops

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", _patched)
    return ops


@pytest.fixture()
def budget_db(tmp_path):
    bud = str(tmp_path / "budget_08.db")
    rbe.init_budget_tables(bud)
    return bud


@pytest.fixture()
def fake_kader(monkeypatch):
    """Fake-Roster statt agent_profiles.json-Leser — Default-Deny bleibt intakt."""
    profiles = [
        {"id": "agent-a", "name": "Agent A", "person_name": "Alice Alpha",
         "status": "active", "model": "auto/best-coding", "role": "Staff Engineer"},
        {"id": "agent-b", "name": "Agent B", "person_name": "Ben Beta",
         "status": "active", "model": "auto/best-coding", "role": "Staff Engineer"},
    ]
    monkeypatch.setattr(delegation, "api_get_hermes_profiles", lambda: list(profiles))
    return list(profiles)


def _engine_admit_hop(delegator: str, ziel: str, tid: str, root: str, ops: str) -> dict:
    """Nachbau der Chain-Admission aus archon/core/delegation.py:1511-1598.

    _get_chain -> Zyklus-Check -> Tiefe-Check -> reserve_hop -> _put_chain —
    exakt die Pruefreihenfolge des echten Handoff-Pfades.
    """
    chain = traj_mod._get_chain(tid)
    if ziel in chain:
        return {"allowed": False, "reason": "CYCLE_DETECTED", "chain": chain}
    cap = int((tb.get_trajectory(tid, db_path=ops) or {}).get("max_hops")
              or traj_mod._delegation_depth_cap())
    hard_depth = min(traj_mod._delegation_depth_cap(), cap)
    if len(chain) >= hard_depth:
        return {"allowed": False, "reason": "DEPTH_EXCEEDED", "chain": chain}
    hop = tb.reserve_hop(tid, ziel, "delegation_switch", root_ticket_id=root, db_path=ops)
    if not hop.get("allowed", False):
        return {"allowed": False, "reason": str(hop.get("reason")), "chain": chain}
    base = list(chain) or ([str(delegator)] if delegator else [])
    traj_mod._put_chain(tid, tuple(dict.fromkeys(base + [ziel])))
    return {"allowed": True, "reason": "ok", "chain": traj_mod._get_chain(tid)}


# ---------------------------------------------------------------------------
# S1 — DIREKTER PING-PONG-LOOP (A -> B -> A)
# ---------------------------------------------------------------------------

class TestS1PingPongLoop:

    def test_delegation_receipt_structure(self):
        receipt = traj_mod.DelegationReceipt(
            "text", status="blocked", reason="CYCLE_DETECTED",
            block_kind="cycle_detected", failure_reason="CYCLE_DETECTED",
            trajectory_id="traj-abc",
        )
        assert isinstance(receipt, str)
        assert receipt.status == "blocked"
        assert receipt.reason == "CYCLE_DETECTED"
        assert receipt.block_kind == "cycle_detected"
        assert receipt.failure_reason == "CYCLE_DETECTED"
        assert receipt.trajectory_id == "traj-abc"
        # Default-Status ist 'blocked' (fail-closed), nie ein Erfolgs-Freitext
        default_receipt = traj_mod.DelegationReceipt("x")
        assert default_receipt.status == "blocked"

    def test_cycle_a_b_a_blocked_before_depth_cap(self, ops_db, fake_kader):
        """Kette A->B via _get_chain/_put_chain konstruieren; B delegiert zurueck
        an A -> CYCLE_DETECTED-Block-Receipt, bevor max_hops erreicht ist."""
        cap = traj_mod._delegation_depth_cap()
        root = _unique("t08-cycle")
        traj = tb.ensure_trajectory(root_ticket_id=root, db_path=ops_db)
        tid = traj["trajectory_id"]
        # zwei echte Hops konsumieren (A, B) — Chain A->B aufbauen
        assert tb.reserve_hop(tid, "agent-a", "delegation_switch",
                              root_ticket_id=root, db_path=ops_db)["allowed"]
        assert tb.reserve_hop(tid, "agent-b", "delegation_switch",
                              root_ticket_id=root, db_path=ops_db)["allowed"]
        traj_mod._put_chain(tid, ("agent-a", "agent-b"), task_id="t08-cyc-task")

        receipt = delegation._execute_delegation(
            "agent-b",
            {"ziel_agent": "agent-a", "auftrag": "zurueckdelegieren",
             "root_ticket_id": root},
            "omniroute", [],
            origin_session_id=_unique("sess-08-cycle"),
        )

        assert isinstance(receipt, traj_mod.DelegationReceipt)
        assert receipt.status == "blocked"
        assert receipt.reason == "CYCLE_DETECTED"
        assert receipt.block_kind == "cycle_detected"
        assert receipt.failure_reason == "CYCLE_DETECTED"
        assert receipt.trajectory_id == tid
        assert "CYCLE_DETECTED" in str(receipt)
        assert "HITL" in str(receipt)
        # Abbruch VOR max_hops: hops_used liegt unter dem Cap
        row = tb.get_trajectory(tid, db_path=ops_db)
        assert int(row["hops_used"]) == 2
        assert int(row["hops_used"]) < cap
        assert int(row["max_hops"]) == cap
        # Chain unveraendert, keine neue Ziel-Agent persistiert
        assert list(traj_mod._get_chain(tid)) == ["agent-a", "agent-b"]
        # Root-Ticket aus der Trajectory lesbar (payload_root)
        assert traj_mod.payload_root(tid) == root
        # Registry-Metrics sehen die aktive Kette
        metrics = traj_mod.delegation_chain_metrics()
        assert metrics["tracked_chains"] >= 1
        assert metrics["active_chains"] >= 1

    def test_cycle_b_a_b_reverse_chain(self, ops_db, fake_kader):
        """Spiegelfall B->A->B: auch die Rueckrichtung blockt hart."""
        root = _unique("t08-cycle-rev")
        tid = tb.ensure_trajectory(root_ticket_id=root, db_path=ops_db)["trajectory_id"]
        traj_mod._put_chain(tid, ("agent-b", "agent-a"))

        receipt = delegation._execute_delegation(
            "agent-a",
            {"ziel_agent": "agent-b", "auftrag": "again", "root_ticket_id": root},
            "omniroute", [],
            origin_session_id=_unique("sess-08-cycle-rev"),
        )
        assert receipt.status == "blocked"
        assert receipt.reason == "CYCLE_DETECTED"
        assert receipt.block_kind == "cycle_detected"

    def test_reserve_hop_cycle_blocks_trajectory_state(self, ops_db):
        """Hop-Ebene (backend/trajectory_budget.reserve_hop): A->B->A blockt
        hart und setzt die Trajectory auf state='blocked' (fail-closed)."""
        root = _unique("t08-hop-cycle")
        tid = tb.ensure_trajectory(root_ticket_id=root, db_path=ops_db)["trajectory_id"]
        assert tb.reserve_hop(tid, "agent-a", "delegation_switch",
                              root_ticket_id=root, db_path=ops_db)["allowed"]
        assert tb.reserve_hop(tid, "agent-b", "delegation_switch",
                              root_ticket_id=root, db_path=ops_db)["allowed"]
        cycle = tb.reserve_hop(tid, "agent-a", "delegation_switch",
                               root_ticket_id=root, db_path=ops_db)
        assert not cycle["allowed"]
        assert cycle["reason"] == "CYCLE_DETECTED"
        row = tb.get_trajectory(tid, db_path=ops_db)
        assert row["state"] == "blocked"
        assert int(row["hops_used"]) < int(row["max_hops"])  # Zyklus VOR Hop-Cap
        # Eine geblockte Trajectory laesst KEINEN weiteren Hop zu
        denied = tb.reserve_hop(tid, "agent-c", "delegation_switch",
                                root_ticket_id=root, db_path=ops_db)
        assert not denied["allowed"]
        assert denied["reason"] == "TRAJECTORY_BLOCKED"


# ---------------------------------------------------------------------------
# S2 — DEEP-RECURSION-BOMB (harter Abbruch exakt an der max_hops-Grenze)
# ---------------------------------------------------------------------------

class TestS2DeepRecursionBomb:

    def test_depth_cap_ssot_consistency(self):
        """_delegation_depth_cap liest die EINE SSOT (backend/trajectory_budget,
        W3-D) — keine zweite Wahrheit in delegation/delegation_trajectory."""
        cap = traj_mod._delegation_depth_cap()
        assert cap == int(tb.MAX_DELEGATION_DEPTH)          # SSOT trajectory_budget.py
        assert cap == int(traj_mod._SSOT_MAX_DELEGATION_DEPTH)
        assert cap == int(delegation._MAX_DELEGATION_DEPTH)  # Konsument delegation.py
        assert cap >= 1

    def test_chain_admission_boundary_exact(self, ops_db, fake_kader):
        """Verschachtelte Delegation bis max_hops+1: Hop max_hops wird abgelehnt,
        Hop max_hops-1 ist noch erlaubt (Root-Agent zaehlt als erster Schritt)."""
        cap = traj_mod._delegation_depth_cap()
        root = _unique("t08-depth")
        tid = tb.ensure_trajectory(root_ticket_id=root, db_path=ops_db)["trajectory_id"]

        outcomes = []
        for hop_no in range(1, cap + 2):
            ziel = f"agent-d{hop_no:02d}"
            res = _engine_admit_hop("agent-root", ziel, tid, root, ops_db)
            outcomes.append((hop_no, res))
            if not res["allowed"]:
                break  # sofortiger Stopp: nach dem Block wird kein Hop mehr versucht

        allowed = [n for n, res in outcomes if res["allowed"]]
        blocked = [(n, res) for n, res in outcomes if not res["allowed"]]
        # Hop 1 .. max_hops-1 erlaubt
        assert allowed == list(range(1, cap))
        # exakt EIN Block, und zwar bei Hop max_hops
        assert len(blocked) == 1
        assert blocked[0][0] == cap
        assert blocked[0][1]["reason"] == "DEPTH_EXCEEDED"
        # die geblockte Delegation verbraucht keinen Hop (F22)
        row = tb.get_trajectory(tid, db_path=ops_db)
        assert int(row["hops_used"]) == cap - 1
        assert int(row["hops_used"]) < int(row["max_hops"])

    def test_real_delegation_path_depth_block(self, ops_db, fake_kader):
        """Der ECHTE _execute_delegation-Pfad blockt bei Chain-Laenge >= max_hops
        mit einem DEPTH_EXCEEDED-Block-Receipt (delegation.py:1529-1531)."""
        cap = traj_mod._delegation_depth_cap()
        root = _unique("t08-depth-real")
        tid = tb.ensure_trajectory(root_ticket_id=root, db_path=ops_db)["trajectory_id"]
        # Chain bis zur Grenze aufbauen (Root + cap-1 Delegationen => Laenge cap)
        for hop_no in range(1, cap):
            ziel = f"agent-e{hop_no:02d}"
            res = _engine_admit_hop("agent-root", ziel, tid, root, ops_db)
            assert res["allowed"], res
        assert len(traj_mod._get_chain(tid)) == cap

        receipt = delegation._execute_delegation(
            "agent-root",
            {"ziel_agent": "agent-a", "auftrag": "ein Hop zu tief",
             "root_ticket_id": root},
            "omniroute", [],
            origin_session_id=_unique("sess-08-depth"),
        )
        assert isinstance(receipt, traj_mod.DelegationReceipt)
        assert receipt.status == "blocked"
        assert receipt.reason == "DEPTH_EXCEEDED"
        assert receipt.block_kind == "depth_exceeded"
        assert receipt.trajectory_id == tid
        # kein Hop verbraucht, state bleibt aktiv (Block ist Admission, kein Verbrauch)
        row = tb.get_trajectory(tid, db_path=ops_db)
        assert int(row["hops_used"]) == cap - 1
        assert row["state"] == "active"

    def test_pure_hop_cap_exactly_at_boundary(self, ops_db):
        """SSOT trajectory_budget.reserve_hop: max_hops Hops sind erlaubt,
        Hop max_hops+1 -> DEPTH_EXCEEDED + state='blocked' (Root zaehlt hier
        nicht als Schritt — Zaehl-Basis dokumentiert im Bericht)."""
        cap = traj_mod._delegation_depth_cap()
        root = _unique("t08-pure")
        tid = tb.ensure_trajectory(root_ticket_id=root, db_path=ops_db)["trajectory_id"]
        for i in range(1, cap + 1):
            hop = tb.reserve_hop(tid, f"agent-p{i:02d}", "delegation_switch",
                                 root_ticket_id=root, db_path=ops_db)
            assert hop["allowed"], hop
            assert int(hop["hops_used"]) == i
        over = tb.reserve_hop(tid, "agent-p-over", "delegation_switch",
                              root_ticket_id=root, db_path=ops_db)
        assert not over["allowed"]
        assert over["reason"] == "DEPTH_EXCEEDED"
        assert int(over["hops_used"]) == cap
        assert int(over["max_hops"]) == cap
        row = tb.get_trajectory(tid, db_path=ops_db)
        assert row["state"] == "blocked"
        assert int(row["hops_used"]) == cap

    def test_finalize_trajectory_terminal_states(self, ops_db):
        """_finalize_trajectory: 'done' -> completed; geblockte Trajectory bleibt
        geblockt (R-B3: kein Heben von blocked auf completed/failed);
        'cancelled' ist ein eigener terminaler State."""
        # 1) aktive Trajectory abschliessen
        root_ok = _unique("t08-fin-ok")
        tid_ok = tb.ensure_trajectory(root_ticket_id=root_ok, db_path=ops_db)["trajectory_id"]
        traj_mod._put_chain(tid_ok, ("agent-root", "agent-f1"), task_id="t08-fin-task")
        assert traj_mod._trajectory_for_task("t08-fin-task") == tid_ok
        traj_mod._finalize_trajectory(tid_ok, "t08-fin-task", status="done")
        assert tb.get_trajectory(tid_ok, db_path=ops_db)["state"] == "completed"
        assert traj_mod._trajectory_for_task("t08-fin-task") == ""
        assert tid_ok not in traj_mod._TRAJECTORY_ACTIVE

        # 2) geblockte Trajectory: Abschluss darf blocked NICHT aufheben
        root_bl = _unique("t08-fin-blocked")
        tid_bl = tb.ensure_trajectory(root_ticket_id=root_bl, db_path=ops_db)["trajectory_id"]
        tb.reserve_hop(tid_bl, "agent-x", "delegation_switch",
                       root_ticket_id=root_bl, db_path=ops_db)
        tb.reserve_hop(tid_bl, "agent-y", "delegation_switch",
                       root_ticket_id=root_bl, db_path=ops_db)
        assert not tb.reserve_hop(tid_bl, "agent-x", "delegation_switch",
                                  root_ticket_id=root_bl, db_path=ops_db)["allowed"]
        assert tb.get_trajectory(tid_bl, db_path=ops_db)["state"] == "blocked"
        traj_mod._finalize_trajectory(tid_bl, None, status="done")
        assert tb.get_trajectory(tid_bl, db_path=ops_db)["state"] == "blocked"

        # 3) Watchdog-Abbruch als eigener terminaler State
        root_c = _unique("t08-fin-cancel")
        tid_c = tb.ensure_trajectory(root_ticket_id=root_c, db_path=ops_db)["trajectory_id"]
        traj_mod._finalize_trajectory(tid_c, None, status="cancelled")
        assert tb.get_trajectory(tid_c, db_path=ops_db)["state"] == "cancelled"


# ---------------------------------------------------------------------------
# S3 — TOKEN-/COST-CAP MITTEN IM LAUF (Hop 3 von 4)
# ---------------------------------------------------------------------------

class TestS3BudgetCapMidRun:

    def test_budget_bank_task_cap_stops_before_hop3(self, budget_db):
        """BudgetBank + check_budget_gate: Ticket ueberschreitet sein Einzel-
        Budget nach Hop 2 von 4 — Hop 3 wird am Gate abgelehnt, der LLM-Stub
        wird NICHT mehr aufgerufen, es bleibt bei 2 Calls."""
        llm = LlmCallStub()
        parent = _unique("t08-parent")
        sub1 = _unique("t08-sub")
        sub2 = _unique("t08-sub")
        plan = rbe.allocate_task_budget_to_subagents(
            parent_task_id=parent,
            total_token_budget=2000,
            subtasks=[
                {"id": sub1, "agent_id": "ag08-h", "mandate": "plain analysis text",
                 "complexity": "low"},
                {"id": sub2, "agent_id": "ag08-h2", "mandate": "second subtask",
                 "complexity": "low"},
            ],
            db_path=budget_db,
        )
        assert plan.get("status") != "blocked", plan
        sub_alloc = next(a for a in plan["allocations"] if a["subtask_id"] == sub1)
        ticket_cap = int(sub_alloc["token_budget"])
        assert ticket_cap == 850  # Pool 1700 (2000 ./. 15% Orchestrator-Reserve) / 2

        bank = rbe.BudgetBank(db_path=budget_db)
        est_tok, est_eur = 350, 0.001
        hop_results = []
        for hop_no in range(1, 5):
            gate = rbe.check_budget_gate(
                "ag08-h", task_id=sub1,
                estimated_tokens=est_tok, estimated_cost_eur=est_eur,
                db_path=budget_db,
            )
            if not gate.get("allowed", False):
                hop_results.append(("blocked", hop_no, gate))
                continue  # sofortiger Stopp fuer diesen Hop: KEIN LLM-Call
            res = bank.reserve("ag08-h", task_id=sub1,
                               estimated_tokens=est_tok, estimated_cost_eur=est_eur)
            if not res.get("allowed", False):
                hop_results.append(("blocked", hop_no, res))
                continue
            llm()  # <-- der einzige Ort, an dem ein echter Provider-Call stünde
            settle = bank.settle(res["reservation_id"],
                                 actual_tokens=350, cost_eur=0.001)
            assert settle["status"] == "settled", settle
            hop_results.append(("ok", hop_no, res))

        # Hop 1 + 2 ausgefuehrt, Hop 3 UND 4 geblockt — Zaehler bleibt bei 2
        assert [state for state, _, _ in hop_results] == ["ok", "ok", "blocked", "blocked"]
        blocked_hop, blocked_gate = 3, hop_results[2][2]
        assert blocked_hop == 3
        assert blocked_gate["error_code"] == "TASK_TOKEN_BUDGET_EXCEEDED"
        assert "ag08-h" == blocked_gate["agent_id"] or sub1 in str(blocked_gate.get("reason", ""))
        assert llm.calls == 2  # kein weiterer LLM-Call nach dem Budget-Block

        # sauberer Budget-Block-Status: Ticket-Ledger steht auf 2x350=700
        with rbe._get_conn(budget_db) as conn:  # noqa: SLF001
            trow = conn.execute(
                "SELECT tokens_used, cost_used_eur FROM task_budget_allocations WHERE task_id = ?",
                (sub1,),
            ).fetchone()
            assert int(trow["tokens_used"]) == 700
            res_rows = conn.execute(
                "SELECT status, COUNT(*) AS n FROM budget_reservations WHERE task_id = ? "
                "GROUP BY status", (sub1,),
            ).fetchall()
        statuses = {str(r["status"]): int(r["n"]) for r in res_rows}
        assert statuses.get("settled") == 2
        assert statuses.get("reserved", 0) == 0  # Hop 3 hat KEINE Zeile angelegt

        # Rollen-Cap nicht gesprengt: ag08-h bleibt unter dem Tagesbudget
        usage = rbe.get_role_usage_today("ag08-h", db_path=budget_db)
        assert usage["is_exceeded"] is False
        assert usage["budget_status"] != "paused_budget"

        # atomarer Reserve-Pfad verweigert Hop 3 identisch (TOCTOU-sicher)
        direct = bank.reserve("ag08-h", task_id=sub1,
                              estimated_tokens=est_tok, estimated_cost_eur=est_eur)
        assert not direct["allowed"]
        assert direct["error_code"] == "TASK_TOKEN_BUDGET_EXCEEDED"

    def test_dispatcher_trajectory_token_cap_midrun(self, ops_db):
        """core_dispatcher._reserve via dispatch_budget_cache: Token-Cap der
        Trajectory sprengt bei Hop 3 von 4 — Dispatcher-Loop stoppt VOR dem
        LLM-Stub (Zaehler bleibt 2), Trajectory wird hart geblockt."""
        llm = LlmCallStub()
        root = _unique("t08-disp")  # gleichzeitig task_id/Root des Dispatches
        tid = tb.ensure_trajectory(root_ticket_id=root, max_tokens=800,
                                   db_path=ops_db)["trajectory_id"]
        est = 300
        hop_results = []
        for hop_no in range(1, 5):
            agent = f"ag08-h{hop_no}"
            r = dispatch_budget_cache._reserve_trajectory_budget_sync(
                root, agent, est, reason=f"llm_call:{agent}",
            )
            if not r.get("allowed", False):
                hop_results.append(("blocked", hop_no, r))
                continue  # Dispatcher-Verhalten: blockiert, kein Provider-Call
            assert r["trajectory_id"] == tid
            assert r["reservation_id"]
            assert r["source_key"] == f"{agent}:{est}"
            llm()
            settle = tb.finalize_tokens(
                tid, source_key=r["source_key"], actual_tokens=350,
                outcome="settled", reason="dispatch_success",
            )
            assert settle["status"] == "settled", settle
            hop_results.append(("ok", hop_no, r))

        assert [s for s, _, _ in hop_results] == ["ok", "ok", "blocked", "blocked"]
        assert llm.calls == 2  # KEIN weiterer LLM-Call nach Hop-3-Block
        third = hop_results[2][2]
        assert third["stage"] == "tokens"
        assert third["reason"] == "TOKEN_CAP_REACHED"
        assert third["trajectory_id"] == tid
        fourth = hop_results[3][2]
        assert fourth["stage"] == "hop"
        assert fourth["reason"] == "TRAJECTORY_BLOCKED"

        row = tb.get_trajectory(tid, db_path=ops_db)
        assert row["state"] == "blocked"  # Cap-Ueberschreitung persistiert
        assert int(row["tokens_used"]) == 700  # 2x (350 actual - 300 Est) + Est-Buchung
        with tb._connect(ops_db) as conn:  # noqa: SLF001
            pending = conn.execute(
                "SELECT COUNT(*) AS n FROM trajectory_token_reservations "
                "WHERE trajectory_id = ? AND status = 'pending'", (tid,),
            ).fetchone()
        assert int(pending["n"]) == 0  # Hop 3 hat keine Reservierung hinterlassen

    def test_settlement_failure_pauses_role_fail_closed(self, tmp_path, monkeypatch):
        """core_dispatcher._settle_confirmed/_mark_budget_settlement_failed:
        nur ein echtes status='settled' gilt als abgerechnet; ein not_found-
        Settlement markiert den Dispatch als Fehler und pausiert die Rolle in
        der SSOT (role_budget_policies.status='paused_budget') — danach
        verweigert BudgetBank jede Reservierung (HITL noetig)."""
        bud = str(tmp_path / "budget_settle_08.db")
        rbe.init_budget_tables(bud)
        monkeypatch.setattr(rbe, "BUDGET_DB_PATH", bud)

        ok_res = {}
        assert core_dispatcher._settle_confirmed(
            ok_res, {"status": "settled", "reason": ""}, "ag08-a") is True

        agent = "ag08-b"
        bad_res = {}
        assert core_dispatcher._settle_confirmed(
            bad_res, {"status": "not_found", "reservation_id": "res-x"}, agent) is False
        assert bad_res["status"] == "error"
        assert bad_res["error_code"] == "BUDGET_SETTLEMENT_FAILED"
        assert bad_res["budget_status"] == "paused_budget"

        # Rolle steht in der SSOT auf paused_budget (fail-closed, HITL)
        policy = rbe.get_role_budget_policy(agent)
        assert policy["status"] == "paused_budget"

        bank = rbe.BudgetBank(db_path=bud)
        gate = bank.check(agent, estimated_tokens=10, estimated_cost_eur=0.001)
        assert not gate["allowed"]
        assert gate["error_code"] == "ROLE_PAUSED_BUDGET"
        reserve = bank.reserve(agent, estimated_tokens=10, estimated_cost_eur=0.001)
        assert not reserve["allowed"]
        assert reserve["error_code"] == "ROLE_PAUSED_BUDGET"


# ---------------------------------------------------------------------------
# S1-Zusatz — HANDOFF-PFAD (delegation.py)
# ---------------------------------------------------------------------------

class TestS1HandoffPath:

    def test_child_handoff_envelope_signed_and_verifiable(self):
        """_create_child_handoff_envelope: signiertes Kind-Envelope (phase=
        dispatched) mit HMAC; Verifikation gegen das Speicherformat besteht,
        manipulierter Hash schlaegt fehl (fail-closed)."""
        env = delegation._create_child_handoff_envelope(
            task_id="t08-child-1",
            from_agent="agent-a",
            to_agent="agent-b",
            deliverables={"status": "done", "result": "ergebnis"},
            acceptance_criteria="Akzeptanzkriterium erfuellt",
            trace_id="trace-08-abc",
            session_id="sess-08-handoff",
            signed_payload={"correlation_id": "corr-08-1"},
        )
        assert env["phase"] == "dispatched"
        assert str(env["payload_hash"]).startswith("hmac-sha256:")
        assert env["correlation_id"] == "corr-08-1"
        assert env["status"] == "pending_acceptance"
        typed = HandoffEnvelope.model_validate(env["envelope"])
        assert handoff_desk.verify_envelope(typed, env["payload_hash"]) is True
        # manipulierter Hash wird verworfen (kein scheinhaeft gueltiger Envelope)
        assert handoff_desk.verify_envelope(typed, "hmac-sha256:" + "0" * 64) is False

    def test_resolve_handoff_criteria_missing_fails_closed(self):
        """Fehlende Akzeptanzkriterien sind ein harter Fehler — kein erfundenes
        Auftraggeber-Kriterium (N11-F06)."""
        with pytest.raises(ValueError, match="ACCEPTANCE_CRITERIA_MISSING"):
            traj_mod._resolve_handoff_criteria("", "agent-a", "t08-x")
        with pytest.raises(ValueError, match="ACCEPTANCE_CRITERIA_MISSING"):
            traj_mod._resolve_handoff_criteria(None, "agent-a", "t08-x")  # type: ignore[arg-type]
        assert traj_mod._resolve_handoff_criteria(
            "Explizites Kriterium", "agent-a", "t08-x") == "Explizites Kriterium"