# -*- coding: utf-8 -*-
"""Stage 2 of LLM dispatch: audited HTTP post, local on-prem LLM, direct provider hops.

Pure dependency-injected leaf module: zero ``backend.*`` imports, zero import
cycles.
"""

from __future__ import annotations

import logging
from typing import Any, Callable, Dict, Optional

import httpx

from archon.core.dispatch_llm_prepare import PreparedDispatchContext

logger = logging.getLogger("archon.core_dispatcher")


def make_zero_egress_block_response(ze_err: Any) -> Dict[str, Any]:
    return {
        "status": "blocked",
        "error": str(ze_err),
        "error_code": getattr(ze_err, "error_code", "ZERO_EGRESS_BLOCKED"),
        "content": f"🛑 [ZERO-EGRESS HARD-BLOCK]: {ze_err}",
        "audit_event": getattr(ze_err, "audit_event", None),
    }


def make_audited_post(cd: Any, ctx: PreparedDispatchContext) -> Callable[..., Any]:
    """Create the per-dispatch audited HTTP POST closure with circuit breaker & trace."""

    async def _audited_post(
        http_client: httpx.AsyncClient,
        url: str,
        *,
        provider_id: str,
        model_id: str,
        headers: Optional[Dict[str, str]] = None,
        json_body: Optional[Dict[str, Any]] = None,
        timeout: Optional[float] = None,
    ) -> Any:
        hop_gate = cd._llm_evaluate_egress(
            agent_id=ctx.agent_id,
            provider=provider_id,
            model=model_id,
            messages=ctx.messages,
            role=ctx.role,
            intended_url=url,
            explicit_category=ctx.classified_cat,
        )
        cd._llm_enforce_egress_firewall(url, agent_id=ctx.agent_id)
        ep_zone = cd._llm_endpoint_zone(url)
        is_local_hop = (
            bool(hop_gate.get("routed_to_local"))
            or ep_zone == "LOCAL_ON_PREM"
            or (provider_id or "").strip().lower() in ("local", "ollama", "lmstudio", "vllm")
        )
        safe_body = cd._llm_sanitize_payload(
            json_body,
            agent_id=ctx.agent_id,
            session_id=ctx.task_id or ctx.agent_id,
            is_local=is_local_hop,
        )
        active_trace_id = ""
        active_span_id = ""
        try:
            headers, active_trace_id, active_span_id = cd._inject_child_trace_with_ids(
                headers or {}
            )
        except Exception as tr_exc:
            logger.warning(
                "[Dispatcher] Trace-Injektion am LLM-Hop (%s) fehlgeschlagen: %s",
                provider_id,
                tr_exc,
            )
        post_kwargs: Dict[str, Any] = {"headers": headers, "json": safe_body}
        if timeout is not None:
            post_kwargs["timeout"] = timeout
        breaker = cd._llm_provider_breaker()

        async def _audit_dispatch_blocked(status: int) -> None:
            await cd._audit_log_async(
                agent_id=ctx.agent_id,
                provider=provider_id,
                model=model_id,
                target_endpoint=url,
                http_status=status,
                data_category=hop_gate["data_category"],
                zero_egress_active=hop_gate["zero_egress_active"],
                task_id=ctx.task_id,
                trace_id=active_trace_id,
                span_id=active_span_id,
                extra={"effective_prompt_info": ctx.prompt_version_info}
                if ctx.prompt_version_info
                else None,
            )

        bp = breaker.backpressure(provider_id)
        if not breaker.allow(provider_id):
            await _audit_dispatch_blocked(0)
            raise RuntimeError(
                f"Provider '{provider_id}' ist circuit-open (Fail-Fast, "
                f"Backpressure={bp['backpressure_active']}, "
                f"Retry-After={bp['retry_after_seconds']}s)."
            )
        try:
            r = await http_client.post(url, **post_kwargs)
        except Exception:
            breaker.record_failure(provider_id)
            await _audit_dispatch_blocked(0)
            await cd._provider_backoff(provider=provider_id)
            raise
        hop_outcome, hop_reason = cd._record_provider_hop(
            breaker, provider_id, r.status_code, getattr(r, "text", "")
        )
        if hop_reason:
            ctx.provider_hop_diagnostics.append(hop_reason)
        if hop_outcome == "failure" and (r.status_code >= 500 or r.status_code == 429):
            await cd._provider_backoff(r, provider=provider_id)
        await cd._audit_log_async(
            agent_id=ctx.agent_id,
            provider=provider_id,
            model=model_id,
            target_endpoint=url,
            http_status=r.status_code,
            data_category=hop_gate["data_category"],
            zero_egress_active=hop_gate["zero_egress_active"],
            task_id=ctx.task_id,
            trace_id=active_trace_id,
            span_id=active_span_id,
            extra={"effective_prompt_info": ctx.prompt_version_info}
            if ctx.prompt_version_info
            else None,
        )
        return r

    return _audited_post


async def try_local_llm_hop(
    cd: Any, ctx: PreparedDispatchContext, audited_post: Callable[..., Any]
) -> Optional[Dict[str, Any]]:
    """Step 0: On-premise local LLM + hard fail-closed block against cloud fallback."""
    local_requested = bool(ctx.preflight_gate.get("routed_to_local")) or ctx.prov_lower in (
        "local",
        "ollama",
        "lmstudio",
        "vllm",
    )
    if not local_requested:
        return None
    p_cfg = cd._llm_get_privacy_config()
    base_local = str(
        ctx.preflight_gate.get("target_url")
        or p_cfg.get("local_llm_url", "http://127.0.0.1:11434/v1")
    ).rstrip("/")
    local_ep = base_local if base_local.endswith("/chat/completions") else f"{base_local}/chat/completions"
    local_model = str(ctx.preflight_gate.get("model") or p_cfg.get("local_llm_model", "llama3.2"))
    try:
        client = cd._get_dispatcher_http_client()
        resp = await audited_post(
            client,
            local_ep,
            provider_id="local",
            model_id=local_model,
            headers={"Content-Type": "application/json"},
            json_body={
                "model": local_model,
                "messages": ctx.messages,
                "max_tokens": 2048,
                "temperature": 0.3,
            },
        )
        if resp.status_code == 200:
            content = cd.parse_omniroute_response(resp.text)
            if content:
                i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                await cd._log_dispatcher_usage(ctx.agent_id, local_model, i_tok, o_tok, ctx.task_id)
                return {
                    "status": "success",
                    "content": content,
                    "input_tokens": i_tok,
                    "output_tokens": o_tok,
                    "model": local_model,
                    "provider": "local",
                }
        return {
            "status": "blocked",
            "error_code": "LOCAL_LLM_HTTP_ERROR_HARD_BLOCK",
            "error": f"Lokales Modell lieferte HTTP {resp.status_code}",
            "content": f"🛑 [ZERO-EGRESS HARD-BLOCK]: Lokales Modell ({local_ep}) antwortete mit HTTP {resp.status_code} — kein Cloud-Fallback erlaubt.",
        }
    except Exception as loc_err:
        if isinstance(loc_err, ctx.zero_egress_cls):
            return make_zero_egress_block_response(loc_err)
        ev = await cd._audit_log_async(
            agent_id=ctx.agent_id,
            provider="local",
            model=local_model,
            target_endpoint=local_ep,
            http_status=0,
            data_category=ctx.preflight_gate["data_category"],
            zero_egress_active=True,
            task_id=ctx.task_id,
            extra={"effective_prompt_info": ctx.prompt_version_info}
            if ctx.prompt_version_info
            else None,
        )
        return cd._with_prompt_info(
            {
                "status": "blocked",
                "error_code": "LOCAL_LLM_OFFLINE_HARD_BLOCK",
                "error": str(loc_err),
                "content": f"🛑 [PRIVACY-ROUTER HARD-BLOCK]: Lokales On-Premise-Modell ({local_ep}) ist nicht erreichbar ({loc_err}) — keine Daten verlassen das Haus.",
                "audit_event": ev,
            }
        )


async def try_direct_provider_hops(
    cd: Any, ctx: PreparedDispatchContext, audited_post: Callable[..., Any]
) -> Optional[Dict[str, Any]]:
    """Steps 1–4: direct Groq, OpenAI, Anthropic (prompt caching), and OpenRouter gateway."""
    # 1. Groq direct
    if ctx.prov_lower == "groq" and ctx.groq_api_key:
        try:
            g_model = (
                ctx.selected_model
                if any(k in ctx.selected_model for k in ("llama", "gemma", "mixtral"))
                else "llama-3.3-70b-versatile"
            )
            resp = await audited_post(
                cd._get_dispatcher_http_client(),
                "https://api.groq.com/openai/v1/chat/completions",
                provider_id="groq",
                model_id=g_model,
                headers={"Authorization": f"Bearer {ctx.groq_api_key}", "Content-Type": "application/json"},
                json_body={"model": g_model, "messages": ctx.messages, "max_tokens": 1500, "temperature": 0.4},
            )
            if resp.status_code == 200:
                content = cd.parse_omniroute_response(resp.text)
                if content and len(content.strip()) > 5:
                    i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                    await cd._log_dispatcher_usage(ctx.agent_id, g_model, i_tok, o_tok, ctx.task_id)
                    return {"status": "success", "content": content, "input_tokens": i_tok, "output_tokens": o_tok, "model": g_model}
        except Exception as exc:
            if isinstance(exc, ctx.zero_egress_cls):
                return make_zero_egress_block_response(exc)
            logger.warning("[Dispatcher] Groq direct call failed: %s", exc)

    # 2. OpenAI direct
    if ctx.prov_lower == "openai" and ctx.openai_api_key:
        try:
            o_model = ctx.selected_model if "gpt" in ctx.selected_model else "gpt-4o-mini"
            resp = await audited_post(
                cd._get_dispatcher_http_client(),
                "https://api.openai.com/v1/chat/completions",
                provider_id="openai",
                model_id=o_model,
                headers={"Authorization": f"Bearer {ctx.openai_api_key}", "Content-Type": "application/json"},
                json_body={"model": o_model, "messages": ctx.messages, "max_tokens": 1500, "temperature": 0.4},
            )
            if resp.status_code == 200:
                content = cd.parse_omniroute_response(resp.text)
                if content and len(content.strip()) > 5:
                    i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                    await cd._log_dispatcher_usage(ctx.agent_id, o_model, i_tok, o_tok, ctx.task_id)
                    return {"status": "success", "content": content, "input_tokens": i_tok, "output_tokens": o_tok, "model": o_model}
        except Exception as exc:
            if isinstance(exc, ctx.zero_egress_cls):
                return make_zero_egress_block_response(exc)
            logger.warning("[Dispatcher] OpenAI direct call failed: %s", exc)

    # 3. Anthropic direct (with prompt caching)
    if ctx.prov_lower == "anthropic" and ctx.anthropic_api_key:
        try:
            a_model = ctx.selected_model if "claude" in ctx.selected_model else "claude-3-5-sonnet-20241022"
            resp = await audited_post(
                cd._get_dispatcher_http_client(),
                "https://api.anthropic.com/v1/messages",
                provider_id="anthropic",
                model_id=a_model,
                headers={
                    "x-api-key": ctx.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                    "anthropic-beta": "prompt-caching-2024-07-31",
                    "Content-Type": "application/json",
                },
                json_body={
                    "model": a_model,
                    "system": [
                        {"type": "text", "text": ctx.static_system_prompt, "cache_control": {"type": "ephemeral"}},
                        *([{"type": "text", "text": ctx.dynamic_system_addon}] if ctx.dynamic_system_addon else []),
                    ],
                    "messages": ctx.chat_history_turns + [{"role": "user", "content": ctx.prompt}],
                    "max_tokens": 1500,
                },
            )
            if resp.status_code == 200:
                data = resp.json()
                content = "".join(
                    c.get("text", "")
                    for c in data.get("content", [])
                    if isinstance(c, dict) and c.get("type") == "text"
                )
                if content:
                    i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                    await cd._log_dispatcher_usage(ctx.agent_id, a_model, i_tok, o_tok, ctx.task_id)
                    return {"status": "success", "content": content, "input_tokens": i_tok, "output_tokens": o_tok, "model": a_model}
        except Exception as exc:
            if isinstance(exc, ctx.zero_egress_cls):
                return make_zero_egress_block_response(exc)
            logger.warning("[Dispatcher] Anthropic direct call failed: %s", exc)

    # 4. OpenRouter universal gateway
    if ctx.openrouter_api_key and ctx.prov_lower != "omniroute":
        try:
            r_lvl = (ctx.reasoning_level or "medium").strip().lower()
            effort_map = {"minimal": "low", "low": "low", "medium": "medium", "high": "high", "max": "high"}
            or_payload: Dict[str, Any] = {
                "model": ctx.selected_model,
                "messages": ctx.messages,
                "max_tokens": 16384 if r_lvl in ("high", "max", "deep") else (12288 if r_lvl == "medium" else 8192),
                "temperature": 0.4,
            }
            if ctx.pruned_tools:
                or_payload["tools"] = ctx.pruned_tools
            if r_lvl == "off":
                or_payload["reasoning"] = {"exclude": True}
            elif r_lvl in effort_map:
                or_payload["reasoning"] = {"effort": effort_map[r_lvl]}
            resp = await audited_post(
                cd._get_dispatcher_http_client(),
                "https://openrouter.ai/api/v1/chat/completions",
                provider_id="openrouter",
                model_id=ctx.selected_model,
                headers={
                    "Authorization": f"Bearer {ctx.openrouter_api_key}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "http://localhost:8501",
                    "X-Title": "ArchonOS",
                },
                json_body=or_payload,
            )
            if resp.status_code == 200:
                content = cd.parse_omniroute_response(resp.text)
                if content and len(content.strip()) > 5:
                    i_tok, o_tok = cd._extract_tokens_usage(resp.text, ctx.prompt, content)
                    await cd._log_dispatcher_usage(ctx.agent_id, ctx.selected_model, i_tok, o_tok, ctx.task_id)
                    return {"status": "success", "content": content, "input_tokens": i_tok, "output_tokens": o_tok, "model": ctx.selected_model}
        except Exception as exc:
            if isinstance(exc, ctx.zero_egress_cls):
                return make_zero_egress_block_response(exc)
            logger.warning("[Dispatcher] OpenRouter call failed with model %s: %s", ctx.selected_model, exc)

    return None
