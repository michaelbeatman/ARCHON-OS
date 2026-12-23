"""Zulassung einer Kanban-Aufgabe: Abbruch, Signatur, Autonomie, Agent, Handoff-Gate, Modell."""

from __future__ import annotations

import asyncio
import logging
import sys
from dataclasses import dataclass
from typing import Any, Dict, Optional

from backend import kanban_task_store
from backend.handoff_desk import require_accepted_handoff
from backend.kanban_task_store import (
    ExecutionDeps,
    _cancel_persist_failed,
    _kanban_assign_orchestrator_sync,
)
from backend.kanban_vault_io import _obsidian_project_context_async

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
                kanban_task_store._persist_kanban_result_sync,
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
                kanban_task_store._persist_kanban_result_sync,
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
        kanban_task_store._persist_kanban_result_sync,
        task_id,
        mode="result",
        target_status="blocked",
        verdict=verdict,
        reply=f"Dispatch verweigert: {reply_reason or reason}"[:500],
        **persist,
    )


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
