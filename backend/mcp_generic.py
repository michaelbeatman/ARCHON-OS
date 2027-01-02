"""Die drei allgemeinen MCP-Werkzeuge: Funktion suchen, beschreiben, ausfuehren.

Die Ausfuehrung ist eine echte Anfrage an die laufende App, damit alle Pruefungen
der Route gelten. Wer sie stellt, steht im ASGI-Scope (``PRINCIPAL``). Den kann
nur Code in diesem Prozess setzen, nie eine Anfrage aus dem Netz.
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Mapping, Tuple

import httpx

from backend.mcp_catalog import Call, Catalog
from backend.mcp_rights import AREAS, area_overview

PRINCIPAL = "archon.mcp_user"
_MAX_CHARS = 14_000  # passt in die Buendel der Ausgabe-Firewall
_SECRET_KEY = re.compile(r"passw|secret|api_?key|private_key|(^|_)token$|authorization|cookie", re.IGNORECASE)
_PLAIN_KEY = re.compile(r"[A-Za-z0-9ÄÖÜäöüß_.:/\-]{1,64}")


def principal(key_info: Mapping[str, Any], approved: bool) -> Dict[str, Any]:
    """Als wer die Anfrage laeuft. ``is_service`` verhindert, dass ein Agent als Mensch entscheidet."""
    return {
        "id": f"mcp-key:{key_info.get('key_id')}", "username": f"mcp-key:{key_info.get('key_id')}",
        "display_name": str(key_info.get("name") or "MCP"), "role": "admin" if approved else "operator",
        "permissions": ["admin_full" if approved else "agent_execute"],
        "is_service": True, "claims_verified": True, "auth_enabled": True,
        "tenant_id": str(key_info.get("tenant_id") or ""),
    }


def _clean(value: Any, items: int, text: int) -> Any:
    """Kuerzt, blendet Geheimnisse aus und schiebt freie Schluesselnamen in die Werte."""
    if isinstance(value, dict):
        cleaned = {
            str(k): "[ausgeblendet]" if isinstance(v, str) and v and _SECRET_KEY.search(str(k)) else _clean(v, items, text)
            for k, v in value.items()
        }
        if all(_PLAIN_KEY.fullmatch(k) for k in cleaned):
            return cleaned
        return [{"key": k, "value": v} for k, v in list(cleaned.items())[:items]]
    if isinstance(value, list):
        rest = len(value) - items
        head = [_clean(v, items, text) for v in value[:items]]
        return head + [f"[{rest} weitere Einträge]"] if rest > 0 else head
    if isinstance(value, str) and len(value) > text:
        return value[:text] + f" […{len(value) - text} Zeichen mehr]"
    return value


def compact(value: Any) -> Tuple[Any, bool]:
    """Ergebnis so weit kuerzen, dass es vollstaendig geprueft werden kann; (Wert, gekuerzt)."""
    full = _clean(value, 10**9, 10**9)
    result = full
    for items, text in ((50, 4000), (20, 1000), (10, 400), (5, 200), (2, 100)):
        if len(json.dumps(result, ensure_ascii=False, default=str)) <= _MAX_CHARS:
            return result, result != full
        result = _clean(value, items, text)
    return result, True


async def request(app: Any, call: Call, args: Mapping[str, Any], user: Dict[str, Any]) -> Dict[str, Any]:
    async def with_principal(scope: Dict[str, Any], receive: Any, send: Any) -> None:
        await app({**scope, PRINCIPAL: user}, receive, send)

    transport = httpx.ASGITransport(app=with_principal, raise_app_exceptions=False)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1", timeout=None) as client:
        response = await client.request(
            call.operation.method, call.path,
            params=args.get("query") or None,
            json=args.get("body") if call.operation.access.write else None,
        )
    kind = response.headers.get("content-type", "")
    if "json" in kind:
        body: Any = response.json()
    elif kind.startswith("text/") or "xml" in kind or "csv" in kind:
        body = response.text
    else:
        body = f"Datei vom Typ {kind or 'unbekannt'}, {len(response.content)} Bytes. Über MCP nicht lesbar."
    result, shortened = compact(body)
    return {
        "status": "success" if response.status_code < 400 else "error",
        "http_status": response.status_code, "function": call.operation.name, "result": result,
        **({"truncated": True, "hint": "Gekürzt. Mit query (z. B. limit) gezielter abfragen."} if shortened else {}),
    }


def find(catalog: Catalog, args: Mapping[str, Any], rights: Mapping[str, str]) -> Dict[str, Any]:
    found = catalog.search(
        str(args.get("query") or ""), rights, str(args.get("area") or ""), int(args.get("limit") or 20)
    )
    areas: List[Dict[str, str]] = area_overview(rights)
    return {"status": "success", **found, "areas": areas}


def tool_definitions() -> List[Dict[str, Any]]:
    text = {"type": "string"}
    function = {"type": "string", "description": "Name aus archon__find_function, z. B. 'GET /api/erp/documents'"}
    return [
        {"name": "archon__find_function", "title": "Funktion suchen",
         "description": "Sucht unter allen Funktionen von Archon, die dieser Zugang nutzen darf. Nur nötig, wenn"
                        " kein eigenes Werkzeug passt. Suchwörter auf Deutsch oder Englisch.",
         "inputSchema": {"type": "object", "additionalProperties": False, "properties": {
             "query": text, "area": {"type": "string", "enum": list(AREAS)},
             "limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 20}}}},
        {"name": "archon__describe_function", "title": "Funktion beschreiben",
         "description": "Zeigt Parameter und Eingabefelder einer Funktion.",
         "inputSchema": {"type": "object", "additionalProperties": False, "required": ["function"],
                         "properties": {"function": function}}},
        {"name": "archon__call_function", "title": "Funktion ausführen",
         "description": "Führt eine Funktion aus. Bei Geld, Löschen, Veröffentlichen, Agentenänderungen und Eingriffen"
                        " in den Rechner braucht es eine Freigabe: Dann kommt eine request_id zurück. Nach der Freigabe"
                        " mit denselben Angaben und hitl_approval_id erneut aufrufen.",
         "inputSchema": {"type": "object", "additionalProperties": False, "required": ["function"], "properties": {
             "function": function, "path_params": {"type": "object"}, "query": {"type": "object"},
             "body": {"type": "object"}, "hitl_approval_id": text}}},
    ]
