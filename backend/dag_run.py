"""P4-B: Run-Orchestrierung, Per-Run-Lock und DAG-Hauptschleife.

Exakt aus workflow_dag_runner.py extrahiert; keine Verhaltensaenderung.
"""

from __future__ import annotations

import asyncio
import json
import logging
import secrets
import threading
import time
from typing import Any, Dict, List, Optional, Set

from backend.dag_execution import (
    _estimate_dag_node_cost_eur,
    _exec_with_retry_and_timeout,
    _register_hitl_gate_decision,
    _update_kanban_task_status,
    default_agent_node_executor,
)
from backend.dag_node_results import report_on_gate_card
from backend.dag_node_run import (
    _broadcast_node_state,
    _build_node_call,
    _idempotency_db_scope,
    _items_from_upstream,
    _node_upstream,
    _reuse_cached_node,
    _trace_node,
)
from backend.dag_observability import (
    _otel_end,
    _otel_start,
    _recovery_audit,
)
from backend.dag_persistence import (
    FAILURE_NODE_STATES,
    TERMINAL_NODE_STATES,
    ExecutorFn,
    _claim_kernel_run,
    _dag_tenant_id,
    _finalize_run_sync,
    _kernel_for_run,
    _lease_heartbeat,
    _LeaseGuard,
    _load_run_gate_state_sync,
    _persist_node_state_sync,
    _persist_node_states_cancelled_sync,
    _persist_run_cancelled_sync,
    _suspend_run_at_gate,
)
from backend.dag_run_state import (
    _bind_run_trajectory,
    _dag_server_trajectory_id,
    _DagNodeCall,
    _DagRun,
    _inherit_run_replans,
    _refuse_unknown_dependency,
    _resolve_run_status,
    _validate_run_plan,
)
from backend.dag_validation import (
    _all_dependencies_for_node,
    _edge_condition_matches,
    _extract_edge_map,
    compute_node_fingerprint,
)
from backend.node_plugin_params import (
    describe_node_plugin_run,
    merged_plugin_params,
    node_plugin_requires_hitl,
)
from backend.runtime_hooks import resolve_hook

logger = logging.getLogger("archon.workflow_dag")


# Per-run_id-Locks: verhindert doppelte/parallele Ausfuehrung desselben Runs.
# Erzeugung neuer Locks geschuetzt ueber threading.Lock (Sync-Kontext, async-sicher).
_RUN_LOCKS: Dict[str, asyncio.Lock] = {}
_locks_guard = threading.Lock()
_MAX_RUN_LOCKS = 512


def _get_run_lock(run_id: str) -> asyncio.Lock:
    with _locks_guard:
        lock = _RUN_LOCKS.get(run_id)
        if lock is None:
            if len(_RUN_LOCKS) >= _MAX_RUN_LOCKS:
                for k in list(_RUN_LOCKS.keys()):
                    if not _RUN_LOCKS[k].locked():
                        _RUN_LOCKS.pop(k, None)
                        if len(_RUN_LOCKS) < _MAX_RUN_LOCKS:
                            break
            lock = asyncio.Lock()
            _RUN_LOCKS[run_id] = lock
        return lock

async def run_workflow_dag(
    dag_def: Dict[str, Any],
    executor_fn: Optional[ExecutorFn] = None,
    run_id: Optional[str] = None,
    gate_approvals: Optional[Dict[str, bool]] = None,
    db_path: Optional[str] = None,
    cancel_token: Optional[Any] = None,
    *,
    fencing_token: str = "",
    lease_guard: Optional[_LeaseGuard] = None,
    kernel: Optional[Any] = None,
    tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Wrapper: persistiert 'cancelled' auch bei CancelledError (BaseException)."""
    try:
        return await _run_workflow_dag_impl(
            dag_def, executor_fn=executor_fn, run_id=run_id,
            gate_approvals=gate_approvals, db_path=db_path,
            cancel_token=cancel_token, fencing_token=fencing_token,
            lease_guard=lease_guard, kernel=kernel, tenant_id=tenant_id,
        )
    except asyncio.CancelledError:
        rid = run_id or ""
        if rid:
            # D08/F035-DAG: Schreibzugriff in den Threadpool, NOCH VOR dem
            # Re-raise. D07/F1: Persistenzfehler auf ERROR + Audit/DLQ statt
            # logger.debug (frueher blieb der Run sichtbar 'running').
            try:
                outcome = await asyncio.to_thread(
                    _persist_run_cancelled_sync, db_path, rid, tenant_id
                )
                # V04: Nodes ebenfalls terminal markieren — kein `running`-Rest.
                node_outcome = await asyncio.to_thread(
                    _persist_node_states_cancelled_sync, db_path, rid, tenant_id
                )
                if node_outcome.get("error"):
                    raise RuntimeError(f"Node-Cancel nicht persistiert: {node_outcome['error']}")
                # N13-F02: Trajectory bei Cancel terminal schliessen, sonst
                # bleibt ein Zombie-Budget mit verbrauchten Hops/Tokens active.
                from backend.trajectory_budget import close_trajectory
                _cancel_tid = _dag_server_trajectory_id(dag_def, rid, allow_stored=True)
                await asyncio.to_thread(
                    close_trajectory, _cancel_tid, "cancelled", db_path=db_path
                )
                if not outcome.get("updated"):
                    from backend.durable_execution_kernel import CANCELLED

                    active_kernel = kernel or _kernel_for_run(db_path)
                    await asyncio.to_thread(
                        active_kernel.transition, rid, CANCELLED, fencing_token,
                        reason="cancelled_not_persisted",
                    )
            except Exception as exc:
                detail = f"{type(exc).__name__}: {exc}"[:500]
                logger.error(
                    "[WorkflowDAG] Cancelled-Status nicht persistierbar für %s: %s",
                    rid, detail, exc_info=exc,
                )
                _recovery_audit("cancel_status_persist_failed", {"run_id": rid, "detail": detail})
                if cancel_token is not None and hasattr(cancel_token, "_record_failed_cancel"):
                    cancel_token._record_failed_cancel(f"Cancel-Status {rid}: {detail}")
        raise


async def _run_workflow_dag_impl(
    dag_def: Dict[str, Any],
    executor_fn: Optional[ExecutorFn] = None,
    run_id: Optional[str] = None,
    gate_approvals: Optional[Dict[str, bool]] = None,
    db_path: Optional[str] = None,
    cancel_token: Optional[Any] = None,
    *,
    fencing_token: str = "",
    lease_guard: Optional[_LeaseGuard] = None,
    kernel: Optional[Any] = None,
    tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Fuehrt einen Workflow-DAG aus (mit Per-run_id-Lock gegen Doppel-Ausfuehrung).
    `dag_def`: {
        "id": "...",
        "nodes": [{"id": "...", "type": "agent|fanout|gate", "depends_on": [...], ...}],
        "edges": [{"from": "...", "to": "...", "condition": "always|on_success|on_failure", "data_mode": "full|summary|artifact_only|none"}]
    }
    """
    rid = run_id or f"wfrun-{secrets.token_hex(5)}"
    # D03/H2: Tenant einmal fail-closed auflösen. Der Lock-Key ist
    # tenant-skopiert (gleiche run_id in zwei Mandanten darf sich nicht
    # gegenseitig als "already_running" blockieren), alle Ledger-Schreib-
    # zugriffe erhalten die explizite tenant_id.
    ledger_tenant = _dag_tenant_id(tenant_id)
    tenant_id = ledger_tenant
    # Zentrale Cancel-Propagation: Run-Token oder explizit übergebener Token
    # (Mission Control → Dispatch → DAG). Ohne Token unveraendertes Verhalten.
    from backend.cancellation import get_token as _get_cancel_token
    cancel_token = cancel_token or _get_cancel_token(f"run:{rid}")
    # Per-run_id-Lock: nur EINE Ausfuehrung pro Run. Falls belegt, laufende
    # Ausfuehrung nicht stoeren, sondern sofort melden.
    run_lock = _get_run_lock(f"{ledger_tenant}:{rid}")
    if run_lock.locked():
        logger.warning(f"[WorkflowDAG] Run '{rid}' laeuft bereits — keine zweite Ausfuehrung gestartet.")
        return {
            "status": "already_running",
            "run_id": rid,
            "workflow_id": str(dag_def.get("id") or "workflow"),
            "node_statuses": {},
            "outputs": {},
        }

    # D02/MED (Re-Audit): der Initiallauf hatte NUR diesen prozesslokalen Lock.
    # Zwei Prozesse konnten denselben run_id parallel ausfuehren. Jetzt gilt
    # derselbe fail-closed CAS-Claim + Fencing-Token + Heartbeat wie im Resume.
    # Ein bereits gesetztes Token (Resume-Ruf) wird nicht erneut geclaimt.
    heartbeat: Optional[asyncio.Task] = None
    own_lease = False
    # N13-F02: nur ein VOM AUFRUFER mitgebrachtes Token bedeutet Resume.
    # Ein im Initiallauf aus dem CAS-Claim erzeugtes Token darf die
    # clientgelieferte Trajectory NICHT vertrauenswuerdig machen.
    _resume_trajectory = bool(fencing_token)
    dag_def["_server_resume"] = _resume_trajectory
    if not fencing_token:
        try:
            kernel = kernel or _kernel_for_run(db_path)
            claim = _claim_kernel_run(
                kernel, rid,
                json.dumps(dag_def, sort_keys=True, ensure_ascii=False), None,
            )
            if not claim.get("claimed"):
                logger.warning(
                    "[WorkflowDAG] Run '%s': CAS-Claim verweigert (%s/%s) — Initiallauf nicht gestartet.",
                    rid, claim.get("reason"), claim.get("state"),
                )
                return {
                    "status": "skipped", "run_id": rid,
                    "reason": "durable_claim_not_acquired",
                    "claim_reason": claim.get("reason"), "claim_state": claim.get("state"),
                    "workflow_id": str(dag_def.get("id") or "workflow"),
                    "node_statuses": {}, "outputs": {},
                }
            fencing_token = str(claim["fencing_token"])
            lease_guard = _LeaseGuard()
            own_lease = True
        except Exception as kc_exc:
            logger.error(
                "[WorkflowDAG] Durable-Kernel Claim nicht verfuegbar — Initiallauf blockiert (fail-closed): %s",
                kc_exc,
            )
            return {
                "status": "skipped", "run_id": rid,
                "reason": "durable_kernel_unavailable", "error": str(kc_exc)[:300],
                "workflow_id": str(dag_def.get("id") or "workflow"),
                "node_statuses": {}, "outputs": {},
            }

    await run_lock.acquire()
    try:
        if own_lease and lease_guard is not None and fencing_token:
            try:
                heartbeat = asyncio.create_task(
                    _lease_heartbeat(rid, kernel, fencing_token, lease_guard),
                    name=f"dag_lease_{rid}",
                )
            except Exception as hb_exc:
                logger.debug("[WorkflowDAG] Lease-Heartbeat nicht gestartet: %s", hb_exc)
        result = await _run_dag_locked_with_trace(
            dag_def, executor_fn, rid, gate_approvals, db_path, cancel_token=cancel_token,
            fencing_token=fencing_token, lease_guard=lease_guard, kernel=kernel,
            tenant_id=ledger_tenant,
        )
        if lease_guard is not None and lease_guard.lost.is_set() and isinstance(result, dict):
            result = dict(result)
            result["status"] = "blocked"
            result["error"] = result.get("error") or "Lease lost during execution — run aborted (fenced)"
            result["needs_human"] = True
        return result
    finally:
        if heartbeat is not None:
            heartbeat.cancel()
            await asyncio.gather(heartbeat, return_exceptions=True)
        run_lock.release()

async def _run_dag_locked_with_trace(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    """H17: der Run-Trace endet IMMER terminal — auch bei Cancel/Exception.

    Der Erfolgspfad schliesst den Trace in `_run_workflow_dag_locked` selbst
    (und markiert ihn im holder). Das `finally` uebernimmt exakt die Pfade,
    in denen der Run zwar persistiert, der Trace aber haengen blieb.
    """
    holder: Dict[str, Any] = {}
    outcome = "OK"
    try:
        return await _run_workflow_dag_locked(*args, trace_holder=holder, **kwargs)
    except asyncio.CancelledError:
        outcome = "CANCELLED"
        raise
    except BaseException:
        outcome = "ERROR"
        raise
    finally:
        tid = str(holder.get("trace_id") or "")
        if tid and not holder.get("trace_ended"):
            try:
                await _otel_end(tid, outcome)
            except Exception as exc:
                logger.warning("[WorkflowDAG] Trace nicht geschlossen (%s): %s", outcome, exc)


async def _claim_node_budget(run: _DagRun, nid: str, node: Dict[str, Any]) -> tuple[bool, Optional[float]]:
    """Prüft die Kostengrenze; liefert (darf starten, restliches Run-Budget)."""
    dag_def, outputs, statuses, rid = run.dag_def, run.outputs, run.statuses, run.rid
    # D13/HIGH + F22: harte Laufzeit-Obergrenze VOR jedem Node-Dispatch
    # (auch fuer unbezifferte Nodes, sobald _spent >= _run_cap).
    _run_cap = float(dag_def.get("max_budget_eur") or 0.0)
    if _run_cap <= 0.0:
        return True, None
    # Haltepunkte, Preisvergleich und Entwurf kosten nichts und duerfen nie am Budget scheitern.
    if str(node.get("type") or "").lower() in ("gate", "price_check", "email_draft"):
        return True, _run_cap
    _spent = sum(
        float((v or {}).get("cost_usd") or 0.0)
        for v in outputs.values() if isinstance(v, dict)
    )
    _remaining_cap = max(0.0, _run_cap - _spent)
    _node_est = float(node.get("max_budget_eur") or 0.0)
    if _node_est <= 0.0:
        # D02/M1: vor dem Dispatch prognostizieren statt 0 annehmen.
        _node_est = _estimate_dag_node_cost_eur(node, str(node.get("model") or ""))
    if _spent >= _run_cap - 1e-6 or (_spent + _node_est > _run_cap + 1e-6):
        run.budget_blocked = True
        statuses[nid] = "blocked"
        budget_message = run.budget_message = (
            f"Kostengrenze erreicht: Der Lauf darf {_run_cap:.2f} € kosten, bisher sind es {_spent:.2f}. "
            f"Gestoppt vor dem Schritt '{node.get('title') or nid}' (geschätzt {_node_est:.2f})."
        )
        outputs[nid] = {
            "status": "blocked", "block_kind": "budget_exhausted",
            "needs_human": True, "failure_reason": "BUDGET_EXHAUSTED",
            "error": budget_message,
        }
        await asyncio.to_thread(
            _update_kanban_task_status, node.get("kanban_task_id"), "blocked",
            result=budget_message, block_kind="budget_exhausted",
        )
        logger.error("[WorkflowDAG] '%s': Budget-Cap vor Node '%s' erreicht.", rid, nid)
        return False, None
    return True, _remaining_cap


async def _hold_or_reject_at_gate(
    run: _DagRun, call: _DagNodeCall, rejected_text: str, waiting_text: str
) -> tuple[Dict[str, Any], str]:
    """Legt die HITL-Entscheidung an oder quittiert eine bereits erteilte Absage."""
    nid, node, rid = call.nid, call.node, run.rid
    if run.approvals.get(nid) is False:
        await asyncio.to_thread(_update_kanban_task_status, node.get("kanban_task_id"), "blocked", result=rejected_text, block_kind="hitl_rejected")
        return {"approved": False, "status": "rejected"}, "rejected"
    if node_plugin_requires_hitl(call.ntype, call.node):
        node = {**node, "prompt": describe_node_plugin_run(node, call.upstream)}
    elif resolve_hook("backend.workflow_node_plugins", "custom_node_plugin_requires_hitl")(call.ntype):
        describe = resolve_hook("backend.workflow_node_plugins", "describe_custom_node_plugin_run")
        node = {**node, "prompt": describe(node, call.upstream)}
    deci_id = await asyncio.to_thread(
        _register_hitl_gate_decision, rid, run.wf_id, node, call.upstream, run.db_path,
        tenant_id=run.tenant_id,
    )
    out = {"awaiting_gate": True, "decision_id": deci_id or ""}
    if not deci_id:
        err_msg = "HITL-Freigabe konnte nicht angelegt werden (keine decision_id)."
        out["decision_error"] = err_msg
        logger.error("[WorkflowDAG] Run '%s' Gate '%s': %s", rid, nid, err_msg)
        await asyncio.to_thread(
            _update_kanban_task_status,
            node.get("kanban_task_id"),
            "blocked",
            result=f"FEHLER: {err_msg}",
            block_kind="hitl_decision_failed",
        )
    else:
        await asyncio.to_thread(_update_kanban_task_status, node.get("kanban_task_id"), "blocked", result=waiting_text, block_kind="hitl_gate")
    return out, "awaiting_gate"


async def _run_quality_gate_node(call: _DagNodeCall) -> tuple[Dict[str, Any], str]:
    node, upstream = call.node, call.upstream
    from backend.content_machine import evaluate_asset_quality
    combined_up = "\n\n".join(
        str(v.get("content") or v.get("result") or "") if isinstance(v, dict) else str(v)
        for v in upstream.values()
    ).strip()
    lines_u = [ln.strip() for ln in combined_up.splitlines() if ln.strip()]
    q_rep = evaluate_asset_quality({
        "channel": str(node.get("channel") or "linkedin"),
        "hook": lines_u[0] if lines_u else "",
        "body": combined_up,
        "cta": lines_u[-1] if len(lines_u) > 1 else "",
    })
    min_q = int(node.get("min_quality_score") or 70)
    q_ok = bool(q_rep.get("passed")) and int(q_rep.get("score", 0)) >= min_q
    out = {
        "status": "success" if q_ok else "error",
        "quality_score": int(q_rep.get("score", 0)),
        "quality_report": q_rep,
        "content": combined_up,
    }
    st = "completed" if q_ok else "failed"
    await asyncio.to_thread(
        _update_kanban_task_status,
        node.get("kanban_task_id"),
        "done" if q_ok else "blocked",
        result=f"Anti-Slop Quality-Score: {out['quality_score']}/100",
        block_kind=None if q_ok else "quality_gate_failed",
    )
    return out, st


async def _run_plain_node(
    run: _DagRun, call: _DagNodeCall, **options: Any
) -> tuple[Dict[str, Any], str]:
    out = await _exec_with_retry_and_timeout(run.executor, call.ctx, call.upstream, **options)
    return out, "failed" if out.get("status") == "error" else "completed"


async def _run_map_node(run: _DagRun, call: _DagNodeCall) -> tuple[Dict[str, Any], str]:
    """Punkt 3.2.3: Dynamisches Sub-DAG-Spawning (Map-Over-Items)."""
    nid, node, node_ctx, upstream = call.nid, call.node, call.ctx, call.upstream
    items_key = str(node.get("items_key") or "items").strip()
    items = list(node["items"]) if isinstance(node.get("items"), list) else _items_from_upstream(upstream, items_key)

    max_items = max(1, min(50, int(node.get("max_items") or 10)))
    max_budget_eur = float(
        node.get("max_budget_eur") or node.get("_dag_max_budget_eur") or 0.0
    )
    items_to_process = items[:max_items]

    if not items_to_process:
        return await _run_plain_node(run, call)

    sub_tasks = []
    for idx, itm in enumerate(items_to_process):
        sub_ctx = {
            **node_ctx,
            "id": f"{nid}_item_{idx}",
            "map_item": itm,
            "map_index": idx,
            "map_total": len(items_to_process),
            "plugin_params": {
                **dict(node.get("plugin_params") or {}),
                "item": itm,
                "index": idx,
            },
        }
        sub_up = {**upstream, "_item": itm}
        sub_tasks.append(_exec_with_retry_and_timeout(
            run.executor, sub_ctx, sub_up,
            idempotency_key=f"dag-{_idempotency_db_scope(run.db_path)}-{run.rid}-{nid}-item-{idx}",
        ))

    sub_results = await asyncio.gather(*sub_tasks, return_exceptions=True)
    ok_results = []
    total_cost = 0.0
    for r in sub_results:
        if isinstance(r, dict):
            total_cost += float(r.get("cost_usd") or 0.0)
            if r.get("status") != "error":
                ok_results.append(r)
        elif not isinstance(r, Exception):
            ok_results.append({"result": r, "status": "success"})

    budget_exceeded = bool(max_budget_eur > 0.0 and total_cost > max_budget_eur + 1e-6)
    quorum = int(node.get("quorum_min") or max(1, len(items_to_process) // 2 or 1))
    st = "completed" if (len(ok_results) >= quorum and not budget_exceeded) else "failed"
    out = {
        "status": "success" if st == "completed" else "error",
        "map_results": ok_results,
        "items_count": len(items_to_process),
        "ok_count": len(ok_results),
        "cost_usd": round(total_cost, 6),
        "budget_exceeded": budget_exceeded,
        "max_budget_eur": max_budget_eur,
        "results": ok_results,
    }
    return out, st


async def _run_fanout_node(run: _DagRun, call: _DagNodeCall) -> tuple[Dict[str, Any], str]:
    branches = call.node.get("branches") or []
    if not branches:
        # M6/D02: `type=fanout` OHNE Branches ist ein Planfehler, kein
        # stiller Einzelagent-Lauf mit Erfolgsquittung.
        return {
            "status": "error", "error": "fanout_branches_missing",
            "branches": [], "ok_count": 0,
        }, "failed"
    quorum = int(call.node.get("quorum_min") or max(1, len(branches)))
    # Der Zweig bestimmt den Agenten; der Vorgabewert "default" am Knoten wuerde sonst jeden Zweig uebernehmen.
    results = await asyncio.gather(
        *(_exec_with_retry_and_timeout(run.executor, {**call.ctx, "branch": b, "agent_id": b}, call.upstream) for b in branches),
        return_exceptions=True,
    )
    ok_results = [r for r in results if isinstance(r, dict) and r.get("status", "success") != "error"]
    if len(ok_results) >= quorum:
        return {"status": "success", "quorum_met": True, "ok_count": len(ok_results), "results": ok_results}, "completed"
    return {"status": "error", "quorum_met": False, "ok_count": len(ok_results), "required": quorum}, "failed"


async def _run_price_check_node(run: _DagRun, call: _DagNodeCall) -> tuple[Dict[str, Any], str]:
    """Preiszuschlag-Regel: innerhalb der Grenzen weiter, sonst normaler Haltepunkt."""
    from backend.workflow_nodes.business_nodes import BUSINESS_NODE_PLUGINS, check_price

    params = merged_plugin_params(BUSINESS_NODE_PLUGINS["price_check"], call.node, call.upstream)
    verdict = await asyncio.to_thread(check_price, params)
    text = verdict["text"]
    if verdict["needs_human"] and run.approvals.get(call.nid) is not True:
        call.node = {**call.node, "prompt": text}
        out, st = await _hold_or_reject_at_gate(
            run, call, "Neuer Preis abgelehnt.", f"Wartet auf deine Freigabe.\n{text}"
        )
        return {**out, "price_check": verdict}, st
    if verdict["needs_human"]:
        text = f"{text}\nEin Mensch hat den neuen Preis freigegeben."
    await asyncio.to_thread(_update_kanban_task_status, call.node.get("kanban_task_id"), "done", result=text)
    return {"status": "success", "content": text, "price_check": verdict}, "completed"


async def _dispatch_node(run: _DagRun, call: _DagNodeCall) -> tuple[Dict[str, Any], str]:
    """Führt den Node nach Typ aus; liefert (Ausgabe, Node-Status)."""
    approved = run.approvals.get(call.nid) is True
    if call.ntype == "gate":
        if approved:
            await asyncio.to_thread(_update_kanban_task_status, call.node.get("kanban_task_id"), "done", result="HITL-Gate freigegeben.")
            return {"approved": True, "status": "success"}, "completed"
        return await _hold_or_reject_at_gate(
            run, call, "HITL-Gate abgelehnt.", "Wartet auf HITL-Freigabe."
        )
    if call.requires_gate and not approved:
        return await _hold_or_reject_at_gate(
            run, call, "HITL-Freigabe abgelehnt.", "Wartet auf HITL-Freigabe vor Ausfuehrung."
        )
    if call.unapproved_gates is not None:
        # Kein Tool-Call, kein Treiber, kein Seiteneffekt: der Run bleibt
        # an der Freigabe haengen, bis ein Gate-Vorfahr zugestimmt hat.
        return {
            "awaiting_gate": True, "status": "awaiting_gate",
            "error": "HITL_GATE_ANCESTOR_NOT_APPROVED",
            "gate_nodes": call.unapproved_gates,
        }, "awaiting_gate"
    if call.ntype == "quality_gate":
        return await _run_quality_gate_node(call)
    if call.ntype == "price_check":
        return await _run_price_check_node(run, call)
    if call.ntype in ("map", "dynamic_fanout"):
        return await _run_map_node(run, call)
    if call.ntype == "fanout":
        return await _run_fanout_node(run, call)
    # Stabiler Idempotency-Key: db_scope + run + node + fingerprint. Innerhalb
    # derselben DB bleibt der Key bei Resume/Replay stabil.
    out, st = await _run_plain_node(
        run, call,
        idempotency_key=f"dag-{_idempotency_db_scope(run.db_path)}-{run.rid}-{call.nid}-{call.fingerprint}",
    )
    if approved and call.ntype.startswith("aex:"):
        await report_on_gate_card(run.rid, call.node, out, st == "failed", _update_kanban_task_status)
    return out, st


async def _run_node(run: _DagRun, nid: str) -> None:
    """Ein Node von der Budgetprüfung bis zum persistierten Endstatus."""
    node_started = time.perf_counter()
    node = run.node_map[nid]
    allowed, remaining_cap = await _claim_node_budget(run, nid, node)
    if not allowed:
        return
    if run.cancel_token is not None:
        run.cancel_token.check()
    if run.lease_guard is not None and run.lease_guard.lost.is_set():
        run.statuses[nid] = "failed"
        run.outputs[nid] = {"status": "error", "error": "lease_lost"}
        return
    upstream = _node_upstream(run, nid, node)
    fp = compute_node_fingerprint(node, upstream)
    if _reuse_cached_node(run, nid, fp):
        return

    # Persistenter Running-Status + Live-SSE-Broadcast (Schreibzugriff
    # via Threadpool — /livez bleibt auch bei Write-Lock responsiv).
    await asyncio.to_thread(
        _persist_node_state_sync, run.db_path, run.rid, nid, fp, "running", "{}", time.time(),
        tenant_id=run.tenant_id,
    )
    _broadcast_node_state(run, nid, "running", "running")

    call = _build_node_call(run, nid, node, upstream, fp, remaining_cap)
    out, st = await _dispatch_node(run, call)
    run.outputs[nid] = out
    run.statuses[nid] = st

    # HITL-Gate: Run mit Checkpoint suspendieren (durable_execution_kernel).
    # Das ist der Produktivaufrufer von suspend() — ohne ihn blieb der
    # SUSPENDED-Zustand eine Sackgasse.
    if st == "awaiting_gate":
        out["durable_suspend"] = _suspend_run_at_gate(
            run.rid, run.wf_id, nid, run.statuses, run.outputs,
            fencing_token=run.fencing_token, lease_guard=run.lease_guard, kernel=run.kernel,
        )

    if run.trace_id:
        await _trace_node(run, call, out, st, node_started)
    await asyncio.to_thread(
        _persist_node_state_sync, run.db_path, run.rid, nid, fp, st,
        json.dumps(out, ensure_ascii=False), time.time(), tenant_id=run.tenant_id,
    )
    _broadcast_node_state(
        run, nid, st, "terminal",
        quality_score=out.get("quality_score") if isinstance(out, dict) else None,
        deliverable_path=out.get("deliverable_path") if isinstance(out, dict) else None,
    )


async def _abort_on_lost_lease(run: _DagRun) -> None:
    """Fencing-Token entwertet: ein anderer Worker führt den Run.

    Alle noch laufenden Nodes abbrechen, keine neuen mehr starten.
    """
    running_tasks = run.running
    run.lease_lost = True
    for _t in running_tasks.values():
        if not _t.done():
            _t.cancel()
    if running_tasks:
        await asyncio.gather(*running_tasks.values(), return_exceptions=True)
    running_tasks.clear()
    for _nid in list(run.pending):
        run.statuses[_nid] = "failed"
        run.outputs[_nid] = {"status": "error", "error": "lease_lost"}
    run.pending.clear()
    logger.warning("[WorkflowDAG] Run '%s': Lease verloren — Ausfuehrung abgebrochen.", run.rid)


def _ready_and_skippable(run: _DagRun) -> tuple[List[str], List[str]]:
    """Teilt die wartenden Nodes in startbare und wegen Bedingung übersprungene."""
    statuses = run.statuses
    ready: List[str] = []
    skippable: List[str] = []
    for nid in sorted(run.pending - set(run.running.keys())):
        node = run.node_map[nid]
        inc_edges = run.edge_map.get(nid, [])
        deps = _all_dependencies_for_node(node, inc_edges)
        if not deps:
            ready.append(nid)
            continue
        if not all(statuses.get(d) in TERMINAL_NODE_STATES for d in deps):
            continue

        edge_by_src = {e["from"]: e for e in inc_edges}
        all_conditions_met = True
        for d in deps:
            e = edge_by_src.get(d)
            cond = e["condition"] if e else "on_success"
            if not _edge_condition_matches(cond, statuses.get(d, "")):
                all_conditions_met = False
                break
        if all_conditions_met:
            ready.append(nid)
        else:
            skippable.append(nid)
    return ready, skippable


async def _skip_node(run: _DagRun, nid: str) -> None:
    run.outputs[nid] = {"status": "skipped", "reason": "upstream_condition_not_met"}
    run.statuses[nid] = "skipped_condition"
    run.pending.discard(nid)
    await asyncio.to_thread(
        _persist_node_state_sync, run.db_path, run.rid, nid, "skipped",
        "skipped_condition", json.dumps(run.outputs[nid], ensure_ascii=False),
        time.time(), preserve_fingerprint=True, tenant_id=run.tenant_id,
    )


def _collect_finished(run: _DagRun, done_set: Set["asyncio.Task[None]"]) -> None:
    """Übernimmt fertige Tasks; ein Node-Fehler bricht den Scheduler nicht ab."""
    statuses, outputs = run.statuses, run.outputs
    for fin_nid, fin_task in list(run.running.items()):
        if fin_task in done_set:
            run.running.pop(fin_nid, None)
            run.pending.discard(fin_nid)
            try:
                fin_task.result()
            except asyncio.CancelledError:
                # CancelledError erbt BaseException — vorher fiel er durch
                # das except Exception, verliess die Schleife und liess den
                # Run dauerhaft auf 'running'. Jetzt kontrolliert beenden.
                logger.warning("[WorkflowDAG] Node '%s' abgebrochen — Run wird beendet.", fin_nid)
                statuses[fin_nid] = "cancelled"
                outputs[fin_nid] = {"status": "cancelled", "error": "node_cancelled"}
                raise
            except Exception as _texc:
                logger.error("[WorkflowDAG] Unbehandelter Task-Fehler in Node '%s': %s", fin_nid, _texc, exc_info=_texc)
                statuses[fin_nid] = "failed"
                outputs[fin_nid] = {"status": "error", "error": str(_texc)}


async def _drive_ready_queue(run: _DagRun) -> None:
    """Event-gesteuerte topologische Ready-Queue (kein globales Wave-Barrier-Warten)."""
    max_conc = max(1, min(16, int(run.dag_def.get("max_concurrent_tasks") or 4)))
    sem = asyncio.Semaphore(max_conc)

    async def _run_guarded(nid: str) -> None:
        async with sem:
            await _run_node(run, nid)

    while run.pending or run.running:
        if run.lease_guard is not None and run.lease_guard.lost.is_set():
            await _abort_on_lost_lease(run)
            break
        if run.cancel_token is not None and run.cancel_token.cancelled:
            for _t in run.running.values():
                _t.cancel()
            run.cancel_token.check()
        ready, skippable = _ready_and_skippable(run)
        for nid in skippable:
            await _skip_node(run, nid)

        if run.budget_blocked:
            for _nid in list(run.pending):
                run.statuses[_nid] = "blocked"
                run.outputs[_nid] = {
                    "status": "blocked", "block_kind": "budget_exhausted",
                    "needs_human": True, "failure_reason": "BUDGET_EXHAUSTED",
                }
            run.pending.clear()
            break

        for nid in ready:
            run.running[nid] = asyncio.create_task(_run_guarded(nid))
        if not run.running:
            # Entweder durch Gate/Fehler blockiert oder Zyklus
            break
        done_set, _ = await asyncio.wait(list(run.running.values()), return_when=asyncio.FIRST_COMPLETED)
        _collect_finished(run, done_set)


async def _update_workflow_card(
    run: _DagRun, final_status: str, cycle_error: Optional[str], _warn_suffix: str
) -> None:
    """Sammelkarte [Workflow] (id == rid) auf den echten Endstand nachziehen."""
    rid, wf_id = run.rid, run.wf_id
    if final_status == "completed":
        await asyncio.to_thread(
            _update_kanban_task_status, rid, "done",
            result=f"Workflow '{wf_id}' erfolgreich abgeschlossen.{_warn_suffix}",
        )
    elif final_status == "paused" and _warn_suffix:
        await asyncio.to_thread(
            _update_kanban_task_status, rid, "in_progress",
            result=f"Workflow '{wf_id}' pausiert.{_warn_suffix}",
        )
    elif final_status in ("failed", "cancelled", "blocked"):
        await asyncio.to_thread(
            _update_kanban_task_status, rid, "blocked",
            result=f"Workflow '{wf_id}' beendet ({final_status}): {cycle_error or ''}{_warn_suffix}".strip(),
            block_kind=f"workflow_{final_status}",
        )


async def _finish_run(run: _DagRun, trace_holder: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Misst, persistiert und quittiert den Endstand des Laufs."""
    final_status, cycle_error = _resolve_run_status(run)
    # D08/F035-DAG: Kosten-/Token-Messung, Flightlog, Trajectory-Abschluss und
    # Finalstatus in EINEM synchronen Helper (ein to_thread statt ~10
    # SQLite-Zugriffen im Event-Loop). D07/F5: der Flightlog-Audit-Fehler wird
    # dort nicht mehr verschluckt.
    _final = await asyncio.to_thread(
        _finalize_run_sync, run.db_path, run.rid, run.wf_id,
        final_status, cycle_error, run.trajectory_id, run.outputs, tenant_id=run.tenant_id,
    )
    final_status = _final["final_status"]
    cycle_error = _final["cycle_error"]
    _flight_flags = _final["flight_flags"]
    _warnings = list(_final.get("warnings") or [])
    _warn_suffix = f" | Warnung (Flightlog): {', '.join(_flight_flags)}" if _flight_flags else ""
    await _update_workflow_card(run, final_status, cycle_error, _warn_suffix)

    result: Dict[str, Any] = {
        "run_id": run.rid,
        "workflow_id": run.wf_id,
        "status": final_status,
        "node_statuses": run.statuses,
        "outputs": run.outputs,
    }
    if _warnings:
        result["warnings"] = _warnings
    if cycle_error:
        result["error"] = cycle_error
    if final_status == "blocked":
        result["needs_human"] = True
        result["failure_reason"] = str(cycle_error or "BUDGET_EXHAUSTED")
    result["trajectory_id"] = run.trajectory_id
    if _flight_flags:
        result["flightlog_flags"] = _flight_flags
    if run.trace_id:
        await _otel_end(run.trace_id, "ERROR" if final_status in FAILURE_NODE_STATES or cycle_error else "OK")
        if trace_holder is not None:
            trace_holder["trace_ended"] = True
    return result


async def _run_workflow_dag_locked(
    dag_def: Dict[str, Any],
    executor_fn: Optional[ExecutorFn],
    rid: str,
    gate_approvals: Optional[Dict[str, bool]],
    db_path: Optional[str],
    cancel_token: Optional[Any] = None,
    *,
    fencing_token: str = "",
    lease_guard: Optional[_LeaseGuard] = None,
    kernel: Optional[Any] = None,
    tenant_id: Optional[str] = None,
    trace_holder: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Eigentliche DAG-Ausfuehrung; Per-run_id-Lock wird von run_workflow_dag gehalten."""
    dag_def = dict(dag_def or {})
    wf_id = str(dag_def.get("id") or "workflow")
    nodes = dag_def.get("nodes") or []
    node_map: Dict[str, Dict[str, Any]] = {str(n["id"]): n for n in nodes if isinstance(n, dict) and n.get("id")}
    run = _DagRun(
        rid=rid, wf_id=wf_id, dag_def=dag_def,
        executor=executor_fn or default_agent_node_executor,
        db_path=db_path,
        # D03/H2: alle Ledger-Zugriffe dieser Ebene nutzen denselben aufgeloesten
        # Mandanten (fail-closed im aufrufenden _run_workflow_dag_impl).
        tenant_id=tenant_id or _dag_tenant_id(),
        now=time.time(),
        node_map=node_map,
        edge_map=_extract_edge_map(dag_def),
        cancel_token=cancel_token, fencing_token=fencing_token,
        lease_guard=lease_guard, kernel=kernel,
        pending=set(node_map.keys()),
    )
    refused = (
        await _bind_run_trajectory(run, nodes)
        or await _validate_run_plan(run)
        or await _inherit_run_replans(run)
        or await _refuse_unknown_dependency(run)
    )
    if refused:
        return refused

    # OTel: ein Trace pro Run, ein Span pro Node. Alle Tracer-Writes laufen
    # im Threadpool, damit der Event-Loop nicht blockiert.
    run.trace_id = await _otel_start(f"workflow.{wf_id}", rid)
    if trace_holder is not None:
        trace_holder["trace_id"] = run.trace_id

    # D08/F035-DAG: Run-Status + Gate-Freigaben + Node-Cache in EINEM
    # Threadpool-Aufruf (frueher > 5 sync SQLite-Zugriffe im Event-Loop).
    _gate_state = await asyncio.to_thread(
        _load_run_gate_state_sync, db_path, rid, wf_id, gate_approvals, run.now,
        json.dumps(dag_def, ensure_ascii=False), tenant_id=run.tenant_id,
    )
    run.approvals = _gate_state["approvals"]
    run.cached = _gate_state["cached"]

    await _drive_ready_queue(run)
    return await _finish_run(run, trace_holder)

