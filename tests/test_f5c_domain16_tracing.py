# -*- coding: utf-8 -*-
"""Welle F5c / Domäne 16 — rot-grün-Beweise für die 8 Audit-Befunde.

Nur die im Auftrag freigegebenen Dateien werden hier geprüft. Befunde in
tabu-Dateien stehen in ``test_f5c_domain16_handoff.py`` (xfail mit Handoff).
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TRACE_ID = "1" * 32
SPAN_ID = "2" * 16
CHILD_ID = "3" * 16
ORPHAN_ID = "4" * 16


def _tracer(tmp_path, monkeypatch):
    from backend.otel_tracer import OpenTelemetryTracer

    tr = OpenTelemetryTracer(db_path=str(tmp_path / "f5c_tracing.db"))
    monkeypatch.setattr("backend.otel_tracer.tracer", tr)
    return tr


class _Request:
    def __init__(self, path: str, method: str = "GET", headers=None):
        self.headers = headers or {}
        self.url = types.SimpleNamespace(path=path)
        self.method = method
        self.scope = {"path": path}


class _Response:
    def __init__(self, status=200):
        self.headers = {}
        self.status_code = status


async def _asgi_app(scope, receive, send):
    pass


def _middleware():
    from archon.services import runtime_endpoints as re

    return re.TraceContextMiddleware(app=_asgi_app)

def _dispatch(middleware, path, call_next, method="GET", headers=None):
    return asyncio.run(
        middleware.dispatch(_Request(path, method, headers), call_next)
    )


# ---------------------------------------------------------------- F1 Ingress
def test_f1_ingress_persists_real_root_span(tmp_path, monkeypatch):
    """Befund 1: der Ingress muss die aktive Span-ID als Root-Zeile speichern."""
    from archon.services import runtime_endpoints as re
    from backend import trace_context as tc

    tr = _tracer(tmp_path, monkeypatch)
    tp = tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True)
    tc.start_trace(tp)

    async def call_next(_request):
        return _Response()

    _dispatch(
        _middleware(),
        "/api/system/health",
        call_next,
        headers={"traceparent": tp},
    )

    with sqlite3.connect(tr.db_path) as conn:
        rows = conn.execute(
            "SELECT span_id, COALESCE(parent_span_id, ''), span_type FROM otel_spans WHERE trace_id = ?",
            (TRACE_ID,),
        ).fetchall()
    # 16-01: persistiert wird die vom Middleware-Request erzeugte
    # Server-span_id, nicht die Client-span_id aus dem eingehenden traceparent.
    assert len(rows) == 1 and rows[0][2] == "root", rows
    assert rows[0][1] == "", rows  # Root: kein Parent ohne Parent-Span
    assert rows[0][0] != SPAN_ID, rows

    # Negativtest aus dem Audit: keine Parent-ID ohne vorhandenen Parent-Span.
    with sqlite3.connect(tr.db_path) as conn:
        dangling = conn.execute(
            "SELECT COUNT(*) FROM otel_spans WHERE COALESCE(parent_span_id, '') != '' "
            "AND parent_span_id NOT IN (SELECT span_id FROM otel_spans)"
        ).fetchone()[0]
    assert dangling == 0


def test_f1_otlp_fallback_uses_persisted_root_not_synthetic_id(tmp_path, monkeypatch):
    """Befund 1: OTLP-Fallback darf nur eine echte persistierte Root-Zeile nutzen."""
    tr = _tracer(tmp_path, monkeypatch)
    tr.start_trace("http.root", trace_id=TRACE_ID)
    tr.record_span(TRACE_ID, "http.GET.api", "root", _span_id=SPAN_ID)

    tree = {"trace_id": TRACE_ID, "name": "http.root", "spans": []}
    spans = tr._build_otlp_payload(tree)["resourceSpans"][0]["scopeSpans"][0]["spans"]
    assert len(spans) == 1, spans
    assert spans[0]["spanId"] == SPAN_ID


# ------------------------------------------------------------------ F2 DAG
def test_f2_thread_launcher_keeps_trace_context(tmp_path, monkeypatch):
    """Befund 2: der Thread-Launcher muss den Request-Kontext in den DAG tragen."""
    from backend import trace_context as tc
    from backend import workflow_templates as wt

    captured: dict = {}

    async def fake_run_workflow_dag(dag_def, run_id):
        captured["trace_id"] = tc.current_trace_id()
        captured["span_id"] = tc.current_span_id()
        captured["sampled"] = tc.current_sampled()
        return None

    monkeypatch.setitem(
        sys.modules,
        "backend.workflow_dag_runner",
        types.SimpleNamespace(run_workflow_dag=fake_run_workflow_dag),
    )
    monkeypatch.setattr(wt.asyncio, "get_running_loop", lambda: (_ for _ in ()).throw(RuntimeError()))

    class _Thread:
        def __init__(self, target, args=(), **kwargs):
            self.target, self.args = target, args

        def start(self):
            self.target(*self.args)

    monkeypatch.setattr(wt.threading, "Thread", _Thread)

    with tc.use_trace_context(
        trace_id=TRACE_ID,
        span_id=SPAN_ID,
        traceparent=tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True),
        sampled=True,
    ):
        result = wt._schedule_dag_execution({"id": "wf"}, "run-1")

    assert result["execution"] == "thread"
    assert captured == {"trace_id": TRACE_ID, "span_id": SPAN_ID, "sampled": True}, captured


# ------------------------------------------------------- F6 Audit-Sampling
def test_f6_forced_audit_sampling_beats_always_off(tmp_path, monkeypatch):
    """Befund 6: Audit-Pfade erzeugen trotz always_off/-00 einen gesampelten Span."""
    from backend import trace_context as tc

    monkeypatch.setenv("OTEL_TRACES_SAMPLER", "always_off")
    tr = _tracer(tmp_path, monkeypatch)
    tc.start_trace(tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=False))
    assert tc.current_sampled() is False

    with tc.forced_audit_sampling():
        assert tc.current_sampled() is True
        tr.start_trace("audit.hitl", trace_id=TRACE_ID)
        span_id = tr.record_span(TRACE_ID, "audit.hitl.event", "audit")
        assert span_id, "Audit-Span wurde trotz 1.0-Pflicht verworfen"
        attrs = json.loads(tr.get_trace_tree(TRACE_ID)["spans"][0]["attributes_json"])
        assert attrs["archon.sampled"] is True

    # Der Kontext muss nach dem Chokepoint wieder auf den Ursprungswert zurück.
    assert tc.current_sampled() is False


def test_f6_middleware_forces_sampling_on_hitl_route(tmp_path, monkeypatch):
    """Befund 6: /api/decisions/decide ist der HTTP-Chokepoint für Sampling 1.0."""
    from archon.services import runtime_endpoints as re
    from backend import trace_context as tc

    tr = _tracer(tmp_path, monkeypatch)
    seen: dict = {}

    async def call_next(_request):
        seen["sampled"] = tc.current_sampled()
        seen["trace_id"] = tc.current_trace_id()
        return _Response()

    _dispatch(
        _middleware(),
        "/api/decisions/decide",
        call_next,
        method="POST",
        headers={"traceparent": tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=False)},
    )
    assert seen["sampled"] is True, seen
    assert seen["trace_id"] == TRACE_ID

    with sqlite3.connect(tr.db_path) as conn:
        rows = conn.execute(
            "SELECT span_id, span_type FROM otel_spans WHERE trace_id = ?", (TRACE_ID,)
        ).fetchall()
    # 16-01: persistiert wird die Server-span_id, nicht die Client-span_id.
    assert len(rows) == 1 and rows[0][1] == "root", rows
    assert rows[0][0] != SPAN_ID, rows


# --------------------------------------------------------- F7 Span-Baum
def test_f7_hierarchical_tree_with_orphans_and_endpoint(tmp_path, monkeypatch):
    """Befund 7: get_trace_tree liefert Children + Orphans, der Router reicht sie durch."""
    from backend import trace_context as tc

    tr = _tracer(tmp_path, monkeypatch)
    tc.start_trace(tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True))
    tr.start_trace("dag.run", trace_id=TRACE_ID)
    tr.record_span(TRACE_ID, "http.POST.api", "root", _span_id=SPAN_ID)
    node = tr.record_span(TRACE_ID, "dag.node.n1", "agent", parent_span_id=SPAN_ID)
    tool = tr.record_span(TRACE_ID, "tool.search", "tool", parent_span_id=node)

    # Orphan mit nicht existierendem Parent (aus Befund 1/2 bekannte Erscheinung).
    with sqlite3.connect(tr.db_path) as conn:
        conn.execute(
            "INSERT INTO otel_spans (span_id, trace_id, parent_span_id, span_type, name, start_time) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (ORPHAN_ID, TRACE_ID, "f" * 16, "agent", "dag.node.orphan", "2026-11-28T10:00:00+00:00"),
        )
        conn.commit()

    tree = tr.get_trace_tree(TRACE_ID)
    assert tree["root_span_id"] == SPAN_ID
    assert len(tree["children"]) == 1
    assert tree["children"][0]["span_id"] == SPAN_ID
    assert tree["children"][0]["children"][0]["span_id"] == node
    assert tree["children"][0]["children"][0]["children"][0]["span_id"] == tool
    assert [o["span_id"] for o in tree["orphans"]] == [ORPHAN_ID]
    assert len(tree["spans"]) == 4  # flache Liste bleibt kompatibel

    from archon.routers.operations_dag import api_get_otel_trace_tree

    result = api_get_otel_trace_tree(TRACE_ID)
    assert result["trace"]["children"][0]["children"][0]["span_id"] == node
    assert result["trace"]["orphans"][0]["span_id"] == ORPHAN_ID


# --------------------------------------------------------- F8 Event-Mesh
def test_f8_event_mesh_persists_trace_columns_and_binds_correlation(tmp_path, monkeypatch):
    """Befund 8: Inbound-Event trägt trace_id und correlation_id der Ursprungskette."""
    from backend import event_mesh as em
    from backend import trace_context as tc

    db = str(tmp_path / "f5c_mesh.db")
    mesh = em.EventMesh(db_path=db)
    tc.start_trace(tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True))
    captured: dict = {}
    monkeypatch.setattr(
        "backend.workflow_scheduler.dispatch_workflow_event",
        lambda **kwargs: captured.update(kwargs) or {"status": "ok"},
    )
    monkeypatch.setattr(em, "_audit_webhook_event", lambda *a, **k: {})

    result = mesh.ingest_inbound_event(
        "test", "generic_event", {"foo": "bar"}, correlation_id="inbound-abc"
    )
    assert result.get("status") == "success", result

    with sqlite3.connect(db) as conn:
        cols = {row[1] for row in conn.execute("PRAGMA table_info(event_mesh_log)").fetchall()}
        row = conn.execute(
            "SELECT trace_id, correlation_id FROM event_mesh_log ORDER BY id DESC LIMIT 1"
        ).fetchone()
    assert {"trace_id", "span_id", "traceparent", "tracestate", "correlation_id"} <= cols, cols
    assert row[0] == TRACE_ID, row
    assert TRACE_ID in row[1], row
    assert TRACE_ID in captured["correlation_id"], captured
    assert captured["trace_columns"]["trace_id"] == TRACE_ID, captured


# ------------------------------------------------- F3 Next.js-Client (erlaubt)
def test_f3_archon_api_exports_global_browser_installer():
    """Befund 3 (erlaubter Anteil): tracedFetch muss global installierbar sein."""
    src = (ROOT / "frontend" / "src" / "lib" / "archon-api.ts").read_text(encoding="utf-8")
    assert "export function adoptArchonTraceResponse" in src
    assert "export function installArchonTraceFetch" in src
    assert "adoptArchonTraceResponse(res)" in src
    assert "window.fetch" in src
    assert "installedArchonTraceFetch" in src
