"""Hermes Dashboard Backend API for archon-eu-guard (/api/plugins/archon-eu-guard/*)."""
from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter
from pydantic import BaseModel

from ..core import (
    evaluate_llm_call,
    load_guard_config,
    read_recent_audit_events,
    save_guard_config,
    verify_audit_chain,
)

router = APIRouter(tags=["archon-eu-guard"])


class ConfigPatch(BaseModel):
    mode: str | None = None
    allow_eu_cloud: bool | None = None
    fallback_provider: str | None = None
    fallback_model: str | None = None


class CheckRequest(BaseModel):
    prompt: str
    provider: str = "openai"
    model: str = ""


@router.get("/status")
def get_status() -> Dict[str, Any]:
    return {
        "config": load_guard_config(),
        "audit": verify_audit_chain(),
        "recent": read_recent_audit_events(20),
    }


@router.post("/config")
def post_config(body: ConfigPatch) -> Dict[str, Any]:
    cfg = save_guard_config(body.model_dump(exclude_none=True))
    return {"status": "ok", "config": cfg}


@router.post("/check")
def post_check(body: CheckRequest) -> Dict[str, Any]:
    return evaluate_llm_call(body.prompt, provider=body.provider, model=body.model)
