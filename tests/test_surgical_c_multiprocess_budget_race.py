# -*- coding: utf-8 -*-
"""Chirurgischer Test-Nachschlag C: echter OS-Prozess-Race auf Budget-DB.

Mehrere ``multiprocessing``-Prozesse reservieren GLEICHZEITIG gegen dieselbe
isolierte SQLite-Temp-DB über die echte ``BudgetBank.reserve()``
(``BEGIN IMMEDIATE`` + ``busy_timeout`` aus der SSOT). Erwartung:
  * 0 SQLITE_BUSY-/Locked-Crashs (weder Exception noch versteckt im Result),
  * keine Budget-Überziehung — höchstens das harte Cap wird reserviert.

Kein Thread-Simulacrum, kein Container, keine Produktiv-DB.
"""
from __future__ import annotations

import datetime
import multiprocessing as mp
import sqlite3

import pytest

from backend import role_budget_engine as rbe
from backend.role_budget_engine import (
    BudgetBank,
    init_budget_tables,
    set_role_budget_policy,
)

AGENT = "surgical-race-agent"
TASK = "t-surgical-race"
N_WORKERS = 8
RESERVE_TOKENS = 200
RESERVE_EUR = 1.0
TOKEN_CAP = 1000          # set_role_budget_policy floor = 1000
EUR_CAP = 5.0
MAX_ALLOWED = 5

_BUSY_MARKERS = (
    "database is locked",
    "database table is locked",
    "sqlite_busy",
    "sqlite_busyerror",
    "database schema is locked",
)


def _reserve_worker(db_path: str, queue) -> None:
    """Top-level (pickelbar) — läuft in einem echten Kind-Prozess."""
    try:
        result = BudgetBank(db_path=db_path).reserve(
            agent_id=AGENT,
            task_id=TASK,
            estimated_tokens=RESERVE_TOKENS,
            estimated_cost_eur=RESERVE_EUR,
            node_id=f"node-{mp.current_process().pid}",
        )
        queue.put({"ok": True, "result": result})
    except BaseException as exc:  # Kind muss immer antworten, sonst hängt der Test
        queue.put({"ok": False, "error": f"{type(exc).__name__}: {exc}"})


def _alloc_task_row(db_path: str) -> None:
    now = datetime.datetime.now().isoformat()
    with rbe._get_conn(db_path) as conn:
        conn.execute(
            "INSERT INTO task_budget_allocations "
            "(task_id, parent_task_id, agent_id, token_budget, tokens_used, "
            " cost_limit_eur, cost_used_eur, complexity_weight, budget_share_pct, "
            " allow_autonomous_hiring, status, created_at, updated_at) "
            "VALUES (?, NULL, ?, ?, 0, ?, 0.0, 1.0, 100.0, 0, 'active', ?, ?)",
            (TASK, AGENT, TOKEN_CAP, EUR_CAP, now, now),
        )
        conn.commit()


def test_multiprocess_budget_race_no_busy_no_overrun(tmp_path, monkeypatch):
    monkeypatch.delenv("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", raising=False)
    monkeypatch.delenv("ARCHON_ALLOW_HARD_CAP_OFF", raising=False)
    # Geprueft wird die Rollengrenze (5 EUR). Das kleinere Tagesbudget aller Agenten hat eigene Tests.
    monkeypatch.setenv("ARCHON_BUDGET_OVERRIDE", "true")

    db = str(tmp_path / "budget.db")
    init_budget_tables(db)
    set_role_budget_policy(
        agent_id=AGENT,
        daily_token_budget=TOKEN_CAP,
        daily_cost_limit_eur=EUR_CAP,
        monthly_cost_limit_eur=EUR_CAP * 10,
        hard_cap_enabled=True,
        db_path=db,
    )
    _alloc_task_row(db)

    ctx = mp.get_context("spawn")
    queue = ctx.Queue()
    processes = [
        ctx.Process(target=_reserve_worker, args=(db, queue), name=f"surgical-budget-{i}")
        for i in range(N_WORKERS)
    ]
    for proc in processes:
        proc.start()
    outputs = [queue.get(timeout=60) for _ in processes]
    for proc in processes:
        proc.join(timeout=30)

    # 0 SQLITE_BUSY-Crashs: alle Kinder sauber beendet, keine Exception, kein
    # versteckter Lock-Fehler in einer BudgetBank-Rückgabe.
    assert [p.exitcode for p in processes] == [0] * N_WORKERS
    for out in outputs:
        assert out["ok"] is True, out
        text = str(out["result"]).lower()
        assert not any(marker in text for marker in _BUSY_MARKERS), out

    allowed = [o["result"] for o in outputs if o["result"].get("allowed")]
    denied = [o["result"] for o in outputs if not o["result"].get("allowed")]
    assert len(allowed) == MAX_ALLOWED, (allowed, denied)
    assert len(denied) == N_WORKERS - MAX_ALLOWED
    assert {d.get("error_code") for d in denied} <= {
        "ROLE_TOKEN_BUDGET_EXCEEDED", "ROLE_EUR_BUDGET_EXCEEDED",
        "TASK_TOKEN_BUDGET_EXCEEDED", "TASK_EUR_BUDGET_EXCEEDED",
    }

    # Keine Budget-Überziehung — weder in den Antworten noch in der DB.
    assert sum(int(r["tokens_reserved"]) for r in allowed) <= TOKEN_CAP
    assert sum(float(r["cost_eur_reserved"]) for r in allowed) <= EUR_CAP
    with sqlite3.connect(db) as conn:
        row = conn.execute(
            "SELECT COALESCE(SUM(tokens_reserved), 0), COALESCE(SUM(cost_eur_reserved), 0.0), "
            "COUNT(*) FROM budget_reservations "
            "WHERE agent_id = ? AND status = 'reserved'",
            (AGENT,),
        ).fetchone()
    assert int(row[0]) <= TOKEN_CAP
    assert float(row[1]) <= EUR_CAP
    assert int(row[2]) == MAX_ALLOWED
