"""Fix-E (Modul W5a) — BLOCKER B2: Orphan-Recovery mit CAS-Lease.

Rot zuerst: hier wird die ECHTE Produktivfunktion
``GracefulShutdownCoordinator._heal_orphan_tasks()`` gegen eine echte
temporäre SQLite-Datenbank aufgerufen (kein Quelltext-Test, kein Mock der
Funktion selbst). geprüft werden Lease, PID-Liveness, 6h-Alter, CAS und Audit.
"""
from __future__ import annotations

import sqlite3
import time

import pytest

from backend.deadlock_supervisor import DeadlockSupervisor
from backend.graceful_shutdown_coordinator import GracefulShutdownCoordinator

ORPHAN_AGE = 6 * 60 * 60
NOW = time.time()

SCHEMA = """
CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    title TEXT,
    status TEXT NOT NULL,
    assignee TEXT,
    created_at REAL,
    body TEXT,
    claim_lock TEXT,
    claim_expires REAL,
    worker_pid INTEGER,
    last_heartbeat_at REAL
)
"""

SCHEMA_OLD = """
CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    title TEXT,
    status TEXT NOT NULL,
    assignee TEXT,
    created_at REAL,
    body TEXT
)
"""


def _row(task_id: str, **overrides):
    row = {
        "id": task_id,
        "title": task_id,
        "status": "in_progress",
        "assignee": "agent",
        "created_at": NOW - ORPHAN_AGE - 3600,
        "body": "",
        "claim_lock": "dead:token",
        "claim_expires": NOW - 10,
        "worker_pid": 999999,
        "last_heartbeat_at": None,
    }
    row.update(overrides)
    return row


@pytest.fixture(autouse=True)
def _dead_pids(monkeypatch: pytest.MonkeyPatch):
    """Deterministisch tote PIDs; Live-PID-Tests patchen gezielt um."""
    monkeypatch.setattr(DeadlockSupervisor, "_pid_alive", staticmethod(lambda pid: False))


@pytest.fixture
def audits(monkeypatch: pytest.MonkeyPatch):
    seen = []
    monkeypatch.setattr(
        "backend.graceful_shutdown_coordinator._audit_recovery",
        lambda action, payload: seen.append((action, dict(payload))),
    )
    return seen


@pytest.fixture
def make_db(tmp_path):
    made = []

    def _make(rows, schema=SCHEMA):
        dbp = tmp_path / f"tasks_{len(made)}.db"
        conn = sqlite3.connect(str(dbp))
        conn.executescript(schema)
        cols = list(rows[0].keys()) if rows else ["id"]
        placeholders = ", ".join(":" + c for c in cols)
        conn.executemany(
            f"INSERT INTO tasks ({', '.join(cols)}) VALUES ({placeholders})", rows
        )
        conn.commit()
        conn.close()
        made.append(str(dbp))
        return str(dbp)

    return _make


def _task(dbp: str, task_id: str):
    conn = sqlite3.connect(dbp)
    try:
        cur = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,))
        cols = [d[0] for d in cur.description]
        vals = cur.fetchone()
        return dict(zip(cols, vals)) if vals else None
    finally:
        conn.close()


# --- ROT: die drei Schutzbedingungen ---------------------------------------

def test_frische_lease_bleibt_in_progress(make_db):
    # D15: Die Ablaufzeit MUSS im Test gemessen werden. `_row()` setzt die Zeile
    # absichtlich 7 h alt (created_at = NOW - ORPHAN_AGE - 3600); die ALTE Lease
    # ist damit das einzige, was den Task schuetzt. Das modulweite NOW ist die
    # Einsammel-Zeit des Laufs — im Voll-Lauf liegen zwischen Einsammeln und
    # Ausfuehren mehr als 120 s, dann ist die Lease abgelaufen und der
    # Koordinator heilt den Task (Test war reihenfolge-abhaengig rot).
    now = time.time()
    dbp = make_db([
        _row("fresh", claim_lock="alive:token", claim_expires=now + 120),
    ])
    healed = GracefulShutdownCoordinator()._heal_orphan_tasks(dbp)
    assert healed == 0
    assert _task(dbp, "fresh")["status"] == "in_progress"
    assert _task(dbp, "fresh")["claim_lock"] == "alive:token"


def test_lebender_pid_bleibt_in_progress(make_db, monkeypatch):
    monkeypatch.setattr(
        DeadlockSupervisor,
        "_pid_alive",
        staticmethod(lambda pid: int(pid) == 4242),
    )
    dbp = make_db([_row("live", worker_pid=4242, claim_expires=NOW - 10)])
    healed = GracefulShutdownCoordinator()._heal_orphan_tasks(dbp)
    assert healed == 0
    assert _task(dbp, "live")["status"] == "in_progress"


def test_junger_task_bleibt_in_progress(make_db):
    dbp = make_db([_row("young", created_at=NOW - 60)])
    healed = GracefulShutdownCoordinator()._heal_orphan_tasks(dbp)
    assert healed == 0
    assert _task(dbp, "young")["status"] == "in_progress"


# --- ROT: echter Reset nur für verwaiste Tasks, auditierbar ----------------

def test_verwaister_task_aelter_6h_wird_zurueckgesetzt_und_auditiert(make_db, audits):
    dbp = make_db([_row("orphan")])
    healed = GracefulShutdownCoordinator()._heal_orphan_tasks(dbp)
    assert healed == 1
    task = _task(dbp, "orphan")
    assert task["status"] == "todo"
    assert task["claim_lock"] is None
    assert task["worker_pid"] is None
    assert any("orphan" in action and "reset" in action for action, _ in audits), audits
    assert any(p.get("task_id") == "orphan" for _, p in audits), audits


def test_iso_created_at_wird_ebenfalls_als_alter_erkannt(make_db):
    import datetime

    old_iso = (datetime.datetime.now() - datetime.timedelta(seconds=ORPHAN_AGE + 3600)).isoformat()
    dbp = make_db([_row("iso", created_at=old_iso)])
    assert GracefulShutdownCoordinator()._heal_orphan_tasks(dbp) == 1
    assert _task(dbp, "iso")["status"] == "todo"


# --- ROT: CAS gegen gelesenen claim_lock -----------------------------------

def test_paralleler_claim_gewinnt_cas(make_db, monkeypatch):
    dbp = make_db([_row("raced", claim_lock="dead:token", claim_expires=NOW - 10)])

    def _racing_pid(pid):
        # Simuliert einen zweiten Replica, der zwischen Lesen und Schreiben
        # des Orphan-Resets die Lease neu vergibt.
        with sqlite3.connect(dbp) as conn:
            conn.execute(
                "UPDATE tasks SET claim_lock = ?, claim_expires = ? WHERE id = ?",
                ("other:new-token", NOW + 120, "raced"),
            )
            conn.commit()
        return False

    monkeypatch.setattr(DeadlockSupervisor, "_pid_alive", staticmethod(_racing_pid))
    healed = GracefulShutdownCoordinator()._heal_orphan_tasks(dbp)
    assert healed == 0
    task = _task(dbp, "raced")
    assert task["status"] == "in_progress"
    assert task["claim_lock"] == "other:new-token"


# --- ROT: alte Schema-Variante ohne Claim-Spalten --------------------------

def test_schema_ohne_claim_spalten_nur_alte_verwaiste_tasks(make_db):
    dbp = make_db(
        [
            {k: v for k, v in _row("old_orphan").items() if k in ("id", "title", "status", "assignee", "created_at", "body")},
            {k: v for k, v in _row("old_young", created_at=NOW - 60).items() if k in ("id", "title", "status", "assignee", "created_at", "body")},
        ],
        schema=SCHEMA_OLD,
    )
    healed = GracefulShutdownCoordinator()._heal_orphan_tasks(dbp)
    assert healed == 1
    assert _task(dbp, "old_orphan")["status"] == "todo"
    assert _task(dbp, "old_young")["status"] == "in_progress"
