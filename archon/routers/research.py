"""Router fuer Research Lab (Deep Research, Quellen, Dossiers)."""
from __future__ import annotations

import logging
import os
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, HTTPException
from fastapi import Depends as _ArchonDepends
from pydantic import BaseModel, ConfigDict, Field

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

logger = logging.getLogger("archon.routers.research")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], prefix="/api/v1/research", tags=["research"])


class ResearchMissionRequest(BaseModel):
    """D06/M11: striktes Body-Schema; Typfehler enden als 422 statt 500."""

    model_config = ConfigDict(extra="forbid")
    query: str = Field(default="", max_length=4000)
    profile: str = Field(default="deep", max_length=100)
    engines: List[str] = Field(
        default_factory=lambda: ["duckduckgo", "grokipedia", "wikipedia", "arxiv"],
        max_length=32,
    )
    depth: int = Field(default=3, ge=1, le=10)
    adversarial: bool = True
    export_obsidian: bool = True
    model: str = Field(default="omniroute/free-forever", max_length=200)
    agent_role: str = Field(default="Lead Research Analyst", max_length=200)
    mode: str = Field(default="", max_length=32)
    reflect: bool = False
    fast_model: Optional[str] = Field(default=None, max_length=200)
    max_rounds: int = Field(default=3, ge=1, le=20)
    max_pages: int = Field(default=4, ge=1, le=100)
    run_id: str = Field(default="", max_length=64, pattern=r"^[A-Za-z0-9-]*$")


@router.get("/providers")
def api_get_research_providers():
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    import research_engine

    settings = app_main._load_json(app_main.SETTINGS_FILE, {})
    return {
        "status": "success",
        "providers": research_engine.get_available_providers(settings),
    }


@router.post("/run")
def api_run_research_mission(payload: ResearchMissionRequest = Body(...)):
    # D06/M11: validiertes Modell als Dict an die bestehende Service-Signatur.
    data = payload.model_dump()
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    query = data.get("query", "").strip()
    if not query:
        raise HTTPException(
            status_code=400, detail={"code": "research_query_empty", "params": {}}
        )
    profile = data.get("profile", "deep")
    engines = data.get(
        "engines", ["duckduckgo", "grokipedia", "wikipedia", "arxiv"]
    )
    depth = int(data.get("depth", 3))
    adversarial = bool(data.get("adversarial", True))
    export_obsidian = bool(data.get("export_obsidian", True))
    model = data.get("model", "omniroute/free-forever")
    agent_role = data.get("agent_role", "Lead Research Analyst")
    settings = app_main._load_json(app_main.SETTINGS_FILE, {})
    vault_path = settings.get("memory", {}).get(
        "vault_path", app_main.OBSIDIAN_VAULT
    )
    workspace_dir = settings.get("workspace_dir", "/app/agent_workspace")

    from backend import research_progress
    from backend.budget_guard import BudgetStop, stop_if_exhausted

    research_progress.begin(str(data.get("run_id") or ""))
    try:
        # Vor der ersten bezahlten Websuche stoppen, nicht erst beim Modellaufruf.
        stop_if_exhausted()
        return _run_mission(data, dict(
            query=query, profile=profile, engines=engines, depth=depth,
            adversarial=adversarial, export_obsidian=export_obsidian,
            vault_path=vault_path, workspace_dir=workspace_dir, settings=settings,
            model=model, agent_role=agent_role,
        ))
    except BudgetStop as stop:
        raise HTTPException(status_code=429, detail=stop.as_detail()) from stop
    except research_progress.ResearchCancelled:
        return {"status": "cancelled", "query": query}
    finally:
        research_progress.finish()


@router.get("/progress/{run_id}")
def api_research_progress(run_id: str):
    from backend import research_progress

    return {"status": "success", "run": research_progress.snapshot(run_id)}


@router.post("/cancel/{run_id}")
def api_research_cancel(run_id: str):
    from backend import research_progress

    return {"status": "success", "cancelled": research_progress.cancel(run_id)}


def _run_mission(data: Dict[str, Any], common: Dict[str, Any]) -> Any:
    use_reflect = (
        bool(data.get("reflect")) or data.get("mode") == "reflect"
    )
    if use_reflect:
        import research_engine_v2

        return research_engine_v2.run_research_mission_reflect(
            **common,
            fast_model=data.get("fast_model") or None,
            max_rounds=int(data.get("max_rounds", 3)),
            max_pages=int(data.get("max_pages", 4)),
        )
    import research_engine

    return research_engine.run_research_mission(**common)


@router.get("/history")
def api_get_research_history():
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    import research_engine

    settings = app_main._load_json(app_main.SETTINGS_FILE, {})
    workspace_dir = settings.get("workspace_dir", "/app/agent_workspace")
    # C7 (07-05): beschaedigte Dossiers sichtbar machen — statt sie still zu
    # verschlucken, meldet der Endpoint sie als ``skipped`` und degradiert den
    # Status, damit eine unvollstaendige Liste nie als ``success`` durchgeht.
    report = research_engine.list_research_history_report(workspace_dir)
    skipped = report["skipped"]
    return {
        "status": "degraded" if skipped else "success",
        "dossiers": report["dossiers"],
        "skipped": skipped,
    }


@router.get("/dossier/{filename}")
def api_get_research_dossier(filename: str):
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    settings = app_main._load_json(app_main.SETTINGS_FILE, {})
    workspace_dir = settings.get("workspace_dir", "/app/agent_workspace")
    safe_name = os.path.basename(filename)
    fpath = os.path.join(workspace_dir, "research", safe_name)
    if not os.path.exists(fpath):
        raise HTTPException(status_code=404, detail={"code": "research_dossier_not_found", "params": {}})
    with open(fpath, "r", encoding="utf-8") as f:
        content = f.read()
    return {"status": "success", "filename": safe_name, "content": content}


@router.get("/sources")
def api_get_research_sources():
    from backend.research_sources import TRUST_TIERS, get_curated_sources_pool

    return {
        "status": "success",
        "sources": get_curated_sources_pool(),
        "trust_tiers": TRUST_TIERS,
    }
