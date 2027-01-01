"""Claude Code, OpenCode und Codex aus dem Chat beauftragen.

Der Agent haengt einen ``arcx_run``-Block an seine Antwort. Daraus wird ein normaler Workflow-Lauf mit
einem Schritt. Freigabe, Arbeitskopie und Kostengrenze kommen vom vorhandenen Baustein, der Chat kann
nichts davon umgehen: Ohne die Freigabe des Menschen startet kein Programm.
"""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
import shutil
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.arcx_harness import HarnessError, cost_cap_eur, source_folder, workspace_roots
from backend.arcx_loader import discover_aex_manifests

logger = logging.getLogger("archon.arcx_chat_runs")

MAX_COST_EUR = 5.0
_PROGRAMS = {"claude-code": "claude", "opencode-agent": "opencode", "codex": "codex"}
_BLOCK_RE = re.compile(r"```arcx_run[ \t]*\r?\n(.*?)\r?\n```", re.DOTALL | re.IGNORECASE)


def available() -> Dict[str, str]:
    """Eingeschaltete Bausteine, deren Programm wirklich installiert ist."""
    found: Dict[str, str] = {}
    for entry in discover_aex_manifests():
        manifest = entry.get("manifest") or {}
        program = _PROGRAMS.get(str(manifest.get("id") or ""))
        if entry.get("valid") and manifest.get("enabled") and program and shutil.which(program):
            found[str(manifest["id"])] = str(manifest.get("name") or manifest["id"])
    return found


def _folders(limit: int = 20) -> List[str]:
    names: List[str] = []
    for root in dict.fromkeys(workspace_roots()):
        try:
            names += sorted(e.path for e in os.scandir(root) if e.is_dir(follow_symlinks=False) and not e.name.startswith("."))
        except OSError:
            continue
    return list(dict.fromkeys(names))[:limit]


def prompt_for() -> str:
    tools = available()
    if not tools:
        return ""
    return (
        "\n\n=== PROGRAMMIER-AGENTEN ===\n"
        f"Verfügbar: {', '.join(f'{i} ({n})' for i, n in tools.items())}\n"
        "Nur wenn der Nutzer ausdrücklich möchte, dass so ein Programm einen Ordner bearbeitet, hänge genau einen Block an:\n"
        "```arcx_run\n"
        '{"id": "<Kennung von oben>", "workspace_dir": "<Ordner>", "prompt": "<vollständiger Auftrag>", "max_cost_eur": 0.5}\n'
        "```\n"
        "Es arbeitet an einer Kopie und kennt diesen Chat nicht. Der Nutzer gibt den Start selbst frei. "
        "Behaupte nicht, dass der Auftrag schon läuft oder fertig ist. Ist der Ordner unklar, frag nach.\n"
        f"Ordner: {'; '.join(_folders()) or 'keine gefunden'}\n"
    )


def _folder(raw: Any) -> Path:
    """Voller Pfad oder nur der Name eines Ordners direkt in einem erlaubten Bereich."""
    text = str(raw or "").strip()
    if not text:
        raise HarnessError("WORKSPACE_NOT_ALLOWED", "Es fehlt der Ordner.")
    if not re.search(r"[\\/]", text) and text not in (".", ".."):
        hits = {os.path.realpath(p) for p in (os.path.join(r, text) for r in workspace_roots()) if os.path.isdir(p)}
        if len(hits) > 1:
            raise HarnessError("WORKSPACE_NOT_ALLOWED", f"Den Ordner „{text}“ gibt es mehrfach. Bitte den vollen Pfad nennen.")
        if not hits:
            raise HarnessError("WORKSPACE_NOT_ALLOWED", f"Den Ordner „{text}“ gibt es nicht.")
        text = hits.pop()
    return source_folder(text)


def build_dag(order: Dict[str, Any], agent_id: str) -> Dict[str, Any]:
    tools = available()
    aex_id = str(order.get("id") or "").strip().lower()
    if aex_id not in tools:
        raise HarnessError("HARNESS_NOT_INSTALLED", f"„{aex_id}“ ist nicht eingeschaltet oder nicht installiert.")
    prompt = str(order.get("prompt") or "").strip()
    if not prompt:
        raise HarnessError("PROMPT_MISSING", "Es fehlt der Auftrag.")
    # Geschweifte Doppelklammern waeren im Workflow Platzhalter.
    prompt = prompt.replace("{{", "{ {").replace("}}", "} }")
    folder = _folder(order.get("workspace_dir"))
    cap = min(MAX_COST_EUR, cost_cap_eur(order, {}))
    params: Dict[str, Any] = {"prompt": prompt, "workspace_dir": str(folder), "max_cost_eur": f"{cap:.2f}"}
    if str(order.get("model") or "").strip():
        params["model"] = str(order["model"]).strip()
    return {
        "id": f"chat-{aex_id}", "title": f"{tools[aex_id]} aus dem Chat", "max_budget_eur": cap,
        "nodes": [{
            "id": "auftrag", "type": f"aex:{aex_id}", "title": f"{tools[aex_id]}: {folder.name}",
            "agent_id": str(agent_id or "default"), "max_budget_eur": cap, "require_hitl": True, "plugin_params": params,
        }],
        "edges": [],
        "inputs": [{"label": "Auftrag", "value": prompt[:120]}],
    }


def start(order: Dict[str, Any], agent_id: str) -> str:
    from backend.workflow_templates import _schedule_dag_execution

    dag = build_dag(order, agent_id)
    run_id = f"wfrun-chat-{secrets.token_hex(5)}"
    dag["root_ticket_id"] = run_id
    _schedule_dag_execution(dag, run_id)
    node = dag["nodes"][0]
    params = node["plugin_params"]
    return (
        f"🧩 **{node['title']}** wartet auf deine Freigabe unter „Für dich“. Grenze: {params['max_cost_eur']} €, Ordner: `{params['workspace_dir']}`. "
        "Danach siehst du das Ergebnis unter Workflows › Läufe und kannst es dort übernehmen."
    )


def receipt_for(reply_text: str, agent_id: str) -> Optional[str]:
    blocks = _BLOCK_RE.findall(str(reply_text or ""))
    if not blocks:
        return None
    if len(blocks) > 1:
        return "❌ Nichts gestartet: Bitte nur einen Auftrag je Antwort."
    try:
        order = json.loads(blocks[0])
        if not isinstance(order, dict):
            raise ValueError("kein Objekt")
        return start(order, agent_id)
    except ValueError:
        return "❌ Nichts gestartet: Der Auftrag war nicht lesbar."
    except HarnessError as exc:
        return f"❌ Nichts gestartet: {exc}"
    except Exception as exc:
        logger.exception("[ARCX] Auftrag aus dem Chat nicht gestartet")
        return f"❌ Nichts gestartet: interner Fehler ({type(exc).__name__})."
