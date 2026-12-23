"""Einstellungen fuer Lebenszeichen und Alertmanager (Settings > Container)."""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from archon.routers._rbac import forbid_viewer_writes, require_admin_or_503
from archon.services.health_probes import alertmanager_noop_status
from backend import dead_man_switch, fleet_self_healing

logger = logging.getLogger("archon.routers.monitoring_settings")

router = APIRouter(
    prefix="/api/v1/settings/monitoring",
    dependencies=[Depends(forbid_viewer_writes)],
    tags=["settings"],
)


class HeartbeatInput(BaseModel):
    enabled: bool
    url: Optional[str] = None


def _snapshot() -> Dict[str, Any]:
    return {
        "heartbeat": fleet_self_healing.heartbeat_settings(),
        "alertmanager": {
            "reachable": dead_man_switch.alertmanager_reachable(),
            "telegram_configured": not alertmanager_noop_status()["noop"],
        },
    }


@router.get("")
def get_monitoring() -> Dict[str, Any]:
    return _snapshot()


@router.post("")
def save_monitoring(request: Request, payload: HeartbeatInput) -> Dict[str, Any]:
    require_admin_or_503(request)
    try:
        dead_man_switch.save(payload.enabled, payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except OSError as exc:
        logger.error("[Monitoring] Speichern fehlgeschlagen: %s", exc)
        raise HTTPException(status_code=500, detail="Die Einstellung konnte nicht gespeichert werden.") from exc
    fleet_self_healing.reset_heartbeat_state()
    return _snapshot()


@router.post("/test-heartbeat")
def test_heartbeat(request: Request) -> Dict[str, Any]:
    require_admin_or_503(request)
    if not fleet_self_healing.configured_heartbeat_url():
        raise HTTPException(status_code=400, detail="Es ist noch keine Adresse gespeichert.")
    if not fleet_self_healing.send_test_heartbeat():
        return {"ok": False, "detail": "Der Empfänger hat das Lebenszeichen nicht bestätigt."}
    return {"ok": True, "detail": "Der Empfänger hat das Lebenszeichen bestätigt."}


@router.post("/test-alert")
def test_alert(request: Request) -> Dict[str, Any]:
    require_admin_or_503(request)
    if alertmanager_noop_status()["noop"]:
        return {"ok": False, "detail": "Telegram ist nicht eingerichtet, der Alarm käme nirgends an."}
    try:
        dead_man_switch.send_test_alert()
    except Exception as exc:
        logger.warning("[Monitoring] Testalarm fehlgeschlagen: %s", type(exc).__name__)
        return {"ok": False, "detail": "Der Alertmanager ist nicht erreichbar."}
    return {"ok": True, "detail": "Der Alertmanager hat den Testalarm angenommen. Er kommt per Telegram."}
