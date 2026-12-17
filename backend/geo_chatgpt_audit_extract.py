"""backend/geo_chatgpt_audit_extract.py
=====================================
Extraktion fuer die GEO-Auswertung (ChatGPT-Netzwerk-JSON, #55):
Payload laden (JSON/SSE), Fan-out-Queries und Quellen finden.

Aus ``backend.geo_chatgpt_audit`` herausgeloest, damit kein Modul das
400-LOC-Budget des Architektur-Gates (D09/F73) reisst.
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, Iterator, List, Tuple, Union
from urllib.parse import urlparse

# Schluessel, unter denen Suchqueries stehen koennen (lowercase).
_QUERY_KEYS = frozenset({"search_query", "search_queries", "searchqueries", "queries"})
# Schluessel, unter denen eine URL stehen kann.
_URL_KEYS = ("url", "link", "source_url", "href")
# Schluessel, unter denen ein Seitentitel stehen kann.
_TITLE_KEYS = ("title", "name", "headline")
# Pfad-Hinweise: Quellen unter diesen Zweigen gelten als zitiert.
_CITED_HINTS = (
    "citation", "citations", "cited", "reference", "references",
    "annotation", "annotations", "content_reference", "content_references",
)
# Eigene ChatGPT-/OpenAI-URLs sind keine Suchquellen.
_EXCLUDED_DOMAINS = frozenset({
    "chatgpt.com", "chat.openai.com", "openai.com", "auth.openai.com",
    "cdn.oaistatic.com", "cdn.openai.com", "help.openai.com",
})
# "q": "..." in rohen Strings (z. B. web.run({"search_query":[{"q":"..."}]})).
_RAW_QUERY_RE = re.compile(r'"q"\s*:\s*"((?:[^"\\]|\\.){2,300})"')
_SSE_DATA_RE = re.compile(r"^data:\s*(.+)$")


# ---------------------------------------------------------------------------
# Payload laden
# ---------------------------------------------------------------------------

def load_payload(raw: Union[str, bytes, bytearray]) -> Any:
    """Parst JSON oder einen SSE-Stream (``data: {...}``) zu einem Python-Objekt.

    Wirft ``ValueError``, wenn weder JSON noch SSE erkannt wird.
    """
    if isinstance(raw, (bytes, bytearray)):
        raw = raw.decode("utf-8", "replace")
    text = (raw or "").lstrip("\ufeff").strip()
    if not text:
        raise ValueError("leerer Dump")
    try:
        return json.loads(text)
    except ValueError:
        pass
    events: List[Any] = []
    for line in text.splitlines():
        m = _SSE_DATA_RE.match(line.strip())
        if not m:
            continue
        chunk = m.group(1).strip()
        if not chunk or chunk == "[DONE]":
            continue
        try:
            events.append(json.loads(chunk))
        except ValueError:
            continue
    if events:
        return events
    raise ValueError("Dump ist weder JSON noch SSE (data: {...})")


# ---------------------------------------------------------------------------
# Rekursive Extraktion
# ---------------------------------------------------------------------------

def _walk(node: Any, path: Tuple[str, ...] = ()) -> Iterator[Tuple[Tuple[str, ...], Any]]:
    """Liefert (Pfad, Knoten) für jeden Knoten im Baum. Listen zählen als ``[]``."""
    yield path, node
    if isinstance(node, dict):
        for key, value in node.items():
            yield from _walk(value, path + (str(key).lower(),))
    elif isinstance(node, list):
        for item in node:
            yield from _walk(item, path + ("[]",))


def _iter_query_strings(value: Any) -> Iterator[str]:
    """Zieht Query-Strings aus einer Liste/einem Dict/einem String."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key in ("q", "query", "text", "search_query", "term"):
            v = value.get(key)
            if isinstance(v, str) and v.strip():
                yield v
                break
    elif isinstance(value, list):
        for item in value:
            yield from _iter_query_strings(item)


def extract_fanout_queries(payload: Any) -> List[str]:
    """Sammelt alle Suchqueries, die ChatGPT intern ausgeführt hat (dedupliziert, in Reihenfolge)."""
    out: List[str] = []
    seen = set()

    def add(q: Any) -> None:
        text = " ".join(str(q or "").split()).strip().strip('"').strip()
        if not (2 <= len(text) <= 300):
            return
        key = text.casefold()
        if key in seen:
            return
        seen.add(key)
        out.append(text)

    for _path, node in _walk(payload):
        if isinstance(node, dict):
            for key, value in node.items():
                if str(key).lower() in _QUERY_KEYS:
                    for q in _iter_query_strings(value):
                        add(q)
        elif isinstance(node, str) and "search_query" in node:
            for m in _RAW_QUERY_RE.finditer(node):
                add(m.group(1).replace('\\"', '"'))
    return out


def _domain(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower()
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def extract_sources(payload: Any) -> List[Dict[str, Any]]:
    """Sammelt alle abgerufenen/zitierten Quellen als ``{url, domain, title, ref_id, cited}``."""
    found: Dict[str, Dict[str, Any]] = {}
    order: List[str] = []

    def add(url: Any, title: str = "", ref_id: str = "", cited: bool = False) -> None:
        if not isinstance(url, str):
            return
        url = url.strip()
        if not url.startswith(("http://", "https://")):
            return
        dom = _domain(url)
        if not dom or dom in _EXCLUDED_DOMAINS:
            return
        key = url.split("#", 1)[0]
        cur = found.get(key)
        if cur is None:
            found[key] = {
                "url": key,
                "domain": dom,
                "title": (title or "").strip(),
                "ref_id": str(ref_id or ""),
                "cited": bool(cited),
            }
            order.append(key)
            return
        if cited:
            cur["cited"] = True
        if not cur["title"] and title:
            cur["title"] = title.strip()
        if not cur["ref_id"] and ref_id:
            cur["ref_id"] = str(ref_id)

    for path, node in _walk(payload):
        if not isinstance(node, dict):
            continue
        joined = ".".join(path)
        hint = any(h in joined for h in _CITED_HINTS)
        url = ""
        for key in _URL_KEYS:
            v = node.get(key)
            if isinstance(v, str) and v.startswith(("http://", "https://")):
                url = v
                break
        title = ""
        for key in _TITLE_KEYS:
            v = node.get(key)
            if isinstance(v, str) and v.strip():
                title = v
                break
        ref_id = ""
        for key in ("ref_id", "refid", "ref"):
            v = node.get(key)
            if isinstance(v, (str, int)) and str(v).strip():
                ref_id = str(v)
                break
        cited = bool(ref_id) or node.get("cited") is True or hint
        if url:
            add(url, title, ref_id, cited)
        # ChatGPT content_references führen URLs teils nur in safe_urls.
        for key in ("safe_urls", "urls"):
            v = node.get(key)
            if isinstance(v, list):
                for u in v:
                    add(u, title, ref_id, True)
    return [found[k] for k in order]
