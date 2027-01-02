"""Ergebnisse von Agenten-Programmen, die noch nicht uebernommen sind, und ueberholte Fehlschlaege.

Die Liste unter „Freigaben“ wird oft abgefragt: ein Datenbankzugriff, je Treffer zwei Dateipruefungen.
"""
from __future__ import annotations

import datetime
import json
import logging
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend import arcx_harness_apply as apply
from backend.arcx_harness import RECORD_NAME
from backend.runtime_hooks import resolve_hook

logger = logging.getLogger("archon.harness_pending")

_DISMISSED_NAME = "verworfen.json"
_MAX_AGE_DAYS = 30
_LIMIT = 50


def _dag() -> Any:
    return resolve_hook("backend.dag_persistence", "_connect"), resolve_hook("backend.dag_persistence", "_ledger_tenant")


def _open_result(output_json: str) -> Optional[Path]:
    """Ergebnisordner, falls dort geaenderte Dateien noch auf eine Entscheidung warten."""
    try:
        folder = apply.result_dir_from_patch(str(json.loads(output_json).get("patch_path") or ""))
        if (folder / apply.DONE_NAME).exists() or (folder / _DISMISSED_NAME).exists():
            return None
        return folder if json.loads((folder / RECORD_NAME).read_text(encoding="utf-8")).get("files") else None
    except (apply.ApplyError, OSError, ValueError, AttributeError):
        return None


def pending_items() -> List[Dict[str, Any]]:
    """Ein Eintrag je fertigem Schritt mit nicht uebernommenen Aenderungen, neueste zuerst."""
    connect, ledger_tenant = _dag()
    with connect() as conn:
        tenant = ledger_tenant()
        rows = conn.execute(
            "SELECT s.run_id, s.node_id, s.output_json, s.updated_at, r.dag_json FROM workflow_node_states s "
            "JOIN workflow_runs r ON r.tenant_id = s.tenant_id AND r.run_id = s.run_id "
            "WHERE s.tenant_id = ? AND s.updated_at > ? AND s.status = 'completed' "
            "AND s.output_json LIKE '%\"patch_path\"%' ORDER BY s.updated_at DESC LIMIT ?",
            (tenant, time.time() - _MAX_AGE_DAYS * 86400, _LIMIT),
        ).fetchall()
    items = []
    for row in rows:
        if _open_result(str(row["output_json"])) is None:
            continue
        dag = json.loads(row["dag_json"] or "{}")
        node: Dict[str, Any] = next((n for n in dag.get("nodes") or [] if n.get("id") == row["node_id"]), {})
        title = str(node.get("title") or dag.get("title") or row["node_id"])
        items.append({
            "id": f"changes:{row['run_id']}:{row['node_id']}", "source": "changes", "title": title, "topic": title,
            "run_id": row["run_id"], "node_id": row["node_id"], "actions": ["freigeben"],
            "instruction": "Dateien geändert. Ansehen und übernehmen.", "step": 0, "steps_total": 0,
            "parts": [], "ready": True, "warnings": 0,
            "created_at": datetime.datetime.fromtimestamp(row["updated_at"], datetime.timezone.utc).isoformat(),
        })
    return items


def dismiss_changes(run_id: str, node_id: str, actor: str) -> None:
    """Nimmt ein Ergebnis aus „Freigaben“. Es wird nichts geloescht, uebernehmen geht weiter unter Laeufe."""
    folder = apply.result_dir_of(run_id, node_id)
    (folder / _DISMISSED_NAME).write_text(json.dumps({"by": actor}, ensure_ascii=False), encoding="utf-8")


def _order_of(dag_json: str) -> Optional[tuple[str, str]]:
    for node in json.loads(dag_json or "{}").get("nodes") or []:
        params = node.get("plugin_params") or {}
        if params.get("prompt") and params.get("workspace_dir"):
            return str(params["prompt"]), str(params["workspace_dir"])
    return None


def succeeded_later(run_id: str) -> bool:
    """Hat derselbe Auftrag (Text und Ordner) nach diesem Lauf geklappt?"""
    connect, ledger_tenant = _dag()
    with connect() as conn:
        tenant = ledger_tenant()
        failed = conn.execute(
            "SELECT workflow_id, dag_json, created_at FROM workflow_runs WHERE tenant_id = ? AND run_id = ?", (tenant, run_id),
        ).fetchone()
        order = _order_of(failed["dag_json"]) if failed else None
        if order is None:
            return False
        later = conn.execute(
            "SELECT dag_json FROM workflow_runs WHERE tenant_id = ? AND workflow_id = ? AND status = 'completed' "
            "AND created_at > ? ORDER BY created_at DESC LIMIT ?",
            (tenant, failed["workflow_id"], failed["created_at"], _LIMIT),
        ).fetchall()
    return any(_order_of(row["dag_json"]) == order for row in later)


def retry_failed_order(task_id: str) -> str:
    """Legt einen fehlgeschlagenen Chat-Auftrag neu an. Er wartet wieder auf die Freigabe, die alte Karte geht weg."""
    entry = ((resolve_hook("backend.kanban_sidecar", "load_kanban_meta")() or {}).get("tasks") or {}).get(task_id) or {}
    run_id = str((entry.get("decision") or {}).get("ref_id") or "").partition(":")[0]
    connect, ledger_tenant = _dag()
    with connect() as conn:
        row = conn.execute("SELECT workflow_id, dag_json FROM workflow_runs WHERE tenant_id = ? AND run_id = ?", (ledger_tenant(), run_id)).fetchone()
    if row is None or not resolve_hook("backend.arcx_chat_runs", "is_chat_order")(str(row["workflow_id"]), run_id):
        raise apply.ApplyError(409, "Diesen Auftrag bitte unter Workflows neu starten.")
    node = json.loads(row["dag_json"])["nodes"][0]
    # Vorher pruefen: Ein zweiter Klick legt so keinen zweiten Auftrag an.
    if not resolve_hook("backend.for_you", "is_failed_order")(task_id):
        raise apply.ApplyError(409, "Diese Meldung gibt es nicht mehr.")
    order = {**node["plugin_params"], "id": str(node["type"]).removeprefix("aex:")}
    # Scheitert das Anlegen, bleibt die alte Meldung stehen.
    started = resolve_hook("backend.arcx_chat_runs", "launch")(order, str(node.get("agent_id") or ""))
    resolve_hook("backend.for_you", "dismiss_failed_order")(task_id)
    return str(started["root_ticket_id"])
