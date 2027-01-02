# -*- coding: utf-8 -*-
"""Stage 1 of LLM dispatch: context assembly, compliance, routing guard, egress preflight.

Pure dependency-injected leaf module: zero ``backend.*`` imports, zero import
cycles. All runtime ports are supplied via ``cd``.
"""

from __future__ import annotations

import asyncio
import dataclasses
import logging
import os
import time
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.core_dispatcher")


@dataclasses.dataclass
class PreparedDispatchContext:
    agent_id: str
    agent_name: str
    prompt: str
    role: str
    model: str
    selected_model: str
    prov_lower: str
    timeout: int
    reasoning_level: str
    task_id: str
    chain_deadline: float
    pruned_tools: List[Dict[str, Any]]
    static_system_prompt: str
    dynamic_system_addon: str
    chat_history_turns: List[Dict[str, str]]
    messages: List[Dict[str, str]]
    prompt_version_info: Optional[Dict[str, Any]]
    openrouter_api_key: str
    groq_api_key: str
    openai_api_key: str
    anthropic_api_key: str
    classified_cat: str
    preflight_gate: Dict[str, Any]
    fallback_plan: Dict[str, Any]
    provider_hop_diagnostics: List[str]
    zero_egress_cls: type


async def prepare_llm_dispatch(
    cd: Any,
    *,
    agent_id: str,
    agent_name: str,
    prompt: str,
    role: str,
    system_prompt: str,
    model: str,
    provider: Any,
    timeout: int,
    reasoning_level: str,
    task_id: str,
    history: Optional[list],
    available_tools: Optional[List[Dict[str, Any]]],
) -> Tuple[Optional[Dict[str, Any]], Optional[PreparedDispatchContext]]:
    """Prepare context & run all pre-flight governance gates before HTTP hops."""
    fallback_budget = max(
        5.0, float(os.environ.get("ARCHON_DISPATCH_FALLBACK_BUDGET_SEC", "90") or 90)
    )
    chain_deadline = time.monotonic() + fallback_budget

    pruned_tools: List[Dict[str, Any]] = []
    if available_tools:
        try:
            pruned_tools = list(cd._llm_prune_tools(prompt or "", list(available_tools)))
        except Exception as jev_exc:
            logger.debug("[Dispatcher] JEV-Tool-Pruning nicht verfuegbar: %s", jev_exc)
            pruned_tools = list(available_tools)

    memory_context_addon = ""
    try:
        if agent_id:
            query_hint = prompt[:100] if prompt else ""
            tenant_id = cd._llm_active_tenant_id()
            # Block 1 Live-Wiring: Napkin-Anti-Patterns (Top 3) vor allgemeinen Learnings injizieren
            napkin_lines: List[str] = []
            try:
                from local_memory_bridge import LocalMemoryBridge

                def _load_mistakes() -> Any:
                    # Auch das Oeffnen prueft das Schema in SQLite: nicht im Event-Loop.
                    return LocalMemoryBridge().get_active_mistakes(
                        str(agent_id), limit=3, tenant_id=str(tenant_id or "")
                    )

                _mistakes = await asyncio.to_thread(_load_mistakes)
                napkin_lines = [
                    f"- {m.get('summary')}" for m in (_mistakes or []) if m.get("summary")
                ]
            except Exception as nap_err:
                logger.debug("[Dispatcher] Napkin-Injection uebersprungen: %s", nap_err)

            learnings = await asyncio.to_thread(
                cd._llm_search_learnings,
                query_hint,
                limit=4,
                agent_id=str(agent_id),
                tenant_id=tenant_id,
            )
        else:
            napkin_lines = []
            learnings = []
        if napkin_lines:
            memory_context_addon += (
                "\n\n### [NAPKIN FEHLER-LOG / VERMEIDE DIESE FEHLER]:\n"
                + "\n".join(napkin_lines)
            )
        if learnings:
            lines = [
                f"- [{item.get('category', 'Allgemein')}] {item.get('summary')}"
                for item in learnings
                if item.get("summary")
            ]
            if lines:
                memory_context_addon += (
                    "\n\n### [RELEVANTE ERKENNTNISSE AUS DEINEM LANGZEITGEDÄCHTNIS]:\n"
                    + "\n".join(lines)
                )
    except Exception as mem_err:
        logger.debug("[Dispatcher] Memory-Injection uebersprungen: %s", mem_err)

    ctx_data = await asyncio.to_thread(
        cd._build_dispatch_context_sync, prompt, agent_id, task_id, system_prompt, model
    )
    system_prompt = ctx_data["system_prompt"]
    model = ctx_data["model"]
    prefetch_addon = ctx_data["prefetch_addon"]
    prompt_version_info = ctx_data["prompt_version_info"]
    core_mem_addon = ctx_data["core_mem_addon"]
    cd._PROMPT_VERSION_CTX.set(prompt_version_info)

    static_system_prompt = f"Du bist {agent_name} (Rolle: {role}). {system_prompt}".strip()
    try:
        from archon.core.dispatch_parsing import detect_cache_breakers
        _breakers = detect_cache_breakers(static_system_prompt)
        if _breakers:
            logger.warning(
                "[Dispatcher][CacheHygiene] Volatile Muster im statischen System-Prompt für '%s': %s",
                agent_id or agent_name,
                ", ".join(_breakers),
            )
    except Exception:
        pass
    dynamic_system_addon = f"{core_mem_addon}{memory_context_addon}{prefetch_addon}".strip()
    full_system_prompt = (
        f"{static_system_prompt}\n\n{dynamic_system_addon}".strip()
        if dynamic_system_addon
        else static_system_prompt
    )

    chat_history_turns: List[Dict[str, str]] = []
    if history:
        chat_history_turns = cd._build_chat_history_turns(
            history, 8, artifact=f"dispatch.history/{task_id or agent_id}"
        )
    messages: List[Dict[str, str]] = (
        [{"role": "system", "content": full_system_prompt}]
        + chat_history_turns
        + [{"role": "user", "content": prompt}]
    )

    collected_keys: Dict[str, Any] = {}
    try:
        collected_keys = await asyncio.to_thread(cd._llm_collect_api_keys)
    except Exception as key_err:
        logger.warning(
            "[Dispatcher] API-Keys aus api_provider konnten nicht geladen werden: %s", key_err
        )

    openrouter_api_key = (
        os.getenv("OPENROUTER_API_KEY") or collected_keys.get("OPENROUTER_API_KEY") or ""
    )
    groq_api_key = os.getenv("GROQ_API_KEY") or collected_keys.get("GROQ_API_KEY") or ""
    openai_api_key = os.getenv("OPENAI_API_KEY") or collected_keys.get("OPENAI_API_KEY") or ""
    anthropic_api_key = (
        os.getenv("ANTHROPIC_API_KEY") or collected_keys.get("ANTHROPIC_API_KEY") or ""
    )

    if isinstance(provider, (int, float)):
        timeout = int(provider)
        provider = ""
    prov_lower = (str(provider) if provider else "").strip().lower()
    if model in cd.AUTO_MODEL_MAP:
        selected_model = cd.AUTO_MODEL_MAP[model]
    elif model and model.startswith("auto/"):
        selected_model = cd.AUTO_MODEL_MAP.get(model, "deepseek/deepseek-chat")
    elif model and model.lower().startswith("omniroute/"):
        selected_model = cd._resolve_openrouter_fallback_model(model)
    else:
        selected_model = (
            model.strip()
            if (model and model not in ("free-forever", "default"))
            else "deepseek/deepseek-chat"
        )
    if prov_lower != "omniroute" and selected_model.lower().startswith("openrouter/"):
        from backend.model_naming import strip_openrouter_prefix

        selected_model = strip_openrouter_prefix(selected_model)

    try:
        fallback_plan = cd._llm_select_fallback_plan(preferred=prov_lower or "omniroute")
    except Exception as fb_plan_exc:
        logger.debug("[Dispatcher] Fallback-Plan nicht verfuegbar: %s", fb_plan_exc)
        fallback_plan = {"chain": [], "skipped": [], "backpressure_active": False}

    # Compliance activation check (fail-closed)
    try:
        chk = cd._llm_compliance_check(agent_id, system_prompt=system_prompt or "")
        if not chk.get("allowed", True):
            error_code = chk.get("error_code") or "COMPLIANCE_BLOCKED"
            reason = chk.get("reason") or "EU AI Act Guardrail verweigert Aktivierung."
            proof = cd._llm_compliance_record_proof(
                agent_id=agent_id or "system", reason=reason, error_code=error_code
            )
            return (
                {
                    "status": "blocked",
                    "error": reason,
                    "error_code": error_code,
                    "content": f"🛑 [COMPLIANCE GUARDRAIL BLOCK]: {reason}",
                    "audit_event": proof,
                },
                None,
            )
    except RuntimeError as cmp_err:
        if str(cmp_err) == "audit_write_failed":
            raise
        logger.error("[Dispatcher] Compliance-Runtimefehler: %s", cmp_err)
        return (
            {
                "status": "blocked",
                "error": f"Compliance-Gate nicht verfuegbar: {cmp_err}",
                "error_code": "COMPLIANCE_GATE_UNAVAILABLE",
                "content": "🛑 [COMPLIANCE GUARDRAIL UNAVAILABLE]",
            },
            None,
        )
    except Exception as cmp_err:
        logger.error(
            "[Dispatcher] Compliance-Engine Pruefung fuer '%s' fehlgeschlagen — blockiert: %s",
            agent_id,
            cmp_err,
        )
        return (
            {
                "status": "blocked",
                "error": f"Compliance-Gate nicht verfuegbar: {cmp_err}",
                "error_code": "COMPLIANCE_GATE_UNAVAILABLE",
                "content": "🛑 [COMPLIANCE GUARDRAIL UNAVAILABLE]",
            },
            None,
        )

    # Deterministic ExecutionRoutingGuard (0-token n8n / script path)
    try:
        erg = cd._llm_classify_execution_request(prompt=prompt or "")
        if erg.get("layer") in ("deterministic_n8n", "deterministic_script"):
            action = str(erg.get("webhook_action") or "none")
            logger.info(
                "[ExecutionRoutingGuard] '%s' -> %s (%s, 0 Tokens)",
                agent_id,
                erg.get("layer"),
                action,
            )
            if erg.get("requires_hitl"):
                return (
                    {
                        "status": "blocked",
                        "error_code": "DETERMINISTIC_HITL_REQUIRED",
                        "error": "Deterministische Ausfuehrung mit Aussenwirkung erfordert Freigabe.",
                        "content": "🛑 [HITL] Freigabe erforderlich — kein LLM-Dispatch.",
                        "engine": erg.get("recommended_engine"),
                        "tokens": 0,
                    },
                    None,
                )
            if erg.get("layer") == "deterministic_n8n":
                n8n_res = await cd.trigger_n8n_execution(
                    parent_project_id=task_id or f"det-{agent_id}",
                    title=(prompt or "")[:120],
                    final_report_path="",
                    content=(prompt or "")[:2000],
                    target_action=action,
                )
                n8n_ok = n8n_res.get("status") == "success"
                return (
                    {
                        "status": "success" if n8n_ok else "blocked",
                        "engine": "n8n",
                        "webhook_action": action,
                        "tokens": 0,
                        "n8n_result": n8n_res,
                        "error_code": None
                        if n8n_ok
                        else n8n_res.get("error_code", "N8N_DELIVERY_UNCONFIRMED"),
                        "content": (
                            f"Deterministisch an n8n ausgefuehrt ({action}, executionId={n8n_res.get('execution_id', '')})."
                            if n8n_ok
                            else f"n8n-Ausfuehrung nicht bestaetigt ({action}) — HITL/Outbox erforderlich."
                        ),
                    },
                    None,
                )
            return (
                {
                    "status": "blocked",
                    "error_code": "DETERMINISTIC_SCRIPT_SCHEDULER_ONLY",
                    "error": "Skriptläufe sind nur über den Scheduler/n8n zulässig — kein LLM-Dispatch.",
                    "engine": erg.get("recommended_engine"),
                    "tokens": 0,
                },
                None,
            )
    except Exception as exc:
        logger.debug("[Dispatcher] ExecutionRoutingGuard nicht verfuegbar: %s", exc)

    zero_egress_cls = cd._llm_zero_egress_exc_cls()

    classified_cat = ""
    try:
        cls_res = cd._llm_classify_data(prompt or "")
        if cls_res.get("cloud_llm_allowed", False) is not True:
            classified_cat = "confidential"
    except Exception as cls_err:
        logger.error(
            "[Dispatcher] DataClassifier fehlgeschlagen (fail-closed, Zero-Egress): %s", cls_err
        )
        classified_cat = "confidential"
        ev: Dict[str, Any] = {}
        try:
            ev = cd._llm_record_classifier_blocked_proof(
                agent_id=agent_id or "system",
                provider=prov_lower or "omniroute",
                model=selected_model or "",
                reason=f"DataClassifier nicht verfuegbar — fail-closed: {cls_err}",
            )
        except Exception as proof_exc:
            logger.error(
                "[Dispatcher] Classifier-Block-Proof nicht schreibbar (fail-closed): %s",
                proof_exc,
            )
        raise zero_egress_cls(
            f"DataClassifier nicht verfuegbar — Zero-Egress fail-closed: {cls_err}",
            audit_event=ev,
            error_code="DATA_CLASSIFIER_UNAVAILABLE",
        ) from cls_err

    try:
        preflight_gate = cd._llm_evaluate_egress(
            agent_id=agent_id,
            provider=prov_lower or "omniroute",
            model=selected_model,
            messages=messages,
            role=role,
            explicit_category=classified_cat,
        )
    except Exception as ze_err:
        if isinstance(ze_err, zero_egress_cls):
            return (
                {
                    "status": "blocked",
                    "error": str(ze_err),
                    "error_code": getattr(ze_err, "error_code", "ZERO_EGRESS_BLOCKED"),
                    "content": f"🛑 [ZERO-EGRESS / PRIVACY-ROUTER HARD-BLOCK]: {ze_err}",
                    "audit_event": getattr(ze_err, "audit_event", None),
                },
                None,
            )
        raise

    if (prefetch_addon or core_mem_addon or memory_context_addon) and not preflight_gate.get(
        "routed_to_local"
    ):
        try:
            p_cfg_chk = cd._llm_get_privacy_config()
            if bool(p_cfg_chk.get("block_crm_erp_prefetch_on_cloud", True)) and bool(
                p_cfg_chk.get("sensitive_local_routing", True)
            ):
                full_system_prompt = f"Du bist {agent_name} (Rolle: {role}). {system_prompt}".strip()
                messages = (
                    [{"role": "system", "content": full_system_prompt}]
                    + chat_history_turns
                    + [{"role": "user", "content": prompt}]
                )
        except Exception as priv_err:
            logger.error(
                "[Dispatcher] Privacy-Config Pruefung fuer Kontext-Stripping fehlgeschlagen: %s",
                priv_err,
            )
            return (
                {
                    "status": "blocked",
                    "error": "context_strip_unavailable",
                    "error_code": "PRIVACY_CONTEXT_STRIP_FAILED",
                    "content": "🛑 [PRIVACY]: Kontext konnte nicht vor Cloud-Hop bereinigt werden — Dispatch blockiert.",
                },
                None,
            )

    return None, PreparedDispatchContext(
        agent_id=agent_id,
        agent_name=agent_name,
        prompt=prompt,
        role=role,
        model=model,
        selected_model=selected_model,
        prov_lower=prov_lower,
        timeout=timeout,
        reasoning_level=reasoning_level,
        task_id=task_id,
        chain_deadline=chain_deadline,
        pruned_tools=pruned_tools,
        static_system_prompt=static_system_prompt,
        dynamic_system_addon=dynamic_system_addon,
        chat_history_turns=chat_history_turns,
        messages=messages,
        prompt_version_info=prompt_version_info,
        openrouter_api_key=openrouter_api_key,
        groq_api_key=groq_api_key,
        openai_api_key=openai_api_key,
        anthropic_api_key=anthropic_api_key,
        classified_cat=classified_cat,
        preflight_gate=preflight_gate,
        fallback_plan=fallback_plan,
        provider_hop_diagnostics=[],
        zero_egress_cls=zero_egress_cls,
    )
