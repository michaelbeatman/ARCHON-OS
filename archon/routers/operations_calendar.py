"""
archon/routers/operations_calendar.py
=====================================
M25 — Operativer Operations-Kalender Endpunkte.
"""

from __future__ import annotations

import logging

_archon_exc_logger = logging.getLogger("operations_calendar")

import asyncio  # noqa: E402
import html  # noqa: E402
import json  # noqa: E402
from typing import Annotated, Any, Dict, List, Optional, Set, Union  # noqa: E402

from fastapi import (  # noqa: E402
    APIRouter,
    Body,
    Depends,
    HTTPException,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import (  # noqa: E402
    HTMLResponse,
    JSONResponse,
    PlainTextResponse,
    RedirectResponse,
    Response,
)
from pydantic import BaseModel, ConfigDict, Field  # noqa: E402

from archon.routers._rbac import forbid_viewer_writes, require_admin_or_503  # noqa: E402
from backend.operations_calendar import operations_calendar  # noqa: E402

router = APIRouter(
    prefix="/api/v1/calendar",
    tags=["Operations Calendar (M25)"],
    dependencies=[Depends(forbid_viewer_writes)],
)

ws_router = APIRouter(tags=["Operations Calendar WS"])
_ws_clients: Set[WebSocket] = set()
_ws_loop: Optional[asyncio.AbstractEventLoop] = None


# ---------------------------------------------------------------------------
# Pydantic-v2 Request-Modelle (Etappe 6)
# Frontend-Feldnamen bleiben unverändert; unbekannte Felder werden ignoriert.
# ---------------------------------------------------------------------------
from backend import calendar_http_booking, calendar_http_events, calendar_http_integrations  # noqa: E402
from backend.calendar_models import (  # noqa: E402
    BookingTypeUpsertRequest,
    CalendarEventCreateRequest,
    CalendarEventPushRequest,
    CalendarEventUpdateRequest,
    CalendarRsvpRequest,
    CalendarSourceUpsertRequest,
    CalendarTextRequest,
    IcsTextRequest,
    OAuthClientConfig,
    OAuthConfigSaveRequest,
    PublicBookingRequest,
    ResourcesSaveRequest,
    WebhookWatchRequest,
    _CalendarEventBase,
)

__all__ = [
    "Annotated", "Any", "Dict", "List", "Optional", "Set", "Union",
    "APIRouter", "Body", "Depends", "HTTPException", "Query", "Request",
    "WebSocket", "WebSocketDisconnect", "HTMLResponse", "JSONResponse",
    "PlainTextResponse", "RedirectResponse", "Response", "BaseModel",
    "ConfigDict", "Field", "asyncio", "html", "json", "logging",
    "forbid_viewer_writes", "require_admin_or_503",
    "_CalendarEventBase",
    "CalendarEventCreateRequest",
    "CalendarEventUpdateRequest",
    "CalendarRsvpRequest",
    "CalendarEventPushRequest",
    "BookingTypeUpsertRequest",
    "PublicBookingRequest",
    "CalendarSourceUpsertRequest",
    "IcsTextRequest",
    "ResourcesSaveRequest",
    "CalendarTextRequest",
    "OAuthClientConfig",
    "OAuthConfigSaveRequest",
    "WebhookWatchRequest",
    "router",
    "ws_router",
    "_archon_exc_logger",
    "_ws_clients",
    "_ws_loop",
    "broadcast_calendar_update",
    "calendar_ws_endpoint",
    "operations_calendar",
    "list_calendar_events",
    "create_calendar_event",
    "update_calendar_event",
    "delete_calendar_event",
    "send_calendar_invites",
    "update_calendar_rsvp",
    "push_calendar_event",
    "list_booking_types",
    "save_booking_type",
    "delete_booking_type",
    "get_public_booking_slots",
    "submit_public_booking",
    "list_calendar_sources",
    "save_calendar_source",
    "delete_calendar_source",
    "sync_calendar_source",
    "import_ics_calendar",
    "export_ics_calendar",
    "find_calendar_focus_slots",
    "get_calendar_resources",
    "save_calendar_resources",
    "get_team_free_busy",
    "quick_add_calendar_event",
    "get_calendar_oauth_config",
    "save_calendar_oauth_config",
    "start_calendar_oauth",
    "calendar_oauth_callback",
    "check_resource_conflict_endpoint",
    "register_calendar_webhook_watch",
    "receive_calendar_push_webhook",
    "ingest_rsvp_ics_reply",
    "poll_imap_rsvp",
    "run_calendar_nl_query",
    "trigger_calendar_maintenance",
]

def broadcast_calendar_update(action: str, detail: Optional[Dict[str, Any]] = None) -> None:
    if not _ws_clients:
        return
    msg = json.dumps({"type": "calendar_changed", "action": action, "detail": detail or {}})
    async def _send_all():
        dead = []
        for ws in list(_ws_clients):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            _ws_clients.discard(ws)
    try:
        from archon.core.task_registry import spawn

        asyncio.get_running_loop()
        spawn(_send_all(), name="calendar_ws_broadcast")
    except RuntimeError:
        if _ws_loop and _ws_loop.is_running():
            asyncio.run_coroutine_threadsafe(_send_all(), _ws_loop)


@ws_router.websocket("/api/v1/calendar/ws")
async def calendar_ws_endpoint(websocket: WebSocket):
    global _ws_loop
    try:
        _ws_loop = asyncio.get_running_loop()
    except RuntimeError:
        pass
    # Auth-Gate: Bei aktivem Multi-User-Auth muessen gueltige Session/Bearer-Token vorliegen
    try:
        from backend.auth_service import auth_service
        if auth_service.is_auth_enabled():
            tok = websocket.cookies.get("archon_session") or ""
            if not tok:
                auth_hdr = websocket.headers.get("authorization") or ""
                if auth_hdr.lower().startswith("bearer "):
                    tok = auth_hdr[7:].strip()
            user = (await asyncio.to_thread(auth_service.verify_session, tok)) if tok else None
            if not user or user.get("role") == "anonymous":
                await websocket.close(code=1008)
                return
    except Exception as _exc:
        _archon_exc_logger.warning("[operations_calendar] WS-Auth-Pruefung fehlgeschlagen: %s", _exc)
        await websocket.close(code=1008)
        return

    await websocket.accept()
    _ws_clients.add(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        _ws_clients.discard(websocket)
    except Exception:
        _ws_clients.discard(websocket)



@router.get("/events")
def list_calendar_events(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    source: str = Query("all"),
    company_id: Optional[str] = Query(None),
    holiday_state: str = Query("BY"),
):
    return calendar_http_events.list_calendar_events(start_date=start_date, end_date=end_date, source=source, company_id=company_id, holiday_state=holiday_state)


@router.post("/events")
def create_calendar_event(request: Request, payload: CalendarEventCreateRequest = Body(...), company_id: Optional[str] = Query(None)):
    return calendar_http_events.create_calendar_event(request=request, payload=payload, company_id=company_id)


@router.patch("/events/{event_id}")
def update_calendar_event(request: Request, event_id: str, payload: CalendarEventUpdateRequest = Body(...), company_id: Optional[str] = Query(None)):
    return calendar_http_events.update_calendar_event(request=request, event_id=event_id, payload=payload, company_id=company_id)


@router.delete("/events/{event_id}")
def delete_calendar_event(
    request: Request,
    event_id: str,
    company_id: Optional[str] = Query(None),
    occurrence_date: Optional[str] = Query(None),
):
    return calendar_http_events.delete_calendar_event(request=request, event_id=event_id, company_id=company_id, occurrence_date=occurrence_date)


@router.post("/events/{event_id}/invite")
def send_calendar_invites(request: Request, event_id: str, company_id: Optional[str] = Query(None)):
    return calendar_http_events.send_calendar_invites(request=request, event_id=event_id, company_id=company_id)


@router.post("/events/{event_id}/rsvp")
def update_calendar_rsvp(request: Request, event_id: str, payload: CalendarRsvpRequest = Body(...)):
    return calendar_http_events.update_calendar_rsvp(request=request, event_id=event_id, payload=payload)


@router.post("/events/{event_id}/push")
def push_calendar_event(request: Request, event_id: str, payload: CalendarEventPushRequest = Body(...)):
    return calendar_http_events.push_calendar_event(request=request, event_id=event_id, payload=payload)


@router.get("/booking-types")
def list_booking_types():
    return calendar_http_booking.list_booking_types()


@router.post("/booking-types")
def save_booking_type(request: Request, payload: BookingTypeUpsertRequest = Body(...)):
    return calendar_http_booking.save_booking_type(request=request, payload=payload)


@router.delete("/booking-types/{slug}")
def delete_booking_type(request: Request, slug: str):
    return calendar_http_booking.delete_booking_type(request=request, slug=slug)


@router.get("/booking/{slug}")
def get_public_booking_slots(slug: str, duration_min: Optional[int] = Query(None, ge=15, le=240)):
    return calendar_http_booking.get_public_booking_slots(slug=slug, duration_min=duration_min)


@router.post("/booking/{slug}")
def submit_public_booking(slug: str, payload: PublicBookingRequest = Body(...)):
    return calendar_http_booking.submit_public_booking(slug=slug, payload=payload)


@router.get("/sources")
def list_calendar_sources(request: Request):
    return calendar_http_booking.list_calendar_sources(request=request)


@router.post("/sources")
def save_calendar_source(request: Request, payload: CalendarSourceUpsertRequest = Body(...)):
    return calendar_http_booking.save_calendar_source(request=request, payload=payload)


@router.delete("/sources/{src_id}")
def delete_calendar_source(request: Request, src_id: str):
    return calendar_http_booking.delete_calendar_source(request=request, src_id=src_id)


@router.post("/sources/{src_id}/sync")
def sync_calendar_source(request: Request, src_id: str):
    return calendar_http_booking.sync_calendar_source(request=request, src_id=src_id)


@router.post("/import-ics")
def import_ics_calendar(request: Request, payload: IcsTextRequest = Body(...), company_id: Optional[str] = Query(None)):
    return calendar_http_booking.import_ics_calendar(request=request, payload=payload, company_id=company_id)


@router.get("/export.ics")
def export_ics_calendar(company_id: Optional[str] = Query(None)):
    return calendar_http_booking.export_ics_calendar(company_id=company_id)


@router.get("/focus-slots")
def find_calendar_focus_slots(duration_min: int = Query(90, ge=15, le=240), days_ahead: int = Query(5, ge=1, le=14)):
    return calendar_http_booking.find_calendar_focus_slots(duration_min=duration_min, days_ahead=days_ahead)


@router.get("/resources")
def get_calendar_resources():
    return calendar_http_booking.get_calendar_resources()


@router.post("/resources")
def save_calendar_resources(request: Request, payload: ResourcesSaveRequest = Body(...)):
    return calendar_http_booking.save_calendar_resources(request=request, payload=payload)


@router.get("/free-busy")
def get_team_free_busy(
    date: str = Query(""),
    resources: str = Query(""),
    duration_min: int = Query(30, ge=15, le=240),
    company_id: Optional[str] = Query(None),
):
    return calendar_http_booking.get_team_free_busy(date=date, resources=resources, duration_min=duration_min, company_id=company_id)


@router.post("/quick-add")
def quick_add_calendar_event(request: Request, payload: CalendarTextRequest = Body(...), company_id: Optional[str] = Query(None)):
    return calendar_http_events.quick_add_calendar_event(request=request, payload=payload, company_id=company_id)


@router.get("/oauth/config")
def get_calendar_oauth_config(request: Request):
    return calendar_http_integrations.get_calendar_oauth_config(request=request)


@router.post("/oauth/config")
def save_calendar_oauth_config(request: Request, payload: OAuthConfigSaveRequest = Body(...)):
    return calendar_http_integrations.save_calendar_oauth_config(request=request, payload=payload)


@router.get("/oauth/{provider}/start")
def start_calendar_oauth(request: Request, provider: str, source_name: str = Query("")):
    return calendar_http_integrations.start_calendar_oauth(request=request, provider=provider, source_name=source_name)


@router.get("/oauth/{provider}/callback")
def calendar_oauth_callback(provider: str, code: str = Query(""), state: str = Query(""), error: str = Query("")):
    return calendar_http_integrations.calendar_oauth_callback(provider=provider, code=code, state=state, error=error)


@router.get("/check-conflict")
def check_resource_conflict_endpoint(
    resource: str = Query(""),
    date: str = Query(""),
    start: str = Query(""),
    end: str = Query(""),
    exclude_id: str = Query(""),
    company_id: Optional[str] = Query(None),
):
    return calendar_http_booking.check_resource_conflict_endpoint(resource=resource, date=date, start=start, end=end, exclude_id=exclude_id, company_id=company_id)


@router.post("/sources/{src_id}/watch")
def register_calendar_webhook_watch(request: Request, src_id: str, payload: Optional[WebhookWatchRequest] = Body(default=None)):
    return calendar_http_integrations.register_calendar_webhook_watch(request=request, src_id=src_id, payload=payload)


@router.api_route("/webhooks/push", methods=["GET", "POST"])
async def receive_calendar_push_webhook(request: Request, validationToken: Optional[str] = Query(None)):
    return await calendar_http_integrations.receive_calendar_push_webhook(request=request, validationToken=validationToken)


@router.post("/rsvp/ingest-ics")
def ingest_rsvp_ics_reply(request: Request, payload: IcsTextRequest = Body(...)):
    return calendar_http_integrations.ingest_rsvp_ics_reply(request=request, payload=payload)


@router.post("/rsvp/poll-imap")
def poll_imap_rsvp(request: Request):
    return calendar_http_integrations.poll_imap_rsvp(request=request)


@router.post("/nl-query")
def run_calendar_nl_query(request: Request, payload: CalendarTextRequest = Body(...), company_id: Optional[str] = Query(None)):
    return calendar_http_events.run_calendar_nl_query(request=request, payload=payload, company_id=company_id)


@router.post("/maintenance/run")
def trigger_calendar_maintenance(request: Request):
    return calendar_http_events.trigger_calendar_maintenance(request=request)


operations_calendar.start_background_maintenance(interval_sec=900)
