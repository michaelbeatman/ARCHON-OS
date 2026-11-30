"""Final MED C11 (13-04): Self-Healing bucht auf derselben Trajectory und bricht vor.

Befund: ``task_self_healer`` rief ``dispatch_to_omniroute_or_container`` OHNE
``task_id`` → jeder Reparatur-Versuch erzeugte einen neuen
``unrooted:<agent>:<random>``-Root mit vollen Caps (100 ungebuchte Repairs),
``blocked`` erst beim letzten Versuch.

Kriterium: ``max_attempts=100`` + vorblockierter Task ⇒ Abbruch vor dem ersten
Dispatch; Buchung auf derselben Task-Trajectory.
"""

from __future__ import annotations

import asyncio
import sqlite3

import core_dispatcher
from backend import task_self_healer as healer_mod
from backend import trajectory_budget as tb
from backend.task_self_healer import TaskSelfHealer, task_self_healer  # noqa: F401


def _run(coro):
    return asyncio.run(coro)


def _init_traj_db(db: str) -> None:
    with sqlite3.connect(db) as conn:
        conn.row_factory = sqlite3.Row
        tb.init_trajectory_tables(conn)


def test_dispatch_is_booked_on_same_task_trajectory(monkeypatch):
    captured: dict = {}

    async def fake_dispatch(**kwargs):
        captured.update(kwargs)
        return {"status": "success", "content": "```python\nx = 1\n```"}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", fake_dispatch)
    monkeypatch.setattr(healer_mod, "_log_healing_sync", lambda *a, **k: None)

    res = _run(
        task_self_healer.attempt_self_healing(
            task_id="t-heal-1",
            task_title="T",
            failed_code="boom",
            error_output="err",
            attempt=1,
            max_attempts=100,
        )
    )

    assert captured.get("task_id") == "t-heal-1", (
        "Dispatch muss auf der Task-Trajectory buchen (kein unrooted-Root)"
    )
    assert res["task_id"] == "t-heal-1"


def test_pre_blocked_task_aborts_without_dispatch(tmp_path, monkeypatch):
    db = str(tmp_path / "ops.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db_path or db)
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    _init_traj_db(db)

    task_id = "t-heal-blocked"
    tid = tb.normalize_trajectory_id(None, root_ticket_id=task_id)
    tb.ensure_trajectory(tid, task_id, db_path=db)
    tb.close_trajectory(tid, "blocked", db_path=db)

    calls: list[dict] = []

    async def fake_dispatch(**kwargs):
        calls.append(kwargs)
        return {"status": "blocked", "error_code": "TRAJECTORY_CAP_BLOCKED"}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", fake_dispatch)
    monkeypatch.setattr(healer_mod, "_log_healing_sync", lambda *a, **k: None)

    healer = TaskSelfHealer(db_path=db)
    res = _run(
        healer.attempt_self_healing(
            task_id=task_id,
            task_title="T",
            failed_code="boom",
            error_output="err",
            attempt=1,
            max_attempts=100,
        )
    )

    assert res["status"] == "blocked"
    assert calls == [], "vorgeblockierter Task darf keinen LLM-Repair starten"
