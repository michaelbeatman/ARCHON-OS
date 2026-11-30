"""
calendar_http_integrations.py
=============================
P3-B: HTTP-Domänenlogik aus archon/routers/operations_calendar.py.
Die Fassaden-Globals bleiben über _FacadeRef patchbar.
"""

from __future__ import annotations

import asyncio
import html
import json
import sys
from typing import Annotated, Any, Dict, List, Optional, Set, Union  # noqa: F401

from fastapi import APIRouter, Body, HTTPException, Query, Request  # noqa: F401
from fastapi.responses import (
    HTMLResponse,
    JSONResponse,
    PlainTextResponse,
    RedirectResponse,
    Response,  # noqa: F401
)

_FACADE_MODULE = "archon.routers.operations_calendar"

from backend.calendar_models import (  # noqa: E402
    BookingTypeUpsertRequest,  # noqa: F401
    CalendarEventCreateRequest,  # noqa: F401
    CalendarEventPushRequest,  # noqa: F401
    CalendarEventUpdateRequest,  # noqa: F401
    CalendarRsvpRequest,  # noqa: F401
    CalendarSourceUpsertRequest,  # noqa: F401
    CalendarTextRequest,  # noqa: F401
    IcsTextRequest,
    OAuthConfigSaveRequest,
    PublicBookingRequest,  # noqa: F401
    ResourcesSaveRequest,  # noqa: F401
    WebhookWatchRequest,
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


def get_calendar_oauth_config(request: Request):
    require_admin_or_503(request)
    return {"status": "success", "config": operations_calendar.get_oauth_config(mask_secret=True)}


def save_calendar_oauth_config(request: Request, payload: OAuthConfigSaveRequest = Body(...)):
    require_admin_or_503(request)
    cfg = operations_calendar.save_oauth_config(payload.model_dump(exclude_none=True))
    return {"status": "success", "config": cfg}


def start_calendar_oauth(request: Request, provider: str, source_name: str = Query("")):
    require_admin_or_503(request)
    base = str(request.base_url).rstrip("/")
    prov = "google" if "google" in provider else "outlook"
    redirect_uri = f"{base}/api/v1/calendar/oauth/{prov}/callback"
    try:
        url = operations_calendar.build_oauth_authorize_url(prov, redirect_uri=redirect_uri, source_name=source_name)
        return RedirectResponse(url=url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def calendar_oauth_callback(provider: str, code: str = Query(""), state: str = Query(""), error: str = Query("")):
    if error:
        return HTMLResponse(f"<h3>OAuth Fehler: {html.escape(str(error))}</h3>", status_code=400)
    try:
        src = operations_calendar.complete_oauth_callback(code=code, state=state)
        safe_name = html.escape(str(src.get("name") or ""))
        safe_payload = json.dumps({"type": "archon_cal_oauth_done", "source_id": str(src.get("id") or "")})
        return HTMLResponse(
            f"""<!doctype html><html><body style="font-family:sans-serif;padding:24px;background:#0f172a;color:#e2e8f0;">
            <h3>Kalender verbunden: {safe_name}</h3>
            <p>Du kannst dieses Fenster jetzt schliessen.</p>
            <script>
              if (window.opener) window.opener.postMessage({safe_payload}, window.location.origin);
              setTimeout(() => window.close(), 1200);
            </script></body></html>"""
        )
    except Exception as exc:
        return HTMLResponse(f"<h3>OAuth Callback fehlgeschlagen: {html.escape(str(exc))}</h3>", status_code=400)


def register_calendar_webhook_watch(request: Request, src_id: str, payload: Optional[WebhookWatchRequest] = Body(default=None)):
    require_admin_or_503(request)
    base = str(request.base_url).rstrip("/")
    webhook_url = str((payload.webhook_url if payload else None) or f"{base}/api/v1/calendar/webhooks/push")
    try:
        res = operations_calendar.register_webhook_watch(src_id, webhook_url=webhook_url)
        return {"status": "success", **res}
    except KeyError:
        raise HTTPException(status_code=404, detail="Kalenderquelle nicht gefunden.")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


async def receive_calendar_push_webhook(request: Request, validationToken: Optional[str] = Query(None)):
    if validationToken:
        return PlainTextResponse(content=validationToken, status_code=200)
    # Google: watch_id in X-Goog-Channel-ID, clientState in X-Goog-Channel-Token.
    channel_id = str(request.headers.get("X-Goog-Channel-ID") or "")
    client_state = str(request.headers.get("X-Goog-Channel-Token") or "")
    if not client_state:
        # Microsoft Graph sendet den clientState im Body der Notification.
        try:
            raw = await request.body()
            payload = json.loads(raw.decode("utf-8")) if raw else {}
            if isinstance(payload, dict):
                client_state = str(payload.get("clientState") or "")
        except Exception:
            client_state = ""
    res = await asyncio.to_thread(
        operations_calendar.handle_webhook_push,
        channel_id=channel_id,
        client_state=client_state,
    )
    # H22: ein Kanal-Match allein ist kein Authentifizierungsbeweis.
    # `handle_webhook_push` liefert `authenticated` aus dem HMAC-Vergleich
    # von watch_id UND clientState; ohneTrue bleibt es hart 401.
    if not res.get("matched") or res.get("authenticated") is not True:
        raise HTTPException(status_code=401, detail="Unbekannter Webhook-Kanal")
    # D12/105: "webhook_synced" nur broadcasten, wenn tatsächlich etwas
    # importiert wurde. Ein Sync-Fehler ist kein Erfolgs-Event.
    status = str(res.get("status") or "success")
    imported_count = int(res.get("imported_count", 0) or 0)
    if imported_count > 0:
        broadcast_calendar_update("webhook_synced", res)
    if status == "error":
        return JSONResponse(status_code=502, content={"status": status, **res})
    if status == "partial_failure":
        return JSONResponse(status_code=207, content={"status": status, **res})
    return {"status": "success", **res}


def ingest_rsvp_ics_reply(request: Request, payload: IcsTextRequest = Body(...)):
    require_admin_or_503(request)
    updates = operations_calendar.process_rsvp_ics_text(str(payload.ics_text or ""))
    return {"status": "success", "updated": updates}


def poll_imap_rsvp(request: Request):
    require_admin_or_503(request)
    res = operations_calendar.poll_imap_rsvp_replies()
    return {"status": "success", **res}
