"""D5-Cluster 2: Reine Output-/Parsing- und Modell-Fallback-Helfer.

Ausgelagert aus ``core_dispatcher.py`` (INVARIANTS §3):
- ``clean_think_tags``
- ``parse_omniroute_response``
- ``_extract_tokens_usage``
- ``_OMNIROUTE_OPENROUTER_FALLBACK_MAP``
- ``_resolve_openrouter_fallback_model``

Keine mutable Globals in diesem Cluster; alle Symbole werden auf
``core_dispatcher.py`` als ``X as X`` re-exportiert, sodass bestehende
Monkeypatch-Ziele unveraendert greifen.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Tuple

from backend.llm_kernel import AUTO_MODEL_MAP

logger = logging.getLogger("core_dispatcher")

_OMNIROUTE_OPENROUTER_FALLBACK_MAP: Dict[str, str] = {
    **AUTO_MODEL_MAP,
    "omniroute/best-coding": "deepseek/deepseek-chat",
    "omniroute/best-reasoning": "deepseek/deepseek-r1",
    "omniroute/best-vision": "nvidia/nemotron-3.5-super-vl:free",
    "omniroute/best-fast": "openai/gpt-4o-mini",
    "omniroute/best-free": "google/gemma-4-31b-it:free",
    "omniroute/free-forever": "google/gemma-4-31b-it:free",
    "omniroute/deepseek-coder": "deepseek/deepseek-chat",
}


def clean_think_tags(text: str) -> str:
    """
    Entfernt sauber alle <think>...</think> Abschnitte (sowohl geschlossene als auch offene/abgeschnittene).
    """
    if not text:
        return ""
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.DOTALL)
    cleaned = re.sub(r"<think>[\s\S]*$", "", cleaned, flags=re.DOTALL)
    return cleaned.strip()


def parse_omniroute_response(resp_text: Any) -> str:
    """
    Parst Antworten von OpenAI-kompatiblen APIs (Groq, OmniRoute).

    D12: Eine leere/ungueltige Antwort ist ein FEHLER, keine leere Erfolgs-
    antwort. Der Parser wirft ``RuntimeError``; die Provider-Hops muessen das
    mit ``error_code=EMPTY_OR_INVALID_RESPONSE`` eskalieren.
    """
    if not resp_text:
        raise RuntimeError("EMPTY_OR_INVALID_RESPONSE: leere Provider-Antwort")
    try:
        data = json.loads(resp_text) if isinstance(resp_text, str) else resp_text
        if isinstance(data, dict):
            if "choices" in data and len(data["choices"]) > 0:
                choice = data["choices"][0]
                msg = choice.get("message", {})
                content = msg.get("content") or choice.get("text") or ""
                if content:
                    return clean_think_tags(str(content))
            if "content" in data and data["content"]:
                return clean_think_tags(str(data["content"]))
    except Exception as exc:
        logger.debug(f"[Dispatcher] JSON-Antwort-Extraktion fehlgeschlagen: {exc}")

    # Server-Sent Events Parsing (data: {...})
    collected_content = []
    if isinstance(resp_text, str):
        for line in resp_text.splitlines():
            line = line.strip()
            if line.startswith("data: ") and line != "data: [DONE]":
                json_str = line[6:].strip()
                try:
                    chunk = json.loads(json_str)
                    choices = chunk.get("choices", [])
                    if choices:
                        delta = choices[0].get("delta", {})
                        content_piece = delta.get("content", "")
                        if content_piece:
                            collected_content.append(content_piece)
                except Exception as sse_exc:
                    logger.debug("[Dispatcher] SSE-Chunk nicht parsbar: %s", sse_exc)
                    continue

    if collected_content:
        return clean_think_tags("".join(collected_content))

    raise RuntimeError("EMPTY_OR_INVALID_RESPONSE: keine Nutzlast in Provider-Antwort")


def _extract_tokens_usage(resp_text: Any, prompt_str: str, reply_str: str) -> Tuple[int, int]:
    usage = extract_usage_with_cache(resp_text, prompt_str, reply_str)
    return usage["input_tokens"], usage["output_tokens"]


def extract_usage_with_cache(resp_text: Any, prompt_str: str, reply_str: str) -> Dict[str, Any]:
    """Block 1A (Cache-Meter): Extrahiert Input/Output + Prompt-Cache-Tokens
    (Anthropic `cache_read_input_tokens` / `cache_creation_input_tokens` sowie
    OpenAI/OpenRouter `prompt_tokens_details.cached_tokens`)."""
    inp = max(50, len(prompt_str.split()) * 2)
    out = max(20, len(reply_str.split()) * 2)
    cache_read = 0
    cache_create = 0
    try:
        d = json.loads(resp_text) if isinstance(resp_text, str) else resp_text
        if isinstance(d, dict):
            u = d.get("usage", {})
            if isinstance(u, dict):
                inp = int(u.get("prompt_tokens") or u.get("input_tokens") or inp)
                out = int(u.get("completion_tokens") or u.get("output_tokens") or out)
                cache_read = int(u.get("cache_read_input_tokens") or 0)
                cache_create = int(u.get("cache_creation_input_tokens") or 0)
                details = u.get("prompt_tokens_details")
                if isinstance(details, dict) and not cache_read:
                    cache_read = int(details.get("cached_tokens") or 0)
    except (ValueError, TypeError, AttributeError) as exc:
        logger.debug(f"[Dispatcher] Token-Usage-Parsing fehlgeschlagen, nutze Schaetzung: {exc}")
    denom = max(1, int(inp) + int(cache_read))
    hit_ratio = round(int(cache_read) / denom, 4) if cache_read > 0 else 0.0
    return {
        "input_tokens": int(inp),
        "output_tokens": int(out),
        "cache_read_tokens": int(cache_read),
        "cache_creation_tokens": int(cache_create),
        "cache_hit_ratio": hit_ratio,
    }


_CACHE_BREAKER_PATTERNS = (
    ("iso_timestamp", re.compile(r"\b20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}")),
    ("uuid", re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.IGNORECASE)),
    ("volatile_clock", re.compile(r"(?:current\s+time|aktuelle\s+uhrzeit)\s*[:=]\s*\d{1,2}:\d{2}", re.IGNORECASE)),
)


def detect_cache_breakers(static_system_prompt: str) -> List[str]:
    """Block 1A (Cache-Hygiene): Erkennt volatile Zeitstempel/UUIDs im statischen System-Prompt,
    die Prompt-Caching bei jedem Turn ungültig machen würden."""
    text = str(static_system_prompt or "")
    if not text:
        return []
    hits: List[str] = []
    for name, pat in _CACHE_BREAKER_PATTERNS:
        if pat.search(text):
            hits.append(name)
    return hits


def strip_openrouter_prefix(model: str) -> str:
    """Entfernt ein fuehrendes ``openrouter/`` nur wenn danach Anbieter/Modell folgt.

    ``openrouter/mistralai/mistral-5-flash`` -> ``mistralai/mistral-5-flash``.
    ``openrouter/auto`` bleibt unveraendert.
    """
    raw = (model or "").strip()
    if raw.lower().startswith("openrouter/"):
        rest = raw.split("/", 1)[1].strip()
        if "/" in rest:
            return rest
    return raw


def _resolve_openrouter_fallback_model(model: str) -> str:
    """Normalizes OmniRoute/auto model aliases to direct OpenRouter model IDs."""
    raw = (model or "").strip()
    low = raw.lower()
    if low in _OMNIROUTE_OPENROUTER_FALLBACK_MAP:
        return _OMNIROUTE_OPENROUTER_FALLBACK_MAP[low]
    if low.startswith("omniroute/"):
        stripped = raw.split("/", 1)[1].strip()
        if f"auto/{stripped}" in _OMNIROUTE_OPENROUTER_FALLBACK_MAP:
            return _OMNIROUTE_OPENROUTER_FALLBACK_MAP[f"auto/{stripped}"]
        if "/" in stripped:
            return stripped
        return "deepseek/deepseek-chat"
    if low.startswith("auto/") or raw in ("", "free-forever"):
        return "deepseek/deepseek-chat"
    return strip_openrouter_prefix(raw)
