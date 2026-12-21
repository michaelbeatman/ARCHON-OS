"""Hermes Dashboard Backend API for archon-free-tier-radar (/api/plugins/archon-free-tier-radar/*)."""
from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter

from ..core import recommend_free_model, scan_free_models

router = APIRouter(tags=["archon-free-tier-radar"])


@router.get("/models")
def get_free_models(remote: bool = True) -> Dict[str, Any]:
    return scan_free_models(allow_remote=remote)


@router.get("/recommend")
def get_recommendation(task: str = "coding", local_only: bool = False) -> Dict[str, Any]:
    return recommend_free_model(task_type=task, require_local_gdpr=local_only)
