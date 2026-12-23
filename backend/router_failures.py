"""Fehlerbild einer Modellantwort: leere Antworten, stille Fehler, Budget, Wartezeiten."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import random
import time
from typing import Any, Dict, List, Optional

logger = logging.getLogger("agent_router")



def _audit_strict() -> bool:
    """D05/M: Schreibfehler im GoBD-Nachweis sind default fail-closed."""
    return str(os.environ.get("ARCHON_AUDIT_STRICT", "1") or "1").strip().lower() not in {
        "0", "false", "no", "off",
    }


def _provider_payload_has_content(body_text: Any) -> bool:
    """I3/H4a: echte LLM-Nutzlast — kein HTTP-200-Erfolg ohne Inhalt."""
    if not isinstance(body_text, str) or not body_text.strip():
        return False
    try:
        data = json.loads(body_text)
    except (TypeError, ValueError):
        return False
    if not isinstance(data, dict):
        return False
    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        first = choices[0] if isinstance(choices[0], dict) else {}
        msg = m if isinstance(m := first.get("message"), dict) else {}
        if msg.get("content") or first.get("text") or first.get("content"):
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


def _classify_router_provider_hop(status_code: Any, body_text: Any) -> tuple[str, str]:
    """I3/H4a: Breaker-Klasse + sichtbarer Grund, ohne Seiteneffekt."""
    try:
        code = int(status_code)
    except (TypeError, ValueError):
        code = 0
    if code in (401, 403, 404):
        return "neutral", ""
    if 200 <= code < 300:
        if _provider_payload_has_content(body_text):
            return "success", ""
        return "failure", "EMPTY_LLM_RESPONSE"
    if code >= 500 or code == 429:
        return "failure", "PROVIDER_UNAVAILABLE"
    return "failure", "PROVIDER_HTTP_ERROR"


def _record_router_provider_hop(
    breaker: Any, provider_id: str, status_code: Any, body_text: Any = ""
) -> tuple[str, str]:
    """I3/H4a: einziger Chokepoint fuer Router-Breaker-Updates.

    Vorher wurde bei jeder 2xx sofort ``record_success`` gerufen — noch bevor
    ``resp.json()`` und der Antworttext geprueft wurden. Ein leerer Provider-
    Hop machte den Breaker damit kuenstlich gesund. Jetzt gilt dieselbe
    Reihenfolge wie in ``core_dispatcher._record_provider_hop``: Klassifikation
    anhand der validierten Nutzlast, dann Breaker-Event.
    """
    outcome, reason = _classify_router_provider_hop(status_code, body_text)
    if outcome == "failure":
        breaker.record_failure(provider_id)
    elif outcome == "success":
        breaker.record_success(provider_id)
    return outcome, reason


async def _router_provider_backoff(status_code: int = 0, headers: Optional[Dict[str, str]] = None) -> None:
    """H1: Jitter-Backoff nach fehlgeschlagenem Provider-Hop im Agent-Router."""
    delay = 0.2
    if status_code == 429:
        try:
            delay = max(delay, float(dict(headers or {}).get("Retry-After", "0")))
        except (TypeError, ValueError):
            pass
    await asyncio.sleep(min(3.0, delay) * (0.75 + random.random() * 0.5))


class BudgetExceededError(RuntimeError):
    """Wird geworfen, wenn das Tagesbudget zu 100% ausgeschöpft ist und kein Override aktiv ist."""


class SilentFailureBlockedError(BudgetExceededError):
    """Agent E: Flightlog-Flags -> status=blocked, needs_human, kein Erfolg."""

    def __init__(self, run_id: str, flags: List[str]):
        self.status = "blocked"
        self.needs_human = True
        self.failure_reason = "SILENT_FAILURE"
        self.run_id = run_id
        self.flags = list(flags or [])
        super().__init__(
            f"[SILENT_FAILURE] run={run_id} flags={','.join(self.flags)} — HITL erforderlich"
        )


def _audit_silent_failure(run_id: str, flags: List[str]) -> None:
    msg = f"SILENT_FAILURE im Agent-Router: run={run_id} flags={','.join(flags)}"
    logger.error("[AgentRouter] %s", msg)
    errors: List[str] = []
    try:
        from archon.core.mission_control import mc_append_audit_sqlite
        mc_append_audit_sqlite("agent_router", msg, run_id or "_system")
    except Exception as exc:
        errors.append(f"audit: {exc}")
        logger.error("[AgentRouter] Silent-Failure-Audit fehlgeschlagen: %s", exc)
    try:
        from archon.core.runtime import broadcast_event
        broadcast_event("hitl_required", {
            "run_id": run_id, "status": "blocked",
            "failure_reason": "SILENT_FAILURE", "flags": list(flags or []),
        })
    except Exception as exc:
        errors.append(f"broadcast: {exc}")
        logger.error("[AgentRouter] Silent-Failure-HITL-Broadcast fehlgeschlagen: %s", exc)
    # D07/MED: ein als HITL markierter Fehler darf nicht revisionslos oder
    # unsichtbar versanden — kein DEBUG, kein pass.
    if errors:
        raise RuntimeError(
            "SILENT_FAILURE-Eskalation unvollstaendig: " + "; ".join(errors)
        )


def _detect_chat_silent_failure(run_id: str, final_output: str) -> List[str]:
    """Agent E: detect_silent_failures() im Chat-/Stream-Abschluss."""
    if not run_id:
        return []
    try:
        from backend.flightlog_backtester import detect_silent_failures
        report = detect_silent_failures(
            run_id, final_status="success", final_output=str(final_output or "")
        )
        flags = [str(x) for x in (report.get("flags") or [])]
        # D12: der Tool-Chokepoint schreibt unter der aktiven Trace-ID, der
        # Chat-Konsument fragte bisher nur die Router-TID ab -> 0 Events,
        # Silent-Failure-Guard wirkungslos. Zweiten Namespace mitpruefen.
        if not flags:
            try:
                from backend.trace_context import current_trace_id
                trace_run = str(current_trace_id() or "").strip()
                if trace_run and trace_run != run_id:
                    alt = detect_silent_failures(
                        trace_run, final_status="success", final_output=str(final_output or "")
                    )
                    flags = [str(x) for x in (alt.get("flags") or [])]
            except Exception as alt_exc:
                logger.debug("[AgentRouter] Trace-ID-Flightlog-Fallback nicht verfuegbar: %s", alt_exc)
        if flags:
            _audit_silent_failure(run_id, flags)
        return flags
    except Exception as exc:
        # Fail-closed: Detektor nicht auswertbar -> kein Erfolg quittieren.
        logger.error("[AgentRouter] Silent-Failure-Detektor nicht verfuegbar: %s", exc)
        flags = ["detector_unavailable"]
        _audit_silent_failure(run_id, flags)
        return flags


async def _backoff_within_deadline(
    chain_deadline: float, status_code: int, headers: Any, exhausted_message: str
) -> None:
    """D07: Backoff darf die Ketten-Deadline nicht sprengen."""
    _backoff_budget = chain_deadline - time.monotonic()
    if _backoff_budget <= 0:
        raise TimeoutError(exhausted_message)
    try:
        await asyncio.wait_for(
            _router_provider_backoff(status_code, dict(headers)),
            timeout=min(_backoff_budget, 10.0),
        )
    except asyncio.TimeoutError:
        raise TimeoutError("FALLBACK_CHAIN_DEADLINE: Backoff nicht innerhalb der Kette möglich")
