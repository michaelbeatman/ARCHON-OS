"""Pure dependency-injected silent-failure guards, async audit logging & provider hop helpers."""
from __future__ import annotations

import asyncio
import json
import logging
import random
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.core.dispatch_silent_guards")

SILENT_FAILURE_FLAG_PREFIXES = ("tool_loop", "token_spike", "effort_collapse")


async def audit_log_async_impl(
    audit_write_lock: Any,
    log_dispatch_fn: Callable[..., Any],
    **kwargs: Any,
) -> Optional[Dict[str, Any]]:
    """Lagert den signierten LLM-Dispatch-Audit-Eintrag fail-closed in einen Thread aus."""
    def _write() -> Optional[Dict[str, Any]]:
        with audit_write_lock:
            res = log_dispatch_fn(**kwargs)
            return res if isinstance(res, dict) else None

    try:
        return await asyncio.to_thread(_write)
    except Exception as exc:
        logger.error("[Dispatcher] Audit-Schreibpfad fehlgeschlagen (fail-closed): %s", exc)
        raise RuntimeError(f"audit_write_failed: {exc}") from exc


async def block_on_detector_unavailable_impl(
    res: Dict[str, Any],
    *,
    agent_id: str,
    task_id: str,
    run_id: str,
    reason: str,
    audit_write_lock: Any,
    record_event_fn: Callable[..., Any],
) -> Dict[str, Any]:
    """D12/106: Ein nicht auswertbarer Silent-Failure-Detektor blockiert fail-closed."""
    logger.error(
        "[Dispatcher] Silent-Failure-Detektor nicht verfügbar (run=%s, agent=%s): %s",
        run_id,
        agent_id,
        reason,
    )
    res["status"] = "blocked"
    res["needs_human"] = True
    res["cache_blocked"] = True
    res["error_code"] = "SILENT_FAILURE_DETECTOR_UNAVAILABLE"
    res["silent_failure_detector_error"] = reason
    res["content"] = (
        "🛑 [SILENT-FAILURE-DETECTOR-UNAVAILABLE]: Silent-Failure-Prüfung nicht "
        "möglich — Erfolgsmeldung unterdrückt, HITL-Prüfung erforderlich."
    )

    def _write_audit() -> None:
        try:
            with audit_write_lock:
                record_event_fn(
                    category="silent_failure",
                    action="dispatch_blocked_detector_unavailable",
                    agent_id=agent_id or "system",
                    payload={
                        "run_id": run_id,
                        "task_id": task_id,
                        "reason": reason,
                        "status": "blocked",
                        "error_code": res["error_code"],
                    },
                )
        except Exception as audit_exc:
            logger.error("[Dispatcher] Silent-Failure-Detector-Audit fehlgeschlagen: %s", audit_exc)
            raise RuntimeError("audit_write_failed") from audit_exc

    await asyncio.to_thread(_write_audit)
    return res


async def guard_silent_failures_impl(
    res: Dict[str, Any],
    agent_id: str,
    task_id: str,
    *,
    audit_write_lock: Any,
    resolve_run_ids_fn: Callable[[str], List[str]],
    load_detector_fn: Callable[[], Callable[..., Dict[str, Any]]],
    record_event_fn: Callable[..., Any],
) -> Dict[str, Any]:
    """D12: Prueft Trajectory- und Trace-Flightlog auf stille Tool-/Token-Anomalien."""
    if not isinstance(res, dict) or res.get("status") != "success":
        return res
    run_ids = resolve_run_ids_fn(task_id)
    if not run_ids:
        return res

    try:
        detect_silent_failures = load_detector_fn()
    except Exception as flight_exc:
        return await block_on_detector_unavailable_impl(
            res,
            agent_id=agent_id,
            task_id=task_id,
            run_id=run_ids[0],
            reason=f"import failed: {flight_exc}",
            audit_write_lock=audit_write_lock,
            record_event_fn=record_event_fn,
        )

    finding: Dict[str, Any] = {}
    run_id = run_ids[0]
    call_errors: List[str] = []
    for rid in run_ids:
        try:
            candidate = await asyncio.to_thread(
                detect_silent_failures,
                rid,
                res.get("status", "success"),
                str(res.get("content") or ""),
            )
        except Exception as flight_exc:
            logger.error("[Dispatcher] Silent-Failure-Detektor fuer %s fehlgeschlagen: %s", rid, flight_exc)
            call_errors.append(f"{rid}: {flight_exc}")
            continue
        if not finding or candidate.get("flags"):
            finding = candidate
            run_id = rid
        if candidate.get("flags"):
            break
    if call_errors:
        return await block_on_detector_unavailable_impl(
            res,
            agent_id=agent_id,
            task_id=task_id,
            run_id=run_id,
            reason="; ".join(call_errors),
            audit_write_lock=audit_write_lock,
            record_event_fn=record_event_fn,
        )
    if not finding:
        return res

    flags = [str(f) for f in (finding.get("flags") or [])]
    hits = [f for f in flags if any(f.startswith(p) for p in SILENT_FAILURE_FLAG_PREFIXES)]
    if not hits and not finding.get("silent_failure"):
        return res

    status = (
        "needs_human"
        if any(f.startswith("effort_collapse") or f.startswith("hidden_tool_errors") for f in flags)
        else "blocked"
    )
    logger.error(
        "[Dispatcher] Silent-Failure-Guard: run=%s agent=%s flags=%s -> %s",
        run_id,
        agent_id,
        flags,
        status,
    )
    res["status"] = status
    res["needs_human"] = status == "needs_human"
    res["cache_blocked"] = True
    res["error_code"] = "SILENT_FAILURE_DETECTED"
    res["silent_failure_flags"] = flags
    res["silent_failure_run_id"] = run_id
    res["content"] = (
        f"🛑 [SILENT-FAILURE-BLOCK]: {', '.join(flags)} — "
        "Erfolgsmeldung unterdrueckt, HITL-Pruefung erforderlich."
    )

    def _write_audit() -> None:
        try:
            with audit_write_lock:
                record_event_fn(
                    category="silent_failure",
                    action="dispatch_blocked_by_silent_failure",
                    agent_id=agent_id or "system",
                    payload={
                        "run_id": run_id,
                        "task_id": task_id,
                        "flags": flags,
                        "status": status,
                        "event_count": finding.get("event_count"),
                        "total_tokens": finding.get("total_tokens"),
                    },
                )
        except Exception as audit_exc:
            logger.error("[Dispatcher] Silent-Failure-Audit fehlgeschlagen: %s", audit_exc)
            raise RuntimeError("audit_write_failed") from audit_exc

    await asyncio.to_thread(_write_audit)
    return res


async def provider_backoff_impl(response: Any = None, *, provider: str = "") -> None:
    """H1/06-06: Backoff nach 429/503 — respektiert Retry-After bis 60 s."""
    delay = 0.2
    retry_after: Optional[float] = None
    if response is not None:
        try:
            if int(getattr(response, "status_code", 0)) in (429, 503):
                raw = (getattr(response, "headers", None) or {}).get("Retry-After", "")
                if raw not in (None, ""):
                    retry_after = min(60.0, max(0.0, float(raw)))
                    delay = max(delay, retry_after)
        except (TypeError, ValueError):
            pass
    if retry_after is None:
        delay = min(3.0, delay)
        await asyncio.sleep(delay * (0.75 + random.random() * 0.5))
        return
    logger.warning(
        "[Dispatcher] Retry-After von %s respektiert: %.2fs (Provider=%s)",
        provider,
        delay,
        provider,
    )
    await asyncio.sleep(delay + random.random() * 0.25)


def provider_payload_has_content(body: Any) -> bool:
    """N06-F02: prueft, ob eine HTTP-2xx-LLM-Antwort echte Nutzlast enthaelt."""
    if body is None or body == "":
        return False
    data: Any = body
    if isinstance(body, (str, bytes, bytearray)):
        try:
            data = json.loads(body)
        except Exception:
            text = body.decode("utf-8", "replace") if isinstance(body, (bytes, bytearray)) else body
            for line in str(text).splitlines():
                s = line.strip()
                if not s.startswith("data:"):
                    continue
                frame = s.split(":", 1)[1].strip()
                if not frame or frame == "[DONE]":
                    continue
                try:
                    obj = json.loads(frame)
                except Exception:
                    return False
                if provider_payload_has_content(obj):
                    return True
            return False
    if isinstance(data, list):
        data = {"content": data}
    if not isinstance(data, dict):
        return False
    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        first_raw = choices[0]
        first: Dict[str, Any] = first_raw if isinstance(first_raw, dict) else {}
        msg_raw = first.get("message")
        msg: Dict[str, Any] = msg_raw if isinstance(msg_raw, dict) else {}
        delta_raw = first.get("delta")
        delta: Dict[str, Any] = delta_raw if isinstance(delta_raw, dict) else {}
        if msg.get("content") or first.get("text") or first.get("content") or delta.get("content"):
            return True
    blocks = data.get("content")
    if isinstance(blocks, list):
        if any(isinstance(b, dict) and b.get("text") for b in blocks):
            return True
    elif isinstance(blocks, str) and blocks.strip():
        return True
    for key in ("output", "result"):
        if isinstance(data.get(key), str) and data[key].strip():
            return True
    return False


def classify_provider_hop(status_code: Any, body_text: Any) -> Tuple[str, str]:
    """N06-F02: ordnet HTTP-Status + Body einer Breaker-Klasse zu."""
    try:
        code = int(status_code)
    except (TypeError, ValueError):
        code = 0
    if code in (401, 403, 404):
        return "neutral", ""
    if 200 <= code < 300:
        if provider_payload_has_content(body_text):
            return "success", ""
        return "failure", "EMPTY_LLM_RESPONSE"
    if code >= 500 or code == 429:
        return "failure", "PROVIDER_UNAVAILABLE"
    return "failure", "PROVIDER_HTTP_ERROR"


def record_provider_hop(
    breaker: Any,
    provider_id: str,
    status_code: Any,
    body_text: Any,
) -> Tuple[str, str]:
    """Einziger Chokepoint fuer Provider-Breaker-Updates im Dispatcher."""
    outcome, reason = classify_provider_hop(status_code, body_text)
    if outcome == "failure":
        breaker.record_failure(provider_id)
    elif outcome == "success":
        breaker.record_success(provider_id)
    return outcome, reason
