"""Sub-Router fuer Dual-LLM Guard, Break-Glass Notfallzugang und Agent-Scorecards.

Ausgelagert aus backend/operations_api.py.
"""

import os

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi import Depends as _ArchonDepends
from pydantic import BaseModel, ConfigDict, Field

from archon.routers._profile_lock import require_unlocked_path
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503


class AgentOperatorNotesRequest(BaseModel):
    """Validierter Payload für POST /agents/{agent_id}/operator-notes (Etappe 7)."""
    model_config = ConfigDict(extra="ignore")
    notes: str = Field(default="", max_length=50_000)


class SanitizeInputRequest(BaseModel):
    """Validierter Payload für POST /security/sanitize (Etappe 7)."""
    model_config = ConfigDict(extra="ignore")
    text: str = Field(default="", max_length=500_000)
    source_id: str = Field(default="unknown", max_length=256)
    source_type: str = Field(default="external", max_length=64)


class ToggleTrustedSourceRequest(BaseModel):
    """Validierter Payload für POST /security/trusted-sources/toggle (Etappe 7)."""
    model_config = ConfigDict(extra="ignore")
    source_id: str = Field(default="", max_length=256)


router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes), _ArchonDepends(require_unlocked_path)])


# =========================================================================
# AGENT SCORECARDS & PERSONALAKTE INTEGRATION (t-f257ba)
# =========================================================================

@router.get("/agents/{agent_id}/scorecard")
def api_get_agent_scorecard(agent_id: str):
    """Liefert aggregierte Leistungsmetriken, KPIs und Projektdaten für die Personalakte."""
    try:
        from backend.agent_scorecard_engine import agent_scorecard_engine
        data = agent_scorecard_engine.get_scorecard(agent_id)
        return {"status": "success", "scorecard": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/agents/{agent_id}/operator-notes")
def api_save_agent_operator_notes(agent_id: str, req: AgentOperatorNotesRequest):
    """Speichert Operator-Beurteilungen persistent und synchronisiert sie mit Obsidian."""
    notes = req.notes.strip()
    try:
        from backend.agent_scorecard_engine import agent_scorecard_engine
        agent_scorecard_engine.save_operator_notes(agent_id, notes)
        return {"status": "success", "message": "Operator-Beurteilung gespeichert und mit Obsidian synchronisiert."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# =========================================================================
# DUAL-LLM GUARD & PROMPT INJECTION SANITIZER (t-d3f2d2)
# =========================================================================

@router.post("/security/sanitize")
def api_sanitize_input(req: SanitizeInputRequest, request: Request):
    """Stufe 1 Quarantäne: Untersucht externe Inputs auf Prompt Injections."""
    text = req.text
    source_id = req.source_id
    source_type = req.source_type
    try:
        from backend.dual_llm_sanitizer import sanitize_external_input
        # I3/H2: Actor wird vom Sanitizer aus dem verifizierten Request
        # geloest; die IP stammt aus dem Socket-Peer, nie aus dem Body.
        client_ip = str(getattr(getattr(request, "client", None), "host", "") or "")
        result = sanitize_external_input(
            raw_text=text,
            source_id=source_id,
            source_type=source_type,
            request=request,
            client_ip=client_ip,
        )
        return {"status": "success", "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/security/trusted-sources")
def api_get_trusted_sources():
    """Gibt die Whitelist vertrauenswürdiger Absender [T] zurück."""
    try:
        from backend.dual_llm_sanitizer import load_trusted_sources
        sources = load_trusted_sources()
        return {"status": "success", "trusted_sources": sources}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/security/trusted-sources/toggle")
def api_toggle_trusted_source(request: Request, req: ToggleTrustedSourceRequest):
    """Schaltet den Trusted-Status [T] für einen Absender um."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    source_id = req.source_id.strip()
    if not source_id:
        raise HTTPException(status_code=400, detail={"code": "security_no_source_id", "params": {}})
    try:
        from backend.dual_llm_sanitizer import toggle_trusted_source
        res = toggle_trusted_source(source_id)
        return {"status": "success", **res}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# =========================================================================
# NOTFALLZUGANG / BREAK-GLASS PROTOCOL (t-8efcf3)
# =========================================================================

@router.get("/security/break-glass/status")
def api_get_break_glass_status():
    """Liefert den Integritäts- und Initialisierungsstatus des Break-Glass Vaults."""
    try:
        from scripts.break_glass_recovery import get_vault_status
        return {"status": "success", "vault": get_vault_status()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/security/break-glass/create")
def api_create_break_glass_vault(request: Request):
    """Generiert ein neues verschlüsseltes Notfall-Backup und einen einmaligen Recovery-Key."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    # D04/M4: der Actor kommt aus der verifizierten Session, nie aus dem Body
    # und nie aus einem hartkodierten "admin". Die GoBD-Kette signiert genau
    # diesen Wert; ein erfundener Actor macht die forensische Zuordnung
    # wertlos. Import im Funktionskoerper haelt den RBAC-Injektionspunkt
    # testbar (Monkeypatch auf _rbac.require_session_actor).
    from archon.routers._rbac import require_session_actor

    operator = require_session_actor(request)
    try:
        from scripts.break_glass_recovery import create_break_glass_vault
        res = create_break_glass_vault(operator=operator)
        return {"status": "success", **res}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/security/break-glass/kit")
def api_download_break_glass_kit(request: Request):
    """Liefert das druckbare Notfall-Dokument (BREAK_GLASS_RECOVERY_KIT.md) als Download."""
    require_admin_or_503(request)
    try:
        from scripts.break_glass_recovery import KIT_DOC_FILE
        if not os.path.exists(KIT_DOC_FILE):
            raise HTTPException(status_code=404, detail={"code": "security_recovery_kit_not_generated", "params": {}})
        with open(KIT_DOC_FILE, "r", encoding="utf-8") as f:
            content = f.read()
        return Response(
            content=content,
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="ARCHON_BREAK_GLASS_RECOVERY_KIT.md"'}
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
