"""
calendar_http_events.py
=======================
P3-B: HTTP-Domänenlogik aus archon/routers/operations_calendar.py.
Die Fassaden-Globals bleiben über _FacadeRef patchbar.
"""

from __future__ import annotations

import asyncio  # noqa: F401
import html  # noqa: F401
import json  # noqa: F401
import sys
from typing import Annotated, Any, Dict, List, Optional, Set, Union  # noqa: F401

from fastapi import APIRouter, Body, HTTPException, Query, Request  # noqa: F401
from fastapi.responses import (
    HTMLResponse,  # noqa: F401
    JSONResponse,  # noqa: F401
    PlainTextResponse,  # noqa: F401
    RedirectResponse,  # noqa: F401
    Response,  # noqa: F401
)

_FACADE_MODULE = "archon.routers.operations_calendar"

from backend.calendar_models import (  # noqa: E402
    BookingTypeUpsertRequest,  # noqa: F401
    CalendarEventCreateRequest,
    CalendarEventPushRequest,
    CalendarEventUpdateRequest,
    CalendarRsvpRequest,
    CalendarSourceUpsertRequest,  # noqa: F401
    CalendarTextRequest,
    IcsTextRequest,  # noqa: F401
    OAuthConfigSaveRequest,  # noqa: F401
    PublicBookingRequest,  # noqa: F401
    ResourcesSaveRequest,  # noqa: F401
    WebhookWatchRequest,  # noqa: F401
)


class _FacadeRef:
    """P3-B: greift den Fassaden-Global zur Laufzeit ab (Monkeypatch-Punkte bleiben)."""

    def __init__(self, name: str) -> None:
        self._name = name

    def __getattr__(self, attr: str) -> Any:
        return getattr(getattr(sys.modules[_FACADE_MODULE], self._name), attr)

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        return getattr(sys.modules[_FACADE_MODULE], self._name)(*args, **kwargs)


operations_calendar = _FacadeRef("operations_calendar")
broadcast_calendar_update = _FacadeRef("broadcast_calendar_update")
require_admin_or_503 = _FacadeRef("require_admin_or_503")


def list_calendar_events(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    source: str = Query("all"),
    company_id: Optional[str] = Query(None),
    holiday_state: str = Query("BY"),
):
    events = operations_calendar.list_events(
        start_date=start_date, end_date=end_date, source=source, company_id=company_id, holiday_state=holiday_state
    )
    return {"status": "success", "count": len(events), "events": events}


def create_calendar_event(request: Request, payload: CalendarEventCreateRequest = Body(...), company_id: Optional[str] = Query(None)):
    require_admin_or_503(request)
    try:
        ev = operations_calendar.create_event(payload.model_dump(exclude_none=True), company_id=company_id)
        broadcast_calendar_update("created", {"id": ev.get("id")})
        return {"status": "success", "event": ev}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def update_calendar_event(request: Request, event_id: str, payload: CalendarEventUpdateRequest = Body(...), company_id: Optional[str] = Query(None)):
    require_admin_or_503(request)
    ev = operations_calendar.update_event(event_id, payload.model_dump(exclude_none=True), company_id=company_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Kalendereintrag nicht gefunden.")
    broadcast_calendar_update("updated", {"id": event_id})
    return {"status": "success", "event": ev}


def delete_calendar_event(
    request: Request,
    event_id: str,
    company_id: Optional[str] = Query(None),
    occurrence_date: Optional[str] = Query(None),
):
    require_admin_or_503(request)
    deleted = operations_calendar.delete_event(event_id, company_id=company_id, occurrence_date=occurrence_date)
    if not deleted:
        raise HTTPException(status_code=404, detail="Kalendereintrag nicht gefunden.")
    broadcast_calendar_update("deleted", {"id": event_id})
    return {"status": "success", "deleted_id": event_id}


def send_calendar_invites(request: Request, event_id: str, company_id: Optional[str] = Query(None)):
    require_admin_or_503(request)
    try:
        res = operations_calendar.send_invites(event_id, company_id=company_id)
        return {"status": "success", **res}
    except KeyError:
        raise HTTPException(status_code=404, detail="Kalendereintrag nicht gefunden.")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def update_calendar_rsvp(request: Request, event_id: str, payload: CalendarRsvpRequest = Body(...)):
    require_admin_or_503(request)
    try:
        res = operations_calendar.update_rsvp(event_id, email=str(payload.email or ""), status=str(payload.status or "pending"))
        return {"status": "success", **res}
    except KeyError:
        raise HTTPException(status_code=404, detail="Kalendereintrag nicht gefunden.")


def push_calendar_event(request: Request, event_id: str, payload: CalendarEventPushRequest = Body(...)):
    require_admin_or_503(request)
    ev = next((e for e in operations_calendar.list_events(source="custom") if e.get("id") == event_id), None)
    if not ev:
        raise HTTPException(status_code=404, detail="Kalendereintrag nicht gefunden.")
    try:
        res = operations_calendar.push_event_to_source(str(payload.source_id or ""), ev)
        return {"status": "success", **res}
    except KeyError:
        raise HTTPException(status_code=404, detail="Kalenderquelle nicht gefunden.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc))


def quick_add_calendar_event(request: Request, payload: CalendarTextRequest = Body(...), company_id: Optional[str] = Query(None)):
    require_admin_or_503(request)
    try:
        if payload.preview:
            draft = operations_calendar.parse_quick_add(str(payload.text or ""))
            return {"status": "success", "event": draft, "conflicts": operations_calendar.find_overlaps(draft["start"], draft["end"], company_id=company_id)}
        ev = operations_calendar.parse_and_create_quick_add(str(payload.text or ""), company_id=company_id)
        broadcast_calendar_update("quick_add", {"id": ev.get("id")})
        return {"status": "success", "event": ev}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def run_calendar_nl_query(request: Request, payload: CalendarTextRequest = Body(...), company_id: Optional[str] = Query(None)):
    require_admin_or_503(request)
    try:
        answer = operations_calendar.handle_calendar_nl_query(str(payload.text or ""), company_id=company_id)
        return {"status": "success", "answer": answer}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def trigger_calendar_maintenance(request: Request):
    require_admin_or_503(request)
    return {"status": "success", **operations_calendar.run_maintenance_cycle()}
