# -*- coding: utf-8 -*-
"""Welle F5e / Domäne 16 — rot-grün-Beweise für die vier offenen Tracing-Pfade.

Die Tests rufen echte Produktivfunktionen auf (Replay, Audit-Chokepoint,
PocketBase-Grenzen) bzw. führen den tatsächlich ausgelieferten Inline-Fetch-
Wrapper aus ``static/index.html`` in Node aus. Kein ``tests/conftest.py``,
keine Änderung an fremden Testdateien.
"""
from __future__ import annotations

import json
import re
import sqlite3
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TRACE_ID = "1" * 32
SPAN_ID = "2" * 16
CHILD_RE = re.compile(r"^00-[0-9a-f]{32}-[0-9a-f]{16}-01$")


def _traceparent_ids(value: str) -> tuple[str, str]:
    assert CHILD_RE.match(value or ""), value
    return value[3:35], value[36:52]


# ------------------------------------------------------ 1. Event-Bus-Replay
def test_replay_keeps_causal_trace_and_correlation(tmp_path, monkeypatch):
    from backend import trace_context as tc
    from backend import workflow_scheduler as ws
    from backend.otel_tracer import OpenTelemetryTracer

    tracer = OpenTelemetryTracer(db_path=str(tmp_path / "replay_spans.db"))
    monkeypatch.setattr("backend.otel_tracer.tracer", tracer)
    tc.start_trace(tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True))
    tracer.start_trace(name="event.origin", trace_id=TRACE_ID)
    tracer.record_span(TRACE_ID, "event.origin", "event", _span_id=SPAN_ID)

    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute(
        "CREATE TABLE workflow_events (id TEXT, source TEXT, event_type TEXT, title TEXT, "
        "summary TEXT, payload_json TEXT, correlation_id TEXT, status TEXT, tenant_id TEXT, "
        "trace_id TEXT, span_id TEXT, traceparent TEXT, tracestate TEXT)"
    )
    conn.execute(
        "INSERT INTO workflow_events VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            "evt-1", "inbox", "sample_event", "Titel", "Zusammenfassung", "{}",
            "orig-corr-123", "triggered", "default", TRACE_ID, SPAN_ID,
            tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True), "vendor=archon",
        ),
    )
    conn.commit()
    monkeypatch.setattr(ws, "init_schedules_db", lambda: None)
    monkeypatch.setattr(ws, "_get_conn", lambda: conn)

    captured: dict = {}
    monkeypatch.setattr(
        ws, "dispatch_workflow_event",
        lambda **kwargs: captured.update(kwargs) or {"status": "ok"},
    )

    result = ws.replay_workflow_event("evt-1", tenant_id="default")
    assert result["status"] == "ok"
    assert captured["correlation_id"] == "orig-corr-123", captured
    assert captured["skip_dedup"] is True, captured
    cols = captured["trace_columns"]
    assert cols["trace_id"] == TRACE_ID, cols
    assert cols["span_id"] != SPAN_ID, cols
    assert cols["tracestate"] == "vendor=archon", cols
    assert _traceparent_ids(cols["traceparent"])[0] == TRACE_ID

    with sqlite3.connect(tracer.db_path) as check:
        parents = [
            row[0] for row in check.execute(
                "SELECT parent_span_id FROM otel_spans WHERE trace_id = ?", (TRACE_ID,)
            ).fetchall()
        ]
    assert SPAN_ID in parents, parents


# --------------------------------------------- 2. Browser-Grenze (Node-E2E)
def test_browser_boundary_sends_traceparent_and_continues_trace(tmp_path):
    html = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
    m = re.search(
        r'<script id="archon-trace-fetch-wrapper">(.*?)</script>\s*'
        r'<script src="/static/js/auth_gate\.js\?v=([^"]+)"></script>',
        html,
        re.S,
    )
    assert m, "Inline-Tracing-Wrapper fehlt vor dem ausgelieferten auth_gate.js"
    inline, buster = m.group(1), m.group(2)
    assert buster, "auth_gate.js braucht einen Cache-Buster"
    auth_gate = (ROOT / "static" / "js" / "auth_gate.js").read_text(encoding="utf-8")
    assert "archonTraceBoundary" in auth_gate

    harness = r"""
const vm = require('vm');
const calls = [];
let seq = 0;
function makeResponse(headers) {
  return { status: 200, ok: true, headers: { get(name) {
    const key = Object.keys(headers).find(k => k.toLowerCase() === String(name).toLowerCase());
    return key ? headers[key] : null;
  } } };
}
const win = {
  fetch: function (input, init) {
    calls.push({ url: String(input), init: init || {} });
    return Promise.resolve(makeResponse({ 'X-Trace-Id': 'TRACE_ID_PLACEHOLDER',
                                          'traceparent': 'TP_PLACEHOLDER',
                                          'tracestate': 'vendor=archon' }));
  },
  crypto: { getRandomValues: function (arr) {
    seq += 1;
    for (let i = 0; i < arr.length; i++) arr[i] = (i * 37 + seq * 17 + 11) % 256;
    return arr;
  } },
  addEventListener: function () {},
  location: { reload: function () {} }
};
const sandbox = {
  window: win,
  document: { readyState: 'loading', addEventListener: function () {} },
  console: console
};
vm.createContext(sandbox);
vm.runInContext(INLINE_SCRIPT, sandbox);
vm.runInContext(AUTH_GATE_SCRIPT, sandbox);
(async () => {
  await win.fetch('/api/system/health');
  await win.fetch('/api/second', { method: 'POST', headers: { 'X-Custom': 'ja' } });
  await win.fetch('/static/views/kein_api.html');
  const picked = calls.map(c => {
    const h = c.init.headers || {};
    return { url: c.url, tp: h.traceparent || '', ts: h.tracestate || '', custom: h['X-Custom'] || '' };
  });
  console.log('RESULT=' + JSON.stringify(picked));
})().catch(e => { console.error(e); process.exitCode = 1; });
"""
    harness = (
        harness.replace("INLINE_SCRIPT", json.dumps(inline))
        .replace("AUTH_GATE_SCRIPT", json.dumps(auth_gate))
        .replace("TRACE_ID_PLACEHOLDER", TRACE_ID)
        .replace("TP_PLACEHOLDER", tc_traceparent())
    )
    js_file = tmp_path / "browser_boundary.js"
    js_file.write_text(harness, encoding="utf-8")
    proc = subprocess.run(
        ["node", str(js_file)], capture_output=True, text=True, timeout=30
    )
    assert proc.returncode == 0, proc.stderr
    line = next(x for x in proc.stdout.splitlines() if x.startswith("RESULT="))
    calls_out = json.loads(line[len("RESULT="):])
    assert len(calls_out) == 3, calls_out
    first_tid, first_sid = _traceparent_ids(calls_out[0]["tp"])
    assert re.match(r"^[0-9a-f]{32}$", first_tid), calls_out[0]
    # Der Server-Kontext aus der ersten Antwort wird in der zweiten Anfrage fortgeführt.
    second_tid, second_sid = _traceparent_ids(calls_out[1]["tp"])
    assert second_tid == TRACE_ID and second_sid != first_sid, calls_out
    assert calls_out[1]["ts"] == "vendor=archon", calls_out[1]
    assert calls_out[1]["custom"] == "ja", calls_out[1]
    assert calls_out[2]["tp"] == "", calls_out[2]  # keine API-Grenze -> kein Header


def tc_traceparent() -> str:
    from backend.trace_context import format_traceparent

    return format_traceparent(TRACE_ID, SPAN_ID, sampled=True)


# ------------------------------------------ 3. Audit-Chokepoint / Sampling
def test_audit_chokepoint_forces_sampling_and_writes_signed_span(tmp_path, monkeypatch):
    from backend import audit_log as al
    from backend import trace_context as tc
    from backend.otel_tracer import OpenTelemetryTracer

    monkeypatch.setenv("OTEL_TRACES_SAMPLER", "always_off")
    tracer = OpenTelemetryTracer(db_path=str(tmp_path / "audit_spans.db"))
    monkeypatch.setattr("backend.otel_tracer.tracer", tracer)
    tc.start_trace(tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=False))
    assert tc.current_sampled() is False

    log = al.ChainedAuditLog(db_path=str(tmp_path / "audit.db"), start_anchor=False)
    result = log.record_event(
        "hitl", "decide", "f5e-probe", {"probe": True}, trace_id=TRACE_ID
    )
    assert result["event_id"]

    with sqlite3.connect(tracer.db_path) as conn:
        rows = conn.execute(
            "SELECT name, span_type, attributes_json FROM otel_spans WHERE trace_id = ?",
            (TRACE_ID,),
        ).fetchall()
    audit_rows = [r for r in rows if "audit" in r[0] and r[1] == "audit"]
    assert audit_rows, rows
    attrs = json.loads(audit_rows[0][2])
    assert attrs["archon.sampled"] is True, attrs
    # Der Chokepoint darf den Zwang nicht in den nächsten Request tragen.
    assert tc.current_sampled() is False


# --------------------------------------------- 4. PocketBase-Grenzen (D16)
def test_erp_pocketbase_request_injects_traceparent(tmp_path, monkeypatch):
    from backend import erp_manager as em
    from backend import trace_context as tc

    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute(
        "CREATE TABLE erp_sync_config (id INTEGER, pocketbase_url TEXT, collection_name TEXT, "
        "sync_enabled INTEGER, last_sync_at TEXT, last_sync_status TEXT, last_sync_summary TEXT)"
    )
    conn.execute(
        "INSERT INTO erp_sync_config VALUES (1, 'http://127.0.0.1:8090', 'kontakte', 1, '', '', '')"
    )
    conn.commit()
    manager = em.ERPManager.__new__(em.ERPManager)
    monkeypatch.setattr(manager, "_get_conn", lambda company_id=None: (conn, "default"))
    monkeypatch.setenv("POCKETBASE_ENABLED", "true")
    tc.start_trace(tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True))

    captured: dict = {}

    def stop_after_headers(url, **kwargs):
        captured.update(kwargs)
        raise RuntimeError("f5e-header-probe")

    monkeypatch.setattr("utils.safe_http.safe_http_request", stop_after_headers)
    result = manager.sync_with_pocketbase("default")
    assert result["status"] == "offline"  # Header wurden vor dem Fehler injiziert
    headers = captured["headers"]
    assert headers["Accept"] == "application/json"
    tid, sid = _traceparent_ids(headers["traceparent"])
    assert tid == TRACE_ID and sid != SPAN_ID, headers
    assert headers["X-Trace-Id"] == TRACE_ID, headers


def test_gdpr_pocketbase_request_injects_traceparent(tmp_path, monkeypatch):
    from backend import gdpr_compliance_engine as gce
    from backend import trace_context as tc

    src = (ROOT / "backend" / "gdpr_compliance_engine.py").read_text(encoding="utf-8")
    assert re.search(
        r"urllib\.request\.Request\(\s*url,\s*headers=pb_headers\s*\)", src
    ), "Art.-15-Export baut den Request ohne Trace-Helper"
    assert "_pocketbase_trace_headers(" in src

    from backend.otel_tracer import OpenTelemetryTracer

    tracer = OpenTelemetryTracer(db_path=str(tmp_path / "gdpr_spans.db"))
    monkeypatch.setattr("backend.otel_tracer.tracer", tracer)
    tc.start_trace(tc.format_traceparent(TRACE_ID, SPAN_ID, sampled=True))
    headers = gce._pocketbase_trace_headers({"User-Agent": "ArchonGDPR/1.0"})
    assert headers["User-Agent"] == "ArchonGDPR/1.0"
    tid, sid = _traceparent_ids(headers["traceparent"])
    assert tid == TRACE_ID and sid != SPAN_ID, headers
    assert headers["X-Trace-Id"] == TRACE_ID, headers
