"""Hermes Dashboard Backend API for archon-governance-kernel (/api/plugins/archon-governance-kernel/*)."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter
from pydantic import BaseModel

from ..core import (
    clear_session_taint,
    export_governance_report,
    get_governance_status,
    issue_warrant,
    set_kill_switch,
)

router = APIRouter(tags=["archon-governance-kernel"])


class KillSwitchReq(BaseModel):
    active: bool
    reason: str = ""


class IssueWarrantReq(BaseModel):
    tool_name: str
    arguments: Optional[Dict[str, Any]] = None
    ttl_sec: int = 300
    reason: str = ""


class ClearTaintReq(BaseModel):
    session_id: str


@router.get("/status")
def api_status() -> Dict[str, Any]:
    return get_governance_status()


@router.post("/killswitch")
def api_killswitch(body: KillSwitchReq) -> Dict[str, Any]:
    return set_kill_switch(body.active, reason=body.reason)


@router.post("/warrants/issue")
def api_issue_warrant(body: IssueWarrantReq) -> Dict[str, Any]:
    return issue_warrant(body.tool_name, body.arguments, ttl_sec=body.ttl_sec, reason=body.reason)


@router.post("/taint/clear")
def api_clear_taint(body: ClearTaintReq) -> Dict[str, Any]:
    return clear_session_taint(body.session_id)


@router.get("/report")
def api_report() -> Dict[str, Any]:
    return {"markdown": export_governance_report()}
