"""MCP-Protokollregeln fuer das Gateway: Versionen, Kopfzeilen, Ergebnisform.

Ab Fassung 2026-07-28 ist MCP zustandslos: kein ``initialize``, keine Session,
jede Anfrage nennt Version und Client-Faehigkeiten in ``_meta``. Aeltere Clients
oeffnen weiterhin mit ``initialize``. Das Gateway bedient beide am selben
Endpunkt; hier steht nur, was die neue Fassung zusaetzlich verlangt.

Quelle: https://modelcontextprotocol.io/specification/2026-07-28
stdlib-only, ohne ``archon.*``-Import.
"""

from __future__ import annotations

import base64
import binascii
from typing import Any, Dict, Mapping, Optional, Tuple
from urllib.parse import urlsplit

MODERN_PROTOCOL_VERSIONS = ("2026-07-28",)
LEGACY_PROTOCOL_VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
SUPPORTED_PROTOCOL_VERSIONS = MODERN_PROTOCOL_VERSIONS + LEGACY_PROTOCOL_VERSIONS
DEFAULT_LEGACY_VERSION = LEGACY_PROTOCOL_VERSIONS[0]
# JSON-RPC-Batches gab es nur bis 2025-03-26 (Wegfall mit 2025-06-18).
BATCH_PROTOCOL_VERSIONS = ("2025-03-26", "2024-11-05")

META_VERSION = "io.modelcontextprotocol/protocolVersion"
META_CAPABILITIES = "io.modelcontextprotocol/clientCapabilities"
META_SERVER_INFO = "io.modelcontextprotocol/serverInfo"

HEADER_MISMATCH = -32020
UNSUPPORTED_VERSION = -32022
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602

# Methoden, die es in der zustandslosen Fassung nicht mehr gibt.
_LEGACY_ONLY_METHODS = frozenset({"initialize", "ping"})
_NAME_FIELD = {"tools/call": "name", "prompts/get": "name", "resources/read": "uri",
               "tasks/get": "taskId", "tasks/update": "taskId", "tasks/cancel": "taskId"}
# Listen haengen nicht vom Aufrufer ab; gelesene Inhalte gehoeren nur ihm.
_CACHE_HINTS: Dict[str, Tuple[int, str]] = {
    "server/discover": (300_000, "private"),
    "tools/list": (300_000, "private"),
    "prompts/list": (300_000, "private"),
    "resources/list": (300_000, "private"),
    "resources/read": (0, "private"),
}
_LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


class ProtocolError(Exception):
    """Ablehnung mit HTTP-Status und JSON-RPC-Fehler."""

    def __init__(self, http_status: int, code: int, message: str, data: Any = None) -> None:
        super().__init__(message)
        self.http_status = http_status
        self.code = code
        self.message = message
        self.data = data

    def as_response(self, request_id: Any = None) -> Dict[str, Any]:
        error: Dict[str, Any] = {"code": self.code, "message": self.message}
        if self.data is not None:
            error["data"] = self.data
        return {"jsonrpc": "2.0", "id": request_id, "error": error}


def _host_name(value: str) -> str:
    """Hostname ohne Port aus ``Host``- oder ``Origin``-Wert (leer, wenn unlesbar)."""
    text = str(value or "").strip()
    if not text:
        return ""
    try:
        return (urlsplit(text if "://" in text else f"//{text}").hostname or "").lower()
    except ValueError:
        return ""


def is_allowed_source(headers: Mapping[str, str], extra_hosts: str = "") -> bool:
    """Schutz gegen DNS-Rebinding: Host und Origin muessen dieser Rechner sein.

    ``extra_hosts`` (kommagetrennt) erweitert die Liste bewusst, z. B. fuer einen
    Server-Betrieb. Die Netzgrenze selbst zieht die Port-Bindung an 127.0.0.1.
    """
    allowed = _LOOPBACK_HOSTS | {h.strip().lower() for h in extra_hosts.split(",") if h.strip()}
    lower = {str(k).lower(): str(v) for k, v in headers.items()}
    # Browser schicken Host immer mit; fehlt er ganz, ist es kein Rebinding.
    if "host" in lower and _host_name(lower["host"]) not in allowed:
        return False
    return "origin" not in lower or _host_name(lower["origin"]) in allowed


def _decode_header(value: str) -> str:
    """Base64-Form ``=?base64?...?=`` aufloesen; sonst Wert unveraendert."""
    if not (value.startswith("=?base64?") and value.endswith("?=")):
        return value
    try:
        return base64.b64decode(value[len("=?base64?"):-2], validate=True).decode("utf-8")
    except (binascii.Error, UnicodeDecodeError) as exc:
        raise ProtocolError(400, HEADER_MISMATCH, "Kopfzeile ist nicht lesbar kodiert.") from exc


def _meta(payload: Mapping[str, Any]) -> Dict[str, Any]:
    params = payload.get("params")
    meta = params.get("_meta") if isinstance(params, Mapping) else None
    return dict(meta) if isinstance(meta, Mapping) else {}


def _unsupported(requested: str) -> ProtocolError:
    return ProtocolError(
        400, UNSUPPORTED_VERSION, "Unsupported protocol version",
        {"supported": list(SUPPORTED_PROTOCOL_VERSIONS), "requested": requested},
    )


def negotiate_request(payload: Any, headers: Mapping[str, str]) -> Optional[str]:
    """Liefert die moderne Version einer Anfrage oder ``None`` fuer aeltere Clients.

    Wirft ``ProtocolError``, wenn Version oder Kopfzeilen nicht passen.
    """
    lower = {str(k).lower(): str(v).strip() for k, v in headers.items()}
    header_version = lower.get("mcp-protocol-version", "")
    if isinstance(payload, list):
        if header_version and header_version not in BATCH_PROTOCOL_VERSIONS:
            raise ProtocolError(400, -32600, "Diese Protokollfassung kennt keine Batches.")
        return None
    if not isinstance(payload, Mapping):
        return None
    meta = _meta(payload)
    body_version = str(meta.get(META_VERSION) or "")
    requested = body_version or header_version
    if requested and requested not in SUPPORTED_PROTOCOL_VERSIONS:
        raise _unsupported(requested)
    if requested not in MODERN_PROTOCOL_VERSIONS and header_version not in MODERN_PROTOCOL_VERSIONS:
        return None
    if "id" not in payload:
        return requested
    _check_modern_headers(payload, meta, lower)
    return requested


def _check_modern_headers(
    payload: Mapping[str, Any], meta: Mapping[str, Any], headers: Mapping[str, str]
) -> None:
    """Kopfzeilen muessen dem Inhalt entsprechen, sonst entscheidet ein Proxy anders als wir."""
    method = str(payload.get("method") or "")
    params = payload.get("params")
    expected = {
        "mcp-protocol-version": str(meta.get(META_VERSION) or ""),
        "mcp-method": method,
    }
    if method in _NAME_FIELD and isinstance(params, Mapping):
        expected["mcp-name"] = str(params.get(_NAME_FIELD[method]) or "")
    for name, value in expected.items():
        given = headers.get(name, "")
        if name == "mcp-name":
            given = _decode_header(given)
        if not given or given != value:
            raise ProtocolError(400, HEADER_MISMATCH, f"Header mismatch: {name} passt nicht zum Inhalt.")
    if not isinstance(meta.get(META_CAPABILITIES), Mapping):
        raise ProtocolError(400, INVALID_PARAMS, f"_meta braucht '{META_CAPABILITIES}'.")
    if method in _LEGACY_ONLY_METHODS:
        raise ProtocolError(404, METHOD_NOT_FOUND, f"Method not found: '{method}'")


def finish_modern_response(
    response: Dict[str, Any], method: str, server_info: Mapping[str, str]
) -> Tuple[int, Dict[str, Any]]:
    """Ergaenzt Pflichtfelder der neuen Fassung und bestimmt den HTTP-Status."""
    if "error" in response:
        return (404 if response["error"].get("code") == METHOD_NOT_FOUND else 200), response
    result = dict(response.get("result") or {})
    result.setdefault("resultType", "complete")
    result["_meta"] = {**(result.get("_meta") or {}), META_SERVER_INFO: dict(server_info)}
    if method in _CACHE_HINTS:
        result["ttlMs"], result["cacheScope"] = _CACHE_HINTS[method]
    return 200, {**response, "result": result}
