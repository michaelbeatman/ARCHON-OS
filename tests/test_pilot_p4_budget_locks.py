# -*- coding: utf-8 -*-
"""Auftrag 4: Kosten stoppen mit klarer Meldung, Formfehler warnen nur."""
from __future__ import annotations

import asyncio
import json
import uuid
from pathlib import Path

import pytest

from backend import daily_budget, price_notice
from backend.role_budget_engine import BudgetBank, record_budget_usage
from backend.workflow_dag_runner import run_workflow_dag

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def no_network_prices(monkeypatch):
    monkeypatch.setattr("backend.llm_prices.get_llm_prices", lambda refresh=0: {"status": "error", "prices": {}})


@pytest.fixture
def budget(tmp_path, monkeypatch):
    """Eigene cost-budget.json und eigener Buchungsbeleg."""
    monkeypatch.setenv("HERMES_HOME", str(tmp_path))
    monkeypatch.delenv("ARCHON_BUDGET_OVERRIDE", raising=False)
    monkeypatch.delenv("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", raising=False)
    monkeypatch.setattr(daily_budget.os.path, "expanduser", lambda p: str(tmp_path / "home" / "x.json"))
    db = str(tmp_path / "agentic_memory.db")
    bank = BudgetBank(db_path=db)
    monkeypatch.setattr("backend.role_budget_engine.budget_bank", bank)
    monkeypatch.setattr("backend.db_paths.resolve_db", lambda name: str(tmp_path / name))

    def set_limit(value, **extra):
        (tmp_path / "cost-budget.json").write_text(json.dumps({"daily_budget": value, **extra}), "utf-8")

    set_limit(1.0)
    bank.set_limit = set_limit
    return bank


def test_daily_budget_stops_across_agents_with_clear_text(budget):
    assert budget.reserve("agent_a", estimated_cost_eur=0.1)["allowed"]
    budget.settle(None, 10, cost_eur=0.85, agent_id="agent_b")
    blocked = budget.reserve("agent_c", estimated_cost_eur=0.05)
    assert blocked["allowed"] is False
    assert blocked["error_code"] == "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED"
    assert "Tagesbudget erreicht" in blocked["reason"] and "von 1.00 $" in blocked["reason"]
    # Kostenlose (lokale) Aufrufe laufen weiter.
    assert budget.reserve("agent_c", estimated_cost_eur=0.0)["allowed"]


@pytest.mark.parametrize("limit, extra", [(0, {}), (1.0, {"override": True})])
def test_daily_budget_can_be_switched_off(budget, limit, extra):
    budget.set_limit(limit, **extra)
    budget.settle(None, 10, cost_eur=1.5, agent_id="agent_b")
    assert budget.reserve("agent_c", estimated_cost_eur=0.05)["allowed"]


def test_web_search_cost_counts_and_exhausted_budget_stops_before_search(budget, monkeypatch):
    from backend.dag_execution import _execute_research_dag_node

    assert daily_budget.book_external_cost(record_budget_usage, "research_scout", 0.4) == ""
    assert daily_budget.ledger_spend_usd() == pytest.approx(0.4)
    assert daily_budget.exhausted_message() == ""
    daily_budget.book_external_cost(record_budget_usage, "research_scout", 0.7)

    monkeypatch.setattr("research_engine_v2.run_research_mission_v2",
                        lambda *a, **k: pytest.fail("Suche trotz verbrauchtem Tagesbudget"))
    out = asyncio.run(_execute_research_dag_node({"id": "r", "prompt": "Mandeln"}, {}))
    assert out["status"] == "error"
    assert daily_budget.cost_stop_message(out).startswith("Tagesbudget erreicht: heute 1.10 $ von 1.00 $")


def test_chat_guard_uses_own_ledger_when_hermes_db_is_missing(budget, tmp_path, monkeypatch):
    import glob

    import archon.core.paths as paths
    from backend.agent_router import AgentRouter

    monkeypatch.setattr(paths, "STATE_DB_PATH", str(tmp_path / "fehlt.db"))
    monkeypatch.setattr(glob, "glob", lambda pattern: [])
    budget.settle(None, 10, cost_eur=0.46, agent_id="agent_b")
    assert AgentRouter()._daily_spend_usd() == (pytest.approx(0.5), True)


def test_compose_no_longer_switches_the_lock_off():
    text = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert "ARCHON_BUDGET_OVERRIDE=${ARCHON_BUDGET_OVERRIDE:-false}" in text


def _run(nodes, executor, tmp_path, cap=2.0, **kwargs):
    dag = {"id": "wf_p4", "max_budget_eur": cap, "root_ticket_id": f"p4-{uuid.uuid4().hex[:8]}", "nodes": nodes}
    return asyncio.run(run_workflow_dag(dag, executor_fn=executor, db_path=str(tmp_path / "dag.db"), **kwargs))


def test_run_over_two_euros_stops_with_clear_message(tmp_path, monkeypatch):
    called, cards = [], []
    monkeypatch.setattr("backend.dag_run._update_kanban_task_status",
                        lambda task, status, **k: cards.append((task, status, k.get("result"))))

    async def executor(node, _up):
        called.append(node["id"])
        return {"status": "success", "content": "ok", "cost_usd": 2.05}

    res = _run([
        {"id": "teuer", "type": "agent"},
        {"id": "weiter", "title": "Upload-Texte", "type": "agent", "depends_on": ["teuer"], "kanban_task_id": "k2"},
    ], executor, tmp_path)
    assert called == ["teuer"]
    assert res["status"] == "blocked"
    assert "Kostengrenze erreicht: Der Lauf darf 2.00 € kosten, bisher sind es 2.05" in res["error"]
    assert "Upload-Texte" in res["error"]
    assert any(task == "k2" and status == "blocked" and "Kostengrenze" in text for task, status, text in cards)


def test_gate_is_reached_even_when_the_money_is_spent(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.dag_run._register_hitl_gate_decision", lambda *a, **k: "deci-1")

    async def executor(node, _up):
        return {"status": "success", "content": "ok", "cost_usd": 2.05}

    res = _run([
        {"id": "a", "type": "agent"},
        {"id": "g", "type": "gate", "depends_on": ["a"]},
    ], executor, tmp_path)
    assert res["status"] == "paused"


def test_failed_node_reports_cost_reason_on_the_run(tmp_path):
    async def executor(node, _up):
        return {"status": "error", "error": "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED",
                "content": f"🛑 [BUDGET-CAP BLOCK]: {daily_budget.limit_message(2.0, 2.0)}"}

    res = _run([{"id": "a", "type": "agent", "max_retries": 0}], executor, tmp_path)
    assert res["status"] == "failed"
    assert res["error"].startswith("Tagesbudget erreicht: heute 2.00 $ von 2.00 $")


def _schema_run(mode, answers):
    from backend.workflow_nodes.schema_contract import validate_and_repair

    queue = list(answers)

    async def dispatch(*args, **kwargs):
        return queue.pop(0), False

    schema = {"required": ["titel", "szenen"], "properties": {"titel": {"type": "string"}}}
    return asyncio.run(validate_and_repair(
        node={"id": "s", "output_schema": schema, **({"schema_mode": mode} if mode else {})},
        res={"input_tokens": 1, "output_tokens": 1}, content='{"titel": "Mandeln"}', is_error=False,
        model="m", escalation_model="", agent_id="a", agent_name="a", eff_system_prompt="", role="",
        reasoning_level="low", kanban_task_id=None, full_prompt="p", dispatch_with_budget=dispatch,
    ))


def test_form_error_only_warns_in_the_pilot():
    out = _schema_run("warn", [{"status": "success", "content": '{"titel": "Besser"}'}])
    assert out.is_error is False
    assert out.parsed_output == {"titel": "Besser"}
    assert "Formfehler" in out.warnings[0] and "szenen" in out.warnings[0]


def test_form_error_still_fails_elsewhere():
    out = _schema_run("", [{"status": "success", "content": '{"titel": "Besser"}'}])
    assert out.is_error is True and "Output-Schema-Verletzung" in out.res["error"]


def test_budget_stop_during_repair_is_not_mistaken_for_a_form_error():
    blocked = {"status": "blocked", "error": "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED",
               "content": f"🛑 [BUDGET-CAP BLOCK]: {daily_budget.limit_message(2.0, 2.0)}"}
    out = _schema_run("warn", [blocked])
    assert out.is_error is True
    assert "Tagesbudget erreicht" in out.res["error"]
    assert out.content == '{"titel": "Mandeln"}'


def test_template_marks_script_step_as_warn_only():
    from backend.workflow_templates import _DAG_NODE_PASSTHROUGH_KEYS, _builtin_templates

    template = next(t for t in _builtin_templates() if t["id"] == "kurzvideo_pilot")
    script = next(n for n in template["nodes"] if n["id"] == "kv_script")
    assert script["schema_mode"] == "warn"
    assert "schema_mode" in _DAG_NODE_PASSTHROUGH_KEYS


def test_unknown_price_is_reported(monkeypatch):
    prices = {"status": "ok", "prices": {"bekannt/modell": {"prompt_1m": 1.0, "completion_1m": 2.0}}}
    monkeypatch.setattr("backend.llm_prices.get_llm_prices", lambda refresh=0: prices)
    assert price_notice.price_warning("bekannt/modell") == ""
    assert price_notice.price_warning("neu/modell:free") == ""
    assert "neu/modell" in price_notice.price_warning("neu/modell")
