"""Der Workflow-Editor darf beim Speichern nichts verlieren, Zeitpläne meinen die Uhrzeit des Nutzers."""

import asyncio
from datetime import datetime, timezone

import pytest

from backend import workflow_scheduler, workflow_templates


@pytest.fixture
def store(monkeypatch, tmp_path):
    monkeypatch.setattr(workflow_templates, "CUSTOM_TEMPLATES_PATH", str(tmp_path / "custom.json"))
    return tmp_path


def test_resaving_a_builtin_template_keeps_every_node_field(store):
    original = workflow_templates.get_workflow_template("notizen_kurzvideo")
    workflow_templates.save_workflow_template(original)
    saved = workflow_templates.get_workflow_template("notizen_kurzvideo")
    assert saved["overrides_builtin"] is True
    assert saved["inputs"] == original["inputs"]
    assert saved["token_budget"] == original["token_budget"]
    assert saved["max_budget_eur"] == original["max_budget_eur"]
    for before, after in zip(original["nodes"], saved["nodes"], strict=True):
        assert {k: after.get(k) for k in before} == before


def test_zero_retries_stay_zero(store):
    tpl = workflow_templates.save_workflow_template(
        {"title": "Ohne Wiederholung", "nodes": [{"id": "a", "max_retries": 0}, {"id": "b"}]}
    )
    assert [n["max_retries"] for n in tpl["nodes"]] == [0, 1]


def test_parallel_step_runs_one_agent_per_branch(tmp_path):
    from backend.workflow_dag_runner import run_workflow_dag

    seen = []

    async def executor(node, _upstream):
        seen.append(node["agent_id"])
        return {"status": "success", "content": node["agent_id"]}

    dag = {
        "id": "parallel",
        "max_budget_eur": 1.0,
        "nodes": [{"id": "p", "type": "fanout", "agent_id": "default", "branches": ["ceo", "finance_lead"]}],
    }
    asyncio.run(run_workflow_dag(dag_def=dag, executor_fn=executor, db_path=str(tmp_path / "dag.db")))
    assert sorted(seen) == ["ceo", "finance_lead"]


@pytest.mark.parametrize(("month", "utc_hour"), [(1, 7), (7, 6)])
def test_eight_o_clock_means_local_time(monkeypatch, month, utc_hour):
    monkeypatch.setenv("ARCHON_LOCAL_TZ", "Europe/Berlin")
    after = datetime(2027, month, 1, 12, tzinfo=timezone.utc)
    due = datetime.fromisoformat(workflow_scheduler._next_cron_run("0 8 * * *", after))
    assert due.astimezone(timezone.utc).hour == utc_hour


def test_run_list_names_topic_and_failed_step(tmp_path):
    from backend.workflow_dag_runner import list_workflow_runs, run_workflow_dag

    async def executor(node, _upstream):
        return {"status": "error" if node["id"] == "b" else "success", "content": "x"}

    dag = {
        "id": "kurz",
        "title": "Kurzvideo",
        "max_budget_eur": 1.0,
        "inputs": [{"label": "Thema", "value": "Spritpreise"}],
        "nodes": [{"id": "a", "title": "Plan"}, {"id": "b", "title": "Skript", "depends_on": ["a"]}],
    }
    db = str(tmp_path / "dag.db")
    asyncio.run(run_workflow_dag(dag_def=dag, executor_fn=executor, db_path=db))
    run = list_workflow_runs(db_path=db)[0]
    assert (run["topic"], run["step_count"], run["done_count"]) == ("Spritpreise", 2, 1)
    assert (run["current_step"], run["current_title"]) == (2, "Skript")
    assert "dag_json" not in run
