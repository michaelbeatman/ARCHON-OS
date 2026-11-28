# -*- coding: utf-8 -*-
"""H4-Endwelle — Domänen 02/13/16 Rest-Handoffs.

Nur gezielte Tests. Kein conftest, keine Tabu-Datei wird beschrieben.
Zuerst rot ausgeführt, dann gepatcht, dann gruen.
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TRACE_ID = "1" * 32
ROOT_SPAN = "a" * 16


# ------------------------------------------------------------------ D16 / H4
def test_h4_dag_otel_span_reaches_record_span_with_parent(monkeypatch):
    """_otel_span() muss parent_span_id an tracer.record_span reichen."""
    import backend.otel_tracer as ot
    import backend.workflow_dag_runner as wdr

    calls: list = []

    class _FakeTracer:
        def record_span(self, trace_id, **kwargs):
            calls.append((trace_id, kwargs))
            return "child"

    monkeypatch.setattr(ot, "tracer", _FakeTracer())
    asyncio.run(
        wdr._otel_span(
            TRACE_ID,
            name="dag.node.n1",
            span_type="agent",
            parent_span_id=ROOT_SPAN,
        )
    )
    assert calls, "record_span wurde nie aufgerufen"
    assert calls[0][0] == TRACE_ID
    assert calls[0][1].get("parent_span_id") == ROOT_SPAN, calls


def test_h4_dag_otel_start_persists_root_and_node_uses_it(tmp_path, monkeypatch):
    """Ein DAG-Run braucht einen persistierten Root-Span als echte Parent-Kante."""
    import backend.otel_tracer as ot
    import backend.workflow_dag_runner as wdr

    tr = ot.OpenTelemetryTracer(db_path=str(tmp_path / "h4_spans.db"))
    monkeypatch.setattr(ot, "tracer", tr)

    tid = asyncio.run(wdr._otel_start("workflow.wf-h4", "run-h4"))
    assert tid
    asyncio.run(
        wdr._otel_span(
            tid,
            name="dag.node.n1",
            span_type="agent",
            attributes={"run_id": "run-h4", "node_id": "n1"},
        )
    )

    with sqlite3.connect(tr.db_path) as conn:
        rows = conn.execute(
            "SELECT name, span_id, COALESCE(parent_span_id, ''), span_type "
            "FROM otel_spans WHERE trace_id = ? ORDER BY name",
            (tid,),
        ).fetchall()
    roots = [r for r in rows if r[3] == "root"]
    nodes = [r for r in rows if r[0] == "dag.node.n1"]
    assert len(roots) == 1, f"kein persistierter Root-Span: {rows}"
    assert len(nodes) == 1, f"kein Node-Span: {rows}"
    assert nodes[0][2] == roots[0][1], f"Node-Span haengt nicht am Root: {rows}"
    with sqlite3.connect(tr.db_path) as conn:
        dangling = conn.execute(
            "SELECT COUNT(*) FROM otel_spans WHERE COALESCE(parent_span_id, '') != '' "
            "AND parent_span_id NOT IN (SELECT span_id FROM otel_spans)"
        ).fetchone()[0]
    assert dangling == 0, dangling


# ------------------------------------------------------------------ D13 / M03
def test_h4_kanban_meta_max_hops_is_ssot_three():
    """config/kanban_meta.json darf nicht mehr max_hops=5 behaupten."""
    cfg = json.loads((ROOT / "config" / "kanban_meta.json").read_text(encoding="utf-8"))
    assert cfg["budget_caps"]["max_hops"] == 3
    assert cfg["budget_caps"]["enforced_by"] == "backend/trajectory_budget.py"


# ------------------------------------------------------------------ D13 / H03
def test_h4_replan_endpoint_has_no_client_trajectory_id():
    """Der Replan-Deckel ist clientfest: kein trajectory_id im Body oder Aufruf."""
    import archon.routers.execution as ex

    assert "trajectory_id" not in ex._ReplanRequest.model_fields
    src = (ROOT / "archon" / "routers" / "execution.py").read_text(encoding="utf-8")
    block = src[src.index("def api_request_dag_replan("):]
    assert "body.trajectory_id" not in block
    assert "trajectory_id=" not in block


# ------------------------------------------------------------------ D02 / V05
def test_h4_paused_budget_is_a_hard_gate(tmp_path, monkeypatch):
    """paused_budget blockiert check() und reserve() auch bei freiem Cap."""
    import backend.role_budget_engine as rbe

    db = str(tmp_path / "h4_budget.db")
    rbe.set_role_budget_policy("h4-paused", daily_token_budget=1_000_000, db_path=db)
    rbe.set_role_budget_status("h4-paused", "paused_budget", db_path=db)
    bank = rbe.BudgetBank(db_path=db)
    chk = bank.check("h4-paused", estimated_tokens=1)
    res = bank.reserve("h4-paused", estimated_tokens=1, task_id="t-h4")
    assert chk["allowed"] is False and chk["error_code"] == "ROLE_PAUSED_BUDGET"
    assert res["allowed"] is False and res["error_code"] == "ROLE_PAUSED_BUDGET"
    # HITL-Freigabe ist ein zweiter, auditierbarer Aufruf.
    rbe.set_role_budget_status("h4-paused", "active", db_path=db)
    assert bank.check("h4-paused", estimated_tokens=1)["allowed"] is True


@pytest.mark.xfail(
    strict=True,
    reason=(
        "HANDOFF H4/V05-Rest: core_dispatcher.py:968-985 (TABU) schreibt den "
        "Settlement-Fehler nur in res['budget_status'], nicht in die SSOT. "
        "Der aufrufbare Helper backend/role_budget_engine.set_role_budget_status() "
        "steht bereit; der Chokepoint muss ihn im Except-Pfad aufrufen."
    ),
)
def test_h4_settlement_error_pauses_role_in_ssot():
    import core_dispatcher as cd

    src = (ROOT / "core_dispatcher.py").read_text(encoding="utf-8")
    block = src[src.index("def _mark_budget_settlement_failed("):]
    block = block[: block.index("\ndef ", 10)]
    assert "set_role_budget_status(" in block
