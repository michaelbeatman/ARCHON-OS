"""
archon/routers/mcp_gateway.py
=============================
M48 — Native Archon OS MCP-Server (/mcp Gateway).

Endpunkte:
- POST /mcp        : Streamable HTTP JSON-RPC 2.0, zustandslos (2026-07-28) und mit Session (älter)
- GET  /mcp        : Server-Sent Events (SSE) Stream für ältere MCP-Clients
- DELETE /mcp      : Beendet eine aktive MCP-Session älterer Clients
- GET  /mcp/sse    : Legacy HTTP+SSE Alias (Claude Desktop / ältere Clients)
- POST /mcp/messages : Legacy HTTP+SSE Message-Endpunkt
- GET  /mcp/info   : Client-Konfigurationsvorlagen (Claude Desktop, Cursor, VS Code)
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from archon.routers import _mcp_actions
from backend import mcp_switch
from backend import mcp_wire as protocol
from backend.api_key_manager import RateLimitError
from backend.mcp_gateway import mcp_gateway

_archon_exc_logger = logging.getLogger("mcp_gateway")
router = APIRouter(tags=["MCP Gateway"])


@contextlib.contextmanager
def _mcp_trace_headers() -> Any:
    """D16: MCP-Antworten tragen X-Trace-Id + forkbares traceparent (Child-Span)."""
    try:
        from backend.trace_context import child_span, response_trace_headers
    except Exception as exc:
        _archon_exc_logger.warning("[mcp_gateway] Trace-Kontext nicht verfügbar: %s", exc)
        yield {}
        return
    with child_span():
        yield response_trace_headers()


def _sse_frame_trace() -> Dict[str, str]:
    """D16/M5: eigener Child-Span pro SSE-Frame (gleiche trace_id, neue span_id)."""
    try:
        from backend.trace_context import child_span, inject_headers
    except Exception as exc:
        _archon_exc_logger.warning("[mcp_gateway] Frame-Trace-Kontext nicht verfügbar: %s", exc)
        return {}
    with child_span() as (tid, sid, parent_sid):
        injected = inject_headers()
    frame: Dict[str, str] = {}
    if injected.get("traceparent"):
        frame["traceparent"] = injected["traceparent"]
    if injected.get("tracestate"):
        frame["tracestate"] = injected["tracestate"]
    return frame


def _has_valid_service_token(request: Request, required_scope: str = "read_only") -> bool:
    """D04/HIGH: Service-Tokens nur mit explizit geprüftem Mindest-Scope.

    Der Legacy-Contract (``Callable[[Request], bool]``) bleibt tragfähig; ein
    privilegierter Ingress muss den Scope dennoch verlangen. Ohne Registry/
    Provider wird fail-closed abgelehnt.
    """
    try:
        from archon.core.provider_registry import get_provider
        _request_has_service_token = get_provider("_request_has_service_token")
        try:
            return bool(
                _request_has_service_token(request, required_scope=required_scope)
            )
        except TypeError:
            # Alte, eingeschränkte Provider (Callable[[Request], bool]) bleiben
            # aufrufbar; der Scope wird hier zusätzlich aus den signierten
            # Claims geprüft (siehe _verified_service_token_claims).
            return bool(_request_has_service_token(request))
    except Exception:
        return False


def _verified_service_token_claims(request: Request) -> Optional[Dict[str, Any]]:
    """Signierte Claims des vorgelegten Service-Tokens (nie Body-Claims)."""
    try:
        provided = str(request.headers.get("x-archon-service-token", "") or "").strip()
        if not provided:
            return None
        from archon.core.provider_registry import get_provider
        claims = get_provider("_service_token_claims")(provided)
    except Exception:
        return None
    if not isinstance(claims, dict) or claims.get("verified") is not True:
        return None
    return claims


def _require_local_source(request: Request) -> None:
    """Nur dieser Rechner, solange ARCHON_MCP_ALLOWED_HOSTS nichts anderes erlaubt."""
    extra_hosts = os.environ.get("ARCHON_MCP_ALLOWED_HOSTS", "")
    if not protocol.is_allowed_source(request.headers, extra_hosts):
        raise HTTPException(status_code=403, detail="mcp_source_not_allowed")


def _authenticate_mcp_request(request: Request) -> Dict[str, Any]:
    _require_local_source(request)
    if not mcp_switch.mcp_enabled():
        raise HTTPException(status_code=503, detail="mcp_disabled")
    claims = _verified_service_token_claims(request)
    ok, key_info, err = mcp_gateway.authenticate_headers(
        dict(request.headers),
        # Nur als Signal für den Legacy-Konsumenten; die returned Scopes werden
        # unten durch die VERIFIZIERTEN Claims ersetzt (kein admin_full-Fallback).
        service_token_valid=bool(claims),
    )
    if claims is not None:
        # D04/HIGH: der Ingress verlangt mindestens read_only; ein enger
        # signierter Scope darf nicht durch die harte admin_full-Konstante in
        # backend/mcp_gateway.py eskaliert werden.
        if not _has_valid_service_token(request, required_scope="read_only"):
            raise HTTPException(status_code=401, detail="service_token_scope_unverified")
        granted = [
            str(s).strip().lower()
            for s in (claims.get("scopes") or [])
            if str(s).strip()
        ]
        if not granted:
            raise HTTPException(status_code=401, detail="service_token_scope_missing")
        if not ok or key_info is None:
            raise HTTPException(status_code=401, detail=err)
        key_info = {
            **key_info,
            "key_id": "service_token",
            "name": "internal_service",
            "scopes": granted,
            "tenant_id": str(claims.get("tenant_id") or "").strip(),
            "claims_verified": bool(claims.get("claims_verified")),
        }
        return key_info
    if not ok or key_info is None:
        # D04/M4b: Drosselung ist KEIN Authentifizierungsfehler. Der
        # str-kompatible RateLimitError bleibt fuer alle alten Konsumenten
        # ein normaler Fehlertext, wird hier aber gezielt auf 429 gemappt.
        if isinstance(err, RateLimitError):
            raise HTTPException(
                status_code=429,
                detail=str(err),
                headers={"Retry-After": str(err.retry_after)},
            )
        raise HTTPException(status_code=401, detail=err, headers={"WWW-Authenticate": "Bearer"})
    return key_info


@router.post("/mcp")
@router.post("/mcp/messages")
async def mcp_streamable_http_post(request: Request):
    """Streamable HTTP (JSON-RPC 2.0) Endpunkt für Claude Desktop, Cursor & VS Code."""
    key_info = _authenticate_mcp_request(request)
    session_id = request.headers.get("mcp-session-id") or request.query_params.get("sessionId")
    # Der SSE-Endpoint-Frame uebergibt traceparent/tracestate als Query-Parameter
    # (EventSource kann keine Header senden) — hier als inbound Kontext uebernehmen.
    sse_tp = request.query_params.get("traceparent")
    if sse_tp:
        try:
            from backend.mcp_gateway import bind_incoming_trace_context
            sse_headers = {"traceparent": sse_tp}
            sse_ts = request.query_params.get("tracestate")
            if sse_ts:
                sse_headers["tracestate"] = sse_ts
            bind_incoming_trace_context(sse_headers)
        except Exception as exc:
            _archon_exc_logger.warning("[mcp_gateway] SSE-Trace-Query nicht lesbar: %s", exc)

    try:
        body = await request.json()
    except Exception:
        return JSONResponse(
            status_code=400,
            content={
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": -32700, "message": "Parse error: Ungültiges JSON."},
            },
        )

    try:
        modern = protocol.negotiate_request(body, request.headers)
    except protocol.ProtocolError as exc:
        request_id = body.get("id") if isinstance(body, dict) else None
        return JSONResponse(status_code=exc.http_status, content=exc.as_response(request_id))
    # Werkzeuge arbeiten synchron und teils minutenlang: nie auf dem Event-Loop.
    _mcp_actions.bind_loop(asyncio.get_running_loop())
    if modern:
        status, modern_resp = await asyncio.to_thread(mcp_gateway.handle_modern, body, key_info)
        with _mcp_trace_headers() as trace_headers:
            headers = dict(trace_headers)
        if modern_resp is None:
            return Response(status_code=status, headers=headers)
        return JSONResponse(status_code=status, content=modern_resp, headers=headers)

    # Batch-Support
    if isinstance(body, list):
        if not body:
            return JSONResponse(
                status_code=400,
                content={
                    "jsonrpc": "2.0",
                    "id": None,
                    "error": {"code": -32600, "message": "Invalid Request: Leerer Batch."},
                },
            )
        responses: List[Dict[str, Any]] = []
        active_sid = session_id
        for item in body:
            resp_obj, active_sid = await asyncio.to_thread(
                mcp_gateway.handle_jsonrpc, item, key_info, active_sid
            )
            if resp_obj is not None:
                responses.append(resp_obj)
        with _mcp_trace_headers() as trace_headers:
            headers = dict(trace_headers)
            if active_sid:
                headers["Mcp-Session-Id"] = active_sid
        if not responses:
            return Response(status_code=202, headers=headers)
        return JSONResponse(status_code=200, content=responses, headers=headers)

    resp_obj, active_sid = await asyncio.to_thread(
        mcp_gateway.handle_jsonrpc, body, key_info, session_id
    )
    with _mcp_trace_headers() as trace_headers:
        headers = dict(trace_headers)
        if active_sid:
            headers["Mcp-Session-Id"] = active_sid
    if resp_obj is None:
        return Response(status_code=202, headers=headers)
    return JSONResponse(status_code=200, content=resp_obj, headers=headers)


@router.get("/mcp")
@router.get("/mcp/sse")
async def mcp_sse_stream(request: Request):
    """Server-Sent Events (SSE) Stream für MCP-Server-Benachrichtigungen."""
    _authenticate_mcp_request(request)
    session_id = request.headers.get("mcp-session-id") or mcp_gateway.sessions.create()
    initial_tp = ""

    async def _event_generator():
        # M5: Trace-Kontext IM Generator oeffnen — der Kontext der
        # StreamingResponse-Header ist beim Generator-Lauf bereits zurückgesetzt.
        use_trace_context: Any = None
        try:
            from backend.trace_context import use_trace_context as _use_trace_context
            use_trace_context = _use_trace_context
        except Exception as exc:
            _archon_exc_logger.warning("[mcp_gateway] Trace-Kontext nicht verfügbar: %s", exc)
        ctx = use_trace_context(
            traceparent=initial_tp, tracestate=trace_headers.get("tracestate")
        ) if (use_trace_context is not None and initial_tp) else contextlib.nullcontext()
        try:
            with ctx:
                frame = _sse_frame_trace()
                query = f"sessionId={session_id}"
                if frame.get("traceparent"):
                    query += f"&traceparent={quote(frame['traceparent'], safe='')}"
                if frame.get("tracestate"):
                    query += f"&tracestate={quote(frame['tracestate'], safe='')}"
                yield f"event: endpoint\ndata: /mcp/messages?{query}\n\n"
                # In Test/Kurz-Requests einen initialen Keepalive liefern und sauber prüfen
                if request.query_params.get("once") == "1":
                    return
                for _ in range(120):
                    if await request.is_disconnected():
                        break
                    await asyncio.sleep(15)
                    frame = _sse_frame_trace()
                    yield f"event: keepalive\ndata: {json.dumps(frame)}\n\n"
        except asyncio.CancelledError as _exc:
            _archon_exc_logger.warning(
                "[mcp_gateway] SSE-Stream abgebrochen (trace_id=%s): %s",
                trace_headers.get("X-Trace-Id") or "", _exc,
            )
            raise

    with _mcp_trace_headers() as trace_headers:
        initial_tp = str(trace_headers.get("traceparent") or "")
        return StreamingResponse(
            _event_generator(),
            media_type="text/event-stream",
            headers={
                **trace_headers,
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "Mcp-Session-Id": session_id,
            },
        )


@router.delete("/mcp")
async def mcp_delete_session(request: Request):
    """Beendet eine aktive MCP-Session."""
    _authenticate_mcp_request(request)
    session_id = request.headers.get("mcp-session-id")
    if not session_id:
        raise HTTPException(status_code=400, detail="Mcp-Session-Id Header erforderlich.")
    removed = mcp_gateway.sessions.delete(session_id)
    return {"status": "closed" if removed else "not_found", "session_id": session_id}


@router.get("/mcp/info")
def mcp_gateway_info(request: Request):
    """Liefert Client-Konfigurationsbeispiele für Claude Desktop, Cursor & VS Code."""
    base_url = str(request.base_url).rstrip("/")
    mcp_url = f"{base_url}/mcp"
    tools = mcp_gateway.get_tool_definitions()
    return {
        "status": "ready",
        "server": mcp_gateway.server_name,
        "version": mcp_gateway.server_version,
        "endpoint": mcp_url,
        "sse_endpoint": f"{base_url}/mcp/sse",
        "tool_count": len(tools),
        "tools": [t["name"] for t in tools],
        "clients": {
            # Claude Desktop startet lokale Server nur per Befehl, daher die stdio-Brücke.
            "claude_desktop": {
                "mcpServers": {
                    "archon-os": {
                        "command": "python",
                        "args": ["scripts/archon_mcp_server.py", "--stdio"],
                        "env": {"ARCHON_MCP_API_KEY": "archon_live_YOUR_API_KEY", "ARCHON_MCP_URL": mcp_url},
                    }
                }
            },
            "claude_code": {
                "mcpServers": {
                    "archon-os": {
                        "type": "http",
                        "url": mcp_url,
                        "headers": {"Authorization": "Bearer archon_live_YOUR_API_KEY"},
                    }
                }
            },
            "cursor": {
                "mcpServers": {
                    "archon-os": {
                        "url": mcp_url,
                        "headers": {"Authorization": "Bearer archon_live_YOUR_API_KEY"},
                    }
                }
            },
            "vscode": {
                "servers": {
                    "archon-os": {
                        "type": "http",
                        "url": mcp_url,
                        "headers": {"Authorization": "Bearer archon_live_YOUR_API_KEY"},
                    }
                }
            },
        },
    }


def _card_app_version() -> str:
    try:
        from backend.system_updater import get_system_version_info

        info = get_system_version_info()
        return str(info.get("version") or "0.0.0")
    except Exception:
        return "0.0.0"


def _card_zero_egress_active() -> bool:
    try:
        from backend.privacy_router import get_privacy_config

        cfg = get_privacy_config()
        return bool(cfg.get("zero_egress_strict") or cfg.get("local_only"))
    except Exception:
        return False


@router.get("/.well-known/agent-card.json")
def a2a_agent_card(request: Request) -> JSONResponse:
    """M120 (Phase 1+2): Rein lesende A2A-Discovery-Agent-Card (ohne Secrets/Prompts)."""
    from backend.a2a_agent_card import build_agent_card

    trust_proxy = os.environ.get("ARCHON_TRUST_PROXY_HEADERS", "").strip() == "1"
    card = build_agent_card(
        base_url=str(request.base_url),
        version=_card_app_version(),
        zero_egress_active=_card_zero_egress_active(),
        trust_proxy_headers=trust_proxy,
    )
    return JSONResponse(content=card, headers={"Cache-Control": "no-store"})


class A2ATaskSubmitBody(BaseModel):
    sender_agent: str = Field(..., min_length=1, max_length=120)
    prompt: str = Field(..., min_length=1, max_length=8000)
    skill_id: str = Field("general", max_length=120)
    on_behalf_of: str = Field("", max_length=160)
    payload: Dict[str, Any] = Field(default_factory=dict)
    priority: str = Field("normal", max_length=24)
    requires_hitl: Optional[bool] = None


class A2ATaskDecisionBody(BaseModel):
    decision: str = Field(..., pattern="^(approve|reject)$")
    note: str = Field("", max_length=1000)


@router.post("/api/a2a/tasks")
def api_a2a_submit_task(body: A2ATaskSubmitBody, request: Request):
    """M120 Phase 2: A2A-Task-Ingress (fail-closed Opt-in + HITL-Gate)."""
    from backend.a2a_task_ingress import is_a2a_ingress_enabled, submit_a2a_task

    if not is_a2a_ingress_enabled():
        raise HTTPException(
            status_code=503,
            detail="A2A_INGRESS_DISABLED: Setze ARCHON_A2A_INGRESS_ENABLED=1 zum Aktivieren.",
        )
    try:
        task = submit_a2a_task(
            sender_agent=body.sender_agent,
            prompt=body.prompt,
            skill_id=body.skill_id,
            on_behalf_of=body.on_behalf_of,
            payload=body.payload,
            priority=body.priority,
            requires_hitl=body.requires_hitl,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"ok": True, "task": task}


@router.get("/api/a2a/tasks")
def api_a2a_list_tasks(limit: int = 50, state: Optional[str] = None):
    """M120 Phase 2: Listet eingegangene A2A-Tasks inkl. HITL-Status."""
    from backend.a2a_task_ingress import list_a2a_tasks

    tasks = list_a2a_tasks(limit=limit, state=state)
    return {"tasks": tasks, "count": len(tasks)}


@router.get("/api/a2a/tasks/{task_id}")
def api_a2a_get_task(task_id: str):
    """M120 Phase 2: Liest Status eines einzelnen A2A-Tasks."""
    from backend.a2a_task_ingress import get_a2a_task

    task = get_a2a_task(task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="A2A-Task nicht gefunden")
    return {"task": task}


@router.post("/api/a2a/tasks/{task_id}/decision")
def api_a2a_decide_task(task_id: str, body: A2ATaskDecisionBody, request: Request):
    """M120 Phase 2: HITL-Freigabe oder Ablehnung fuer einen A2A-Task."""
    from archon.routers._rbac import require_admin_or_503, require_session_actor
    from backend.a2a_task_ingress import decide_a2a_task

    require_admin_or_503(request)
    actor = require_session_actor(request)
    try:
        task = decide_a2a_task(task_id, decision=body.decision, decision_by=actor, note=body.note)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if task is None:
        raise HTTPException(status_code=404, detail="A2A-Task nicht gefunden")
    return {"ok": True, "task": task}
