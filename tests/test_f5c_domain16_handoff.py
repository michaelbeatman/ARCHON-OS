# -*- coding: utf-8 -*-
"""Welle F5c — rot markierte Handoffs für Befunde in TABU-Dateien.

Diese Tests bleiben im Normallauf ``xfail`` (strict). Mit ``--runxfail``
liefern sie den roten Nachweis. Der Fix liegt ausserhalb der exklusiven
Schreibrechte dieser Welle und wird mit Datei:Zeile übergeben.
"""
from __future__ import annotations

import asyncio
import re
import sys
import uuid
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


@pytest.mark.xfail(
    strict=True,
    reason=(
        "HANDOFF D16/3: static/js/auth_gate.js:107 (tabu, Current-Stand) und static/index.html "
        "(nicht in Schreibliste) — produktive SPA injiziert keinen traceparent. "
        "Fix: globalen Fetch-Wrapper VOR auth_gate.js laden, X-Trace-Id lesen, Buster erhöhen."
    ),
)
def test_handoff_static_spa_browser_boundary():
    src = _src("static/js/auth_gate.js")
    assert "traceparent" in src
    assert re.search(r"headers\.(set|append)\(\s*['\"]traceparent", src)
    assert "X-Trace-Id" in src


def test_handoff_replay_keeps_trace_and_correlation():
    src = _src("backend/workflow_scheduler.py")
    block = src[src.index("def replay_workflow_event("):]
    block = block[: block.index("\ndef approve_and_replay_hitl_event(")]
    assert "correlation_id=None" not in block
    assert "trace_columns=" in block


def test_handoff_pocketbase_boundary_injects_traceparent():
    erp = _src("backend/erp_manager.py")
    gdpr = _src("backend/gdpr_compliance_engine.py")
    assert "inject_headers(" in erp
    assert "inject_headers(" in gdpr


def test_handoff_dag_node_and_tool_spans_have_explicit_parent(tmp_path, monkeypatch):
    import backend.otel_tracer as otel
    import backend.tool_runtime as tr
    from backend import trace_context as tc
    from backend import trajectory_budget as tb
    from backend.dag_run import run_workflow_dag

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "traj.db"))
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)

    root_span_id = "b" * 16
    node_spans: list[dict] = []

    class _DagTracer:
        def start_trace(self, name, run_id=None, agent_id=None):
            return "a" * 32

        def record_root_span(self, trace_id, span_id, name, attrs=None):
            return root_span_id

        def record_span(self, trace_id, name, span_type, **kwargs):
            node_spans.append(
                {"trace_id": trace_id, "name": name, "span_type": span_type, **kwargs}
            )

        def end_trace(self, trace_id, status):
            return None

    monkeypatch.setattr(otel, "tracer", _DagTracer())
    rid = f"f5c-parent-{uuid.uuid4().hex[:8]}"

    async def _executor(node, upstream):
        return {"status": "success", "content": "ok"}

    result = asyncio.run(run_workflow_dag(
        {
            "id": f"wf-{rid}",
            "root_ticket_id": rid,
            "max_budget_eur": 1.0,
            "nodes": [{"id": "n1", "type": "agent"}],
            "edges": [],
        },
        executor_fn=_executor,
        run_id=rid,
        db_path=str(tmp_path / "dag.db"),
    ))
    assert result["status"] == "completed"
    node_span = next(s for s in node_spans if s["name"] == "dag.node.n1")
    assert node_span["parent_span_id"] == root_span_id

    # Tool-Span: expliziter Handoff (trace_id/span_id) schlaegt den aktiven
    # Kontext; parent ist die uebergebene Span-ID, nie die Trace-ID.
    _ctx_trace, ctx_span = tc.start_trace()
    tool_spans: list[dict] = []

    class _ToolTracer:
        def record_span(self, **kwargs):
            tool_spans.append(kwargs)

    monkeypatch.setattr(otel, "tracer", _ToolTracer())
    explicit_trace = "c" * 32
    explicit_span = "d" * 16
    tr._record_tool_span(
        "pay", trace_id=explicit_trace, span_id=explicit_span, status="OK"
    )
    assert tool_spans, "Tool-Span wurde nicht geschrieben"
    tool_span = tool_spans[-1]
    assert tool_span["trace_id"] == explicit_trace
    assert tool_span["parent_span_id"] == explicit_span
    assert tool_span["parent_span_id"] != ctx_span


def test_handoff_audit_append_event_forces_sampling():
    src = _src("backend/audit_log.py")
    block = src[src.index("def record_event("):]
    block = block[: block.index("\ndef ", 20)] if "\ndef " in block[20:] else block
    assert "force_sample_audit" in block
