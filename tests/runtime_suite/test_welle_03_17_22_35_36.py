"""Vertrags-Tests fuer WELLE-03, WELLE-17, WELLE-22, WELLE-35 und WELLE-36."""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient


def test_welle_03_demo_banner_none_outside_demo_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.demo_mode as dm

    monkeypatch.setattr(dm, "is_demo_mode", lambda: False)
    status_de = dm.get_demo_status("de")
    assert status_de["demo_mode"] is False
    assert status_de["banner_text"] is None

    monkeypatch.setattr(dm, "is_demo_mode", lambda: True)
    status_en = dm.get_demo_status("en")
    assert status_en["demo_mode"] is True
    assert isinstance(status_en["banner_text"], str) and "LIVE DEMO" in status_en["banner_text"]


def test_welle_17_and_35_traceparent_not_echoed_and_x_trace_id_adopted() -> None:
    from archon.services.runtime_endpoints import TraceContextMiddleware
    from backend import trace_context as tc

    app = FastAPI()
    app.add_middleware(TraceContextMiddleware)

    @app.get("/probe")
    async def _probe() -> dict:
        return {"trace_id": tc.current_trace_id(), "span_id": tc.current_span_id()}

    client = TestClient(app)

    # WELLE-17: eingehender traceparent wird nicht wortgleich gespiegelt (neue Server-Span-ID)
    incoming_tid = "a" * 32
    incoming_sid = "b" * 16
    incoming_tp = f"00-{incoming_tid}-{incoming_sid}-01"
    r1 = client.get("/probe", headers={"traceparent": incoming_tp})
    assert r1.status_code == 200
    assert r1.headers["X-Trace-Id"] == incoming_tid
    resp_tp = r1.headers["traceparent"]
    assert resp_tp != incoming_tp
    parsed = tc.parse_traceparent(resp_tp)
    assert parsed is not None
    assert parsed[0] == incoming_tid
    assert parsed[1] != incoming_sid

    # WELLE-35: eingehendes X-Trace-Id ohne traceparent wird uebernommen
    custom_tid = "c" * 32
    r2 = client.get("/probe", headers={"X-Trace-Id": custom_tid})
    assert r2.status_code == 200
    assert r2.headers["X-Trace-Id"] == custom_tid
    assert r2.json()["trace_id"] == custom_tid


def test_welle_22_voice_pipeline_uses_to_thread_for_file_io(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.voice_pipeline as vp

    audio_file = tmp_path / "sample.ogg"
    audio_file.write_bytes(b"OggS-test-bytes")

    calls: list[str] = []
    orig_to_thread = asyncio.to_thread

    async def _spy_to_thread(func, /, *args, **kwargs):
        calls.append(getattr(func, "__name__", str(func)))
        return await orig_to_thread(func, *args, **kwargs)

    monkeypatch.setattr(vp.asyncio, "to_thread", _spy_to_thread)
    monkeypatch.setattr(vp, "transcribe_audio_bytes", AsyncMock(return_value="hallo"))

    res = asyncio.run(vp.transcribe_audio_file(str(audio_file), language="de"))
    assert res == "hallo"
    assert "_read_audio" in calls

    calls.clear()
    mock_resp = MagicMock()
    mock_resp.json.return_value = {"ok": True}
    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.post = AsyncMock(return_value=mock_resp)

    import httpx
    monkeypatch.setattr(httpx, "AsyncClient", lambda **_kw: mock_client)

    ok = asyncio.run(vp.send_telegram_voice("123", str(audio_file), bot_token="tok"))
    assert ok is True
    assert "_read_voice_bytes" in calls


def test_welle_36_uvicorn_trace_log_filter_injects_trace_id() -> None:
    from backend import trace_context as tc

    uv_logger = logging.getLogger("uvicorn.access")
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter('%(levelname)s %(message)s'))
    uv_logger.addHandler(handler)
    try:
        tc.install_uvicorn_trace_log_filter()
        assert any(isinstance(f, tc.TraceIdLogFilter) for f in uv_logger.filters)
        tid, _ = tc.start_trace()
        record = logging.LogRecord(
            name="uvicorn.access",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg='127.0.0.1 - "GET /livez HTTP/1.1" 200',
            args=(),
            exc_info=None,
        )
        for f in uv_logger.filters:
            f.filter(record)
        assert getattr(record, "trace_id", None) == tid
        assert "trace_id=" in handler.format(record)
    finally:
        uv_logger.removeHandler(handler)
