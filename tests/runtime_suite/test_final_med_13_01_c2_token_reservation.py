"""Final MED 13-01 / C2: parallele Aufrufe buchen nie die fremde Reservierung ab.

Befund: ``reserve_tokens()`` ohne ``source_key`` erzeugte den gemeinsamen
Schluessel ``":<est>"``; ``record_tokens(set_total=True)`` nahm
``ORDER BY created_at DESC LIMIT 1`` und rechnete so die Reservierung eines
parallelen Calls ab. Verfaelllt die eigene Reservierung spaeter per TTL
(``actual=0``), faellt ``tokens_used`` unter die Summe der echten Werte.

Kriterium: zwei parallele Calls + erzwungenes Expiry ⇒
``tokens_used >= sum(actual_tokens)`` und jede Reservierung traegt ihren
eigenen ``actual``-Wert.
"""

from __future__ import annotations

import sqlite3
import time
from types import SimpleNamespace

import pytest

from backend import trajectory_budget as tb


@pytest.fixture
def traj_db(tmp_path, monkeypatch):
    db = str(tmp_path / "ops.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db_path or db)
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    monkeypatch.setattr(tb, "_audit_reconciliation", lambda *a, **k: None)
    with sqlite3.connect(db) as conn:
        conn.row_factory = sqlite3.Row
        tb.init_trajectory_tables(conn)
    return SimpleNamespace(db=db)


def _used(traj_db, tid) -> int:
    return int(tb.get_trajectory(tid, db_path=traj_db.db)["tokens_used"])


def _actuals(traj_db) -> dict[str, int]:
    with tb._connect(traj_db.db) as conn:
        rows = conn.execute(
            "SELECT source_key, tokens_actual FROM trajectory_token_reservations WHERE status='settled'"
        ).fetchall()
    return {str(r["source_key"]): int(r["tokens_actual"]) for r in rows}


def test_parallel_reservations_never_bill_a_foreign_row(traj_db):
    tid = tb.ensure_trajectory("traj-c2", "root-c2", max_tokens=100000, db_path=traj_db.db)["trajectory_id"]

    # Zwei parallele Aufrufe mit EINDEUTIGEM Chokepoint-Key (Router-Pfad).
    r1 = tb.reserve_tokens(tid, 100, reason="llm_call:a", source_key="router:R1", agent_id="a", db_path=traj_db.db)
    r2 = tb.reserve_tokens(tid, 100, reason="llm_call:b", source_key="router:R2", agent_id="b", db_path=traj_db.db)
    assert r1["allowed"] and r2["allowed"]
    assert _used(traj_db, tid) == 200

    # Abschluss in vertauschter Reihenfolge — jede Buchung trifft ihre Zeile.
    tb.record_tokens(tid, 150, reason="llm_call_settle", set_total=True, source_key="router:R1", db_path=traj_db.db)
    tb.record_tokens(tid, 50, reason="llm_call_settle", set_total=True, source_key="router:R2", db_path=traj_db.db)

    expired = tb.expire_stale_reservations(
        db_path=traj_db.db, now=time.time() + tb.RESERVATION_TTL_SECONDS + 60
    )
    assert expired["expired"] == 0, "es darf keine Reservierung offen bleiben"

    row = tb.get_trajectory(tid, db_path=traj_db.db)
    assert int(row["tokens_used"]) >= 150 + 50, row
    assert int(row["reserved_tokens"]) == 0
    actuals = _actuals(traj_db)
    assert actuals["router:R1"] == 150 and actuals["router:R2"] == 50, actuals


def test_default_source_key_is_unique_per_reservation(traj_db):
    tid = tb.ensure_trajectory("traj-c2-default", "root-c2-d", max_tokens=100000, db_path=traj_db.db)["trajectory_id"]
    r1 = tb.reserve_tokens(tid, 100, db_path=traj_db.db)
    r2 = tb.reserve_tokens(tid, 100, db_path=traj_db.db)
    assert r1["allowed"] and r2["allowed"]
    assert r1["source_key"] != r2["source_key"], "parallele Reservierungen teilen sich einen Schluessel"


def test_record_tokens_matches_by_reservation_id(traj_db):
    tid = tb.ensure_trajectory("traj-c2-rid", "root-c2-r", max_tokens=100000, db_path=traj_db.db)["trajectory_id"]
    r1 = tb.reserve_tokens(tid, 80, source_key="k1", db_path=traj_db.db)
    r2 = tb.reserve_tokens(tid, 80, source_key="k2", db_path=traj_db.db)
    tb.record_tokens(tid, 30, set_total=True, reservation_id=r2["reservation_id"], db_path=traj_db.db)
    tb.record_tokens(tid, 70, set_total=True, reservation_id=r1["reservation_id"], db_path=traj_db.db)
    actuals = _actuals(traj_db)
    assert actuals["k1"] == 70 and actuals["k2"] == 30, actuals


def test_router_wires_the_source_key_into_reserve_and_settle():
    src = (__import__("pathlib").Path(__file__).resolve().parents[2] / "backend" / "agent_router.py").read_text(encoding="utf-8")
    assert 'source_key=(f"router:{_bank_rid}" if _bank_rid else "")' in src
    # Sowohl reserve_tokens als auch record_tokens muessen den Key mitgeben.
    assert src.count('source_key=(f"router:{_bank_rid}" if _bank_rid else "")') >= 2
