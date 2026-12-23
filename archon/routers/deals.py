from fastapi import Depends as _ArchonDepends
from archon.routers._module_gate import require_module as _require_module
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
"""Deals Pipeline & Forecast Router.

Bietet Deal-Tracking, Forecast-Berechnungen und Stage-Management
fuer das CRM- und Vertriebs-Subsystem.
"""

from typing import Optional
from fastapi import APIRouter, Body, HTTPException
from pydantic import Field
from archon.routers._rbac import require_admin_or_503

from archon.routers._validated_body import TypedBody, PassthroughBody, as_payload

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes), _ArchonDepends(_require_module("erp_alpha"))], tags=["deals"])


class DealSaveBody(PassthroughBody):
    id: Optional[str] = Field(default=None, max_length=128)
    title: Optional[str] = Field(default=None, max_length=400)
    partner: Optional[str] = Field(default=None, max_length=256)
    stage: Optional[str] = Field(default=None, max_length=64)
    deal_value: Optional[float] = Field(default=None, ge=0.0, le=1_000_000_000_000.0)
    probability: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    assigned_agent: Optional[str] = Field(default=None, max_length=128)
    notes: Optional[str] = Field(default=None, max_length=100_000)


class DealStageBody(TypedBody):
    stage: str = Field(default="", max_length=64)
    notes: str = Field(default="", max_length=20_000)


@router.get("/api/deals")
@router.get("/api/v1/deals")
def api_list_deals(stage: Optional[str] = None, partner: Optional[str] = None, assigned_agent: Optional[str] = None):
    from backend.deal_pipeline import DealPipelineManager
    return {"status": "success", "deals": DealPipelineManager.list_deals(stage=stage, partner=partner, assigned_agent=assigned_agent)}


@router.get("/api/deals/forecast")
@router.get("/api/v1/deals/forecast")
def api_deal_forecast():
    from backend.deal_pipeline import DealPipelineManager
    return {"status": "success", "forecast": DealPipelineManager.get_forecast()}


@router.get("/api/deals/{deal_id}")
@router.get("/api/v1/deals/{deal_id}")
def api_get_deal(deal_id: str):
    from backend.deal_pipeline import DealPipelineManager
    deal = DealPipelineManager.get(deal_id)
    if not deal:
        raise HTTPException(status_code=404, detail={"code": "deals_not_found", "params": {}})
    return {"status": "success", "deal": deal}


@router.post("/api/deals")
@router.post("/api/v1/deals")
def api_save_deal(payload: DealSaveBody = Body(...)):
    data = as_payload(payload)
    from backend.deal_pipeline import DealPipelineManager
    saved = DealPipelineManager.create_or_update(data)
    return {"status": "success", "deal": saved}


@router.post("/api/deals/{deal_id}/move-stage")
@router.post("/api/v1/deals/{deal_id}/move-stage")
def api_move_deal_stage(deal_id: str, payload: DealStageBody = Body(...)):
    data = as_payload(payload)
    from backend.deal_pipeline import DealPipelineManager
    new_stage = data.get("stage", "")
    notes = data.get("notes")
    if not new_stage:
        raise HTTPException(status_code=400, detail={"code": "deals_stage_required", "params": {}})
    moved = DealPipelineManager.move_stage(deal_id, new_stage, notes=notes)
    if not moved:
        raise HTTPException(status_code=404, detail={"code": "deals_invalid_deal_or_phase", "params": {}})
    return {"status": "success", "deal": moved}


@router.delete("/api/deals/{deal_id}", dependencies=[_ArchonDepends(require_admin_or_503)])
@router.delete("/api/v1/deals/{deal_id}", dependencies=[_ArchonDepends(require_admin_or_503)])
def api_delete_deal(deal_id: str):
    from backend.deal_pipeline import DealPipelineManager
    deleted = DealPipelineManager.delete(deal_id)
    return {"status": "success" if deleted else "not_found", "deleted": deleted}
