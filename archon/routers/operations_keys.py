"""Sub-Router fuer API-Keys & Scopes Access Management (t-6fad7a).

Ausgelagert aus backend/operations_api.py.
"""

import logging
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import BaseModel, ConfigDict, Field

from archon.routers._rbac import (
    forbid_viewer_writes as _forbid_viewer_writes,
)
from archon.routers._rbac import (
    require_admin_or_503,
    require_session_actor,
)

logger = logging.getLogger(__name__)


def _key_manager():
    """Einziger Zugriffspunkt auf den API-Key-Manager (testbar injizierbar)."""
    from backend.api_key_manager import api_key_manager

    return api_key_manager


def _verified_tenant_id() -> str:
    """Mandant ausschliesslich aus dem serverseitigen Ingress-Kontext.

    H03: kein Header-, Body- oder Client-Wert. Ohne aufgeloesten Mandanten
    wird jeder Verwaltungszugriff deny-closed abgelehnt.
    """
    from backend.tenant_context import require_active_tenant_id

    try:
        tenant_id = str(require_active_tenant_id() or "").strip()
    except Exception as exc:
        raise HTTPException(
            status_code=503, detail="Mandantenkontext nicht verfuegbar (fail-closed)."
        ) from exc
    if not tenant_id:
        raise HTTPException(status_code=403, detail="Mandant nicht verifiziert.")
    return tenant_id


class ApiKeyCreateRequest(BaseModel):
    """Validierter Payload für die API-Key-Erzeugung (Etappe 1)."""
    # extra="ignore" bewusst: bestehende Clients senden 'created_by', das
    # serverseitig aus der Session kommt (kein Body-Vertrauensmoment).
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=120)
    scopes: List[str] = Field(default_factory=lambda: ["read_only"])
    rate_limit_rpm: int = Field(default=60, ge=0, le=100_000)
    rate_limit_rpd: int = Field(default=5000, ge=0, le=10_000_000)
    expires_days: int = Field(default=0, ge=0, le=3650)
    rights: Optional[Dict[str, str]] = None


class ApiKeyRightsRequest(BaseModel):
    rights: Optional[Dict[str, str]] = None

class McpAccessRequest(BaseModel):
    enabled: bool


router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


@router.get("/mcp-access")
def api_get_mcp_access(request: Request):
    """Ob die MCP-Schnittstelle eingeschaltet ist."""
    require_admin_or_503(request)
    from backend import mcp_switch

    return {"status": "success", **mcp_switch.status()}


@router.post("/mcp-access")
def api_set_mcp_access(request: Request, req: McpAccessRequest):
    """Schaltet die MCP-Schnittstelle an oder ab (nur angemeldete Admins)."""
    require_admin_or_503(request)
    actor = require_session_actor(request)
    from backend import mcp_switch
    from backend.audit_log import chained_audit_log

    result = mcp_switch.set_mcp_enabled(req.enabled, actor)
    try:
        chained_audit_log.record_event(
            category="api_keys", action="mcp_access_changed", agent_id=actor,
            payload={"enabled": req.enabled},
        )
    except Exception:
        logger.exception("Audit-Eintrag zum MCP-Schalter fehlgeschlagen")
    return {"status": "success", **result}


@router.get("/keys")
def api_list_keys(request: Request):
    """Gibt alle registrierten API-Keys ohne Klardaten zurück."""
    require_admin_or_503(request)  # RBAC: Key-Verzeichnis ist sensibel (Audit v3 Befund 2.2)
    try:
        keys = _key_manager().list_keys(tenant_id=_verified_tenant_id())
        return {"status": "success", "keys": keys}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/keys")
def api_create_key(request: Request, req: ApiKeyCreateRequest):
    """Erstellt einen neuen API-Key und gibt den Klartext-Token einmalig zurück."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    name = req.name.strip()
    scopes = req.scopes
    rate_limit_rpm = req.rate_limit_rpm
    rate_limit_rpd = req.rate_limit_rpd
    created_by = require_session_actor(request)

    if not name:
        raise HTTPException(status_code=400, detail="Name/Zweck des API-Keys ist erforderlich.")

    try:
        from backend.api_key_manager import AuditWriteFailedError
        res = _key_manager().create_key(
            name=name,
            scopes=scopes,
            rate_limit_rpm=rate_limit_rpm,
            rate_limit_rpd=rate_limit_rpd,
            created_by=created_by,
            tenant_id=_verified_tenant_id(),
            expires_days=req.expires_days,
            rights=req.rights,
        )
        return {"status": "success", "result": res}
    except AuditWriteFailedError as exc:
        # A2: AuditWriteFailedError erbt von RuntimeError, nicht von
        # HTTPException. Ohne explizites Mapping wuerde die nachfolgende
        # blanket-except die neue 503 in eine 500 umwandeln und den
        # Audit-Ausfall als generischen Fehler tarnen.
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/keys/areas")
def api_list_key_areas(request: Request):
    """Bereiche, fuer die ein Schluessel Rechte bekommen kann."""
    require_admin_or_503(request)
    from backend.mcp_rights import AREAS

    return {"status": "success", "areas": [{"area": a, "label": label} for a, label in AREAS.items()]}


@router.put("/keys/{key_id}/rights")
def api_set_key_rights(request: Request, key_id: str, req: ApiKeyRightsRequest):
    """Setzt die Rechte je Bereich eines Schluessels (nur angemeldete Admins)."""
    require_admin_or_503(request)
    actor = require_session_actor(request)
    from backend.api_key_manager import AuditWriteFailedError

    try:
        changed = _key_manager().set_rights(key_id, req.rights, actor, tenant_id=_verified_tenant_id())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except AuditWriteFailedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    if not changed:
        raise HTTPException(status_code=404, detail="Key nicht gefunden oder bereits inaktiv.")
    return {"status": "success"}


@router.get("/keys/scopes")
def api_list_key_scopes(request: Request):
    """Liefert den Scope-Katalog der eingehenden Archon-Tokens (read-only)."""
    require_admin_or_503(request)  # RBAC: Scope-Katalog ist Admin-Wissen
    require_session_actor(request)
    from backend.api_key_manager import VALID_SCOPES

    return {
        "status": "success",
        "scopes": [
            {"scope": scope, "description": description}
            for scope, description in VALID_SCOPES.items()
        ],
    }


@router.post("/keys/{key_id}/rotate")
def api_rotate_key(request: Request, key_id: str):
    """Rotiert einen Key; Name/Scopes/Rate-Limits bleiben erhalten.

    Der frische Token erscheint ausschliesslich in dieser einen Antwort und
    darf nicht in Listen-, Detail- oder Aggregationsendpunkte gelangen.
    """
    require_admin_or_503(request)  # RBAC: Admin-Sache
    rotated_by = require_session_actor(request)
    try:
        from backend.api_key_manager import AuditWriteFailedError
        result = _key_manager().rotate_key(
            key_id, rotated_by=rotated_by, tenant_id=_verified_tenant_id()
        )
        if result is None:
            raise HTTPException(status_code=404, detail="Key nicht gefunden oder bereits inaktiv.")
        return {"status": "success", "result": result}
    except AuditWriteFailedError as exc:
        # Wie bei create_key: Audit-Ausfall ist 503, kein generischer 500er.
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception:
        logger.exception("API-Key-Rotation fehlgeschlagen")
        raise HTTPException(status_code=500, detail="Key-Rotation fehlgeschlagen.")


@router.post("/keys/{key_id}/revoke")
def api_revoke_key(request: Request, key_id: str):
    """Deaktiviert einen API-Key dauerhaft und revisionssicher."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    revoked_by = require_session_actor(request)
    try:
        success = _key_manager().revoke_key(
            key_id, revoked_by=revoked_by, tenant_id=_verified_tenant_id()
        )
        if not success:
            raise HTTPException(status_code=404, detail="Key nicht gefunden oder bereits inaktiv.")
        return {"status": "success", "message": "API-Key erfolgreich widerrufen."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/keys/{key_id}")
def api_delete_key(request: Request, key_id: str):
    """Löscht einen Key vollständig aus der aktiven Liste."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    deleted_by = require_session_actor(request)
    try:
        success = _key_manager().delete_key(
            key_id, deleted_by=deleted_by, tenant_id=_verified_tenant_id()
        )
        if not success:
            raise HTTPException(status_code=404, detail="Key nicht gefunden.")
        return {"status": "success", "message": "API-Key gelöscht."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/keys/audit")
def api_get_keys_audit(request: Request, limit: int = 50):
    """Liefert das revisionssichere SHA-256 Audit-Log der Key-Verwaltung."""
    require_admin_or_503(request)  # audit_trail enthaelt key_id/scopes/created_by — Admin only
    try:
        trail = _key_manager().get_audit_trail(
            limit=limit, tenant_id=_verified_tenant_id()
        )
        return {"status": "success", "audit_log": trail}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
