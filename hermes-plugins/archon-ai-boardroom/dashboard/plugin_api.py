"""Hermes Dashboard Backend API for archon-ai-boardroom (/api/plugins/archon-ai-boardroom/*)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..core import (
    CORE_ROLES,
    STARTER_FRAMEWORKS,
    load_boardroom_history,
    run_boardroom_deliberation,
)

router = APIRouter(tags=["archon-ai-boardroom"])


class DeliberationRequest(BaseModel):
    topic: str
    framework_id: str = "pre_mortem"
    roles: Optional[List[str]] = None


@router.get("/catalog")
def get_catalog() -> Dict[str, Any]:
    return {
        "frameworks": list(STARTER_FRAMEWORKS.values()),
        "roles": list(CORE_ROLES.values()),
    }


@router.get("/history")
def get_history(limit: int = 20) -> Dict[str, Any]:
    return {"items": load_boardroom_history(limit=limit)}


@router.post("/deliberate")
def post_deliberate(body: DeliberationRequest) -> Dict[str, Any]:
    try:
        return run_boardroom_deliberation(
            body.topic,
            framework_id=body.framework_id,
            roles=body.roles,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
