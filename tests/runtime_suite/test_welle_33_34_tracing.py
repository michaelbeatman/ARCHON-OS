"""WELLE-33/34: Root-Span darf nicht verschwinden, HTTP-Traces müssen enden.

Aus dem Scan:
- WELLE-33: `record_root_span` prüfte die Idempotenz nur über `span_id`. Bei
  einer span_id-Kollision aus einer **fremden** Trace wurde der Ingress-Root-Span
  still verworfen (nachgewiesen 3-fach: traceparent mit der kollidierenden ID →
  `otel_spans` 0 Zeilen für die neue trace_id; Child-Spans zeigten auf einen
  Parent, den es nicht gibt).
- WELLE-34: Die Ingress-Middleware startete den Trace und schrieb den Root-Span,
  rief aber **nie** `end_trace`. Folge: 2795/2795 `otel_traces` standen auf
  RUNNING, und der OTLP-Export (läuft ausschließlich in `end_trace`) hat nie
  stattgefunden (0/0 bei 1003 aufgezeichneten Spans).
"""

from __future__ import annotations

import inspect


def test_welle_33_span_id_kollision_verwirft_root_span_nicht(tmp_path):
    from backend.otel_tracer import OpenTelemetryTracer

    tracer = OpenTelemetryTracer(db_path=str(tmp_path / "otel.db"))
    span_id = "1234567890abcdef"
    erste_trace = "a" * 32
    fremde_trace = "b" * 32

    tracer.record_root_span(erste_trace, span_id, name="http.get.eins")
    tracer.record_root_span(fremde_trace, span_id, name="http.get.zwei")

    conn = tracer._get_conn()
    try:
        paare = {
            (str(r["trace_id"]), str(r["span_id"]))
            for r in conn.execute("SELECT trace_id, span_id FROM otel_spans").fetchall()
        }
    finally:
        conn.close()

    assert (erste_trace, span_id) in paare, "erster Root-Span fehlt"
    assert (fremde_trace, span_id) in paare, (
        "Root-Span der zweiten Trace wurde wegen fremder span_id-Kollision verworfen (WELLE-33)"
    )


def test_welle_33_wiederholung_bleibt_idempotent(tmp_path):
    from backend.otel_tracer import OpenTelemetryTracer

    tracer = OpenTelemetryTracer(db_path=str(tmp_path / "otel.db"))
    trace_id, span_id = "c" * 32, "fedcba0987654321"

    tracer.record_root_span(trace_id, span_id, name="http.get.eins")
    tracer.record_root_span(trace_id, span_id, name="http.get.eins")

    conn = tracer._get_conn()
    try:
        anzahl = conn.execute(
            "SELECT COUNT(*) FROM otel_spans WHERE trace_id = ? AND span_id = ?",
            (trace_id, span_id),
        ).fetchone()[0]
    finally:
        conn.close()

    assert anzahl == 1, "identischer Root-Span wurde doppelt geschrieben"


def test_welle_34_ingress_trace_wird_statushaft_beendet(monkeypatch):
    import archon.services.runtime_endpoints as re_mod
    from backend.otel_tracer import tracer

    aufrufe: list[tuple[str, str]] = []
    monkeypatch.setattr(
        tracer,
        "end_trace",
        lambda tid, status="OK", metadata_update=None: aufrufe.append((tid, status)),
    )
    monkeypatch.setattr(re_mod, "_current_trace_id", lambda: "d" * 32)

    re_mod._finish_ingress_trace(200)
    re_mod._finish_ingress_trace(503)

    assert aufrufe == [("d" * 32, "OK"), ("d" * 32, "ERROR")], (
        "end_trace muss mit passendem Status aufgerufen werden (WELLE-34)"
    )


def test_welle_34_middleware_beendet_nach_der_antwort():
    from archon.services.runtime_endpoints import TraceContextMiddleware

    quelle = inspect.getsource(TraceContextMiddleware.dispatch)

    assert "_finish_ingress_trace" in quelle, (
        "die Ingress-Middleware ruft end_trace nicht auf — Traces bleiben RUNNING"
    )
    assert quelle.index("call_next") < quelle.index("_finish_ingress_trace"), (
        "die Trace darf erst nach der Antwort (mit deren Status) beendet werden"
    )


def test_welle_34_tracing_fehler_bricht_den_request_nicht(monkeypatch):
    import archon.services.runtime_endpoints as re_mod
    from backend.otel_tracer import tracer

    def _boom(*_args, **_kwargs):
        raise RuntimeError("Trace-DB nicht erreichbar")

    monkeypatch.setattr(tracer, "end_trace", _boom)
    monkeypatch.setattr(re_mod, "_current_trace_id", lambda: "e" * 32)

    re_mod._finish_ingress_trace(200)  # darf nicht durchschlagen


def test_welle_33_bestands_db_wird_auf_komposit_pk_migriert(tmp_path):
    """Bestands-DB (span_id als PK) wird migriert, Zeilen bleiben erhalten."""
    import sqlite3

    from backend.otel_tracer import OpenTelemetryTracer

    db = tmp_path / "alt.db"
    conn = sqlite3.connect(db)
    conn.execute(
        "CREATE TABLE otel_traces (trace_id TEXT PRIMARY KEY, task_id TEXT, name TEXT NOT NULL,"
        " agent_id TEXT, status TEXT DEFAULT 'OK', total_tokens INTEGER DEFAULT 0,"
        " total_cost_usd REAL DEFAULT 0.0, duration_ms REAL DEFAULT 0.0,"
        " start_time TEXT NOT NULL, end_time TEXT, metadata_json TEXT)"
    )
    conn.execute(
        "CREATE TABLE otel_spans (span_id TEXT PRIMARY KEY, trace_id TEXT NOT NULL,"
        " parent_span_id TEXT, span_type TEXT NOT NULL, name TEXT NOT NULL, agent_id TEXT,"
        " model TEXT, input_data TEXT, output_data TEXT, status TEXT DEFAULT 'OK',"
        " status_message TEXT, input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0,"
        " total_tokens INTEGER DEFAULT 0, cost_usd REAL DEFAULT 0.0, duration_ms REAL DEFAULT 0.0,"
        " start_time TEXT NOT NULL, end_time TEXT, attributes_json TEXT)"
    )
    conn.execute(
        "INSERT INTO otel_traces (trace_id, name, start_time) VALUES ('t1','alt','2026-01-01T00:00:00Z')"
    )
    conn.execute(
        "INSERT INTO otel_spans (span_id, trace_id, span_type, name, start_time)"
        " VALUES ('s1','t1','root','alt-root','2026-01-01T00:00:00Z')"
    )
    conn.commit()
    conn.close()

    tracer = OpenTelemetryTracer(db_path=str(db))
    conn = tracer._get_conn()
    try:
        pk = [
            r[1]
            for r in sorted(
                (r for r in conn.execute("PRAGMA table_info(otel_spans)").fetchall() if r[5]),
                key=lambda r: r[5],
            )
        ]
        bestand = conn.execute("SELECT COUNT(*) FROM otel_spans").fetchone()[0]
    finally:
        conn.close()

    assert pk == ["trace_id", "span_id"], "Bestands-DB wurde nicht auf den komposit-PK gehoben"
    assert bestand == 1, "Bestandszeilen sind bei der Migration verloren gegangen"

    tracer.record_root_span("t2", "s1", name="http.get.zwei")
    conn = tracer._get_conn()
    try:
        paare = {
            (str(r["trace_id"]), str(r["span_id"]))
            for r in conn.execute("SELECT trace_id, span_id FROM otel_spans").fetchall()
        }
    finally:
        conn.close()
    assert ("t2", "s1") in paare, "nach der Migration ist die Kollision weiterhin blockiert"
