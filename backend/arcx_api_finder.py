"""ARCX-Baustein "api-finder": prueft, ob eine Website eine API-Beschreibung, Sitemap oder einen Feed anbietet.

Gedacht als billiger erster Schritt vor einer Browser-Automation (M149). Es zaehlt der Inhalt der
Antwort, nicht nur der Statuscode: Viele Seiten antworten auf jede Adresse mit 200.
"""
from __future__ import annotations

import asyncio
import json
import urllib.error
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit

_CANDIDATES = (
    "/openapi.json", "/swagger.json", "/api/openapi.json", "/v3/api-docs", "/sitemap.xml", "/feed.xml", "/rss.xml",
)
_MAX_BYTES = 5 * 1024 * 1024


def describe(text: str) -> Optional[Dict[str, Any]]:
    """Art und Umfang einer Antwort, oder None, wenn sie nichts Brauchbares ist."""
    from backend.topic_sources import clean_text

    head = text[:2000].lower()
    if text.lstrip()[:1] == "{":
        try:
            data = json.loads(text)
        except ValueError:
            return None
        paths = data.get("paths")
        if not (data.get("openapi") or data.get("swagger")) or not isinstance(paths, dict):
            return None
        info = data.get("info") if isinstance(data.get("info"), dict) else {}
        return {"kind": "api", "title": clean_text(info.get("title")), "paths": len(paths),
                "examples": [p for p in (clean_text(x, 120) for x in list(paths)[:15]) if p]}
    if "<urlset" in head or "<sitemapindex" in head:
        return {"kind": "sitemap", "entries": text.count("<loc>")}
    if "<rss" in head or "<feed" in head:
        return {"kind": "feed", "entries": text.count("<item") + text.count("<entry")}
    return None


def _probe(url: str) -> Optional[Dict[str, Any]]:
    from utils.egress_guard import EgressBlocked
    from utils.safe_http import safe_http_request

    try:
        _status, _headers, body = safe_http_request(
            url, headers={"User-Agent": "Archon-OS-API-Finder/1.0"}, timeout=8, max_bytes=_MAX_BYTES, public_only=True)
    except EgressBlocked:
        raise
    except (urllib.error.URLError, ValueError, OSError):
        return None
    found = describe(body.decode("utf-8", errors="replace"))
    return {"url": url, **found} if found else None


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    from backend.arcx_feed_reader import strict_privacy
    from utils.egress_guard import EgressBlocked

    if strict_privacy():
        return {"status": "blocked", "error": "Der strenge Datenschutz-Modus ist an. Der Baustein darf nicht ins Internet.", "content": ""}
    parts = urlsplit(str(inputs.get("url") or "").strip())
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username:
        return {"status": "error", "error": "Bitte eine Adresse angeben, die mit https:// beginnt.", "content": ""}
    origin = f"{parts.scheme}://{parts.netloc}"
    try:
        hits = await asyncio.gather(*(asyncio.to_thread(_probe, origin + path) for path in _CANDIDATES))
    except EgressBlocked as exc:
        return {"status": "blocked", "error": f"Diese Adresse ist gesperrt: {exc}", "content": ""}
    found: List[Dict[str, Any]] = [h for h in hits if h]
    has_api = any(h["kind"] == "api" for h in found)
    lines = [
        f"- API: {h['url']} ({h['title'] or 'ohne Titel'}, {h['paths']} Pfade)" if h["kind"] == "api"
        else f"- {'Sitemap' if h['kind'] == 'sitemap' else 'Feed'}: {h['url']} ({h['entries']} Einträge)"
        for h in found
    ]
    advice = "Die API nutzen." if has_api else "Keine API-Beschreibung an den üblichen Adressen gefunden."
    return {"content": "\n".join([advice, *lines]), "endpoints": found, "has_api": has_api}
