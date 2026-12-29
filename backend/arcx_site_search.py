"""ARCX-Baustein "website-search": fragt die Agenten-Suche einer Website ab (``/.well-known/search``, "Search for Agents").

Der Betreiber der Website muss die Suche bei Cloudflare eingeschaltet haben. Kostet nichts und braucht keinen Schluessel.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Tuple
from urllib.parse import urlsplit

from backend.arcx_connectors import Api, ConnectorError
from backend.arcx_local import guarded

_NAME = re.compile(r"(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}")


def site_name(raw: str) -> str:
    text = raw.strip().lower()
    host = urlsplit(text if "://" in text else f"https://{text}").hostname or ""
    if not _NAME.fullmatch(host):
        raise ConnectorError("INPUT_INVALID", "Bitte eine Website angeben, zum Beispiel developers.cloudflare.com.")
    return host


def _is_answer(text: str) -> bool:
    return bool(text) and not re.match(r"(?i)<(!doctype|html)", text)


async def _ask(inputs: Dict[str, Any], settings: Dict[str, Any]) -> Dict[str, Any]:
    from backend.arcx_feed_reader import strict_privacy

    if strict_privacy():
        raise ConnectorError("ZERO_EGRESS_BLOCKED", "Der strenge Datenschutz-Modus ist an. Der Baustein darf nicht ins Internet.")
    host, query = site_name(str(inputs.get("website") or "")), str(inputs.get("query") or "").strip()
    if not 3 <= len(query) <= 500:
        raise ConnectorError("INPUT_INVALID", "Die Suchfrage braucht 3 bis 500 Zeichen.")
    text, link = await _fetch(host, query)
    limit = max(1000, min(int(settings.get("max_chars") or 20000), 60000))
    return {"content": f"Quelle: {link}\n\n{text[:limit]}", "source_url": link}


async def _fetch(host: str, query: str) -> Tuple[str, str]:
    api = Api(host, f"https://{host}", {}, records=False, max_bytes=2 * 1024 * 1024)
    missing = ConnectorError("NOT_SUPPORTED", f"{host} bietet keine Suche für Agenten an. Das muss der Betreiber einschalten.")
    try:
        raw = await api.get(".well-known/search", {"q": query}, accept="text/markdown")
    except ConnectorError as exc:
        if exc.status in (404, 405, 410):
            raise missing from exc
        if exc.status == 403:
            raise ConnectorError("CONNECTOR_REFUSED", f"{host} lässt Archon nicht zu (Fehler 403).", 403) from exc
        raise
    text = raw.decode("utf-8", errors="replace").strip()
    if not _is_answer(text):
        raise missing
    return text, f"https://{host}/.well-known/search"


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    return await guarded(_ask(inputs, settings))
