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
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.arcx_harness import (
    HarnessError,
    cost_cap_eur,
    new_folder,
    source_folder,
    workspace_roots,
)
from backend.arcx_loader import discover_aex_manifests

logger = logging.getLogger("archon.arcx_chat_runs")

MAX_COST_EUR = 5.0
MAX_MINUTES = 15
_RUN_PREFIX = "wfrun-chat-"
_NODE_ID = "auftrag"
_PROGRAMS = {"claude-code": "claude", "opencode-agent": "opencode", "codex": "codex"}
_PROTOCOLS = {"claude-code": "claude_print", "opencode-agent": "opencode_run", "codex": "codex_exec"}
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
        "Behaupte nicht, dass der Auftrag schon läuft oder fertig ist. Ist der Ordner unklar, frag nach. "
        "Einen neuen Ordner in einem vorhandenen legt Archon nach der Freigabe selbst an, nenne dafür den vollen Pfad.\n"
        "Steht im Verlauf „Nichts gestartet“ und der Nutzer will es noch einmal versuchen, wiederhole genau diesen Block "
        "und delegiere keinen anderen Auftrag.\n"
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
            raise HarnessError("WORKSPACE_NOT_ALLOWED", f"Den Ordner „{text}“ gibt es nicht. Soll er neu entstehen, bitte den vollen Pfad nennen.")
        text = hits.pop()
    return source_folder(text) if os.path.lexists(text) else new_folder(text)


def _plain(prompt: str) -> str:
    """Geschweifte Doppelklammern waeren im Workflow Platzhalter."""
    return prompt.replace("{{", "{ {").replace("}}", "} }")


def build_dag(order: Dict[str, Any], agent_id: str) -> Dict[str, Any]:
    tools = available()
    aex_id = str(order.get("id") or "").strip().lower()
    if aex_id not in tools:
        raise HarnessError("HARNESS_NOT_INSTALLED", f"„{aex_id}“ ist nicht eingeschaltet oder nicht installiert.")
    prompt = str(order.get("prompt") or "").strip()
    if not prompt:
        raise HarnessError("PROMPT_MISSING", "Es fehlt der Auftrag.")
    prompt = _plain(prompt)
    folder = _folder(order.get("workspace_dir"))
    cap = min(MAX_COST_EUR, cost_cap_eur(order, {}))
    params: Dict[str, Any] = {"prompt": prompt, "workspace_dir": str(folder), "max_cost_eur": f"{cap:.2f}"}
    if str(order.get("model") or "").strip():
        params["model"] = str(order["model"]).strip()
    return {
        "id": f"chat-{aex_id}", "title": f"{tools[aex_id]} aus dem Chat", "max_budget_eur": cap,
        "nodes": [{
            "id": _NODE_ID, "type": f"aex:{aex_id}", "title": f"{tools[aex_id]}: {folder.name}",
            "agent_id": str(agent_id or "default"), "max_budget_eur": cap, "require_hitl": True, "plugin_params": params,
            "new_folder": not folder.exists(),
        }],
        "edges": [],
        "inputs": [{"label": "Auftrag", "value": prompt[:120]}],
    }


def launch(order: Dict[str, Any], agent_id: str, started_by: str = "", *, session_id: str = "") -> Dict[str, Any]:
    """Legt den Lauf an. Er haelt vor dem Programmstart fuer die Freigabe des Menschen."""
    from backend.arcx_runtime import check_harness_login
    from backend.workflow_templates import _schedule_dag_execution

    dag = build_dag(order, agent_id)
    run_id = f"{_RUN_PREFIX}{secrets.token_hex(5)}"
    check_harness_login(_PROTOCOLS[dag["id"].removeprefix("chat-")])
    dag["root_ticket_id"] = run_id
    if started_by:
        dag["started_by"] = started_by
    # WP-3 M-01: Session-Taint aus dem ausloesenden Chat auf den neuen Lauf vererben.
    clean_sid = str(session_id or "").strip()
    if clean_sid:
        try:
            from backend.session_taint_guard import get_session_taint, mark_session_tainted

            parent_taint = get_session_taint(clean_sid)
            if parent_taint:
                mark_session_tainted(
                    run_id,
                    source=f"inherited:{parent_taint.get('source') or 'chat'}",
                    reason=f"Vererbt aus kontaminierter Chat-Session {clean_sid}",
                )
                dag["tainted_session"] = True
                dag["taint_source"] = str(parent_taint.get("source") or "chat")
        except Exception as exc:
            logger.warning("[ARCX] Session-Taint-Vererbung fehlgeschlagen: %s", exc)
    _schedule_dag_execution(dag, run_id)
    return dag


def start(order: Dict[str, Any], agent_id: str, *, session_id: str = "") -> str:
    node = launch(order, agent_id, session_id=session_id)["nodes"][0]
    params = node["plugin_params"]
    return (
        f"🧩 **{node['title']}** wartet auf deine Freigabe unter „Freigaben“. Grenze: {params['max_cost_eur']} €, Ordner: `{params['workspace_dir']}`{' (wird dann neu angelegt)' if node['new_folder'] else ''}. "
        "Das Ergebnis erscheint danach wieder unter „Freigaben“, dort kannst du es ansehen und übernehmen."
    )


def is_chat_order(workflow_id: str, run_id: str) -> bool:
    return workflow_id.startswith("chat-") and run_id.startswith(_RUN_PREFIX)


def change_order(run_id: str, *, prompt: str, model: str, max_cost_eur: float, minutes: int, db_path: Optional[str] = None) -> None:
    """Aendert einen wartenden Auftrag. Der Pruefwert aendert sich mit, freigegeben wird also nur der neue Stand."""
    from backend.dag_persistence import _connect, _ledger_tenant

    text = _plain(prompt.strip())
    if not text:
        raise HarnessError("PROMPT_MISSING", "Es fehlt der Auftrag.")
    if not 0.01 <= max_cost_eur <= MAX_COST_EUR or not 1 <= minutes <= MAX_MINUTES:
        raise HarnessError("LIMIT_INVALID", f"Erlaubt sind bis zu {MAX_COST_EUR:.0f} € und {MAX_MINUTES} Minuten.")
    with _connect(db_path) as conn:
        tenant = _ledger_tenant()
        row = conn.execute(
            "SELECT workflow_id, dag_json FROM workflow_runs WHERE tenant_id = ? AND run_id = ? AND status = 'paused'", (tenant, run_id),
        ).fetchone()
        if row is None or not is_chat_order(str(row["workflow_id"]), run_id):
            raise HarnessError("ORDER_NOT_WAITING", "Dieser Auftrag wartet nicht mehr auf eine Freigabe.")
        dag = json.loads(row["dag_json"])
        node = next(n for n in dag["nodes"] if n["id"] == _NODE_ID)
        cap = round(max_cost_eur, 2)
        node["plugin_params"] = {**node["plugin_params"], "prompt": text, "model": model.strip(), "max_cost_eur": f"{cap:.2f}"}
        node.update(max_budget_eur=cap, timeout_sec=minutes * 60)
        dag.update(max_budget_eur=cap, inputs=[{"label": "Auftrag", "value": text[:120]}])
        # Der alte Stand in der Bedingung verhindert, dass ein inzwischen gestarteter Lauf geaendert wird.
        changed = conn.execute(
            "UPDATE workflow_runs SET dag_json = ?, updated_at = ? WHERE tenant_id = ? AND run_id = ? AND status = 'paused' AND dag_json = ?",
            (json.dumps(dag, ensure_ascii=False), time.time(), tenant, run_id, row["dag_json"]),
        ).rowcount
        conn.commit()
    if not changed:
        raise HarnessError("ORDER_NOT_WAITING", "Der Auftrag wurde gerade woanders geändert. Bitte neu laden.")


def receipt_for(reply_text: str, agent_id: str, *, session_id: str = "") -> Optional[str]:
    blocks = _BLOCK_RE.findall(str(reply_text or ""))
    if not blocks:
        return None
    if len(blocks) > 1:
        return "❌ Nichts gestartet: Bitte nur einen Auftrag je Antwort."
    try:
        order = json.loads(blocks[0])
        if not isinstance(order, dict):
            raise ValueError("kein Objekt")
        return start(order, agent_id, session_id=session_id)
    except ValueError:
        return "❌ Nichts gestartet: Der Auftrag war nicht lesbar."
    except HarnessError as exc:
        return f"❌ Nichts gestartet: {exc}"
    except Exception as exc:
        logger.exception("[ARCX] Auftrag aus dem Chat nicht gestartet")
        return f"❌ Nichts gestartet: interner Fehler ({type(exc).__name__})."
