"""Strenger Datenschutz gilt auch fuer den Weg ueber den Hermes-Proxy."""

from __future__ import annotations

import asyncio

import pytest
from starlette.requests import Request

from archon.routers import hermes_proxy
from backend import privacy_router


def _request(path, method):
    return Request({
        "type": "http", "method": method, "path": path, "raw_path": path.encode(),
        "query_string": b"", "headers": [], "client": ("127.0.0.1", 1), "server": ("archon", 8501),
        "scheme": "http", "state": {},
    })


@pytest.mark.parametrize("path", [
    "/api/chat/start", "/static/hermes-webui/api/chat/start", "/api//chat/start", "/api/transcribe",
    "/api/crons/run", "/api/session/compress/start", "/api/btw",
])
def test_hermes_bei_strengem_datenschutz_gesperrt(monkeypatch, path):
    monkeypatch.setattr(privacy_router, "get_privacy_config", lambda: {"zero_egress_strict": True})
    monkeypatch.setattr(hermes_proxy, "_get_hermes_client", lambda: pytest.fail("darf nicht senden"))
    antwort = asyncio.run(hermes_proxy.forward_to_hermes(_request(path, "POST")))
    assert antwort.status_code == 403
    assert b"zero_egress_blocked" in antwort.body


@pytest.mark.parametrize("streng, method, path", [
    (False, "POST", "/api/chat/start"),
    (True, "GET", "/api/sessions"),
    (True, "POST", "/api/session/rename"),
])
def test_hermes_sonst_unveraendert(monkeypatch, streng, method, path):
    monkeypatch.setattr(privacy_router, "get_privacy_config", lambda: {"zero_egress_strict": streng})
    assert asyncio.run(hermes_proxy._zero_egress_block(method, path)) is None
