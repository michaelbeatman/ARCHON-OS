# -*- coding: utf-8 -*-
"""P5 — Vertragstests fuer den Hop-Trace-Bridge und die kausale Fehlerkette.

Rein lokal: keine Live-APIs, kein create_decision, keine Kanban-Tasks,
kein Container-Restart. Der Tracer wird auf eine tmp-DB gemountet.
"""
from __future__ import annotations

import asyncio
import sqlite3
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TRACE_ID = "a" * 32
SPAN_ID = "b" * 16
PARENT_ID = "c" * 16
CHILD_ID = "d" * 16


def _tp(tid: str = TRACE_ID, sid: str = SPAN_ID) -> str:
    return f"00-{tid}-{sid}-01"


# ---------------------------------------------------------------- Ausgehend


def test_build_outbound_w3c_hops_keep_trace_and_parent():
    from backend import trace_bridge as bridge

    for hop in (bridge.HOP_HERMES, bridge.HOP_OMNIROUTE, bridge.HOP_POCKETBASE):
        ex = bridge.build_outbound(
            hop, TRACE_ID, SPAN_ID, PARENT_ID,
            headers={"Content-Type": "application/json"}, payload={"keep": 1},
        )
        assert ex.headers["traceparent"] == _tp()
        assert "archon=" + PARENT_ID in ex.headers["tracestate"]
        assert ex.headers["Content-Type"] == "application/json"
        assert ex.payload == {"keep": 1}
        assert ex.parent_span_id == PARENT_ID


def test_build_outbound_n8n_adds_payload_fields_without_overwrite():
    from backend import trace_bridge as bridge

    ex = bridge.build_outbound(
        bridge.HOP_N8N, TRACE_ID, SPAN_ID, PARENT_ID,
        payload={"action": "none", "trace_id": "do-not-overwrite"},
    )
    assert ex.headers["traceparent"] == _tp()
    assert ex.payload["action"] == "none"
    assert ex.payload["trace_id"] == "do-not-overwrite"
    assert ex.payload["span_id"] == SPAN_ID
    assert ex.payload["parent_span_id"] == PARENT_ID


def test_build_outbound_rejects_bad_ids_and_unknown_hop():
    from backend import trace_bridge as bridge

    with pytest.raises(ValueError):
        bridge.build_outbound("unknown", TRACE_ID, SPAN_ID)
    with pytest.raises(ValueError):
        bridge.build_outbound(bridge.HOP_HERMES, "0" * 32, SPAN_ID)
    with pytest.raises(ValueError):
        bridge.build_outbound(bridge.HOP_HERMES, TRACE_ID, "not-a-span")


# ---------------------------------------------------------------- Eingehend


def test_read_inbound_w3c_child_is_verified():
    from backend import trace_bridge as bridge

    ex = bridge.build_outbound(bridge.HOP_HERMES, TRACE_ID, SPAN_ID, PARENT_ID)
    ex.response_headers = {"TraceParent": _tp(TRACE_ID, CHILD_ID)}
    corr = bridge.read_inbound(ex)
    assert corr.verification == "verified"
    assert corr.source == "w3c_response"
    assert corr.correlation_id == CHILD_ID


def test_read_inbound_echoed_traceparent_is_only_best_effort():
    from backend import trace_bridge as bridge

    ex = bridge.build_outbound(bridge.HOP_HERMES, TRACE_ID, SPAN_ID, PARENT_ID)
    ex.response_headers = {"traceparent": _tp()}
    corr = bridge.read_inbound(ex)
    assert corr.verification == "best_effort"
    assert corr.source == "echoed_traceparent"
    assert "gespiegelt" in corr.detail


def test_read_inbound_n8n_execution_id_is_best_effort():
    from backend import trace_bridge as bridge

    ex = bridge.build_outbound(bridge.HOP_N8N, TRACE_ID, SPAN_ID, PARENT_ID)
    ex.response_body = {
        "status": "accepted", "verified": "hmac_sha256", "executionId": "exec-4711",
    }
    corr = bridge.read_inbound(ex)
    assert corr.verification == "best_effort"
    assert corr.source == "n8n_execution_id"
    assert corr.correlation_id == "exec-4711"


def test_read_inbound_pocketbase_record_trace_id_is_verified():
    from backend import trace_bridge as bridge

    ex = bridge.build_outbound(bridge.HOP_POCKETBASE, TRACE_ID, SPAN_ID, PARENT_ID)
    ex.response_body = {"id": "rec42", "trace_id": TRACE_ID}
    corr = bridge.read_inbound(ex)
    assert corr.verification == "verified"
    assert corr.source == "pocketbase_record_trace_id"
    assert corr.correlation_id == TRACE_ID


def test_read_inbound_missing_correlation_never_invents_one():
    from backend import trace_bridge as bridge

    ex = bridge.build_outbound(bridge.HOP_OMNIROUTE, TRACE_ID, SPAN_ID, PARENT_ID)
    corr = bridge.read_inbound(ex)
    assert corr.verification == "missing"
    assert corr.source == "none"
    assert corr.correlation_id == ""
    assert "nichts erfunden" in corr.detail


def test_read_inbound_omniroute_completion_id_is_best_effort():
    from backend import trace_bridge as bridge

    ex = bridge.build_outbound(bridge.HOP_OMNIROUTE, TRACE_ID, SPAN_ID, PARENT_ID)
    ex.response_body = {"id": "chatcmpl-1"}
    corr = bridge.read_inbound(ex)
    assert corr.verification == "best_effort"
    assert corr.source == "omniroute_completion_id"
    assert corr.correlation_id == "chatcmpl-1"


# ---------------------------------------------------------------- Fehlerkette


def _tree():
    def span(sid, parent, name, status="OK", **attrs):
        return {
            "span_id": sid, "parent_span_id": parent, "name": name,
            "span_type": "hop" if parent else "root", "status": status,
            "status_message": "" if status == "OK" else "OmniRoute 502",
            "attributes_json": __import__("json").dumps(attrs),
        }

    root = span(SPAN_ID, "", "task.root")
    hermes = span(PARENT_ID, SPAN_ID, "hermes", archon_hop_name="hermes")
    bad = span(CHILD_ID, PARENT_ID, "omniroute", "ERROR",
               archon_correlation_verification="best_effort",
               archon_correlation_source="omniroute_completion_id")
    orphan = span("e" * 16, "f" * 16, "pocketbase", "ERROR", orphan_reason="missing_parent")
    return {
        "trace_id": TRACE_ID, "spans": [root, hermes, bad, orphan],
        "root_span_id": SPAN_ID, "orphans": [orphan],
    }


def test_build_error_chain_keeps_parent_links_and_flags_orphans():
    from backend import trace_bridge as bridge

    chain = bridge.build_error_chain(_tree())
    assert chain["trace_id"] == TRACE_ID
    assert chain["error_count"] == 2
    assert chain["complete"] is False
    first = chain["chains"][0]
    assert [n["span_id"] for n in first] == [SPAN_ID, PARENT_ID, CHILD_ID]
    assert first[2]["parent_span_id"] == PARENT_ID
    assert first[2]["hop"] == "omniroute"
    assert first[2]["correlation"]["verification"] == "best_effort"


def test_causal_error_chain_without_trace_is_honest():
    from backend import trace_bridge as bridge

    result = bridge.causal_error_chain(TRACE_ID, tree=None, tracer=_NoTrace())
    assert result["chains"] == []
    assert result["error_count"] == 0
    assert result["complete"] is False
    assert result["notes"]


class _NoTrace:
    def get_trace_tree(self, _task_id):
        return None


# ------------------------------------------------------------- Span-Kette


def _tracer(tmp_path, monkeypatch):
    from backend.otel_tracer import OpenTelemetryTracer

    tr = OpenTelemetryTracer(db_path=str(tmp_path / "p5_trace_bridge.db"))
    monkeypatch.setattr("backend.otel_tracer.tracer", tr)
    return tr


def _spans(tr):
    with sqlite3.connect(tr.db_path) as conn:
        conn.row_factory = sqlite3.Row
        return [dict(r) for r in conn.execute("SELECT * FROM otel_spans")]


def test_trace_hop_records_parent_span_and_correlation(tmp_path, monkeypatch):
    from backend import trace_context as tc

    tr = _tracer(tmp_path, monkeypatch)
    with tc.use_trace_context(trace_id=TRACE_ID, span_id=PARENT_ID, sampled=True):
        from backend import trace_bridge as bridge

        with tc.trace_hop(bridge.HOP_N8N, payload={"action": "none"}) as ex:
            ex.response_body = {"status": "accepted", "executionId": "exec-1"}
        assert ex.payload["parent_span_id"] == PARENT_ID

    rows = [r for r in _spans(tr) if r["span_id"] == ex.span_id]
    assert len(rows) == 1
    row = rows[0]
    assert row["parent_span_id"] == PARENT_ID
    assert row["trace_id"] == TRACE_ID
    attrs = __import__("json").loads(row["attributes_json"])
    assert attrs["archon.hop_name"] == "n8n"
    assert attrs["archon.correlation_source"] == "n8n_execution_id"
    assert attrs["archon.correlation_verification"] == "best_effort"
    assert attrs["archon.correlation_id"] == "exec-1"


def test_trace_hop_marks_exception_as_error(tmp_path, monkeypatch):
    from backend import trace_context as tc

    tr = _tracer(tmp_path, monkeypatch)
    with tc.use_trace_context(trace_id=TRACE_ID, span_id=PARENT_ID, sampled=True):
        from backend import trace_bridge as bridge

        with pytest.raises(RuntimeError, match="hop failed"):
            with tc.trace_hop(bridge.HOP_HERMES):
                raise RuntimeError("hop failed")

    rows = [r for r in _spans(tr) if r["status"] == "ERROR"]
    assert rows and "hop failed" in (rows[0]["status_message"] or "")


# ------------------------------------------------------------- Router/UI


def test_mission_control_trace_chain_endpoint(monkeypatch):
    from archon.routers import mission_control as mc

    seen = {}

    def fake_chain(task_id, **kwargs):
        seen["task_id"] = task_id
        return {"trace_id": TRACE_ID, "chains": [[{"span_id": CHILD_ID}]],
                "error_count": 1, "complete": False, "notes": []}

    monkeypatch.setattr("backend.trace_bridge.causal_error_chain", fake_chain, raising=False)
    result = asyncio.run(mc.get_mission_control_trace_chain("task-42"))
    assert seen["task_id"] == "task-42"
    assert result["status"] == "ok"
    assert result["task_id"] == "task-42"
    assert result["trace_id"] == TRACE_ID
    assert result["chains"][0][0]["span_id"] == CHILD_ID


def test_trace_error_event_marks_missing_correlation():
    from archon.routers import mission_control as mc

    assert mc.build_trace_error_event("task-1", {"chains": []}) is None
    event = mc.build_trace_error_event("task-1", {
        "trace_id": TRACE_ID, "complete": False,
        "chains": [[{"span_id": CHILD_ID, "correlation": {
            "verification": "missing", "source": "none", "detail": "keine Korrelation",
        }}]],
    })
    assert event is not None
    assert event["type"] == "trace_error_chain"
    data = event["data"]
    assert data is not None
    assert data["task_id"] == "task-1"
    assert data["complete"] is False
    assert data["chain"][0]["correlation"]["verification"] == "missing"


def test_frontend_wiring_contract():
    ts = (ROOT / "frontend/src/lib/archon-api.ts").read_text(encoding="utf-8")
    js = (ROOT / "static/js/chat_engine.js").read_text(encoding="utf-8")
    assert "TRACE_ERROR_CHAIN" in ts
    assert "getMissionControlTraceChain" in ts
    assert "TRACE_ERROR_CHAIN" in js
    assert "trace_error_chain" in js
    assert "window.archonTraceErrorChain" in js
