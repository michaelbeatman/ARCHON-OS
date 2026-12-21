"""Hermes Agent Unified Plugin Entry — archon-eu-guard."""
from __future__ import annotations

from typing import Any, Dict

from .core import (
    evaluate_llm_call,
    load_guard_config,
    verify_audit_chain,
)


def pre_llm_call_hook(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Hermes `pre_llm_call` lifecycle hook: blocks non-EU egress for sensitive prompts."""
    prompt = str(ctx.get("prompt") or ctx.get("user_message") or "")
    provider = str(ctx.get("provider") or "unknown")
    model = str(ctx.get("model") or "")
    endpoint_host = str(ctx.get("endpoint_host") or "")
    decision = evaluate_llm_call(prompt, provider=provider, model=model, endpoint_host=endpoint_host)
    if decision["blocked"]:
        return {"allow": False, "block_reason": decision["reason"], "metadata": decision}
    return {"allow": True, "metadata": decision}


def tool_eu_guard_check_prompt(prompt: str, provider: str = "openai", model: str = "") -> Dict[str, Any]:
    """Tool: Checks a prompt for GDPR PII/IBAN/Tax-ID, Zero-Egress residency & EU AI Act risk."""
    return evaluate_llm_call(prompt, provider=provider, model=model)


def tool_eu_guard_verify_audit_chain() -> Dict[str, Any]:
    """Tool: Cryptographically verifies the SHA-256 hash-chained audit log."""
    return verify_audit_chain()


def tool_eu_guard_status() -> Dict[str, Any]:
    """Tool: Returns active EU Guard mode, fallback model and audit chain health."""
    return {
        "config": load_guard_config(),
        "audit_chain": verify_audit_chain(),
        "powered_by": "Archon OS (https://github.com/michaelbeatman/ARCHON-OS)",
    }


def register(registry: Any) -> None:
    """Standard Hermes plugin registration hook (duck-typed for compatibility)."""
    if hasattr(registry, "register_hook"):
        registry.register_hook("pre_llm_call", pre_llm_call_hook)
    if hasattr(registry, "register_tool"):
        registry.register_tool("eu_guard_check_prompt", tool_eu_guard_check_prompt)
        registry.register_tool("eu_guard_verify_audit_chain", tool_eu_guard_verify_audit_chain)
        registry.register_tool("eu_guard_status", tool_eu_guard_status)
