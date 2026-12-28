"""ARCX-Baustein "feed-reader": liest Reddit-, YouTube-Kanal- und RSS/Atom-Feeds ohne API-Schluessel.

Texte aus dem Internet laufen durch dieselbe Injection- und Datenschutzpruefung wie die Themenvorschlaege.
"""
from __future__ import annotations

import asyncio
import re
import urllib.error
import xml.etree.ElementTree as ET  # nosec B405 - Feeds mit DTD werden vorher abgelehnt
from typing import Any, Dict, List
from urllib.parse import urlsplit

_ATOM = "{http://www.w3.org/2005/Atom}"
_MAX_BYTES = 2 * 1024 * 1024
MAX_ITEMS = 30


def strict_privacy() -> bool:
    from backend.privacy_router import get_privacy_config

    return bool(get_privacy_config().get("zero_egress_strict"))


def feed_url(source_type: str, target: str) -> str:
    """Adresse des Feeds. ``ValueError`` mit Klartext, wenn die Eingabe nicht passt."""
    raw = target.strip()
    if source_type == "reddit":
        name = raw.strip("/").removeprefix("r/")
        if not re.fullmatch(r"[A-Za-z0-9_]{2,40}", name):
            raise ValueError("Bitte den Namen eines Subreddits angeben, zum Beispiel LocalLLaMA.")
        return f"https://www.reddit.com/r/{name}/hot/.rss"
    if source_type == "youtube_channel":
        if not re.fullmatch(r"UC[A-Za-z0-9_-]{22}", raw):
            raise ValueError("Bitte die Kanal-ID angeben. Sie beginnt mit UC und hat 24 Zeichen.")
        return f"https://www.youtube.com/feeds/videos.xml?channel_id={raw}"
    if source_type == "rss":
        if urlsplit(raw).scheme != "https":
            raise ValueError("Bitte eine Feed-Adresse angeben, die mit https:// beginnt.")
        return raw
    raise ValueError("Unbekannte Quelle. Möglich sind reddit, youtube_channel und rss.")


def parse_feed(xml_text: str, max_items: int) -> List[Dict[str, str]]:
    from backend.topic_sources import clean_text

    if "<!DOCTYPE" in xml_text or "<!ENTITY" in xml_text:
        raise ValueError("Der Feed enthält eine DTD und wird deshalb abgelehnt.")
    root = ET.fromstring(xml_text)  # nosec B314
    items: List[Dict[str, str]] = []
    for entry in [*root.iter(f"{_ATOM}entry"), *root.iter("item")]:
        link = entry.find(f"{_ATOM}link")
        url = str(link.get("href") if link is not None else entry.findtext("link") or "").strip()
        title = clean_text(entry.findtext(f"{_ATOM}title") or entry.findtext("title"), 300)
        if not title:
            continue
        items.append({
            "title": title,
            "url": url if url.startswith("https://") else "",
            "published": str(entry.findtext(f"{_ATOM}published") or entry.findtext(f"{_ATOM}updated")
                             or entry.findtext("pubDate") or "").strip()[:40],
        })
        if len(items) >= max_items:
            break
    return items


def _load(url: str) -> str:
    from utils.safe_http import safe_http_request

    _status, _headers, body = safe_http_request(
        url, headers={"User-Agent": "Archon-OS-Feed-Reader/1.0"}, timeout=15, max_bytes=_MAX_BYTES, public_only=True)
    return body.decode("utf-8", errors="replace")


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    if strict_privacy():
        return {"status": "blocked", "error": "Der strenge Datenschutz-Modus ist an. Der Baustein darf nicht ins Internet.", "content": ""}
    try:
        url = feed_url(str(inputs.get("source_type") or ""), str(inputs.get("target") or ""))
        limit = max(1, min(int(settings.get("max_items") or 10), MAX_ITEMS))
        items = await asyncio.to_thread(lambda: parse_feed(_load(url), limit))
    except (ValueError, ET.ParseError, urllib.error.URLError, OSError) as exc:
        return {"status": "error", "error": f"Der Feed konnte nicht gelesen werden: {exc}", "content": ""}
    lines = [f"- {i['title']} ({i['published'][:10] or 'ohne Datum'}) {i['url']}".rstrip() for i in items]
    return {"content": "\n".join(lines) or "Keine Einträge gefunden.", "items": items, "feed_url": url}
