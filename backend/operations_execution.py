"""Kanban Task-Ausfuehrung, Lease/Cancel-Fencing & Cross-Model-Verification (D3/6).

Ausgelagert aus ``backend/operations_api.py`` nach dem S3-Muster
(Call-Time-Dependency-Injection ueber ``register_execution_deps_provider``):
* Kein Rueckimport auf ``backend.operations_api``.
* Kein Import aus ``archon.routers.*`` (wahrt Layer-Contract D09/H-09-2).
* Alle Monkeypatches auf ``backend.operations_api._get_kanban_connection``,
  ``_load_profiles_map``, ``_load_kanban_meta``, ``_sync_to_memory_bridge``,
  ``_resolve_task_obsidian_rel``, ``_load_kanban_delegation_payload`` und
  ``_get_active_kanban_db_path`` greifen unveraendert zur Aufrufzeit.
"""

from __future__ import annotations

import asyncio
import datetime
import json
import logging
import os
import re
import sqlite3
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, NamedTuple, Optional, Set, Tuple

from archon.core.provider_registry import get_provider
from backend.handoff_desk import mark_truncated, require_accepted_handoff

logger = logging.getLogger("archon_os.operations_api")

# W3-C/M1: explizite Positiv-Feldliste fuer den Child-Kontext.
# `model_dump(exclude_defaults=True)` liess gerade die Default-Werte
# (taint=unknown, soul=compact, leere ACLs) und trace/warrant/budget im Kind
# verschwinden. Diese Liste ist die verbindliche Minimal-Hydrierung.
_DELEGATION_CHILD_FIELDS = (
    # D11-02/H3: kompletter signierter W3C-Kontext ueber die Kind-Kante.
    # Nur Felder aus dem HMAC-verifizierten Payload — nie neu signieren oder
    # aus dem aktiven Kontext nachtragen, siehe load_verified_delegation_payload.
    "task_id", "ziel_agent", "auftrag", "trace_id", "span_id", "traceparent",
    "tracestate", "correlation_id",
    "tenant_id", "project_id", "cancel_scope", "taint_status",
    "budget_remaining_tokens", "soul_mode", "reasoning_level",
    "delegation_chain", "session_id", "origin_session_id", "tgt_session_id",
    "isolated", "allowed_tools", "allowed_skills", "memory_scope",
    "memory_acl", "memory_ttl_seconds", "acceptance_criteria", "reply_to",
    "trajectory_id", "root_ticket_id", "hops_used", "via", "delegator",
    "warrant_id", "complexity_weight", "budget_share_pct", "token_budget",
    "extensions", "payload_signature",
)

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


def _kanban_load_task_sync(task_id: str) -> Optional[Dict[str, Any]]:
    """F-055: SQLite-Punktabfrage im Worker-Thread statt im Event-Loop."""
    deps = _resolve_deps()
    conn = deps.get_kanban_connection(maintenance=True)
    try:
        _ensure_consecutive_failures_column(conn)
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not row:
            return None
        task = dict(row)
        ev = conn.execute(
            "SELECT payload FROM task_events WHERE task_id = ? AND kind = 'created' "
            "ORDER BY rowid DESC LIMIT 1",
            (task_id,),
        ).fetchone()
        if ev is not None:
            raw_payload = ev["payload"] if hasattr(ev, "keys") else ev[0]
            # D11-H1/H2: signierte Übergaben werden vor jeder Kanonisierung
            # geprüft und unverändert konsumiert. Manipulation → harter Block.
            from archon.core.delegation import is_signed_delegation_payload

            signed = is_signed_delegation_payload(raw_payload)
            model = deps.load_kanban_delegation_payload(
                raw_payload, task_id=task_id, require_signature=signed
            )
            if signed and model is None:
                task["_delegation_signature_invalid"] = True
                logger.error(
                    "[KanbanWorker] Signatur des created-Events fuer %s ungueltig — Dispatch gesperrt.",
                    task_id,
                )
            elif model is not None:
                # Unverändert: genau die signierte Fassung, kein neues Dict.
                task["_delegation_payload"] = model.model_dump()
                task["_delegation_payload_model"] = model
                task["_delegation_signed"] = signed
                _accept_loaded_handoff(conn, task_id, model)
        return task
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


async def _execute_kanban_task_async(task_id: str) -> Any:
    """CAS-gesicherter Einstieg: nur ein Worker darf einen Task ausfuehren."""
    lease_token = ""
    heartbeat_task: Optional[asyncio.Task[None]] = None
    try:
        from backend.deadlock_supervisor import deadlock_supervisor

        claim = await asyncio.to_thread(deadlock_supervisor.acquire_lease, task_id)
        if not claim.get("acquired"):
            # D07-H2: auch `task_exists=False` ist fail-closed. Ein Fallthrough
            # mit leerem Lease-Token wuerde einen Dispatch ohne Fencing erlauben.
            reason = "lease_held" if claim.get("task_exists") else "lease_unavailable"
            logger.warning(
                "[KanbanWorker] Lease fuer '%s' nicht erworben (%s) — Skip (fail-closed).",
                task_id, reason,
            )
            return {"skipped": reason, "task_id": task_id}
        lease_token = str(claim.get("lease_token") or "")
        if not lease_token:
            # Nie ohne Gueltigkeitsnachweis dispatchen (CAS/Heartbeat waeren tot).
            logger.error(
                "[KanbanWorker] Lease-Claim fuer '%s' ohne Token — Skip (fail-closed).", task_id
            )
            return {"skipped": "lease_unavailable", "task_id": task_id}
        from backend.cancellation import get_token as _get_cancel_token

        cancel_token = _get_cancel_token(f"task:{task_id}")

        async def _hb() -> None:
            while True:
                await asyncio.sleep(30)
                try:
                    ok = await asyncio.to_thread(
                        deadlock_supervisor.heartbeat, task_id, lease_token
                    )
                    if not ok:
                        logger.warning(
                            "[KanbanWorker] Lease '%s' verloren — Ausfuehrung wird abgebrochen.",
                            task_id,
                        )
                        if cancel_token is not None:
                            cancel_token.cancel("lease_lost")
                        return
                except Exception as exc:
                    logger.warning(
                        "[KanbanWorker] Heartbeat fehlgeschlagen — Task %s wird abgebrochen: %s",
                        task_id,
                        exc,
                    )
                    if cancel_token is not None:
                        cancel_token.cancel("lease_heartbeat_failed")
                    return

        heartbeat_task = asyncio.create_task(_hb(), name=f"kanban_lease_{task_id}")
    except Exception as exc:
        # D07-H2: ARCHON_LEASE_FAIL_OPEN entfernt. Jeder Claim-Fehler ist
        # fail-closed: kein Dispatch ohne CAS-gesicherte Lease.
        logger.error(
            "[KanbanWorker] Lease-Claim fehlgeschlagen (%s) — Task %s wird nicht ausgefuehrt (fail-closed).",
            exc, task_id,
        )
        try:
            from backend.audit_log import _require_audit_event

            _require_audit_event(
                "recovery", "lease_unavailable", "system",
                {"task_id": task_id, "error": str(exc)[:300]},
            )
        except Exception as audit_exc:
            logger.error("[KanbanWorker] Audit lease_unavailable fehlgeschlagen: %s", audit_exc)
        return {"skipped": "lease_unavailable", "task_id": task_id}

    if not lease_token:
        # Letzte Barriere: nie mit leerem Token in den Dispatch laufen.
        return {"skipped": "lease_unavailable", "task_id": task_id}

    try:
        return await _execute_kanban_task_inner(task_id, lease_token=lease_token)
    finally:
        if heartbeat_task is not None:
            heartbeat_task.cancel()
        if lease_token:
            try:
                await asyncio.to_thread(
                    deadlock_supervisor.release_lease, task_id, lease_token
                )
            except Exception as exc:
                logger.debug("[KanbanWorker] Lease-Release-Hinweis: %s", exc)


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


@dataclass
class _KanbanRun:
    """Aufgelöste Angaben einer Kanban-Aufgabe vor und während des Dispatch."""

    task_id: str
    lease_token: str
    task: Dict[str, Any]
    deps: ExecutionDeps
    cancel_token: Any
    assignee: str
    profile: Dict[str, Any]
    title: str
    body: str
    agent_name: str = ""
    role: Any = None
    model: str = ""
    provider: str = ""
    system_prompt: str = ""
    reasoning_level: str = "medium"


async def _open_cancel_token(task_id: str) -> Any:
    """Cancel-Token der Aufgabe; ohne Token-Modul kein Dispatch (fail-closed)."""
    _cancel_token: Any = None
    try:
        from backend.cancellation import get_token as _get_cancel_token

        _cancel_token = _get_cancel_token(f"task:{task_id}")
        _current = asyncio.current_task()
        if _current is not None:
            _cancel_token.register_task(_current)
        _cancel_token.check()
    except asyncio.CancelledError as cancel_exc:
        logger.warning("[KanbanWorker] Cancel-Token vor Ausfuehrung: %s", cancel_exc)
        try:
            await asyncio.to_thread(
                _persist_kanban_result_sync,
                task_id,
                mode="cancelled",
                reply=f"Aufgabe abgebrochen: {cancel_exc}"[:500],
            )
        except Exception as exc:
            await asyncio.to_thread(_cancel_persist_failed, task_id, exc)
        raise
    except ImportError as cancel_import_exc:
        logger.error(
            "[KanbanWorker] Cancel-Token-Modul nicht verfuegbar — Dispatch verweigert (fail-closed): %s",
            cancel_import_exc,
        )
        try:
            await asyncio.to_thread(
                _persist_kanban_result_sync,
                task_id,
                mode="result",
                target_status="blocked",
                verdict={
                    "block_kind": "cancellation_unavailable",
                    "hitl_options": ["retry", "abort"],
                    "reason": f"cancellation_unavailable: {cancel_import_exc}",
                },
                reply=f"Dispatch verweigert: Cancel-Token nicht verfuegbar ({cancel_import_exc})"[:500],
            )
        except Exception as persist_exc:
            logger.error("[KanbanWorker] Blocked-Status nicht persistiert: %s", persist_exc)
        raise RuntimeError("cancellation unavailable") from cancel_import_exc
    return _cancel_token


async def _block_dispatch(
    task_id: str,
    block_kind: str,
    reason: str,
    *,
    reply_reason: str = "",
    error_code: str = "",
    **persist: Any,
) -> None:
    """Haelt eine Aufgabe vor dem kostenpflichtigen Dispatch sichtbar an."""
    verdict: Dict[str, Any] = {
        "block_kind": block_kind,
        "hitl_options": ["retry", "abort"],
        "reason": reason,
    }
    if error_code:
        verdict["error_code"] = error_code
    await asyncio.to_thread(
        _persist_kanban_result_sync,
        task_id,
        mode="result",
        target_status="blocked",
        verdict=verdict,
        reply=f"Dispatch verweigert: {reply_reason or reason}"[:500],
        **persist,
    )


async def _admit_task(task_id: str) -> Tuple[Optional[Dict[str, Any]], Any]:
    """Laedt die Aufgabe und prueft Signatur und Autonomie.

    ``(aufgabe, None)`` = weiter, ``(None, ergebnis)`` = hier ist Schluss.
    """
    t_dict = await asyncio.to_thread(_kanban_load_task_sync, task_id)
    if not t_dict:
        return None, None

    if t_dict.get("_delegation_signature_invalid"):
        # D11-H1: manipuliertes created-Event → kein LLM-Call, harter Block.
        reason = "delegation_signature_invalid"
        logger.error("[KanbanWorker] %s fuer Task %s — Dispatch verweigert.", reason, task_id)
        await _block_dispatch(
            task_id, reason, "Signatur der Delegationsuebergabe ungueltig", reply_reason=reason
        )
        return None, {"blocked": reason, "task_id": task_id}

    if t_dict["id"].startswith("dag-") and not any(
        t_dict["id"].endswith(f"-{s}") for s in ["1", "2", "3", "4", "syn"]
    ):
        print(
            f"[OperationsAPI] WARNUNG (MEDIUM) _execute_kanban_task_async: Task {task_id} ist ein dag-*-Epic des entfernten "
            "dag_scheduler — Ausfuehrung nicht moeglich. Nachfolger: Workflow-Engine (/api/v2/workflows/templates/{id}/run).",
            file=sys.stderr,
        )
        return None, None

    try:
        from backend.model_routing import autonomy_level

        _autonomy = autonomy_level("operations")
    except Exception:
        _autonomy = "approval"

    if _autonomy != "autonomous":
        if await asyncio.to_thread(_kanban_autonomy_gate_sync, task_id, _autonomy) != "continue":
            return None, None

    try:
        await asyncio.to_thread(_kanban_mark_started_sync, task_id, t_dict.get("assignee") or "")
    except Exception as exc:
        print(
            f"[OperationsAPI] WARNUNG (MEDIUM) _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
            file=sys.stderr,
        )
    return t_dict, None


async def _resolve_assignee(
    task_id: str, t_dict: Dict[str, Any], profiles: Dict[str, Any]
) -> Optional[str]:
    """Ziel-Agent aus der Profil-SSOT; ``None``, wenn die Aufgabe blockiert wurde."""
    from backend.agent_aliases import UNKNOWN_AGENT_ID, resolve_agent_id

    # W2-B: leere/unbekannte Ziel-IDs muessen hart blockiert werden. known_ids
    # kommt aus der Profil-SSOT; nur wenn sie (degradiert) leer ist, bleibt der
    # Legacy-Alias-Pfad fuer unsignierte Kanban-Tasks erhalten.
    _known_ids = {
        str(p.get("id") or "") for p in profiles.values() if isinstance(p, dict)
    } or None
    raw_assignee = (t_dict.get("assignee") or "").strip()
    if not raw_assignee:
        raw_assignee = "default"
        try:
            await asyncio.to_thread(_kanban_assign_orchestrator_sync, task_id)
        except Exception as exc:
            print(
                f"[OperationsAPI] WARNUNG (MEDIUM) _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
                file=sys.stderr,
            )
    assignee = resolve_agent_id(raw_assignee, known_ids=_known_ids)
    if assignee == UNKNOWN_AGENT_ID or (
        t_dict.get("_delegation_signed") and _known_ids is None
    ):
        reason = f"UNKNOWN_AGENT_ID: {raw_assignee or '(leer)'} nicht in der Profil-SSOT"
        logger.error("[KanbanWorker] %s — Task %s wird nicht dispatched.", reason, task_id)
        await _block_dispatch(task_id, "UNKNOWN_AGENT_ID", reason)
        return None
    return assignee


async def _handoff_gate_ok(run: _KanbanRun) -> bool:
    """F030/W3-A: harter Konsument-Gate vor jedem kostenpflichtigen Dispatch.

    D11-H3: signierte Delegations-Kinder brauchen zwingend den vor dem
    Dispatch angelegten Envelope (``require_envelope=True``).
    """
    task_id, assignee = run.task_id, run.assignee
    _require_envelope = bool(run.task.get("_delegation_signed"))
    try:
        gate = await asyncio.to_thread(
            require_accepted_handoff, task_id, assignee,
            require_envelope=_require_envelope,
            # P0/B1/B9: der Produzent legt den Pflicht-Envelope als
            # `phase="dispatched"` VOR dem Dispatch an. Nur dieser
            # Vor-Dispatch-Gate darf den signierten Auftrag durchlassen;
            # accept_handoff() bleibt auf echte `result`-Quittungen
            # beschraenkt (kein Auftrag als Ergebnis).
            allow_dispatched_order=_require_envelope,
        )
    except Exception as gate_exc:
        logger.error(
            "[KanbanWorker] Handoff-Gate nicht auswertbar — Dispatch verweigert: %s",
            gate_exc,
        )
        gate = {"allowed": False, "reason": f"handoff_gate_unavailable: {gate_exc}"}
    if bool(gate.get("allowed", False)):
        return True
    reason = str(gate.get("reason") or "handoff_not_accepted")
    logger.error("[KanbanWorker] Handoff-Gate blockiert Task %s: %s", task_id, reason)
    await _block_dispatch(
        task_id, "handoff_not_accepted", reason, title=run.title, assignee=assignee
    )
    return False


def _resolve_task_model(run: _KanbanRun) -> None:
    """Modell der Aufgabe: Vorgabe, sonst Modell-Routing, sonst Agentenprofil."""
    t_dict, task_id = run.task, run.task_id
    model = (t_dict.get("model_override") or "").strip()
    provider_override = (t_dict.get("provider_override") or "").strip()
    if not model:
        try:
            from backend.model_routing import classify_task, is_enabled, resolve

            if is_enabled():
                _task_type = (t_dict.get("task_type") or "").strip() or classify_task(f"{run.title} {run.body}")
                _route = resolve(_task_type)
                if _route:
                    model = _route["model"]
                    provider_override = provider_override or _route["provider"]
                    print(f"[ModelRouting] Task {task_id}: '{_task_type}' -> {model} ({provider_override})")
        except Exception as _mr_err:
            print(f"[ModelRouting] Fallback auf Profilmodell: {_mr_err}")
    run.model = model or run.profile.get("model") or "deepseek/deepseek-chat"
    run.provider = provider_override


async def _inject_soul_tier(run: _KanbanRun) -> Optional[Dict[str, Any]]:
    """D15-H1/D08-M8: der 3-Tier-SOUL-Text wird HIER konsumiert — im echten
    Worker, nicht nur als Systemnachricht in state.db. Der effektive Tier
    wird aus Risikoklasse/Organigramm aufgelöst; der SOUL-Pin gegen das
    Inventar geprüft. Bei Drift fail-closed VOR dem kostenpflichtigen
    Dispatch. Rollen ohne Inventar-Pin bleiben dem Default-Deny des
    zentralen Compliance-Gates überlassen (kein Pin -> kein Driftbegriff).

    Liefert bei Drift das Ergebnis, mit dem die Aufgabe endet.
    """
    from archon.core.delegation import (
        build_dispatch_soul_context,
        format_soul_tier_block,
        soul_tier_already_injected,
    )

    task_id, assignee = run.task_id, run.assignee
    _soul_ctx = await asyncio.to_thread(
        build_dispatch_soul_context, assignee, str(run.profile.get("soul_mode") or "")
    )
    if not _soul_ctx.get("pin_ok", False) and _soul_ctx.get("inventory_known"):
        _soul_error_code = str(_soul_ctx.get("error_code") or "SOUL_SHA256_MISMATCH")
        _soul_reason = (
            f"SOUL-Pin nicht verifiziert: "
            f"{_soul_ctx.get('pin_error') or _soul_error_code}"
        )
        logger.error("[KanbanWorker] %s — Task %s wird nicht dispatched.", _soul_reason, task_id)
        await _block_dispatch(
            task_id, "SOUL_PIN_DRIFT", _soul_reason,
            error_code=_soul_error_code, title=run.title, assignee=assignee,
        )
        return {
            "blocked": "SOUL_PIN_DRIFT",
            "error_code": _soul_error_code,
            "task_id": task_id,
        }
    _soul_block = format_soul_tier_block(_soul_ctx.get("tier"), _soul_ctx.get("text"))
    if _soul_block and not soul_tier_already_injected(run.system_prompt):
        run.system_prompt = f"{run.system_prompt}\n\n{_soul_block}"
    return None


def _append_active_soul_tier(run: _KanbanRun, soul_mode: str) -> None:
    """W3-C/M2: der signierte soul_mode wird produktiv konsumiert, statt
    nur als tote System-Nachricht in state.db zu landen.
    """
    try:
        from archon.core.delegation import active_soul_tier_text, soul_tier_already_injected

        if soul_tier_already_injected(run.system_prompt):
            # D15-H1/D08-M8: der kanonische Konsument hat den effektiven
            # Tier bereits injiziert — kein doppelter SOUL-Block.
            logger.debug(
                "[KanbanWorker] SOUL-Tier fuer %s bereits im System-Prompt.", run.assignee
            )
            return
        _soul_text = active_soul_tier_text(run.assignee, soul_mode)
        if _soul_text:
            run.system_prompt += (
                f"\n\n[AKTIVER_SOUL_TIER: {soul_mode.upper()}]\n{_soul_text}\n"
                "[/AKTIVER_SOUL_TIER]"
            )
        elif soul_mode in ("pro", "full"):
            logger.error(
                "[KanbanWorker] SOUL-Tier '%s' fuer %s nicht gefunden — kompakter Fallback sichtbar.",
                soul_mode, run.assignee,
            )
    except Exception as _soul_exc:
        logger.error("[KanbanWorker] SOUL-Tier nicht konsumierbar: %s", _soul_exc)


def _apply_delegation_payload(run: _KanbanRun) -> None:
    """Haengt die signierte Delegation strukturiert an den System-Prompt."""
    task_id, _delegation_model = run.task_id, run.task.get("_delegation_payload_model")
    if _delegation_model is None:
        return
    structured = {
        k: v for k, v in _delegation_model.model_dump().items()
        if k in _DELEGATION_CHILD_FIELDS
    }
    structured.setdefault("task_id", task_id)
    try:
        from backend.trace_context import current_trace_id

        _active_trace = str(current_trace_id() or "")
    except Exception:
        _active_trace = ""
    # M6/D11: keine erfundenen Korrelations-IDs. Ein fehlender Trace
    # bleibt leer; `task_id` wird als eigenes, klar benanntes Feld
    # weitergegeben (kein `task:`-Pseudo-Trace, kein `trace:`-Pseudo-Corr).
    structured.setdefault("trace_id", _active_trace)
    structured.setdefault("correlation_id", "")
    structured.setdefault("task_id", task_id)
    run.reasoning_level = str(_delegation_model.reasoning_level or "medium")
    run.system_prompt = (
        f"{run.system_prompt}\n\n[STRUKTURIERTE_DELEGATION_JSON]\n"
        + json.dumps(structured, sort_keys=True, ensure_ascii=False)
        + "\n[/STRUKTURIERTE_DELEGATION_JSON]"
    )
    _append_active_soul_tier(run, str(structured.get("soul_mode") or "compact"))


def _register_for_shutdown(run: _KanbanRun) -> None:
    t_dict, task_id = run.task, run.task_id
    try:
        from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator

        graceful_shutdown_coordinator.register_task(
            task_id=task_id,
            title=t_dict.get("title", task_id),
            agent_name=t_dict.get("assignee", "system"),
            total_steps=1,
            current_step=0,
            state_payload={"task_id": task_id, "status": t_dict.get("status")},
        )
    except Exception as exc:
        print(
            f"[OperationsAPI] Fallback _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
            file=sys.stderr,
        )


async def _build_task_prompt(run: _KanbanRun) -> str:
    """Auftragstext mit Projektordner, Praezedenzfaellen und Bibliothekswissen."""
    t_dict, title, body = run.task, run.title, run.body
    proj_context = ""
    p_rel = run.deps.resolve_task_obsidian_rel(run.task_id)
    if p_rel:
        # N08-F03: iterdir()/is_file() und Pfadauflösung gehören in den
        # Threadpool; die Liste wird vor dem Materialisieren gekappt.
        proj_context = await _obsidian_project_context_async(p_rel)

    precedent_block = ""
    try:
        from backend.precedent_log import (
            find_matching_precedents,
            format_precedents_for_prompt,
            resolve_task_tenant_id,
        )

        _tenant_id = resolve_task_tenant_id(t_dict)
        _project_id = str(t_dict.get("project_id") or "")
        _matched_precs = await asyncio.to_thread(
            find_matching_precedents, _tenant_id, _project_id, f"{title} {body}"
        )
        precedent_block = format_precedents_for_prompt(_matched_precs)
    except Exception as exc:
        print(f"[OperationsAPI] Fallback _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}", file=sys.stderr)
    from plugins.arcx.ceo_cadre_governance_bridge import build_library_rag_context
    library_rag_block = await asyncio.to_thread(build_library_rag_context, f"{title}\n{body}")
    return f"Führe bitte folgende Projektaufgabe in Archon OS durch:\n\nTITEL: {title}\nAUFTRAG / DETAILS:\n{body}{proj_context}{precedent_block}{library_rag_block}\n\nLiefere eine klare, fundierte Ausarbeitung sowie die wichtigsten Handlungsschritte."


async def _fenced_dispatch(
    run: _KanbanRun, prompt: str, *, cancel_suffix: str = "", **extra: Any
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Der einzige Weg zum kostenpflichtigen Modellaufruf dieser Aufgabe.

    Vor JEDEM Aufruf: Abbruch pruefen, Lease bestaetigen, Handoff-Gate. Liefert
    ``(antwort, None)`` oder ``({}, ergebnis)``, wenn die Aufgabe hier endet.
    """
    import core_dispatcher

    task_id, token = run.task_id, run.cancel_token
    if token is not None:
        token.check()
    if run.lease_token:
        from backend.deadlock_supervisor import deadlock_supervisor as _fence

        if not await asyncio.to_thread(_fence.heartbeat, task_id, run.lease_token):
            if token is not None:
                token.cancel("lease_lost")
            raise asyncio.CancelledError("lease_lost")
    if not await _handoff_gate_ok(run):
        return {}, {"blocked": "handoff_not_accepted", "task_id": task_id}
    res = await core_dispatcher.dispatch_to_omniroute_or_container(
        agent_id=run.assignee,
        agent_name=run.agent_name,
        prompt=prompt,
        role=run.role,
        system_prompt=run.system_prompt,
        model=run.model,
        provider=run.provider,
        reasoning_level=run.reasoning_level,
        task_id=task_id,
        **extra,
    )
    # V04/DAG-Cancel: ein vom DAG/Dispatcher quittierter Cancel ist ein
    # Terminalzustand — nicht als `error`/`blocked` fehlinterpretieren.
    if str(res.get("status") or "").lower() == "cancelled" or bool(res.get("cancelled")):
        await asyncio.to_thread(
            _persist_kanban_result_sync, task_id, mode="cancelled",
            reply=f"Aufgabe durch DAG-/Dispatch-Cancel abgebrochen{cancel_suffix}",
        )
        return {}, {"cancelled": True, "task_id": task_id}
    return res, None


def _tokens_used(res: Dict[str, Any]) -> int:
    return int(
        res.get("total_tokens")
        or res.get("tokens_used")
        or ((res.get("input_tokens") or 0) + (res.get("output_tokens") or 0))
        or 0
    )


def _proof_limits(run: _KanbanRun) -> Tuple[str, int, int]:
    """Pruefbefehl, Token-Budget und bisherige Fehlversuche der Aufgabe."""
    t_dict = run.task
    _sidecar_tmeta: Dict[str, Any] = {}
    try:
        _sidecar_tmeta = (run.deps.load_kanban_meta().get("tasks") or {}).get(run.task_id) or {}
    except Exception:
        _sidecar_tmeta = {}
    _token_budget = int(t_dict.get("token_budget") or _sidecar_tmeta.get("token_budget") or 0)
    _proof_cmd = str(t_dict.get("proof_command") or _sidecar_tmeta.get("proof_command") or "").strip()
    _retry_cnt = int(t_dict.get("consecutive_failures") or t_dict.get("retry_count") or 0)
    return _proof_cmd, _token_budget, _retry_cnt


async def _record_proof_facts(run: _KanbanRun, res: Dict[str, Any]) -> Dict[str, Any]:
    _delegation_model = run.task.get("_delegation_payload_model")
    _delegation_dump = _delegation_model.model_dump() if _delegation_model is not None else {}
    _proof_facts: Dict[str, Any] = {}
    for _k in ("trace_id", "session_id", "correlation_id"):
        _v = res.get(_k) or _delegation_dump.get(_k)
        if _v:
            _proof_facts[_k] = str(_v)
    _prompt_info = res.get("effective_prompt_info")
    if _prompt_info:
        _proof_facts["effective_prompt_info"] = _prompt_info
    if _proof_facts:
        await asyncio.to_thread(_merge_task_meta_facts, run.task_id, _proof_facts)
    return _proof_facts


async def _apply_verifier_fact(
    run: _KanbanRun, verdict: Dict[str, Any], proof_facts: Dict[str, Any]
) -> Dict[str, Any]:
    """H14: ein Verifikationsbeleg aus dem bereits vorhandenen Primär-
    Verdict + modellosem Precheck. Kein zweiter QA-Modellcall mehr.
    """
    task_id, assignee = run.task_id, run.assignee
    _cross = _single_verifier_fact(
        task_id=task_id,
        verdict=verdict,
        primary_model=str(run.model or ""),
    )
    if not _cross.get("passed"):
        verdict = dict(verdict)
        verdict["status"] = "blocked"

    # Block 1 Live-Wiring: Verifier-Fehlschläge/Blocks automatisch ins Napkin-Fehlerlog schreiben
    if verdict.get("status") in ("blocked", "retry") and assignee:
        try:
            from local_memory_bridge import LocalMemoryBridge
            _nap_reason = str(verdict.get("reason") or _cross.get("reason") or "Verifier-Check fehlgeschlagen")[:180]
            _nb_err = LocalMemoryBridge()
            await asyncio.to_thread(
                _nb_err.record_mistake,
                str(assignee),
                f"Kanban-Task {task_id} ({verdict.get('status')})",
                _nap_reason,
                "Vor Abschluss Proof-Command & Akzeptanzkriterien vollständig verifizieren.",
                severity="high" if verdict.get("status") == "blocked" else "medium",
            )
        except Exception as _nap_exc:
            logger.debug("[OpsExec] Napkin-Auto-Log uebersprungen: %s", _nap_exc)
        verdict["block_kind"] = _cross.get("block_kind") or "cross_model_verification_failed_hitl"
        verdict["reason"] = _cross.get("reason") or "Cross-Modell-Verifier abgelehnt."
        verdict["hitl_options"] = ["override_budget", "retry", "abort"]
    _cross_fact = {
        "passed": bool(_cross.get("passed")),
        "verifier_model": _cross.get("verifier_model"),
        "model_call": bool(_cross.get("model_call")),
        "reason": _cross.get("reason"),
    }
    proof_facts["cross_model_verification"] = _cross_fact
    await asyncio.to_thread(
        _merge_task_meta_facts, task_id, {"cross_model_verification": _cross_fact}
    )
    return verdict


async def _persist_task_outcome(
    run: _KanbanRun,
    res: Dict[str, Any],
    raw_reply: str,
    verdict: Dict[str, Any],
    proof_facts: Dict[str, Any],
    proof_cmd: str,
) -> Tuple[str, str]:
    """Leitet den Zielstatus ab und speichert ihn; liefert Status und Antworttext."""
    is_success = verdict["status"] == "done" and res.get("status") == "success"
    _no_proof_review = (not proof_cmd) and res.get("status") == "success" and (verdict.get("proof") or {}).get("error_code") == "EMPTY_PROOF_COMMAND"
    target_status = "done" if is_success else ("review" if _no_proof_review else ("blocked" if verdict["status"] == "blocked" else "failed"))
    if _no_proof_review:
        verdict["block_kind"] = None
    reply = raw_reply or f"Aufgabe '{run.title}' abgeschlossen ({target_status})."
    if not is_success and not _no_proof_review and verdict.get("reason"):
        reply = f"{reply}\n\n[VERIFIER / HITL]: {verdict['reason']}"
    await asyncio.to_thread(
        _persist_kanban_result_sync, run.task_id, mode="result", title=run.title, assignee=run.assignee,
        target_status=target_status,
        reply=reply,
        verdict=verdict,
        proof_facts=proof_facts,
        is_success=is_success,
    )
    return target_status, reply


async def _write_obsidian_result(run: _KanbanRun, target_status: str, reply: str) -> None:
    obs_status_label = "ABGESCHLOSSEN" if target_status == "done" else target_status.upper()
    # N08-F02: NS etc. ist blockierendes FS-I/O und gehoert nicht in den
    # Event-Loop. Der Sync-Helfer laeuft ueber asyncio.to_thread und
    # kappen das Reply vor dem Schreiben.
    try:
        from backend.post_task_pipeline import get_vault_dir

        await _persist_obsidian_final(
            task_id=run.task_id,
            title=run.title,
            assignee=run.assignee,
            status_label=obs_status_label,
            reply=reply,
            vault_dir=get_vault_dir(),
            rel_path=run.deps.resolve_task_obsidian_rel(run.task_id),
        )
    except Exception as e_upd:
        print(f"[OperationsAPI] Could not update obsidian markdown: {e_upd}", file=sys.stderr)


def _broadcast_task_status(run: _KanbanRun, target_status: str, *, ticker: bool) -> None:
    try:
        main = get_provider("app_main")
        if hasattr(main, "broadcast_event"):
            main.broadcast_event(
                "kanban_updated",
                {"action": "status_changed", "task_id": run.task_id, "from": "in_progress", "to": target_status},
            )
            if ticker:
                main.broadcast_event(
                    "ticker_update",
                    {
                        "agent": run.agent_name,
                        "message": f"Aufgabe '{run.title[:30]}...' ({target_status}).",
                        "time": datetime.datetime.now().strftime("%H:%M:%S"),
                    },
                )
    except Exception as exc:
        print(
            f"[OperationsAPI] WARNUNG (MEDIUM) _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
            file=sys.stderr,
        )


async def _verify_reply(
    run: _KanbanRun, raw_reply: str, limits: Tuple[str, int, int], token_used: int, *, retries: int = 0
) -> Dict[str, Any]:
    from backend.kanban_verifier import verify_card_completion

    proof_cmd, token_budget, retry_count = limits
    return await asyncio.to_thread(
        verify_card_completion,
        task_id=run.task_id,
        result_text=raw_reply,
        proof_command=proof_cmd or None,
        token_used=token_used,
        token_budget=token_budget,
        retry_count=retry_count + retries,
    )


async def _work_on_task(run: _KanbanRun) -> Any:
    """Dispatch, Pruefung mit hoechstens einem Nachversuch, Ergebnis speichern."""
    task_prompt = await _build_task_prompt(run)
    res, ended = await _fenced_dispatch(run, task_prompt)
    if ended is not None:
        return ended
    raw_reply = (res.get("content") or "").strip()
    token_used = _tokens_used(res)
    limits = _proof_limits(run)
    verdict = await _verify_reply(run, raw_reply, limits, token_used)
    if verdict["status"] == "retry":
        res, ended = await _fenced_dispatch(
            run,
            f"{task_prompt}\n\n[VERIFIER RETRY]: {verdict['reason']}",
            cancel_suffix=" (Retry)",
            trajectory_reason="retry:verifier",
        )
        if ended is not None:
            return ended
        raw_reply = (res.get("content") or "").strip()
        token_used += _tokens_used(res)
        verdict = await _verify_reply(run, raw_reply, limits, token_used, retries=1)

    proof_facts = await _record_proof_facts(run, res)
    verdict = await _apply_verifier_fact(run, verdict, proof_facts)
    target_status, reply = await _persist_task_outcome(
        run, res, raw_reply, verdict, proof_facts, limits[0]
    )
    await _write_obsidian_result(run, target_status, reply)
    _broadcast_task_status(run, target_status, ticker=True)
    return None


async def _execute_kanban_task_inner(task_id: str, *, lease_token: str = "") -> Any:
    """Fuehrt eine Kanban-Aufgabe autonom ueber core_dispatcher aus (alter dag_scheduler entfernt)."""
    import core_dispatcher

    deps = _resolve_deps()
    cancel_token = await _open_cancel_token(task_id)
    t_dict, ended = await _admit_task(task_id)
    if t_dict is None:
        return ended

    profiles = await asyncio.to_thread(deps.load_profiles_map)
    assignee = await _resolve_assignee(task_id, t_dict, profiles)
    if assignee is None:
        return {"blocked": "UNKNOWN_AGENT_ID", "task_id": task_id}

    prof = profiles.get(assignee, {})
    title = t_dict.get("title") or "Aufgabe"
    run = _KanbanRun(
        task_id=task_id, lease_token=lease_token, task=t_dict, deps=deps, cancel_token=cancel_token,
        assignee=assignee, profile=prof, title=title, body=t_dict.get("body") or title,
        agent_name=prof.get("name") or assignee,
    )
    _resolve_task_model(run)
    run.role = core_dispatcher._dispatch_role_from_profile(prof)
    run.system_prompt = (
        prof.get("prompt")
        or prof.get("system_prompt")
        or f"Du bist {run.agent_name} in Archon OS. Bearbeite die Aufgabe präzise, lösungsorientiert und strukturiert."
    )
    ended = await _inject_soul_tier(run)
    if ended is not None:
        return ended
    _apply_delegation_payload(run)

    try:
        _register_for_shutdown(run)
        return await _work_on_task(run)
    except asyncio.CancelledError:
        try:
            await asyncio.to_thread(
                _persist_kanban_result_sync,
                task_id,
                mode="cancelled",
                reply="Aufgabe abgebrochen (Cancel oder Lease-Verlust)",
            )
        except Exception as exc:
            await asyncio.to_thread(_cancel_persist_failed, task_id, exc)
        raise
    except Exception as ex:
        print(f"[OperationsAPI] Execution failed for {task_id}: {ex}", file=sys.stderr)
        await asyncio.to_thread(
            _persist_kanban_result_sync,
            task_id,
            mode="error",
            title=title,
            assignee=assignee,
            reply=f"Fehler bei Ausführung: {ex}",
        )
        _broadcast_task_status(run, "blocked", ticker=False)
    finally:
        try:
            from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator

            graceful_shutdown_coordinator.unregister_task(task_id)
        except Exception as exc:
            print(
                f"[OperationsAPI] Fallback _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
                file=sys.stderr,
            )
    return None


OBSIDIAN_REPLY_HARD_CAP_CHARS = 64_000


OBSIDIAN_PROJECT_FILES_CAP = 12


def _obsidian_project_context_sync(
    rel_path: str, limit: int = OBSIDIAN_PROJECT_FILES_CAP
) -> str:
    """N08-F03: Sync-Helfer NUR via _obsidian_project_context_async aufrufen."""
    from backend.operations_projects import safe_path_within
    from backend.post_task_pipeline import get_vault_dir

    vault = Path(get_vault_dir()).resolve()
    p_dir = safe_path_within(vault, rel_path)
    if p_dir is None:
        logger.warning("[OperationsAPI] Unsicherer Obsidian-Pfad abgewiesen: %s", rel_path)
        return ""
    context = f"\n\nPROJEKT-ORDNER IM OBSIDIAN VAULT: `{rel_path}`\n"
    end_dir = p_dir / "03_Endprodukte"
    if not end_dir.is_dir():
        return context
    files: list[str] = []
    for entry in end_dir.iterdir():
        if len(files) >= limit:
            break
        if entry.is_file() and not entry.name.startswith("."):
            files.append(entry.name)
    if files:
        context += (
            "Bereits vorhandene Projektergebnisse in 03_Endprodukte:\n"
            + "\n".join(f"- {name}" for name in files)
            + "\n"
        )
    return context


async def _obsidian_project_context_async(rel_path: str) -> str:
    """N08-F03: Verzeichnisauflistung nie im Event-Loop, hart auf 12 Namen."""
    if not rel_path:
        return ""
    try:
        return await asyncio.to_thread(_obsidian_project_context_sync, rel_path)
    except Exception as exc:
        logger.warning("[OperationsAPI] Obsidian-Projektkontext nicht lesbar: %s", exc)
        return ""


def _obsidian_reply_capped(reply: Any) -> str:
    """N08-F02 + N08-F03: konfigurierbare Kappe MIT harter Obergrenze."""
    try:
        cap = int(os.environ.get("ARCHON_OBSIDIAN_REPLY_MAX_CHARS", "20000"))
    except (TypeError, ValueError):
        cap = 20000
    cap = max(200, cap)
    if cap > OBSIDIAN_REPLY_HARD_CAP_CHARS:
        logger.warning(
            "[Obsidian] ARCHON_OBSIDIAN_REPLY_MAX_CHARS=%s ueber der harten Kappe %s — geklemmt.",
            cap, OBSIDIAN_REPLY_HARD_CAP_CHARS,
        )
        cap = OBSIDIAN_REPLY_HARD_CAP_CHARS
    text = str(reply or "")
    if len(text) <= cap:
        return text
    return text[:cap] + f"\n\n[… gekürzt: {len(text) - cap} Zeichen …]"


def _persist_obsidian_final_sync(
    *,
    task_id: str,
    title: str,
    assignee: str,
    status_label: str,
    reply: str,
    vault_dir: Any,
    rel_path: Optional[str],
) -> bool:
    """N08-F02: synchrone FS-Arbeit — NUR ueber _persist_obsidian_final aufrufen."""
    from backend.operations_projects import safe_path_within

    vault = Path(vault_dir).resolve()
    p_dir = safe_path_within(vault, rel_path) if rel_path else None
    if p_dir is None:
        return False
    end_dir = p_dir / "03_Endprodukte"
    if not end_dir.is_dir():
        return False
    content = (
        f"# {title}\n\n"
        f"**Task:** `{task_id}` | **Ziel-Agent:** `@{assignee}` | "
        f"**Status:** {status_label}\n\n{_obsidian_reply_capped(reply)}\n"
    )
    for f in end_dir.iterdir():
        if task_id in f.name and f.suffix == ".md":
            f.write_text(content, encoding="utf-8")
            return True
    slug = "".join(c if c.isalnum() or c in "-_" else "-" for c in str(title).lower())[:40].strip("-")
    (end_dir / f"{task_id}-{slug}.md").write_text(content, encoding="utf-8")
    return True


async def _persist_obsidian_final(**kwargs: Any) -> bool:
    """N08-F02: blockierendes Obsidian-FS-I/O aus dem Event-Loop auslagern."""
    return await asyncio.to_thread(_persist_obsidian_final_sync, **kwargs)


def _single_verifier_fact(
    task_id: str,
    verdict: Dict[str, Any],
    primary_model: str,
    diff_text: str = "",
) -> Dict[str, Any]:
    """H14: EIN Verifikationsbeleg pro Task — kein zweiter QA-Modellcall.

    Der Kanban-Worker prueft das Ergebnis bereits ueber
    ``verify_card_completion`` (Budget, Proof, Inhalt). Der zusaetzliche
    ``qa_test_engineer``-Dispatch war ein zweiter kostenpflichtiger Call auf
    demselben Ergebnis. Hier wird der bestehende Verdict mit dem
    modelllosen Cross-Modell-Precheck (geloeschte Test-Assertions) zu EINEM
    Beleg verknuepft. Fail-closed: ohne bestandenen Primärverdict oder mit
    fehlgeschlagenem Precheck gibt es kein ``passed`` und kein ``done``.
    Der echte Cross-Modell-Call bleibt ausschliesslich dem expliziten
    HITL-Chokepoint (``_cross_model_verify_task_result``) vorbehalten.
    """
    from backend.kanban_verifier import cross_model_verify_card

    precheck = cross_model_verify_card(task_id, primary_model, diff_text)
    primary_ok = bool(verdict.get("verified")) and str(verdict.get("status") or "").lower() == "done"
    precheck_ok = bool(precheck.get("passed"))
    passed = primary_ok and precheck_ok
    reason = str(verdict.get("reason") or "")
    if not precheck_ok:
        reason = f"{reason} | {precheck.get('reason') or 'Cross-Model-Precheck fehlgeschlagen.'}".strip(" |")
    return {
        "passed": passed,
        "requires_hitl": not passed,
        "block_kind": (
            None if passed
            else precheck.get("block_kind") or verdict.get("block_kind") or "verifier_failed_hitl"
        ),
        "reason": reason[:1000] or "Kein Verifikationsbeleg.",
        "verifier_model": precheck.get("verifier_model"),
        "verifier": "verify_card_completion+cross_model_precheck",
        "model_call": False,
    }


async def _cross_model_verify_task_result(
    *,
    task_id: str,
    result_text: str,
    primary_model: str,
    diff_text: str = "",
    system_prompt: str = "",
) -> Dict[str, Any]:
    """D14/MED: echter Cross-Modell-Call im regulaeren Abschluss-Gate."""
    from backend.kanban_verifier import cross_model_verify_card

    min_chars = 200
    try:
        min_chars = int(os.environ.get("ARCHON_CROSS_MODEL_VERIFY_MIN_CHARS", "200"))
    except (TypeError, ValueError):
        pass
    # N14-F08/N13-F03: der alte Kurzschluss lieferte bei <min_chars und
    # leerem Diff `passed=True, model_call=False, skipped=True` — der
    # Konsument setzte daraufhin `done` ohne jeden Verifikationsbeleg.
    # Kurze Resultate sind gerade der riskante Fall: immer Precheck + echten
    # Verifier-Call (fail-closed), kein Fail-Open-Default über die Env.
    short_result = (
        len(str(result_text or "").strip()) < min_chars
        and not str(diff_text or "").strip()
    )
    short_note = "Kurzergebnis ohne Diff; " if short_result else ""

    precheck = cross_model_verify_card(task_id, primary_model, diff_text)
    if not precheck.get("passed"):
        return {
            "passed": False,
            "requires_hitl": True,
            "block_kind": precheck.get("block_kind") or "cross_model_precheck_hitl",
            "reason": precheck.get("reason") or "Cross-Model-Precheck fehlgeschlagen.",
            "verifier_model": precheck.get("verifier_model"),
            "model_call": False,
        }

    verifier_model = str(precheck.get("verifier_model") or "").strip()
    if not verifier_model or verifier_model == str(primary_model or "").strip():
        return {
            "passed": False,
            "requires_hitl": True,
            "block_kind": "cross_model_unavailable_hitl",
            "reason": "Kein unabhaengiges Verifier-Modell bestimmbar (fail-closed).",
            "verifier_model": verifier_model,
            "model_call": False,
        }

    prompt = (
        "Du bist der UNABHAENGIGE Cross-Modell-Verifier einer anderen Modellfamilie. "
        "Pruefe das folgende Arbeitsergebnis auf unbelegte Behauptungen, logische "
        "Brueche und fehlende Nachweise. Antworte AUSSCHLIESSLICH als JSON: "
        '{"passed": true|false, "reason": "..."}. Bei Zweifeln passed=false.\n\n'
        f"ERGEBNIS ZUR PRUEFUNG:\n{(result_text or '')[:12000]}"
    )
    try:
        import core_dispatcher

        verifier_system = (
            str(system_prompt or "").strip()
            + "\n\n[ROLLENWECHSEL] Du bist jetzt der UNABHAENGIGE Cross-Modell-Verifier "
            'einer anderen Modellfamilie. Antworte ausschliesslich mit reinem JSON '
            '{"passed": bool, "reason": str}.'
        )
        res = await core_dispatcher.dispatch_to_omniroute_or_container(
            agent_id="qa_test_engineer",
            agent_name="Cross-Model Verifier",
            prompt=prompt,
            role="Independent QA verifier (different model family)",
            system_prompt=verifier_system,
            model=verifier_model,
            task_id=task_id,
            trajectory_reason="tool:cross_model_verify",
        )
        content = str(res.get("content") or "").strip()
        # N14-F06: nur ein valides JSON-Objekt mit bool `passed` und
        # nichtleerer Begründung gilt. Freitext-Marker wie FREIGABE/PASS
        # sind kein Verifier-Urteil und duerfen nie eine Finalisierung
        # ohne Decide-Chokepoint erlauben (fail-closed).
        parsed: Dict[str, Any] = {}
        match = re.search(r"\{.*\}", content, re.DOTALL)
        if match:
            try:
                candidate = json.loads(match.group(0))
            except (TypeError, ValueError):
                candidate = None
            if isinstance(candidate, dict):
                parsed = candidate
        passed = (
            parsed.get("passed") is True
            and isinstance(parsed.get("reason"), str)
            and bool(str(parsed.get("reason") or "").strip())
        )
        return {
            "passed": passed,
            "requires_hitl": not passed,
            "block_kind": None if passed else "cross_model_verification_failed_hitl",
            "reason": (short_note + str(parsed.get("reason") or "Keine Begruendung geliefert."))[:1000],
            "verifier_model": verifier_model,
            "model_call": True,
        }
    except Exception as exc:
        logger.error("[CrossModel] Verifier-Dispatch fehlgeschlagen (fail-closed): %s", exc)
        return {
            "passed": False,
            "requires_hitl": True,
            "block_kind": "cross_model_verification_failed_hitl",
            "reason": f"Cross-Modell-Verifikation nicht abschliessbar: {exc}"[:1000],
            "verifier_model": verifier_model,
            "model_call": True,
        }
