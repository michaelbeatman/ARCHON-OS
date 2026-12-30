"""Kanonischer Inhalts-Pruefwert (SHA-256) fuer HITL-Freigaben (Paket 2).

Bindet angezeigten Inhalt (Befehl, Text, Ziel, Kosten, Ersteller) an den
Passkey-Nachweis und prueft vor der Ausfuehrung erneut auf Aenderungen.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import sqlite3
import sys
from typing import Any, Dict, Mapping, Optional

logger = logging.getLogger("archon.approval_content_hash")


def sha256_canonical(payload: Any) -> str:
    """Bildet einen deterministischen SHA-256-Hex-Digest ueber kanonisches JSON."""
    encoded = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _lookup_install_proposal(permission_id: str) -> Dict[str, Any]:
    pid = str(permission_id or "").strip()
    if not pid:
        return {}
    try:
        from backend.tool_permission_manager import ToolPermissionManager

        items = ToolPermissionManager().list_proposals()
        for row in items:
            if str(row.get("id") or "") == pid:
                return {
                    "tool_name": str(row.get("tool_name") or ""),
                    "command": str(row.get("command") or ""),
                    "package_manager": str(row.get("package_manager") or ""),
                }
    except Exception as exc:
        logger.debug("[ContentHash] Install-Vorschlag %s nicht lesbar: %s", pid, exc)
    return {}


def content_hash_for_gate(gate: Mapping[str, Any]) -> str:
    """Pruefwert fuer ein Permission-Gate (config/permission_gates.json)."""
    raw_payload = gate.get("payload")
    payload = raw_payload if isinstance(raw_payload, Mapping) else {}
    kind = str(gate.get("kind") or "").strip()
    install_info: Dict[str, Any] = {}
    if kind == "paket_installation":
        install_info = _lookup_install_proposal(str(payload.get("permission_id") or ""))
    canonical = {
        "source": "permission_gate",
        "id": str(gate.get("id") or "").strip(),
        "kind": kind,
        "detail": str(gate.get("detail") or ""),
        "requested_by": str(gate.get("requested_by") or ""),
        "payload": dict(payload),
        "install": install_info,
    }
    return sha256_canonical(canonical)


def content_hash_for_approval_request(row: Mapping[str, Any]) -> str:
    """Pruefwert fuer eine Zeile aus ``approval_requests``."""
    raw_payload = row.get("payload_json")
    if raw_payload is None:
        raw_payload = row.get("payload")
    if isinstance(raw_payload, str) and raw_payload.strip():
        try:
            parsed_payload: Any = json.loads(raw_payload)
        except Exception:
            parsed_payload = raw_payload
    else:
        parsed_payload = raw_payload if raw_payload is not None else {}
    canonical = {
        "source": "approval_request",
        "id": str(row.get("id") or "").strip(),
        "domain": str(row.get("domain") or "").strip(),
        "title": str(row.get("title") or ""),
        "amount": float(row.get("amount") or 0.0),
        "currency": str(row.get("currency") or ""),
        "reference_id": str(row.get("reference_id") or ""),
        "requester_id": str(row.get("requester_id") or row.get("created_by") or ""),
        "payload": parsed_payload,
    }
    return sha256_canonical(canonical)


def content_hash_for_decision(
    task_id: str,
    dec: Mapping[str, Any],
    *,
    gate: Optional[Mapping[str, Any]] = None,
    gate_context: Optional[Mapping[str, Any]] = None,
    task_row: Optional[Mapping[str, Any]] = None,
) -> str:
    """Pruefwert fuer einen Decision-Block (Kanban / ForYou / Mission)."""
    raw_extra = dec.get("extra")
    extra = raw_extra if isinstance(raw_extra, Mapping) else {}
    canonical: Dict[str, Any] = {
        "source": "decision",
        "task_id": str(task_id or "").strip(),
        "typ": str(dec.get("typ") or "").strip(),
        "ref_id": str(dec.get("ref_id") or "").strip(),
        "titel": str(dec.get("titel") or ""),
        "kurzfassung": str(dec.get("kurzfassung") or ""),
        "body": str(dec.get("body") or ""),
        "dossier": str(dec.get("dossier") or ""),
        "created_by": str(dec.get("created_by") or ""),
        "extra": dict(extra),
    }
    if gate is not None:
        canonical["gate_hash"] = content_hash_for_gate(gate)
    if gate_context is not None:
        canonical["workflow"] = {
            "workflow_id": str(gate_context.get("workflow_id") or ""),
            "workflow_title": str(gate_context.get("workflow_title") or ""),
            "node_id": str(gate_context.get("node_id") or ""),
            "facts": gate_context.get("facts") or [],
            "upstream": gate_context.get("upstream") or {},
        }
    if task_row is not None:
        canonical["task"] = {
            "title": str(task_row.get("title") or ""),
            "body": str(task_row.get("body") or ""),
        }
    return sha256_canonical(canonical)


def _find_gate(gate_id: str) -> Optional[Dict[str, Any]]:
    gid = str(gate_id or "").strip()
    if not gid:
        return None
    try:
        from archon.core.permissions import load_permission_gates

        gates = (load_permission_gates() or {}).get("gates") or []
        for g in gates:
            if isinstance(g, dict) and str(g.get("id") or "") == gid:
                return g
    except Exception as exc:
        logger.debug("[ContentHash] Permission-Gate %s nicht lesbar: %s", gid, exc)
    return None


def _ops_db_path() -> str:
    data_dir = os.environ.get("ARCHON_DATA_DIR", "/app/data" if os.path.isdir("/app/data") else "data")
    return os.path.join(data_dir, "ops.db")


def _load_ops_task(task_id: str) -> Optional[Dict[str, Any]]:
    db_path = _ops_db_path()
    if not os.path.isfile(db_path):
        return None
    try:
        conn = sqlite3.connect(db_path, timeout=5.0)
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT id, title, status, created_at, meta_json FROM tasks WHERE id = ?",
            (task_id,),
        ).fetchone()
        conn.close()
        return dict(row) if row else None
    except Exception as exc:
        logger.debug("[ContentHash] ops.db Task %s nicht lesbar: %s", task_id, exc)
        return None


def _load_kanban_task_row(task_id: str) -> Optional[Dict[str, Any]]:
    try:
        ops_mod = sys.modules.get("backend.operations_api")
        if ops_mod is not None and hasattr(ops_mod, "_get_kanban_connection"):
            conn = ops_mod._get_kanban_connection()
        else:
            from backend.db_paths import resolve_db
            from backend.tenant_context import tenant_context

            db_path = tenant_context.resolve_active_db("kanban.db", None) or resolve_db("kanban.db")
            if not db_path or not os.path.isfile(db_path):
                return None
            conn = sqlite3.connect(db_path, timeout=5.0)
            conn.row_factory = sqlite3.Row
        try:
            row = conn.execute("SELECT id, title, body, assignee FROM tasks WHERE id = ?", (task_id,)).fetchone()
            return dict(row) if row else None
        finally:
            conn.close()
    except Exception as exc:
        logger.debug("[ContentHash] Kanban-Task %s nicht lesbar: %s", task_id, exc)
        return None


def resolve_request_content_hash(request_id: str) -> str:
    """Ermittelt den aktuellen serverseitigen Pruefwert einer Approval-Anfrage."""
    rid = str(request_id or "").strip()
    if not rid:
        return ""
    if rid.startswith("gate-"):
        gate = _find_gate(rid)
        return content_hash_for_gate(gate) if gate else ""
    if rid.startswith("dec:"):
        row = _load_ops_task(rid[4:])
        if not row:
            return ""
        return sha256_canonical({
            "source": "ops_decision_task",
            "id": str(row.get("id") or ""),
            "title": str(row.get("title") or ""),
            "meta_json": str(row.get("meta_json") or ""),
        })
    if rid.startswith("kanban:"):
        ktid = rid[7:]
        krow = _load_kanban_task_row(ktid)
        if not krow:
            return ""
        return sha256_canonical({
            "source": "kanban_autonomy",
            "id": ktid,
            "title": str(krow.get("title") or ""),
            "body": str(krow.get("body") or ""),
            "assignee": str(krow.get("assignee") or ""),
        })
    try:
        from backend.approval_policy_engine import approval_engine

        req = approval_engine.get_request(rid)
        if isinstance(req, Mapping):
            return content_hash_for_approval_request(req)
    except Exception as exc:
        logger.debug("[ContentHash] approval_request %s nicht lesbar: %s", rid, exc)
    return ""


def resolve_decision_content_hash(
    task_id: str,
    dec: Optional[Mapping[str, Any]] = None,
    *,
    gate_context: Optional[Mapping[str, Any]] = None,
    task_row: Optional[Mapping[str, Any]] = None,
) -> str:
    """Ermittelt den aktuellen serverseitigen Pruefwert fuer eine Decision-Aufgabe."""
    tid = str(task_id or "").strip()
    dec_map = dec
    if dec_map is None and tid:
        try:
            from backend.kanban_sidecar import load_kanban_meta

            meta = (load_kanban_meta() or {}).get("tasks") or {}
            cand = (meta.get(tid) or {}).get("decision")
            if isinstance(cand, Mapping):
                dec_map = cand
        except Exception as exc:
            logger.debug("[ContentHash] kanban_meta fuer %s nicht lesbar: %s", tid, exc)
    if not isinstance(dec_map, Mapping):
        return ""
    typ = str(dec_map.get("typ") or "").strip()
    ref_id = str(dec_map.get("ref_id") or "").strip()
    gate = _find_gate(ref_id) if typ == "permission_gate" and ref_id else None
    wf_ctx = gate_context
    if wf_ctx is None and typ == "workflow_hitl_gate" and ref_id:
        try:
            from backend.workflow_gate_context import load_workflow_gate_context

            wf_ctx = load_workflow_gate_context(ref_id)
        except Exception as exc:
            logger.debug("[ContentHash] Workflow-Kontext %s nicht lesbar: %s", ref_id, exc)
    resolved_task = task_row if task_row is not None else (_load_kanban_task_row(tid) if tid else None)
    return content_hash_for_decision(
        tid, dec_map, gate=gate, gate_context=wf_ctx, task_row=resolved_task
    )
