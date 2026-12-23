"""Scorecard: nur gemessene Werte, exakt je Agent, fehlende Daten bleiben ``None``."""
from __future__ import annotations

import sqlite3

import pytest

from backend import kanban_sidecar
from backend.agent_scorecard_engine import AgentScorecardEngine


@pytest.fixture()
def engine(tmp_path, monkeypatch):
    monkeypatch.setattr(kanban_sidecar, "KANBAN_META_FILE", str(tmp_path / "meta.json"))
    kanban, memory = tmp_path / "kanban.db", tmp_path / "memory.db"
    with sqlite3.connect(kanban) as conn:
        conn.execute(
            "CREATE TABLE tasks (id TEXT, title TEXT, status TEXT, priority INT, assignee TEXT, "
            "created_at, started_at, completed_at, result TEXT)"
        )
        conn.execute("CREATE TABLE task_events (task_id TEXT, kind TEXT)")
    with sqlite3.connect(memory) as conn:
        conn.execute("CREATE TABLE learnings (agent_id TEXT, category TEXT, summary TEXT)")
        conn.execute("CREATE TABLE human_feedback (agent_id TEXT, score INT)")
        conn.execute(
            "CREATE TABLE role_daily_budget_ledger (agent_id TEXT, usage_date TEXT, tokens_used INT, "
            "cost_eur REAL, dispatch_count INT)"
        )
    return AgentScorecardEngine(kanban_db=str(kanban), memory_db=str(memory))


def _task(engine, tid, assignee, status="done", start=None, end=None):
    with sqlite3.connect(engine.kanban_db) as conn:
        conn.execute(
            "INSERT INTO tasks (id, title, status, assignee, created_at, started_at, completed_at) "
            "VALUES (?,?,?,?,?,?,?)",
            (tid, tid, status, assignee, start, start, end),
        )


def _memory(engine, sql, rows):
    with sqlite3.connect(engine.memory_db) as conn:
        conn.executemany(sql, rows)


def test_ohne_daten_wird_nichts_behauptet(engine):
    card = engine.get_scorecard("scout")
    for key in (
        "success_rate", "success_basis", "autonomy_rate", "feedback_rate",
        "avg_duration_minutes", "total_tokens", "total_cost", "avg_cost",
    ):
        assert card[key] is None, key
    assert card["total_tasks"] == 0
    assert card["learnings_count"] == 0
    assert card["projects"] == []


def test_verbrauch_kommt_aus_dem_budget_buch(engine):
    _memory(
        engine,
        "INSERT INTO role_daily_budget_ledger VALUES (?,?,?,?,?)",
        [("scout", "2026-12-01", 1000, 0.02, 2), ("scout", "2026-12-02", 500, 0.01, 1),
         ("scout_two", "2026-12-02", 99999, 9.0, 1), ("scout", "2026-11-01", 0, 0.0, 0)],
    )
    card = engine.get_scorecard("scout")
    assert card["total_tokens"] == 1500
    assert card["total_cost"] == pytest.approx(0.03)
    assert card["avg_cost"] == pytest.approx(0.01)
    assert card["llm_calls"] == 3
    assert card["usage_since"] == "2026-12-01"


def test_fremde_agenten_zaehlen_nicht_mit(engine):
    _task(engine, "a", "scout")
    _task(engine, "b", "senior_scout")
    _memory(engine, "INSERT INTO learnings VALUES (?,?,?)",
            [("scout", "x", "y"), ("ceo", "x", "scout hat geholfen")])
    _memory(engine, "INSERT INTO human_feedback VALUES (?,?)", [("scout", 1), ("senior_scout", -1)])
    card = engine.get_scorecard("scout")
    assert card["total_tasks"] == 1
    assert card["learnings_count"] == 1
    assert (card["feedback_count"], card["feedback_rate"]) == (1, 100.0)


def test_altnamen_zaehlen_zum_richtigen_agenten(engine, monkeypatch):
    monkeypatch.setattr("backend.agent_aliases.ALIASES", {"hermes-researcher": "research_scout"})
    _task(engine, "a", "hermes-researcher")
    _task(engine, "b", "Research-Scout")
    assert engine.get_scorecard("research_scout")["total_tasks"] == 2


def test_dauer_liest_beide_zeitformate(engine):
    _task(engine, "epoch", "scout", start=1_800_000_000, end=1_800_000_600)
    _task(engine, "iso", "scout", start="2026-12-01T10:00:00", end="2026-12-01T10:20:00")
    _task(engine, "ohne-start", "scout", end="2026-12-01T10:20:00")
    assert engine.get_scorecard("scout")["avg_duration_minutes"] == 15.0


def test_ohne_nacharbeit_zaehlt_nur_erledigte(engine):
    _task(engine, "glatt", "scout")
    _task(engine, "beanstandet", "scout")
    _task(engine, "offen", "scout", status="todo")
    with sqlite3.connect(engine.kanban_db) as conn:
        conn.execute("INSERT INTO task_events VALUES ('beanstandet', 'quality_review_changes_requested')")
    card = engine.get_scorecard("scout")
    assert card["autonomy_rate"] == 50.0
    assert (card["success_rate"], card["success_basis"]) == (66.7, "completion")


def test_note_verdraengt_abschlussquote(engine, monkeypatch):
    _task(engine, "a", "scout")
    monkeypatch.setattr(kanban_sidecar, "load_kanban_meta",
                        lambda: {"tasks": {"a": {"quality_review": {"score": 80}}}})
    card = engine.get_scorecard("scout")
    assert (card["success_rate"], card["success_basis"]) == (80.0, "review")


def test_nur_offene_aufgaben_ergeben_keine_nacharbeitsquote(engine):
    _task(engine, "offen", "scout", status="todo")
    assert engine.get_scorecard("scout")["autonomy_rate"] is None
