"""Leistungsgrenzen, die im Betrieb fuer Haenger und Dauerlast gesorgt haben."""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from starlette.applications import Starlette
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.routing import Route
from starlette.testclient import TestClient


@pytest.fixture
def tracer(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    from backend import otel_tracer

    tr = otel_tracer.OpenTelemetryTracer(db_path=str(tmp_path / "otel.db"))
    monkeypatch.setattr(otel_tracer, "tracer", tr)
    return tr


def _rows(tracer: Any, sql: str = "SELECT name, status FROM otel_traces ORDER BY start_time") -> Any:
    with sqlite3.connect(tracer.db_path) as conn:
        return conn.execute(sql).fetchall()


def _client(inner: Any = None) -> Any:
    from archon.services.runtime_endpoints import TraceContextMiddleware

    async def ok(_request: Request) -> Any:
        if inner:
            inner()
        return PlainTextResponse("ok")

    async def kaputt(_request: Request) -> Any:
        return PlainTextResponse("nein", status_code=503)

    app = Starlette(routes=[
        Route("/livez", ok), Route("/health", kaputt), Route("/static/a.js", ok),
        Route("/api/x", ok, methods=["GET", "POST"]), Route("/api/audit/x", ok),
    ])
    app.add_middleware(TraceContextMiddleware)
    return TestClient(app)


def test_lebenszeichen_und_dateien_werden_nicht_aufgezeichnet(tracer: Any) -> None:
    client = _client()
    assert client.get("/livez").headers.get("x-trace-id")
    client.get("/static/a.js")
    client.get("/api/x")
    tracer.ingress.flush()
    assert _rows(tracer) == [("http.get./api/x", "OK")]


def test_gestoertes_lebenszeichen_steht_als_fehler_da(tracer: Any) -> None:
    _client().get("/health")
    tracer.ingress.flush()
    assert _rows(tracer) == [("http.get./health", "ERROR")]
    assert _rows(tracer, "SELECT span_type FROM otel_spans") == [("root",)]


def test_audit_pfade_stehen_sofort_in_der_datenbank(tracer: Any) -> None:
    _client().get("/api/audit/x")
    assert _rows(tracer) == [("http.get./api/audit/x", "OK")]


def test_lesen_sieht_gepufferte_anfragen(tracer: Any) -> None:
    _client().get("/api/x")
    assert [t["name"] for t in tracer.list_recent_traces()] == ["http.get./api/x"]


def test_schritte_in_der_anfrage_haengen_an_ihr_und_zaehlen_mit(tracer: Any) -> None:
    from backend.trace_context import current_trace_id

    def arbeit() -> None:
        tid = tracer.start_trace("innen", task_id="t1", trace_id=current_trace_id())
        tracer.record_span(tid, "llm.x", "llm", input_tokens=3, output_tokens=4)

    _client(arbeit).post("/api/x")
    tracer.ingress.flush()
    zeilen = _rows(tracer, "SELECT name, status, total_tokens FROM otel_traces")
    assert zeilen == [("http.post./api/x", "OK", 7)]
    assert _rows(
        tracer,
        "SELECT COUNT(*) FROM otel_spans WHERE COALESCE(parent_span_id,'') <> '' "
        "AND parent_span_id NOT IN (SELECT span_id FROM otel_spans)",
    ) == [(0,)]


def test_spaeteres_ende_der_hintergrundarbeit_bleibt_stehen(tracer: Any) -> None:
    tracer.ingress.begin("a" * 32, "b" * 16, "http.post./api/x", {})
    tracer.ingress.end("a" * 32, "OK")
    tracer.start_trace("innen", trace_id="a" * 32)
    tracer.end_trace("a" * 32, status="ERROR")
    tracer.ingress.flush()
    assert _rows(tracer) == [("http.post./api/x", "ERROR")]


def test_gesperrte_datenbank_verliert_keine_anfrage(tracer: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    tracer.ingress.begin("a" * 32, "b" * 16, "http.get./api/x", {})
    original = tracer.write_ingress

    def gesperrt(_write: Any) -> None:
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr(tracer, "write_ingress", gesperrt)
    assert tracer.ingress.flush() == 0
    monkeypatch.setattr(tracer, "write_ingress", original)
    assert tracer.ingress.flush() == 1
    assert len(_rows(tracer)) == 1


def test_einstellungen_lesen_startet_keine_audit_probe(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import autonomy_settings as a

    aufrufe: list[int] = []

    def _probe() -> bool:
        aufrufe.append(1)
        return True

    monkeypatch.setitem(a._HOOKS, "audit_enforced", _probe)
    a.get_module_config("concurrency")
    assert aufrufe == []
    assert a.get_module_config("zero_egress_governance")["sha256_dispatch_audit_enforced"] is True
    assert a.load_all_settings()["zero_egress_governance"]["sha256_dispatch_audit_enforced"] is True
    assert len(aufrufe) == 2


def test_anmeldeschalter_wirkt_sofort_trotz_zwischenspeicher(tmp_path: Path) -> None:
    from backend.auth_service import _load_settings_cached

    datei = tmp_path / "settings.json"
    datei.write_text(json.dumps({"auth": {"enabled": False}}))
    assert _load_settings_cached(str(datei))["auth"]["enabled"] is False
    datei.write_text(json.dumps({"auth": {"enabled": True}}))
    assert _load_settings_cached(str(datei))["auth"]["enabled"] is True
    datei.write_text("{kaputt")
    for _ in range(2):
        with pytest.raises(ValueError):
            _load_settings_cached(str(datei))


def test_zuletzt_gesehen_wird_hoechstens_je_minute_geschrieben() -> None:
    import datetime as dt

    from backend.auth_service import _last_seen_is_stale

    jetzt = dt.datetime(2027, 1, 2, 12, 0, tzinfo=dt.timezone.utc)
    assert not _last_seen_is_stale((jetzt - dt.timedelta(seconds=59)).isoformat(), jetzt)
    assert _last_seen_is_stale((jetzt - dt.timedelta(seconds=60)).isoformat(), jetzt)
    assert _last_seen_is_stale((jetzt + dt.timedelta(hours=1)).isoformat(), jetzt)
    assert _last_seen_is_stale(None, jetzt) and _last_seen_is_stale("x", jetzt)


def test_session_wird_je_anfrage_nur_einmal_geprueft(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ratenbegrenzung und Anmeldeschranke teilen sich das Ergebnis derselben Anfrage."""
    from types import SimpleNamespace

    from archon.middleware import auth_gate
    from backend import auth_service as mod
    from utils.rate_limit import RateLimitMiddleware

    gesehen = []

    def verify(token: str) -> Any:
        gesehen.append(token)
        return {"id": "u1", "role": "admin"} if token == "gut" else None

    monkeypatch.setattr(mod.auth_service, "verify_session", verify)
    monkeypatch.setattr(mod.auth_service, "is_auth_enabled", lambda: True)
    deps: Any = SimpleNamespace(
        auth_api_prefixes=("/api/",), auth_public_exact=(), auth_public_prefixes=("/public",),
        auth_protected_prefixes=("/app",), request_has_service_token=lambda r, **k: False,
        auth_unavailable_response=lambda: PlainTextResponse("", status_code=503),
    )

    async def wer(request: Request) -> Any:
        return PlainTextResponse(request.state.user["id"])

    async def gate(request: Request, call_next: Any) -> Any:
        return await auth_gate.run_auth_gate_middleware(request, call_next, deps)

    app = Starlette(routes=[Route("/api/x", wer)])
    app.add_middleware(BaseHTTPMiddleware, dispatch=gate)
    app.add_middleware(RateLimitMiddleware)
    client = TestClient(app)
    assert client.get("/api/x", headers={"Authorization": "Bearer gut"}).text == "u1"
    assert gesehen == ["gut"]
    assert client.get("/api/x", headers={"Authorization": "Bearer schlecht"}).status_code == 401


def test_browser_werkzeug_blockiert_den_event_loop_nicht(monkeypatch: pytest.MonkeyPatch) -> None:
    import threading

    from backend import tool_runtime
    from backend.visual_web_agent import visual_web_agent

    threads: list[threading.Thread] = []

    def _browse(**_kw: Any) -> Any:
        threads.append(threading.current_thread())
        return {"status": "ok"}

    monkeypatch.setattr(tool_runtime, "enforce_tool_execution", lambda *a, **k: {"allowed": True})
    monkeypatch.setattr(
        visual_web_agent, "browse_and_capture", _browse,
    )
    asyncio.run(tool_runtime.execute_agent_tool(
        tool_name="visual_web_browse", args={"target_url": "https://example.com"}, agent_id="default",
    ))
    assert len(threads) == 1
    assert threads[0] is not threading.main_thread()


def test_telemetrie_begrenzung_behaelt_die_neuesten(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import async_write_batcher as mod

    monkeypatch.setattr(mod, "DB_PATH", str(tmp_path / "t.db"))
    monkeypatch.setattr(mod, "_get_cfg", lambda: {"retention_max_rows": 3, "flush_interval_seconds": 9})
    batcher = mod.AsyncWriteBatcher()
    monkeypatch.setattr(batcher, "_request_drain", lambda: None)
    for i in range(5):
        batcher.enqueue("e", "m", {"i": i})
    batcher.flush()
    with sqlite3.connect(os.path.join(tmp_path, "t.db")) as conn:
        ids = [r[0] for r in conn.execute("SELECT id FROM batched_telemetry_events ORDER BY id")]
    assert ids == [3, 4, 5]


def test_kettenkopf_stimmt_mit_der_ganzen_kette_ueberein(tmp_path: Path) -> None:
    from backend import audit_anchors as anchors

    for i, (chain, (table, hash_col, order_col)) in enumerate(anchors.SECONDARY_CHAIN_HEADS.items()):
        db = str(tmp_path / f"{i}.db")
        assert anchors.get_secondary_chain_head(chain, db) == {"chain": chain, "head": "", "count": 0}
        order_def = "" if order_col.lower() == "rowid" else f"{order_col} INTEGER, "
        with sqlite3.connect(db) as conn:
            conn.execute(f"CREATE TABLE {table} ({order_def}{hash_col} TEXT)")
            for n in range(3):
                if order_def:
                    conn.execute(f"INSERT INTO {table} VALUES (?, ?)", (n, f"h{n}"))
                else:
                    conn.execute(f"INSERT INTO {table} VALUES (?)", (f"h{n}",))
        hashes = anchors._secondary_chain_hashes(chain, db)
        assert anchors.get_secondary_chain_head(chain, db) == {
            "chain": chain, "head": hashes[-1], "count": 3,
        }
