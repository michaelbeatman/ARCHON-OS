# -*- coding: utf-8 -*-
"""P3-B: Vertrag des Kalenders vor und nach der Strangler-Zerlegung.

Die Tests characterize den Stand vor dem Umzug: Manager-API, Router-Identitaet,
Trennung von Sync/Webhook/UI sowie die unveraenderten Workflow-Schutzregeln
(14-Tage-/5000-Zeilen-Retention, kein Doppel-Event bei schon heute
behandeltem Kalendertermin). Kein Test schreibt in Produktions-DBs.
"""

from __future__ import annotations

import asyncio
import datetime
import inspect
import json
import sqlite3
from pathlib import Path
from typing import Any

from fastapi import Request

ROOT = Path(__file__).resolve().parents[1]

MANAGER_METHODS = (
    "create_event", "update_event", "delete_event", "list_events",
    "find_focus_slots", "send_invites", "update_rsvp",
    "list_booking_types", "get_booking_type", "upsert_booking_type",
    "delete_booking_type", "get_booking_slots_for_slug", "book_public_slot",
    "list_sources", "save_sources", "upsert_source", "delete_source",
    "sync_source", "import_ics_text", "export_ics_text", "push_event_to_source",
    "list_resources", "save_resources", "find_team_availability",
    "check_resource_conflict", "get_oauth_config", "save_oauth_config",
    "build_oauth_authorize_url", "complete_oauth_callback",
    "register_webhook_watch", "handle_webhook_push", "process_rsvp_ics_text",
    "poll_imap_rsvp_replies", "parse_and_create_quick_add",
    "handle_calendar_nl_query", "run_maintenance_cycle",
    "start_background_maintenance",
)

ROUTES = (
    ("/api/v1/calendar/events", "GET"),
    ("/api/v1/calendar/events", "POST"),
    ("/api/v1/calendar/events/{event_id}", "PATCH"),
    ("/api/v1/calendar/events/{event_id}", "DELETE"),
    ("/api/v1/calendar/events/{event_id}/invite", "POST"),
    ("/api/v1/calendar/events/{event_id}/rsvp", "POST"),
    ("/api/v1/calendar/events/{event_id}/push", "POST"),
    ("/api/v1/calendar/booking-types", "GET"),
    ("/api/v1/calendar/booking-types", "POST"),
    ("/api/v1/calendar/booking-types/{slug}", "DELETE"),
    ("/api/v1/calendar/booking/{slug}", "GET"),
    ("/api/v1/calendar/booking/{slug}", "POST"),
    ("/api/v1/calendar/sources", "GET"),
    ("/api/v1/calendar/sources", "POST"),
    ("/api/v1/calendar/sources/{src_id}", "DELETE"),
    ("/api/v1/calendar/sources/{src_id}/sync", "POST"),
    ("/api/v1/calendar/import-ics", "POST"),
    ("/api/v1/calendar/export.ics", "GET"),
    ("/api/v1/calendar/focus-slots", "GET"),
    ("/api/v1/calendar/resources", "GET"),
    ("/api/v1/calendar/resources", "POST"),
    ("/api/v1/calendar/free-busy", "GET"),
    ("/api/v1/calendar/quick-add", "POST"),
    ("/api/v1/calendar/oauth/config", "GET"),
    ("/api/v1/calendar/oauth/config", "POST"),
    ("/api/v1/calendar/oauth/{provider}/start", "GET"),
    ("/api/v1/calendar/oauth/{provider}/callback", "GET"),
    ("/api/v1/calendar/check-conflict", "GET"),
    ("/api/v1/calendar/sources/{src_id}/watch", "POST"),
    ("/api/v1/calendar/webhooks/push", "GET"),
    ("/api/v1/calendar/webhooks/push", "POST"),
    ("/api/v1/calendar/rsvp/ingest-ics", "POST"),
    ("/api/v1/calendar/rsvp/poll-imap", "POST"),
    ("/api/v1/calendar/nl-query", "POST"),
    ("/api/v1/calendar/maintenance/run", "POST"),
)


def test_c1_manager_public_contract_is_pinned() -> None:
    from backend import operations_calendar as oc

    assert isinstance(oc.operations_calendar, oc.OperationsCalendarManager)
    for name in MANAGER_METHODS:
        assert callable(getattr(oc.OperationsCalendarManager, name)), name
    assert callable(oc._audit_webhook_status)


def test_c1b_both_facades_declare_complete_dunder_all() -> None:
    """CI-Ruff: re-exportierte Namen brauchen ein vollständiges __all__."""
    from archon.routers import operations_calendar as rc
    from backend import operations_calendar as oc

    assert all(hasattr(oc, n) for n in oc.__all__)
    assert all(hasattr(rc, n) for n in rc.__all__)
    for name in ("OperationsCalendarManager", "operations_calendar", "logger"):
        assert name in oc.__all__
    for name in ("router", "ws_router", "broadcast_calendar_update",
                 "receive_calendar_push_webhook", "require_admin_or_503"):
        assert name in rc.__all__


def test_c2_router_identity_and_order_are_pinned() -> None:
    from archon.routers import operations_calendar as rc

    actual: list[tuple[str, str]] = []
    for route in rc.router.routes:
        for method in sorted(getattr(route, "methods", ()) or ()):
            actual.append((str(route.path), method))
    assert tuple(actual) == ROUTES
    assert [str(route.path) for route in rc.ws_router.routes] == [
        "/api/v1/calendar/ws"
    ]


def test_c3_sync_webhook_ui_separation() -> None:
    """Webhook-Router delegiert an Manager, Sync bleibt im Backend."""
    from archon.routers import operations_calendar as rc
    from backend import calendar_http_integrations as chi
    from backend import operations_calendar as oc

    webhook_src = (inspect.getsource(rc.receive_calendar_push_webhook)
                   + inspect.getsource(chi.receive_calendar_push_webhook))
    assert "handle_webhook_push" in webhook_src
    assert "broadcast_calendar_update" in webhook_src
    assert "validationToken" in webhook_src
    sync_src = inspect.getsource(oc.OperationsCalendarManager.sync_source)
    assert "chained_audit_log" not in sync_src  # Audit bleibt zentral im Hook
    assert "self._load_external_events" in sync_src


def test_c4_webhook_error_is_not_broadcast_even_after_split(monkeypatch: Any) -> None:
    """Monkeypatch auf die Fassade muss auch nach dem Umzug wirken."""
    from archon.routers import operations_calendar as rc

    broadcasts: list[tuple[str, Any]] = []
    monkeypatch.setattr(
        rc, "broadcast_calendar_update",
        lambda action, detail=None: broadcasts.append((action, detail)),
    )
    monkeypatch.setattr(
        rc.operations_calendar, "handle_webhook_push",
        lambda **_kw: {
            "matched": True,
            # Soll: backend/calendar_http_integrations.py:137-141 verlangt einen HMAC-Beweis.
            "authenticated": True,
            "status": "error",
            "failed_count": 1,
            "imported_count": 0,
        },
    )
    scope: dict[str, Any] = {"type": "http", "method": "POST", "path": "/webhooks/push",
                             "headers": [], "query_string": b"", "scheme": "http",
                             "server": ("test", 80), "client": ("test", 1)}
    request = Request(scope)
    resp = asyncio.run(rc.receive_calendar_push_webhook(request, validationToken=None))
    assert getattr(resp, "status_code", 200) == 502
    assert broadcasts == []


def test_c5_workflow_retention_constants_and_duplicate_guard_unchanged() -> None:
    """Nur lesend: 14 Tage / 5000 Zeilen und der Heute-Guard bleiben."""
    from backend import workflow_scheduler as ws

    assert ws._RETENTION_DAYS == 14
    assert ws._RETENTION_MAX_ROWS == 5000
    retention_src = inspect.getsource(ws._run_workflow_events_retention)
    assert "timedelta(days=_RETENTION_DAYS)" in retention_src
    assert "LIMIT ?" in retention_src and "_RETENTION_MAX_ROWS" in retention_src
    loop_src = inspect.getsource(ws.evaluate_due_schedules)
    assert "_calendar_event_already_handled" in loop_src
    assert "continue  # Heute schon behandelt" in loop_src


def test_c6_already_handled_event_writes_no_second_row() -> None:
    from backend.workflow_scheduler import _calendar_event_already_handled

    today_start = datetime.datetime.now(datetime.timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0
    ).isoformat()
    with sqlite3.connect(":memory:") as conn:
        conn.execute(
            "CREATE TABLE workflow_events (id TEXT, source TEXT, correlation_id TEXT,"
            " created_at TEXT, tenant_id TEXT DEFAULT 'default')"
        )
        corr = "cal-contract-dup"
        assert _calendar_event_already_handled(conn, corr, today_start, tenant_id="default") is False
        conn.execute(
            "INSERT INTO workflow_events VALUES (?, ?, ?, ?, ?)",
            ("w1", "calendar", corr, today_start, "default"),
        )
        assert _calendar_event_already_handled(conn, corr, today_start, tenant_id="default") is True
        assert conn.execute(
            "SELECT COUNT(*) FROM workflow_events WHERE source='calendar'"
        ).fetchone()[0] == 1


def test_c7_manager_crud_and_list_contract(tmp_path: Any) -> None:
    from backend.operations_calendar import OperationsCalendarManager

    cal = OperationsCalendarManager(
        data_dir=str(tmp_path), kanban_db_path=str(tmp_path / "kanban.db"),
        erp_db_path=str(tmp_path / "erp.db"),
    )
    ev = cal.create_event(
        {"title": "P3-B Vertrag", "date": "2026-11-28", "time": "10:00",
         "category": "appointment"},
        company_id="default",
    )
    assert ev["source"] == "custom"
    assert ev["company_id"] == "default"
    events = cal.list_events(start_date="2026-11-28", end_date="2026-11-28", source="custom")
    assert [e["id"] for e in events] == [ev["id"]]
    updated = cal.update_event(ev["id"], {"title": "P3-B Vertrag 2"}, company_id="default")
    assert updated is not None and updated["title"] == "P3-B Vertrag 2"
    assert cal.delete_event(ev["id"], company_id="default") is True
    assert cal.list_events(start_date="2026-11-28", end_date="2026-11-28", source="custom") == []
    assert json.loads((tmp_path / "calendar_events.json").read_text(encoding="utf-8")) == []
