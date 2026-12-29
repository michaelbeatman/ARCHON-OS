"""ARCX-Bausteine fuer Programme auf dem eigenen Rechner (ComfyUI, Whisper, OmniVoice, LiteParse).

Die Adresse steht in den Einstellungen des Bausteins und muss lokal sein. Deshalb laufen diese Bausteine
auch im strengen Datenschutz-Modus: Es verlaesst nichts das eigene Netz.
"""
from __future__ import annotations

import ipaddress
from typing import Any, Awaitable, Dict, Mapping, Optional, Tuple
from urllib.parse import urlsplit

from backend.arcx_connectors import _MAX_RESPONSE, Api, ConnectorError


def local_url(raw: Any) -> str:
    from utils.egress_guard import _LOCAL_HOSTS

    parts = urlsplit(str(raw or "").strip())
    host = (parts.hostname or "").lower()
    try:
        address = ipaddress.ip_address(host)
        local = address.is_private and not address.is_link_local and not address.is_unspecified
    except ValueError:
        local = host in _LOCAL_HOSTS
    if parts.scheme not in ("http", "https") or not local or parts.username or parts.password or parts.fragment:
        raise ConnectorError(
            "ADDRESS_INVALID", "Die Adresse in den Einstellungen (server_url) muss auf diesen Rechner oder eine IP im eigenen Netz zeigen.")
    return parts.geturl().rstrip("/")


def server(name: str, base: str, node: Mapping[str, Any], headers: Optional[Mapping[str, str]] = None, *, max_bytes: int = _MAX_RESPONSE) -> Api:
    return Api(name=name, base=base, headers=headers or {}, private=True, records=False, max_bytes=max_bytes, timeout=max(30.0, float(node.get("timeout_sec") or 0) - 5))


def split_path(url: str) -> Tuple[str, str]:
    """Trennt eine volle Adresse in Server und Pfad."""
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}", parts.path.lstrip("/")


async def guarded(work: Awaitable[Dict[str, Any]]) -> Dict[str, Any]:
    try:
        return {"status": "ok", **await work}
    except ConnectorError as exc:
        return {"status": "error", "error_code": exc.code, "error": str(exc), "content": ""}
