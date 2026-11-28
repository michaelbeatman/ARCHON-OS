# -*- coding: utf-8 -*-
"""Welle F5c — rot markierte Handoffs für Befunde in TABU-Dateien.

Diese Tests bleiben im Normallauf ``xfail`` (strict). Mit ``--runxfail``
liefern sie den roten Nachweis. Der Fix liegt ausserhalb der exklusiven
Schreibrechte dieser Welle und wird mit Datei:Zeile übergeben.
"""
from __future__ import annotations

import re
import sys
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


def test_handoff_dag_node_and_tool_spans_have_explicit_parent():
    runner = _src("backend/workflow_dag_runner.py")
    tool = _src("backend/tool_runtime.py")
    assert "parent_span_id=" in runner[runner.index("async def _otel_span("):][:900]
    assert "current_trace_id()" not in tool[tool.index("def _record_tool_span("):][:700]


def test_handoff_audit_append_event_forces_sampling():
    src = _src("backend/audit_log.py")
    block = src[src.index("def record_event("):]
    block = block[: block.index("\ndef ", 20)] if "\ndef " in block[20:] else block
    assert "force_sample_audit" in block
