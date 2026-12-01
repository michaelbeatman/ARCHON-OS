from fastapi import Depends as _ArchonDepends
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes, require_admin_or_503
"""Router /api/security — ausgelagerte Routen.

Automatisch aus main.py extrahiert (Critical-Hardening / Modularisierung).
Enthaelt nur Endpunkte ohne Abhaengigkeit zu main.py-Interna; gemeinsame
Helfer kommen aus archon.core.runtime.
"""

import asyncio
import datetime
import json
import os
import re
import sys
import time
from typing import Any, Dict, List, Optional, cast

import httpx
import yaml
from fastapi import APIRouter, Body, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import core_dispatcher  # noqa: F401
from archon.core.runtime import (  # noqa: F401
    WORKSPACE_DIR, MEMORY_DIR, DATA_DIR, SETTINGS_FILE, OBSIDIAN_VAULT_DIR,
    add_ticker, broadcast_event, ticker_entries, _load_json, _save_json,
    atomic_write_json,
)

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


# P0 / API_VALIDATION_ROADMAP Etappe 2c — extra="ignore" bewahrt Client-Kompatibilitaet.
class _SecurityRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")


class MaskSecretsRequest(_SecurityRequest):
    text: str = ""


class PiiScrubRequest(_SecurityRequest):
    text: str = ""
    session_id: str = ""


class PiiRehydrateRequest(_SecurityRequest):
    response_text: str = ""
    session_id: str = ""
    vault_map: Optional[Dict[str, Any]] = None


class EgressCheckRequest(_SecurityRequest):
    url: str = ""
    agent_id: str = "agent-worker"


class EgressSpecPreviewRequest(_SecurityRequest):
    """M119: Dry-Run-Vorschau — Profil und/oder DAG-Spec, mindestens eines davon."""

    profile: Optional[Dict[str, Any]] = None
    dag_def: Optional[Dict[str, Any]] = None


class RbacCheckRequest(_SecurityRequest):
    role: str = "researcher"
    tool_name: str = "read_file"
    target_path: str = ""


class LintOutputRequest(_SecurityRequest):
    output_text: str = ""


class ExecutionReceiptIssueRequest(_SecurityRequest):
    task_id: str = "task-01"
    agent_role: str = "backend_architect"
    model_used: str = "deepseek/deepseek-chat"
    prompt_tokens: int = Field(default=500, ge=0)
    completion_tokens: int = Field(default=250, ge=0)
    cost_usd: float = Field(default=0.0012, ge=0)
    tools_invoked: List[str] = Field(default_factory=list)


@router.post("/api/security/mask-secrets")
def api_mask_secrets(payload: MaskSecretsRequest = Body(...)):
    data = payload.model_dump()
    from backend.secret_masker import mask_sensitive_text
    masked, count = mask_sensitive_text(data.get("text", ""))
    return {"status": "success", "masked_text": masked, "redacted_count": count}


@router.post("/api/security/pii-scrub")
def api_pii_scrub(payload: PiiScrubRequest = Body(...)):
    data = payload.model_dump()
    from backend.pii_scrubber import pii_scrubber
    return pii_scrubber.scrub_text(
        text=data.get("text", ""),
        session_id=data.get("session_id", "")
    )


@router.post("/api/security/pii-rehydrate")
def api_pii_rehydrate(request: Request, payload: PiiRehydrateRequest = Body(...)):
    require_admin_or_503(request)
    data = payload.model_dump()
    from backend.pii_scrubber import pii_scrubber
    return pii_scrubber.rehydrate_text(
        response_text=data.get("response_text", ""),
        session_id=data.get("session_id", ""),
        custom_vault=cast(Dict[str, str], data.get("vault_map"))
    )


@router.post("/api/security/egress-check")
def api_egress_firewall_check(payload: EgressCheckRequest = Body(...)):
    data = payload.model_dump()
    from backend.egress_firewall import egress_firewall
    return egress_firewall.check_url(
        target_url=data.get("url", ""),
        agent_id=data.get("agent_id", "agent-worker")
    )


@router.post("/api/security/egress-spec-preview")
def api_egress_spec_preview(request: Request, payload: EgressSpecPreviewRequest = Body(...)):
    """M119: Egress-Vorschau (Dry-Run) — Hosts statisch ableiten, Policy nur lesen."""
    require_admin_or_503(request)
    from backend.egress_spec_extractor import (
        extract_egress_from_dag,
        extract_egress_from_profile,
    )

    profile, dag_def = payload.profile, payload.dag_def
    if not isinstance(profile, dict) and not isinstance(dag_def, dict):
        raise HTTPException(
            status_code=422,
            detail="Mindestens eines der Felder 'profile' oder 'dag_def' ist erforderlich.",
        )

    sections: Dict[str, Any] = {}
    if isinstance(profile, dict):
        sections["profile"] = extract_egress_from_profile(profile)
    if isinstance(dag_def, dict):
        sections["dag"] = extract_egress_from_dag(dag_def)

    policy = _read_egress_policy()
    hosts = [h for section in sections.values() for h in section["hosts"]]
    for host in hosts:
        host["global_policy_verdict"] = _egress_host_verdict(host["host"], policy)

    summary: Dict[str, Any] = {"host_count": len(hosts)}
    for verdict in ("allowed", "blocked", "local"):
        summary[verdict] = sum(1 for h in hosts if h["global_policy_verdict"] == verdict)
    summary["has_external_egress"] = any(not h["is_local"] for h in hosts)
    return {
        "status": "success",
        "mode": "dry_run",
        "policy": policy,
        "summary": summary,
        "hosts": hosts,
        "sections": sections,
    }


def _read_egress_policy() -> Dict[str, Any]:
    """Aktive Egress-Policy nur lesen — keine Checks, keine Audit-Eintraege."""
    try:
        from backend.autonomy_settings import get_module_config
        cfg = get_module_config("egress_firewall")
    except Exception:
        cfg = {}
    allowlist = [str(d).lower().strip() for d in cfg.get("allowed_domains", [])]
    zero_strict = False
    try:
        from backend.privacy_router import get_privacy_config
        zero_strict = bool(get_privacy_config().get("zero_egress_strict", False))
    except Exception:
        zero_strict = os.environ.get("PRIVACY_ZERO_EGRESS", "").strip().lower() in (
            "1", "true", "yes", "on"
        )
    return {
        "enabled": bool(cfg.get("enabled", True)),
        "default_policy": str(cfg.get("default_policy", "allowlist_only")),
        "allowed_domains": allowlist,
        "block_raw_ip_egress": bool(cfg.get("block_raw_ip_egress", True)),
        "zero_egress_strict": zero_strict,
    }


def _egress_host_verdict(host: str, policy: Dict[str, Any]) -> str:
    """``allowed`` | ``blocked`` | ``local`` — gleiche Regeln wie die Firewall, ohne Effekte."""
    from backend.egress_spec_extractor import is_local_host

    if is_local_host(host):
        return "local"
    pure_host = host.split("]")[0].strip("[") if host.startswith("[") else host.split(":")[0]
    if not pure_host:
        return "blocked"
    if policy["zero_egress_strict"] or not policy["enabled"]:
        return "blocked"
    raw_ip = pure_host.replace(".", "").isdigit() and pure_host.count(".") == 3
    if policy["block_raw_ip_egress"] and raw_ip and pure_host != "127.0.0.1":
        return "blocked"
    for domain in policy["allowed_domains"]:
        if domain and (pure_host == domain or pure_host.endswith(f".{domain}")):
            return "allowed"
    return "blocked"


@router.get("/api/security/egress-logs")
def api_egress_firewall_logs(request: Request, limit: int = 25):
    require_admin_or_503(request)  # Audit-Endpunkt: Admin only
    from backend.egress_firewall import egress_firewall
    return {"status": "success", "logs": egress_firewall.get_logs(limit=limit)}


@router.post("/api/security/rbac-check")
def api_rbac_jail_check(payload: RbacCheckRequest = Body(...)):
    data = payload.model_dump()
    from backend.agent_rbac_jail import agent_rbac_jail
    return agent_rbac_jail.check_access(
        role=data.get("role", "researcher"),
        tool_name=data.get("tool_name", "read_file"),
        target_path=data.get("target_path", "")
    )


@router.post("/api/security/lint-output")
def api_lint_agent_output(payload: LintOutputRequest = Body(...)):
    data = payload.model_dump()
    from backend.output_policy_linter import output_policy_linter
    return output_policy_linter.lint_and_clean(
        output_text=data.get("output_text", "")
    )


@router.post("/api/security/receipts/issue")
def api_issue_execution_receipt(request: Request, payload: ExecutionReceiptIssueRequest = Body(...)):
    require_admin_or_503(request)  # RBAC: Audit v3 Befund 2.2
    data = payload.model_dump()
    from backend.execution_receipt_ledger import execution_receipt_ledger
    return execution_receipt_ledger.issue_receipt(
        task_id=data.get("task_id", "task-01"),
        agent_role=data.get("agent_role", "backend_architect"),
        model_used=data.get("model_used", "deepseek/deepseek-chat"),
        prompt_tokens=int(data.get("prompt_tokens", 500)),
        completion_tokens=int(data.get("completion_tokens", 250)),
        cost_usd=float(data.get("cost_usd", 0.0012)),
        tools_invoked=data.get("tools_invoked", [])
    )


@router.get("/api/security/receipts/verify")
def api_verify_execution_receipts(request: Request):
    require_admin_or_503(request)  # Audit-Endpunkt: Admin only
    from backend.execution_receipt_ledger import execution_receipt_ledger
    return execution_receipt_ledger.verify_chain_integrity()
