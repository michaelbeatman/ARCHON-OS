# -*- coding: utf-8 -*-
"""Stage 3 of LLM dispatch: fallback chain (Groq, OmniRoute, OpenRouter, Ollama, Containers).

Pure dependency-injected leaf module: imports only stdlib and sibling leaves
``dispatch_llm_prepare`` + ``dispatch_llm_transport``. Zero ``backend.*``
imports, zero import cycles.
"""

from __future__ import annotations

import logging
import os
import time
from typing import Any, Callable, Dict, List, Optional

from archon.core.dispatch_llm_prepare import PreparedDispatchContext, prepare_llm_dispatch
from archon.core.dispatch_llm_transport import (
    make_audited_post,
    make_zero_egress_block_response,
    try_direct_provider_hops,
    try_local_llm_hop,
)

logger = logging.getLogger("archon.core_dispatcher")


async def try_fallback_chain_hops(
    cd: Any, ctx: PreparedDispatchContext, audited_post: Callable[..., Any]
) -> Dict[str, Any]:
    """Run fallback chain: Groq multi-model -> OmniRoute -> OpenRouter -> Ollama -> Containers."""
    client = cd._get_dispatcher_http_client()

    # 5. Groq Ultra-Fast fallback chain
    if ctx.groq_api_key:
        groq_models = [
            "llama-3.3-70b-versatile",
            "llama-3.1-8b-instant",
            "gemma2-9b-it",
            "mixtral-8x7b-32768",
        ]
        for g_model in groq_models:
            if time.monotonic() >= ctx.chain_deadline:
                logger.error("[Dispatcher] Fallback-Kettendeadline erreicht — kein weiterer Groq-Hop.")
                break
            try:
                resp = await audited_post(
                    client,
                    "https://api.groq.com/openai/v1/chat/completions",
                    provider_id="groq",
                    model_id=g_model,
                    headers={
                        "Authorization": f"Bearer {ctx.groq_api_key}",
                        "Content-Type": "application/json",
                    },
                    json_body={
                        "model": g_model,
                        "messages": ctx.messages,
                        "max_tokens": 1200,
                        "temperature": 0.5,
                    },
                    timeout=ctx.timeout,
                )
                if resp.status_code == 200:
                    content = cd.parse_omniroute_response(resp.text)
                    if content and len(content.strip()) > 5:
                        i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                        await cd._log_dispatcher_usage(
                            ctx.agent_id, g_model, i_tok, o_tok, ctx.task_id
                        )
                        return {
                            "status": "success",
                            "content": content,
                            "input_tokens": i_tok,
                            "output_tokens": o_tok,
                            "model": g_model,
                        }
            except Exception as exc:
                if isinstance(exc, ctx.zero_egress_cls):
                    return make_zero_egress_block_response(exc)
                logger.warning("[Dispatcher] Groq-Hop %s fehlgeschlagen: %s", g_model, exc)
                await cd._provider_backoff(response=getattr(exc, "response", None), provider="groq")
                if time.monotonic() >= ctx.chain_deadline:
                    logger.error("[Dispatcher] Fallback-Kettendeadline nach Groq-Hop erreicht.")
                    break

    # 3. OmniRoute Gateway (Port 20128)
    omni_urls = [
        "http://omniroute:20128/v1/chat/completions",
        f"{cd.OMNIROUTE_URL}/chat/completions",
    ]
    omni_model = ctx.model if (ctx.model and ctx.model != "free-forever") else "auto/best-coding"
    omni_payload: Dict[str, Any] = {"model": omni_model, "messages": ctx.messages}
    if ctx.pruned_tools:
        omni_payload["tools"] = ctx.pruned_tools

    for omni_url in omni_urls:
        if time.monotonic() >= ctx.chain_deadline:
            logger.error(
                "[Dispatcher] Fallback-Kettendeadline erreicht — kein weiterer OmniRoute-Hop."
            )
            break
        try:
            omni_api_key = cd._get_omniroute_api_key()
            resp = await audited_post(
                client,
                omni_url,
                provider_id="omniroute",
                model_id=omni_model,
                headers=(
                    {"Authorization": f"Bearer {omni_api_key}", "Content-Type": "application/json"}
                    if omni_api_key
                    else {"Content-Type": "application/json"}
                ),
                json_body=omni_payload,
                timeout=ctx.timeout,
            )
            if resp.status_code == 200:
                content = cd.parse_omniroute_response(resp.text)
                if content:
                    i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                    await cd._log_dispatcher_usage(
                        ctx.agent_id, omni_model, i_tok, o_tok, ctx.task_id
                    )
                    return {
                        "status": "success",
                        "content": content,
                        "input_tokens": i_tok,
                        "output_tokens": o_tok,
                        "model": omni_model,
                    }
        except Exception as exc:
            if isinstance(exc, ctx.zero_egress_cls):
                return make_zero_egress_block_response(exc)
            logger.warning("[Dispatcher] OmniRoute-Hop %s fehlgeschlagen: %s", omni_url, exc)
            await cd._provider_backoff(
                response=getattr(exc, "response", None), provider="omniroute"
            )
            if time.monotonic() >= ctx.chain_deadline:
                logger.error("[Dispatcher] Fallback-Kettendeadline nach OmniRoute-Hop erreicht.")
                break

    # 3b. OpenRouter fallback after OmniRoute failure
    or_key = ctx.openrouter_api_key or os.environ.get("OPENROUTER_API_KEY", "")
    if or_key:
        or_model = ctx.model
        try:
            or_model = cd._resolve_openrouter_fallback_model(ctx.model)
            resp = await audited_post(
                client,
                "https://openrouter.ai/api/v1/chat/completions",
                provider_id="openrouter",
                model_id=or_model,
                headers={"Authorization": f"Bearer {or_key}", "Content-Type": "application/json"},
                json_body={"model": or_model, "messages": ctx.messages, "max_tokens": 4096},
                timeout=ctx.timeout,
            )
            if resp.status_code == 200:
                data = resp.json()
                content = (data.get("choices") or [{}])[0].get("message", {}).get("content", "")
                if content:
                    i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                    await cd._log_dispatcher_usage(
                        ctx.agent_id, or_model, i_tok, o_tok, ctx.task_id
                    )
                    return {
                        "status": "success",
                        "content": content,
                        "input_tokens": i_tok,
                        "output_tokens": o_tok,
                        "model": or_model,
                    }
        except Exception as or_err:
            if isinstance(or_err, ctx.zero_egress_cls):
                return make_zero_egress_block_response(or_err)
            logger.error(
                "[Dispatcher] OpenRouter-Fallback fehlgeschlagen (model=%s): %s; provider=openrouter; error_code=OPENROUTER_FALLBACK_FAILED",
                or_model,
                or_err,
            )
            await cd._provider_backoff(
                response=getattr(or_err, "response", None), provider="openrouter"
            )
            if time.monotonic() >= ctx.chain_deadline:
                logger.error("[Dispatcher] Fallback-Kettendeadline nach OpenRouter-Hop erreicht.")

    # 3c. Local Ollama fallback
    if not (
        ctx.preflight_gate.get("routed_to_local")
        or ctx.prov_lower in ("local", "ollama", "lmstudio", "vllm")
    ):
        fb_model = ""
        try:
            p_cfg_fb = cd._llm_get_privacy_config()
            fb_base = str(
                p_cfg_fb.get("local_llm_url") or "http://127.0.0.1:11434/v1"
            ).rstrip("/")
            fb_ep = (
                fb_base
                if fb_base.endswith("/chat/completions")
                else f"{fb_base}/chat/completions"
            )
            fb_model = str(p_cfg_fb.get("local_llm_model") or "llama3.2")
            fb_resp = await audited_post(
                client,
                fb_ep,
                provider_id="ollama",
                model_id=fb_model,
                headers={"Content-Type": "application/json"},
                json_body={
                    "model": fb_model,
                    "messages": ctx.messages,
                    "max_tokens": 2048,
                    "temperature": 0.3,
                },
                timeout=min(float(ctx.timeout or 15), 8.0),
            )
            if fb_resp.status_code == 200:
                fb_content = cd.parse_omniroute_response(fb_resp.text)
                if fb_content:
                    i_tok, o_tok = cd._extract_tokens_usage(fb_resp.text, ctx.prompt, fb_content)
                    await cd._log_dispatcher_usage(
                        ctx.agent_id, fb_model, i_tok, o_tok, ctx.task_id
                    )
                    return {
                        "status": "success",
                        "content": fb_content,
                        "input_tokens": i_tok,
                        "output_tokens": o_tok,
                        "model": fb_model,
                        "provider": "ollama",
                    }
        except Exception as fb_err:
            if isinstance(fb_err, ctx.zero_egress_cls):
                return make_zero_egress_block_response(fb_err)
            logger.error(
                "[Dispatcher] Ollama-Fallback fehlgeschlagen (model=%s): %s; provider=ollama; error_code=OLLAMA_FALLBACK_FAILED",
                fb_model,
                fb_err,
            )
            await cd._provider_backoff(
                response=getattr(fb_err, "response", None), provider="ollama"
            )
            if time.monotonic() >= ctx.chain_deadline:
                logger.error("[Dispatcher] Fallback-Kettendeadline nach Ollama-Hop erreicht.")

    # 4. Direct container endpoints
    direct_urls = [
        f"http://{ctx.agent_id}:8080/api/chat",
        f"http://{ctx.agent_id}:8000/api/run",
        f"http://{ctx.agent_id}:8080/v1/chat/completions",
    ]
    for url in direct_urls:
        if time.monotonic() >= ctx.chain_deadline:
            logger.error(
                "[Dispatcher] Fallback-Kettendeadline erreicht — kein weiterer Container-Hop."
            )
            break
        try:
            resp = await audited_post(
                client,
                url,
                provider_id="container",
                model_id=ctx.selected_model,
                json_body={"prompt": ctx.prompt, "messages": ctx.messages},
                timeout=5.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                if not isinstance(data, dict):
                    data = {"content": data}
                raw_content = data.get("content") or data.get("output") or data.get("result")
                if not raw_content:
                    logger.warning(
                        "[Dispatcher] Container-Antwort ohne Inhalt: %s", str(data)[:200]
                    )
                    continue
                content = cd._clean_dispatch_output(raw_content)
                i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, str(content))
                await cd._log_dispatcher_usage(
                    ctx.agent_id, ctx.selected_model, i_tok, o_tok, ctx.task_id
                )
                return {
                    "status": "success",
                    "content": content,
                    "input_tokens": i_tok,
                    "output_tokens": o_tok,
                    "model": ctx.selected_model,
                }
        except Exception as container_exc:
            if isinstance(container_exc, ctx.zero_egress_cls):
                return make_zero_egress_block_response(container_exc)
            logger.warning(
                "[Dispatcher] Container-Hop %s fehlgeschlagen: %s", url, container_exc
            )
            await cd._provider_backoff(
                response=getattr(container_exc, "response", None), provider="container"
            )
            if time.monotonic() >= ctx.chain_deadline:
                logger.error("[Dispatcher] Fallback-Kettendeadline nach Container-Hop erreicht.")
                break

    # 5. Structured final error (never fake readiness)
    err_msg = (
        f"[FEHLER: Kein Sprachmodell-Provider erreichbar fuer @{ctx.agent_id} "
        f"({ctx.agent_name}) mit Modell '{ctx.selected_model}']"
    )
    logger.error("[DISPATCHER-ERROR] %s", err_msg)
    final_error_code = (
        "EMPTY_LLM_RESPONSE"
        if "EMPTY_LLM_RESPONSE" in ctx.provider_hop_diagnostics
        else "NO_LLM_PROVIDER_AVAILABLE"
    )
    return cd._with_prompt_info(
        {
            "status": "error",
            "content": err_msg,
            "error": "No LLM provider available",
            "error_code": final_error_code,
            "fallback_chain": list(ctx.fallback_plan.get("chain") or []),
            "provider_backpressure": bool(ctx.fallback_plan.get("backpressure_active")),
        }
    )


async def dispatch_llm_chain_impl(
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
    """Full 3-stage LLM dispatch pipeline (prepare -> local/direct -> fallback)."""
    early, ctx = await prepare_llm_dispatch(
        cd,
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
    if early is not None or ctx is None:
        return early or {"status": "error", "error": "prepare_failed"}
    audited_post = make_audited_post(cd, ctx)
    local_res = await try_local_llm_hop(cd, ctx, audited_post)
    if local_res is not None:
        return local_res
    direct_res = await try_direct_provider_hops(cd, ctx, audited_post)
    if direct_res is not None:
        return direct_res
    return await try_fallback_chain_hops(cd, ctx, audited_post)
