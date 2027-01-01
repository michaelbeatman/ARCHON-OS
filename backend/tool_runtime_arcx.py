"""Werkzeug-Aufrufe ``arcx_activate`` und ``aex__<id>`` fuer die schlanken ARCX-Bausteine.

Ruft ``slim_tools`` direkt auf: ``arcx_runtime`` importiert ``tool_runtime``, das waere ein Kreis.
"""
from __future__ import annotations

import re
from typing import Any, Callable, Dict, Optional, Tuple


async def _call(tool_name: str, args: Dict[str, Any], agent_id: str, run_id: str) -> Optional[Dict[str, Any]]:
    if tool_name != "arcx_activate" and not tool_name.startswith("aex__"):
        return None
    from backend.arcx_self_service import activatable, activate

    if tool_name == "arcx_activate":
        ids = args.get("ids")
        return activate(ids if isinstance(ids, list) else [str(ids or "")], agent_id, str(args.get("reason") or ""))
    aex_id = tool_name.removeprefix("aex__").replace("_", "-")
    manifest = activatable().get(aex_id)
    if manifest is None:
        return None
    if not manifest.get("enabled"):
        return {"status": "blocked", "error": f"Der Baustein {aex_id} ist aus. CEO oder Default können ihn mit arcx_activate einschalten."}
    from backend.arcx_loader import WORKSPACE_DIR, AexManifest, resolve_aex_credential_values
    from backend.arcx_local import slim_tools

    run = re.sub(r"[^a-zA-Z0-9_-]+", "_", run_id)[:64] or "run"
    folder = WORKSPACE_DIR / "agent_workspace" / "01_PROJEKTE" / "default" / "02_Arbeitsdaten" / run / aex_id
    folder.mkdir(parents=True, exist_ok=True)
    return await slim_tools.run_aex(
        args, manifest.get("settings") or {}, str(folder), node={"agent_id": agent_id},
        credentials=resolve_aex_credential_values(AexManifest.model_validate(manifest)))


async def run_arcx_tool(
    tool_name: str, args: Dict[str, Any], *, agent_id: str, run_id: str, guard: Callable[..., Dict[str, Any]],
) -> Optional[Tuple[str, Dict[str, Any]]]:
    """``None`` heisst: kein schlanker Baustein, der normale Werkzeugweg entscheidet."""
    res = await _call(tool_name, args, agent_id, run_id)
    if res is None:
        return None
    verdict = guard(tool_name, res, with_status=True)
    guarded = verdict.get("result")
    if str(res.get("status")) != "ok" or str(verdict.get("status") or "").lower() == "error":
        return "error", {
            "status": "error", "source": "arcx", "result": guarded,
            "error": str(res.get("error") or verdict.get("error_code") or "ARCX-Fehler"),
            "error_code": "TOOL_REPORTED_ERROR",
        }
    return "success", {"status": "success", "source": "arcx", "result": guarded}
