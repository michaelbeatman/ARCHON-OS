"""Final MED C10 (13-03): ``_block_receipt`` persistiert ``blocked`` auch bei MC-Fehler.

Befund: ``delegation_trajectory._block_receipt`` schrieb den Kanban-SSOT per
``mc_update_task_sqlite`` und verschluckte jeden Fehler mit ``except: pass``.
Die Quittung behauptete ``blocked``, das Trajectory-Ledger blieb ``active``.

Kriterium: monkeypatchter ``mc_update_task_sqlite`` wirft ⇒
``state="blocked"`` in ``trajectory_budgets`` + Audit-Eintrag (kein stilles pass).
"""

from __future__ import annotations

import sqlite3
from types import SimpleNamespace

import pytest

from archon.core import delegation_trajectory as dt
from backend import trajectory_budget as tb


@pytest.fixture
def traj_db(tmp_path, monkeypatch):
    db = str(tmp_path / "ops.db")
    audit: list[tuple] = []
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db_path or db)
    monkeypatch.setattr(tb, "_audit", lambda tid, msg, task_id="": audit.append((tid, msg)))
    with sqlite3.connect(db) as conn:
        conn.row_factory = sqlite3.Row
        tb.init_trajectory_tables(conn)
    return SimpleNamespace(db=db, audit=audit)


def _row(db, tid):
    with sqlite3.connect(db) as conn:
        conn.row_factory = sqlite3.Row
        return conn.execute(
            "SELECT * FROM trajectory_budgets WHERE trajectory_id = ?", (tid,)
        ).fetchone()


def test_mc_failure_still_marks_trajectory_blocked(traj_db, monkeypatch):
    tid = "traj-c10-persist"
    tb.ensure_trajectory(tid, "root-c10", db_path=traj_db.db)
    assert _row(traj_db.db, tid)["state"] == "active"

    import archon.core.mission_control as mc

    def boom(*args, **kwargs):
        raise RuntimeError("kanban ssot down")

    monkeypatch.setattr(mc, "mc_update_task_sqlite", boom)

    receipt = dt._block_receipt(tid, "agent_z", ["agent_a"], "CYCLE_DETECTED", "probe")

    assert receipt.status == "blocked"
    assert _row(traj_db.db, tid)["state"] == "blocked", (
        "Ledger muss trotz MC-Fehler blockieren (kein stilles pass)"
    )
    assert traj_db.audit, "Audit-Eintrag erwartet"


def test_success_path_does_not_block_ledger(traj_db, monkeypatch):
    tid = "traj-c10-ok"
    tb.ensure_trajectory(tid, "root-c10-ok", db_path=traj_db.db)

    import archon.core.mission_control as mc

    calls: list[tuple] = []
    monkeypatch.setattr(mc, "mc_update_task_sqlite", lambda *a, **k: calls.append((a, k)))

    receipt = dt._block_receipt(tid, "agent_z", ["agent_a"], "DEPTH_EXCEEDED", "probe")

    assert receipt.status == "blocked"
    assert calls, "Kanban-SSOT wurde nicht aktualisiert"
    assert _row(traj_db.db, tid)["state"] == "active", "Erfolgspfad darf Ledger nicht blockieren"
