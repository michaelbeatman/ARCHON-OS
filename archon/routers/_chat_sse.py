"""SSE-Antworten des Chats und die Eingangspruefung davor."""

from __future__ import annotations

import asyncio
import json
from typing import Any, Dict, Optional

from fastapi import Request
from fastapi.responses import StreamingResponse

from archon.core.runtime import logger
from archon.routers._chat_store import _load_chat_quarantine


def _sse_event_payload(frame: Dict[str, Any], correlation_id: str = "") -> Dict[str, Any]:
    """D16-MED: jeder Frame traegt die Korrelation der Ursprungskette."""
    out = dict(frame or {})
    cid = str(correlation_id or "").strip()
    if not cid:
        try:
            from backend import trace_context as _tc

            cid = str(_tc.current_trace_id() or "")
        except Exception:
            cid = ""
    if cid:
        out["correlation_id"] = cid
    return out


async def _sse_frames(*frames: Dict[str, Any], ensure_ascii: bool = True):
    """Feste Folge von SSE-Frames, zum Beispiel für blockierte Eingaben."""
    for frame in frames:
        yield "data: " + json.dumps(_sse_event_payload(frame), ensure_ascii=ensure_ascii) + "\n\n"


def _sse_response(*frames: Dict[str, Any], ensure_ascii: bool = True) -> StreamingResponse:
    return StreamingResponse(_sse_frames(*frames, ensure_ascii=ensure_ascii), media_type="text/event-stream")


def _quarantine_response(agent_id: str) -> Optional[StreamingResponse]:
    """Quarantäne ist ein echter Sperrmechanismus, keine rein visuelle Pill."""
    try:
        if _load_chat_quarantine().get(agent_id):
            quarantined_msg = f"🛑 Agent '{agent_id}' ist in Quarantäne und nimmt keine Chats an."
            return _sse_response(
                {"type": "blocked", "reason": "agent_quarantined"},
                {"type": "chunk", "content": quarantined_msg},
                {"type": "done"},
            )
    except Exception as q_err:
        logger.warning("[Chat] Quarantäne-Prüfung fehlgeschlagen: %s", q_err)
    return None


async def _guard_chat_input(
    user_msg: str, session_id: str, agent_id: str, request: Optional[Request]
) -> Optional[StreamingResponse]:
    """Prüft die Eingabe; liefert eine Sperrantwort oder ``None`` bei Freigabe."""
    try:
        from backend.dual_llm_sanitizer import sanitize_external_input
        # I3/H2: Actor und IP NUR aus dem verifizierten Ingress-Request,
        # niemals aus dem gepruften Body (session_id ist nur die source_id).
        _client_ip = str(getattr(getattr(request, "client", None), "host", "") or "")
        # Der Klassifikator fragt ein Sprachmodell und darf den Event-Loop nicht anhalten.
        san = await asyncio.to_thread(
            sanitize_external_input,
            user_msg,
            source_id=session_id,
            source_type="chat",
            request=request,
            client_ip=_client_ip,
        )
        if not san.get("is_safe", True):
            blocked_msg = f"🛑 [PROMPT-INJECTION-GUARD]: Eingabe blockiert ({', '.join(san.get('detected_patterns') or ['suspicious_pattern'])})."
            return _sse_response({'type': 'chunk', 'content': blocked_msg}, {'type': 'done'})
        return None
    except Exception as san_exc:
        # F-038 (S-6.6 / S-4.7): Ein fehlgeschlagener Sanitizer darf NEVER
        # fail-open. Analog zu backend/event_mesh.py:299-321 wird die Eingabe
        # mit Status 'blocked' zurueckgewiesen: kein Dispatch, kein Rohtext im
        # Log, Audit-Eintrag und ERROR-Log. Vorher lief die ungepruefte Nachricht
        # hier still weiter (logger.debug + Fallthrough).
        logger.error("[Chat] Dual-LLM-Sanitizer fehlgeschlagen — Eingabe blockiert: %s", san_exc)
        return await _sanitizer_unavailable_response(san_exc, session_id, agent_id)


async def _sanitizer_unavailable_response(
    san_exc: Exception, session_id: str, agent_id: str
) -> StreamingResponse:
    """Fail-closed-Antwort samt Audit-Eintrag, wenn der Sanitizer ausfällt."""
    blocked_reason = "input_sanitizer_unavailable"
    _hint = ""
    try:
        from backend.privacy_router import get_privacy_config
        _pc = get_privacy_config()
        if _pc.get("zero_egress_strict") and "omniroute" in str(_pc.get("local_llm_url") or "").lower():
            blocked_reason = "zero_egress_local_llm_misconfigured"
            _hint = (
                " Zero-Egress Strict ist aktiv, aber local_llm_url zeigt auf OmniRoute (INTERNAL_GATEWAY). "
                "Bitte in Einstellungen -> Datenschutz entweder Zero-Egress Strict deaktivieren oder einen lokalen Ollama/LM-Studio-Host eintragen."
            )
    except Exception:
        pass
    try:
        from backend.audit_log import chained_audit_log
        await asyncio.to_thread(
            chained_audit_log.record_event,
            "chat_input",
            "input_blocked",
            agent_id,
            {
                "session_id": session_id,
                "status": "blocked",
                "reason": blocked_reason,
                "error": str(san_exc)[:200],
            },
        )
    except Exception as audit_exc:
        # Audit-Fehler darf die fail-closed-Entscheidung nicht aufheben.
        logger.error("[Chat] Audit-Eintrag fuer blockierte Eingabe fehlgeschlagen: %s", audit_exc)

    blocked_msg = (
        f"🛑 [PROMPT-INJECTION-GUARD]: Eingabe blockiert ({blocked_reason}).{_hint}"
        if _hint
        else (
            "🛑 [PROMPT-INJECTION-GUARD]: Eingabe blockiert — "
            "Eingabeprüfung nicht verfügbar (input_sanitizer_unavailable). "
            "Bitte später erneut versuchen."
        )
    )
    return _sse_response(
        {'type': 'blocked', 'reason': blocked_reason, 'status': 'blocked'},
        {'type': 'chunk', 'content': blocked_msg},
        {'type': 'done'},
    )


def _compaction_frame(result: Dict[str, Any]) -> Dict[str, Any]:
    """M99: sichtbarer Marker bei automatischer Verdichtung im Live-Stream."""
    return {
        'type': 'compaction_marker',
        'marker': result.get('compaction_marker', ''),
        'original_tokens': result.get('original_tokens', 0),
        'compacted_tokens': result.get('compacted_tokens', 0),
        'saved_tokens': result.get('saved_tokens', 0),
        'saved_pct': result.get('saved_pct', 0.0),
        'compacted_messages': result.get('compacted_messages', 0),
        'kept_recent': result.get('kept_recent', 0),
        'model': result.get('model'),
        'max_context_tokens': result.get('max_context_tokens'),
    }
