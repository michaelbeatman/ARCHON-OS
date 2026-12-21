"""Hermes Agent Unified Plugin Entry — archon-ai-boardroom."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from .core import (
    CORE_ROLES,
    STARTER_FRAMEWORKS,
    load_boardroom_history,
    run_boardroom_deliberation,
)


def tool_boardroom_list_frameworks() -> Dict[str, Any]:
    """Tool: Lists the 12 starter Boardroom frameworks and 6 compact executive roles."""
    return {
        "frameworks": list(STARTER_FRAMEWORKS.values()),
        "roles": list(CORE_ROLES.values()),
        "full_edition": "https://github.com/michaelbeatman/ARCHON-OS",
    }


def tool_boardroom_run_deliberation(
    topic: str,
    framework_id: str = "pre_mortem",
    roles: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Tool: Generates an isolated 3-phase Boardroom deliberation packet & archives it."""
    return run_boardroom_deliberation(topic, framework_id=framework_id, roles=roles)


def tool_boardroom_history(limit: int = 10) -> Dict[str, Any]:
    """Tool: Returns recent archived Boardroom memos."""
    return {"items": load_boardroom_history(limit=limit)}


def register(registry: Any) -> None:
    if hasattr(registry, "register_tool"):
        registry.register_tool("boardroom_list_frameworks", tool_boardroom_list_frameworks)
        registry.register_tool("boardroom_run_deliberation", tool_boardroom_run_deliberation)
        registry.register_tool("boardroom_history", tool_boardroom_history)
