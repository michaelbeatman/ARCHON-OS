"""M11 [D06-Handoff]: rohe Dict-Bodies an abort/research muessen 422 liefern."""
from __future__ import annotations

import importlib

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError


def _body_params(rel_path: str):
    mod = importlib.import_module(rel_path)
    route = next(
        r for r in mod.router.routes if getattr(r, "path", "") == _PATHS[rel_path]
    )
    return mod, getattr(route.dependant, "body_params", [])


_PATHS = {
    "archon.routers.container_ops": "/api/v1/agent/abort",
    "archon.routers.research": "/api/v1/research/run",
}


def test_m11_abort_uses_strict_typed_body():
    mod, params = _body_params("archon.routers.container_ops")
    assert params, "abort endpoint has no body parameter"
    ann = params[0].field_info.annotation
    assert isinstance(ann, type) and issubclass(ann, BaseModel), ann
    assert ann.model_config.get("extra") == "forbid", ann.model_config
    valid = ann.model_validate({"agent_id": "agent-1", "reason": "stop"})
    assert valid.agent_id == "agent-1"
    with pytest.raises(ValidationError):
        ann.model_validate({"agent_id": "agent-1", "shadow_field": 1})


def test_m11_research_uses_strict_typed_body():
    mod, params = _body_params("archon.routers.research")
    assert params, "research endpoint has no body parameter"
    ann = params[0].field_info.annotation
    assert isinstance(ann, type) and issubclass(ann, BaseModel), ann
    assert ann.model_config.get("extra") == "forbid", ann.model_config
    with pytest.raises(ValidationError):
        ann.model_validate({"query": "q", "depth": "x"})


def test_m11_research_invalid_depth_is_http_422():
    mod = importlib.import_module("archon.routers.research")
    app = FastAPI()
    app.include_router(mod.router)
    app.dependency_overrides[mod._forbid_viewer_writes] = lambda: None
    client = TestClient(app)
    response = client.post("/api/v1/research/run", json={"query": "q", "depth": "x"})
    assert response.status_code == 422, (response.status_code, response.text[:300])
