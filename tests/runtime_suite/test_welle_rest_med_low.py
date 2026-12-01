"""WELLE-26 / -29 / -02: Restbefunde aus dem 16-Domänen-Scan.

- WELLE-26: `GET /api/chat/context-status` antwortete für JEDE session_id mit
  500 (`sqlite3.OperationalError: no such table: messages`), weil die
  Schema-Initialisierung des State-DB nie gelaufen ist (readyz-Ursache). Eine
  fehlende Tabelle bedeutet hier „keine aktiven Nachrichten", nicht Serverfehler.
- WELLE-29: `MCTSSimulationRequest.simulations_per_candidate` hatte keine
  Obergrenze (authentifizierter CPU-Knauf).
- WELLE-02: `/api/operations/chaos/results` lieferte ein 31 Tage altes Artefakt
  als aktuellen `success` — ohne jedes Alters-/Stale-Signal.
"""

from __future__ import annotations

import json
import os
import sqlite3
import time

import pytest
from pydantic import ValidationError

# --- WELLE-26 -----------------------------------------------------------------


def _temp_state_db(tmp_path, mit_tabelle: bool) -> sqlite3.Connection:
    conn = sqlite3.connect(tmp_path / "state.db")
    if mit_tabelle:
        conn.execute(
            "CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT,"
            " content TEXT, timestamp TEXT, token_count INTEGER, active INTEGER)"
        )
        conn.execute(
            "INSERT INTO messages (session_id, role, content, timestamp, token_count, active)"
            " VALUES ('s1','user','hallo','2026-01-01T00:00:00Z',3,1)"
        )
    conn.commit()
    return conn


def test_welle_26_fehlende_tabelle_ergibt_leere_session_statt_500(tmp_path, monkeypatch):
    from archon.services import session_compaction as sc

    monkeypatch.setattr(sc, "_get_state_db", lambda: _temp_state_db(tmp_path, False))
    monkeypatch.setattr(sc, "_get_profile_state_db", lambda _name: None)

    db_key, nachrichten = sc._find_active_messages("s1")

    assert nachrichten == [], "fehlende Tabelle muss als leere Session gelten"
    assert db_key


def test_welle_26_existierende_tabelle_liefert_weiter_die_nachrichten(tmp_path, monkeypatch):
    from archon.services import session_compaction as sc

    monkeypatch.setattr(sc, "_get_state_db", lambda: _temp_state_db(tmp_path, True))
    monkeypatch.setattr(sc, "_get_profile_state_db", lambda _name: None)

    db_key, nachrichten = sc._find_active_messages("s1")

    assert db_key == "root"
    assert [n["content"] for n in nachrichten] == ["hallo"]


def test_welle_26_andere_sqlite_fehler_werden_nicht_verschluckt(tmp_path):
    """Nur 'no such table' wird toleriert — echte DB-Fehler müssen sichtbar bleiben."""
    from archon.services import session_compaction as sc

    conn = sqlite3.connect(tmp_path / "kaputt.db")
    # fehlende Tabelle: toleriert (leere Session)
    assert sc._query_messages(conn, "s1") == []
    conn.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY)")  # falsche Spalten
    conn.commit()
    # jeder andere SQLite-Fehler muss sichtbar bleiben (kein stilles Verschlucken)
    with pytest.raises(sqlite3.OperationalError):
        sc._query_messages(conn, "s1")


# --- WELLE-29 -----------------------------------------------------------------


def test_welle_29_simulationen_sind_begrenzt():
    from archon.routers.operations_autonomy import MCTSSimulationRequest

    assert MCTSSimulationRequest(task_goal="t", candidate_actions=[]).simulations_per_candidate == 10

    for unzulaessig in (0, -5, 51, 10_000):
        with pytest.raises(ValidationError):
            MCTSSimulationRequest(
                task_goal="t", candidate_actions=[], simulations_per_candidate=unzulaessig
            )


# --- WELLE-02 -----------------------------------------------------------------


def _chaos_artefakt(tmp_path, alter_sekunden: float):
    ordner = tmp_path / "data"
    ordner.mkdir(parents=True, exist_ok=True)
    datei = ordner / "chaos_test_results.json"
    datei.write_text(
        json.dumps({"timestamp": "2026-10-31T04:19:36Z", "tests_passed": "4/4"}), encoding="utf-8"
    )
    zeitpunkt = time.time() - alter_sekunden
    os.utime(datei, (zeitpunkt, zeitpunkt))
    return datei


def test_welle_02_altes_artefakt_wird_als_stale_gekennzeichnet(tmp_path, monkeypatch):
    from archon.routers import operations_sysops as sysops

    monkeypatch.setattr(sysops, "WORKSPACE_DIR", str(tmp_path))
    _chaos_artefakt(tmp_path, 31 * 24 * 3600)

    antwort = sysops.api_chaos_results()

    assert antwort["stale"] is True, "31 Tage altes Ergebnis wurde nicht als veraltet markiert"
    assert antwort["artifact_age_seconds"] > 30 * 24 * 3600
    assert antwort["artifact_mtime"]


def test_welle_02_frisches_artefakt_bleibt_nicht_stale(tmp_path, monkeypatch):
    from archon.routers import operations_sysops as sysops

    monkeypatch.setattr(sysops, "WORKSPACE_DIR", str(tmp_path))
    _chaos_artefakt(tmp_path, 60)

    antwort = sysops.api_chaos_results()

    assert antwort["stale"] is False
    assert antwort["results"]["tests_passed"] == "4/4"
