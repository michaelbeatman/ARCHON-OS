"""Prompt 10 — W3C-traceparent Ende-zu-Ende (16-01, 16-02, 16-04, 09-Med).

Deckt drei Vertraege ab:

* Ingress (``backend.trace_context.start_trace``): eingehendes ``traceparent``
  behaelt die ``trace_id``, der Server erzeugt aber zwingend eine eigene
  ``span_id`` (16-01/02). Die Client-Span bleibt nur Eltern-Kante.
* Reverse-Proxy: ``traceparent``/``X-Trace-Id`` werden an den Upstream
  propagiert und aus der Antwort zurueckgespiegelt (16-04), inklusive der
  Security-Header-Vorgaben (09-Med).
* UI: der Generator baut gueltige W3C-Header (16-05); geprueft wird das
  TS-Modul per ``npm run typecheck``/``build``, hier zusaetzlich per Quelltext.
"""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

from backend import trace_context as tc
from utils.reverse_proxy import ReverseProxy

ROOT = Path(__file__).resolve().parents[1]

CLIENT_TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736"
CLIENT_SPAN_ID = "00f067aa0ba902b7"
CLIENT_TP = f"00-{CLIENT_TRACE_ID}-{CLIENT_SPAN_ID}-01"

TRACEPARENT_RE = re.compile(r"^00-([0-9a-f]{32})-([0-9a-f]{16})-(0[01])$")


# --------------------------------------------------------------- Ingress-Fork
def test_ingress_fork_keeps_trace_id_but_rotates_span_id():
    """16-01: die Client-span_id bleibt Eltern-Kante, der Server spannt neu."""
    tid, sid = tc.start_trace(CLIENT_TP)

    assert tid == CLIENT_TRACE_ID
    assert sid != CLIENT_SPAN_ID, "Server muss eine eigene Span-ID erzeugen"
    assert re.fullmatch(r"[0-9a-f]{16}", sid)
    assert tc.current_trace_id() == CLIENT_TRACE_ID
    assert tc.current_span_id() == sid


def test_ingress_fork_response_headers_carry_real_server_span():
    """16-02: Antwort-Header zeigen die Server-span_id, nicht die des Browsers."""
    tc.start_trace(CLIENT_TP)
    headers = tc.response_trace_headers()

    parsed = TRACEPARENT_RE.match(headers["traceparent"])
    assert parsed is not None, headers["traceparent"]
    assert parsed.group(1) == CLIENT_TRACE_ID
    assert parsed.group(2) == tc.current_span_id()
    assert parsed.group(2) != CLIENT_SPAN_ID
    assert headers["X-Trace-Id"] == CLIENT_TRACE_ID


def test_ingress_fork_ignores_invalid_traceparent_and_starts_root():
    """Negativfall: ungueltiges traceparent darf keine fremde Trace erben."""
    tid, sid = tc.start_trace("00-not-a-traceparent-01")
    assert tid != CLIENT_TRACE_ID and len(tid) == 32
    assert len(sid) == 16


def test_ingress_fork_keeps_zero_span_of_client_out_of_the_server_context():
    """Wiederholte Ingress-Requests erzeugen jedes Mal eine neue Server-span_id."""
    _, first = tc.start_trace(CLIENT_TP)
    _, second = tc.start_trace(CLIENT_TP)
    assert first != second


@pytest.mark.parametrize("expected_parent", [CLIENT_SPAN_ID])
def test_ingress_fork_preserves_parent_edge(expected_parent):
    """Die Kante Client-span -> Server-span ist im Hop-Speicher verankert."""
    _, sid = tc.start_trace(CLIENT_TP)
    assert tc._outbound_hop_parents.get().get(sid) == expected_parent


# ------------------------------------------------------------ Reverse-Proxy
def _proxy(**kwargs) -> ReverseProxy:
    return ReverseProxy(name="n8n", target_host="n8n:5678", mount_prefix="/n8n-proxy", **kwargs)


def _request(headers: dict) -> MagicMock:
    req = MagicMock()
    req.headers = headers
    return req


def test_proxy_forwards_traceparent_and_x_trace_id():
    """16-04: eingehende Trace-Header erreichen den Upstream unveraendert."""
    proxy = _proxy()
    headers = proxy._prepare_headers(
        _request(
            {
                "host": "localhost:8501",
                "traceparent": CLIENT_TP,
                "tracestate": "archon=s:1.0",
                "x-trace-id": CLIENT_TRACE_ID,
            }
        )
    )
    lowered = {k.lower(): v for k, v in headers.items()}
    assert lowered["traceparent"] == CLIENT_TP
    assert lowered["tracestate"] == "archon=s:1.0"
    assert lowered["x-trace-id"] == CLIENT_TRACE_ID


def test_proxy_injects_traceparent_when_client_sends_none():
    """Ohne eingehenden Kontext wird der aktive Server-Trace propagiert."""
    proxy = _proxy()
    tid, sid = tc.start_trace()
    headers = proxy._prepare_headers(_request({"host": "localhost:8501"}))
    lowered = {k.lower(): v for k, v in headers.items()}
    parsed = TRACEPARENT_RE.match(lowered["traceparent"])
    assert parsed is not None
    assert parsed.group(1) == tid
    assert parsed.group(2) == sid


def test_proxy_mirrors_upstream_trace_headers_into_response():
    """16-04: die echte Upstream-Span landet in der zurueckgegebenen Antwort."""
    proxy = _proxy()
    server_span = "a1b2c3d4e5f60718"
    upstream = httpx.Response(
        status_code=200,
        headers={
            "content-type": "application/json",
            "x-trace-id": CLIENT_TRACE_ID,
            "traceparent": f"00-{CLIENT_TRACE_ID}-{server_span}-01",
        },
        content=b"{}",
    )
    out = proxy._rewrite_headers(upstream)
    assert out["X-Trace-Id"] == CLIENT_TRACE_ID
    assert out["traceparent"] == f"00-{CLIENT_TRACE_ID}-{server_span}-01"


def test_proxy_sets_security_headers_instead_of_dropping_them():
    """09-Med: nosniff + Referrer-Policy werden gesetzt, nicht entfernt."""
    out = _proxy()._rewrite_headers(
        httpx.Response(status_code=200, headers={"content-type": "text/html"}, content=b"<html></html>")
    )
    assert out["X-Content-Type-Options"] == "nosniff"
    assert out["Referrer-Policy"] == "strict-origin-when-cross-origin"
    # Lokales Embed: X-Frame-Options wird fuer die iframe-Einbettung entfernt.
    assert "X-Frame-Options" not in out


def test_proxy_keeps_frame_options_for_non_embed_targets():
    """09-Med: ohne Embed-Erlaubnis bleibt X-Frame-Options gegen Clickjacking stehen."""
    out = _proxy(allow_iframe_embed=False)._rewrite_headers(
        httpx.Response(status_code=200, headers={"content-type": "text/html"}, content=b"<html></html>")
    )
    assert out["X-Frame-Options"] == "SAMEORIGIN"
    assert out["X-Content-Type-Options"] == "nosniff"


def test_proxy_upstream_referrer_policy_wins():
    """Eigene Werte des Upstreams werden nicht ueberschrieben."""
    out = _proxy()._rewrite_headers(
        httpx.Response(
            status_code=200,
            headers={"content-type": "application/json", "referrer-policy": "no-referrer"},
            content=b"{}",
        )
    )
    assert out["referrer-policy"] == "no-referrer"


def test_proxy_forwards_and_mirrors_via_do_request():
    """Ende-zu-Ende auf dem echten Pfad: Request-Header rein, Antwort-Header raus."""
    import asyncio

    proxy = _proxy()
    captured: dict = {}
    upstream = httpx.Response(
        status_code=200,
        headers={
            "content-type": "application/json",
            "x-trace-id": CLIENT_TRACE_ID,
            "traceparent": f"00-{CLIENT_TRACE_ID}-{'b' * 16}-01",
        },
        content=b'{"ok":true}',
    )

    import utils.reverse_proxy as rp

    class _Client(httpx.AsyncClient):
        def __init__(self) -> None:
            pass

        def build_request(self, **kwargs):  # type: ignore[override]
            captured.update(kwargs)
            return MagicMock()

        async def send(self, req, stream=True):  # type: ignore[override]
            return upstream

    orig = rp.get_shared_client
    rp.get_shared_client = lambda: _Client()
    try:
        req = _request({"host": "localhost:8501", "traceparent": CLIENT_TP})
        req.method = "GET"
        req.body = AsyncMock(return_value=b"")
        resp = asyncio.run(proxy._do_request(req, "http://n8n:5678/rest/login", "rest/login"))
    finally:
        rp.get_shared_client = orig

    sent = {k.lower(): v for k, v in captured["headers"].items()}
    assert sent["traceparent"] == CLIENT_TP
    assert resp.headers["X-Trace-Id"] == CLIENT_TRACE_ID
    assert resp.headers["X-Content-Type-Options"] == "nosniff"


def test_proxy_error_response_carries_trace_and_security_headers():
    """502-Fallback bleibt diagnostizierbar und sicher."""
    tid, _ = tc.start_trace()
    resp = _proxy()._error_response(RuntimeError("boom"))
    assert resp.status_code == 502
    assert resp.headers["X-Trace-Id"] == tid
    assert resp.headers["X-Content-Type-Options"] == "nosniff"


# ------------------------------------------------------------------- UI-Seite
def test_ui_trace_module_shape():
    """16-05: das TS-Modul existiert, ist klein und nutzt den Krypto-RNG."""
    src = (ROOT / "ui" / "src" / "lib" / "trace.ts").read_text(encoding="utf-8")
    assert len(src.splitlines()) <= 45, "trace.ts muss bei <= 45 LOC bleiben"
    assert "crypto.getRandomValues" in src
    assert "00-${traceId}-${spanId}-01" in src
    assert "ensureTraceparent" in src


def test_ui_api_uses_trace_header_on_all_fetch_paths():
    """16-05: jeder fetch-Pfad des Transports setzt traceparent.

    Der zentrale Helper liegt in ``ui/src/lib/api/client.ts`` (``api.ts`` ist
    ein reiner Barrel-Export); beide Wrapper (JSON + Blob) muessen ihn nutzen.
    """
    src = (ROOT / "ui" / "src" / "lib" / "api" / "client.ts").read_text(encoding="utf-8")
    fetch_calls = src.count("await fetch(url, {")
    assert fetch_calls == 2, "client.ts hat zwei fetch-Pfade (json + blob)"
    assert src.count("ensureTraceparent(new Headers(headers))") == fetch_calls
    assert not re.search(r"dangerouslySetInnerHTML", src)


def test_ui_hygiene_no_any_or_inline_style_in_touch_points():
    """UI-Hygiene der beiden beruehrten Dateien."""
    for rel in ("ui/src/lib/trace.ts", "ui/src/lib/api/client.ts"):
        src = (ROOT / rel).read_text(encoding="utf-8")
        assert not re.search(r":\s*any\b", src), f"any in {rel}"
        assert "style={{" not in src, f"inline style in {rel}"


# -------------------------------------------------------------- Kontrakt-Schutz
def test_persisted_root_span_uses_server_span_not_client_span(tmp_path, monkeypatch):
    """Der persistierte Root-Span traegt die Server-span_id (FK-sicher, kein Waisenkind)."""
    db = tmp_path / "traces.db"

    class _Tracer:
        db_path = str(db)

        def start_trace(self, name=None, trace_id=None, **kwargs):
            with sqlite3.connect(db) as conn:
                conn.execute(
                    "CREATE TABLE IF NOT EXISTS otel_spans "
                    "(span_id TEXT, trace_id TEXT, parent_span_id TEXT, span_type TEXT, name TEXT)"
                )
            return trace_id

        def record_span(self, trace_id, name, span_type, *, _span_id=None, parent_span_id=None, **kw):
            with sqlite3.connect(db) as conn:
                conn.execute(
                    "INSERT INTO otel_spans VALUES (?, ?, ?, ?, ?)",
                    (_span_id, trace_id, parent_span_id, span_type, name),
                )
            return _span_id

    import sys
    import types

    monkeypatch.setitem(sys.modules, "backend.otel_tracer", types.SimpleNamespace(tracer=_Tracer()))
    _, sid = tc.start_trace(CLIENT_TP)
    tc._record_child_hop(CLIENT_TRACE_ID, sid, None, sampled=True, tracestate="")

    with sqlite3.connect(db) as conn:
        rows = conn.execute("SELECT span_id, parent_span_id FROM otel_spans").fetchall()
    assert rows == [(sid, None)]
    assert sid != CLIENT_SPAN_ID


def test_no_outbound_traceparent_reuses_client_span_as_server_span():
    """Regressionsschutz: inject_headers darf die Client-span_id nicht als eigene ausgeben."""
    tid, sid = tc.start_trace(CLIENT_TP)
    headers = tc.inject_headers()
    assert headers["traceparent"] == tc.format_traceparent(tid, sid, tc.should_sample())


def test_json_body_of_error_response_is_structured():
    resp = _proxy()._error_response(RuntimeError("boom"))
    assert json.loads(bytes(resp.body))["error"] == "n8n proxy error: boom"
