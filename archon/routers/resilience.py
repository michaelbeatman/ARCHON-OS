"""Router fuer Resilienz: Snapshots, Audit-Log, Fleet-Healing, Notifications, Traces & Self-Healing."""
from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503

logger = logging.getLogger("archon.routers.resilience")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["resilience"])


class _ResilienceRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")


class NotificationDispatchRequest(_ResilienceRequest):
    title: str = "System-Benachrichtigung"
    message: str = ""
    severity: str = "INFO"
    category: str = "system"


class TraceForkRequest(_ResilienceRequest):
    from_step: int = 1
    new_prompt: Optional[str] = None
    new_model: Optional[str] = None


class TraceRollbackRequest(_ResilienceRequest):
    to_step: int = 0


def _as_payload(value) -> Dict[str, Any]:
    return value.model_dump() if hasattr(value, "model_dump") else dict(value)


def _require_admin(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


def _require_admin_or_503(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


# --- SNAPSHOTS ---


@router.get("/api/snapshots")
def api_list_snapshots(limit: int = 50):
    from backend.snapshot_manager import snapshot_manager

    return {"status": "success", "snapshots": snapshot_manager.list_snapshots(limit=limit)}


@router.post("/api/snapshots/{snapshot_id}/restore")
def api_restore_snapshot(request: Request, snapshot_id: str):
    _require_admin(request)
    from backend.snapshot_manager import snapshot_manager

    return snapshot_manager.restore_snapshot(snapshot_id)


# --- AUDIT LOG ---


@router.get("/api/audit/logs")
def api_list_audit_logs(request: Request, limit: int = 50):
    _require_admin(request)  # Audit-Logs enthalten alle Mandanten + Payload-Daten
    from backend.audit_log import chained_audit_log
    from backend.tenant_context import tenant_context

    tid = tenant_context.get_active_tenant_id()
    result = chained_audit_log.list_events(limit=limit, company_id=tid)
    return {"status": "success", "logs": result.get("events", result) if isinstance(result, dict) else result}


@router.get("/api/audit/verify")
def api_verify_audit_log(request: Request):
    _require_admin(request)
    from backend.audit_log import chained_audit_log

    result = chained_audit_log.verify_integrity()
    # D05/M: statusabhängiger HTTP-Code + reason/corrupted_id an der Wurzel.
    valid = result.get("valid") is True
    body: Dict[str, Any] = dict(result)
    body["valid"] = valid
    body["status"] = "success" if valid else "error"
    if not valid:
        return JSONResponse(
            status_code=409,
            content=body,
            headers={"X-Archon-Audit-Status": "error"},
        )
    return body


# --- FLEET SELF-HEALING ---


@router.post("/api/fleet/heal/{service_name}")
def api_heal_service(request: Request, service_name: str):
    _require_admin(request)
    from backend.fleet_self_healing import restart_service_container

    return restart_service_container(service_name)


@router.get("/api/fleet/health-check")
def api_fleet_health_check(request: Request):
    require_admin_or_503(request)  # RBAC: Audit v3 Befund 2.2
    from backend.fleet_self_healing import check_fleet_and_heal

    return check_fleet_and_heal()


# --- NOTIFICATION HUB ---


@router.post("/api/notifications/dispatch")
def api_dispatch_notification(request: Request, payload: NotificationDispatchRequest = Body(...)):
    _require_admin_or_503(request)
    payload = _as_payload(payload)  # type: ignore[assignment]
    from backend.notification_hub import notification_hub

    return notification_hub.dispatch_notification(
        title=payload.get("title", "System-Benachrichtigung"),  # type: ignore[attr-defined]
        message=payload.get("message", ""),  # type: ignore[attr-defined]
        severity=payload.get("severity", "INFO"),  # type: ignore[attr-defined]
        category=payload.get("category", "system"),  # type: ignore[attr-defined]
    )


@router.get("/api/notifications/recent")
def api_list_recent_notifications(limit: int = 50):
    from backend.notification_hub import notification_hub

    # WELLE-21: limit ohne Obergrenze/-untergrenze — -1 bzw. 2**31-1 gaben die
    # volle Tabelle zurueck (und wachsen mit ihr). Clamp statt Query(ge/le),
    # damit direkte Aufrufe der Funktion (Tests, interne Nutzung) int bleiben.
    safe_limit = max(1, min(int(limit), 500))
    return {"status": "success", "notifications": notification_hub.list_recent(limit=safe_limit)}


# --- TIME-TRAVEL DEBUGGER & TRACES ---


@router.get("/api/traces/{task_id}")
def api_get_task_trace(task_id: str):
    from backend.time_travel_debugger import time_travel_debugger

    rows = time_travel_debugger.get_task_trace(task_id)
    if not rows:
        # WELLE-19: Unbekannte Task-ID ist ein 404, kein "success" mit leerer
        # Trace — sonst liest jeder Konsument einen Fehlschlag als Erfolg.
        raise HTTPException(
            status_code=404,
            detail={"code": "trace_not_found", "task_id": task_id},
        )
    return {"status": "success", "task_id": task_id, "trace": rows}


@router.post("/api/traces/{task_id}/fork")
def api_fork_task_trace(request: Request, task_id: str, payload: TraceForkRequest = Body(...)):
    _require_admin_or_503(request)
    payload = _as_payload(payload)  # type: ignore[assignment]
    from backend.time_travel_debugger import time_travel_debugger

    return time_travel_debugger.fork_execution(
        task_id=task_id,
        from_step=int(payload.get("from_step", 1)),  # type: ignore[attr-defined]
        new_prompt=payload.get("new_prompt"),  # type: ignore[attr-defined]
        new_model=payload.get("new_model"),  # type: ignore[attr-defined]
    )


@router.post("/api/traces/{task_id}/rollback")
def api_rollback_task_trace(request: Request, task_id: str, payload: TraceRollbackRequest = Body(...)):
    _require_admin_or_503(request)
    payload = _as_payload(payload)  # type: ignore[assignment]
    from backend.time_travel_debugger import time_travel_debugger

    return time_travel_debugger.rollback_to_step(
        task_id=task_id,
        to_step=int(payload.get("to_step", 0)),  # type: ignore[attr-defined]
    )


# --- TASK SELF-HEALING ---


@router.get("/api/healing/logs")
def api_get_healing_logs(limit: int = 25):
    from backend.task_self_healer import task_self_healer

    return {"status": "success", "logs": task_self_healer.get_healing_logs(limit=limit)}
