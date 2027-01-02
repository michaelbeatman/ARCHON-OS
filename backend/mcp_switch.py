"""Ausschalter fuer die MCP-Schnittstelle (``/mcp``).

Der Stand liegt in einer kleinen Datei im Datenordner. Gesetzt wird er nur ueber
die Admin-Oberflaeche; es gibt bewusst kein MCP-Werkzeug dafuer.
``ARCHON_MCP_DISABLED=1`` schaltet unabhaengig von der Datei ab.
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any, Dict

logger = logging.getLogger("archon.mcp_switch")

_ON = frozenset({"1", "true", "yes", "on"})


def _switch_file() -> Path:
    from backend import db_paths

    return Path(db_paths.APP_DATA_DIR) / "mcp_switch.json"


def env_disabled() -> bool:
    return os.environ.get("ARCHON_MCP_DISABLED", "").strip().lower() in _ON


def mcp_enabled() -> bool:
    """Ohne Datei ist MCP an (bisheriges Verhalten), bei unlesbarer Datei aus."""
    if env_disabled():
        return False
    try:
        return json.loads(_switch_file().read_text(encoding="utf-8"))["enabled"] is True
    except FileNotFoundError:
        return True
    except Exception as exc:
        logger.error("[mcp_switch] Schalterstand unlesbar, MCP bleibt aus: %s", exc)
        return False


def set_mcp_enabled(enabled: bool, actor: str) -> Dict[str, Any]:
    path = _switch_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps({"enabled": bool(enabled), "changed_by": actor}), encoding="utf-8")
    os.replace(tmp, path)
    return status()


def status() -> Dict[str, Any]:
    return {"enabled": mcp_enabled(), "locked_by_env": env_disabled()}
