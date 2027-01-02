"""Der Eskalationsvermerk steht hoechstens einmal in der Aufgabe."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from archon.core import mission_control
from backend.deadlock_supervisor import DeadlockSupervisor


def test_escalation_note_is_not_repeated(tmp_path: Path) -> None:
    path = tmp_path / "kanban.db"
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    mission_control._ensure_mc_tables(conn)
    resets = "\n\n[STAGNATION-RESOLVED: Task nach 200s Blockade vom Supervisor reaktiviert.]" * 3
    conn.execute(
        "INSERT INTO tasks (id, title, body, status, created_at) VALUES ('watchdog-1', 'Radar', ?, 'blocked', 1000)",
        ("Fund" + resets,),
    )
    conn.commit()

    supervisor = DeadlockSupervisor(db_path=str(path))
    for _ in range(4):
        supervisor.detect_and_resolve_deadlocks()
        # Mission Control speichert "failed" wieder als "blocked".
        conn.execute("UPDATE tasks SET status = ?", (mission_control._mc_status_to_db("failed"),))
        conn.commit()

    row = conn.execute("SELECT status, body FROM tasks WHERE id = 'watchdog-1'").fetchone()
    conn.close()
    assert row["status"] == "blocked"
    assert row["body"].count("[DEADLOCK-ESCALATED:") == 1
