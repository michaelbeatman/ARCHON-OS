"""Zugriffsprotokoll: uvicorns Formatter bleibt erhalten, wenn die trace_id dazukommt."""
import logging

import pytest

from backend import trace_context


def test_access_formatter_keeps_levelprefix(monkeypatch: pytest.MonkeyPatch) -> None:
    uvicorn_logging = pytest.importorskip("uvicorn.logging")
    handler = logging.StreamHandler()
    handler.setFormatter(uvicorn_logging.AccessFormatter('%(levelprefix)s "%(request_line)s" %(status_code)s', use_colors=False))
    access = logging.getLogger("uvicorn.access")
    monkeypatch.setattr(access, "handlers", [handler])
    monkeypatch.setattr(access, "filters", [])

    trace_context.install_uvicorn_trace_log_filter()
    trace_context.install_uvicorn_trace_log_filter()

    record = access.makeRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d', ("1.2.3.4", "GET", "/app", "1.1", 200), None)
    handler.filter(record)
    line = handler.format(record)
    assert line.startswith("INFO:") and "GET /app" in line
    assert line.count("trace_id=") == 1
