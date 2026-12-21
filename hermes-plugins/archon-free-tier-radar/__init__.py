"""Hermes Agent Unified Plugin Entry — archon-free-tier-radar."""
from __future__ import annotations

from typing import Any, Dict

from .core import recommend_free_model, scan_free_models


def tool_free_tier_scan_models(allow_remote: bool = True) -> Dict[str, Any]:
    """Tool: Scans live $0 OpenRouter :free models and local Ollama models."""
    return scan_free_models(allow_remote=allow_remote)


def tool_free_tier_recommend(task_type: str = "coding", require_local_gdpr: bool = False) -> Dict[str, Any]:
    """Tool: Recommends the strongest $0 model for coding, reasoning, long-context, or local GDPR."""
    return recommend_free_model(task_type=task_type, require_local_gdpr=require_local_gdpr)


def register(registry: Any) -> None:
    if hasattr(registry, "register_tool"):
        registry.register_tool("free_tier_scan_models", tool_free_tier_scan_models)
        registry.register_tool("free_tier_recommend", tool_free_tier_recommend)
