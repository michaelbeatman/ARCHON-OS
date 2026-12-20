"""archon/routers/aex.py — API für den Archon Extension Standard (AEX v1).

Stellt die Endpunkte für Discovery, GitHub-Inspect (rein lesend), HITL-Approve,
Toggle (Ein/Aus), Konfiguration (Settings & Übergabeparameter) und Entfernen
bereit — 100 % typisierte Pydantic-Bodies.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from archon.routers._rbac import forbid_viewer_writes, require_admin_or_503
from backend.aex_loader import (
    AexManifest,
    approve_and_save_aex_manifest,
    delete_aex_manifest,
    discover_aex_manifests,
    inspect_github_repo_for_aex,
    to_agent_tool_spec,
    to_workflow_node_spec,
    toggle_aex_manifest,
    update_aex_manifest,
)

router = APIRouter(dependencies=[Depends(forbid_viewer_writes)], tags=["aex"])


class InspectGitHubRequest(BaseModel):
    repo_url: str = Field(..., min_length=15, max_length=300)


class ApproveAexRequest(BaseModel):
    manifest: Dict[str, Any]


class ToggleAexRequest(BaseModel):
    enabled: bool


class UpdateAexConfigRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    enabled: Optional[bool] = None
    trust_tier: Optional[str] = None
    expose_as: Optional[List[str]] = None
    adapter: Optional[Dict[str, Any]] = None
    settings: Optional[Dict[str, Any]] = None
    inputs: Optional[Dict[str, Any]] = None
    outputs: Optional[Dict[str, Any]] = None


@router.get("/api/aex")
def api_list_aex():
    """Listet alle AEX-Plugins inkl. Workflow-Node- & Agent-Tool-Projektionen."""
    entries = discover_aex_manifests()
    items = []
    for entry in entries:
        item = dict(entry)
        if entry.get("valid"):
            mf = AexManifest.model_validate(entry["manifest"])
            item["workflow_node"] = to_workflow_node_spec(mf) if "workflow_node" in mf.expose_as else None
            item["agent_tool"] = to_agent_tool_spec(mf) if "agent_tool" in mf.expose_as else None
        items.append(item)
    return {
        "status": "ok",
        "count": len(items),
        "active_count": sum(1 for i in items if i.get("valid") and i.get("manifest", {}).get("enabled", True)),
        "items": items,
    }


@router.post("/api/aex/inspect-github")
def api_inspect_github_aex(request: Request, body: InspectGitHubRequest):
    """Stufe 1 („Inspect“): Rein lesende GitHub-Repo-Analyse + Risiko-Ampel + `aex.json`-Entwurf."""
    require_admin_or_503(request)
    try:
        return inspect_github_repo_for_aex(body.repo_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=403, detail=str(exc))


@router.post("/api/aex/approve")
def api_approve_aex(request: Request, body: ApproveAexRequest):
    """Stufe 2 („Approve“): Admin-HITL-Freigabe — validiert & speichert `plugins/aex/<id>/aex.json`."""
    require_admin_or_503(request)
    try:
        return approve_and_save_aex_manifest(body.manifest)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/aex/{aex_id}/toggle")
def api_toggle_aex(aex_id: str, request: Request, body: ToggleAexRequest):
    """Schaltet ein AEX-Plugin ein oder aus (wirkt live auf Workflow Studio & Agent-Tools)."""
    require_admin_or_503(request)
    try:
        return toggle_aex_manifest(aex_id, body.enabled)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.put("/api/aex/{aex_id}/config")
def api_update_aex_config(aex_id: str, request: Request, body: UpdateAexConfigRequest):
    """Aktualisiert baustein-spezifische Einstellungen, Übergabeparameter und Adapter-Config."""
    require_admin_or_503(request)
    try:
        return update_aex_manifest(aex_id, body.model_dump(exclude_none=True))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/api/aex/{aex_id}")
def api_delete_aex(aex_id: str, request: Request):
    """Entfernt ein AEX-Plugin sauber aus `plugins/aex/<id>/`."""
    require_admin_or_503(request)
    try:
        return delete_aex_manifest(aex_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
