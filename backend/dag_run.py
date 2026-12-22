"""P4-B: Run-Orchestrierung, Per-Run-Lock und DAG-Hauptschleife.

Exakt aus workflow_dag_runner.py extrahiert; keine Verhaltensaenderung.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import secrets
import threading
import time
from typing import Any, Dict, List, Optional

logger = logging.getLogger("archon.workflow_dag")

from backend.daily_budget import cost_stop_message  # noqa: E402
from backend.dag_execution import (  # noqa: E402
    _estimate_dag_node_cost_eur,
    _exec_with_retry_and_timeout,
    _register_hitl_gate_decision,
    _update_kanban_task_status,
    default_agent_node_executor,
)
from backend.dag_observability import (  # noqa: E402
    _otel_end,
    _otel_root_span_id,
    _otel_span,
    _otel_start,
    _recovery_audit,
)
from backend.dag_persistence import (  # noqa: E402
    FAILURE_NODE_STATES,
    SUCCESS_NODE_STATES,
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
    _persist_run_status_sync,
    _suspend_run_at_gate,
)
from backend.dag_validation import (  # noqa: E402
    MAX_REPLAN_COUNT,
    _PRIVILEGED_NODE_TOOLS,
    _all_dependencies_for_node,
    _edge_condition_matches,
    _extract_edge_map,
    _shape_upstream_output,
    compute_node_fingerprint,
    gate_ancestors_for_node,
    validate_dag_def,
)


def _dag_server_trajectory_id(
    dag_def: Dict[str, Any], rid: str, *, allow_stored: bool = False
) -> str:
    """Einzige zulaessige Trajectory-Ableitung fuer DAG-Runs (serverseitig).

    Clientwerte aus `dag_def["trajectory_id"]` duerfen beim INITIALLAUF hier
    NIE einfliessen: eine frische `traj-*` ID wuerde Hop-/Replan-/Token-Caps
    zuruecksetzen. Bei einem RESUME (`allow_stored=True`) ist derselbe Wert
    jedoch die vom ersten Lauf persistierte Server-SSOT — ihn zu verwerfen
    wuerde die Trajectory wechseln und den Wiedereinstieg blockieren (D13).
    """
    if allow_stored:
        stored = str(dag_def.get("trajectory_id") or "").strip()
        if stored.startswith("traj-"):
            return stored
    from backend.trajectory_budget import server_trajectory_id

    root = str(dag_def.get("root_ticket_id") or dag_def.get("id") or "")
    return server_trajectory_id(root_ticket_id=root, task_id=rid)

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
    # D03/H2: alle Ledger-Zugriffe dieser Ebene nutzen denselben aufgeloesten
    # Mandanten (fail-closed im aufrufenden _run_workflow_dag_impl).
    tenant_id = tenant_id or _dag_tenant_id()
    eff_executor = executor_fn or default_agent_node_executor
    wf_id = str(dag_def.get("id") or "workflow")
    nodes = dag_def.get("nodes") or []
    node_map: Dict[str, Dict[str, Any]] = {str(n["id"]): n for n in nodes if isinstance(n, dict) and n.get("id")}
    edge_map = _extract_edge_map(dag_def)
    now = time.time()

    # D13: Trajectory ueber run_id hinweg vererben — der Replan-Zaehler lebt
    # am Root-Ticket, nicht am (bei jedem Resume neuen) run_id.
    from backend.trajectory_budget import (
        ensure_trajectory,
        inherit_replan_count,
        normalize_trajectory_id,
        record_trajectory_actor,
    )
    dag_def = dict(dag_def or {})
    _root_ticket = str(dag_def.get("root_ticket_id") or dag_def.get("id") or wf_id)
    # N13-F02: Trajectory ist serverseitig aus Root-Ticket + run_id abzuleiten.
    # Ein clientgelieferter traj-* Wert darf keine frische Trajectory minten.
    # Ein Resume bringt die vom ersten Lauf persistierte Server-Trajectory mit;
    # nur dann ist der gespeicherte Wert vertrauenswuerdig (fencing_token gesetzt).
    _tid = _dag_server_trajectory_id(dag_def, rid, allow_stored=bool(dag_def.get("_server_resume")))
    _client_tid = str(dag_def.get("trajectory_id") or "").strip()
    if _client_tid and _client_tid != _tid:
        logger.error(
            "[WorkflowDAG] Run '%s': abweichende Client-Trajectory '%s' (Server '%s') — blockiert.",
            rid, _client_tid[:80], _tid,
        )
        await asyncio.to_thread(
            _persist_run_status_sync, db_path, rid, wf_id, "failed",
            json.dumps(dag_def, ensure_ascii=False), now, tenant_id=tenant_id,
        )
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "failed",
            "failure_reason": "TRAJECTORY_MISMATCH", "needs_human": True,
            "error": "Client-Trajectory weicht von der serverseitigen SSOT ab.",
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
        }
    dag_def["trajectory_id"] = _tid
    dag_def["root_ticket_id"] = _root_ticket
    _node_token_cap = sum(
        int(float(n.get("token_budget") or 0)) for n in nodes if isinstance(n, dict)
    )
    # D13/F032: max_hops aus den Ticket-/DAG-Metadaten lesen, aber NIE zur
    # Erweiterung nutzen. Der alte Expand-Pfad (UPDATE trajectory_budgets mit
    # "max_hops < ?"-Bedingung) ist ersatzlos entfernt;
    # `ensure_trajectory` ist die einzige Schreibstelle
    # und verschaeft nur (min(SSOT, angefragter Wert)). `min(50, ...)` bleibt
    # ausschliesslich als Parser-Guard gegen unsinnige Eingaben erhalten und
    # wird unmittelbar auf die SSOT heruntergezogen.
    from backend.trajectory_budget import MAX_DELEGATION_DEPTH

    _max_hops_cfg = dag_def.get("max_hops") or dag_def.get("trajectory_max_hops") or 0
    try:
        _parsed_hops = max(1, min(50, int(_max_hops_cfg))) if _max_hops_cfg else 0
    except (TypeError, ValueError):
        _parsed_hops = 0
    _max_hops_cfg = min(MAX_DELEGATION_DEPTH, _parsed_hops) if _parsed_hops else 0
    _traj_row = ensure_trajectory(
        _tid, _root_ticket,
        max_tokens=(int(_node_token_cap) if _node_token_cap > 0 else None),
        max_hops=(_max_hops_cfg or None),
    )
    record_trajectory_actor(_tid, str(tenant_id or ""))
    # M6/D13: Validierung VOR der Uebernahme des geerbten Zaehlers. Ein
    # ungueltiger Plan (z. B. _replan_count=999) darf keine CHECK-Verletzung
    # in trajectory_budgets ausloesen (vorher sqlite3.IntegrityError/HTTP 500).
    if str(_traj_row.get("state") or "") == "blocked":
        logger.error("[WorkflowDAG] Run '%s' blockiert: Trajectory %s state=blocked",
                     rid, _tid)
        await asyncio.to_thread(
            _persist_run_status_sync, db_path, rid, wf_id, "blocked",
            json.dumps(dag_def, ensure_ascii=False), now, tenant_id=tenant_id,
        )
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "blocked",
            "needs_human": True, "failure_reason": "TRAJECTORY_BLOCKED",
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
            "error": "Trajectory-Cap erreicht — Replan/Resume blockiert.",
        }

    # M110 Pre-Execution Validator: Zyklen/Schema/Mapping/Budget/Deadline/
    # RBAC/HITL/Replan-Count werden VOR jedem Node geprüft (kein halber Start).
    validation = validate_dag_def(dag_def, now=now)
    if not validation["valid"]:
        err_msg = "Plan-Validator: " + "; ".join(validation["errors"][:8])
        logger.error(f"[WorkflowDAG] Run '{rid}' von Plan-Validator abgelehnt: {err_msg}")
        await asyncio.to_thread(
            _persist_run_status_sync, db_path, rid, wf_id, "failed",
            json.dumps(dag_def, ensure_ascii=False), now, tenant_id=tenant_id,
        )
        return {
            "run_id": rid,
            "workflow_id": wf_id,
            "status": "failed",
            "node_statuses": {},
            "outputs": {},
            "error": err_msg,
            "validation_errors": validation["errors"],
        }

    # M6/D13: geerbten Zaehler erst NACH der Validierung uebernehmen; ein
    # Cap-Ueberschuss wird als sichtbare Blockade quittiert, nicht als 500.
    _inherited = inherit_replan_count(_tid, rid, dag_def, db_path=db_path)
    if not _inherited.get("allowed", True):
        logger.error("[WorkflowDAG] Run '%s' blockiert: %s", rid, _inherited.get("reason"))
        await asyncio.to_thread(
            _persist_run_status_sync, db_path, rid, wf_id, "blocked",
            json.dumps(dag_def, ensure_ascii=False), now, tenant_id=tenant_id,
        )
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "blocked",
            "needs_human": True, "failure_reason": "TRAJECTORY_BLOCKED",
            "error": str(_inherited.get("reason") or "replan_cap_reached"),
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
        }
    dag_def["_replan_count"] = max(
        int(dag_def.get("_replan_count") or 0), int(_inherited.get("replan_count") or 0)
    )
    if dag_def["_replan_count"] > MAX_REPLAN_COUNT:
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "blocked",
            "needs_human": True, "failure_reason": "REPLAN_CAP_REACHED",
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
        }

    # Unbekannte depends_on-IDs / Kanten-Quellen: sofort failed mit klarer Diagnose
    for _nid, _node in node_map.items():
        for _dep in _all_dependencies_for_node(_node, edge_map.get(_nid, [])):
            if _dep not in node_map:
                _err_msg = f"Unknown dependency: {_dep}"
                logger.error(f"[WorkflowDAG] Run '{rid}': {_err_msg}")
                await asyncio.to_thread(
                    _persist_run_status_sync, db_path, rid, wf_id, "failed", "{}", now,
                    tenant_id=tenant_id,
                )
                return {
                    "run_id": rid,
                    "workflow_id": wf_id,
                    "status": "failed",
                    "node_statuses": {},
                    "outputs": {},
                    "error": _err_msg,
                }

    # OTel: ein Trace pro Run, ein Span pro Node. Alle Tracer-Writes laufen
    # im Threadpool, damit der Event-Loop nicht blockiert.
    trace_id = await _otel_start(f"workflow.{wf_id}", rid)
    if trace_holder is not None:
        trace_holder["trace_id"] = trace_id

    # D08/F035-DAG: Run-Status + Gate-Freigaben + Node-Cache in EINEM
    # Threadpool-Aufruf (frueher > 5 sync SQLite-Zugriffe im Event-Loop).
    _gate_state = await asyncio.to_thread(
        _load_run_gate_state_sync, db_path, rid, wf_id, gate_approvals, now,
        json.dumps(dag_def, ensure_ascii=False), tenant_id=tenant_id,
    )
    approvals: Dict[str, bool] = _gate_state["approvals"]
    cached: Dict[str, Dict[str, Any]] = _gate_state["cached"]

    outputs: Dict[str, Any] = {}
    statuses: Dict[str, str] = {}

    max_conc = max(1, min(16, int(dag_def.get("max_concurrent_tasks") or 4)))
    sem = asyncio.Semaphore(max_conc)
    pending = set(node_map.keys())
    running_tasks: Dict[str, "asyncio.Task[None]"] = {}
    budget_blocked = False
    budget_message = ""

    async def _run_one(nid: str) -> None:
        nonlocal budget_blocked, budget_message
        node_started = time.perf_counter()
        node = node_map[nid]
        # D13/HIGH + F22: harte Laufzeit-Obergrenze VOR jedem Node-Dispatch
        # (auch fuer unbezifferte Nodes, sobald _spent >= _run_cap).
        _run_cap = float(dag_def.get("max_budget_eur") or 0.0)
        _remaining_cap = _run_cap
        # Ein reiner Haltepunkt kostet nichts und darf nie am Budget scheitern.
        if _run_cap > 0.0 and str(node.get("type") or "").lower() != "gate":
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
                budget_blocked = True
                statuses[nid] = "blocked"
                budget_message = (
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
                return
        if cancel_token is not None:
            cancel_token.check()
        if lease_guard is not None and lease_guard.lost.is_set():
            statuses[nid] = "failed"
            outputs[nid] = {"status": "error", "error": "lease_lost"}
            return
        inc_edges = edge_map.get(nid, [])
        edge_by_src = {e["from"]: e for e in inc_edges}
        deps = _all_dependencies_for_node(node, inc_edges)
        upstream = {
            d: _shape_upstream_output(outputs.get(d), (edge_by_src.get(d) or {}).get("data_mode", "full"))
            for d in deps
        }
        fp = compute_node_fingerprint(node, upstream)

        prev = cached.get(nid)
        if prev and prev["fingerprint"] == fp and prev["status"] in ("completed", "skipped_cached"):
            outputs[nid] = json.loads(prev["output_json"] or "{}")
            statuses[nid] = "skipped_cached"
            return

        # Persistenter Running-Status + Live-SSE-Broadcast (Schreibzugriff
        # via Threadpool — /livez bleibt auch bei Write-Lock responsiv).
        await asyncio.to_thread(
            _persist_node_state_sync, db_path, rid, nid, fp, "running", "{}", time.time(),
            tenant_id=tenant_id,
        )

        try:
            from archon.core.runtime import broadcast_event
            broadcast_event("workflow_node_state", {
                "run_id": rid, "workflow_id": wf_id, "node_id": nid, "status": "running"
            })
        except Exception as _bexc:
            logger.debug("[WorkflowDAG] SSE running-Event uebersprungen: %s", _bexc)

        ntype = str(node.get("type") or "agent").lower()
        requires_gate = ntype == "gate" or bool(node.get("require_hitl"))
        # N02-F03: ein privilegiertes Tool braucht die Freigabe EINES
        # Gate-Vorfahren. Ein Gate bloss „irgendwo“ im Plan reicht nicht.
        tool_name = str(node.get("tool") or node.get("plugin_id") or "")
        _privileged = any(tool_name.lower().startswith(p) for p in _PRIVILEGED_NODE_TOOLS)
        _gate_ids = (
            gate_ancestors_for_node(dag_def, nid)
            if _privileged and not requires_gate else []
        )
        _gate_unapproved = bool(
            _privileged and not requires_gate
            and (not _gate_ids or not any(approvals.get(g) is True for g in _gate_ids))
        )
        node_ctx = {
            **node, "workflow_id": wf_id, "_dag_run_id": rid, "_dag_db_path": db_path,
            # D03/H2: Mandant an Node-Executoren durchreichen (inkl. Tool-
            # Checkpoints), damit auch Folge-Schreiber tenant-scoped arbeiten.
            "_dag_tenant_id": tenant_id,
            "_trajectory_id": _tid, "_dag_max_budget_eur": dag_def.get("max_budget_eur"),
            # D02/M1: effektiver Node-Cap = restliches Run-Budget (fail-closed).
            "_dag_run_cap_remaining_eur": _remaining_cap if _run_cap > 0.0 else None,
            "_root_ticket_id": _root_ticket,
        }

        if ntype == "gate":
            if approvals.get(nid) is True:
                out = {"approved": True, "status": "success"}
                st = "completed"
                await asyncio.to_thread(_update_kanban_task_status, node.get("kanban_task_id"), "done", result="HITL-Gate freigegeben.")
            elif approvals.get(nid) is False:
                out = {"approved": False, "status": "rejected"}
                st = "rejected"
                await asyncio.to_thread(_update_kanban_task_status, node.get("kanban_task_id"), "blocked", result="HITL-Gate abgelehnt.", block_kind="hitl_rejected")
            else:
                deci_id = await asyncio.to_thread(
                    _register_hitl_gate_decision, rid, wf_id, node, upstream, db_path,
                    tenant_id=tenant_id,
                )
                out = {"awaiting_gate": True, "decision_id": deci_id or ""}
                st = "awaiting_gate"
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
                    await asyncio.to_thread(_update_kanban_task_status, node.get("kanban_task_id"), "blocked", result="Wartet auf HITL-Freigabe.", block_kind="hitl_gate")
        elif requires_gate and approvals.get(nid) is not True:
            if approvals.get(nid) is False:
                out = {"approved": False, "status": "rejected"}
                st = "rejected"
                await asyncio.to_thread(_update_kanban_task_status, node.get("kanban_task_id"), "blocked", result="HITL-Freigabe abgelehnt.", block_kind="hitl_rejected")
            else:
                deci_id = await asyncio.to_thread(
                    _register_hitl_gate_decision, rid, wf_id, node, upstream, db_path,
                    tenant_id=tenant_id,
                )
                out = {"awaiting_gate": True, "decision_id": deci_id or ""}
                st = "awaiting_gate"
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
                    await asyncio.to_thread(_update_kanban_task_status, node.get("kanban_task_id"), "blocked", result="Wartet auf HITL-Freigabe vor Ausfuehrung.", block_kind="hitl_gate")

        elif _gate_unapproved:
            # Kein Tool-Call, kein Treiber, kein Seiteneffekt: der Run bleibt
            # an der Freigabe haengen, bis ein Gate-Vorfahr zugestimmt hat.
            out = {
                "awaiting_gate": True, "status": "awaiting_gate",
                "error": "HITL_GATE_ANCESTOR_NOT_APPROVED",
                "gate_nodes": _gate_ids,
            }
            st = "awaiting_gate"
        elif ntype == "quality_gate":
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
        elif ntype in ("map", "dynamic_fanout"):
            # Punkt 3.2.3: Dynamisches Sub-DAG-Spawning (Map-Over-Items)
            items = []
            items_key = str(node.get("items_key") or "items").strip()
            if isinstance(node.get("items"), list):
                items = list(node["items"])
            else:
                for up_k, up_val in upstream.items():
                    if isinstance(up_val, dict):
                        po = up_val.get("parsed_output")
                        if isinstance(po, list):
                            items = po
                            break
                        elif isinstance(po, dict) and isinstance(po.get(items_key), list):
                            items = po[items_key]
                            break
                        if isinstance(up_val.get("items"), list):
                            items = up_val["items"]
                            break
                        if isinstance(up_val.get("results"), list):
                            items = up_val["results"]
                            break
                        raw_c = str(up_val.get("content") or up_val.get("result") or "").strip()
                        if raw_c.startswith("[") and raw_c.endswith("]"):
                            try:
                                loaded = json.loads(raw_c)
                                if isinstance(loaded, list):
                                    items = loaded
                                    break
                            except Exception:
                                pass
                    elif isinstance(up_val, list):
                        items = up_val
                        break

            max_items = max(1, min(50, int(node.get("max_items") or 10)))
            max_budget_eur = float(
                node.get("max_budget_eur") or node.get("_dag_max_budget_eur") or 0.0
            )
            items_to_process = items[:max_items]

            if not items_to_process:
                out = await _exec_with_retry_and_timeout(eff_executor, node_ctx, upstream)
                st = "failed" if out.get("status") == "error" else "completed"
            else:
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
                    _db_scope = hashlib.sha256(os.path.abspath(db_path).encode("utf-8")).hexdigest()[:10] if db_path else "default"
                    sub_tasks.append(_exec_with_retry_and_timeout(
                        eff_executor, sub_ctx, sub_up,
                        idempotency_key=f"dag-{_db_scope}-{rid}-{nid}-item-{idx}",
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
        elif ntype == "fanout":
            branches = node.get("branches") or []
            if branches:
                quorum = int(node.get("quorum_min") or max(1, len(branches)))
                results = await asyncio.gather(
                    *(_exec_with_retry_and_timeout(eff_executor, {**node_ctx, "branch": b}, upstream) for b in branches),
                    return_exceptions=True,
                )
                ok_results = [r for r in results if isinstance(r, dict) and r.get("status", "success") != "error"]
                if len(ok_results) >= quorum:
                    out = {"status": "success", "quorum_met": True, "ok_count": len(ok_results), "results": ok_results}
                    st = "completed"
                else:
                    out = {"status": "error", "quorum_met": False, "ok_count": len(ok_results), "required": quorum}
                    st = "failed"
            else:
                # M6/D02: `type=fanout` OHNE Branches ist ein Planfehler, kein
                # stiller Einzelagent-Lauf mit Erfolgsquittung.
                out = {
                    "status": "error", "error": "fanout_branches_missing",
                    "branches": [], "ok_count": 0,
                }
                st = "failed"
        else:
            # Stabiler Idempotency-Key: db_scope + run + node + fingerprint.
            # db_scope verhindert Ledger-Kollisionen zwischen isolierten
            # Test-/Mandanten-DBs bei gleichem run_id; innerhalb derselben DB
            # bleibt der Key bei Resume/Replay stabil.
            _db_scope = hashlib.sha256(os.path.abspath(db_path).encode("utf-8")).hexdigest()[:10] if db_path else "default"
            node_idem_key = f"dag-{_db_scope}-{rid}-{nid}-{fp}"
            out = await _exec_with_retry_and_timeout(
                eff_executor, node_ctx, upstream, idempotency_key=node_idem_key
            )
            st = "failed" if out.get("status") == "error" else "completed"

        outputs[nid] = out
        statuses[nid] = st

        # HITL-Gate: Run mit Checkpoint suspendieren (durable_execution_kernel).
        # Das ist der Produktivaufrufer von suspend() — ohne ihn blieb der
        # SUSPENDED-Zustand eine Sackgasse.
        if st == "awaiting_gate":
            gate_suspend = _suspend_run_at_gate(
                rid, wf_id, nid, statuses, outputs,
                fencing_token=fencing_token, lease_guard=lease_guard, kernel=kernel,
            )
            outputs[nid]["durable_suspend"] = gate_suspend

        if trace_id:
            # D16/MED: HITL-Gates sind eigene Span-Typen, keine agent-Spans.
            # Ohne diese Unterscheidung fehlten Gate-Schritte in Replay-
            # Fixtures und kausale Fehlerketten ( wartet/abgelehnt/freigegeben )
            # waren im OTel-Baum nicht erkennbar.
            _is_gate = requires_gate or ntype == "quality_gate"
            await _otel_span(
                trace_id,
                # D16/H4: explizite Parent-Kante — die to_thread-Kopie des
                # Trace-Starts laesst current_span_id() im Runner leer.
                parent_span_id=_otel_root_span_id(trace_id) or None,
                name=f"dag.node.{nid}",
                span_type="gate" if _is_gate else "agent",
                agent_id=str(node.get("agent_id") or "workflow_engine"),
                model=str(node.get("model") or ""),
                output_data=out if isinstance(out, dict) else {"result": out},
                status="OK" if st in SUCCESS_NODE_STATES else "ERROR",
                cost_usd=float(out.get("cost_usd") or 0.0) if isinstance(out, dict) else 0.0,  # type: ignore[arg-type]
                duration_ms=round((time.perf_counter() - node_started) * 1000.0, 2),
                attributes={
                    "run_id": rid, "node_id": nid, "node_type": ntype, "status": st,
                    "gate.required": bool(_is_gate),
                    "gate.decision": str(
                        out.get("status") if isinstance(out, dict) else st
                    ),
                },
            )
        await asyncio.to_thread(
            _persist_node_state_sync, db_path, rid, nid, fp, st,
            json.dumps(out, ensure_ascii=False), time.time(), tenant_id=tenant_id,
        )
        try:
            from archon.core.runtime import broadcast_event
            broadcast_event("workflow_node_state", {
                "run_id": rid,
                "workflow_id": wf_id,
                "node_id": nid,
                "status": st,
                "quality_score": out.get("quality_score") if isinstance(out, dict) else None,
                "deliverable_path": out.get("deliverable_path") if isinstance(out, dict) else None,
            })
        except Exception as _bexc:
            logger.debug("[WorkflowDAG] SSE terminal-Event uebersprungen: %s", _bexc)

    async def _run_guarded(nid: str) -> None:
        async with sem:
            await _run_one(nid)

    # Event-gesteuerte Topologische Ready-Queue (kein globales Wave-Barrier-Warten)
    lease_lost = False
    while pending or running_tasks:
        if lease_guard is not None and lease_guard.lost.is_set():
            # Fencing-Token wurde entwertet -> ein anderer Worker fuehrt den Run.
            # Alle noch laufenden Nodes abbrechen, keine neuen mehr starten.
            lease_lost = True
            for _t in running_tasks.values():
                if not _t.done():
                    _t.cancel()
            if running_tasks:
                await asyncio.gather(*running_tasks.values(), return_exceptions=True)
            running_tasks.clear()
            for _nid in list(pending):
                statuses[_nid] = "failed"
                outputs[_nid] = {"status": "error", "error": "lease_lost"}
            pending.clear()
            logger.warning("[WorkflowDAG] Run '%s': Lease verloren — Ausfuehrung abgebrochen.", rid)
            break
        if cancel_token is not None and cancel_token.cancelled:
            for _t in running_tasks.values():
                _t.cancel()
            cancel_token.check()
        ready: List[str] = []
        skippable: List[str] = []

        for nid in sorted(pending - set(running_tasks.keys())):
            node = node_map[nid]
            inc_edges = edge_map.get(nid, [])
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

        for nid in skippable:
            outputs[nid] = {"status": "skipped", "reason": "upstream_condition_not_met"}
            statuses[nid] = "skipped_condition"
            pending.discard(nid)
            await asyncio.to_thread(
                _persist_node_state_sync, db_path, rid, nid, "skipped",
                "skipped_condition", json.dumps(outputs[nid], ensure_ascii=False),
                time.time(), preserve_fingerprint=True, tenant_id=tenant_id,
            )

        if budget_blocked:
            for _nid in list(pending):
                statuses[_nid] = "blocked"
                outputs[_nid] = {
                    "status": "blocked", "block_kind": "budget_exhausted",
                    "needs_human": True, "failure_reason": "BUDGET_EXHAUSTED",
                }
            pending.clear()
            break

        for nid in ready:
            running_tasks[nid] = asyncio.create_task(_run_guarded(nid))

        if not running_tasks:
            # Entweder durch Gate/Fehler blockiert oder Zyklus
            break

        done_set, _ = await asyncio.wait(list(running_tasks.values()), return_when=asyncio.FIRST_COMPLETED)
        for fin_nid, fin_task in list(running_tasks.items()):
            if fin_task in done_set:
                running_tasks.pop(fin_nid, None)
                pending.discard(fin_nid)
                # Exceptions im Task abfangen, damit Scheduler nicht abbricht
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

    # on_failure-Recovery pruefen: ein fehlgeschlagener Node gilt als aufgefangen,
    # wenn ein nachgelagerter on_failure-Knoten erfolgreich abgeschlossen wurde.
    recovered_failures = set()
    for target_nid, inc_edges in edge_map.items():
        if statuses.get(target_nid) in ("completed", "skipped_cached"):
            for e in inc_edges:
                if e.get("condition") == "on_failure" and statuses.get(e.get("from")) == "failed":  # type: ignore[arg-type]
                    recovered_failures.add(e["from"])

    unrecovered_fail = any(
        (st == "rejected") or (st == "failed" and nid not in recovered_failures)
        for nid, st in statuses.items()
    )
    has_awaiting_gate = any(s == "awaiting_gate" for s in statuses.values())
    cycle_error: Optional[str] = None
    if any(st == "cancelled" for st in statuses.values()):
        # Cancel muss als terminaler Zustand persistiert werden, sonst bleibt
        # der Run dauerhaft 'running' und blockiert Resume/UI.
        final_status = "cancelled"
        cycle_error = "Run cancelled"
    elif lease_lost:
        final_status = "failed"
        cycle_error = "Lease lost during execution — run aborted (fenced)"
        logger.error(f"[WorkflowDAG] Run '{rid}': {cycle_error}")
    elif unrecovered_fail:
        final_status = "failed"
        cycle_error = next(
            (msg for nid, out in outputs.items() if statuses.get(nid) == "failed"
             and (msg := cost_stop_message(out))), None,
        )
    elif has_awaiting_gate:
        final_status = "paused"
    elif budget_blocked:
        final_status = "blocked"
        cycle_error = f"BUDGET_EXHAUSTED — {budget_message}"
    elif pending:
        # Kein Fortschritt moeglich und kein wartendes Gate: Zyklus / unresolvable dependency
        final_status = "failed"
        cycle_error = "Cycle or unresolvable dependency detected"
        logger.error(f"[WorkflowDAG] Run '{rid}': {cycle_error}")
    else:
        final_status = "completed"

    # D08/F035-DAG: Kosten-/Token-Messung, Flightlog, Trajectory-Abschluss und
    # Finalstatus in EINEM synchronen Helper (ein to_thread statt ~10
    # SQLite-Zugriffen im Event-Loop). D07/F5: der Flightlog-Audit-Fehler wird
    # dort nicht mehr verschluckt.
    _final = await asyncio.to_thread(
        _finalize_run_sync, db_path, rid, wf_id,
        final_status, cycle_error, _tid, outputs, tenant_id=tenant_id,
    )
    final_status = _final["final_status"]
    cycle_error = _final["cycle_error"]
    _flight_flags = _final["flight_flags"]
    _warnings = list(_final.get("warnings") or [])
    _warn_suffix = f" | Warnung (Flightlog): {', '.join(_flight_flags)}" if _flight_flags else ""

    # Sammelkarte [Workflow] (id == rid) auf den echten Endstand nachziehen.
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

    result: Dict[str, Any] = {
        "run_id": rid,
        "workflow_id": wf_id,
        "status": final_status,
        "node_statuses": statuses,
        "outputs": outputs,
    }
    if _warnings:
        result["warnings"] = _warnings
    if cycle_error:
        result["error"] = cycle_error
    if final_status == "blocked":
        result["needs_human"] = True
        result["failure_reason"] = str(cycle_error or "BUDGET_EXHAUSTED")
    result["trajectory_id"] = _tid
    if _flight_flags:
        result["flightlog_flags"] = _flight_flags
    if trace_id:
        await _otel_end(trace_id, "ERROR" if final_status in FAILURE_NODE_STATES or cycle_error else "OK")
        if trace_holder is not None:
            trace_holder["trace_ended"] = True
    return result

