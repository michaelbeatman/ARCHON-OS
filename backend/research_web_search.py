# -*- coding: utf-8 -*-
"""Zusaetzliche Suchwege fuer die Recherche-Engine (Pilot Paket 3).

- ``openrouter_web``: Websuche ueber den vorhandenen OpenRouter-Schluessel. Genau
  eine Suche pro Aufruf, feste Such-Engine, Kosten kommen aus der Antwort.
- ``wikipedia_with_fallback``: kuerzt lange Suchbegriffe schrittweise, weil
  Wikipedia nur Artikel findet, in denen ALLE Woerter vorkommen.
- ``youtube_hook_examples``: Titel gut laufender Videos zum Thema als Anregung
  fuer Einstiege. Nutzt den Parser des YouTube-Radars. Niemals Tatsachenquelle.

Jeder Ausfall landet als lesbare Warnung in ``meter["warnings"]``.
"""
from __future__ import annotations

import logging
import os
import re
import urllib.parse
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger("archon.research_web_search")

OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"
WEB_SEARCH_MODEL = "mistralai/mistral-5-flash"
WEB_SEARCH_ENGINE = "exa"
YOUTUBE_RESULTS_URL = "https://www.youtube.com/results"
MAX_WIKI_ATTEMPTS = 4

_STOPWORDS = frozenset(
    "aber alle als am an auf aus bei beim bis das dem den der des die durch ein eine einem einen "
    "einer eines er es fuer für hat im in ins ist kann man mit nach nicht oder ohne sich sie sind so "
    "ueber über um und unter vom von vor war warum was welche wenn wer werden wie wieso wir wird wo "
    "wofuer wofür woher zu zum zur".split()
)


def _new_warning(meter: Optional[Dict[str, Any]], text: str) -> None:
    logger.warning("[ResearchWebSearch] %s", text)
    if meter is not None:
        warnings = meter.setdefault("warnings", [])
        if text not in warnings:
            warnings.append(text)


def query_variants(query: str) -> List[str]:
    """Liefert den Suchbegriff und immer kuerzere Fassungen, ohne Dubletten."""
    original = " ".join(str(query or "").split())
    words = [w for w in re.findall(r"[\wÄÖÜäöüß-]+", original) if w.lower() not in _STOPWORDS]
    nouns = [w for w in words if w[:1].isupper()]
    core = nouns if len(nouns) >= 2 else words
    out: List[str] = []
    for cand in (original, " ".join(words), " ".join(core), " ".join(core[:2])):
        if cand and cand not in out:
            out.append(cand)
    return out[:MAX_WIKI_ATTEMPTS]


def wikipedia_with_fallback(
    search: Callable[..., List[Dict[str, Any]]],
    query: str,
    max_results: int,
    meter: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Fragt die deutsche Wikipedia mit immer kuerzeren Begriffen, zuletzt die englische."""
    variants = query_variants(query)
    for variant in variants:
        hits = search(variant, lang="de", max_results=max_results)
        if hits:
            if variant != variants[0]:
                logger.info("[ResearchWebSearch] Wikipedia-Suche gekuerzt auf '%s'", variant)
            return hits
    hits = search(query, lang="en", max_results=max_results)
    if not hits:
        _new_warning(meter, "Wikipedia lieferte keine Treffer.")
    return hits


def _cloud_allowed(text: str) -> bool:
    from backend.data_classifier import DataClassifier

    return DataClassifier.classify(text).get("cloud_llm_allowed") is True


def drop_blocked_sentences(
    sources: List[Dict[str, Any]],
    meter: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Entfernt Saetze, die die Datenschutzpruefung spaeter sperren wuerde.

    Ein einziger Satz wie "Fettgehalt: 54 g" (sieht aus wie eine Gehaltsangabe)
    wuerde sonst den ganzen Lauf anhalten. Die Pruefung selbst bleibt unveraendert.
    """
    kept: List[Dict[str, Any]] = []
    removed = 0
    for source in sources:
        title, snippet = str(source.get("title") or ""), str(source.get("snippet") or "")
        if not _cloud_allowed(title):
            removed += 1
            continue
        if not _cloud_allowed(snippet):
            sentences = re.split(r"(?<=[.!?])\s+|\n+", snippet)
            clean = [s for s in sentences if _cloud_allowed(s)]
            removed += len(sentences) - len(clean)
            source["snippet"] = " ".join(clean)
            if not source["snippet"].strip() or not _cloud_allowed(source["snippet"]):
                continue
        kept.append(source)
    if removed:
        _new_warning(meter, f"{removed} Textstellen aus Webquellen entfernt (Datenschutzpruefung).")
    return kept


def _openrouter_key() -> str:
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if key:
        return key
    try:
        from archon.core.dispatch_ports_leaf import llm_collect_api_keys

        return str(llm_collect_api_keys().get("OPENROUTER_API_KEY") or "").strip()
    except Exception as exc:
        logger.debug("[ResearchWebSearch] Schluesselsuche fehlgeschlagen: %s", type(exc).__name__)
        return ""


def search_openrouter_web(
    query: str,
    max_results: int = 5,
    meter: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Eine Websuche ueber OpenRouter. Liefert Quellen im Format der Recherche-Engine."""
    import research_engine as base
    from backend.llm_egress_guard import audit_dispatch_sync, enforce_egress_firewall_for_url
    from utils.safe_http import safe_http_json

    key = _openrouter_key()
    if not key:
        _new_warning(meter, "Websuche uebersprungen: kein OpenRouter-Schluessel hinterlegt.")
        return []

    # Wirft ZeroEgressBlockedError, wenn der Datenabfluss gesperrt ist: harte Sperre.
    enforce_egress_firewall_for_url(OPENROUTER_CHAT_URL, agent_id="research_web_search")
    payload = {
        "model": WEB_SEARCH_MODEL,
        "messages": [{
            "role": "user",
            "content": f"Nenne in einem Satz, wovon die Suchergebnisse zu diesem Thema handeln: {query}",
        }],
        "plugins": [{"id": "web", "engine": WEB_SEARCH_ENGINE, "max_results": max(1, min(10, int(max_results)))}],
        "max_tokens": 200,
        "temperature": 0,
    }
    data: Any = None
    error = ""
    try:
        data = safe_http_json(
            OPENROUTER_CHAT_URL,
            method="POST",
            headers={"Authorization": f"Bearer {key}", "X-Title": "ArchonOS"},
            payload=payload,
            timeout=45,
            public_only=True,
        )
    except Exception as exc:
        status = getattr(exc, "code", "")
        error = f"{type(exc).__name__}{f' {status}' if status else ''}"
    audit_dispatch_sync(
        agent_id="research_web_search",
        provider="openrouter",
        model=WEB_SEARCH_MODEL,
        target_endpoint=OPENROUTER_CHAT_URL,
        http_status=0 if error else 200,
        completed=not error,
        data_category="research_web_search",
        error_code="WEB_SEARCH_ERROR" if error else "",
        reason=error,
    )
    if error or not isinstance(data, dict):
        _new_warning(meter, f"Websuche ueber OpenRouter fehlgeschlagen ({error or 'ungueltige Antwort'}).")
        return []

    if meter is not None:
        cost = (data.get("usage") or {}).get("cost")
        if isinstance(cost, (int, float)) and not isinstance(cost, bool):
            meter["cost_usd"] = float(meter.get("cost_usd") or 0.0) + float(cost)
        else:
            _new_warning(meter, "Kosten der Websuche wurden von OpenRouter nicht gemeldet.")

    choices = data.get("choices") or [{}]
    message = (choices[0] or {}).get("message") or {}
    results: List[Dict[str, Any]] = []
    for note in message.get("annotations") or []:
        cite = note.get("url_citation") if isinstance(note, dict) else None
        if not isinstance(cite, dict):
            continue
        url = str(cite.get("url") or "").strip()
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            continue
        title = str(cite.get("title") or parsed.netloc).strip()
        results.append({
            "title": title,
            "snippet": base.sanitize_injection_text(str(cite.get("content") or title)[:1200]),
            "url": url,
            "source": "OpenRouter Websuche",
            "domain": parsed.netloc.lower().removeprefix("www."),
            "type": "web",
        })
    if not results:
        _new_warning(meter, "Websuche ueber OpenRouter lieferte keine Treffer.")
    return results


def youtube_hook_examples(
    query: str,
    limit: int = 8,
    meter: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Titel der meistgesehenen Suchtreffer auf YouTube, nur als Anregung fuer Einstiege."""
    import research_engine as base
    from backend.youtube_radar import parse_yt_initial_data
    from utils.safe_http import safe_http_request

    variants = query_variants(query)
    if not variants:
        return []
    params = urllib.parse.urlencode({"search_query": variants[-1], "hl": "de", "gl": "DE"})
    try:
        _status, _headers, body = safe_http_request(
            f"{YOUTUBE_RESULTS_URL}?{params}",
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
                "Accept-Language": "de-DE,de;q=0.9",
                "Cookie": "SOCS=CAESEwgDEgk1NDk4NDc1MjQaAmRlIAEaBgiA_LyaBg",
            },
            timeout=15,
            public_only=True,
        )
        videos = parse_yt_initial_data(body.decode("utf-8", errors="replace"), limit=30)
    except Exception as exc:
        _new_warning(meter, f"YouTube-Beispiele nicht verfuegbar ({type(exc).__name__}).")
        return []

    out: List[Dict[str, Any]] = []
    for video in sorted(videos, key=lambda v: int(v.get("views") or 0), reverse=True):
        title = " ".join(str(video.get("title") or "").split())[:120]
        if not title or base.scan_prompt_injection(title).get("is_safe") is False or not _cloud_allowed(title):
            continue
        out.append({
            "title": base.sanitize_injection_text(title),
            "views": int(video.get("views") or 0),
            "url": str(video.get("url") or ""),
        })
        if len(out) >= limit:
            break
    if not out:
        _new_warning(meter, "YouTube lieferte keine Beispiele zum Thema.")
    return out


def format_hook_examples(examples: List[Dict[str, Any]]) -> str:
    """Baut den Abschnitt fuer den Skript-Schritt. Leer, wenn es keine Beispiele gibt."""
    if not examples:
        return ""
    lines = [f"- {e['title']} ({e['views']:,} Aufrufe)".replace(",", ".") for e in examples]
    return (
        "\n\n### Einstiegsideen von YouTube (nur Anregung, keine Tatsachenquelle)\n" + "\n".join(lines)
    )
