"""ARCX-Manifeste für Bausteine, deren Code schon im Workflow-Kern liegt (FFmpeg, TTS, Suno, Bild, Kalender, n8n).

``settings.workflow_node`` nennt den Baustein. Der Aufruf geht durch dieselbe Prüfung wie ein Workflow-Schritt.
"""
from __future__ import annotations

from typing import Any, Dict, Mapping


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    from backend.workflow_node_plugins import execute_workflow_node_plugin

    result = await execute_workflow_node_plugin(str(settings["workflow_node"]), {**node, "plugin_params": inputs}, {})
    return {**result, "status": "ok"} if result.get("status") == "success" else result
