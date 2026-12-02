# -*- coding: utf-8 -*-
"""Stateless & dependency-injected helper functions for core_dispatcher.

Pure leaf module: zero ``backend.*`` or ``archon.routers.*`` imports, zero
import cycles. Runtime ports are passed explicitly via arguments or ``cd``.
"""

from __future__ import annotations

import hashlib
import logging
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.core_dispatcher")

AD_HOC_ROLE_PROFILES: Dict[str, Dict[str, Any]] = {
    "boardroom-critic": {
        "id": "boardroom-critic",
        "name": "Boardroom Critic",
        "negative_scope": (
            "Keine Zustimmung ohne Widerlegung; keine erfundenen Belege; "
            "keine Entscheidung ohne Pruefung der Negativgrenzen."
        ),
        "negative_scope_en": (
            "No endorsement without refutation; no invented evidence; "
            "no decision without checking negative constraints."
        ),
    },
}

POLICY_VETO_ERROR_PREFIXES: Tuple[str, ...] = (
    "ZERO_EGRESS",
    "EGRESS_",
    "PROMPT_INJECTION",
    "POLICY_",
    "COMPLIANCE_",
    "GOVERNANCE_",
    "SILENT_FAILURE",
    "HITL_",
    "BUDGET_GATE",
    "CONCURRENCY_GATE",
    "AGENT_NOT_COMPLIANT",
    "SOUL_SHA256_MISMATCH",
    "SOUL_PIN_REFRESH_REQUIRED",
    "AUDIT_WRITE_FAILED",
)

CONTAINER_BRANCHES: Dict[str, str] = {
    "hermes": "hermes-gateway",
    "odysseus": "odysseus-agent",
    "openclaw": "openclaw-agent",
    "openclaw-docker": "openclaw-agent",
}


def require_dispatch_profile(
    agent_id: str, prof: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """Return canonical profile or fail-closed on unknown roles."""
    aid = str(agent_id or "").strip()
    candidate = dict(prof) if isinstance(prof, dict) else {}
    if not candidate:
        candidate = dict(AD_HOC_ROLE_PROFILES.get(aid) or {})
    if not candidate:
        raise ValueError(f"UNKNOWN_AGENT_NO_PROFILE: {aid}")
    return candidate


def prompt_span_attributes(info: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """D16/MED: attach prompt version/hash/canary attributes to llm spans."""
    ref = dict(info or {})
    return {
        "archon.prompt_version": str(ref.get("prompt_version") or ref.get("version") or ""),
        "archon.prompt_hash": str(ref.get("prompt_hash") or ""),
        "archon.canary": bool(ref.get("is_canary") or ref.get("canary") or False),
    }


def dispatch_role_from_profile(
    prof: Optional[Dict[str, Any]], fallback: str = "Fach-Spezialist"
) -> str:
    """H15: derive role from profile SSOT, never from category."""
    ref = prof if isinstance(prof, dict) else {}
    return str(ref.get("name") or ref.get("person_name") or ref.get("id") or fallback)


def dedupe_negative_scope(system_prompt: str, prof: Optional[Dict[str, Any]]) -> str:
    """M9/D15: keep exactly one language-matched negative scope line."""
    original = str(system_prompt or "")
    if not isinstance(prof, dict):
        return original
    de = str(prof.get("negative_scope") or "").strip()
    en = str(prof.get("negative_scope_en") or "").strip()
    if not de and not en:
        return original
    lines = [
        line
        for line in original.splitlines()
        if not line.strip().startswith("NEGATIVE_SCOPE")
        and "ARCHON_NEGATIVE_SCOPE_v2" not in line
        and not (de and de in line)
        and not (en and en in line)
    ]
    base = "\n".join(lines).strip()
    chosen = en if (en and not de) or (en and en in original and de not in original) else de
    if not chosen:
        return base
    suffix = f"NEGATIVE_SCOPE (Strikt verboten): {chosen}"
    return f"{base}\n\n{suffix}" if base else suffix


def prompt_version_fallback(agent_id: str, model: str = "") -> Dict[str, Any]:
    """Minimal honest prompt ref before registry resolution."""
    return {
        "agent_id": agent_id,
        "version": "",
        "canary": False,
        "prompt_chars": 0,
        "model": model or "",
        "resolved": False,
    }


def is_usable_cache_hit(hit: Any) -> bool:
    """D12/110: a hit without non-empty string payload is a cache miss."""
    if not isinstance(hit, dict) or not hit.get("hit"):
        return False
    response = hit.get("response")
    return isinstance(response, str) and bool(response.strip())


def record_failed_cancel_impl(
    task_name: str,
    detail: str,
    *,
    failed_cancels: List[Dict[str, Any]],
    audit_lock: Any,
    record_event_fn: Callable[..., Dict[str, Any]],
) -> Dict[str, Any]:
    """Persist failed cancel() with signed audit event."""
    entry: Dict[str, Any] = {
        "task": str(task_name),
        "detail": str(detail)[:500],
        "ts": time.time(),
        "audit_status": "ok",
    }
    failed_cancels.append(entry)
    logger.error("[Dispatcher] Cancel fehlgeschlagen: %s — %s", task_name, entry["detail"])
    try:
        with audit_lock:
            ev = record_event_fn(
                category="recovery",
                action="cancel_failed",
                agent_id="system",
                payload={k: v for k, v in entry.items() if k != "audit_status"},
            )
        entry["audit_status"] = "ok"
        entry["audit_event_id"] = ev.get("event_id")
    except Exception as audit_exc:
        entry["audit_status"] = "error"
        entry["audit_error"] = f"{type(audit_exc).__name__}: {audit_exc}"
        logger.error("[Dispatcher] Cancel-Fehler nicht auditierbar: %s", audit_exc)
    return entry


def attach_guardrail_result_impl(
    res: Any, *, current_trace_id_fn: Callable[[], Optional[str]]
) -> Any:
    """F21 (D14): canonical producer for res['guardrail_result'] at dispatch chokepoint."""
    if not isinstance(res, dict):
        return res
    raw_gr = res.get("guardrail_result")
    existing: Dict[str, Any] = raw_gr if isinstance(raw_gr, dict) else {}
    policy_v = bool(existing.get("policy_violation") or res.get("policy_violation"))
    guardrail_v = bool(existing.get("guardrail_violation") or res.get("guardrail_violation"))
    severity = existing.get("severity") or res.get("severity") or None

    status_l = str(res.get("status") or "").strip().lower()
    err_code = str(res.get("error_code") or "").strip().upper()
    has_policy_err = bool(
        err_code and any(err_code.startswith(p) for p in POLICY_VETO_ERROR_PREFIXES)
    )
    has_silent_flags = bool(res.get("silent_failure_flags"))

    if status_l == "blocked" or has_policy_err or (status_l == "needs_human" and has_silent_flags):
        policy_v = True
        guardrail_v = True
        severity = str(severity or "high")

    trace_id = existing.get("source_trace_id") or res.get("source_trace_id") or res.get("trace_id")
    if not trace_id:
        try:
            trace_id = str(current_trace_id_fn() or "") or None
        except Exception:
            trace_id = None

    res["guardrail_result"] = {
        "policy_violation": policy_v,
        "guardrail_violation": guardrail_v,
        "severity": str(severity) if severity else None,
        "source_trace_id": str(trace_id) if trace_id else None,
        "error_code": err_code or None,
    }
    return res


def with_prompt_info_impl(
    res: Any,
    info: Optional[Dict[str, Any]],
    *,
    attach_guardrail_fn: Callable[[Any], Any],
    prompt_ctx_get_fn: Callable[[], Optional[Dict[str, Any]]],
) -> Any:
    """Attach effective_prompt_info/prompt_version_info and guardrail_result to every return."""
    if not isinstance(res, dict):
        return res
    attach_guardrail_fn(res)
    if info is not None:
        ref = dict(info)
        res["effective_prompt_info"] = ref
        res["prompt_version_info"] = ref
        return res
    ref = dict(prompt_ctx_get_fn() or {})
    if not ref:
        ref = prompt_version_fallback(str(res.get("agent_id") or ""))
    res.setdefault("effective_prompt_info", ref)
    res.setdefault("prompt_version_info", ref)
    return res


def resolve_prompt_ref_impl(
    agent_id: str,
    task_id: str,
    model: str,
    *,
    get_effective_prompt_fn: Callable[[str, Optional[str]], Optional[Dict[str, Any]]],
) -> Dict[str, Any]:
    """Resolve prompt metadata ref from registry for container paths."""
    try:
        eff = get_effective_prompt_fn(agent_id, task_id or None)
        if eff and eff.get("prompt"):
            return {
                "agent_id": agent_id,
                "version": str(
                    eff.get("version_num")
                    or eff.get("version")
                    or eff.get("prompt_version")
                    or ""
                ),
                "canary": bool(eff.get("is_canary") or eff.get("canary") or False),
                "canary_percentage": eff.get("canary_percentage"),
                "prompt_hash": hashlib.sha256(
                    str(eff.get("prompt") or "").encode("utf-8")
                ).hexdigest(),
                "prompt_chars": len(str(eff.get("prompt") or "")),
                "model": eff.get("model") or model or "",
                "resolved": True,
            }
    except Exception as pr_exc:
        logger.debug("[Dispatcher] Prompt-Ref (Container-Pfad) nicht verfuegbar: %s", pr_exc)
    return prompt_version_fallback(agent_id, model)


async def close_dispatcher_clients_impl(clients_map: Any) -> Dict[str, Any]:
    """D08/MED: close pooled HTTP clients without swallowing aclose errors."""
    closed = 0
    failed: List[str] = []
    for _loop, client in list(clients_map.items()):
        if client.is_closed:
            continue
        try:
            await client.aclose()
            closed += 1
        except Exception as exc:
            failed.append(str(exc))
            logger.error(
                "[Dispatcher] HTTP-Client-Close fehlgeschlagen (FD-Leak-Risiko): %s",
                exc,
                exc_info=exc,
            )
    return {
        "closed": closed,
        "failed_closes": len(failed),
        "failed_clients": failed,
        "remaining_clients": len(clients_map),
    }


def mark_cache_store_failed(res: Dict[str, Any], detail: Any) -> None:
    """D12/M6: mark semantic cache write failure visibly."""
    logger.warning(
        "[Dispatcher] Semantic-Cache Store nicht verfuegbar (cache_unverified): %s", detail
    )
    res["cache_unverified"] = True


def mark_budget_settlement_failed_impl(
    res: Dict[str, Any],
    detail: Any,
    agent_id: str,
    *,
    audit_failure_fn: Callable[..., None],
    set_role_status_fn: Callable[[str, str], Any],
) -> None:
    """D12/M6 + N02-F02: fail-closed settlement error and pause role in SSOT."""
    logger.error("[Dispatcher] Budget-Settlement fehlgeschlagen (fail-closed): %s", detail)
    audit_failure_fn("budget_settlement_failed", str(detail), agent_id=agent_id)
    res["status"] = "error"
    res["error_code"] = "BUDGET_SETTLEMENT_FAILED"
    res["error"] = f"budget_settlement_failed: {detail}"
    res["budget_status"] = "paused_budget"
    try:
        set_role_status_fn(agent_id, "paused_budget")
    except Exception as ssot_exc:
        audit_failure_fn("budget_ssot_pause_failed", str(ssot_exc), agent_id=agent_id)


def settle_confirmed_impl(
    res: Dict[str, Any],
    settle_res: Any,
    agent_id: str,
    *,
    mark_failed_fn: Callable[[Dict[str, Any], Any, str], None],
) -> bool:
    """N02-F02: only status=='settled' counts as settled."""
    status = (
        str((settle_res or {}).get("status") or "").strip().lower()
        if isinstance(settle_res, dict)
        else ""
    )
    if status == "settled":
        return True
    detail = (
        str(settle_res.get("reason") or settle_res.get("error") or status or settle_res)
        if isinstance(settle_res, dict)
        else str(settle_res or "")
    )
    mark_failed_fn(res, detail, agent_id)
    return False


async def dispatch_container_branch_impl(
    cd: Any,
    agent_id: str,
    agent_name: str,
    prompt: str,
    model: str,
    timeout: int,
    task_id: str,
) -> Optional[Dict[str, Any]]:
    """13-01: unified guarded path for all container profiles (hermes/odysseus/openclaw)."""
    provider = CONTAINER_BRANCHES.get(agent_id)
    if provider is None:
        return None
    call = {
        "hermes": cd.dispatch_to_hermes,
        "odysseus": cd.dispatch_to_odysseus,
        "openclaw": cd.dispatch_to_openclaw,
    }[agent_id.split("-")[0]]

    async def _execute(_reservation: Any) -> Dict[str, Any]:
        res = await call(agent_name, prompt, timeout)
        if res.get("status") in ("success", "blocked"):
            if res.get("status") == "success" and res.get("content"):
                res["content"] = cd._clean_dispatch_output(
                    res["content"],
                    session_id=task_id or agent_id,
                    is_local=(str(res.get("provider") or "").lower() == "local"),
                )
            return dict(cd._with_prompt_info(res, cd._resolve_prompt_ref(agent_id, task_id, model)))
        return dict(res)

    return await cd._guarded_dispatch(
        _execute,
        agent_id=agent_id,
        task_id=task_id,
        reason=f"llm_call:{agent_id}",
        model=provider,
        provider=provider,
    )
