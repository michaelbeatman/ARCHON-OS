"""archon/routers/scrum.py — M125 SCRUM-API (Sprints, Backlog, DoD, Retrospektive)."""
from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from archon.routers._rbac import forbid_viewer_writes
from backend.scrum_service import (
    add_dod_item,
    assign_task_to_sprint,
    create_sprint,
    delete_dod_item,
    delete_sprint,
    get_sprint_detail,
    list_sprints,
    remove_task_from_sprint,
    save_retrospective,
    toggle_dod_item,
    update_sprint,
)

router = APIRouter(dependencies=[Depends(forbid_viewer_writes)], tags=["scrum"])


class CreateSprintRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    goal: str = Field("", max_length=500)
    status: str = Field("planning", max_length=24)
    start_date: str = Field("", max_length=32)
    end_date: str = Field("", max_length=32)
    capacity_points: int = Field(20, ge=1, le=500)


class UpdateSprintRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    goal: Optional[str] = Field(None, max_length=500)
    status: Optional[str] = Field(None, max_length=24)
    start_date: Optional[str] = Field(None, max_length=32)
    end_date: Optional[str] = Field(None, max_length=32)
    capacity_points: Optional[int] = Field(None, ge=1, le=500)


class AssignSprintTaskRequest(BaseModel):
    task_id: str = Field(..., min_length=1, max_length=120)
    story_points: int = Field(1, ge=0, le=100)
    priority_rank: int = Field(100, ge=0, le=10_000)


class AddDodRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)


class ToggleDodRequest(BaseModel):
    done: bool


class SaveRetroRequest(BaseModel):
    went_well: List[str] = Field(default_factory=list)
    to_improve: List[str] = Field(default_factory=list)
    action_items: List[str] = Field(default_factory=list)
    notes: str = Field("", max_length=4000)


@router.get("/api/scrum/sprints")
def api_list_sprints():
    sprints = list_sprints()
    return {"sprints": sprints, "count": len(sprints)}


@router.post("/api/scrum/sprints")
def api_create_sprint(body: CreateSprintRequest):
    try:
        sprint = create_sprint(
            name=body.name,
            goal=body.goal,
            status=body.status,
            start_date=body.start_date,
            end_date=body.end_date,
            capacity_points=body.capacity_points,
        )
        return {"ok": True, "sprint": sprint}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/api/scrum/sprints/{sprint_id}")
def api_get_sprint(sprint_id: str):
    sprint = get_sprint_detail(sprint_id)
    if sprint is None:
        raise HTTPException(status_code=404, detail="Sprint nicht gefunden")
    return {"sprint": sprint}


@router.patch("/api/scrum/sprints/{sprint_id}")
def api_update_sprint(sprint_id: str, body: UpdateSprintRequest):
    try:
        sprint = update_sprint(
            sprint_id,
            name=body.name,
            goal=body.goal,
            status=body.status,
            start_date=body.start_date,
            end_date=body.end_date,
            capacity_points=body.capacity_points,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if sprint is None:
        raise HTTPException(status_code=404, detail="Sprint nicht gefunden")
    return {"ok": True, "sprint": sprint}


@router.delete("/api/scrum/sprints/{sprint_id}")
def api_delete_sprint(sprint_id: str):
    if not delete_sprint(sprint_id):
        raise HTTPException(status_code=404, detail="Sprint nicht gefunden")
    return {"ok": True, "deleted": sprint_id}


@router.post("/api/scrum/sprints/{sprint_id}/tasks")
def api_assign_sprint_task(sprint_id: str, body: AssignSprintTaskRequest):
    try:
        sprint = assign_task_to_sprint(
            sprint_id,
            body.task_id,
            story_points=body.story_points,
            priority_rank=body.priority_rank,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if sprint is None:
        raise HTTPException(status_code=404, detail="Sprint nicht gefunden")
    return {"ok": True, "sprint": sprint}


@router.delete("/api/scrum/sprints/{sprint_id}/tasks/{task_id}")
def api_remove_sprint_task(sprint_id: str, task_id: str):
    sprint = remove_task_from_sprint(sprint_id, task_id)
    if sprint is None:
        raise HTTPException(status_code=404, detail="Sprint nicht gefunden")
    return {"ok": True, "sprint": sprint}


@router.post("/api/scrum/sprints/{sprint_id}/dod")
def api_add_dod(sprint_id: str, body: AddDodRequest):
    try:
        sprint = add_dod_item(sprint_id, body.title)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if sprint is None:
        raise HTTPException(status_code=404, detail="Sprint nicht gefunden")
    return {"ok": True, "sprint": sprint}


@router.patch("/api/scrum/dod/{item_id}")
def api_toggle_dod(item_id: str, body: ToggleDodRequest):
    sprint = toggle_dod_item(item_id, body.done)
    if sprint is None:
        raise HTTPException(status_code=404, detail="DoD-Eintrag nicht gefunden")
    return {"ok": True, "sprint": sprint}


@router.delete("/api/scrum/dod/{item_id}")
def api_delete_dod(item_id: str):
    sprint = delete_dod_item(item_id)
    if sprint is None:
        raise HTTPException(status_code=404, detail="DoD-Eintrag nicht gefunden")
    return {"ok": True, "sprint": sprint}


@router.put("/api/scrum/sprints/{sprint_id}/retro")
def api_save_retro(sprint_id: str, body: SaveRetroRequest):
    sprint = save_retrospective(
        sprint_id,
        went_well=body.went_well,
        to_improve=body.to_improve,
        action_items=body.action_items,
        notes=body.notes,
    )
    if sprint is None:
        raise HTTPException(status_code=404, detail="Sprint nicht gefunden")
    return {"ok": True, "sprint": sprint}
