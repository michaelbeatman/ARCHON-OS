"""Werkzeug-Aufrufe ``arcx_activate`` und ``aex__<id>`` fuer die schlanken ARCX-Bausteine."""
from __future__ import annotations

from typing import Any, Dict, Optional, Tuple


async def _call(tool_name: str, args: Dict[str, Any], agent_id: str, run_id: str) -> Optional[Dict[str, Any]]:
    if tool_name != "arcx_activate" and not tool_name.startswith("aex__"):
        return None
    from backend.arcx_self_service import activatable, activate

    if tool_name == "arcx_activate":
        ids = args.get("ids")
        return activate(ids if isinstance(ids, list) else [ids], agent_id, str(args.get("reason") or ""))
    aex_id = tool_name.removeprefix("aex__").replace("_", "-")
    if aex_id not in activatable():
        return None
    from backend.arcx_runtime import execute_aex_plugin

    return await execute_aex_plugin(aex_id, args, {"id": run_id, "agent_id": agent_id})


async def run_arcx_tool(
    tool_name: str, args: Dict[str, Any], *, agent_id: str, session_id: str, run_id: str,
) -> Optional[Tuple[str, Dict[str, Any]]]:
    """``None`` heisst: kein schlanker Baustein, der normale Werkzeugweg entscheidet."""
    res = await _call(tool_name, args, agent_id, run_id)
    if res is None:
        return None
    from backend.tool_runtime import guard_result, record_tool_read_side_effect

    record_tool_read_side_effect(session_id, tool_name)
    verdict = guard_result(tool_name, res, with_status=True)
    guarded = verdict.get("result")
    if str(res.get("status")) != "ok" or str(verdict.get("status") or "").lower() == "error":
        return "error", {
            "status": "error", "source": "arcx", "result": guarded,
            "error": str(res.get("error") or verdict.get("error_code") or "ARCX-Fehler"),
            "error_code": "TOOL_REPORTED_ERROR",
        }
    return "success", {"status": "success", "source": "arcx", "result": guarded}
