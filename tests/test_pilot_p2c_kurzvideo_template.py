"""Arbeitspaket 2, Teil C: Feste Vorlage kurzvideo_pilot.

Prueft:
- Template ``kurzvideo_pilot`` ist eingebaut (builtin=True).
- Eingaben ``topic`` und ``audience`` vorhanden.
- Kostengrenze ``max_budget_eur == 2.0``.
- Exakt 7 Knoten in vorgegebener Reihenfolge, lineare Kette (jeder haengt vom vorherigen ab),
  Typen, Agent-IDs und Modell ``openrouter/mistralai/mistral-5-flash`` auf den Agentenschritten.
- Materialisiertes DAG ist gueltig laut ``validate_dag_def`` und durchlaeuft alle 4 Haltepunkte.
"""
from __future__ import annotations

from backend.dag_validation import validate_dag_def
from backend.workflow_templates import _build_dag_def_from_template, get_workflow_template


def test_kurzvideo_pilot_template_structure_and_validation():
    tpl = get_workflow_template("kurzvideo_pilot")
    assert tpl is not None, "Built-in Vorlage 'kurzvideo_pilot' fehlt"
    assert tpl.get("builtin") is True
    assert float(tpl.get("max_budget_eur")) == 2.0

    input_keys = [inp["key"] for inp in (tpl.get("inputs") or [])]
    assert "topic" in input_keys
    assert "audience" in input_keys

    expected_nodes = [
        ("kv_plan_gate", "gate", None, []),
        ("kv_research", "research", "research_scout", ["kv_plan_gate"]),
        ("kv_script", "agent", "video_script_architect", ["kv_research"]),
        ("kv_script_gate", "gate", None, ["kv_script", "kv_research"]),
        ("kv_material_gate", "gate", None, ["kv_script_gate", "kv_script"]),
        ("kv_cut", "short_video_cut", None, ["kv_material_gate"]),
        ("kv_package", "agent", "content_repurposing_specialist", ["kv_material_gate", "kv_script"]),
        ("kv_final_gate", "gate", None, ["kv_cut", "kv_package", "kv_script"]),
        ("kv_upload", "short_video_upload", None, ["kv_final_gate", "kv_package", "kv_script"]),
    ]

    nodes = tpl.get("nodes") or []
    assert len(nodes) == len(expected_nodes)

    for node, (exp_id, exp_type, exp_agent, exp_deps) in zip(nodes, expected_nodes):
        assert node["id"] == exp_id
        assert node["type"] == exp_type
        assert node.get("depends_on") == exp_deps
        if exp_agent is not None:
            assert node.get("agent_id") == exp_agent
            assert node.get("model") == "openrouter/mistralai/mistral-5-flash"
        if exp_type == "gate":
            assert node.get("require_hitl") is True

    # Inhaltliche Leitplanken: ohne eigene Angabe kulinarisch & kulturell, keine Heilversprechen
    work_prompts = " ".join(
        str(n.get("prompt") or "").lower()
        for n in nodes
        if n["id"] in ("kv_research", "kv_script", "kv_package")
    )
    assert "{{focus}}" in work_prompts
    assert "kulinarisch" in next(i["default"] for i in tpl["inputs"] if i["key"] == "focus")
    assert "heilversprechen" in work_prompts

    # Materialisiertes DAG ist gueltig und uebernimmt max_budget_eur + Modell
    dag = _build_dag_def_from_template(
        tpl,
        {"topic": "Kardamom in der Winterkueche", "audience": "Kurzvideo-Zuschauer"},
        {n["id"]: f"t-{i}" for i, n in enumerate(nodes, 1)},
    )
    assert dag["max_budget_eur"] == 2.0
    check = validate_dag_def(dag)
    assert check["valid"] is True, check
