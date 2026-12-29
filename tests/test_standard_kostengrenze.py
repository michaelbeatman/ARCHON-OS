"""Jede Vorlage startet mit einer Kostengrenze: der eigenen oder 1 Euro je Lauf."""

from __future__ import annotations

import pytest

import backend.workflow_templates as wt
from backend.dag_validation import validate_dag_def


@pytest.fixture()
def start(monkeypatch):
    seen = {}
    monkeypatch.setattr(wt, "materialize_workflow_to_kanban", lambda **k: {
        "run_id": "run-1", "created_tasks": [{"node_id": "a", "task_id": "t-1"}], "resolved_inputs": {}})
    monkeypatch.setattr(wt, "_schedule_dag_execution", lambda dag, rid: seen.update(dag=dag) or {"execution": "started"})
    monkeypatch.setattr("backend.role_budget_engine.allocate_task_budget_to_subagents",
                        lambda **k: seen.update(total=k["total_cost_limit_eur"]) or {"status": "ok"})

    def run(tpl_id):
        seen.clear()
        wt.launch_workflow_run(tpl_id)
        return seen

    return run


@pytest.mark.parametrize("tpl", wt.list_workflow_templates(), ids=lambda t: t["id"])
def test_jede_mitgelieferte_vorlage_ist_startbar(start, tpl):
    dag = start(tpl["id"])["dag"]
    assert dag["max_budget_eur"] == tpl.get("max_budget_eur", wt.DEFAULT_RUN_BUDGET_EUR)
    assert validate_dag_def(dag)["errors"] == []


def test_eigener_ablauf(start, monkeypatch):
    store = []
    monkeypatch.setattr(wt, "_load_custom_templates", lambda: list(store))
    monkeypatch.setattr(wt, "_save_custom_templates", lambda rows: store.__setitem__(slice(None), rows))
    ablauf = {"title": "Mein Ablauf", "nodes": [{"id": "a", "prompt": "x"}]}
    tpl_id = wt.save_workflow_template(ablauf)["id"]
    result = start(tpl_id)
    assert (result["dag"]["max_budget_eur"], result["total"]) == (1.0, 1.0)

    wt.save_workflow_template({**ablauf, "max_budget_eur": 3})
    wt.save_workflow_template(ablauf)  # Editor schickt die Grenze nicht mit
    assert start(tpl_id)["dag"]["max_budget_eur"] == 3.0

    wt.save_workflow_template({**ablauf, "max_budget_eur": 0})
    assert validate_dag_def(start(tpl_id)["dag"])["valid"] is False  # 0 ist keine Grenze, kein Standard
