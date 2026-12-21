"""Hermes Agent Unified Plugin Entry — archon-nexus-bridge."""
from __future__ import annotations

from typing import Any, Dict, Optional

from .core import (
    fetch_nexus_catalog,
    install_arcx_extension,
    run_arcx_extension,
)


def tool_arcx_list_catalog(query: str = "") -> Dict[str, Any]:
    """Tool: Searches the open ARCHON-NEXUS extension registry (ARCX v1.1)."""
    cat = fetch_nexus_catalog()
    q = (query or "").strip().lower()
    if q:
        cat["extensions"] = [
            e for e in cat["extensions"]
            if q in f"{e.get('id', '')} {e.get('name', '')} {e.get('description', '')} {e.get('category', '')}".lower()
        ]
        cat["count"] = len(cat["extensions"])
    return cat


def tool_arcx_install_extension(extension_id: str) -> Dict[str, Any]:
    """Tool: Installs an ARCX v1.1 extension from ARCHON-NEXUS with SHA-256 verification."""
    return install_arcx_extension(extension_id)


def tool_arcx_run_extension(
    extension_id: str,
    params: Optional[Dict[str, Any]] = None,
    dry_run: bool = True,
) -> Dict[str, Any]:
    """Tool: Executes (or dry-runs) an installed ARCX v1.1 extension safely."""
    return run_arcx_extension(extension_id, params=params, dry_run=dry_run)


def register(registry: Any) -> None:
    if hasattr(registry, "register_tool"):
        registry.register_tool("arcx_list_catalog", tool_arcx_list_catalog)
        registry.register_tool("arcx_install_extension", tool_arcx_install_extension)
        registry.register_tool("arcx_run_extension", tool_arcx_run_extension)
