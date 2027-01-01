"""CEO und Default duerfen die schlanken ARCX-Bausteine bei Bedarf selbst einschalten.

Gilt nur fuer Bausteine, die auf ``slim_tools`` laufen und nichts loeschen oder nach aussen veraendern koennen.
Zugaenge, bezahlte Bausteine und solche mit nicht umkehrbaren Schritten bleiben Sache des Menschen.
"""
from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.arcx_loader import AEX_ROOT_DIR, toggle_aex_manifest

logger = logging.getLogger("archon.arcx_self_service")

# executive_decision_architect ist der CEO, "robert" sein zweiter Profilname.
ACTIVATORS = frozenset({"default", "executive_decision_architect", "robert"})
_MODULE = "backend.arcx_local.slim_tools"
_BLOCK_RE = re.compile(r"```arcx_activate\s*\n(.*?)\n```", re.DOTALL | re.IGNORECASE)


def activatable(root_dir: Optional[Path] = None) -> Dict[str, Dict[str, Any]]:
    found: Dict[str, Dict[str, Any]] = {}
    for path in sorted((Path(root_dir) if root_dir else AEX_ROOT_DIR).glob("*/arcx.json")):
        try:
            manifest = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if (manifest.get("adapter", {}).get("module_path") == _MODULE
                and manifest.get("safety", {}).get("side_effects") in ("read_only", "write_reversible")):
            found[path.parent.name] = manifest
    return found


def activate(ids: List[str], agent_id: str, reason: str = "", *, root_dir: Optional[Path] = None) -> Dict[str, Any]:
    actor = str(agent_id or "").strip()
    if actor not in ACTIVATORS:
        return {"status": "blocked", "error": "Nur CEO und Default dürfen Bausteine einschalten.", "activated": []}
    allowed = activatable(root_dir)
    done: List[str] = []
    refused: List[str] = []
    for raw in ids:
        aex_id = str(raw or "").strip().lower()
        if aex_id not in allowed:
            refused.append(aex_id)
            continue
        toggle_aex_manifest(aex_id, True, root_dir=root_dir)
        done.append(aex_id)
    if done:
        try:
            from backend.audit_log import chained_audit_log

            chained_audit_log.record_event("arcx_self_service", "arcx_activated", actor, {"ids": done, "reason": reason[:300]})
        except Exception as exc:
            logger.warning("[ARCX] Aktivierung ohne Audit-Eintrag: %s", exc)
    return {"status": "ok" if done else "error", "activated": done, "refused": refused,
            **({} if done else {"error": "Keiner dieser Bausteine darf selbst eingeschaltet werden."})}


def prompt_for(agent_id: str) -> str:
    if str(agent_id or "").strip() not in ACTIVATORS:
        return ""
    tools = "; ".join(f"{i} ({m.get('name')}){'' if m.get('enabled') else ' [aus]'}" for i, m in activatable().items())
    return (
        "\n\n=== SCHLANKE ARCX-BAUSTEINE ===\n"
        f"Verfügbar: {tools}\n"
        "Bei Bedarf darfst du sie selbst einschalten. Hänge dafür genau diesen Block an:\n"
        "```arcx_activate\n"
        '{"ids": ["duckdb"], "reason": "<kurze Begründung>"}\n'
        "```\n"
        "Eingeschaltete Bausteine laufen in Workflows als Schritt `aex:<id>` und als Werkzeug `aex__<id>`.\n"
    )


def receipt_for(reply_text: str, agent_id: str) -> Optional[str]:
    notices: List[str] = []
    for raw in _BLOCK_RE.findall(str(reply_text or "")):
        try:
            data = json.loads(raw.strip())
            ids = data["ids"]
            assert isinstance(ids, list)
        except Exception:
            notices.append("❌ Baustein-Block nicht lesbar. Es wurde nichts eingeschaltet.")
            continue
        res = activate(ids, agent_id, str(data.get("reason") or ""))
        if res.get("activated"):
            notices.append(f"🧩 Eingeschaltet: {', '.join(res['activated'])}")
        else:
            notices.append(f"❌ Nichts eingeschaltet: {res.get('error')}")
    return "\n".join(notices) or None
