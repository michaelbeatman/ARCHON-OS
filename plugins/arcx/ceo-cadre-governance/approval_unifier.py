"""Vereinigt Permission-Gates (`permission_gates.json`) & Decision-Tasks (`ops.db`)
mit der zentralen Freigabe-Warteschlange (`/api/operations/approvals/requests`).

Dadurch erscheinen Tool-Erweiterungen (`gate-*`), CEO-Kader-Vorschläge
(`cadre_model_change`), Mission-Freigaben und Workflow-HITL-Gates sowohl unter
'Autonomie & Freigaben' als auch im globalen Freigabe-Overlay rechts — mit
echter 1-Klick-Freigabe direkt im Browser (ohne Telegram-Zwang).
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
from typing import Any, Dict, List, Optional

logger = logging.getLogger("archon.approval_unifier")

_DECISION_DOMAINS = {
    "permission_gate": "system",
    "cadre_model_change": "system",
    "mission_freigabe": "operations",
    "workflow_hitl_gate": "operations",
    "synthesis_freigabe": "operations",
    "boardroom_no_consensus": "operations",
}


def list_unified_requests(
    base_requests: List[Dict[str, Any]],
    *,
    status: Optional[str] = None,
    domain: Optional[str] = None,
) -> List[Dict[str, Any]]:
    out = list(base_requests or [])
    seen_ids = {str(r.get("id") or "") for r in out}
    status_filter = (status or "").strip().lower()
    domain_filter = (domain or "").strip().lower()

    # 1. Permission-Gates (Tool-Erweiterungen / Profil-Löschungen)
    try:
        from archon.routers.decisions import _load_permission_gates
        gates = (_load_permission_gates() or {}).get("gates") or []
        for g in reversed(gates):
            gid = str(g.get("id") or "").strip()
            if not gid or gid in seen_ids:
                continue
            g_status = str(g.get("status") or "pending").lower()
            if status_filter and g_status != status_filter:
                continue
            if domain_filter and domain_filter != "system":
                continue
            seen_ids.add(gid)
            g_payload = g.get("payload") if isinstance(g.get("payload"), dict) else {}
            install_cmd = ""
            if g.get("kind") == "paket_installation" and g_payload.get("permission_id"):
                try:
                    from backend.tool_permission_manager import ToolPermissionManager

                    for prop in ToolPermissionManager().list_proposals():
                        if str(prop.get("id") or "") == str(g_payload.get("permission_id")):
                            install_cmd = str(prop.get("command") or "")
                            break
                except Exception:
                    install_cmd = ""
            out.insert(0, {
                "id": gid,
                "domain": "system",
                "title": str(g.get("detail") or f"Permission Gate ({g.get('kind') or 'tools'})"),
                "amount": 0.0,
                "reference_id": gid,
                "decision_task_id": str(g.get("decision_task_id") or ""),
                "status": g_status,
                "requester_id": str(g.get("requested_by") or "agent:ui-owner"),
                "created_at": str(g.get("created_at") or ""),
                "payload_json": json.dumps(
                    {
                        "source": "permission_gate",
                        "kind": g.get("kind"),
                        "detail": g.get("detail"),
                        "payload": g_payload,
                        "command": install_cmd,
                    },
                    ensure_ascii=False,
                ),
            })
    except Exception as exc:
        logger.debug("[ApprovalUnifier] Permission-Gates nicht lesbar: %s", exc)

    # 2. Offene Decision-Tasks in ops.db (cadre_model_change, mission_freigabe, etc.)
    db_path = os.path.join(
        os.environ.get("ARCHON_DATA_DIR", "/app/data" if os.path.isdir("/app/data") else "data"),
        "ops.db",
    )
    if os.path.isfile(db_path):
        try:
            conn = sqlite3.connect(db_path, timeout=5.0)
            conn.execute("PRAGMA busy_timeout=5000")
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT id, title, status, created_at, meta_json FROM tasks "
                "WHERE status IN ('review', 'approval') ORDER BY created_at DESC LIMIT 30"
            ).fetchall()
            conn.close()
            for r in rows:
                tid = str(r["id"] or "")
                if not tid or tid in seen_ids:
                    continue
                meta: Dict[str, Any] = {}
                try:
                    raw_meta = r["meta_json"]
                    if isinstance(raw_meta, str) and raw_meta.strip():
                        meta = json.loads(raw_meta)
                except Exception:
                    meta = {}
                dec_typ = str(meta.get("decision_type") or meta.get("typ") or "")
                if not dec_typ and str(r["status"]) != "approval":
                    continue
                if dec_typ == "permission_gate" and str(meta.get("ref_id") or "") in seen_ids:
                    continue
                dom = _DECISION_DOMAINS.get(dec_typ, "operations")
                if status_filter and status_filter != "pending":
                    continue
                if domain_filter and domain_filter != dom:
                    continue
                seen_ids.add(tid)
                out.insert(0, {
                    "id": f"dec:{tid}",
                    "domain": dom,
                    "title": str(r["title"] or f"Freigabe {tid}"),
                    "amount": 0.0,
                    "reference_id": str(meta.get("ref_id") or tid),
                    "status": "pending",
                    "requester_id": str(meta.get("created_by") or "executive_decision_architect"),
                    "created_at": str(r["created_at"] or ""),
                    "payload_json": json.dumps(
                        {"source": "decision_task", "task_id": tid, "typ": dec_typ or "mission_freigabe"},
                        ensure_ascii=False,
                    ),
                })
        except Exception as exc:
            logger.debug("[ApprovalUnifier] Decision-Tasks nicht lesbar: %s", exc)

    # 3. Kanban-Autonomie-Freigaben (`block_kind = 'approval'`) aus dem aktiven Tenant-Board
    if not status_filter or status_filter == "pending":
        if not domain_filter or domain_filter in ("kanban", "operations"):
            try:
                from backend.operations_api import _get_kanban_connection
                kconn = _get_kanban_connection()
                try:
                    krows = kconn.execute(
                        "SELECT id, title, body, assignee, status, created_at FROM tasks "
                        "WHERE block_kind = 'approval' AND status IN ('blocked', 'awaiting_approval', 'todo') "
                        "ORDER BY rowid DESC LIMIT 25"
                    ).fetchall()
                finally:
                    kconn.close()
                for kr in krows:
                    ktid = str(kr["id"] or "")
                    kid = f"kanban:{ktid}"
                    if not ktid or kid in seen_ids or ktid in seen_ids:
                        continue
                    seen_ids.add(kid)
                    assignee = str(kr["assignee"] or "Agent")
                    title = str(kr["title"] or ktid)
                    out.insert(0, {
                        "id": kid,
                        "domain": "kanban",
                        "title": f"{assignee}: {title[:90]}",
                        "amount": 0.0,
                        "reference_id": ktid,
                        "status": "pending",
                        "requester_id": assignee,
                        "created_at": str(kr["created_at"] or ""),
                        "payload_json": json.dumps(
                            {
                                "source": "kanban_autonomy",
                                "task_id": ktid,
                                "assignee": assignee,
                                "body": str(kr["body"] or ""),
                            },
                            ensure_ascii=False,
                        ),
                    })
            except Exception as exc:
                logger.debug("[ApprovalUnifier] Kanban-Freigaben nicht lesbar: %s", exc)

    return out


def decide_unified_request(
    request_id: str,
    decision: str,
    actor: str = "operator",
    reason: str = "",
) -> Optional[Dict[str, Any]]:
    """Entscheidet `gate-*` und `dec:*` Freigaben direkt; sonst `None` für PolicyEngine."""
    rid = str(request_id or "").strip()
    approve = decision == "approve"

    if rid.startswith("gate-"):
        from archon.routers.decisions import _load_permission_gates, _save_permission_gates

        data = _load_permission_gates()
        gates = data.get("gates") or []
        gate = next((g for g in gates if str(g.get("id")) == rid), None)
        if not gate:
            return None
        if str(gate.get("status") or "pending") != "pending":
            return {"status": "already_decided", "gate_id": rid, "decision": gate.get("status")}

        applied_msg = "Abgelehnt."
        if approve:
            kind = str(gate.get("kind") or "")
            payload = gate.get("payload") or {}
            if kind == "cadre_model_change" and isinstance(payload, dict):
                from plugins.arcx.ceo_cadre_governance_bridge import apply_approved_cadre_changes
                applied_msg = apply_approved_cadre_changes({"id": rid, "task_id": rid, "extra": payload}, approved_by=actor)
            elif kind == "tools_erweiterung" and isinstance(payload, dict) and payload.get("id"):
                from plugins.arcx.ceo_cadre_governance_bridge import _load
                handler = _load()
                aid = str(payload["id"])
                opt_profiles = os.environ.get("ARCHON_PROFILES_DIR", "/opt/data/profiles")
                yaml_path = os.path.join(opt_profiles, aid, "profile.yaml")
                updates = {k: payload[k] for k in ("tools", "skills", "status", "provider", "model", "reasoning_level") if k in payload}
                ok = handler._write_profile_yaml_atomic(yaml_path, updates)
                try:
                    from archon.core.profiles import invalidate_hermes_profiles_cache
                    invalidate_hermes_profiles_cache()
                except Exception:
                    pass
                applied_msg = f"Tool-Erweiterung für '{aid}' freigegeben und gespeichert." if ok else f"Gate bestätigt, Schreiben von {aid} fehlgeschlagen."
            else:
                applied_msg = f"Permission-Gate '{rid}' freigegeben."

        if not approve and gate.get("kind") == "paket_installation":
            from backend.tool_permission_manager import ToolPermissionManager
            ToolPermissionManager().resolve_proposal(
                str((gate.get("payload") or {}).get("permission_id") or ""), action="reject")

        gate["status"] = "approved" if approve else "rejected"
        gate["decided_by"] = actor
        if reason:
            gate["reject_reason"] = reason
        _save_permission_gates(data)

        try:
            from backend.audit_log import chained_audit_log
            chained_audit_log.record_event(
                category="permission_gate",
                action="approved" if approve else "rejected",
                agent_id=actor,
                payload={"gate_id": rid, "kind": gate.get("kind"), "detail": gate.get("detail"), "reason": reason},
            )
        except Exception:
            pass
        return {"status": "approved" if approve else "rejected", "gate_id": rid, "message": applied_msg}

    if rid.startswith("dec:"):
        task_id = rid[4:]
        db_path = os.path.join(
            os.environ.get("ARCHON_DATA_DIR", "/app/data" if os.path.isdir("/app/data") else "data"),
            "ops.db",
        )
        if not os.path.isfile(db_path):
            return None
        conn = sqlite3.connect(db_path, timeout=5.0)
        conn.execute("PRAGMA busy_timeout=5000")
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT id, title, meta_json FROM tasks WHERE id=?", (task_id,)).fetchone()
        if not row:
            conn.close()
            return None
        meta: Dict[str, Any] = {}
        try:
            meta = json.loads(row["meta_json"] or "{}")
        except Exception:
            meta = {}
        dec_typ = str(meta.get("decision_type") or meta.get("typ") or "mission_freigabe")
        msg = "Abgelehnt."
        new_status = "archived"
        if approve:
            if dec_typ == "cadre_model_change":
                from plugins.arcx.ceo_cadre_governance_bridge import apply_approved_cadre_changes
                msg = apply_approved_cadre_changes({"id": task_id, "task_id": task_id, "extra": meta.get("extra") or meta}, approved_by=actor)
                new_status = "done"
            else:
                new_status = "in_progress"
                msg = f"Freigabe für '{row['title']}' erteilt."
        conn.execute("UPDATE tasks SET status=? WHERE id=?", (new_status, task_id))
        conn.commit()
        conn.close()
        return {"status": "approved" if approve else "rejected", "task_id": task_id, "message": msg}

    if rid.startswith("kanban:"):
        ktask_id = rid[7:]
        from backend.operations_api import (
            _approve_kanban_task_db,
            _execute_kanban_task_async,
            _get_kanban_connection,
        )
        if approve:
            _approve_kanban_task_db(ktask_id)
            try:
                import asyncio

                from archon.core.task_registry import spawn as _spawn_tracked
                try:
                    loop = asyncio.get_running_loop()
                    loop.call_soon_threadsafe(_spawn_tracked, _execute_kanban_task_async(ktask_id), f"kanban_task:{ktask_id}")
                except RuntimeError:
                    # Läuft im FastAPI-Threadpool -> über Haupt-Loop oder Hintergrund-Thread starten
                    import threading
                    def _run_bg() -> None:
                        asyncio.run(_execute_kanban_task_async(ktask_id))
                    threading.Thread(target=_run_bg, name=f"kanban-approve-{ktask_id}", daemon=True).start()
            except Exception as exc:
                logger.warning("[ApprovalUnifier] Kanban-Task-Start für %s fehlgeschlagen: %s", ktask_id, exc)
            return {"status": "approved", "task_id": ktask_id, "message": f"Kanban-Task {ktask_id} freigegeben und gestartet."}
        kconn = _get_kanban_connection(maintenance=True)
        try:
            kconn.execute("UPDATE tasks SET status = 'blocked', block_kind = 'rejected' WHERE id = ?", (ktask_id,))
            kconn.commit()
        finally:
            kconn.close()
        return {"status": "rejected", "task_id": ktask_id, "message": f"Kanban-Task {ktask_id} abgelehnt."}

    return None
