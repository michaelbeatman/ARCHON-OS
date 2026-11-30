"""Router /api/context-packages — wiederverwendbare Kontext-Pakete fuer Workflow-Stationen."""
from __future__ import annotations

import json
import os
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, File, Form, HTTPException, Request, UploadFile

from archon.routers._rbac import require_admin_or_503

router = APIRouter()


def _verified_context_identity(
    request: Request, scope: Optional[str] = None
) -> tuple[str, Optional[str]]:
    """M6b: Identitaet NUR aus der verifizierten Session, nie aus Query/Body.

    ``require_session_actor`` liefert 401/403/503, wenn keine verifizierte
    Identitaet vorliegt — damit bleibt der Default-Deny des Backends fuer
    ``private``/``shared`` erhalten. Der Scope wirkt als Sichtbarkeitsfilter;
    ungueltige Werte werden vor dem Backend-Aufruf abgelehnt.
    """
    from archon.routers import _rbac
    from backend.context_packages import VALID_SCOPES

    agent_id = _rbac.require_session_actor(request)
    clean_scope = str(scope or "").strip().lower()
    if clean_scope and clean_scope not in VALID_SCOPES:
        raise HTTPException(status_code=400, detail="Ungueltiger Memory-Scope.")
    return str(agent_id or ""), clean_scope or None


async def read_upload_capped(file: UploadFile, limit: Optional[int] = None) -> bytes:
    """D08-HIGH: harte Byte-Kappe vor dem Kontextpaket-Import."""
    max_bytes = int(limit or os.environ.get("ARCHON_MAX_CHAT_UPLOAD_BYTES", str(25 * 1024 * 1024)))
    raw = await file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail={
                "code": "context_package_upload_too_large",
                "max_bytes": max_bytes,
                "truncated": True,
            },
        )
    return raw


@router.post("/api/context-packages")
async def api_create_context_package(
    request: Request,
    file: UploadFile = File(...),
    scope: str = Form("project"),
    acl_json: str = Form("[]"),
    ttl_seconds: int = Form(0),
    description: str = Form(""),
):
    require_admin_or_503(request)
    agent_id, clean_scope = _verified_context_identity(request, scope)
    from backend.context_packages import create_package

    try:
        acl = json.loads(acl_json or "[]")
        if not isinstance(acl, list):
            raise ValueError("acl_json muss eine Liste sein.")
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=f"Ungueltige ACL: {exc}")

    raw = await read_upload_capped(file)
    try:
        meta = create_package(
            raw,
            file.filename or "upload.bin",
            scope=clean_scope or "project",
            acl=acl,
            ttl_seconds=ttl_seconds,
            description=description,
            agent_id=agent_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "ok", "package": meta}


@router.get("/api/context-packages")
def api_list_context_packages(request: Request, scope: Optional[str] = None):
    agent_id, clean_scope = _verified_context_identity(request, scope)
    from backend.context_packages import list_packages

    return {"status": "ok", "packages": list_packages(agent_id=agent_id, scope=clean_scope)}


@router.get("/api/context-packages/{ctx_id}")
def api_get_context_package(request: Request, ctx_id: str):
    agent_id, scope = _verified_context_identity(request)
    from backend.context_packages import get_package

    meta = get_package(ctx_id, agent_id=agent_id, scope=scope)
    if not meta:
        raise HTTPException(status_code=404, detail="Kontext-Paket nicht gefunden.")
    return {"status": "ok", "package": meta}


@router.delete("/api/context-packages/{ctx_id}")
def api_delete_context_package(request: Request, ctx_id: str):
    require_admin_or_503(request)
    from backend.context_packages import delete_package

    if not delete_package(ctx_id):
        raise HTTPException(status_code=404, detail="Kontext-Paket nicht gefunden.")
    return {"status": "ok", "deleted": ctx_id}
