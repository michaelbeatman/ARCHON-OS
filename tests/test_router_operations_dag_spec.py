"""Router-Tests: archon/routers/operations_dag_spec.py (M121 DAG-Spec-Tools).

Deckt alle drei Endpunkte unter /api/operations/workflows/dag/* ab:
Happy-Path, ungueltige Eingaben (422), fachlich ungueltige Specs (200 mit
valid=False) und den Rollenzaun (Admin-Gate fail-closed, Viewer-Write-Verbot).

Ergaenzt tests/test_m121_dag_spec_tools.py, das dieselben Routen ueber main.app
und den Admin-Bypass prueft, um eine isolierte Router-App mit echter RBAC-Logik.
"""

from __future__ import annotations

from typing import Any, Dict

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from archon.routers import _rbac, operations_dag_spec
from archon.routers import auth as auth_router

PREFIX = "/api/operations"

ADMIN: Dict[str, Any] = {
    "id": "usr_test_admin",
    "username": "test-admin",
    "role": "admin",
    "permissions": ["*"],
    "is_service": False,
    "auth_enabled": True,
}
OPERATOR: Dict[str, Any] = {
    "id": "usr_test_operator",
    "username": "test-operator",
    "role": "operator",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}
VIEWER: Dict[str, Any] = {
    "id": "usr_test_viewer",
    "username": "test-viewer",
    "role": "viewer",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}
ANONYMOUS: Dict[str, Any] = {
    "id": "usr_test_anon",
    "username": "",
    "role": "anonymous",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}


def _good_spec() -> Dict[str, Any]:
    """Minimal gueltige Spec: ein Agent, ein Gate, ein Nachfolger."""
    return {
        "id": "wf-router-test",
        "max_budget_eur": 5,
        "nodes": [
            {"id": "s1", "type": "agent", "title": "Plan"},
            {"id": "g1", "type": "gate", "title": "Freigabe"},
            {"id": "s2", "type": "agent", "title": "Umsetzen", "depends_on": ["s1", "g1"]},
        ],
        "edges": [{"from": "s1", "to": "s2", "condition": "on_success"}],
    }


def _bad_spec() -> Dict[str, Any]:
    spec = _good_spec()
    spec["nodes"][0]["foo"] = 1
    return spec


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """Isolierte App: nur dieser Router unter Produktions-Prefix, echte RBAC-Pruefung."""
    app = FastAPI()
    app.include_router(operations_dag_spec.router, prefix=PREFIX)
    monkeypatch.setattr(_rbac, "_checker", auth_router.require_admin)
    return TestClient(app)


@pytest.fixture
def as_user(monkeypatch: pytest.MonkeyPatch):
    def _set(user: Dict[str, Any]) -> None:
        monkeypatch.setattr(
            auth_router,
            "get_current_user_from_request",
            lambda request=None: dict(user),
        )

    return _set


# --------------------------------------------------------------------------
# GET /workflows/dag/schema
# --------------------------------------------------------------------------

def test_schema_happy_path_returns_draft_2020_12_schema(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    resp = client.get(f"{PREFIX}/workflows/dag/schema")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "ok"
    assert body["schema"]["$schema"].endswith("2020-12/schema")
    assert body["schema"]["additionalProperties"] is False


def test_schema_requires_admin_role(client: TestClient, as_user) -> None:
    as_user(OPERATOR)
    assert client.get(f"{PREFIX}/workflows/dag/schema").status_code == 403
    as_user(VIEWER)
    assert client.get(f"{PREFIX}/workflows/dag/schema").status_code == 403


def test_schema_fail_closed_without_rbac_wiring(
    client: TestClient, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    as_user(ADMIN)
    monkeypatch.setattr(_rbac, "_checker", None)
    resp = client.get(f"{PREFIX}/workflows/dag/schema")
    assert resp.status_code == 503, resp.text


# --------------------------------------------------------------------------
# POST /workflows/dag/validate
# --------------------------------------------------------------------------

def test_validate_valid_spec_happy_path(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/workflows/dag/validate", json={"spec": _good_spec()})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "ok"
    assert body["valid"] is True
    assert body["errors"] == []
    assert body["node_count"] == 3


def test_validate_invalid_spec_returns_pointer_without_http_error(
    client: TestClient, as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/workflows/dag/validate", json={"spec": _bad_spec()})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "invalid"
    assert body["valid"] is False
    assert body["errors"][0]["pointer"] == "/nodes/0/foo"


def test_validate_rejects_missing_or_non_object_spec_with_422(
    client: TestClient, as_user
) -> None:
    as_user(ADMIN)
    for payload in ({}, {"spec": ["nope"]}, {"spec": "text"}, {"spec": 7}):
        resp = client.post(f"{PREFIX}/workflows/dag/validate", json=payload)
        assert resp.status_code == 422, (payload, resp.text)


def test_validate_delegates_to_backend(
    client: TestClient, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.dag_spec_tools as dag_tools

    seen: list[Dict[str, Any]] = []

    def fake_validate(spec: Dict[str, Any]) -> Dict[str, Any]:
        seen.append(spec)
        return {"valid": True, "errors": [], "node_count": 2, "edge_count": 0}

    monkeypatch.setattr(dag_tools, "validate_dag_strict", fake_validate)
    as_user(ADMIN)
    spec = {"nodes": [{"id": "a"}, {"id": "b"}], "edges": []}
    resp = client.post(f"{PREFIX}/workflows/dag/validate", json={"spec": spec})
    assert resp.status_code == 200, resp.text
    assert seen == [spec]
    assert resp.json() == {
        "status": "ok",
        "valid": True,
        "errors": [],
        "node_count": 2,
        "edge_count": 0,
    }


def test_validate_without_rbac_wiring_returns_503(
    client: TestClient, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    as_user(ADMIN)
    monkeypatch.setattr(_rbac, "_checker", None)
    resp = client.post(f"{PREFIX}/workflows/dag/validate", json={"spec": _good_spec()})
    assert resp.status_code == 503, resp.text


# --------------------------------------------------------------------------
# POST /workflows/dag/mermaid
# --------------------------------------------------------------------------

def test_mermaid_valid_spec_returns_flowchart(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/workflows/dag/mermaid", json={"spec": _good_spec()})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "ok"
    assert body["valid"] is True
    assert body["mermaid"].startswith("flowchart TD")


def test_mermaid_invalid_spec_returns_no_diagram(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/workflows/dag/mermaid", json={"spec": _bad_spec()})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "invalid"
    assert body["valid"] is False
    assert body["mermaid"] is None
    assert body["errors"][0]["pointer"] == "/nodes/0/foo"


def test_mermaid_rejects_malformed_body_with_422(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    for payload in ({}, {"spec": ["nope"]}, {"spec": None}):
        resp = client.post(f"{PREFIX}/workflows/dag/mermaid", json=payload)
        assert resp.status_code == 422, (payload, resp.text)


def test_mermaid_delegates_to_backend_exporter(
    client: TestClient, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.dag_spec_mermaid as dag_mermaid
    import backend.dag_spec_tools as dag_tools

    monkeypatch.setattr(
        dag_tools,
        "validate_dag_strict",
        lambda spec: {"valid": True, "errors": [], "node_count": 1, "edge_count": 0},
    )
    seen: list[Dict[str, Any]] = []

    def fake_export(spec: Dict[str, Any]) -> str:
        seen.append(spec)
        return "flowchart TD\n  n_a[a]"

    monkeypatch.setattr(dag_mermaid, "export_dag_mermaid", fake_export)
    as_user(ADMIN)
    spec = {"nodes": [{"id": "a"}]}
    resp = client.post(f"{PREFIX}/workflows/dag/mermaid", json={"spec": spec})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "ok"
    assert body["mermaid"].startswith("flowchart TD")
    assert seen == [spec]


def test_mermaid_without_rbac_wiring_returns_503(
    client: TestClient, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    as_user(ADMIN)
    monkeypatch.setattr(_rbac, "_checker", None)
    resp = client.post(f"{PREFIX}/workflows/dag/mermaid", json={"spec": _good_spec()})
    assert resp.status_code == 503, resp.text


# --------------------------------------------------------------------------
# Rollenzaun auf schreibenden Routen
# --------------------------------------------------------------------------

def test_writes_reject_viewer_and_anonymous(client: TestClient, as_user) -> None:
    for user in (VIEWER, ANONYMOUS):
        as_user(user)
        assert (
            client.post(f"{PREFIX}/workflows/dag/validate", json={"spec": _good_spec()}).status_code
            == 403
        )
        assert (
            client.post(f"{PREFIX}/workflows/dag/mermaid", json={"spec": _good_spec()}).status_code
            == 403
        )


def test_operator_is_rejected_by_admin_gate_on_writes(
    client: TestClient, as_user
) -> None:
    """Operator passiert forbid_viewer_writes, scheitert aber am Admin-Gate."""
    as_user(OPERATOR)
    validate = client.post(f"{PREFIX}/workflows/dag/validate", json={"spec": _good_spec()})
    mermaid = client.post(f"{PREFIX}/workflows/dag/mermaid", json={"spec": _good_spec()})
    assert validate.status_code == 403, validate.text
    assert mermaid.status_code == 403, mermaid.text
