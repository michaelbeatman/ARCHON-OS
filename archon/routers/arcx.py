"""archon/routers/arcx.py — API für den Archon Extension Standard (AEX v1.1).

Endpunkte für Discovery, GitHub-Inspect (rein lesend), HITL-Approve,
Toggle (Ein/Aus), Konfiguration (Settings, Parameter, Safety & Adapter),
sichere `.env`-Credentials, README-Dokumentation und Dry-Run-Test.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from archon.routers._rbac import (
    forbid_viewer_writes,
    require_admin_or_503,
    require_session_actor,
)
from backend import arcx_harness_apply, host_updater_client
from backend.arcx_connectors import ConnectorError
from backend.arcx_feed_reader import strict_privacy
from backend.arcx_loader import (
    AexManifest,
    approve_and_save_aex_manifest,
    delete_aex_manifest,
    discover_aex_manifests,
    discover_ui_surfaces,
    inspect_github_repo_for_aex,
    install_from_nexus_registry,
    load_aex_readme,
    load_nexus_registry,
    save_aex_credentials,
    to_agent_tool_spec,
    to_workflow_node_spec,
    toggle_aex_manifest,
    update_aex_manifest,
)
from backend.arcx_local import slim_install, slim_updates
from backend.arcx_runtime import execute_aex_plugin

logger = logging.getLogger("archon.arcx")

router = APIRouter(dependencies=[Depends(forbid_viewer_writes)], tags=["aex"])


class InspectGitHubRequest(BaseModel):
    repo_url: str = Field(..., min_length=15, max_length=300)


class ApproveAexRequest(BaseModel):
    manifest: Dict[str, Any]


class ToggleAexRequest(BaseModel):
    enabled: bool


class SaveAexCredentialsRequest(BaseModel):
    secrets: Dict[str, str] = Field(default_factory=dict)


class TestAexRequest(BaseModel):
    params: Dict[str, Any] = Field(default_factory=dict)


class NexusInstallRequest(BaseModel):
    extension_id: str = Field(..., min_length=2, max_length=64)
    enable_ui_surface: bool = False
    ui_surface_slot: Optional[str] = None


class ToolUpdatesRequest(BaseModel):
    """Baustein -> Version, die der Nutzer auf dem Bildschirm gesehen und angeklickt hat."""

    versions: Dict[str, str] = Field(..., min_length=1, max_length=40)
    passkey_proof_token: Optional[str] = None


class ToolRollbackRequest(BaseModel):
    passkey_proof_token: Optional[str] = None


class UpdateAexConfigRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    enabled: Optional[bool] = None
    trust_tier: Optional[str] = None
    expose_as: Optional[List[str]] = None
    adapter: Optional[Dict[str, Any]] = None
    safety: Optional[Dict[str, Any]] = None
    credentials: Optional[List[Dict[str, Any]]] = None
    ui: Optional[Dict[str, Any]] = None
    settings: Optional[Dict[str, Any]] = None
    inputs: Optional[Dict[str, Any]] = None
    outputs: Optional[Dict[str, Any]] = None
    source: Optional[Dict[str, Any]] = None


@router.get("/api/aex")
def api_list_aex():
    """Listet alle AEX-Plugins inkl. Workflow-Node-, Agent-Tool-, Core-Hook- & Credential-Status."""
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
        "aex_spec_version": "1.1",
        "supported_adapters": ["cli", "http", "mcp", "python_module", "wasm", "core_hook", "a2a", "mqtt", "ros2"],
        "count": len(items),
        "active_count": sum(1 for i in items if i.get("valid") and i.get("manifest", {}).get("enabled", True)),
        "items": items,
    }


@router.get("/api/aex/surfaces")
@router.get("/api/arcx/surfaces")
def api_list_arcx_surfaces():
    """Liefert alle ARCX-Extensions mit deklarierter UI-Ansicht (`ui_surface`) für Sidebar & Tabs."""
    items = discover_ui_surfaces()
    return {
        "status": "ok",
        "count": len(items),
        "active_count": sum(1 for i in items if i.get("active")),
        "surfaces": items,
    }


class ApplyChangesRequest(BaseModel):
    token: str = Field(..., min_length=64, max_length=64)


@router.get("/api/arcx/runs/{run_id}/{node_id}/changes")
def api_harness_changes(run_id: str, node_id: str, request: Request):
    """Was ein Agenten-Programm geändert hat, verglichen mit dem jetzigen Ordner."""
    require_admin_or_503(request)
    try:
        return arcx_harness_apply.preview(arcx_harness_apply.result_dir_of(run_id, node_id))
    except arcx_harness_apply.ApplyError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.post("/api/arcx/runs/{run_id}/{node_id}/apply")
def api_harness_apply(run_id: str, node_id: str, request: Request, body: ApplyChangesRequest):
    """Übernimmt genau die angesehenen Änderungen in den echten Ordner."""
    require_admin_or_503(request)
    actor = require_session_actor(request)
    try:
        return arcx_harness_apply.apply(arcx_harness_apply.result_dir_of(run_id, node_id), body.token, actor)
    except arcx_harness_apply.ApplyError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.get("/api/aex/nexus/catalog")
@router.get("/api/arcx/nexus/catalog")
def api_nexus_catalog(remote: bool = False):
    """ARCHON-NEXUS Katalog (offline-fähig lokal oder live von GitHub)."""
    try:
        return load_nexus_registry(fetch_remote=remote)
    except RuntimeError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/aex/nexus/install")
@router.post("/api/arcx/nexus/install")
def api_nexus_install(request: Request, body: NexusInstallRequest):
    """Installiert eine Extension aus ARCHON-NEXUS nach SHA-256- & Policy-Prüfung (HITL)."""
    require_admin_or_503(request)
    try:
        return install_from_nexus_registry(
            body.extension_id,
            enable_ui_surface=body.enable_ui_surface,
            ui_surface_slot=body.ui_surface_slot,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def _tool_error(exc: ConnectorError) -> HTTPException:
    return HTTPException(status_code=403 if exc.code == "PRIVACY_BLOCKED" else 400, detail=str(exc))


@router.get("/api/aex/updates")
def api_tool_updates():
    """Versionen der schlanken Bausteine, wie sie hier liegen. Fragt nichts im Netz ab."""
    return {
        "items": [slim_updates.state(tool) for tool in slim_install.TOOLS],
        "blocked": strict_privacy(),
        "host_updater": host_updater_client.probe_host_updater(),
        "host_job": host_updater_client.host_job(),
    }


@router.post("/api/aex/updates/check")
def api_check_tool_updates(request: Request):
    """Fragt fuer alle schlanken Bausteine die neueste Version ab."""
    require_admin_or_503(request)
    try:
        return {"items": slim_updates.check(list(slim_install.TOOLS), force=True)}
    except ConnectorError as exc:
        raise _tool_error(exc) from exc


@router.post("/api/aex/updates/install")
async def api_install_tool_updates(request: Request, body: ToolUpdatesRequest):
    """Holt die angeklickten Versionen. Programme im Docker-Image baut der Host-Updater, dafuer braucht es den Passkey."""
    require_admin_or_503(request)
    unknown = set(body.versions) - set(slim_install.TOOLS)
    if unknown:
        raise HTTPException(status_code=404, detail=f"Unbekannter Baustein: {sorted(unknown)[0][:60]}")
    image = {tool: version for tool, version in body.versions.items() if tool in slim_install.BUILT}
    loaded = {tool: version for tool, version in body.versions.items() if tool not in image}
    try:
        if image:
            host_updater_client.require_tools_passkey(request, body.passkey_proof_token)
            refs = await asyncio.to_thread(slim_updates.image_refs, image)
            await asyncio.to_thread(host_updater_client.rebuild_tools, refs)
        await slim_updates.start(loaded)
    except ConnectorError as exc:
        raise _tool_error(exc) from exc
    return {"status": "started", "loading": sorted(loaded), "rebuilding": sorted(image)}


@router.get("/api/aex/{aex_id}/update")
def api_tool_update(aex_id: str, request: Request):
    """Beim Oeffnen eines Bausteins: neueste Version und Versionshinweise."""
    require_admin_or_503(request)
    if aex_id not in slim_install.TOOLS:
        raise HTTPException(status_code=404, detail="Dieser Baustein hat keine eigenen Updates.")
    return slim_updates.detail(aex_id)


@router.post("/api/aex/{aex_id}/update/rollback")
async def api_rollback_tool(aex_id: str, request: Request, body: ToolRollbackRequest):
    """Zurueck zur Version vor dem letzten Update."""
    require_admin_or_503(request)
    if aex_id not in slim_install.TOOLS:
        raise HTTPException(status_code=404, detail="Dieser Baustein hat keine eigenen Updates.")
    try:
        if aex_id not in slim_install.BUILT:
            return await slim_updates.rollback(aex_id)
        host_updater_client.require_tools_passkey(request, body.passkey_proof_token)
        refs = slim_updates.image_refs({aex_id: ""}, back=True)
        await asyncio.to_thread(host_updater_client.rebuild_tools, refs)
    except ConnectorError as exc:
        raise _tool_error(exc) from exc
    return {"status": "started", "rebuilding": [aex_id]}


@router.get("/api/aex/{aex_id}/readme")
def api_get_aex_readme(aex_id: str, remote: bool = False):
    """Lädt die lokale `README.md` (oder optional live von GitHub) für die rechte Info-Spalte."""
    try:
        return load_aex_readme(aex_id, fetch_remote=remote)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/aex/{aex_id}/credentials")
def api_save_aex_credentials(aex_id: str, request: Request, body: SaveAexCredentialsRequest):
    """Speichert deklarierte API-Keys/Zugangsdaten in `data/arcx_keys.env` (0600, nie Klartext zurück)."""
    require_admin_or_503(request)
    try:
        return save_aex_credentials(aex_id, body.secrets)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except OSError as exc:
        logger.error("[ARCX] Schluessel fuer %s nicht gespeichert: %s", aex_id, exc)
        raise HTTPException(status_code=500, detail="Der Schlüssel konnte nicht gespeichert werden, weil Archon die Datei nicht schreiben darf.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/aex/{aex_id}/test")
async def api_test_aex_dry_run(aex_id: str, request: Request, body: TestAexRequest):
    """Führt einen gefahrlosen Dry-Run-Test (`dry_run=True`) für das gewählte AEX-Plugin aus."""
    require_admin_or_503(request)
    return await execute_aex_plugin(aex_id, body.params, dry_run=True)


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
    """Stufe 2 („Approve“): Admin-HITL-Freigabe — validiert & speichert `plugins/arcx/<id>/aex.json`."""
    require_admin_or_503(request)
    try:
        return approve_and_save_aex_manifest(body.manifest)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/aex/{aex_id}/toggle")
def api_toggle_aex(aex_id: str, request: Request, body: ToggleAexRequest):
    """Schaltet ein AEX-Plugin ein oder aus (wirkt live auf Workflow Studio, Agent-Tools & Core-Hooks)."""
    require_admin_or_503(request)
    try:
        return toggle_aex_manifest(aex_id, body.enabled)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.put("/api/aex/{aex_id}/config")
def api_update_aex_config(aex_id: str, request: Request, body: UpdateAexConfigRequest):
    """Aktualisiert baustein-spezifische Einstellungen, Übergabeparameter, Safety und Adapter-Config."""
    require_admin_or_503(request)
    try:
        return update_aex_manifest(aex_id, body.model_dump(exclude_none=True))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/api/aex/{aex_id}")
def api_delete_aex(aex_id: str, request: Request):
    """Entfernt ein AEX-Plugin sauber aus `plugins/arcx/<id>/`."""
    require_admin_or_503(request)
    try:
        return delete_aex_manifest(aex_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
