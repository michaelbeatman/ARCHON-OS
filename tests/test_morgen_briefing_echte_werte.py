"""Das Morgen-Briefing meldet nur gemessene Werte oder "nicht bekannt"."""

import asyncio
import datetime
import sqlite3
import sys
import types

import pytest

import backend.autonomous_standup as standup
import backend.daily_budget as daily_budget

NOW = int(datetime.datetime.now().timestamp())


@pytest.fixture
def briefing(tmp_path, monkeypatch):
    monkeypatch.setattr(standup, "KANBAN_DB", str(tmp_path / "kanban.db"))
    monkeypatch.setattr(standup, "STATE_DB", str(tmp_path / "state.db"))
    monkeypatch.setattr(daily_budget, "ledger_spend_usd", lambda db_path=None: None)
    monkeypatch.setattr(daily_budget, "daily_limit_usd", lambda: 2.0)

    class Bridge:
        vault_path = str(tmp_path / "vault")

        def record_learning(self, *args):
            return None

    monkeypatch.setitem(sys.modules, "local_memory_bridge", types.SimpleNamespace(LocalMemoryBridge=Bridge))
    fleet = {"value": None}

    async def telemetry():
        if fleet["value"] is None:
            raise RuntimeError("keine Telemetrie")
        return {"fleet": fleet["value"]}

    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: telemetry)

    def run(services=None):
        fleet["value"] = services
        return asyncio.run(standup.generate_morning_standup())

    run.tmp = tmp_path
    return run


def _board(path, *statuses):
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE tasks (id TEXT, title TEXT, assignee TEXT, status TEXT, priority TEXT)")
        conn.executemany("INSERT INTO tasks VALUES (?, ?, NULL, ?, '')",
                         [(str(i), f"Aufgabe {i}", status) for i, status in enumerate(statuses)])
    conn.close()


def test_ohne_daten_steht_nicht_bekannt(briefing):
    result = briefing()
    text = result["briefing_markdown"]
    assert text.count("nicht bekannt") == 3
    assert "grünen Bereich" not in text and "7/7" not in text and "$0.000" not in text
    assert result["active_services"] is None and result["tasks_open"] is None


def test_defekte_datenbanken_sind_nicht_null(briefing):
    (briefing.tmp / "kanban.db").write_bytes(b"kaputt" * 200)
    (briefing.tmp / "state.db").write_bytes(b"kaputt" * 200)
    text = briefing()["briefing_markdown"]
    assert "Aufgaben: **nicht bekannt**" in text
    assert "Token-Verbrauch heute: **nicht bekannt**" in text


def test_echte_aufgaben_und_dienste(briefing):
    _board(briefing.tmp / "kanban.db", "in_progress", "review", "blocked", "failed", "todo", "backlog",
           "done", "archived", "cancelled")
    result = briefing([
        {"name": "Hermes", "port": 1, "active": True},
        {"name": "n8n", "port": 2, "active": False},
        {"name": "Ohne Port", "port": None, "active": True},
    ])
    text = result["briefing_markdown"]
    assert "1/2 geprüfte Dienste erreichbar** (nicht erreichbar: n8n)" in text
    assert "Offen im Backlog: **2 Tasks**" in text
    assert "Aufgaben warten auf Prüfung: 1." in text and "Aufgaben sind fehlgeschlagen: 1." in text
    assert (result["active_services"], result["total_services"], result["tasks_in_progress"]) == (1, 2, 1)


@pytest.mark.parametrize(("spent", "limit", "expected"), [
    (0.5, 2.0, "$0.500** von $2.00 (25 %, noch innerhalb des Tagesbudgets)"),
    (2.5, 2.0, "$2.500** von $2.00 (125 %, Tagesbudget erreicht)"),
    (0.5, 0.0, "$0.500** (keine Tagesgrenze aktiv)"),
])
def test_budget_wird_wirklich_verglichen(briefing, monkeypatch, spent, limit, expected):
    monkeypatch.setattr(daily_budget, "ledger_spend_usd", lambda db_path=None: spent)
    monkeypatch.setattr(daily_budget, "daily_limit_usd", lambda: limit)
    text = briefing()["briefing_markdown"]
    assert expected in text
    assert ("Tagesbudget ist erreicht" in text) is (0 < limit <= spent)


def test_hoeherer_verbrauch_zaehlt(briefing, monkeypatch):
    monkeypatch.setattr(daily_budget, "ledger_spend_usd", lambda db_path=None: 0.2)
    with sqlite3.connect(briefing.tmp / "state.db") as conn:
        conn.execute("CREATE TABLE session_model_usage (estimated_cost_usd REAL, last_seen INTEGER)")
        conn.executemany("INSERT INTO session_model_usage VALUES (?, ?)", [(0.7, NOW), (9.0, NOW - 3 * 86400)])
    conn.close()
    assert "$0.700** von $2.00" in briefing()["briefing_markdown"]
