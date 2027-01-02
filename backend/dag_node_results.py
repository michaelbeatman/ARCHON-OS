"""Ergebnis eines DAG-Knotens: Kosten, Ausgabe, Kanban-Status, Warteschlange fuer Fehler, HITL-Freigabe."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Callable, Dict, List, Optional

from backend.dag_persistence import _connect, _ledger_tenant

logger = logging.getLogger("archon.workflow_dag")

_CARD_WAIT_STEPS = 50
_CARD_WAIT_SEC = 0.2



def _register_hitl_gate_decision(
    run_id: str,
    wf_id: str,
    node: Dict[str, Any],
    upstream: Dict[str, Any],
    db_path: Optional[str] = None,
    tenant_id: Optional[str] = None,
) -> Optional[str]:
    node_id = str(node.get("id") or "")
    # Doppelte HITL-Decisions verhindern: falls fuer (run_id, node_id) bereits
    # eine Decision existiert, diese wiederverwenden statt neu anzulegen.
    try:
        with _connect(db_path, tenant_id=tenant_id) as conn:
            row = conn.execute(
                "SELECT output_json FROM workflow_node_states "
                "WHERE tenant_id = ? AND run_id = ? AND node_id = ?",
                (_ledger_tenant(), run_id, node_id),
            ).fetchone()
        if row:
            prev_out = json.loads(row["output_json"] or "{}")
            prev_id = prev_out.get("decision_id")
            if prev_id:
                return str(prev_id)
    except RuntimeError:
        # D03/H2: Tenant-/Pfad-Auflösung nie als "kein Duplikat" fehlinterpretieren.
        raise
    except Exception as exc:
        logger.debug(f"[WorkflowDAG] HITL-Decision-Dedupe-Check fehlgeschlagen: {exc}")
    try:
        # A1: bestehende Factory-Injektion statt backend -> archon.routers.
        from archon.core.permissions import get_decision_factory

        create_decision = get_decision_factory()
        if create_decision is None:
            logger.debug("[WorkflowDAG] Decision-Factory nicht registriert — HITL-Gate bleibt ohne Decision-ID")
            return None
        node_title = str(node.get("title") or node.get("id") or "Haltepunkt").strip()
        node_prompt = str(node.get("prompt") or "").strip()
        title = f"Workflow-Freigabe: {node_title} ({run_id})"
        gate_warnings: List[str] = []
        for _up_val in (upstream or {}).values():
            if isinstance(_up_val, dict):
                for _w in (_up_val.get("warnings") or []):
                    _ws = str(_w or "").strip()
                    if _ws and _ws not in gate_warnings:
                        gate_warnings.append(_ws)
        summary_lines = [
            f"Vorlage: {wf_id} (Lauf {run_id})",
            f"Haltepunkt: {node_title} ({node_id})",
        ]
        if node_prompt:
            summary_lines.append(f"Zu pruefen: {node_prompt}")
        else:
            summary_lines.append("Zu pruefen: Ergebnisse der vorherigen Schritte im Detailbereich pruefen und freigeben.")
        if gate_warnings:
            summary_lines.append("Warnung: " + " | ".join(gate_warnings))
        deci = create_decision(
            "workflow_hitl_gate",
            title,
            "\n".join(summary_lines),
            ref_id=f"{run_id}:{node.get('id')}",
            # A6/D04: Vier-Augen-Fail-Closed verlangt einen zuordenbaren Ersteller.
            # Hintergrund-DAG ohne interaktive Session -> dokumentierter
            # Service-Principal als verantwortlicher Produzent.
            created_by="workflow-dag-service",
        )
        if isinstance(deci, dict):
            return str(deci.get("id") or deci.get("task_id") or "")
    except Exception as exc:
        logger.warning(f"[WorkflowDAG] HITL-Decision konnte nicht angelegt werden: {exc}")
    return None


def _gate_card_outcome(run_id: str, node_id: str) -> tuple[str, bool]:
    """Freigabekarte zu einem Haltepunkt und ob ihre Entscheidung schon vollstaendig gespeichert ist."""
    from backend.kanban_sidecar import load_kanban_meta

    for task_id, entry in ((load_kanban_meta() or {}).get("tasks") or {}).items():
        decision = (entry or {}).get("decision") if isinstance(entry, dict) else None
        if isinstance(decision, dict) and decision.get("ref_id") == f"{run_id}:{node_id}":
            return str(task_id), bool(decision.get("entschieden_am"))
    return "", False


async def report_on_gate_card(
    run_id: str, node: Dict[str, Any], out: Dict[str, Any], failed: bool, update_card: Callable[..., Any],
) -> None:
    """Die Freigabekarte zeigt das echte Ende: Ergebnis oder Fehler statt nur „Fertig“."""
    try:
        # Die Entscheidung prueft den Kartenstand noch nach. Erst danach darf er sich wieder aendern.
        for _ in range(_CARD_WAIT_STEPS):
            task_id, settled = await asyncio.to_thread(_gate_card_outcome, run_id, str(node.get("id") or ""))
            if settled or not task_id:
                break
            await asyncio.sleep(_CARD_WAIT_SEC)
        if not task_id or not settled:
            return
        text = str((out.get("error") or out.get("failure_reason")) if failed else out.get("content") or "")
        await asyncio.to_thread(
            update_card, task_id, "blocked" if failed else "done",
            result=f"Fehlgeschlagen: {text or 'kein Grund genannt'}" if failed else text,
            block_kind="order_failed" if failed else None,
            event_kind="failed" if failed else "completed",
        )
    except Exception as exc:
        logger.warning("[WorkflowDAG] Freigabekarte zu '%s' nicht nachgezogen: %s", run_id, exc)


def _blocked_node_result(node: Dict[str, Any], reason: str) -> Dict[str, Any]:
    return {
        "status": "error", "error": reason, "block_kind": "node_budget",
        "needs_human": True, "failure_reason": reason,
        "node_id": node.get("id"),
        "agent_id": str(node.get("agent_id") or ""),
        "content": "", "cost_usd": 0.0,
    }


def _build_node_output(
    *,
    node: Dict[str, Any],
    agent_id: str,
    model: str,
    res: Dict[str, Any],
    content: str,
    is_error: bool,
    kanban_task_id: Optional[str],
    _cost_usd: Optional[float],
    _cost_unverified: bool,
    quality_report: Optional[Dict[str, Any]],
    revisions_used: int,
    deliverable_path: str,
    tool_trace: List[Dict[str, Any]],
    parsed_output: Optional[Any],
) -> Dict[str, Any]:
    """B8/S2: Return-Normalisierung als modul-lokaler Helper.

    Ebenfalls bewusst in dieser Datei: ``test_reaudit_stage9.py:57`` sucht
    ``"cost_unverified": _cost_unverified`` im Dateitext.
    """
    out: Dict[str, Any] = {
        "status": "error" if is_error else "success",
        "node_id": node.get("id"),
        "agent_id": agent_id,
        "model": res.get("model") or model,
        "content": content,
        "error": res.get("error") or "",
        "input_tokens": int(res.get("input_tokens") or 0),
        "output_tokens": int(res.get("output_tokens") or 0),
        "kanban_task_id": kanban_task_id,
        "cost_usd": _cost_usd,
        "cost_unverified": _cost_unverified,
    }
    if quality_report is not None:
        out["quality_score"] = int(quality_report.get("score", 0))
        out["quality_report"] = quality_report
        out["revisions_used"] = revisions_used
    if deliverable_path:
        out["deliverable_path"] = deliverable_path
    if tool_trace:
        out["tool_trace"] = tool_trace
    if parsed_output is not None:
        out["parsed_output"] = parsed_output
    return out


def _finalize_kanban_status(
    kanban_task_id: Optional[str],
    is_error: bool,
    content: str,
    out: Dict[str, Any],
    node: Dict[str, Any],
    agent_id: str,
    kanban_update: Callable[..., None],
) -> None:
    """B8/S2: Kanban-Final als Helper (3 Ternaries aus der Facade heraus).

    S3: ``kanban_update`` wird zur Aufrufzeit uebergeben, damit
    ``patch("backend.workflow_dag_runner._update_kanban_task_status")`` greift.
    """
    kanban_update(
        kanban_task_id,
        "blocked" if is_error else "done",
        result=content or out["error"],
        block_kind="workflow_error" if is_error else None,
        event_kind="workflow_node_failed" if is_error else "workflow_node_completed",
        event_payload={"node_id": node.get("id"), "agent_id": agent_id, "status": out["status"]},
    )


def _enqueue_dag_node_dlq(
    node: Dict[str, Any],
    idempotency_key: Optional[str],
    error_text: str,
) -> None:
    """H: Retry-Erschöpfung in die bestehende DLQ stellen — stabiler Key verhindert Duplikate."""
    stable_key = (
        "dag-node-retry-exhausted:"
        f"{idempotency_key or node.get('id') or 'unknown'}"
    )
    payload = {
        "node_id": str(node.get("id") or ""),
        "node_type": str(node.get("type") or ""),
        "idempotency_key": str(idempotency_key or ""),
        "error": str(error_text)[:1000],
    }
    try:
        from backend.dead_letter_queue import dead_letter_queue_manager as _dlq
        result = _dlq.enqueue_task(
            job_type="workflow_node",
            source_module="backend.workflow_dag_runner",
            payload=payload,
            priority=1,
            idempotency_key=stable_key,
        )
        if result.get("queued"):
            logger.warning(
                "[WorkflowDAG] Node '%s' nach Retry-Erschöpfung in DLQ gestellt: %s",
                node.get("id"), stable_key,
            )
        else:
            logger.debug("[WorkflowDAG] DLQ-Eintrag %s bereits vorhanden: %s", stable_key, result)
    except Exception as exc:
        logger.warning("[WorkflowDAG] DLQ-Eintrag für Node '%s' fehlgeschlagen: %s", node.get("id"), exc)
