"""Budget je Projekt: ohne Limit nur buchen, mit Limit hart stoppen."""
from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest
from pydantic import ValidationError

from backend import daily_budget, operations_api
from backend import project_budget as pb
from backend import role_budget_engine as rbe
from backend.budget_guard import BudgetStop, paid_call


@pytest.fixture
def bank(monkeypatch, tmp_path):
    kanban = tmp_path / "kanban.db"
    with sqlite3.connect(kanban) as conn:
        conn.executescript(
            """
            CREATE TABLE tasks (id TEXT PRIMARY KEY, project_id TEXT);
            CREATE TABLE task_links (parent_id TEXT, child_id TEXT);
            INSERT INTO tasks VALUES ('t1', 'projekt-website'), ('t2', 'projekt-website'),
                                     ('enkel', NULL), ('frei', NULL), ('x1', 'projekt-podcast');
            INSERT INTO task_links VALUES ('t1', 'enkel');
            """
        )
    monkeypatch.setattr(operations_api, "_get_active_kanban_db_path", lambda *_a: str(kanban))
    monkeypatch.setattr(rbe.budget_bank, "db_path", str(tmp_path / "budget.db"))
    monkeypatch.setattr(daily_budget, "_budget_config", lambda: {"daily_budget": 0})
    monkeypatch.delenv("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", raising=False)
    return rbe.budget_bank


def _reserve(bank, task: str, eur: float = 0.4):
    return bank.reserve("dienst", estimated_cost_eur=eur, enforce_role_limits=False, project_task_id=task)


def _spend(bank, task: str, eur: float) -> None:
    res = _reserve(bank, task, eur)
    assert res["allowed"], res
    bank.settle(res["reservation_id"], cost_eur=eur)


def _today(project: str) -> float:
    return pb.get_project_budget(project)["cost_eur_today"]


def test_ohne_eintrag_kein_limit_aber_verbrauch_sichtbar(bank):
    _spend(bank, "t1", 500.0)
    stand = pb.get_project_budget("projekt-website")
    assert (stand["daily_cost_limit_eur"], stand["monthly_cost_limit_eur"]) == (None, None)
    assert stand["cost_eur_today"] == stand["cost_eur_month"] == 500.0


@pytest.mark.parametrize(("tag", "monat", "code"), [
    (1.0, None, "PROJECT_DAILY_EUR_BUDGET_EXCEEDED"),
    (None, 1.0, "PROJECT_MONTHLY_EUR_BUDGET_EXCEEDED"),
])
def test_limit_stoppt_das_projekt_und_nur_dieses(bank, tag, monat, code):
    _spend(bank, "t1", 0.8)
    pb.set_project_budget("projekt-website", tag, monat)
    stopp = _reserve(bank, "t2")
    assert (stopp["allowed"], stopp["error_code"]) == (False, code)
    assert "projekt-website" in stopp["reason"]
    assert daily_budget.cost_stop_message({"status": "blocked", "error_code": code})
    assert _reserve(bank, "x1")["allowed"] and _reserve(bank, "frei")["allowed"]
    assert _reserve(bank, "t2", 0.0)["allowed"]  # kostenlose Modelle laufen weiter
    pb.set_project_budget("projekt-website", None, None)
    assert _reserve(bank, "t2")["allowed"]


def test_unteraufgaben_zaehlen_genau_einmal_zum_projekt(bank):
    _spend(bank, "enkel", 0.3)
    _spend(bank, "t1", 0.3)
    assert _today("projekt-website") == pytest.approx(0.6)
    assert _today("projekt-podcast") == 0.0


def test_ordnername_der_projekt_zentrale_trifft_die_project_id(bank):
    _spend(bank, "t1", 0.5)
    assert _today("2026-12-projekt-website") == 0.5
    pb.set_project_budget("2026-12-projekt-website", 0.6, None)
    assert not _reserve(bank, "t2")["allowed"]


def test_parallele_aufrufe_ueberziehen_das_limit_nicht(bank):
    pb.set_project_budget("projekt-website", 1.0, None)
    with ThreadPoolExecutor(8) as pool:
        ergebnisse = list(pool.map(lambda _i: _reserve(bank, "t1")["allowed"], range(16)))
    assert sum(ergebnisse) == 2


def test_freigabe_macht_das_projektbudget_wieder_frei(bank):
    pb.set_project_budget("projekt-website", 0.5, None)
    res = _reserve(bank, "t1")
    assert not _reserve(bank, "t1")["allowed"]
    bank.release(res["reservation_id"], "test")
    assert _reserve(bank, "t1")["allowed"]


def test_direktbuchung_landet_beim_projekt(bank):
    rbe.record_budget_usage("dienst", 0, cost_usd=1.0, project_task_id="t1")
    assert _today("projekt-website") == pytest.approx(0.92)


def test_paid_call_mit_aufgabe_nutzt_das_projektbudget(bank):
    pb.set_project_budget("projekt-website", 0.01, None)
    with pytest.raises(BudgetStop), paid_call("arcx", cost_usd=1.0, task_id="t1"):
        pytest.fail("Aufruf trotz Projektlimit")


def test_unlesbare_projektdaten_stoppen_nur_wenn_es_limits_gibt(bank, monkeypatch):
    def _kaputt(*_a):
        raise sqlite3.DatabaseError("defekt")

    pb.set_project_budget("projekt-website", None, None)
    original = pb._read_kanban
    monkeypatch.setattr(pb, "_read_kanban", _kaputt)
    assert _reserve(bank, "t1")["allowed"]
    monkeypatch.setattr(pb, "_read_kanban", original)
    pb.set_project_budget("projekt-website", 5.0, None)
    monkeypatch.setattr(pb, "_read_kanban", _kaputt)
    assert _reserve(bank, "t1")["error_code"] == "PROJECT_BUDGET_UNAVAILABLE"


def test_bestehende_datenbank_wird_ergaenzt(bank, tmp_path):
    alt = str(tmp_path / "alt.db")
    with sqlite3.connect(alt) as conn:
        conn.execute(
            "CREATE TABLE budget_reservations (reservation_id TEXT PRIMARY KEY, agent_id TEXT, task_id TEXT, "
            "node_id TEXT, tokens_reserved INTEGER, cost_eur_reserved REAL, status TEXT, created_at TEXT, "
            "expires_at TEXT, settled_at TEXT)")
    bank.db_path = alt
    _spend(bank, "t1", 0.2)
    assert _today("projekt-website") == 0.2


@pytest.mark.parametrize("wert", [0, -1, float("nan")])
def test_null_und_negative_limits_werden_abgelehnt(wert):
    with pytest.raises(ValidationError):
        operations_api.ProjectBudgetUpdate(daily_cost_limit_eur=wert)
