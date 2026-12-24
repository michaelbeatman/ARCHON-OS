"""Token-Graphen: Tageswerte der ganzen Aufzeichnung, unabhaengig vom Zeitraumfilter."""

import datetime
import sqlite3

import pytest

from archon.routers import guardian
from archon.services import budget_telemetry


def _fill(path, stamps):
    con = sqlite3.connect(path)
    con.execute(
        "CREATE TABLE budget_reservations (reservation_id TEXT, agent_id TEXT, task_id TEXT, node_id TEXT,"
        " tokens_reserved INT, cost_eur_reserved REAL, status TEXT, created_at TEXT, settled_at TEXT)"
    )
    con.executemany(
        "INSERT INTO budget_reservations VALUES (?, 'a', '', '', 10, 0.01, 'settled', ?, ?)",
        [(f"r{i}", ts.isoformat(), ts.isoformat()) for i, ts in enumerate(stamps)],
    )
    con.commit()
    con.close()


@pytest.fixture
def stats(tmp_path, monkeypatch):
    monkeypatch.setattr(guardian, "MEMORY_DIR", str(tmp_path))
    monkeypatch.setattr(guardian, "HERMES_PROFILES_BASE", str(tmp_path / "profiles"))
    monkeypatch.setattr(guardian, "STATE_DB_PATH", str(tmp_path / "state.db"))
    guardian._GUARDIAN_STATS_CACHE.clear()
    yield lambda stamps, timeframe: (
        _fill(tmp_path / "agentic_memory.db", stamps),
        guardian.api_get_guardian_stats(timeframe),
    )[1]
    guardian._GUARDIAN_STATS_CACHE.clear()


def test_history_ignores_timeframe(stats):
    now = datetime.datetime.now()
    old = now - datetime.timedelta(days=200)
    result = stats([now, old], "24h")
    assert [p["date"] for p in result["trend"]] == [now.strftime("%Y-%m-%d")]
    assert [p["date"] for p in result["history"]] == [old.strftime("%Y-%m-%d"), now.strftime("%Y-%m-%d")]
    assert result["data_since"] == old.strftime("%Y-%m-%d")


def test_no_records_has_no_start(stats):
    result = stats([], "all")
    assert result["history"] == []
    assert result["data_since"] is None


def test_history_counts_beyond_session_list_limit(stats, monkeypatch):
    monkeypatch.setattr(budget_telemetry, "_MAX_LISTED_RESERVATIONS", 3)
    now = datetime.datetime.now()
    result = stats([now - datetime.timedelta(days=i) for i in range(5)], "all")
    assert len(result["sessions"]) == 3
    assert result["grand_total_tokens"] == 50
    assert len(result["history"]) == 5
