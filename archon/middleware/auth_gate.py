"""Tenant-Context- und Auth-Gate-Middlewares (M3 aus main.py).

Reine Extraktion nach dem S3-Muster (Call-Time-Dependency-Injection):
* Kein Rueckimport auf ``main``.
* ``_get_service_token`` und ``_request_has_service_token`` bleiben physisch in
  ``main.py`` (D2 §295) und werden zur Aufrufzeit ueber ``AuthGateDeps`` gereicht.
* Die ``@app.middleware("http")``-Registrierungen bleiben an exakt ihrer alten
  Position in ``main.py`` (vor CORS, Rate-Limit und TraceContext).
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import inspect
import logging
import os
import re
from typing import Any, Callable, Dict, NamedTuple, Set, Tuple

from fastapi import Request
from fastapi.responses import JSONResponse, RedirectResponse

from archon.services import automation_token
from backend.mcp_generic import PRINCIPAL as MCP_PRINCIPAL

logger = logging.getLogger("archon_os")


class AuthGateDeps(NamedTuple):
    """Zur Aufrufzeit injizierte Auth-/Policy-Abhaengigkeiten aus main.py."""

    # M8a liefert einen scope-faehigen Checker; der D2-Ein-Argument-Contract
    # bleibt zur Laufzeit kompatibel (siehe _checker_accepts_scope).
    request_has_service_token: Callable[..., bool]
    auth_unavailable_response: Callable[[], JSONResponse]
    auth_public_exact: Set[str]
    auth_public_prefixes: Tuple[str, ...]
    auth_api_prefixes: Tuple[str, ...]
    auth_protected_prefixes: Tuple[str, ...]


_AUDIT_EXPORT_PATHS = frozenset({
    "/api/operations/gdpr/audit-log",
    "/api/operations/gdpr/verify",
})
_AUDIT_EXPORT_SCOPE = "audit_export:read"
# M8b/M8a: der Ingress-Zaun verlangt den signierten Scope aus dem
# Service-Token-Issuer (main.py). "audit_export:read" ist dort kein Scope —
# der geprüfte Mindestscope für Audit-Exporte ist "admin_full".
_AUDIT_EXPORT_REQUIRED_SCOPE = "admin_full"


def _checker_accepts_scope(checker: Callable[..., bool]) -> bool:
    """D2-Contract (`Callable[[Request], bool]`) vs. M8a-Scope-Vertrag."""
    try:
        params = list(inspect.signature(checker).parameters.values())
    except (TypeError, ValueError):
        return False
    return any(
        p.name == "required_scope" or p.kind == inspect.Parameter.VAR_KEYWORD
        for p in params
    )


def _has_scoped_service_audit_export(headers: Dict[str, str]) -> bool:
    """Explizit scopes Service-Token-Quittung (HMAC über den Token selbst).

    Der globale Service-Token trägt keine Rollen/Scopes. Ein Audit-Export
    darf deshalb nur mit einer bewusst gesetzten, an diesen Token gebundenen
    Scope-Quittung erfolgen — nicht mit dem nackten Token. Andere
    Service-Token-Pfade bleiben unberührt, da dieser Zaun nur auf
    ``_AUDIT_EXPORT_PATHS`` greift.
    """
    token = str(headers.get("x-archon-service-token") or "").strip()
    scope = str(headers.get("x-archon-service-scope") or "").strip().lower()
    proof = str(headers.get("x-archon-service-scope-proof") or "").strip().lower()
    if not token or scope != _AUDIT_EXPORT_SCOPE or not proof:
        return False
    expected = hmac.new(
        token.encode("utf-8"), scope.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(proof, expected)


def _guard_audit_export(request: Request, deps: AuthGateDeps) -> Any:
    """Welle F1c / F04-04 / M4b: Admin-Zaun + Mandantenbindung am Audit-Export.

    Ein Service-Token allein ist keine Autorisierung. Der Export ist nur
    erlaubt mit (a) verifiziertem Admin-Actor/Rolle aus dem Auth-Kontext oder
    (b) explizit scopes Service-Token mit HMAC-Quittung. Alles andere ist
    fail-closed 403. Die Router-Datei und die GDPR-Engine liegen ausserhalb
    dieses Scopes; der ingress-seitige Zaun verhindert hier bereits
    Lesezugriff durch Operatoren und mandantenuebergreifende Abfragen.
    """
    if request.url.path not in _AUDIT_EXPORT_PATHS:
        return None
    headers = {str(k).lower(): v for k, v in (request.headers.items() if hasattr(request.headers, "items") else [])}
    checker = deps.request_has_service_token
    scope_aware = _checker_accepts_scope(checker)
    # M8b: der Bypass ist weg. Wo der injizierte Checker Scopes unterstützt
    # (Produktionspfad aus main.py), wird NUR noch der geprüfte Scope aus den
    # signierten Claims verlangt — kein ungescopter Aufruf mehr. Die
    # HMAC-Quittung allein ist vom Tokeninhaber erzeugbar und zählt dort nicht.
    # Der Ein-Argument-Contract bleibt als Kompatibilitätspfad für alte
    # Injektionen erhalten.
    is_service_scoped = (
        bool(checker(request, required_scope=_AUDIT_EXPORT_REQUIRED_SCOPE))
        if scope_aware else False
    )
    is_service = is_service_scoped if scope_aware else bool(checker(request))
    service_header_present = bool(headers.get("x-archon-service-token"))
    user = getattr(request.state, "user", None) or {}
    role = str(user.get("role", "")).strip().lower()
    actor = str(
        user.get("username") or user.get("user_id") or user.get("actor") or ""
    ).strip()
    verified_admin = bool(actor and role == "admin")
    scoped_service = (
        is_service and _has_scoped_service_audit_export(headers)
    ) if not scope_aware else False

    service_allowed = is_service_scoped if scope_aware else (
        is_service and (verified_admin or scoped_service)
    )
    session_allowed = verified_admin if scope_aware else (
        role == "admin" and not is_service
    )
    if not service_allowed and not session_allowed:
        untrusted_token = is_service or service_header_present
        error = (
            "audit_export_service_token_forbidden" if untrusted_token
            else "audit_export_forbidden"
        )
        detail = (
            "Audit-Export erfordert ein verifiziertes Service-Token mit dem Scope "
            "admin_full oder einen verifizierten Admin-Actor."
            if untrusted_token else
            "Audit-Export ist ausschliesslich Administratoren vorbehalten."
        )
        return JSONResponse(status_code=403, content={"error": error, "detail": detail})
    header_tenant = str(headers.get("x-tenant-id") or headers.get("x-company-id") or "").strip()
    if not header_tenant:
        return JSONResponse(
            status_code=403,
            content={
                "error": "audit_export_tenant_required",
                "detail": "Audit-Export erfordert einen expliziten Mandanten-Header.",
            },
        )
    session_tenant = str(user.get("tenant_id") or user.get("company_id") or "").strip()
    if session_tenant and session_tenant.lower() != header_tenant.lower():
        return JSONResponse(
            status_code=403,
            content={
                "error": "audit_export_tenant_mismatch",
                "detail": "Audit-Export darf nur den aktiven Mandanten betreffen.",
            },
        )
    return None


async def run_tenant_context_middleware(
    request: Request,
    call_next: Callable[[Request], Any],
    deps: AuthGateDeps,
) -> Any:
    """Bindet optionalen Mandanten-Header (X-Tenant-Id / X-Company-Id) request-lokal via ContextVar."""
    denied = _guard_audit_export(request, deps)
    if denied is not None:
        return denied
    response = None
    hdr_tid = (request.headers.get("X-Tenant-Id") or request.headers.get("X-Company-Id") or "").strip()
    if not hdr_tid:
        from backend.tenant_context import reset_request_tenant, set_request_tenant
        from backend.tenant_context import tenant_context as _tc

        _tok = set_request_tenant(_tc.get_active_tenant_id())
        try:
            response = await call_next(request)
        finally:
            reset_request_tenant(_tok)
    else:
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", hdr_tid):
            return JSONResponse(
                status_code=400,
                content={"error": "invalid_tenant_id", "detail": "X-Tenant-Id ist ungueltig."},
            )
        _user = getattr(request.state, "user", None) or {}
        _role = str(_user.get("role", "")).strip().lower()
        _is_service = deps.request_has_service_token(request)
        if not _is_service and _role != "admin":
            return JSONResponse(
                status_code=403,
                content={
                    "error": "tenant_forbidden",
                    "detail": "Mandantenwechsel per Header ist nur Admins und Service-Tokens erlaubt.",
                },
            )
        try:
            from backend.tenant_context import (
                reset_request_tenant,
                set_request_tenant,
                tenant_context,
            )

            known = False
            try:
                mgr = tenant_context._get_corporate_manager()
                companies = (await asyncio.to_thread(mgr.list_companies)) or []
                known = any(
                    str(c.get("id") or "").strip().lower() == hdr_tid.lower()
                    for c in companies
                    if isinstance(c, dict)
                )
            except Exception:
                known = False
            if not known and hdr_tid.lower() != "default":
                return JSONResponse(
                    status_code=403,
                    content={
                        "error": "tenant_not_found",
                        "detail": "X-Tenant-Id referenziert keinen bekannten Mandanten.",
                    },
                )
            tok = set_request_tenant(hdr_tid)
            try:
                response = await call_next(request)
            finally:
                reset_request_tenant(tok)
        except Exception as err:
            logger.error(f"[Tenant] Kontext konnte nicht gesetzt werden: {err}")
            return deps.auth_unavailable_response()
    if response is None:
        response = await call_next(request)
    if request.url.path == "/static/sw_calendar.js":
        response.headers["Service-Worker-Allowed"] = "/"
    try:
        from backend.api_surface_telemetry import api_surface_telemetry

        api_surface_telemetry.record_request(request, getattr(response, "status_code", 200))
    except Exception:
        pass
    return response


_PROXY_HEADERS = ("x-forwarded-for", "x-forwarded-host", "x-real-ip", "forwarded")


def _is_proxied_metrics(request: Request) -> bool:
    """/metrics ist nur fuer direkte lokale Abnehmer (Prometheus) offen.

    Caddy setzt X-Forwarded-For immer selbst; ueber die Server-Adresse gilt
    damit die normale Anmeldung.
    """
    return request.url.path == "/metrics" and any(h in request.headers for h in _PROXY_HEADERS)


def _is_public(path: str, deps: AuthGateDeps, is_forced_api: bool) -> bool:
    if path == "/.well-known/agent-card.json" and os.environ.get("ARCHON_A2A_CARD_PUBLIC", "").strip() == "1":
        return True
    if path in ("/mcp", "/mcp/sse", "/mcp/messages"):
        return True
    return not is_forced_api and (path in deps.auth_public_exact or path.startswith(deps.auth_public_prefixes))


def _adopt_mcp_user(request: Request) -> bool:
    """Nur der MCP-Aufruf in diesem Prozess setzt das; Rechte und Freigabe sind dort geprueft."""
    mcp_user = (getattr(request, "scope", None) or {}).get(MCP_PRINCIPAL)
    if mcp_user:
        request.state.user = dict(mcp_user)
    return bool(mcp_user)


async def run_auth_gate_middleware(
    request: Request,
    call_next: Callable[[Request], Any],
    deps: AuthGateDeps,
) -> Any:
    """Blockt API-Aufrufe ohne gueltige Session, sobald Multi-User aktiv ist (fail-closed)."""
    if _adopt_mcp_user(request):
        return await call_next(request)
    try:
        from backend.auth_service import auth_service as _auth

        auth_enabled = _auth.is_auth_enabled()
    except Exception as err:
        logger.error(f"[Auth] Gate kann die Konfiguration nicht lesen: {err}")
        return deps.auth_unavailable_response()

    if not auth_enabled:
        return await call_next(request)

    path = request.url.path
    is_forced_api = path.startswith(deps.auth_api_prefixes) or _is_proxied_metrics(request)
    if _is_public(path, deps, is_forced_api):
        return await call_next(request)

    n8n_allowed = automation_token.check(request)
    if n8n_allowed is not None:
        return await call_next(request) if n8n_allowed else automation_token.denied()

    is_write_method = request.method in ("POST", "PUT", "DELETE", "PATCH")
    if is_write_method and _checker_accepts_scope(deps.request_has_service_token):
        # B-11 (WP-1): Ein reiner Legacy-Bearer (read_only) darf keine Write-Routen
        # am zentralen Auth-Gate passieren. Nur explizit signierte Write-Scopes
        # duerfen schreibend durch — unabhaengig von Router-Dependencies.
        if (
            deps.request_has_service_token(request, required_scope="kanban_rw")
            or deps.request_has_service_token(request, required_scope="agent_execute")
            or deps.request_has_service_token(request, required_scope="admin_full")
        ):
            return await call_next(request)
        if deps.request_has_service_token(request):
            return JSONResponse(
                status_code=403,
                content={
                    "error": "forbidden",
                    "detail": "Service-Token besitzt keinen Schreib-Scope (nur read_only).",
                },
            )
    elif deps.request_has_service_token(request):
        return await call_next(request)

    token = ""
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
    elif "x-archon-session" in request.headers:
        token = request.headers.get("x-archon-session", "").strip()
    elif "archon_session" in request.cookies:
        token = request.cookies.get("archon_session", "").strip()

    verified = False
    try:
        # Die Ratenbegrenzung hat dieselbe Session in derselben Anfrage schon geprueft.
        known_token, known_user = getattr(request.state, "verified_session", ("", None))
        if token and known_token == token:
            session_user = known_user
        else:
            session_user = (await asyncio.to_thread(_auth.verify_session, token)) if token else None
        if session_user:
            session_user["auth_enabled"] = True
            request.state.user = session_user
            user_role = str(session_user.get("role", "")).strip().lower()
            if (
                request.method in ("POST", "PUT", "DELETE", "PATCH")
                and user_role in ("viewer", "anonymous", "")
                and not path.startswith("/api/auth/")
            ):
                return JSONResponse(
                    status_code=403,
                    content={
                        "error": "forbidden",
                        "detail": f"Nur Administratoren oder Operatoren duerfen schreibende Aktionen ausfuehren (erkannte Rolle: {user_role or 'anonymous'}).",
                    },
                )
            verified = True
    except Exception as err:
        logger.error(f"[Auth] Session-Prüfung fehlgeschlagen: {err}")
        return deps.auth_unavailable_response()
    if verified:
        # Ausserhalb des try: Ein Fehler in der Route selbst ist kein Fehler der Anmeldung.
        return await call_next(request)

    if path.startswith("/api/") or is_forced_api:
        return JSONResponse(
            status_code=401,
            content={"error": "unauthorized", "detail": "Login erforderlich", "login_url": "/login"},
        )
    if path.startswith(deps.auth_protected_prefixes):
        return RedirectResponse(url=f"/login?next={path}", status_code=307)
    return RedirectResponse(url=f"/login?next={path}", status_code=307)
