"""Router-Tests: archon/routers/operations_emails.py (Email-Draft-Freigabequeue).

Deckt alle 9 Endpunkte unter /api/operations/email-drafts* ab:
Happy-Path mit gefakter Engine, 400/404/409/422/500-Fehlerpfade und den
Rollenzaun (Viewer-Write-Verbot, Admin-Gate fuer approve, Session-Actor).
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from archon.routers import _rbac, operations_emails
from archon.routers import auth as auth_router
from backend.email_writer import EmailWriterError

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
ROLELESS: Dict[str, Any] = {
    "id": "usr_test_roleless",
    "username": "ohne-rolle",
    "role": "",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}
SERVICE_TOKEN: Dict[str, Any] = {
    "id": "usr_test_service",
    "username": "service",
    "role": "admin",
    "permissions": ["service"],
    "is_service": True,
    "claims_verified": False,
    "auth_enabled": True,
}


class FakeEmailEngine:
    """Minimaler Ersatz fuer backend.email_draft_engine.email_draft_engine."""

    def __init__(self) -> None:
        self.calls: List[Tuple[str, Tuple[Any, ...], Dict[str, Any]]] = []
        self.error: Optional[Exception] = None
        self.drafts: Dict[str, Dict[str, Any]] = {}
        self.list_result: List[Dict[str, Any]] = []
        self.counts: Dict[str, int] = {"pending": 1}
        self.created: Dict[str, Any] = {"id": "d-new", "subject": "Angebot"}
        self.approved: Dict[str, Any] = {
            "id": "d-1",
            "subject": "Angebot",
            "recipient": "kunde@example.de",
            "delivery_status": "sent",
            "message": "Per SMTP versendet.",
        }
        self.edited: Dict[str, Any] = {"id": "d-1", "subject": "Neu"}
        self.snoozed: Dict[str, Any] = {"id": "d-1", "snoozed_until": "2026-12-31"}
        self.regenerated: Optional[Dict[str, Any]] = {"id": "d-1", "subject": "Neu"}
        self.rejected: Dict[str, Any] = {"id": "d-1", "status": "rejected"}

    def _record(self, name: str, *args: Any, **kwargs: Any) -> None:
        self.calls.append((name, args, kwargs))
        if self.error is not None:
            raise self.error

    def names(self) -> List[str]:
        return [name for name, _args, _kwargs in self.calls]

    def call(self, name: str) -> Tuple[Tuple[Any, ...], Dict[str, Any]]:
        """Letzter Aufruf mit diesem Namen (fuer Tests mit mehreren Requests)."""
        for call_name, args, kwargs in reversed(self.calls):
            if call_name == name:
                return args, kwargs
        raise AssertionError(f"Engine-Aufruf '{name}' fehlt: {self.names()}")

    def list_drafts(self, status: Optional[str] = None) -> List[Dict[str, Any]]:
        self._record("list_drafts", status=status)
        return [dict(item) for item in self.list_result]

    def get_status_counts(self) -> Dict[str, int]:
        self._record("get_status_counts")
        return dict(self.counts)

    def create_draft(self, **kwargs: Any) -> Dict[str, Any]:
        self._record("create_draft", **kwargs)
        return dict(self.created)

    def get_draft(self, draft_id: str) -> Optional[Dict[str, Any]]:
        self._record("get_draft", draft_id)
        draft = self.drafts.get(draft_id)
        return None if draft is None else dict(draft)

    def approve_and_send(self, draft_id: str, approver_id: str = "admin") -> Dict[str, Any]:
        self._record("approve_and_send", draft_id, approver_id=approver_id)
        return dict(self.approved)

    def edit_draft(
        self,
        draft_id: str,
        subject: str,
        recipient: str,
        body_text: str,
        editor_id: str = "admin",
    ) -> Dict[str, Any]:
        self._record(
            "edit_draft",
            draft_id,
            subject,
            recipient,
            body_text,
            editor_id=editor_id,
        )
        return dict(self.edited)

    def snooze_draft(self, draft_id: str, hours: int = 1, user_id: str = "admin") -> Dict[str, Any]:
        self._record("snooze_draft", draft_id, hours=hours, user_id=user_id)
        return dict(self.snoozed)

    def regenerate_draft(
        self, draft_id: str, feedback_text: str = "", user_id: str = "admin"
    ) -> Optional[Dict[str, Any]]:
        self._record("regenerate_draft", draft_id, feedback_text=feedback_text, user_id=user_id)
        return None if self.regenerated is None else dict(self.regenerated)

    def reject_draft(self, draft_id: str, reason: str = "", user_id: str = "admin") -> Dict[str, Any]:
        self._record("reject_draft", draft_id, reason=reason, user_id=user_id)
        return dict(self.rejected)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> FakeEmailEngine:
    fake = FakeEmailEngine()
    monkeypatch.setattr("backend.email_draft_engine.email_draft_engine", fake)
    return fake


@pytest.fixture
def dispatch_calls(monkeypatch: pytest.MonkeyPatch) -> List[Dict[str, Any]]:
    import backend.workflow_scheduler as scheduler

    calls: List[Dict[str, Any]] = []
    monkeypatch.setattr(
        scheduler,
        "dispatch_workflow_event",
        lambda **kwargs: calls.append(kwargs),
    )
    return calls


@pytest.fixture
def inbox(monkeypatch: pytest.MonkeyPatch) -> List[Dict[str, Any]]:
    messages: List[Dict[str, Any]] = [
        {"id": "m-1", "subject": "Angebot 42", "sender": "kunde@example.de"},
    ]
    monkeypatch.setattr(
        "views.view_inbox.load_email_messages",
        lambda: [dict(item) for item in messages],
    )
    return messages


@pytest.fixture
def writer(monkeypatch: pytest.MonkeyPatch) -> Dict[str, List[Dict[str, Any]]]:
    calls: Dict[str, List[Dict[str, Any]]] = {"draft_reply": [], "start_rewrite": []}

    def fake_draft_reply(
        message: Dict[str, Any], user_id: str = "", wish: str = "", agent_id: str = ""
    ) -> Dict[str, Any]:
        calls["draft_reply"].append(
            {"message": message, "user_id": user_id, "wish": wish, "agent_id": agent_id}
        )
        return {"subject": "Re: " + str(message.get("subject", "")), "body_text": "Danke"}

    def fake_start_rewrite(draft: Dict[str, Any], feedback: str, user_id: str) -> None:
        calls["start_rewrite"].append({"draft": draft, "feedback": feedback, "user_id": user_id})

    monkeypatch.setattr("backend.email_writer.draft_reply", fake_draft_reply)
    monkeypatch.setattr("backend.email_writer.start_rewrite", fake_start_rewrite)
    return calls


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    app = FastAPI()
    app.include_router(operations_emails.router, prefix=PREFIX)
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
# GET /email-drafts
# --------------------------------------------------------------------------

def test_list_drafts_happy_path_and_status_filter(client: TestClient, engine: FakeEmailEngine) -> None:
    engine.list_result = [{"id": "d-1", "status": "pending"}]
    resp = client.get(f"{PREFIX}/email-drafts")
    assert resp.status_code == 200, resp.text
    assert resp.json() == {
        "status": "success",
        "drafts": [{"id": "d-1", "status": "pending"}],
        "counts": {"pending": 1},
    }
    assert engine.call("list_drafts") == ((), {"status": None})

    filtered = client.get(f"{PREFIX}/email-drafts", params={"status": "pending"})
    assert filtered.status_code == 200, filtered.text
    assert engine.calls[-2][0] == "list_drafts"
    assert engine.calls[-2][2] == {"status": "pending"}


def test_list_drafts_engine_error_returns_500(client: TestClient, engine: FakeEmailEngine) -> None:
    engine.error = RuntimeError("queue.db gesperrt")
    resp = client.get(f"{PREFIX}/email-drafts")
    assert resp.status_code == 500, resp.text
    assert resp.json()["detail"] == "queue.db gesperrt"


# --------------------------------------------------------------------------
# POST /email-drafts
# --------------------------------------------------------------------------

def test_create_draft_happy_path_strips_fields_and_uses_defaults(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(OPERATOR)
    resp = client.post(
        f"{PREFIX}/email-drafts",
        json={
            "subject": "  Angebot  ",
            "recipient": " kunde@example.de ",
            "body_text": "  Guten Tag  ",
            "unbekanntes_zusatzfeld": "wird ignoriert",
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"status": "success", "draft": {"id": "d-new", "subject": "Angebot"}}
    _args, kwargs = engine.call("create_draft")
    assert kwargs == {
        "subject": "Angebot",
        "recipient": "kunde@example.de",
        "body_text": "Guten Tag",
        "agent_id": "default",
        "agent_name": "Hermes Orchestrator",
        "sender": "system@archon-os.internal",
        "source_task_id": None,
        "created_by": "admin",
    }


def test_create_draft_missing_content_returns_400_without_engine_call(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(ADMIN)
    expected = {"code": "emails_subject_recipient_text_required", "params": {}}
    for payload in ({}, {"subject": "   ", "recipient": "a@b.de", "body_text": "Text"},
                    {"subject": "S", "recipient": "", "body_text": "Text"}):
        resp = client.post(f"{PREFIX}/email-drafts", json=payload)
        assert resp.status_code == 400, (payload, resp.text)
        assert resp.json()["detail"] == expected
    assert "create_draft" not in engine.names()


def test_create_draft_wrong_type_or_too_long_returns_422(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    payloads = (
        {"subject": 123, "recipient": "a@b.de", "body_text": "Text"},
        {"subject": "S", "recipient": ["a@b.de"], "body_text": "Text"},
        {"subject": "x" * 1001, "recipient": "a@b.de", "body_text": "Text"},
    )
    for payload in payloads:
        resp = client.post(f"{PREFIX}/email-drafts", json=payload)
        assert resp.status_code == 422, (payload, resp.text)


# --------------------------------------------------------------------------
# GET /email-drafts/{draft_id}
# --------------------------------------------------------------------------

def test_get_draft_found_and_not_found(client: TestClient, engine: FakeEmailEngine) -> None:
    engine.drafts["d-1"] = {"id": "d-1", "subject": "Angebot"}
    found = client.get(f"{PREFIX}/email-drafts/d-1")
    assert found.status_code == 200, found.text
    assert found.json() == {"status": "success", "draft": {"id": "d-1", "subject": "Angebot"}}

    missing = client.get(f"{PREFIX}/email-drafts/d-404")
    assert missing.status_code == 404, missing.text
    assert missing.json()["detail"] == {"code": "emails_draft_not_found", "params": {}}


def test_get_draft_engine_error_returns_500(client: TestClient, engine: FakeEmailEngine) -> None:
    engine.error = RuntimeError("lesen fehlgeschlagen")
    resp = client.get(f"{PREFIX}/email-drafts/d-1")
    assert resp.status_code == 500, resp.text


# --------------------------------------------------------------------------
# POST /email-drafts/{draft_id}/approve
# --------------------------------------------------------------------------

def test_approve_happy_path_sent_dispatches_workflow_event(
    client: TestClient, engine: FakeEmailEngine, dispatch_calls: List[Dict[str, Any]], as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/d-1/approve")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "success"
    assert body["delivery_status"] == "sent"
    assert body["message"] == "Per SMTP versendet."
    assert engine.call("approve_and_send") == (("d-1",), {"approver_id": "test-admin"})
    assert len(dispatch_calls) == 1
    event = dispatch_calls[0]
    assert event["source"] == "approval"
    assert event["event_type"] == "email_approved"
    assert event["payload"] == {"draft_id": "d-1", "approver": "test-admin"}
    assert event["correlation_id"] == "mail-apr-d-1"


def test_approve_ignores_approver_from_body(
    client: TestClient, engine: FakeEmailEngine, dispatch_calls: List[Dict[str, Any]], as_user
) -> None:
    """Vier-Augen-Prinzip: der Body-approver_id darf den Session-Actor nicht ersetzen."""
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/d-1/approve", json={"approver_id": "mallory"})
    assert resp.status_code == 200, resp.text
    assert engine.call("approve_and_send")[1] == {"approver_id": "test-admin"}


def test_approve_without_delivery_status_is_partial(
    client: TestClient, engine: FakeEmailEngine, dispatch_calls: List[Dict[str, Any]], as_user
) -> None:
    as_user(ADMIN)
    engine.approved = {"id": "d-1"}
    resp = client.post(f"{PREFIX}/email-drafts/d-1/approve")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "partial"
    assert body["delivery_status"] == "unknown"
    assert body["message"] == "Freigabe ohne Versandbestätigung."


def test_approve_survives_workflow_dispatch_failure(
    client: TestClient,
    engine: FakeEmailEngine,
    dispatch_calls: List[Dict[str, Any]],
    as_user,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import backend.workflow_scheduler as scheduler

    def broken_dispatch(**kwargs: Any) -> None:
        raise RuntimeError("Scheduler nicht erreichbar")

    monkeypatch.setattr(scheduler, "dispatch_workflow_event", broken_dispatch)
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/d-1/approve")
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"


def test_approve_requires_admin_gate(
    client: TestClient,
    engine: FakeEmailEngine,
    dispatch_calls: List[Dict[str, Any]],
    as_user,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    as_user(OPERATOR)
    denied = client.post(f"{PREFIX}/email-drafts/d-1/approve")
    assert denied.status_code == 403, denied.text

    as_user(ADMIN)
    monkeypatch.setattr(_rbac, "_checker", None)
    unwired = client.post(f"{PREFIX}/email-drafts/d-1/approve")
    assert unwired.status_code == 503, unwired.text
    assert "approve_and_send" not in engine.names()
    assert dispatch_calls == []


def test_approve_engine_error_returns_500(
    client: TestClient, engine: FakeEmailEngine, dispatch_calls: List[Dict[str, Any]], as_user
) -> None:
    as_user(ADMIN)
    engine.error = RuntimeError("SMTP down")
    resp = client.post(f"{PREFIX}/email-drafts/d-1/approve")
    assert resp.status_code == 500, resp.text


def test_approve_rejects_malformed_payload_with_422(
    client: TestClient, dispatch_calls: List[Dict[str, Any]], as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/d-1/approve", json={"approver_id": 123})
    assert resp.status_code == 422, resp.text


# --------------------------------------------------------------------------
# PUT /email-drafts/{draft_id}
# --------------------------------------------------------------------------

def test_edit_draft_partial_update_keeps_existing_values(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(ADMIN)
    engine.drafts["d-1"] = {
        "id": "d-1",
        "subject": "Alt",
        "recipient": "a@b.de",
        "body_text": "Alter Text",
    }
    resp = client.put(
        f"{PREFIX}/email-drafts/d-1",
        json={"subject": "  Neu  ", "body_text": "  Neuer Text  "},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["message"] == "Entwurf erfolgreich aktualisiert."
    assert engine.call("edit_draft") == (
        ("d-1", "Neu", "a@b.de", "Neuer Text"),
        {"editor_id": "admin"},
    )


def test_edit_draft_editor_precedence(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(ADMIN)
    engine.drafts["d-1"] = {
        "id": "d-1",
        "subject": "Alt",
        "recipient": "a@b.de",
        "body_text": "Alter Text",
    }
    first = client.put(f"{PREFIX}/email-drafts/d-1", json={"updated_by": "bob"})
    assert first.status_code == 200, first.text
    assert engine.call("edit_draft")[1] == {"editor_id": "bob"}

    second = client.put(
        f"{PREFIX}/email-drafts/d-1",
        json={"editor_id": "eve", "updated_by": "bob"},
    )
    assert second.status_code == 200, second.text
    assert engine.call("edit_draft")[1] == {"editor_id": "eve"}


def test_edit_draft_missing_draft_returns_404(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(ADMIN)
    resp = client.put(f"{PREFIX}/email-drafts/d-404", json={"subject": "Neu"})
    assert resp.status_code == 404, resp.text
    assert resp.json()["detail"] == {"code": "emails_draft_not_found_2", "params": {}}


def test_edit_draft_empty_result_returns_400(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(ADMIN)
    engine.drafts["d-1"] = {"id": "d-1", "subject": "Alt", "recipient": "a@b.de", "body_text": ""}
    resp = client.put(f"{PREFIX}/email-drafts/d-1", json={"subject": "Neu"})
    assert resp.status_code == 400, resp.text
    assert "edit_draft" not in engine.names()


def test_edit_draft_wrong_types_return_422(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    for payload in ({"subject": 123}, {"body_text": ["x"]}, {"recipient": {"a": 1}}):
        resp = client.put(f"{PREFIX}/email-drafts/d-1", json=payload)
        assert resp.status_code == 422, (payload, resp.text)


# --------------------------------------------------------------------------
# POST /email-drafts/{draft_id}/snooze
# --------------------------------------------------------------------------

def test_snooze_happy_path_and_defaults(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(OPERATOR)
    default = client.post(f"{PREFIX}/email-drafts/d-1/snooze")
    assert default.status_code == 200, default.text
    assert default.json()["message"] == "Entwurf für 1 Stunde(n) zurückgestellt."
    assert engine.call("snooze_draft") == (("d-1",), {"hours": 1, "user_id": "admin"})

    custom = client.post(
        f"{PREFIX}/email-drafts/d-1/snooze",
        json={"hours": 24, "user_id": "  u7  "},
    )
    assert custom.status_code == 200, custom.text
    assert custom.json()["message"] == "Entwurf für 24 Stunde(n) zurückgestellt."
    assert engine.call("snooze_draft") == (("d-1",), {"hours": 24, "user_id": "u7"})


def test_snooze_invalid_hours_return_422(client: TestClient, engine: FakeEmailEngine, as_user) -> None:
    as_user(ADMIN)
    for hours in (0, 8761, "viel"):
        resp = client.post(f"{PREFIX}/email-drafts/d-1/snooze", json={"hours": hours})
        assert resp.status_code == 422, (hours, resp.text)
    assert "snooze_draft" not in engine.names()


def test_snooze_engine_error_returns_500(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(ADMIN)
    engine.error = RuntimeError("snooze kaputt")
    resp = client.post(f"{PREFIX}/email-drafts/d-1/snooze", json={"hours": 2})
    assert resp.status_code == 500, resp.text


# --------------------------------------------------------------------------
# POST /email-drafts/{draft_id}/regenerate
# --------------------------------------------------------------------------

def test_regenerate_requires_feedback(
    client: TestClient, engine: FakeEmailEngine, writer: Dict[str, List[Dict[str, Any]]], as_user
) -> None:
    as_user(ADMIN)
    for payload in ({}, {"feedback": "   "}):
        resp = client.post(f"{PREFIX}/email-drafts/d-1/regenerate", json=payload)
        assert resp.status_code == 400, (payload, resp.text)
    assert "regenerate_draft" not in engine.names()
    assert writer["start_rewrite"] == []


def test_regenerate_happy_path_starts_rewrite(
    client: TestClient, engine: FakeEmailEngine, writer: Dict[str, List[Dict[str, Any]]], as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(
        f"{PREFIX}/email-drafts/d-1/regenerate",
        json={"feedback": "  Bitte kürzer  ", "user_id": " u2 "},
    )
    assert resp.status_code == 200, resp.text
    assert engine.call("regenerate_draft") == (
        ("d-1",),
        {"feedback_text": "Bitte kürzer", "user_id": "u2"},
    )
    assert len(writer["start_rewrite"]) == 1
    rewrite = writer["start_rewrite"][0]
    assert rewrite["feedback"] == "Bitte kürzer"
    assert rewrite["user_id"] == "u2"
    assert rewrite["draft"] == {"id": "d-1", "subject": "Neu"}


def test_regenerate_without_draft_skips_rewrite(
    client: TestClient, engine: FakeEmailEngine, writer: Dict[str, List[Dict[str, Any]]], as_user
) -> None:
    as_user(ADMIN)
    engine.regenerated = None
    resp = client.post(f"{PREFIX}/email-drafts/d-1/regenerate", json={"feedback": "Kürzer"})
    assert resp.status_code == 200, resp.text
    assert resp.json()["draft"] is None
    assert writer["start_rewrite"] == []


def test_regenerate_wrong_type_returns_422(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/d-1/regenerate", json={"feedback": 42})
    assert resp.status_code == 422, resp.text


# --------------------------------------------------------------------------
# POST /email-drafts/{draft_id}/reject
# --------------------------------------------------------------------------

def test_reject_happy_path_and_defaults(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(OPERATOR)
    default = client.post(f"{PREFIX}/email-drafts/d-1/reject")
    assert default.status_code == 200, default.text
    assert default.json()["message"] == "Entwurf verworfen."
    assert engine.call("reject_draft") == (
        ("d-1",),
        {"reason": "Vom Nutzer verworfen", "user_id": "admin"},
    )

    custom = client.post(
        f"{PREFIX}/email-drafts/d-1/reject",
        json={"reason": "  Spam  ", "user_id": " u2 "},
    )
    assert custom.status_code == 200, custom.text
    assert engine.call("reject_draft") == (("d-1",), {"reason": "Spam", "user_id": "u2"})


def test_reject_engine_error_returns_500(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    as_user(ADMIN)
    engine.error = RuntimeError("reject kaputt")
    resp = client.post(f"{PREFIX}/email-drafts/d-1/reject")
    assert resp.status_code == 500, resp.text


def test_reject_wrong_type_returns_422(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/d-1/reject", json={"reason": ["Spam"]})
    assert resp.status_code == 422, resp.text


# --------------------------------------------------------------------------
# POST /email-drafts/reply
# --------------------------------------------------------------------------

def test_reply_happy_path_uses_session_actor(
    client: TestClient, inbox: List[Dict[str, Any]], writer: Dict[str, List[Dict[str, Any]]], as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(
        f"{PREFIX}/email-drafts/reply",
        json={"message_id": "m-1", "wish": "kürzer", "agent_id": "mailer"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"
    assert resp.json()["draft"]["subject"] == "Re: Angebot 42"
    assert writer["draft_reply"] == [
        {
            "message": inbox[0],
            "user_id": "test-admin",
            "wish": "kürzer",
            "agent_id": "mailer",
        }
    ]


def test_reply_unknown_message_returns_404(
    client: TestClient, inbox: List[Dict[str, Any]], writer: Dict[str, List[Dict[str, Any]]], as_user
) -> None:
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/reply", json={"message_id": "m-404"})
    assert resp.status_code == 404, resp.text
    assert writer["draft_reply"] == []


def test_reply_writer_error_returns_409(
    client: TestClient, inbox: List[Dict[str, Any]], as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken_draft_reply(*args: Any, **kwargs: Any) -> Dict[str, Any]:
        raise EmailWriterError("Kein Modell verfügbar")

    monkeypatch.setattr("backend.email_writer.draft_reply", broken_draft_reply)
    as_user(ADMIN)
    resp = client.post(f"{PREFIX}/email-drafts/reply", json={"message_id": "m-1"})
    assert resp.status_code == 409, resp.text
    assert resp.json()["detail"] == "Kein Modell verfügbar"


def test_reply_validation_returns_422(client: TestClient, as_user) -> None:
    as_user(ADMIN)
    for payload in ({}, {"message_id": ""}, {"message_id": 123}, {"message_id": "m-1", "wish": 7}):
        resp = client.post(f"{PREFIX}/email-drafts/reply", json=payload)
        assert resp.status_code == 422, (payload, resp.text)


def test_reply_requires_verified_session_actor(
    client: TestClient, inbox: List[Dict[str, Any]], writer: Dict[str, List[Dict[str, Any]]], as_user
) -> None:
    """Rolle ohne Schreibverbot passiert forbid_viewer_writes, scheitert aber am Actor-Gate."""
    as_user(ROLELESS)
    resp = client.post(f"{PREFIX}/email-drafts/reply", json={"message_id": "m-1"})
    assert resp.status_code == 401, resp.text
    assert writer["draft_reply"] == []


# --------------------------------------------------------------------------
# Rollenzaun
# --------------------------------------------------------------------------

def test_viewer_can_read_but_never_write(
    client: TestClient, engine: FakeEmailEngine, writer: Dict[str, List[Dict[str, Any]]], as_user
) -> None:
    as_user(VIEWER)
    engine.drafts["d-1"] = {"id": "d-1", "subject": "Angebot"}
    assert client.get(f"{PREFIX}/email-drafts").status_code == 200
    assert client.get(f"{PREFIX}/email-drafts/d-1").status_code == 200

    attempts = (
        ("post", f"{PREFIX}/email-drafts", {"json": {"subject": "S", "recipient": "a@b.de", "body_text": "T"}}),
        ("put", f"{PREFIX}/email-drafts/d-1", {"json": {"subject": "Neu"}}),
        ("post", f"{PREFIX}/email-drafts/d-1/approve", {}),
        ("post", f"{PREFIX}/email-drafts/d-1/snooze", {"json": {"hours": 2}}),
        ("post", f"{PREFIX}/email-drafts/d-1/regenerate", {"json": {"feedback": "x"}}),
        ("post", f"{PREFIX}/email-drafts/d-1/reject", {}),
        ("post", f"{PREFIX}/email-drafts/reply", {"json": {"message_id": "m-1"}}),
    )
    for method, url, kwargs in attempts:
        resp = getattr(client, method)(url, **kwargs)
        assert resp.status_code == 403, (method, url, resp.text)

    write_calls = {
        "create_draft",
        "edit_draft",
        "approve_and_send",
        "snooze_draft",
        "regenerate_draft",
        "reject_draft",
    }
    assert write_calls.isdisjoint(engine.names())
    assert writer["draft_reply"] == []


def test_anonymous_and_service_token_cannot_write(
    client: TestClient, engine: FakeEmailEngine, as_user
) -> None:
    payload = {"subject": "S", "recipient": "a@b.de", "body_text": "T"}
    for user in (ANONYMOUS, SERVICE_TOKEN):
        as_user(user)
        resp = client.post(f"{PREFIX}/email-drafts", json=payload)
        assert resp.status_code == 403, (user["id"], resp.text)
    assert "create_draft" not in engine.names()
