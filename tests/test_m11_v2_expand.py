"""M11 [D11-Handoff]: HTTP-Endpunkt fuer verlustfreie Summary-Expansion."""
from __future__ import annotations

import importlib

import pytest
from fastapi import HTTPException
from starlette.requests import Request

PATH = "/api/v2/sessions/{session_id}/lossless/expand"


def _request() -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": PATH,
            "headers": [],
            "query_string": b"",
            "client": ("127.0.0.1", 12345),
            "server": ("127.0.0.1", 8501),
            "state": {},
        }
    )


def _route():
    mod = importlib.import_module("archon.routers.v2_capabilities")
    route = next(r for r in mod.router.routes if getattr(r, "path", "") == PATH)
    return mod, route


def test_m11_expand_route_is_registered_as_get():
    _mod, route = _route()
    assert "GET" in getattr(route, "methods", set()), route.methods


def test_m11_expand_is_tenant_scoped_and_reports_integrity(monkeypatch):
    mod, route = _route()
    calls = []
    monkeypatch.setattr(mod, "require_admin_or_503", lambda request: None, raising=False)

    import backend.tenant_context as tc

    monkeypatch.setattr(tc, "has_request_tenant_context", lambda: False)
    monkeypatch.setattr(tc, "get_request_tenant_id", lambda: None)
    monkeypatch.setattr(
        tc.tenant_context, "get_active_tenant_id", lambda: "tenant-a"
    )

    import backend.lossless_session_dag as dag

    def fake_expand(summary_id, **kwargs):
        calls.append((summary_id, kwargs))
        return {
            "status": "ok",
            "summary_id": summary_id,
            "session_id": kwargs.get("session_id"),
            "integrity_ok": True,
            "count": 1,
            "nodes": [{"kind": "turn", "id": "t1", "seq": 1, "content": "C"}],
        }

    monkeypatch.setattr(dag, "expand_summary_for_api", fake_expand)
    res = route.endpoint(
        _request(), session_id="session-1", summary_id="summary-1", tenant_id=""
    )
    assert res["status"] == "ok" and res["integrity_ok"] is True, res
    assert res["count"] == 1 and res["nodes"][0]["id"] == "t1", res
    assert calls and calls[0][0] == "summary-1", calls
    assert calls[0][1].get("tenant_id") == "tenant-a", calls
    assert calls[0][1].get("session_id") == "session-1", calls


def test_m11_expand_fails_closed_on_integrity_error(monkeypatch):
    mod, route = _route()
    monkeypatch.setattr(mod, "require_admin_or_503", lambda request: None, raising=False)

    import backend.tenant_context as tc

    monkeypatch.setattr(tc, "has_request_tenant_context", lambda: False)
    monkeypatch.setattr(tc, "get_request_tenant_id", lambda: None)
    monkeypatch.setattr(
        tc.tenant_context, "get_active_tenant_id", lambda: "tenant-a"
    )

    import backend.lossless_session_dag as dag

    monkeypatch.setattr(
        dag,
        "expand_summary_for_api",
        lambda summary_id, **kwargs: {
            "status": "error",
            "code": "summary_integrity_failed",
            "integrity_ok": False,
            "nodes": [],
        },
    )
    with pytest.raises(HTTPException) as exc:
        route.endpoint(
            _request(), session_id="session-1", summary_id="summary-1", tenant_id=""
        )
    assert exc.value.status_code == 409, exc.value.status_code
    assert "integrity" in str(exc.value.detail).lower(), exc.value.detail
