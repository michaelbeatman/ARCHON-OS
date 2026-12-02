"""Truncation-Guard fuer LLM-Antworten (Audit 12-01).

Provider melden das Ende einer Completion ueber unterschiedliche Felder:
OpenAI/OmniRoute ``choices[0].finish_reason``, Anthropic ``stop_reason``,
Ollama ``done_reason``. Wird ein Abbruchgrund wie ``length`` nicht
ausgewertet, sieht eine abgeschnittene Antwort wie ein sauberer Abschluss aus.

Dieses Modul ist absichtlich klein und seiteneffektfrei (ausser dem
WARNING-Log): es normalisiert den Abbruchgrund und liefert einen fertigen
Marker, den der Router in sein Metadaten-Objekt uebernehmen kann, ohne dass
sich bestehende Return-Typ-Vertraege (``str``) aendern.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

logger = logging.getLogger("llm_finish_guard")

# Gruende, bei denen die Antwort nachweislich unvollstaendig ist.
TRUNCATION_REASONS = frozenset({"length", "max_tokens", "token_limit", "content_filter"})

# Reihenfolge der Provider-Felder; das erste vorhandene Feld gewinnt.
_REASON_PATHS: tuple[tuple[str | int, ...], ...] = (
    ("choices", 0, "finish_reason"),  # OpenAI / OmniRoute
    ("stop_reason",),  # Anthropic
    ("done_reason",),  # Ollama
    ("message", "stop_reason"),  # Anthropic (Message-Objekt)
)


def _pick(node: Any, path: tuple[Any, ...]) -> Any:
    cur = node
    for key in path:
        if isinstance(key, int):
            if not isinstance(cur, list) or len(cur) <= key:
                return None
            cur = cur[key]
        elif isinstance(cur, dict):
            cur = cur.get(key)
        else:
            return None
    return cur


def extract_finish_reason(payload: Any) -> str:
    """Normalisierter Abbruchgrund (lowercase) oder "" wenn keiner vorhanden ist."""
    if isinstance(payload, str):
        # Manche Provider liefern das Feld als JSON-String — bewusst nicht raten.
        return ""
    if not isinstance(payload, dict):
        return ""
    for path in _REASON_PATHS:
        value = _pick(payload, path)
        if isinstance(value, str) and value.strip():
            return value.strip().lower()
    return ""


def is_truncated_reason(reason: str) -> bool:
    """True, wenn der normalisierte Grund eine unvollstaendige Antwort bedeutet."""
    return str(reason or "").strip().lower() in TRUNCATION_REASONS


def truncation_marker(finish_reason: str) -> str:
    """Kurzer, gut sichtbarer Textmarker fuer Logs/Metadaten."""
    return f"[TRUNCATED: finish_reason={finish_reason or 'unknown'}]"


def inspect_llm_completion(payload: Any, text: str) -> Dict[str, Any]:
    """Prueft eine Completion auf Abbruch und liefert Metadaten plus Warnung."""
    reason = extract_finish_reason(payload)
    text_len = len(text) if isinstance(text, str) else 0
    truncated = is_truncated_reason(reason)
    warning: Optional[str] = None
    if truncated:
        warning = (
            f"LLM-Antwort abgeschnitten (finish_reason={reason}, "
            f"text_len={text_len}) — Ergebnis ist unvollstaendig"
        )
        logger.warning("[TruncationGuard] %s", warning)
    return {"finish_reason": reason, "truncated": truncated, "warning": warning}
