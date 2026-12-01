"""WELLE-30: Steckende Trajektorien brauchen einen Reaper.

Aus dem Scan: 21 Zeilen in `trajectory_budgets` standen 72-97 h auf 'active'
(hops 0-1 von max 3), blocked=21, completed=45, failed=34 — ohne Reaper. Nur der
Run-Abschluss finalisiert; bricht ein Lauf ohne Abschluss ab, bleibt die Zeile
fuer immer aktiv und zaehlt im Zyklusschutz mit.

Fail-closed: geschlossen wird nur 'active' UND aelter als die Grenze, und zwar
als 'cancelled' (Watchdog-Semantik), nie als 'completed'.
"""

from __future__ import annotations

import time


def _db_mit_drei_faellen(tmp_path):
    from backend import trajectory_budget as tb

    db = str(tmp_path / "traj.db")
    veraltet = time.time() - 100 * 3600
    with tb._connect(db) as conn:
        for tid in ("traj-aaaaaaaaaaaaaaaa", "traj-bbbbbbbbbbbbbbbb", "traj-cccccccccccccccc"):
            tb._ensure_trajectory_row(conn, tid)
        conn.execute(
            "UPDATE trajectory_budgets SET updated_at = ? WHERE trajectory_id IN ('traj-aaaaaaaaaaaaaaaa','traj-cccccccccccccccc')",
            (veraltet,),
        )
        conn.execute("UPDATE trajectory_budgets SET state = 'blocked' WHERE trajectory_id = 'traj-cccccccccccccccc'")
        conn.commit()  # sonst rollt Python-sqlite3 die Updates beim Schliessen zurueck
    return db


def _zustaende(db):
    from backend import trajectory_budget as tb

    with tb._connect(db) as conn:
        return {
            str(r["trajectory_id"]): str(r["state"])
            for r in conn.execute("SELECT trajectory_id, state FROM trajectory_budgets").fetchall()
        }


def test_welle_30_reaper_schliesst_nur_steckende_als_cancelled(tmp_path):
    from backend import trajectory_budget as tb

    db = _db_mit_drei_faellen(tmp_path)

    geschlossen = tb.reap_stale_trajectories(db_path=db)

    assert geschlossen == ["traj-aaaaaaaaaaaaaaaa"], f"falsche Auswahl: {geschlossen}"
    zustaende = _zustaende(db)
    assert zustaende["traj-aaaaaaaaaaaaaaaa"] == "cancelled", "kein Erfolg vortäuschen — cancelled, nicht completed"
    assert zustaende["traj-bbbbbbbbbbbbbbbb"] == "active", "frische Trajektorie darf nicht angefasst werden"
    assert zustaende["traj-cccccccccccccccc"] == "blocked", "blockierte Trajektorie darf nicht angefasst werden"


def test_welle_30_dry_run_aendert_nichts(tmp_path):
    from backend import trajectory_budget as tb

    db = _db_mit_drei_faellen(tmp_path)

    kandidaten = tb.reap_stale_trajectories(db_path=db, dry_run=True)

    assert kandidaten == ["traj-aaaaaaaaaaaaaaaa"]
    assert _zustaende(db)["traj-aaaaaaaaaaaaaaaa"] == "active", "dry_run darf nichts schreiben"


def test_welle_30_grenze_wird_beachtet(tmp_path):
    from backend import trajectory_budget as tb

    db = _db_mit_drei_faellen(tmp_path)

    assert tb.reap_stale_trajectories(db_path=db, max_age_seconds=365 * 24 * 3600, dry_run=True) == []
