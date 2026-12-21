"""Hermes Agent Unified Plugin Entry — archon-governance-kernel."""
from __future__ import annotations

from typing import Any, Dict, Optional

from .core import (
    evaluate_tool_call,
    export_governance_report,
    finalize_effect,
    get_governance_status,
    issue_warrant,
    mark_session_tainted,
    set_kill_switch,
)


def pre_tool_call_hook(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Hermes `pre_tool_call` hook: enforces Kill-Switch, Taint Guard, Warrants & Effect-Ledger."""
    res = evaluate_tool_call(
        tool_name=str(ctx.get("tool_name") or ""),
        arguments=ctx.get("arguments") or {},
        session_id=str(ctx.get("session_id") or "default"),
        warrant_id=ctx.get("warrant_id"),
        idempotency_key=ctx.get("idempotency_key"),
    )
    if not res["allowed"]:
        return {"allow": False, "block_reason": res["reason"], "metadata": res}
    return {"allow": True, "metadata": res}


def post_tool_call_hook(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Hermes `post_tool_call` hook: finalizes Effect-Ledger entries after execution."""
    key = ctx.get("idempotency_key")
    if key:
        status = "FAILED" if ctx.get("error") else "COMMITTED"
        try:
            finalize_effect(str(key), status, str(ctx.get("result_summary") or ""))
        except KeyError:
            pass
    return {"ok": True}


def tool_governance_status() -> Dict[str, Any]:
    return get_governance_status()


def tool_governance_issue_warrant(
    tool_name: str,
    arguments: Optional[Dict[str, Any]] = None,
    ttl_sec: int = 300,
    reason: str = "",
) -> Dict[str, Any]:
    return issue_warrant(tool_name, arguments, ttl_sec=ttl_sec, reason=reason)


def tool_governance_check_tool_call(
    tool_name: str,
    arguments: Optional[Dict[str, Any]] = None,
    session_id: str = "default",
    warrant_id: Optional[str] = None,
    idempotency_key: Optional[str] = None,
) -> Dict[str, Any]:
    return evaluate_tool_call(
        tool_name,
        arguments,
        session_id=session_id,
        warrant_id=warrant_id,
        idempotency_key=idempotency_key,
    )


def tool_governance_mark_tainted(session_id: str, source_tool: str = "external_input") -> Dict[str, Any]:
    return mark_session_tainted(session_id, source_tool)


def tool_governance_toggle_killswitch(active: bool, reason: str = "") -> Dict[str, Any]:
    return set_kill_switch(active, reason=reason)


def tool_governance_export_report() -> Dict[str, Any]:
    return {"markdown": export_governance_report()}


def register(registry: Any) -> None:
    if hasattr(registry, "register_hook"):
        registry.register_hook("pre_tool_call", pre_tool_call_hook)
        registry.register_hook("post_tool_call", post_tool_call_hook)
    if hasattr(registry, "register_tool"):
        registry.register_tool("governance_status", tool_governance_status)
        registry.register_tool("governance_issue_warrant", tool_governance_issue_warrant)
        registry.register_tool("governance_check_tool_call", tool_governance_check_tool_call)
        registry.register_tool("governance_mark_tainted", tool_governance_mark_tainted)
        registry.register_tool("governance_toggle_killswitch", tool_governance_toggle_killswitch)
        registry.register_tool("governance_export_report", tool_governance_export_report)
