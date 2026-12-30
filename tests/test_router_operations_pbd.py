"""Router-Tests: archon/routers/operations_pbd.py (M26 Computer-Use & PbD).

Deckt alle 6 Endpunkte unter /api/operations/bot-screen/* ab:
Happy-Path mit gefakten Backend-Singletons (Recorder, Ghost-Cursor, Pruner),
422-Validierung und den Rollenzaun (Viewer-Write-Verbot, Admin-Gate fuer
stop-and-synthesize).
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from archon.routers import _rbac, operations_pbd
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


class FakeRecorder:
    def __init__(self) -> None:
        self.calls: List[Tuple[str, Dict[str, Any]]] = []
        self.session: Optional[Dict[str, Any]] = None
        self.stop_result: Dict[str, Any] = {"status": "ok", "skill": "SKILL.md"}

    def start_recording(self, **kwargs: Any) -> Dict[str, Any]:
        self.calls.append(("start_recording", kwargs))
        self.session = {"id": "sess-1", "title": kwargs.get("session_title")}
        return {"status": "recording", "session": self.session}

    def record_event(self, **kwargs: Any) -> Dict[str, Any]:
        self.calls.append(("record_event", kwargs))
        return {"status": "ok", "events": 1}

    def get_current_session(self) -> Optional[Dict[str, Any]]:
        return self.session

    def stop_and_synthesize_skill(self, **kwargs: Any) -> Dict[str, Any]:
        self.calls.append(("stop_and_synthesize_skill", kwargs))
        return {**self.stop_result, "skill_slug": kwargs.get("skill_slug") or "demo-skill"}

    def call(self, name: str) -> Dict[str, Any]:
        for call_name, kwargs in reversed(self.calls):
            if call_name == name:
                return kwargs
        raise AssertionError(f"Recorder-Aufruf '{name}' fehlt: {[c[0] for c in self.calls]}")


class FakeGhostCursor:
    def __init__(self) -> None:
        self.jitter_calls: List[Dict[str, Any]] = []
        self.trajectory_calls: List[Dict[str, Any]] = []

    def apply_bounding_box_jitter(self, **kwargs: Any) -> Tuple[float, float]:
        self.jitter_calls.append(kwargs)
        return (kwargs["center_x"] + 1.5, kwargs["center_y"] - 2.5)

    def calculate_bezier_trajectory(
        self, start: Tuple[float, float], end: Tuple[float, float], steps: int
    ) -> List[Dict[str, float]]:
        self.trajectory_calls.append({"start": start, "end": end, "steps": steps})
        return [{"x": start[0], "y": start[1]}, {"x": end[0], "y": end[1]}]


class FakePruner:
    def __init__(self) -> None:
        self.calls: List[Dict[str, Any]] = []

    def prune_html_to_a11y_tree(self, raw_html: str, max_depth: int = 5) -> Dict[str, Any]:
        self.calls.append({"raw_html": raw_html, "max_depth": max_depth})
        return {"tree": 'button "Speichern"', "nodes": 1}


@pytest.fixture
def recorder(monkeypatch: pytest.MonkeyPatch) -> FakeRecorder:
    import backend.computer_use_pbd as pbd

    fake = FakeRecorder()
    monkeypatch.setattr(pbd, "get_pbd_recorder", lambda: fake)
    return fake


@pytest.fixture
def cursor(monkeypatch: pytest.MonkeyPatch) -> FakeGhostCursor:
    import backend.computer_use_pbd as pbd

    fake = FakeGhostCursor()
    monkeypatch.setattr(pbd, "get_ghost_cursor", lambda: fake)
    return fake


@pytest.fixture
def pruner(monkeypatch: pytest.MonkeyPatch) -> FakePruner:
    import backend.computer_use_pbd as pbd

    fake = FakePruner()
    monkeypatch.setattr(pbd, "get_observation_pruner", lambda: fake)
    return fake


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    app = FastAPI()
    app.include_router(operations_pbd.router, prefix=PREFIX)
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
# POST /bot-screen/pbd/start
# --------------------------------------------------------------------------

def test_start_happy_path_forwards_all_fields(
    client: TestClient, recorder: FakeRecorder, as_user
) -> None:
    as_user(OPERATOR)
    resp = client.post(
        f"{PREFIX}/bot-screen/pbd/start",
        json={"title": "Rechnung buchen", "target_url": "https://erp.example", "creator_agent": "agent-x"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "recording"
    assert body["session"] == {"id": "sess-1", "title": "Rechnung buchen"}
    assert recorder.call("start_recording") == {
        "session_title": "Rechnung buchen",
        "target_url": "https://erp.example",
        "creator_agent": "agent-x",
    }


def test_start_uses_defaults(client: TestClient, recorder: FakeRecorder, as_user) -> None:
    as_user(OPERATOR)
    resp = client.post(f"{PREFIX}/bot-screen/pbd/start", json={"title": "Nur Titel"})
    assert resp.status_code == 200, resp.text
    assert recorder.call("start_recording") == {
        "session_title": "Nur Titel",
        "target_url": "",
        "creator_agent": "default",
    }


def test_start_validation_returns_422(client: TestClient, recorder: FakeRecorder, as_user) -> None:
    as_user(OPERATOR)
    for payload in ({}, {"title": 123}, {"title": "T", "target_url": ["x"]}):
        resp = client.post(f"{PREFIX}/bot-screen/pbd/start", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert recorder.calls == []


# --------------------------------------------------------------------------
# POST /bot-screen/pbd/event
# --------------------------------------------------------------------------

def test_event_happy_path_forwards_event(
    client: TestClient, recorder: FakeRecorder, as_user
) -> None:
    as_user(OPERATOR)
    resp = client.post(
        f"{PREFIX}/bot-screen/pbd/event",
        json={"action_type": "click", "details": {"x": 10, "y": 20}, "commentary": "Klick auf Buchen"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"status": "ok", "events": 1}
    assert recorder.call("record_event") == {
        "action_type": "click",
        "details": {"x": 10, "y": 20},
        "commentary": "Klick auf Buchen",
    }


def test_event_uses_defaults(client: TestClient, recorder: FakeRecorder, as_user) -> None:
    as_user(OPERATOR)
    resp = client.post(f"{PREFIX}/bot-screen/pbd/event", json={"action_type": "scroll"})
    assert resp.status_code == 200, resp.text
    assert recorder.call("record_event") == {"action_type": "scroll", "details": {}, "commentary": ""}


def test_event_validation_returns_422(client: TestClient, recorder: FakeRecorder, as_user) -> None:
    as_user(OPERATOR)
    for payload in ({}, {"action_type": 7}, {"action_type": "click", "details": "kein-dict"}):
        resp = client.post(f"{PREFIX}/bot-screen/pbd/event", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert recorder.calls == []


# --------------------------------------------------------------------------
# GET /bot-screen/pbd/status
# --------------------------------------------------------------------------

def test_status_without_and_with_session(
    client: TestClient, recorder: FakeRecorder, as_user
) -> None:
    as_user(VIEWER)
    idle = client.get(f"{PREFIX}/bot-screen/pbd/status")
    assert idle.status_code == 200, idle.text
    assert idle.json() == {"is_recording": False, "session": None}

    recorder.session = {"id": "sess-9", "title": "Laufend"}
    active = client.get(f"{PREFIX}/bot-screen/pbd/status")
    assert active.status_code == 200, active.text
    assert active.json() == {"is_recording": True, "session": {"id": "sess-9", "title": "Laufend"}}


# --------------------------------------------------------------------------
# POST /bot-screen/pbd/stop-and-synthesize
# --------------------------------------------------------------------------

def test_stop_and_synthesize_happy_path(
    client: TestClient, recorder: FakeRecorder, as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(
        f"{PREFIX}/bot-screen/pbd/stop-and-synthesize", json={"skill_slug": " rechnung-buchen "}
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["skill_slug"] == " rechnung-buchen "
    assert recorder.call("stop_and_synthesize_skill") == {"skill_slug": " rechnung-buchen "}


def test_stop_and_synthesize_without_slug(
    client: TestClient, recorder: FakeRecorder, as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/bot-screen/pbd/stop-and-synthesize", json={})
    assert resp.status_code == 200, resp.text
    assert resp.json()["skill_slug"] == "demo-skill"
    assert recorder.call("stop_and_synthesize_skill") == {"skill_slug": None}


def test_stop_and_synthesize_requires_admin_gate(
    client: TestClient, recorder: FakeRecorder, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    as_user(OPERATOR)
    denied = client.post(f"{PREFIX}/bot-screen/pbd/stop-and-synthesize", json={})
    assert denied.status_code == 403, denied.text

    as_user(ADMIN)
    monkeypatch.setattr(_rbac, "_checker", None)
    unwired = client.post(f"{PREFIX}/bot-screen/pbd/stop-and-synthesize", json={})
    assert unwired.status_code == 503, unwired.text
    assert recorder.calls == []


def test_stop_and_synthesize_validation_returns_422(
    client: TestClient, recorder: FakeRecorder, as_user
) -> None:
    as_user(ADMIN)
    wrong_type = client.post(
        f"{PREFIX}/bot-screen/pbd/stop-and-synthesize", json={"skill_slug": 123}
    )
    assert wrong_type.status_code == 422, wrong_type.text
    missing_body = client.post(f"{PREFIX}/bot-screen/pbd/stop-and-synthesize")
    assert missing_body.status_code == 422, missing_body.text
    assert recorder.calls == []


# --------------------------------------------------------------------------
# POST /bot-screen/trajectory
# --------------------------------------------------------------------------

def test_trajectory_without_jitter_uses_exact_target(
    client: TestClient, cursor: FakeGhostCursor, as_user
) -> None:
    as_user(OPERATOR)
    resp = client.post(
        f"{PREFIX}/bot-screen/trajectory",
        json={"start_x": 0, "start_y": 0, "end_x": 100, "end_y": 50, "apply_jitter": False, "steps": 5},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "success"
    assert body["target_point"] == {"x": 100.0, "y": 50.0}
    assert body["jitter_applied"] is False
    assert body["trajectory"] == [{"x": 0.0, "y": 0.0}, {"x": 100.0, "y": 50.0}]
    assert cursor.jitter_calls == []
    assert cursor.trajectory_calls == [
        {"start": (0.0, 0.0), "end": (100.0, 50.0), "steps": 5}
    ]


def test_trajectory_with_jitter_uses_engine_target(
    client: TestClient, cursor: FakeGhostCursor, as_user
) -> None:
    as_user(OPERATOR)
    resp = client.post(
        f"{PREFIX}/bot-screen/trajectory",
        json={"start_x": 10, "start_y": 20, "end_x": 100, "end_y": 50, "target_width": 80, "target_height": 30},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["jitter_applied"] is True
    assert body["target_point"] == {"x": 101.5, "y": 47.5}
    assert cursor.jitter_calls == [
        {"center_x": 100.0, "center_y": 50.0, "width": 80.0, "height": 30.0}
    ]
    assert cursor.trajectory_calls == [
        {"start": (10.0, 20.0), "end": (101.5, 47.5), "steps": 20}
    ]


def test_trajectory_validation_returns_422(
    client: TestClient, cursor: FakeGhostCursor, as_user
) -> None:
    as_user(OPERATOR)
    payloads = (
        {"start_x": 0, "start_y": 0, "end_x": 1},
        {"start_x": "abc", "start_y": 0, "end_x": 1, "end_y": 1},
        {"start_x": 0, "start_y": 0, "end_x": 1, "end_y": 1, "steps": "viele"},
    )
    for payload in payloads:
        resp = client.post(f"{PREFIX}/bot-screen/trajectory", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert cursor.jitter_calls == []
    assert cursor.trajectory_calls == []


# --------------------------------------------------------------------------
# POST /bot-screen/a11y-prune
# --------------------------------------------------------------------------

def test_a11y_prune_happy_path(client: TestClient, pruner: FakePruner, as_user) -> None:
    as_user(OPERATOR)
    resp = client.post(
        f"{PREFIX}/bot-screen/a11y-prune",
        json={"html": "<div><button>Speichern</button></div>", "max_depth": 3},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"tree": 'button "Speichern"', "nodes": 1}
    assert pruner.calls == [
        {"raw_html": "<div><button>Speichern</button></div>", "max_depth": 3}
    ]


def test_a11y_prune_uses_default_depth(
    client: TestClient, pruner: FakePruner, as_user
) -> None:
    as_user(OPERATOR)
    resp = client.post(f"{PREFIX}/bot-screen/a11y-prune", json={"html": "<p>Hallo</p>"})
    assert resp.status_code == 200, resp.text
    assert pruner.calls == [{"raw_html": "<p>Hallo</p>", "max_depth": 5}]


def test_a11y_prune_validation_returns_422(
    client: TestClient, pruner: FakePruner, as_user
) -> None:
    as_user(OPERATOR)
    for payload in ({}, {"html": 123}, {"html": "<p>x</p>", "max_depth": "tief"}):
        resp = client.post(f"{PREFIX}/bot-screen/a11y-prune", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert pruner.calls == []


# --------------------------------------------------------------------------
# Rollenzaun
# --------------------------------------------------------------------------

def test_viewer_can_read_status_but_never_write(
    client: TestClient, recorder: FakeRecorder, cursor: FakeGhostCursor, as_user
) -> None:
    as_user(VIEWER)
    assert client.get(f"{PREFIX}/bot-screen/pbd/status").status_code == 200

    attempts = (
        ("post", f"{PREFIX}/bot-screen/pbd/start", {"json": {"title": "T"}}),
        ("post", f"{PREFIX}/bot-screen/pbd/event", {"json": {"action_type": "click"}}),
        ("post", f"{PREFIX}/bot-screen/pbd/stop-and-synthesize", {"json": {}}),
        (
            "post",
            f"{PREFIX}/bot-screen/trajectory",
            {"json": {"start_x": 0, "start_y": 0, "end_x": 1, "end_y": 1}},
        ),
        ("post", f"{PREFIX}/bot-screen/a11y-prune", {"json": {"html": "<p>x</p>"}}),
    )
    for method, url, kwargs in attempts:
        resp = getattr(client, method)(url, **kwargs)
        assert resp.status_code == 403, (url, resp.text)

    assert recorder.calls == []
    assert cursor.jitter_calls == []
    assert cursor.trajectory_calls == []


def test_anonymous_cannot_write(client: TestClient, recorder: FakeRecorder, as_user) -> None:
    as_user(ANONYMOUS)
    resp = client.post(f"{PREFIX}/bot-screen/pbd/start", json={"title": "T"})
    assert resp.status_code == 403, resp.text
    assert recorder.calls == []
