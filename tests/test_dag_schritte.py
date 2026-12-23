"""Einzelschritte des Workflow-Laufs: Zulassung, Fan-out, Scheduler, Endstatus."""
from __future__ import annotations

import asyncio
from types import SimpleNamespace

import pytest

from backend import dag_run as dr
from backend import dag_validation


def _run(nodes=(), edges=None, **changes):
    node_map = {n["id"]: n for n in nodes}
    run = dr._DagRun(
        rid="r", wf_id="wf", dag_def={}, executor=None, db_path=None, tenant_id="t", now=0.0,
        node_map=node_map, edge_map=edges or {}, pending=set(node_map),
    )
    for key, value in changes.items():
        setattr(run, key, value)
    return run


@pytest.mark.parametrize(("upstream", "erwartet"), [
    ({"a": {"parsed_output": {"items": [1]}}}, [1]),
    ({"a": {"content": "[kaputt]"}, "b": {"results": [2]}}, [2]),
    ({"a": {"content": '["x"]'}}, ["x"]),
    ({"a": {"parsed_output": []}, "b": [3]}, []),
    ({"a": "text"}, []),
])
def test_map_nimmt_die_erste_liste_der_vorgaenger(upstream, erwartet):
    assert dr._items_from_upstream(upstream, "items") == erwartet


def test_haltepunkt_scheitert_nie_am_budget(monkeypatch):
    async def _claim(node):
        run = _run([node], dag_def={"max_budget_eur": 0.1}, outputs={"x": {"cost_usd": 0.5}})
        return await dr._claim_node_budget(run, node["id"], node), run

    monkeypatch.setattr(dr, "_update_kanban_task_status", lambda *_a, **_k: None)
    (erlaubt, _rest), run = asyncio.run(_claim({"id": "g", "type": "gate"}))
    assert erlaubt and not run.budget_blocked
    (erlaubt, _rest), run = asyncio.run(_claim({"id": "a", "type": "agent"}))
    assert not erlaubt and run.budget_blocked and run.statuses == {"a": "blocked"}


def test_aufgefangener_fehler_ist_kein_laufabbruch():
    run = _run(
        [{"id": "a"}, {"id": "b"}],
        {"b": [{"from": "a", "condition": "on_failure"}]},
        statuses={"a": "failed", "b": "completed"}, pending=set(),
    )
    assert dr._resolve_run_status(run) == ("completed", None)
    run.statuses["b"] = "skipped_condition"
    assert dr._resolve_run_status(run)[0] == "failed"


def test_verlorene_lease_startet_keine_weiteren_nodes(monkeypatch):
    async def _verboten(*_args):
        raise AssertionError("Node trotz verlorener Lease gestartet")

    monkeypatch.setattr(dr, "_run_node", _verboten)
    run = _run([{"id": "a"}], lease_guard=SimpleNamespace(lost=SimpleNamespace(is_set=lambda: True)))
    asyncio.run(dr._drive_ready_queue(run))
    assert run.lease_lost and run.statuses == {"a": "failed"}
    assert dr._resolve_run_status(run)[0] == "failed"


def test_werkzeug_ohne_freigegebenen_haltepunkt_wird_nicht_ausgefuehrt(monkeypatch):
    async def _verboten(*_args, **_kwargs):
        raise AssertionError("Werkzeug ohne Freigabe ausgeführt")

    monkeypatch.setattr(dr, "_exec_with_retry_and_timeout", _verboten)
    node = {"id": "a", "tool": sorted(dag_validation._PRIVILEGED_NODE_TOOLS)[0]}
    run = _run([node])
    call = dr._build_node_call(run, "a", node, {}, "fp", None)
    out, status = asyncio.run(dr._dispatch_node(run, call))
    assert status == "awaiting_gate"
    assert out["error"] == "HITL_GATE_ANCESTOR_NOT_APPROVED"
