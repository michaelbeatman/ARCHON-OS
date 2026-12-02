"""Pure dependency-injected container preflight gate and HTTP dispatch."""
from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Dict, Optional, Tuple

import httpx

logger = logging.getLogger("archon.core.dispatch_containers")


@dataclass(frozen=True)
class ContainerGateDeps:
    """Backend-Abhaengigkeiten fuer das Container-Pre-Flight-Gate (zyklenfrei injiziert)."""

    zero_egress_error_cls: type[Exception]
    enforce_egress_firewall: Callable[..., Any]
    evaluate_llm_dispatch: Callable[..., Dict[str, Any]]
    sanitize_endpoint: Callable[[str], Tuple[Any, Any, str]]
    get_compliance_engine: Callable[[], Any]
    classify_data: Callable[[str], Dict[str, Any]]
    record_classifier_blocked_proof: Callable[..., Dict[str, Any]]


@dataclass(frozen=True)
class ContainerEndpointDeps:
    """Backend-Abhaengigkeiten fuer den Container-HTTP-Hop (zyklenfrei injiziert)."""

    zero_egress_error_cls: type[Exception]
    sanitize_outbound_payload: Callable[..., Any]
    inject_child_trace: Callable[[Dict[str, str]], Tuple[Dict[str, str], str, str]]
    estimate_cost: Callable[[str, int, int], float]
    issue_receipt: Callable[..., Any]


def gate_container_dispatch_impl(
    agent_name: str,
    provider: str,
    model: str,
    prompt: str,
    url: str,
    *,
    deps: ContainerGateDeps,
    system_prompt: str = "",
) -> Dict[str, Any]:
    """Einheitliches Pre-Flight-Gate fuer Container-Dispatches (Compliance, Classifier, Egress)."""
    ze_cls: Any = deps.zero_egress_error_cls
    aid = agent_name or provider
    try:
        compliance_engine = deps.get_compliance_engine()
        chk = compliance_engine.check_activation_allowed(
            aid, system_prompt=system_prompt or prompt or ""
        )
        if not chk.get("allowed", True):
            error_code = chk.get("error_code") or "COMPLIANCE_BLOCKED"
            reason = chk.get("reason") or f"Compliance Guardrail blockiert '{aid}'."
            proof = compliance_engine.record_blocked_proof(
                agent_id=aid,
                reason=reason,
                error_code=error_code,
                provider=provider or "",
                model=model or "",
                target_endpoint=url or "egress-firewall://proof.local",
            )
            raise ze_cls(reason, error_code=error_code, audit_event=proof)
    except Exception as exc:
        if isinstance(exc, ze_cls):
            raise
        logger.error("[Dispatcher] Compliance-Check fehlgeschlagen — blockiert: %s", exc)
        if isinstance(exc, RuntimeError) and str(exc) == "audit_write_failed":
            raise
        compliance_engine = deps.get_compliance_engine()
        proof = compliance_engine.record_blocked_proof(
            agent_id=aid,
            reason=f"Compliance-Gate nicht verfuegbar: {exc}",
            error_code="COMPLIANCE_GATE_UNAVAILABLE",
            provider=provider or "",
            model=model or "",
            target_endpoint=url or "egress-firewall://proof.local",
        )
        raise ze_cls(
            f"Compliance-Gate nicht verfuegbar: {exc}",
            error_code="COMPLIANCE_GATE_UNAVAILABLE",
            audit_event=proof,
        ) from exc

    explicit_cat = ""
    try:
        if deps.classify_data(prompt or "").get("cloud_llm_allowed", False) is not True:
            explicit_cat = "confidential"
    except Exception as exc:
        logger.error("[Dispatcher] DataClassifier fehlgeschlagen (fail-closed, Zero-Egress): %s", exc)
        ev: Dict[str, Any] = {}
        try:
            ev = deps.record_classifier_blocked_proof(
                agent_id=aid or "system",
                provider=provider or "omniroute",
                model=model or "",
                target_endpoint=url or "egress-firewall://proof.local",
                reason=f"DataClassifier nicht verfuegbar — fail-closed: {exc}",
            )
        except Exception as proof_exc:
            logger.error("[Dispatcher] Classifier-Block-Proof nicht schreibbar: %s", proof_exc)
        raise ze_cls(
            f"DataClassifier nicht verfuegbar — Zero-Egress fail-closed: {exc}",
            audit_event=ev,
            error_code="DATA_CLASSIFIER_UNAVAILABLE",
        ) from exc

    gate = deps.evaluate_llm_dispatch(
        agent_id=aid,
        provider=provider,
        model=model,
        messages=[{"role": "user", "content": prompt}],
        explicit_category=explicit_cat,
        intended_url=url,
    )
    deps.enforce_egress_firewall(url, agent_id=aid)
    _, _, ep_zone = deps.sanitize_endpoint(url)
    is_local_hop = (
        bool(gate.get("routed_to_local"))
        or ep_zone == "LOCAL_ON_PREM"
        or (provider or "").strip().lower() in ("local", "ollama", "lmstudio", "vllm")
    )
    return {**gate, "is_local": is_local_hop}


async def dispatch_to_container_endpoint_impl(
    *,
    agent_name: str,
    provider: str,
    model: str,
    url: str,
    headers: Dict[str, str],
    payload: Dict[str, Any],
    prompt: str,
    extract_fn: Callable[[Dict[str, Any]], Any],
    gate_fn: Callable[..., Dict[str, Any]],
    audit_log_fn: Callable[..., Awaitable[Optional[Dict[str, Any]]]],
    with_prompt_info_fn: Callable[[Dict[str, Any]], Dict[str, Any]],
    clean_output_fn: Callable[..., str],
    prompt_version_ctx: Any,
    deps: ContainerEndpointDeps,
    timeout: int = 30,
    system_prompt: str = "",
    task_id: str = "",
    httpx_client_cls: Any = httpx.AsyncClient,
) -> Dict[str, Any]:
    """Fuehrt einen gegateten, auditierten und trace-propagierten Container-POST aus."""
    aid = agent_name or provider
    try:
        gate = gate_fn(agent_name, provider, model, prompt, url, system_prompt=system_prompt)
    except deps.zero_egress_error_cls as ze:
        return with_prompt_info_fn({
            "status": "blocked",
            "error_code": getattr(ze, "error_code", "ZERO_EGRESS_BLOCKED"),
            "content": f"🛑 [ZERO-EGRESS HARD-BLOCK]: {ze}",
            "audit_event": getattr(ze, "audit_event", {}),
        })

    sanitize_input: Any = dict(payload) if isinstance(payload, dict) else payload
    has_task_field = isinstance(sanitize_input, dict) and isinstance(sanitize_input.get("task"), str)
    if has_task_field:
        sanitize_input["prompt"] = sanitize_input["task"]
    safe_payload = deps.sanitize_outbound_payload(
        sanitize_input,
        agent_id=aid,
        session_id=task_id or aid,
        is_local=bool(gate.get("is_local")),
    )
    if has_task_field and isinstance(safe_payload, dict):
        safe_payload["task"] = safe_payload["prompt"]
        if not (isinstance(payload, dict) and "prompt" in payload):
            safe_payload.pop("prompt", None)
    secret_mask_applied = not bool(gate.get("is_local"))

    try:
        _container_span_id = ""
        _container_trace_id = ""
        send_headers = dict(headers)
        try:
            send_headers, _container_trace_id, _container_span_id = deps.inject_child_trace(send_headers)
        except Exception as tr_exc:
            logger.warning("[Dispatcher] Trace-Injektion am Container-Hop (%s) fehlgeschlagen: %s", provider, tr_exc)

        async with httpx_client_cls(timeout=timeout) as client:
            resp = await client.post(url, json=safe_payload, headers=send_headers)
            await audit_log_fn(
                agent_id=aid,
                provider=provider,
                model=model,
                target_endpoint=url,
                http_status=resp.status_code,
                data_category=gate["data_category"],
                zero_egress_active=gate["zero_egress_active"],
                task_id=task_id,
                trace_id=_container_trace_id,
                span_id=_container_span_id,
                extra={
                    "effective_prompt_info": prompt_version_ctx.get(),
                    "secret_mask_applied": secret_mask_applied,
                },
            )
            if resp.status_code == 200:
                data = resp.json()
                if not isinstance(data, dict):
                    raise RuntimeError("EMPTY_RESPONSE: Container-Antwort ist kein JSON-Objekt")
                raw = extract_fn(data)
                content = clean_output_fn(raw) if raw else ""
                if not isinstance(content, str) or not content.strip():
                    raise RuntimeError("EMPTY_RESPONSE: Container lieferte HTTP 200 ohne Nutzlast")

                p_toks = max(1, len(prompt or "") // 4)
                c_toks = max(1, len(content) // 4)
                cost_unverified = False
                try:
                    est_cost = float(deps.estimate_cost(model, p_toks, c_toks))
                except Exception as cost_exc:
                    logger.debug("[Dispatcher] Kosten-Schaetzung nicht verfuegbar: %s", cost_exc)
                    est_cost = round((p_toks * 0.00000015) + (c_toks * 0.00000030), 6)
                    cost_unverified = True
                try:
                    await asyncio.to_thread(
                        deps.issue_receipt,
                        task_id=f"{provider}-{int(time.time())}",
                        agent_role=aid,
                        model_used=model,
                        prompt_tokens=p_toks,
                        completion_tokens=c_toks,
                        cost_usd=est_cost,
                        tools_invoked=[f"core_dispatcher.dispatch_to_{provider}"],
                    )
                except Exception as log_exc:
                    logger.error("[Dispatcher] Receipt fehlgeschlagen (%s): %s", provider, log_exc)
                    receipt_unverified = True
                else:
                    receipt_unverified = False
                return with_prompt_info_fn({
                    "status": "success",
                    "content": content,
                    "cost_usd": est_cost,
                    "cost_unverified": cost_unverified,
                    "receipt_unverified": receipt_unverified,
                })
            return with_prompt_info_fn({
                "status": "error",
                "error_code": "CONTAINER_HTTP_ERROR",
                "content": f"{provider.capitalize()} Error (HTTP {resp.status_code}): {resp.text}",
            })
    except RuntimeError as re_exc:
        logger.error("[Dispatcher] %s: %s", provider, re_exc)
        return with_prompt_info_fn({
            "status": "error",
            "error_code": "EMPTY_RESPONSE",
            "error": str(re_exc),
            "content": "",
        })
    except Exception as exc:
        logger.error("[Dispatcher] Connection to %s failed: %s", provider, exc)
        return with_prompt_info_fn({
            "status": "error",
            "error_code": "CONTAINER_CONNECTION_FAILED",
            "content": f"Connection to {provider.capitalize()} failed: {str(exc)}",
        })


def gate_container_via_cd(
    cd: Any, agent_name: str, provider: str, model: str, prompt: str, url: str, *, system_prompt: str = ""
) -> Dict[str, Any]:
    deps = ContainerGateDeps(
        zero_egress_error_cls=cd._llm_zero_egress_exc_cls(),
        enforce_egress_firewall=cd._llm_enforce_egress_firewall,
        evaluate_llm_dispatch=cd._llm_evaluate_egress,
        sanitize_endpoint=cd._llm_sanitize_endpoint,
        get_compliance_engine=cd._llm_compliance_engine,
        classify_data=cd._llm_classify_data,
        record_classifier_blocked_proof=cd._llm_record_classifier_blocked_proof,
    )
    return gate_container_dispatch_impl(
        agent_name, provider, model, prompt, url, deps=deps, system_prompt=system_prompt
    )


async def dispatch_container_via_cd(
    cd: Any, *, agent_name: str, provider: str, model: str, url: str,
    headers: Dict[str, str], payload: Dict[str, Any], prompt: str,
    extract_fn: Callable[[Dict[str, Any]], Any], timeout: int = 30,
    system_prompt: str = "", task_id: str = "",
) -> Dict[str, Any]:
    deps = ContainerEndpointDeps(
        zero_egress_error_cls=cd._llm_zero_egress_exc_cls(),
        sanitize_outbound_payload=cd._llm_sanitize_payload,
        inject_child_trace=cd._inject_child_trace_with_ids,
        estimate_cost=lambda m, pt, ct: float(cd.estimate_model_cost_usd(m, pt, ct)),
        issue_receipt=cd._container_issue_receipt,
    )
    return await dispatch_to_container_endpoint_impl(
        agent_name=agent_name, provider=provider, model=model, url=url,
        headers=headers, payload=payload, prompt=prompt, extract_fn=extract_fn,
        gate_fn=cd._gate_container_dispatch, audit_log_fn=cd._audit_log_async,
        with_prompt_info_fn=cd._with_prompt_info, clean_output_fn=cd._clean_dispatch_output,
        prompt_version_ctx=cd._PROMPT_VERSION_CTX, deps=deps, timeout=timeout,
        system_prompt=system_prompt, task_id=task_id, httpx_client_cls=cd.httpx.AsyncClient,
    )


async def dispatch_named_container(
    cd: Any, kind: str, agent_name: str, prompt: str, timeout: int = 30
) -> Dict[str, Any]:
    """Dispatch to hermes / odysseus / openclaw via ``cd._dispatch_to_container_endpoint``."""
    import os

    if kind == "hermes":
        return await cd._dispatch_to_container_endpoint(
            agent_name=agent_name, provider="hermes", model="hermes-gateway",
            url=f"{cd.HERMES_URL}/api/chat",
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {os.getenv('HERMES_API_TOKEN', '')}"},
            payload={"messages": [{"role": "user", "content": prompt}]}, prompt=prompt,
            extract_fn=lambda d: (d.get("choices") or [{}])[0].get("message", {}).get("content", ""), timeout=timeout,
        )
    if kind == "odysseus":
        return await cd._dispatch_to_container_endpoint(
            agent_name=agent_name, provider="odysseus", model="odysseus-agent",
            url=f"{cd.ODYSSEUS_URL}/api/run", headers={"Content-Type": "application/json"},
            payload={"prompt": prompt}, prompt=prompt,
            extract_fn=lambda d: d.get("result") or d.get("response") or "", timeout=timeout,
        )
    return await cd._dispatch_to_container_endpoint(
        agent_name=agent_name, provider="openclaw", model="openclaw-agent",
        url=f"{cd.OPENCLAW_URL}/api/execute", headers={"Content-Type": "application/json"},
        payload={"task": prompt}, prompt=prompt,
        extract_fn=lambda d: d.get("output", ""), timeout=timeout,
    )


