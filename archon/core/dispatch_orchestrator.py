# -*- coding: utf-8 -*-
"""Central dispatch orchestrator (throttle, bulkhead, semantic cache, budget, trace).

Pure dependency-injected leaf module: imports only stdlib and sibling leaf
``archon.core.dispatch_orchestrator_settle``. Zero ``backend.*`` imports, zero
import cycles.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Any, Dict, List, Optional

from archon.core.dispatch_orchestrator_settle import (
    settle_and_finalize_dispatch,
    try_semantic_cache_hit,
)

logger = logging.getLogger("archon.core_dispatcher")


async def _reserve_budget_and_trajectory(
    cd: Any,
    *,
    agent_id: str,
    task_id: str,
    slot_id: str,
    prompt: str,
    model: str,
    provider: str,
    trajectory_reason: str,
) -> tuple[Optional[str], Optional[Dict[str, Any]]]:
    """Atomically reserve role budget + trajectory hops/tokens (fail-closed)."""
    budget_reservation_id: Optional[str] = None
    try:
        est_in_tokens = max(100, len(str(prompt or "")) // 4)
        est_out_tokens = max(256, est_in_tokens // 2)
        try:
            est_cost_eur = round(
                cd.estimate_model_cost_usd(
                    model, est_in_tokens, est_out_tokens, provider=provider
                )
                * cd._orch_usd_to_eur_rate(),
                6,
            )
        except Exception:
            est_cost_eur = 0.0
        bg_chk = await asyncio.to_thread(
            cd._orch_budget_reserve,
            agent_id=agent_id,
            task_id=task_id or None,
            estimated_tokens=est_in_tokens + est_out_tokens,
            estimated_cost_eur=est_cost_eur,
            node_id=slot_id,
        )
        if not bg_chk.get("allowed", False):
            return None, cd._with_prompt_info(
                {
                    "status": "blocked",
                    "error": bg_chk.get("error_code", "ROLE_BUDGET_EXCEEDED"),
                    "error_code": bg_chk.get("error_code", "ROLE_BUDGET_EXCEEDED"),
                    "content": f"🛑 [BUDGET-CAP BLOCK]: {bg_chk.get('reason')}",
                }
            )
        budget_reservation_id = bg_chk.get("reservation_id")

        try:
            traj = await asyncio.to_thread(
                cd._reserve_trajectory_budget_sync,
                str(task_id or ""),
                str(agent_id or ""),
                est_in_tokens + est_out_tokens,
                str(trajectory_reason or ""),
            )
        except Exception as traj_exc:
            logger.error(
                "[Dispatcher] Trajectory-Gate nicht verfuegbar - Dispatch blockiert: %s",
                traj_exc,
            )
            return budget_reservation_id, cd._with_prompt_info(
                {
                    "status": "blocked",
                    "error": f"trajectory_gate_unavailable: {traj_exc}",
                    "error_code": "TRAJECTORY_GATE_UNAVAILABLE",
                    "content": "🛑 [TRAJECTORY-GATE]: Budget-Invariante nicht pruefbar — Dispatch blockiert (fail-closed).",
                }
            )
        if not traj.get("allowed", False):
            traj_reason = str(traj.get("reason") or "TRAJECTORY_CAP_BLOCKED")
            logger.error(
                "[Dispatcher] Trajectory-Cap blockiert task=%s agent=%s stage=%s reason=%s",
                task_id,
                agent_id,
                traj.get("stage"),
                traj_reason,
            )
            return budget_reservation_id, cd._with_prompt_info(
                {
                    "status": "blocked",
                    "error": traj_reason,
                    "error_code": "TRAJECTORY_CAP_BLOCKED",
                    "content": f"🛑 [TRAJECTORY-CAP]: {traj_reason}",
                    "trajectory_id": traj.get("trajectory_id"),
                    "trajectory_stage": traj.get("stage"),
                }
            )
        return budget_reservation_id, None
    except Exception as bg_exc:
        logger.error(
            "[Dispatcher] Pre-Flight Budget-Check fehlgeschlagen - Dispatch blockiert: %s",
            bg_exc,
        )
        return budget_reservation_id, cd._with_prompt_info(
            {
                "status": "blocked",
                "error": "budget_gate_unavailable",
                "error_code": "BUDGET_GATE_UNAVAILABLE",
                "content": "🛑 [BUDGET-GATE]: Budget-Prüfung nicht verfügbar — Dispatch blockiert (fail-closed).",
            }
        )


async def dispatch_to_omniroute_or_container_impl_entry(
    cd: Any,
    agent_id: str,
    agent_name: str,
    prompt: str,
    role: str = "Custom",
    system_prompt: str = "",
    model: str = "deepseek/deepseek-chat",
    provider: str = "",
    timeout: int = 15,
    reasoning_level: str = "medium",
    task_id: str = "",
    history: Optional[list] = None,
    available_tools: Optional[List[Dict[str, Any]]] = None,
    trajectory_reason: str = "",
) -> Dict[str, Any]:
    """Central guarded dispatch entry-point (throttle -> bulkhead -> cache -> budget -> exec)."""
    t_start = time.time()
    slot_id = task_id or f"{agent_id}-{t_start}"
    has_throttle_slot = False
    throttle_slot_key: Any = None
    budget_reservation_id: Optional[str] = None
    cd._PROMPT_VERSION_CTX.set(None)

    if str(agent_id or "").strip().startswith("hired_"):
        hire_reason = "hired_profile_not_configured (no executable profile in profiles/inventory)"
        logger.error("[Dispatcher] %s — Dispatch fuer '%s' verweigert.", hire_reason, agent_id)
        try:
            cd._orch_require_audit_event(
                "dispatch",
                "hiring_not_configured",
                "system",
                {"agent_id": agent_id, "task_id": task_id, "reason": hire_reason},
            )
        except Exception as hire_audit_exc:
            logger.error("[Dispatcher] Audit hiring_not_configured fehlgeschlagen: %s", hire_audit_exc)
        return cd._with_prompt_info(
            {
                "status": "blocked",
                "error": hire_reason,
                "error_code": "COMPLIANCE_BLOCKED",
                "content": f"🛑 [COMPLIANCE GUARDRAIL BLOCK]: {hire_reason}",
                "task_id": task_id,
            }
        )

    tr_id: Optional[str] = None
    parent_sp_id: Optional[str] = None
    trace_closed = False
    dispatch_error: Optional[BaseException] = None
    bulkhead_lease: Any = None
    bulkhead_gate: Any = None
    scheduling_class = cd.current_scheduling_class()

    try:
        throttle_slot_key = await cd._orch_throttle_acquire(agent_id, slot_id, priority=2)
        if not throttle_slot_key:
            return cd._with_prompt_info(
                {
                    "status": "blocked",
                    "error": "concurrency_throttle_timeout",
                    "content": "🛑 [CONCURRENCY-THROTTLE]: Maximalzahl gleichzeitiger Agenten-Tasks erreicht (Timeout).",
                }
            )
        has_throttle_slot = True
    except Exception as th_exc:
        logger.error(
            "[Dispatcher] Concurrency-Gate nicht verfuegbar - Dispatch blockiert: %s", th_exc
        )
        return cd._with_prompt_info(
            {
                "status": "blocked",
                "error": "concurrency_gate_unavailable",
                "error_code": "CONCURRENCY_GATE_UNAVAILABLE",
                "content": "🛑 [CONCURRENCY-GATE]: Gate nicht verfügbar — Dispatch blockiert (fail-closed).",
            }
        )

    try:
        try:
            bulkhead_gate, bulkhead_lease = await cd._orch_bulkhead_acquire(
                scheduling_class, owner_id=slot_id
            )
        except Exception as bh_exc:
            logger.error(
                "[Dispatcher] Bulkhead-Gate nicht verfuegbar - Dispatch blockiert: %s", bh_exc
            )
            return cd._with_prompt_info(
                {
                    "status": "blocked",
                    "error": f"bulkhead_gate_unavailable: {bh_exc}",
                    "error_code": "BULKHEAD_GATE_UNAVAILABLE",
                    "content": "🛑 [BULKHEAD-GATE]: Kapazitaetspruefung nicht verfuegbar — Dispatch blockiert (fail-closed).",
                    "scheduling_class": scheduling_class,
                    "backpressure": True,
                }
            )
        if not bulkhead_lease.granted:
            logger.warning(
                "[Dispatcher] Bulkhead-Reject: class=%s code=%s owner=%s",
                scheduling_class,
                bulkhead_lease.error_code,
                slot_id,
            )
            return cd._with_prompt_info(
                {
                    "status": "blocked",
                    "error": str(bulkhead_lease.detail or bulkhead_lease.error_code),
                    "error_code": bulkhead_lease.error_code,
                    "content": (
                        f"🛑 [BULKHEAD-BACKPRESSURE]: {scheduling_class} ist ueberlastet "
                        f"({bulkhead_lease.error_code})."
                    ),
                    "scheduling_class": scheduling_class,
                    "backpressure": True,
                    "retry_after_seconds": bulkhead_lease.retry_after_seconds,
                }
            )

        cache_scope, cached_res = await try_semantic_cache_hit(
            cd,
            agent_id=agent_id,
            role=role,
            prompt=prompt,
            system_prompt=system_prompt,
            model=model,
            provider=provider,
            task_id=task_id,
        )
        if cached_res is not None:
            return cached_res

        async with cd._get_task_semaphore():
            budget_reservation_id, budget_block = await _reserve_budget_and_trajectory(
                cd,
                agent_id=agent_id,
                task_id=task_id,
                slot_id=slot_id,
                prompt=prompt,
                model=model,
                provider=provider,
                trajectory_reason=trajectory_reason,
            )
            if budget_block is not None:
                return budget_block

            parent_sp_id = cd._orch_ensure_trace_parent_span()
            tr_id = cd._orch_start_trace(f"exec.{agent_id}", task_id=task_id or None, agent_id=agent_id)

            res = await cd._dispatch_to_omniroute_or_container_exec(
                agent_id,
                agent_name,
                prompt,
                role,
                system_prompt,
                model,
                provider,
                timeout,
                reasoning_level,
                task_id,
                history=history,
                available_tools=available_tools,
            )
            budget_reservation_id, trace_closed, final_res = await settle_and_finalize_dispatch(
                cd,
                res,
                agent_id=agent_id,
                task_id=task_id,
                prompt=prompt,
                model=model,
                provider=provider,
                cache_scope=cache_scope,
                t_start=t_start,
                budget_reservation_id=budget_reservation_id,
                tr_id=tr_id,
                parent_sp_id=parent_sp_id,
            )
            return final_res
    except BaseException as exc:
        dispatch_error = exc
        raise
    finally:
        if tr_id and not trace_closed and dispatch_error is not None:
            try:
                cd._orch_finalize_trace_on_error(
                    tr_id, dispatch_error, parent_span_id=parent_sp_id, agent_id=agent_id
                )
            except Exception as fin_exc:
                logger.warning("[Dispatcher] ERROR-Trace-Finalisierung fehlgeschlagen: %s", fin_exc)
        if bulkhead_lease is not None and bulkhead_gate is not None:
            try:
                bulkhead_gate.release(bulkhead_lease)
            except Exception as bh_rel_exc:
                logger.warning(
                    "[Dispatcher] Bulkhead-Slot konnte nicht freigegeben werden: %s", bh_rel_exc
                )
        if budget_reservation_id:
            try:
                await asyncio.to_thread(
                    cd._orch_budget_release,
                    budget_reservation_id,
                    reason="dispatch_finished_without_settle",
                )
            except Exception as rel_exc:
                logger.warning("[Dispatcher] Budget-Release im finally fehlgeschlagen: %s", rel_exc)
        if has_throttle_slot:
            try:
                await cd._orch_throttle_release(slot_id, slot_key=throttle_slot_key)
            except Exception as th_exc:
                logger.warning(
                    "[Dispatcher] Throttle-Slot %s konnte nicht freigegeben werden: %s",
                    throttle_slot_key,
                    th_exc,
                )


async def dispatch_exec_with_budget_impl(
    cd: Any,
    agent_id: str,
    agent_name: str,
    prompt: str,
    role: str = "Custom",
    system_prompt: str = "",
    model: str = "deepseek/deepseek-chat",
    provider: str = "",
    timeout: int = 15,
    reasoning_level: str = "medium",
    task_id: str = "",
    history: Optional[list] = None,
    available_tools: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Hard total deadline wrapper around provider fallback chain."""
    budget = float(os.environ.get("ARCHON_DISPATCH_FALLBACK_BUDGET_SEC", "90") or 90)
    try:
        async with asyncio.timeout(max(5.0, budget)):
            return await cd._dispatch_to_omniroute_or_container_impl(
                agent_id=agent_id,
                agent_name=agent_name,
                prompt=prompt,
                role=role,
                system_prompt=system_prompt,
                model=model,
                provider=provider,
                timeout=timeout,
                reasoning_level=reasoning_level,
                task_id=task_id,
                history=history,
                available_tools=available_tools,
            )
    except TimeoutError:
        logger.error(
            "[Dispatcher] Fallback-Budget von %ss ueberschritten (task=%s, agent=%s).",
            budget,
            task_id,
            agent_id,
        )
        return {
            "status": "error",
            "error": "dispatch_fallback_budget_exceeded",
            "detail": f"Keine Provider-Antwort binnen {budget}s.",
            "task_id": task_id,
        }
