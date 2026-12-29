"""Aenderungswunsch am Haltepunkt: nur der gepruefte Schritt laeuft neu, die Freigabe kommt wieder."""
from __future__ import annotations

import asyncio
import json

import pytest

from backend import gate_change
from backend.dag_persistence import _connect, _ledger_tenant
from backend.workflow_dag_runner import resume_workflow_run, run_workflow_dag
from backend.workflow_templates import _build_dag_def_from_template, get_workflow_template


def _dag():
    gate = {"type": "gate", "require_hitl": True}
    return {
        "id": "wf-change", "title": "Test", "max_budget_eur": 1.0,
        "nodes": [
            {"id": "plan", "depends_on": [], "prompt": "Plan prüfen", **gate},
            {"id": "research", "type": "agent", "agent_id": "a", "prompt": "Suche", "depends_on": ["plan"]},
            {"id": "script", "type": "agent", "agent_id": "a", "prompt": "Schreibe", "depends_on": ["research"]},
            {"id": "check", "depends_on": ["script", "research"], "prompt": "Skript prüfen", **gate},
        ],
    }


@pytest.fixture()
def ledger(tmp_path, monkeypatch):
    from archon.core import permissions

    made = []

    def create(*args, **kwargs):
        made.append(kwargs.get("ref_id"))
        return {"id": f"t-{len(made)}"}

    monkeypatch.setattr(permissions, "get_decision_factory", lambda: create)
    return str(tmp_path / "wf.db"), made


def _row(db, run_id, node_id):
    with _connect(db) as conn:
        return conn.execute(
            "SELECT status, output_json FROM workflow_node_states WHERE tenant_id=? AND run_id=? AND node_id=?",
            (_ledger_tenant(), run_id, node_id),
        ).fetchone()


def test_wish_reruns_only_the_checked_step_and_asks_again(ledger):
    db, made = ledger
    calls = []

    async def executor(node, _upstream):
        calls.append((node["id"], node["prompt"]))
        return {"content": f"Fassung {len(calls)}", "status": "ok"}

    async def scenario():
        await run_workflow_dag(_dag(), executor, run_id="r-change", db_path=db, gate_approvals={"plan": True})
        assert [c[0] for c in calls] == ["research", "script"]
        assert _row(db, "r-change", "check")["status"] == "awaiting_gate"
        gate_change.ensure_changeable("r-change", "check", db)
        assert gate_change.apply_change("r-change", "check", "  kürzer, {{bitte}} ", db) == ["script"]
        await resume_workflow_run("r-change", executor_fn=executor, db_path=db)

    asyncio.run(scenario())
    assert [c[0] for c in calls] == ["research", "script", "script"]
    prompt = calls[-1][1]
    assert prompt.startswith("Schreibe") and "1. kürzer, (bitte)" in prompt and "Fassung 2" in prompt
    assert _row(db, "r-change", "check")["status"] == "awaiting_gate"
    # Die alte Karte ist entschieden, deshalb braucht die neue Fassung eine eigene.
    assert made == ["r-change:check", "r-change:check"]


def test_second_wish_keeps_the_first(ledger):
    db, _made = ledger

    async def executor(node, _upstream):
        return {"content": node["id"], "status": "ok"}

    async def scenario():
        await run_workflow_dag(_dag(), executor, run_id="r-two", db_path=db, gate_approvals={"plan": True})
        for wish in ("kürzer", "lustiger"):
            gate_change.apply_change("r-two", "check", wish, db)
            await resume_workflow_run("r-two", executor_fn=executor, db_path=db)

    asyncio.run(scenario())
    with _connect(db) as conn:
        dag = json.loads(conn.execute("SELECT dag_json FROM workflow_runs WHERE run_id='r-two'").fetchone()[0])
    script = next(n for n in dag["nodes"] if n["id"] == "script")
    assert script["prompt_original"] == "Schreibe"
    assert "1. kürzer" in script["prompt"] and "2. lustiger" in script["prompt"]
    assert script["prompt"].count("Änderungswünsche des Menschen") == 1


def test_short_video_gates_change_the_step_under_review():
    dag = _build_dag_def_from_template(get_workflow_template("kurzvideo_pilot"), {"topic": "Tee"}, {})
    assert gate_change.nodes_to_change(dag, "kv_script_gate") == (["kv_script"], True)
    assert gate_change.nodes_to_change(dag, "kv_final_gate") == (["kv_package"], True)
    # Beim Aufnehmen ist das Skript schon freigegeben; ein neues wuerde fertige Aufnahmen entwerten.
    assert gate_change.nodes_to_change(dag, "kv_material_gate") == ([], False)
    assert gate_change.nodes_to_change(dag, "kv_plan_gate") == (["kv_package", "kv_research", "kv_script"], False)


def test_empty_wish_is_refused():
    with pytest.raises(gate_change.GateChangeError):
        gate_change.clean_wish("  \n ")
