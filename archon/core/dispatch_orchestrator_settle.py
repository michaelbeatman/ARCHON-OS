# -*- coding: utf-8 -*-
"""Post-execution settlement, structured-output enforcement, cache store, and tracing.

Pure dependency-injected leaf module: zero ``backend.*`` imports, zero import
cycles. Runtime ports are provided via ``cd``.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Dict, Optional, Tuple

logger = logging.getLogger("archon.core_dispatcher")


async def try_semantic_cache_hit(
    cd: Any,
    *,
    agent_id: str,
    role: str,
    prompt: str,
    system_prompt: str,
    model: str,
    provider: str,
    task_id: str,
) -> Tuple[str, Optional[Dict[str, Any]]]:
    """Check semantic cache + re-validate governance gate on hit."""
    cache_category, cache_zero_active = cd._cache_policy_context(
        agent_id, role=role, prompt=prompt
    )
    cache_canary = False
    try:
        cache_canary = bool(
            (await asyncio.to_thread(cd._resolve_prompt_ref, agent_id, task_id, model)).get("canary")
        )
    except Exception as cache_ref_exc:
        logger.debug("[Dispatcher] Cache-Prompt-Ref nicht verfuegbar: %s", cache_ref_exc)
    cache_scope = cd._dispatch_cache_scope(
        agent_id,
        data_category=cache_category,
        canary=cache_canary,
        zero_egress_active=cache_zero_active,
    )
    cache_hit: Any = None
    try:
        cache_hit = await asyncio.to_thread(
            cd._orch_cache_lookup, prompt, model=model, scope_key=cache_scope
        )
    except Exception as cache_exc:
        logger.debug("[Dispatcher] Semantischer Cache-Lookup nicht verfuegbar: %s", cache_exc)

    if cache_hit and cache_hit.get("hit"):
        try:
            cd._validate_cache_hit_gate(
                agent_id, provider, model, prompt, role=role, system_prompt=system_prompt
            )
        except Exception as gate_exc:
            logger.error("[Dispatcher] Cache-Hit durch Governance-Gate blockiert: %s", gate_exc)
            return cache_scope, cd._with_prompt_info(
                {
                    "status": "blocked",
                    "error": str(gate_exc),
                    "error_code": getattr(gate_exc, "error_code", None)
                    or "LLM_DISPATCH_GATE_BLOCKED",
                    "content": f"🛑 [GOVERNANCE-GATE]: {gate_exc}",
                    "audit_event": getattr(gate_exc, "audit_event", None),
                }
            )
    if cache_hit and cache_hit.get("hit") and not cd._is_usable_cache_hit(cache_hit):
        logger.warning("[Dispatcher] Cache-Treffer ohne Nutzlast verworfen (D12/110)")
        cache_hit = None
        try:
            await asyncio.to_thread(
                cd._orch_cache_invalidate, prompt, model=model, scope_key=cache_scope
            )
        except Exception as cache_inv_exc:
            logger.error("[Dispatcher] Cache-Invalidierung fehlgeschlagen: %s", cache_inv_exc)
    if cache_hit and cache_hit.get("hit"):
        cached_content = str(cache_hit.get("response") or "")
        try:
            cached_content = cd._clean_dispatch_output(
                cached_content, session_id=task_id or agent_id, is_local=False
            )
            return cache_scope, cd._with_prompt_info(
                {
                    "status": "success",
                    "content": cached_content,
                    "model": cache_hit.get("cached_model") or model,
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "cost_usd": 0.0,
                    "cost_unverified": True,
                    "cached": True,
                    "cache_match_type": cache_hit.get("match_type"),
                    "cache_similarity": cache_hit.get("similarity"),
                }
            )
        except Exception as cache_clean_exc:
            logger.error("[Dispatcher] Cache-Content-Cleanup fehlgeschlagen: %s", cache_clean_exc)
    return cache_scope, None


def enforce_structured_output(cd: Any, res: Dict[str, Any]) -> None:
    """D15/HIGH (A8): enforce structured output schema when active (fail-closed)."""
    if not isinstance(res, dict) or res.get("status") != "success":
        return
    schema: Optional[Dict[str, Any]] = cd._STRUCTURED_OUTPUT_SCHEMA_CTX.get()
    if not isinstance(schema, dict) or not schema:
        for schema_key in ("output_schema", "response_schema", "schema"):
            candidate = res.get(schema_key)
            if isinstance(candidate, dict) and candidate:
                schema = candidate
                break
    if not isinstance(schema, dict) or not schema:
        return

    schema_to_use: Dict[str, Any] = schema
    if isinstance(schema.get("required"), (list, tuple)):
        schema_to_use = {str(f): "str" for f in schema["required"]}
        for k, v in schema.items():
            if k != "required":
                schema_to_use[k] = v
    try:
        soe_res = cd.structured_output_enforcer.validate_and_enforce(
            raw_output=str(res.get("content") or ""),
            schema=schema_to_use,
        )
        if soe_res.get("valid") is False:
            logger.error("[Dispatcher] Structured-Output ungueltig: %s", soe_res.get("error"))
            res["status"] = "error"
            res["error_code"] = "STRUCTURED_OUTPUT_INVALID"
            res["error"] = str(soe_res.get("error") or "structured_output_invalid")
            res["structured_output_validation"] = soe_res
    except Exception as soe_exc:
        logger.error(
            "[Dispatcher] Structured-Output-Enforcer fehlgeschlagen (fail-closed): %s", soe_exc
        )
        res["status"] = "error"
        res["error_code"] = "STRUCTURED_OUTPUT_INVALID"
        res["error"] = f"structured_output_enforcement_failed: {soe_exc}"


def estimate_dispatch_cost(
    cd: Any,
    res: Dict[str, Any],
    used_model: str,
    provider: str,
    in_tok: int,
    out_tok: int,
) -> Tuple[float, bool]:
    """D12/S-12.3: compute USD cost and honest cost_unverified flag."""
    if res.get("cost_usd") is not None:
        return float(res["cost_usd"]), bool(res.get("cost_unverified", False))
    try:
        est_cost = float(
            cd.estimate_model_cost_usd(
                used_model,
                in_tok,
                out_tok,
                provider=str(res.get("provider") or provider or ""),
            )
        )
    except Exception as cost_est_exc:
        logger.error("[Dispatcher] Kosten-Schaetzung fehlgeschlagen: %s", cost_est_exc)
        est_cost = round((in_tok * 0.00000015) + (out_tok * 0.00000030), 6)
    res["cost_usd"] = est_cost
    return est_cost, True


async def settle_and_finalize_dispatch(
    cd: Any,
    res: Dict[str, Any],
    *,
    agent_id: str,
    task_id: str,
    prompt: str,
    model: str,
    provider: str,
    cache_scope: str,
    t_start: float,
    budget_reservation_id: Optional[str],
    tr_id: Optional[str],
    parent_sp_id: Optional[str],
) -> Tuple[Optional[str], bool, Dict[str, Any]]:
    """Run silent-failure guard, structured-output check, cache store, settle, OTel & bandit."""
    res = await cd._guard_silent_failures(res, agent_id, task_id)
    enforce_structured_output(cd, res)

    duration_ms = (time.time() - t_start) * 1000.0
    in_tok = int(res.get("input_tokens", 0) or 0)
    out_tok = int(res.get("output_tokens", 0) or 0)
    used_model = str(res.get("model") or model)

    est_cost, est_cost_unverified = estimate_dispatch_cost(
        cd, res, used_model, provider, in_tok, out_tok
    )
    res["cost_unverified"] = est_cost_unverified
    is_ok = res.get("status") == "success"

    if is_ok and not res.get("cache_blocked") and res.get("content"):
        try:
            await asyncio.to_thread(
                cd._orch_cache_store,
                prompt,
                str(res["content"]),
                model=used_model,
                scope_key=cache_scope,
            )
        except Exception as cache_store_exc:
            cd._mark_cache_store_failed(res, cache_store_exc)

    remaining_res_id = budget_reservation_id
    if remaining_res_id:
        try:
            if is_ok:
                settle_res = await asyncio.to_thread(
                    cd._orch_budget_settle,
                    remaining_res_id,
                    actual_tokens=in_tok + out_tok,
                    actual_cost_usd=est_cost,
                )
                if await asyncio.to_thread(cd._settle_confirmed, res, settle_res, agent_id):
                    remaining_res_id = None
                else:
                    is_ok = False
            else:
                await asyncio.to_thread(
                    cd._orch_budget_release,
                    remaining_res_id,
                    reason=f"dispatch status={res.get('status')}",
                )
                remaining_res_id = None
        except Exception as rec_exc:
            await asyncio.to_thread(
                cd._mark_budget_settlement_failed, res, rec_exc, agent_id=agent_id
            )
            is_ok = False

    trace_closed = False
    if tr_id:
        try:
            cd._orch_record_and_end_trace(
                trace_id=tr_id,
                name=f"llm.{agent_id}",
                parent_span_id=parent_sp_id,
                agent_id=agent_id,
                model=used_model,
                input_data=cd._mark_truncated(prompt, 500, artifact="dispatch prompt"),
                output_data=cd._mark_truncated(
                    res.get("content") or "", 500, artifact="dispatch response"
                ),
                input_tokens=in_tok,
                output_tokens=out_tok,
                cost_usd=est_cost,
                duration_ms=duration_ms,
                attributes={
                    **cd._prompt_span_attributes(cd._PROMPT_VERSION_CTX.get()),
                    "cost_unverified": est_cost_unverified,
                },
                status="OK" if is_ok else "ERROR",
            )
            trace_closed = True
        except Exception as tr_exc:
            logger.warning("[Dispatcher] Trace-Abschluss fehlgeschlagen: %s", tr_exc)
            try:
                cd._orch_note_trace_error("dispatch-trace-close", tr_exc)
            except Exception as count_exc:
                logger.warning(
                    "[Dispatcher] Trace-Fehlerzaehlung nicht verfuegbar: %s", count_exc
                )

    if res.get("status") in ("success", "error") and used_model:
        try:
            await asyncio.to_thread(
                cd._orch_bandit_record_outcome,
                model_id=used_model,
                success=is_ok,
                latency_ms=duration_ms,
            )
        except Exception as bn_exc:
            logger.warning("[Dispatcher] Bandit-Feedback fehlgeschlagen: %s", bn_exc)

    if isinstance(res, dict) and res.get("status") == "success" and res.get("content"):
        res["content"] = cd._clean_dispatch_output(
            res["content"],
            session_id=task_id or agent_id,
            is_local=(str(res.get("provider") or "").lower() == "local"),
        )

    return remaining_res_id, trace_closed, cd._with_prompt_info(res)
