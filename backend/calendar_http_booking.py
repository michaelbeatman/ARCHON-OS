"""
calendar_http_booking.py
========================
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
    Response,
)

_FACADE_MODULE = "archon.routers.operations_calendar"

from backend.calendar_models import (  # noqa: E402
    BookingTypeUpsertRequest,
    CalendarEventCreateRequest,  # noqa: F401
    CalendarEventPushRequest,  # noqa: F401
    CalendarEventUpdateRequest,  # noqa: F401
    CalendarRsvpRequest,  # noqa: F401
    CalendarSourceUpsertRequest,
    CalendarTextRequest,  # noqa: F401
    IcsTextRequest,
    OAuthConfigSaveRequest,  # noqa: F401
    PublicBookingRequest,
    ResourcesSaveRequest,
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


def list_booking_types():
    return {"status": "success", "types": operations_calendar.list_booking_types()}


def save_booking_type(request: Request, payload: BookingTypeUpsertRequest = Body(...)):
    require_admin_or_503(request)
    try:
        item = operations_calendar.upsert_booking_type(payload.model_dump(exclude_none=True))
        return {"status": "success", "type": item}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def delete_booking_type(request: Request, slug: str):
    require_admin_or_503(request)
    if not operations_calendar.delete_booking_type(slug):
        raise HTTPException(status_code=404, detail="Buchungstyp nicht gefunden.")
    return {"status": "success", "deleted_slug": slug}


def get_public_booking_slots(slug: str, duration_min: Optional[int] = Query(None, ge=15, le=240)):
    bt = operations_calendar.get_booking_type(slug)
    slots = operations_calendar.get_booking_slots_for_slug(slug, duration_min=duration_min)
    return {
        "status": "success",
        "slug": slug,
        "duration_min": duration_min or bt.get("duration_min", 30),
        "event_type": bt,
        "all_types": operations_calendar.list_booking_types(),
        "slots": slots,
    }


def submit_public_booking(slug: str, payload: PublicBookingRequest = Body(...)):
    try:
        ev = operations_calendar.book_public_slot(slug, payload.model_dump(exclude_none=True))
        broadcast_calendar_update("booking_created", {"id": ev.get("id"), "slug": slug})
        return {"status": "success", "event": ev}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def list_calendar_sources(request: Request):
    require_admin_or_503(request)
    _secret_keys = {"password", "access_token", "refresh_token", "client_secret", "token"}
    sources = [{k: v for k, v in s.items() if k not in _secret_keys} for s in operations_calendar.list_sources()]
    return {"status": "success", "sources": sources}


def save_calendar_source(request: Request, payload: CalendarSourceUpsertRequest = Body(...)):
    require_admin_or_503(request)
    try:
        src = operations_calendar.upsert_source(payload.model_dump(exclude_none=True))
        return {"status": "success", "source": src}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def delete_calendar_source(request: Request, src_id: str):
    require_admin_or_503(request)
    if not operations_calendar.delete_source(src_id):
        raise HTTPException(status_code=404, detail="Kalenderquelle nicht gefunden.")
    return {"status": "success", "deleted_id": src_id}


def sync_calendar_source(request: Request, src_id: str):
    require_admin_or_503(request)
    try:
        res = operations_calendar.sync_source(src_id)
        return {"status": "success", **res}
    except KeyError:
        raise HTTPException(status_code=404, detail="Kalenderquelle nicht gefunden.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Sync fehlgeschlagen: {exc}")


def import_ics_calendar(request: Request, payload: IcsTextRequest = Body(...), company_id: Optional[str] = Query(None)):
    require_admin_or_503(request)
    ics_text = str(payload.ics_text or "")
    if not ics_text.strip():
        raise HTTPException(status_code=400, detail="ics_text erforderlich")
    created = operations_calendar.import_ics_text(ics_text, company_id=company_id)
    return {"status": "success", "imported": len(created), "events": created}


def export_ics_calendar(company_id: Optional[str] = Query(None)):
    ics = operations_calendar.export_ics_text(company_id=company_id)
    return Response(content=ics, media_type="text/calendar", headers={"Content-Disposition": "attachment; filename=archon-calendar.ics"})


def find_calendar_focus_slots(duration_min: int = Query(90, ge=15, le=240), days_ahead: int = Query(5, ge=1, le=14)):
    return {"status": "success", "slots": operations_calendar.find_focus_slots(duration_min=duration_min, days_ahead=days_ahead)}


def get_calendar_resources():
    return {"status": "success", "resources": operations_calendar.list_resources()}


def save_calendar_resources(request: Request, payload: ResourcesSaveRequest = Body(...)):
    require_admin_or_503(request)
    items = payload.resources
    saved = operations_calendar.save_resources(items)
    return {"status": "success", "resources": saved}


def get_team_free_busy(
    date: str = Query(""),
    resources: str = Query(""),
    duration_min: int = Query(30, ge=15, le=240),
    company_id: Optional[str] = Query(None),
):
    res_list = [r.strip() for r in resources.split(",") if r.strip()]
    data = operations_calendar.find_team_availability(res_list, date_str=date, duration_min=duration_min, company_id=company_id)
    return {"status": "success", **data}


def check_resource_conflict_endpoint(
    resource: str = Query(""),
    date: str = Query(""),
    start: str = Query(""),
    end: str = Query(""),
    exclude_id: str = Query(""),
    company_id: Optional[str] = Query(None),
):
    if resource:
        conflicts = operations_calendar.check_resource_conflict(
            resource=resource, date_str=date, start_str=start, end_str=end, exclude_id=exclude_id, company_id=company_id
        )
    else:
        conflicts = operations_calendar.find_overlaps(start, end, exclude_id=exclude_id, company_id=company_id)
    return {"status": "success", "has_conflict": bool(conflicts), "conflicts": conflicts}
