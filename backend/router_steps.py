"""Schritte eines Modellaufrufs: Kandidaten, Trace, Antworttext, Beleg, Stream-Stuecke."""

from __future__ import annotations

import json
import logging
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from backend.router_failures import _audit_strict

logger = logging.getLogger("agent_router")



def _resolved_context_window(model: str, policy: Dict[str, Any]) -> int:
    """D11-06/MED: modell-dynamisches Kontextfenster aus der SSOT.

    ``guardian_limits.json`` liefert nur den Override für unbekannte/lokale
    Modelle. Bekannte Modellfamilien (128k/200k/1M) werden von
    ``resolve_model_context_window()`` aus ``backend/context_compactor.py``
    bestimmt — der 32k-Wert darf sie nicht kappen. Fällt die SSOT aus, bleibt
    der sichere 32k-Fallback, aber mit sichtbarem Fehler im Log.
    """
    try:
        from backend.context_compactor import resolve_model_context_window

        try:
            override = int(policy.get("max_context_tokens", 32000))
        except (TypeError, ValueError):
            override = 32000
        return int(resolve_model_context_window(model, configured_override=override))
    except Exception as exc:
        logger.error(
            "[AgentRouter] Kontextfenster-SSOT nicht verfügbar — sicherer 32k-Fallback: %s",
            exc,
        )
        return 32000


def _issue_execution_receipt(**kwargs: Any) -> None:
    """D05/M: kein LLM-Erfolg ohne Execution-Receipt-Ketteneintrag.

    Vorher wurde ein fehlgeschlagener Receipt-Schreibvorgang nur gewarnt und
    der Antworttext trotzdem zurückgegeben. Bei ``ARCHON_AUDIT_STRICT=1``
    (Default) wird der Aufruf jetzt hart abgebrochen; nur der explizite
    Opt-out (``=0``) lässt den Fehler sichtbar markiert passieren.
    """
    try:
        from backend.execution_receipt_ledger import execution_receipt_ledger
        execution_receipt_ledger.issue_receipt(**kwargs)
    except Exception as exc:
        logger.error("[AgentRouter] Audit-Logging (execution receipt) fehlgeschlagen: %s", exc)
        if _audit_strict():
            raise RuntimeError("audit_write_failed") from exc

# Gesetzt von Hintergrundarbeit, die nichts kosten darf: dann fallen alle
# bezahlten Kandidaten weg, auch die aus Ausweich- und Eskalationsketten.
FREE_ONLY: ContextVar[bool] = ContextVar("archon_llm_free_only", default=False)
_FREE_PROVIDERS = ("local", "ollama", "lmstudio", "lm_studio", "vllm")


def free_candidates(provider: str, models: list) -> list:
    """Ohne „nur gratis“ unverändert, sonst nur lokale und „:free“-Modelle."""
    if not FREE_ONLY.get() or str(provider or "").strip().lower() in _FREE_PROVIDERS:
        return models
    free = [m for m in models if str(m).endswith(":free")]
    if not free:
        raise RuntimeError("Kein Gratis-Modell verfügbar; ein bezahltes wird dafür nicht benutzt.")
    return free


OPENROUTER_FALLBACK_CHAIN = [
    "deepseek/deepseek-chat",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "openai/gpt-4o-mini"
]


@dataclass(frozen=True)
class _DispatchRequest:
    """Unveränderliche Angaben eines Aufrufs, die für jeden Fallback-Hop gelten."""

    messages: List[Dict]
    provider: str
    api_keys: Dict[str, str]
    agent_id: str
    role: str
    category: str
    flightlog_run_id: str


@dataclass(frozen=True)
class _ProviderHop:
    """Geprüfter und bereinigter Aufruf genau eines Kandidatenmodells."""

    model: str
    provider: str
    target_url: str
    headers: Dict[str, str]
    payload: Optional[Dict[str, Any]]
    is_local: bool
    session_id: str
    gate: Dict[str, Any]


def _inject_hop_trace(
    request_headers: Dict[str, str], label: str
) -> tuple[Dict[str, str], str, str]:
    """D16/H2: eigene Kind-Span je Provider-Hop; liefert Header, Trace- und Span-ID.

    C1: Die Kind-ID des tatsächlich gesendeten Dispatch-Spans wird festgehalten.
    Der with-Block stellt danach den Eltern-Span wieder her; ohne das Festhalten
    signierte der Audit den Eltern-Span.
    """
    trace_id = ""
    span_id = ""
    try:
        from backend.trace_context import child_span, current_trace_id, inject_headers

        with child_span() as (_ctid, child_span_id, _parent):
            request_headers = inject_headers(request_headers)
            span_id = str(child_span_id or "")
            trace_id = current_trace_id()
    except Exception as tr_exc:
        logger.warning("[%s] Trace-Injektion am Provider-Hop fehlgeschlagen: %s", label, tr_exc)
    return request_headers, trace_id, span_id


def _mirror_hop_to_trace(hop: _ProviderHop, agent_id: str, provider: str, label: str) -> None:
    """D13/HIGH: Flight-Event zusätzlich unter der Trace-ID spiegeln.

    Der Dispatcher (A4) liest current_trace_id(); der Router schreibt unter
    ``flightlog_run_id``.
    """
    try:
        from backend.flightlog_backtester import mirror_flight_event_to_trace

        mirror_flight_event_to_trace(
            run_id=hop.session_id, agent_id=agent_id,
            tool_name="llm_dispatch",
            args={"model": hop.model, "provider": provider,
                  "flightlog_run_id": hop.session_id},
            tool_ok=True, tokens_used=0,
        )
    except Exception as fm_exc:
        logger.debug("[%s] Flightlog-Trace-Mirror fehlgeschlagen: %s", label, fm_exc)


def _response_body_text(resp: Any) -> str:
    """Antworttext für die Breaker-Prüfung; ohne lesbaren Inhalt leer."""
    body = ""
    try:
        body = str(resp.text or "")
    except Exception:
        body = ""
    if not body:
        try:
            body = json.dumps(resp.json())
        except Exception:
            body = ""
    return body


def _extract_completion_text(data: Any, eff_provider: str, m_try: str) -> str:
    """Prüft die Antwortstruktur und liefert den nicht leeren Antworttext."""
    if not isinstance(data, dict):
        raise RuntimeError(f"Ungueltige LLM-Antwortstruktur von {eff_provider}/{m_try} (kein JSON-Objekt).")
    if eff_provider == "anthropic":
        blocks = data.get("content") or []
        if not isinstance(blocks, list) or not blocks:
            raise RuntimeError(f"Leere Anthropic-Antwort ohne content-Bloecke von {m_try}.")
        raw_text = "".join(
            b.get("text", "")
            for b in blocks
            if isinstance(b, dict) and b.get("type") == "text"
        )
    else:
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices:
            raise RuntimeError(f"Leere LLM-Antwort ohne choices von {eff_provider}/{m_try}.")
        msg_obj = choices[0].get("message") if isinstance(choices[0], dict) else None
        raw_text = msg_obj.get("content") if isinstance(msg_obj, dict) else None  # type: ignore[assignment]
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise RuntimeError(f"Leerer LLM-Antworttext von {eff_provider}/{m_try} (HTTP 200 ohne Inhalt).")
    return raw_text


def _record_stream_hop_status(
    hop: _ProviderHop, agent_id: str, provider: str, breaker: Any, breaker_key: str, status_code: int
) -> None:
    """Verbucht den HTTP-Status eines Stream-Hops beim Circuit-Breaker."""
    if status_code in (401, 403, 404):
        # C: Auth-/Routing-Fehler zaehlen weder als Success
        # noch als Failure (sonst wird ein downer Provider
        # durch 404-Fallbacks kuenstlich "gesund" gemeldet).
        logger.debug(
            "[AgentRouter Stream] Provider '%s' antwortete %s (kein Breaker-Event)",
            provider, status_code,
        )
    elif status_code >= 500 or status_code == 429:
        breaker.record_failure(breaker_key)
    else:
        # I3/H4a: Breaker-Success erst NACH der Payload-Validierung
        # (siehe Ende von _relay_stream_body).
        _mirror_hop_to_trace(hop, agent_id, provider, "AgentRouter Stream")


def _record_stream_exception(eff_provider: str) -> None:
    # B: der Half-Open-Probe muss bei Verbindungsfehlern als Failure
    # verbucht werden, sonst bleibt `probing=True` gesetzt und
    # allow() verweigert den Provider dauerhaft (gleiches Muster wie
    # im Non-Stream-Pfad bei client.post).
    try:
        from backend.provider_circuit_breaker import (
            normalize_provider_name,
            provider_breaker,
        )

        # D06-03: auch der Exception-Pfad zählt auf den effektiven Hop,
        # nicht auf den Eingangsprovider.
        provider_breaker.record_failure(normalize_provider_name(eff_provider))
    except Exception as _pb_err:
        logger.debug(f"[AgentRouter Stream] Breaker-Failure-Record fehlgeschlagen: {_pb_err}")


def _sse_piece(chunk: Dict[str, Any], eff_provider: str) -> str:
    """Textanteil eines SSE-Chunks; leer, wenn der Chunk keinen Text trägt."""
    if eff_provider == "anthropic":
        if chunk.get("type") == "content_block_delta":
            delta = chunk.get("delta", {})
            if delta.get("type") == "text_delta":
                return delta.get("text", "")
        return ""
    choices = chunk.get("choices") or []
    if not choices:
        return ""
    choice = choices[0] or {}
    delta = choice.get("delta") or {}
    return delta.get("content", "")


def _split_incomplete_tag(stream_buf: str) -> tuple[str, str]:
    """Hält ein unvollständiges [EMAIL_N] / [GESCHÜTZT...]-Tag am Pufferende zurück."""
    open_idx = stream_buf.rfind("[")
    if open_idx != -1 and "]" not in stream_buf[open_idx:] and (len(stream_buf) - open_idx) < 32:
        return stream_buf[:open_idx], stream_buf[open_idx:]
    return stream_buf, ""
