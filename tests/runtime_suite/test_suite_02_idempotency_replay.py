# -*- coding: utf-8 -*-
"""Deep-Runtime-Suite, Agent 02 — Idempotenz, Replay, Deduplizierung.

Strikt isoliert: jede SQLite-DB liegt unter ``tmp_path``; Produktiv-State
(data/, .env, Container, Sidecars) wird nie gelesen oder geschrieben.
Produktivmodule werden nur direkt (In-Process) aufgerufen, keine Provider-、
Netzwerk- oder Docker-Calls.
"""
from __future__ import annotations

import logging
import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from types import SimpleNamespace
from typing import Any, Dict, List

import pytest

from archon.core import delegation_lifecycle as life
from backend import operations_api as ops_api
from backend import operations_kanban_crud as kanban_crud
from backend import role_budget_engine as rbe

AGENT = "suite02-agent"
TASK = "t-suite02-ticket"


# ---------------------------------------------------------------------------
# Fixtures / Helfer
# ---------------------------------------------------------------------------

@pytest.fixture
def budget_db(tmp_path) -> str:
    """Frische Budget-DB je Test, inkl. echtem Produktiv-Schema."""
    db = str(tmp_path / "budget.db")
    rbe.init_budget_tables(db_path=db)
    return db


def _seed_task_budget(db: str, task_id: str = TASK) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO task_budget_allocations "
            "(task_id, agent_id, token_budget, tokens_used, cost_limit_eur, "
            " cost_used_eur, created_at, updated_at) "
            "VALUES (?, ?, 10000, 0, 50.0, 0, '2026-11-30', '2026-11-30')",
            (task_id, AGENT),
        )


def _ledger(db: str, agent_id: str = AGENT) -> Dict[str, float]:
    with closing(sqlite3.connect(db)) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT COALESCE(SUM(tokens_used), 0) AS tok, "
            "COALESCE(SUM(cost_eur), 0.0) AS eur, "
            "COALESCE(SUM(dispatch_count), 0) AS disp "
            "FROM role_daily_budget_ledger WHERE agent_id = ?",
            (agent_id,),
        ).fetchone()
    return {"tokens": int(row["tok"]), "eur": float(row["eur"]), "disp": int(row["disp"])}


def _task_allocation(db: str, task_id: str = TASK) -> Dict[str, float]:
    with closing(sqlite3.connect(db)) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT tokens_used, cost_used_eur FROM task_budget_allocations WHERE task_id = ?",
            (task_id,),
        ).fetchone()
    return {"tokens": int(row["tokens_used"]), "eur": float(row["cost_used_eur"])}


def _idem_rows(db: str) -> List[str]:
    with closing(sqlite3.connect(db)) as conn:
        return [str(r[0]) for r in conn.execute(
            "SELECT idempotency_key FROM budget_idempotency"
        ).fetchall()]


@pytest.fixture
def kanban_db(tmp_path, monkeypatch):
    """Tmp-DB + Monkeypatch des Kanban-Connectors und des Broadcasts."""
    db = str(tmp_path / "kanban.db")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executescript(
            """
            CREATE TABLE tasks (
                id TEXT PRIMARY KEY, title TEXT, assignee TEXT, status TEXT,
                result TEXT, completed_at TEXT, started_at TEXT, block_kind TEXT
            );
            CREATE TABLE task_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT,
                kind TEXT, payload TEXT, created_at TEXT
            );
            """
        )

    def _conn(*_args: Any, **_kwargs: Any) -> sqlite3.Connection:
        # Kein eigener timeout: SSOT busy_timeout (5000 ms) gilt auch hier.
        conn = sqlite3.connect(db)
        conn.row_factory = sqlite3.Row
        return conn

    broadcasts: List[Any] = []

    class _CoreStub:
        logger = logging.getLogger("suite02-lifecycle")

        @staticmethod
        def broadcast_event(name: str, payload: Dict[str, Any]) -> None:
            broadcasts.append((name, payload))

    monkeypatch.setattr(ops_api, "_get_kanban_connection", _conn)
    monkeypatch.setattr(kanban_crud, "_deps", lambda: SimpleNamespace(get_kanban_connection=_conn))
    monkeypatch.setattr(life, "_core", lambda: _CoreStub)
    return db, broadcasts


def _seed_kanban_task(db: str, task_id: str, status: str = "in_progress") -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO tasks (id, title, assignee, status) VALUES (?, ?, ?, ?)",
            (task_id, "Suite02-Ticket", "suite02-agent", status),
        )


def _task_row(db: str, task_id: str) -> Dict[str, Any]:
    with closing(sqlite3.connect(db)) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return dict(row) if row else {}


def _events(db: str, task_id: str, kind: str) -> List[Dict[str, Any]]:
    with closing(sqlite3.connect(db)) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT kind, payload FROM task_events WHERE task_id = ? AND kind = ? ORDER BY id",
            (task_id, kind),
        ).fetchall()
    return [dict(r) for r in rows]


# ===========================================================================
# Szenario 1 — doppelter Webhook / Replay-Angriff (Budget-Idempotenz)
# ===========================================================================

def test_webhook_replay_dreimal_record_budget_usage_nur_einmal_gebucht(budget_db):
    """Drei identische Webhook-Deliveries -> genau eine Ledger-Buchung."""
    _seed_task_budget(budget_db)

    results = [
        rbe.record_budget_usage(
            agent_id=AGENT,
            tokens_used=500,
            cost_eur=1.25,
            task_id=TASK,
            db_path=budget_db,
            idempotency_key="webhook-req-0042",
        )
        for _ in range(3)
    ]

    assert results[0]["status"] == "settled"
    assert results[0].get("idempotent_replay") is not True
    for replay in results[1:]:
        assert replay["idempotent_replay"] is True
        assert replay["status"] == results[0]["status"]
        assert replay["tokens_used"] == results[0]["tokens_used"]
        assert replay["cost_eur"] == results[0]["cost_eur"]
        assert replay["agent_id"] == results[0]["agent_id"]
        assert replay["task_id"] == results[0]["task_id"]

    assert _ledger(budget_db) == {"tokens": 500, "eur": 1.25, "disp": 1}
    assert _task_allocation(budget_db) == {"tokens": 500, "eur": 1.25}
    assert _idem_rows(budget_db) == ["webhook-req-0042"]


def test_settle_replay_liefert_gecachtes_ergebnis_bei_geaendertem_payload(budget_db):
    """settle() muss bei gleichem Key auch abweichende Payloads nicht buchen."""
    bank = rbe.BudgetBank(db_path=budget_db)
    key = "settle-req-0007"
    first = bank.settle(
        None, actual_tokens=100, cost_eur=0.10, agent_id=AGENT, task_id=None,
        idempotency_key=key,
    )
    second = bank.settle(
        None, actual_tokens=99999, cost_eur=999.0, agent_id="anderer-agent",
        task_id="anderes-ticket", idempotency_key=key,
    )

    assert first["status"] == "settled"
    assert second["idempotent_replay"] is True
    assert second["tokens_used"] == 100
    assert second["cost_eur"] == pytest.approx(0.10)
    assert second["agent_id"] == AGENT
    assert second["task_id"] is None
    assert _ledger(budget_db) == {"tokens": 100, "eur": 0.10, "disp": 1}
    assert _ledger(budget_db, "anderer-agent") == {"tokens": 0, "eur": 0.0, "disp": 0}


def test_reservierung_settle_replay_settlet_nur_einmal(budget_db):
    """Reserve -> settle mit gleichem Key dreimal: Reservation genau einmal settled."""
    _seed_task_budget(budget_db)
    bank = rbe.BudgetBank(db_path=budget_db)
    res = bank.reserve(AGENT, task_id=TASK, estimated_tokens=300, estimated_cost_eur=0.75)
    assert res["allowed"] is True
    rid = res["reservation_id"]

    results = [
        bank.settle(rid, actual_tokens=300, cost_eur=0.75,
                    task_id=TASK, idempotency_key="res-replay-0001")
        for _ in range(3)
    ]
    assert results[0]["status"] == "settled"
    assert all(r.get("idempotent_replay") is True for r in results[1:])

    with closing(sqlite3.connect(budget_db)) as conn:
        state = conn.execute(
            "SELECT status FROM budget_reservations WHERE reservation_id = ?", (rid,)
        ).fetchone()[0]
    assert state == "settled"
    assert _ledger(budget_db) == {"tokens": 300, "eur": 0.75, "disp": 1}


def test_paralleler_replay_drei_threads_exakt_once(budget_db):
    """Gleichzeitige Deliveries: BEGIN IMMEDIATE darf nur eine Buchung zulassen."""
    _seed_task_budget(budget_db)
    barrier = threading.Barrier(3)

    def _deliver(_: int) -> Dict[str, Any]:
        barrier.wait(timeout=20)
        return rbe.record_budget_usage(
            agent_id=AGENT, tokens_used=200, cost_eur=0.50, task_id=TASK,
            db_path=budget_db, idempotency_key="parallel-req-0009",
        )

    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(_deliver, range(3)))

    # Gecachte Replays behalten status='settled' und tragen idempotent_replay=True.
    assert sum(1 for r in results if r.get("idempotent_replay") is not True) == 1
    assert sum(1 for r in results if r.get("idempotent_replay") is True) == 2
    assert _ledger(budget_db) == {"tokens": 200, "eur": 0.50, "disp": 1}
    assert _idem_rows(budget_db) == ["parallel-req-0009"]


def test_unterschiedliche_request_ids_buchen_jeweils(budget_db):
    """Negativkontrolle: Dedup ist key-basiert, keine globale Unterdrückung."""
    _seed_task_budget(budget_db)
    for key in ("req-A", " req-A ", "req-B"):
        rbe.record_budget_usage(
            agent_id=AGENT, tokens_used=100, cost_eur=0.25, task_id=TASK,
            db_path=budget_db, idempotency_key=key,
        )

    # ' req-A ' wird per strip() auf denselben Key wie 'req-A' normalisiert.
    assert sorted(_idem_rows(budget_db)) == ["req-A", "req-B"]
    assert _ledger(budget_db) == {"tokens": 200, "eur": 0.50, "disp": 2}


def test_idempotenz_ist_pro_db_isoliert(budget_db, tmp_path):
    """Gleicher Key in einer zweiten DB darf nicht gecacht werden."""
    other_db = str(tmp_path / "other_budget.db")
    rbe.init_budget_tables(db_path=other_db)

    a = rbe.record_budget_usage(
        agent_id=AGENT, tokens_used=10, cost_eur=0.01,
        db_path=budget_db, idempotency_key="tenant-key-1",
    )
    b = rbe.record_budget_usage(
        agent_id=AGENT, tokens_used=10, cost_eur=0.01,
        db_path=other_db, idempotency_key="tenant-key-1",
    )

    assert a["status"] == "settled"
    assert b["status"] == "settled"
    assert b.get("idempotent_replay") is not True
    assert _ledger(budget_db)["disp"] == 1
    assert _ledger(other_db)["disp"] == 1


# ===========================================================================
# Szenario 2 — Out-of-Order-Callbacks nach Timeout-Abbruch
# ===========================================================================

def test_timeout_setzt_terminal_cancelled_und_ist_idempotent(kanban_db):
    """_mark_delegation_task_timed_out: cancelled + genau ein cancelled-Event."""
    db, broadcasts = kanban_db
    _seed_kanban_task(db, TASK)

    assert life._mark_delegation_task_timed_out(TASK, "worker haengt") is True
    assert life._mark_delegation_task_timed_out(TASK, "zweiter Timeout") is False

    row = _task_row(db, TASK)
    assert row["status"] == "cancelled"
    assert row["result"] == "DELEGATION-TIMEOUT: worker haengt"
    assert row["completed_at"]
    assert len(_events(db, TASK, "cancelled")) == 1
    assert len(broadcasts) == 1


def test_spaeter_blocked_callback_ueberschreibt_cancelled_nicht(kanban_db):
    """Verspaeteter Spawn-Failure-Callback darf cancelled nicht auf blocked setzen."""
    db, _ = kanban_db
    _seed_kanban_task(db, TASK)
    assert life._mark_delegation_task_timed_out(TASK, "timeout") is True

    life._mark_delegation_blocked(TASK, "worker_spawn_failed")

    row = _task_row(db, TASK)
    assert row["status"] == "cancelled"
    assert row["result"] == "DELEGATION-TIMEOUT: timeout"
    assert row["block_kind"] is None


def test_spaeter_done_callback_ueberschreibt_cancelled_nicht(kanban_db):
    """Spaeter Subagenten-Erfolg (done) wird vom Terminal-State-Guard blockiert."""
    db, _ = kanban_db
    _seed_kanban_task(db, TASK)
    assert life._mark_delegation_task_timed_out(TASK, "timeout") is True

    with pytest.raises(Exception) as exc:
        kanban_crud._update_task_status_db(
            task_id=TASK, new_status="done", result="SPAETES ERGEBNIS", force=False,
            actor="subagent", reason="late callback",
        )
    assert getattr(exc.value, "status_code", None) == 409

    row = _task_row(db, TASK)
    assert row["status"] == "cancelled"
    assert row["result"] == "DELEGATION-TIMEOUT: timeout"
    assert _events(db, TASK, "status_changed") == []


def test_spaeter_timeout_nach_blocked_ueberschreibt_blocked_nicht(kanban_db):
    """Umgekehrte Reihenfolge: blocked durch Timeout-Callback nicht überschreiben."""
    db, _ = kanban_db
    _seed_kanban_task(db, TASK)

    life._mark_delegation_blocked(TASK, "spawn fehlgeschlagen")
    assert _task_row(db, TASK)["status"] == "blocked"
    assert life._mark_delegation_task_timed_out(TASK, "zu spaeter Timeout") is False
    assert _task_row(db, TASK)["status"] == "blocked"
    assert _events(db, TASK, "cancelled") == []


def test_blocked_guard_greift_auf_live_task(kanban_db):
    """Positivkontrolle: echter Spawn-Failure auf in_progress setzt blocked."""
    db, _ = kanban_db
    _seed_kanban_task(db, TASK)
    life._mark_delegation_blocked(TASK, "spawn fehlgeschlagen")
    row = _task_row(db, TASK)
    assert row["status"] == "blocked"
    assert row["block_kind"] == "worker_spawn_failed"


def test_dokumentierter_reopen_cancelled_nach_todo_bleibt_erlaubt(kanban_db):
    """Produktionsinvariante: Reopen cancelled->todo ist bewusst erlaubt."""
    db, _ = kanban_db
    _seed_kanban_task(db, TASK)
    assert life._mark_delegation_task_timed_out(TASK, "timeout") is True

    kanban_crud._update_task_status_db(
        task_id=TASK, new_status="todo", result=None, force=False,
        actor="operator", reason="bewusster Reopen",
    )
    row = _task_row(db, TASK)
    assert row["status"] == "todo"
    assert row["completed_at"] is None
