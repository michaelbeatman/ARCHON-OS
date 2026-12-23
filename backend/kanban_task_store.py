"""Kanban-Aufgaben laden, Status und Ergebnis speichern (SQLite)."""

from __future__ import annotations

import datetime
import json
import logging
import sqlite3
import sys
import time
from typing import Any, Callable, Dict, NamedTuple, Optional, Set

from backend.handoff_desk import mark_truncated

logger = logging.getLogger("archon_os.operations_api")


_CONSECUTIVE_FAILURES_MIGRATED_DBS: Set[str] = set()


class ExecutionDeps(NamedTuple):
    """Zur Aufrufzeit injizierte Abhaengigkeiten aus backend.operations_api."""

    get_active_kanban_db_path: Callable[[], str]
    get_kanban_connection: Callable[..., Any]
    load_kanban_delegation_payload: Callable[..., Any]
    sync_to_memory_bridge: Callable[..., Any]
    load_profiles_map: Callable[[], Dict[str, Any]]
    resolve_task_obsidian_rel: Callable[..., Optional[str]]
    load_kanban_meta: Callable[[], Dict[str, Any]]

_DEPS_PROVIDER: Optional[Callable[[], ExecutionDeps]] = None


def register_execution_deps_provider(provider: Callable[[], ExecutionDeps]) -> None:
    """Registriert den Call-Time-Resolver fuer backend.operations_api (S3-Muster)."""
    global _DEPS_PROVIDER
    _DEPS_PROVIDER = provider


def _resolve_deps(deps: Optional[ExecutionDeps] = None) -> ExecutionDeps:
    if deps is not None:
        return deps
    if _DEPS_PROVIDER is None:
        raise RuntimeError("ExecutionDeps provider nicht registriert")
    return _DEPS_PROVIDER()


def _ensure_consecutive_failures_column(conn: sqlite3.Connection) -> None:
    """Fix-Sprint Paket A (Punkt 10): Retry-Zaehler-Spalte nachziehen, falls das
    Schema aelter ist. Wird einmal pro DB-Pfad ausgefuehrt."""
    deps = _resolve_deps()
    target_db = deps.get_active_kanban_db_path()
    if target_db in _CONSECUTIVE_FAILURES_MIGRATED_DBS:
        return
    cols = {r[1] for r in conn.execute("PRAGMA table_info(tasks)").fetchall()}
    if "consecutive_failures" not in cols:
        conn.execute("ALTER TABLE tasks ADD COLUMN consecutive_failures INTEGER DEFAULT 0")
        conn.commit()
        print(
            f"[OperationsAPI] Schema-Migration: tasks.consecutive_failures hinzugefuegt ({target_db}).",
            file=sys.stderr,
        )
    _CONSECUTIVE_FAILURES_MIGRATED_DBS.add(target_db)


def _accept_loaded_handoff(conn: Any, task_id: str, model: Any) -> None:
    """D11 (A8): Empfaenger-Worker quittiert das geladene A2A-Envelope."""
    try:
        from backend.handoff_desk import handoff_desk

        h_id = str(handoff_desk.latest_handoff_id_for_task(
            task_id, to_agent=str(getattr(model, "ziel_agent", "") or "")
        ) or "").strip()
        if not h_id:
            return
        row = handoff_desk.get_handoff(h_id) or {}
        if str(row.get("status") or "") == "accepted":
            return  # idempotent, kein Event-Replay (G-01/G-02)
        # P0/B1/B9: der geladene Delegations-Envelope ist der signierte AUFTRAG
        # vor dem Dispatch (`phase=dispatched`). Er darf hier nicht als
        # Ergebnis quittiert werden — auch nicht als "handoff_accept_failed".
        # Die echte Quittierung erfolgt spaeter ueber einen signierten
        # `phase=result`-Ruecklauf (accept_handoff bleibt result-only).
        if str(row.get("phase") or "result").strip().lower() != "result":
            logger.debug(
                "[KanbanWorker] Handoff %s ist ein Auftrag vor dem Dispatch — keine Annahme.",
                h_id,
            )
            return
        receiver = str(row.get("to_agent") or "").strip()
        if not receiver:
            return
        result = handoff_desk.accept_handoff(h_id, receiver)
        accepted = result.get("status") == "accepted"
        payload = {
            "handoff_id": h_id,
            "receiving_agent": str(result.get("receiving_agent") or receiver),
            "acceptance": result,
            "trace_id": str(result.get("trace_id") or getattr(model, "trace_id", "") or ""),
            "session_id": str(result.get("session_id") or getattr(model, "session_id", "") or ""),
            "correlation_id": str(result.get("correlation_id") or getattr(model, "correlation_id", "") or ""),
        }
        conn.execute(
            "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, ?, ?, ?)",
            (
                task_id,
                "handoff_accepted" if accepted else "handoff_accept_failed",
                json.dumps(payload, ensure_ascii=False),
                datetime.datetime.now().isoformat(),
            ),
        )
        conn.commit()
        try:
            from backend.audit_log import chained_audit_log

            chained_audit_log.record_event(
                category="handoff",
                action="handoff_accepted_by_worker" if accepted else "handoff_accept_failed",
                agent_id=receiver or "system",
                payload=payload,
            )
        except Exception as audit_exc:
            logger.warning("[KanbanWorker] Handoff-Audit fehlgeschlagen: %s", audit_exc)
    except Exception as exc:
        logger.debug("[KanbanWorker] Automatische Handoff-Annahme nicht moeglich: %s", exc)


def _merge_task_meta_facts(task_id: str, facts: Dict[str, Any]) -> None:
    """D11 (A8): Prompt-Ref + Korrelations-IDs nach ``mc_task_meta`` spiegeln."""
    if not task_id or not facts:
        return
    deps = _resolve_deps()
    conn = deps.get_kanban_connection(maintenance=True)
    try:
        conn.execute(
            "CREATE TABLE IF NOT EXISTS mc_task_meta ("
            "task_id TEXT PRIMARY KEY, meta_json TEXT NOT NULL, updated_at REAL NOT NULL)"
        )
        row = conn.execute(
            "SELECT meta_json FROM mc_task_meta WHERE task_id = ?", (task_id,)
        ).fetchone()
        meta: Dict[str, Any] = {}
        if row is not None:
            raw = row["meta_json"] if hasattr(row, "keys") else row[0]
            if raw:
                try:
                    loaded = json.loads(raw)
                    if isinstance(loaded, dict):
                        meta = loaded
                except (TypeError, ValueError):
                    meta = {}
        meta.update(facts)
        conn.execute(
            "INSERT INTO mc_task_meta (task_id, meta_json, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT(task_id) DO UPDATE SET meta_json = excluded.meta_json, "
            "updated_at = excluded.updated_at",
            (task_id, json.dumps(meta, ensure_ascii=False), time.time()),
        )
        conn.commit()
    except Exception as exc:
        logger.warning("[OperationsAPI] mc_task_meta-Fakten-Spiegelung fehlgeschlagen: %s", exc)
    finally:
        conn.close()


def _kanban_autonomy_gate_sync(task_id: str, autonomy: str) -> str:
    """F-055: Autonomie-/Freigabe-Gate im Worker-Thread. Liefert die Aktion."""
    deps = _resolve_deps()
    gate = deps.get_kanban_connection(maintenance=True)
    try:
        now = datetime.datetime.now().isoformat()
        row = gate.execute("SELECT block_kind FROM tasks WHERE id = ?", (task_id,)).fetchone()
        block_kind = row["block_kind"] if row is not None and hasattr(row, "keys") else (row[0] if row else None)
        if autonomy == "manual":
            gate.execute("UPDATE tasks SET status = 'todo' WHERE id = ?", (task_id,))
            gate.execute(
                "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'autonomy_manual', ?, ?)",
                (task_id, json.dumps({"level": "manual", "reason": "Nur Vorschlag — Ausführung gesperrt"}), now),
            )
            gate.commit()
            print(f"[Autonomy] Task {task_id} nicht gestartet (manual).")
            return "manual"
        if block_kind != "approval_granted":
            gate.execute("UPDATE tasks SET status = 'blocked', block_kind = 'approval' WHERE id = ?", (task_id,))
            gate.execute(
                "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'awaiting_approval', ?, ?)",
                (task_id, json.dumps({"level": "approval", "reason": "Freigabe erforderlich"}), now),
            )
            gate.execute(
                "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'blocked', ?, ?)",
                (task_id, json.dumps({"reason": "approval_required"}), now),
            )
            gate.commit()
            print(f"[Autonomy] Task {task_id} wartet auf Freigabe.")
            return "awaiting_approval"
        gate.execute("UPDATE tasks SET block_kind = NULL WHERE id = ?", (task_id,))
        gate.commit()
        return "continue"
    finally:
        gate.close()


def _kanban_mark_started_sync(task_id: str, assignee: str) -> None:
    """F-055: Status-Update + Event im Worker-Thread."""
    deps = _resolve_deps()
    conn = deps.get_kanban_connection(maintenance=True)
    try:
        now = datetime.datetime.now().isoformat()
        conn.execute("UPDATE tasks SET status = 'in_progress', started_at = ? WHERE id = ?", (now, task_id))
        conn.execute(
            "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'started', ?, ?)",
            (task_id, json.dumps({"status": "in_progress", "agent": assignee}), now),
        )
        conn.commit()
    finally:
        conn.close()


def _kanban_assign_orchestrator_sync(task_id: str) -> None:
    """F-055: Auto-Zuweisung im Worker-Thread."""
    deps = _resolve_deps()
    conn = deps.get_kanban_connection(maintenance=True)
    try:
        now = datetime.datetime.now().isoformat()
        conn.execute("UPDATE tasks SET assignee = ? WHERE id = ?", ("default", task_id))
        conn.execute(
            "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'auto_assigned_orchestrator', ?, ?)",
            (
                task_id,
                json.dumps(
                    {"assignee": "default", "reason": "Kein Profil gesetzt — automatische Zuweisung an Orchestrator"}
                ),
                now,
            ),
        )
        conn.commit()
    finally:
        conn.close()


def _persist_kanban_result_sync(
    task_id: str,
    *,
    mode: str,
    title: str = "",
    assignee: str = "",
    target_status: str = "",
    reply: str = "",
    verdict: Optional[Dict[str, Any]] = None,
    proof_facts: Optional[Dict[str, Any]] = None,
    is_success: bool = False,
) -> Dict[str, Any]:
    """D08/H-08-3: kompletter Terminalstatus-Persistenzblock im Worker-Thread."""
    deps = _resolve_deps()
    _get_kanban_connection = deps.get_kanban_connection
    facts: Dict[str, Any] = dict(proof_facts or {})
    verdict = dict(verdict or {})
    now_iso = datetime.datetime.now().isoformat()
    conn = _get_kanban_connection(maintenance=True)
    persisted_status = target_status
    try:
        if mode == "result":
            if target_status == "blocked" and verdict.get("block_kind"):
                conn.execute(
                    "UPDATE tasks SET status = 'blocked', block_kind = ?, result = ?, consecutive_failures = COALESCE(consecutive_failures, 0) + 1 WHERE id = ?",
                    (verdict["block_kind"], reply, task_id),
                )
                conn.execute(
                    "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'awaiting_approval', ?, ?)",
                    (
                        task_id,
                        json.dumps(
                            {
                                "block_kind": verdict["block_kind"],
                                "options": verdict.get("hitl_options", []),
                                "reason": verdict.get("reason"),
                                **facts,
                            }
                        ),
                        now_iso,
                    ),
                )
                conn.execute(
                    "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'blocked', ?, ?)",
                    (task_id, json.dumps({"reason": verdict["block_kind"], **facts}), now_iso),
                )
            elif target_status == "failed":
                conn.execute(
                    "UPDATE tasks SET status = 'failed', result = ?, consecutive_failures = COALESCE(consecutive_failures, 0) + 1 WHERE id = ?",
                    (reply, task_id),
                )
                conn.execute(
                    "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'failed', ?, ?)",
                    (
                        task_id,
                        json.dumps({
                            **facts,
                            "status": "failed",
                            "summary": mark_truncated(reply, 200, artifact=f"tasks.result/{task_id}"),
                            "truncated": len(reply) > 200,
                            "original_length": len(reply),
                            "verified": False,
                        }),
                        now_iso,
                    ),
                )
            else:
                conn.execute(
                    "UPDATE tasks SET status = ?, completed_at = ?, result = ?, consecutive_failures = 0 WHERE id = ?",
                    (target_status, now_iso, reply, task_id),
                )
                conn.execute(
                    "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'completed', ?, ?)",
                    (
                        task_id,
                        json.dumps({
                            **facts,
                            "status": target_status,
                            "summary": mark_truncated(reply, 200, artifact=f"tasks.result/{task_id}"),
                            "truncated": len(reply) > 200,
                            "original_length": len(reply),
                            "verified": is_success,
                        }),
                        now_iso,
                    ),
                )
        elif mode == "error":
            persisted_status = "blocked"
            conn.execute(
                "UPDATE tasks SET status = 'blocked', result = ?, consecutive_failures = COALESCE(consecutive_failures, 0) + 1 WHERE id = ?",
                (reply, task_id),
            )
        elif mode == "cancelled":
            persisted_status = "cancelled"
            conn.execute(
                "UPDATE tasks SET status = 'cancelled', result = ? WHERE id = ?",
                (reply, task_id),
            )
        else:
            raise ValueError(f"unbekannter Kanban-Persistenzmodus: {mode}")
        conn.commit()
        if mode in ("result", "error"):
            deps.sync_to_memory_bridge(task_id, title, assignee, persisted_status, reply)
    finally:
        conn.close()
    return {"mode": mode, "status": persisted_status, "task_id": task_id}


def _cancel_persist_failed(task_id: str, exc: BaseException) -> Dict[str, Any]:
    """N07-F07: Cancel ohne persistierten Status ist ein sichtbarer Fehler.

    Früher landete der Persistenzfehler nur auf stderr und der Worker warf
    `CancelledError` weiter — der DB-Row blieb `in_progress` (Zombie-Task für
    den nächsten Orphan-Loop). Jetzt: Audit + CRITICAL-Alarm + ehrliches
    Result `cancel_persisted=False`.
    """
    result = {
        "task_id": str(task_id),
        "cancel_persisted": False,
        "reason": f"cancel_status_persist_failed: {str(exc)[:400]}",
    }
    try:
        from backend.audit_log import _require_audit_event

        _require_audit_event(
            category="recovery",
            action="cancel_status_persist_failed",
            agent_id="system",
            payload=result,
        )
    except Exception as audit_exc:
        logger.error("[KanbanWorker] Cancel-Fehler-Audit fehlgeschlagen: %s", audit_exc)
    try:
        from backend.metrics_collector import report_external_alert

        report_external_alert(
            "cancel_status_persist_failed",
            "CRITICAL",
            str(task_id),
            str(result["reason"]),
        )
    except Exception as alert_exc:
        logger.error("[KanbanWorker] Cancel-Fehler-Alarm fehlgeschlagen: %s", alert_exc)
    return result
