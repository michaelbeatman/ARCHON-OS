"""Runtime-Endpoints, Middleware-Installer und Lifecycle-Hooks fuer main.py (M4).

Kapselt:
- ``TraceContextMiddleware``, ``install_cors_middleware``, ``install_rate_limit_middleware``
- ``sse_events_stream`` (SSE-Push-Stream)
- ``HealingAttemptPayload`` & ``run_task_healing``
- ``on_startup_drain_recovery``, ``on_shutdown_graceful``, ``_cancel_tracked_tasks``,
  ``_warm_hermes_skill_caches``, ``_assert_router_health``

Alle zustandstragenden Contracts aus ``main.py`` (``_STARTUP_RECOVERY_FAILED``,
``_ROUTER_LOAD_ERRORS``, ``_reset_loops_started``) werden per S3-Call-Time-Injektion
bereitgestellt.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import secrets
import sys
import threading
import time
from typing import Any, AsyncIterator, Callable, Dict, List, NamedTuple, Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.base import BaseHTTPMiddleware

from archon.core.hermes_parking import sync_parked_profiles_on_startup
from archon.core.profiles_ssot import get_agent_profiles_ssot_path
from archon.core.runtime import subscribe_events, unsubscribe_events
from backend.trace_context import current_span_id as _current_span_id
from backend.trace_context import current_trace_id as _current_trace_id
from backend.trace_context import extract_headers as _extract_traceparent
from backend.trace_context import forced_audit_sampling as _forced_audit_sampling
from backend.trace_context import format_traceparent as _format_traceparent
from backend.trace_context import parse_traceparent as _parse_traceparent
from backend.trace_context import response_trace_headers as _response_trace_headers
from backend.trace_context import should_sample as _should_sample
from backend.trace_context import start_trace as _start_trace

logger = logging.getLogger("archon_os")


class RuntimeEndpointsDeps(NamedTuple):
    startup_recovery_failed: list[dict[str, Any]]
    router_load_errors: list[str]
    reset_loops_started: Callable[[], None]


_DEPS_PROVIDER: Optional[Callable[[], RuntimeEndpointsDeps]] = None


def register_runtime_endpoints_deps_provider(
    provider: Callable[[], RuntimeEndpointsDeps],
) -> None:
    """Registriert den Call-Time-Dependency-Provider aus main.py (S3)."""
    global _DEPS_PROVIDER
    _DEPS_PROVIDER = provider


def _deps() -> RuntimeEndpointsDeps:
    if _DEPS_PROVIDER is None:
        raise RuntimeError(
            "RuntimeEndpointsDeps provider not registered "
            "(call register_runtime_endpoints_deps_provider first)"
        )
    return _DEPS_PROVIDER()


_AUDIT_PATH_PREFIXES = (
    "/api/decisions",
    "/api/audit",
    "/api/permission-gates",
    "/api/hitl",
)


def _is_audit_path(path: str) -> bool:
    """F5c/D16: HTTP-Chokepoints, an denen Audit/HITL Sampling 1.0 erzwingt."""
    return str(path or "").startswith(_AUDIT_PATH_PREFIXES)


# Lebenszeichen und ausgelieferte Dateien: erfolgreich sagen sie nichts aus,
# machten aber den groessten Teil der Aufzeichnung aus. Fehler (5xx) werden
# weiterhin festgehalten.
_UNTRACED_PATHS = frozenset({"/livez", "/readyz", "/health", "/metrics", "/favicon.ico"})
_UNTRACED_PREFIXES = ("/static/", "/assets/")


def _is_untraced(request: Request) -> bool:
    path = request.url.path
    return request.method in ("GET", "HEAD") and (
        path in _UNTRACED_PATHS or path.startswith(_UNTRACED_PREFIXES)
    )


def _finish_ingress_trace(status_code: int) -> None:
    """WELLE-34: beendet die HTTP-Trace (sonst bliebe sie RUNNING, ohne Export).

    Geschrieben wird gesammelt im Hintergrund, siehe ``backend/trace_ingress.py``.
    """
    tid = _current_trace_id()
    if not tid:
        return
    try:
        from backend.otel_tracer import tracer

        tracer.ingress.end(tid, "ERROR" if int(status_code) >= 500 else "OK")
    except Exception as exc:  # Tracing darf keinen Request zerstoeren
        logger.debug("[Trace] Ingress-Trace konnte nicht beendet werden: %s", exc)


def _record_ingress_root_span(request: Request) -> None:
    """F5c/D16: persistiert die eingehende Span-ID als echte Root-Zeile.

    Ohne diese Zeile zeigen alle Child-Spans auf eine parentSpanId, die es in
    ``otel_spans`` nie gibt (Audit D16/HIGH, Befund 1).
    """
    tid, sid = _current_trace_id(), _current_span_id()
    if not tid or not sid:
        return
    try:
        from backend.otel_tracer import tracer

        tracer.ingress.begin(
            tid,
            sid,
            f"http.{str(request.method).lower()}.{request.url.path}",
            {
                "http.method": str(request.method),
                "http.route": str(request.url.path),
                "incoming_span": sid,
            },
        )
    except Exception as exc:
        # Nichts laeuft still ins Leere: Root-Span-Verlust ist sichtbar.
        logger.warning("[Trace] Root-Span am Ingress fehlgeschlagen: %s", exc)


def _flush_ingress_traces() -> None:
    try:
        from backend.otel_tracer import tracer

        tracer.ingress.flush()
    except Exception as exc:
        logger.warning("[Trace] Audit-Trace nicht sofort geschrieben: %s", exc)


class TraceContextMiddleware(BaseHTTPMiddleware):
    """Audit D16/HIGH: W3C Trace Context an der Systemgrenze (aeusserste Schicht)."""

    async def dispatch(self, request: Request, call_next: Callable[..., Any]) -> Any:
        # F5c/D16: Audit-/HITL-Pfade hart mit Sampling 1.0 — auch bei
        # eingehendem traceparent "...-00" oder always_off.
        is_audit = _is_audit_path(request.url.path)
        untraced = _is_untraced(request)
        audit_ctx = _forced_audit_sampling() if is_audit else contextlib.nullcontext()
        with audit_ctx:
            incoming_tp = _extract_traceparent(request.headers)
            _start_trace(incoming_tp)
            if not untraced:
                _record_ingress_root_span(request)
            # WELLE-17: bei eingehendem traceparent eine eigene Server-Span-ID
            # in den Antwort-Header setzen, ohne einen extra hop-Span zu schreiben.
            has_incoming_tp = bool(
                request.headers.get("traceparent") and _parse_traceparent(incoming_tp)
            )
            response = await call_next(request)
            # WELLE-34: Trace erst hier beenden (statusabhaengig) — sonst bleibt
            # jeder HTTP-Trace RUNNING und der Export laeuft nie.
            if untraced and response.status_code >= 500:
                _record_ingress_root_span(request)
                untraced = False
            if not untraced:
                _finish_ingress_trace(response.status_code)
            if is_audit:
                await asyncio.to_thread(_flush_ingress_traces)
            try:
                from backend.metrics_collector import record_trace_exemplar

                record_trace_exemplar(
                    "archon_agent_dispatches_total",
                    labels={"route": request.url.path, "status": response.status_code},
                )
            except Exception as _exemplar_exc:
                logger.debug("[Trace] Exemplar nicht aufgezeichnet: %s", _exemplar_exc)
            resp_headers = _response_trace_headers(dict(response.headers))
            if has_incoming_tp and _current_trace_id():
                resp_headers["traceparent"] = _format_traceparent(
                    _current_trace_id(), secrets.token_hex(8), _should_sample()
                )
            for key, value in resp_headers.items():
                response.headers[key] = value
            logger.info(
                "[HTTP] %s %s -> %s trace_id=%s",
                request.method,
                request.url.path,
                response.status_code,
                _current_trace_id() or "-",
            )
            return response


_MUTATING_HTTP_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_EMBED_PROXY_PREFIXES = ("/n8n-proxy", "/omniroute-proxy", "/anythingllm-proxy")


def _configured_allowed_origins() -> List[str]:
    origins = [
        "http://localhost:8501",
        "http://127.0.0.1:8501",
        "http://localhost:3005",
        "http://127.0.0.1:3005",
        "http://localhost:8787",
        "http://127.0.0.1:8787",
    ]
    for env_key in ("ARCHON_CORS_ORIGINS", "ARCHON_PASSKEY_ORIGINS"):
        for item in os.environ.get(env_key, "").split(","):
            clean = item.strip().rstrip("/")
            if clean and clean not in origins:
                origins.append(clean)
    domain = os.environ.get("ARCHON_DOMAIN", "").strip().rstrip("/")
    if domain:
        origin = domain if "://" in domain else f"https://{domain}"
        if origin not in origins:
            origins.append(origin)
    return origins


def _is_cookie_csrf_blocked(method: str, headers_map: Dict[str, str]) -> bool:
    """Prueft Origin/Sec-Fetch-Site fuer zustandsaendernde Cookie-Anfragen (WP-3 H-05)."""
    if method not in _MUTATING_HTTP_METHODS or "archon_session=" not in headers_map.get("cookie", ""):
        return False
    from urllib.parse import urlparse

    if headers_map.get("sec-fetch-site", "").strip().lower() == "cross-site":
        return True
    origin = headers_map.get("origin", "").strip()
    if not origin:
        return False
    orig_clean = origin.rstrip("/").lower()
    orig_host = (urlparse(origin).netloc or "").strip().lower()
    req_host = headers_map.get("host", "").strip().lower()
    allowed = {o.lower() for o in _configured_allowed_origins()}
    return orig_clean not in allowed and (not req_host or orig_host != req_host)


def _is_https_request(scope: Dict[str, Any], headers_map: Dict[str, str]) -> bool:
    if scope.get("scheme") == "https":
        return True
    trusted_proxies = {
        p.strip().lower()
        for p in os.environ.get("ARCHON_TRUSTED_PROXIES", "").split(",")
        if p.strip()
    }
    client = scope.get("client")
    client_host = str(client[0]).lower() if isinstance(client, (tuple, list)) and client else ""
    return bool(trusted_proxies and client_host in trusted_proxies) and (
        headers_map.get("x-forwarded-proto", "").strip().lower() == "https"
    )


def _apply_security_headers(
    raw_out_headers: Any, *, is_embed_proxy: bool, is_https: bool
) -> List[tuple[bytes, bytes]]:
    out_headers = list(raw_out_headers or [])
    present = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in out_headers}

    def _add(name: str, value: str) -> None:
        if name.lower() not in present:
            out_headers.append((name.lower().encode("latin-1"), value.encode("latin-1")))
            present[name.lower()] = value

    _add("x-content-type-options", "nosniff")
    _add("referrer-policy", "strict-origin-when-cross-origin")
    _add("permissions-policy", "camera=(), geolocation=(), payment=()")
    if not is_embed_proxy:
        _add("x-frame-options", "SAMEORIGIN")
        if "text/html" in present.get("content-type", "").lower():
            _add("content-security-policy", "frame-ancestors 'self'; base-uri 'self'; object-src 'none'")
    if is_https:
        _add("strict-transport-security", "max-age=31536000; includeSubDomains")
    return out_headers


class SecurityHeadersAndCsrfMiddleware:
    """WP-3 H-05: Reine ASGI-Middleware fuer Security-Header und Cookie-CSRF-Schutz."""

    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: Dict[str, Any], receive: Any, send: Any) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        method = str(scope.get("method") or "GET").upper()
        path = str(scope.get("path") or "")
        headers_map = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in (scope.get("headers") or [])
        }
        if _is_cookie_csrf_blocked(method, headers_map):
            resp = JSONResponse(
                status_code=403,
                content={"error": "csrf_origin_rejected", "detail": "Cross-Site-Anfrage mit Session-Cookie blockiert."},
            )
            await resp(scope, receive, send)
            return

        is_embed_proxy = any(path == p or path.startswith(p + "/") for p in _EMBED_PROXY_PREFIXES)
        is_https = _is_https_request(scope, headers_map)

        async def _send_with_headers(message: Dict[str, Any]) -> None:
            if message.get("type") == "http.response.start":
                message = {
                    **message,
                    "headers": _apply_security_headers(
                        message.get("headers"), is_embed_proxy=is_embed_proxy, is_https=is_https
                    ),
                }
            await send(message)

        await self.app(scope, receive, _send_with_headers)


def install_security_headers_middleware(app: FastAPI) -> None:
    """Installiert Security-Header- und Cookie-CSRF-Schutz (WP-3 H-05)."""
    app.add_middleware(SecurityHeadersAndCsrfMiddleware)


def install_cors_middleware(app: FastAPI) -> None:
    """CORS muss AUSSERHALB des Auth-Gates liegen."""
    # WP-3 H-05: Security-Header & Cookie-CSRF innerhalb von CORS einhaengen
    # (so enthaelt auch main.py die Middleware ohne dortige E402-Altlasten zu beruehren).
    app.add_middleware(SecurityHeadersAndCsrfMiddleware)
    # WP-3 H-05: keine breite LAN-HTTP-Wildcard-Regex (192.168.*/10.*) mehr bei
    # allow_credentials=True. LAN-/Domain-Ziele explizit ueber ARCHON_CORS_ORIGINS,
    # ARCHON_PASSKEY_ORIGINS oder ARCHON_DOMAIN freigeben; dynamische Desktop-Ports
    # bleiben fuer localhost/127.0.0.1 erlaubt.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_configured_allowed_origins(),
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Requested-With",
            "Accept",
            "Origin",
            # D16-M1: Trace-Kontext muss auch die Browser-Grenze ueberqueren.
            # Ohne diese Eintraege scheitert die Preflight an traceparent/
            # tracestate/X-Trace-Id und der Antwortkontext bleibt fuer JS unsichtbar.
            "traceparent",
            "tracestate",
            "X-Trace-Id",
        ],
        expose_headers=[
            "traceparent",
            "tracestate",
            "X-Trace-Id",
        ],
    )


def install_rate_limit_middleware(app: FastAPI) -> None:
    """Rate-Limit AUSSERHALB des Auth-Gates registrieren."""
    try:
        from utils.rate_limit import RateLimitMiddleware
        from utils.rate_limit import _env_int as _rl_env_int

        app.add_middleware(RateLimitMiddleware)
        logger.info(
            "[RateLimit] aktiv (Standard %s/min, strikt %s/min)",
            _rl_env_int("ARCHON_RATE_LIMIT_DEFAULT", 600),
            _rl_env_int("ARCHON_RATE_LIMIT_STRICT", 20),
        )
    except Exception as _err_rl:
        logger.warning(f"[RateLimit] nicht aktiv: {_err_rl}")


async def sse_events_stream() -> StreamingResponse:
    """
    Server-Sent Events Stream für Realtime Push-Updates (Kanban, Telegram-Decisions, Ticker).
    Ersetzt clientseitiges aggressives Polling.
    """
    from archon.services.live_changes import viewer_joined, viewer_left

    async def event_generator() -> AsyncIterator[str]:
        # Erst hier anmelden: bricht der Client vorher ab, bleibt nichts zurueck.
        queue = subscribe_events()
        viewer_joined()
        try:
            yield f"data: {json.dumps({'type': 'connected', 'timestamp': time.time()})}\n\n"
            while True:
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"data: {payload}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        except asyncio.CancelledError as cancel_exc:
            logger.debug(f"[SSE] Event-Stream vom Client geschlossen: {cancel_exc}")
        finally:
            unsubscribe_events(queue)
            viewer_left()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class HealingAttemptPayload(BaseModel):
    """D-D7 (A1/A7-DELEGATED): getippter Body statt rohem Dict.

    `apply_patch` ist bewusst KEIN Feld: eine Code-S-Schreibaktion ist eine
    HITL-Entscheidung und darf nicht vom Client ueber den Body erzwungen
    werden. `extra="ignore"` verwirft einen mitgelieferten apply_patch-Wert
    still, ohne die Route zu kippen.
    """

    model_config = ConfigDict(extra="ignore")

    task_id: str = "heal-task"
    title: str = "Autonome Fehlerbehebung"
    failed_code: str = ""
    error_output: str = ""
    worker_agent: str = "hermes-coder"
    affected_file: Optional[str] = None
    attempt: int = Field(default=1, ge=1)
    max_attempts: Optional[int] = Field(default=None, ge=1)
    model: Optional[str] = None


async def run_task_healing(
    request: Request, payload: HealingAttemptPayload
) -> Any:
    """Fuehrt den Task-Self-Healing-Pfad fail-closed (HITL-Flag) aus."""
    from backend.task_self_healer import task_self_healer

    apply_patch = bool(getattr(request.state, "hitl_apply_patch", False))
    return await task_self_healer.attempt_self_healing(
        task_id=payload.task_id,
        task_title=payload.title,
        failed_code=payload.failed_code,
        error_output=payload.error_output,
        worker_agent=payload.worker_agent,
        affected_file=payload.affected_file,
        attempt=payload.attempt,
        max_attempts=payload.max_attempts,
        model=payload.model,
        apply_patch=apply_patch,
    )


async def _warm_hermes_skill_caches() -> None:
    """Skills-Caches VOR dem ersten Request warm machen (Disk -> Memory)."""

    def _warm() -> None:
        # Im selben Hintergrund-Thread: bereits inaktive Profile im Hermes-Gateway parken.
        sync_parked_profiles_on_startup(get_agent_profiles_ssot_path())
        t0 = time.time()
        try:
            from archon.routers.skills import (
                api_get_hermes_skills,
                build_skills_file_index,
            )

            build_skills_file_index()
            api_get_hermes_skills()
            print(f"[Skills-Warmup] caches warm after {time.time() - t0:.1f}s")
        except Exception as e:
            print(f"[Skills-Warmup] failed: {e}")

    threading.Thread(target=_warm, daemon=True, name="skills-warmup").start()


def on_startup_drain_recovery() -> None:
    """Task-Recovery nach Absturz; Fehler werden fuer /readyz protokolliert."""
    d = _deps()
    try:
        from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator

        res = graceful_shutdown_coordinator.auto_resume_on_startup()
        print(f"[Archon] Startup Recovery: {res}")
        failures = [
            cp
            for cp in (res.get("recovered_checkpoints") or [])
            if not (cp.get("restart") or {}).get("queued")
            and not (cp.get("restart") or {}).get("duplicate")
        ]
        if failures:
            for cp in failures:
                d.startup_recovery_failed.append(
                    {
                        "task_id": cp.get("task_id"),
                        "reason": (cp.get("restart") or {}).get("reason", "unknown"),
                        "ts": time.time(),
                    }
                )
            logger.error(
                "[Startup] %s Re(sume)-Checkpoint(s) konnten nicht enqueued werden: %s",
                len(failures),
                [cp.get("task_id") for cp in failures],
            )
    except Exception as e:
        d.startup_recovery_failed.append({"reason": str(e), "ts": time.time()})
        logger.error("[Startup] Startup Recovery Fehler: %s", e)
        print(f"[Archon] Startup Recovery Fehler: {e}", file=sys.stderr)


def _audit_shutdown_failure(action: str, detail: str, **extra: Any) -> None:
    """D07-M6: Shutdown-Fehler signiert melden; Strict-Modus bricht hart ab."""
    from backend.audit_log import _is_audit_strict, _require_audit_event

    payload: dict[str, Any] = {"detail": detail, "ts": time.time(), **extra}
    try:
        _require_audit_event(
            category="shutdown", action=action, agent_id="system", payload=payload
        )
    except RuntimeError:
        if _is_audit_strict():
            raise
        logger.error("[Shutdown] Pflicht-Event %s nicht geschrieben (Strict aus)", action)


async def on_shutdown_graceful() -> dict:
    """W3: Audit-Anker-Thread kontrolliert stoppen und Graceful Shutdown ausfuehren."""
    try:
        from backend.audit_log import chained_audit_log

        await asyncio.to_thread(chained_audit_log.stop_anchor_worker)
    except Exception as _anchor_exc:
        logger.error("[Shutdown] Audit-Anker-Stopp fehlgeschlagen: %s", _anchor_exc)
        _audit_shutdown_failure("anchor_stop_failed", str(_anchor_exc))
    try:
        from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator

        res = await graceful_shutdown_coordinator.execute_graceful_shutdown(
            reason="Server shutdown / restart"
        )
        print(f"[Archon] Graceful Shutdown ausgeführt: {res}")
        return res
    except Exception as e:
        logger.error("[Shutdown] Graceful Shutdown fehlgeschlagen: %s", e)
        print(f"[Archon] Graceful Shutdown Fehler: {e}", file=sys.stderr)
        _audit_shutdown_failure("graceful_shutdown_failed", str(e))
        return {"status": "error", "error": str(e)}


async def _cancel_tracked_tasks() -> None:
    """TaskRegistry leeren (Synthese-Kaskaden, Fan-In, Content-DAGs)."""
    d = _deps()
    try:
        from archon.core.task_registry import cancel_all

        n = await cancel_all()
        if n:
            logger.info("[Shutdown] %s registrierte Task(s) abgebrochen.", n)
    except Exception as exc:
        # D07/HIGH: ein fehlgeschlagener Cancel ist kein DEBUG-Hinweis. Das
        # Pflicht-Event wird geschrieben (Strict-Modus: Exception propagiert),
        # und die Loop-Flags bleiben gesetzt, damit nichts als "beendet" gilt.
        detail = f"{type(exc).__name__}: {exc}"
        logger.error("[Shutdown] TaskRegistry-Cancel fehlgeschlagen: %s", detail)
        _audit_shutdown_failure("task_cancel_failed", detail)
        return
    d.reset_loops_started()


def _assert_router_health() -> None:
    """Fail-closed: fehlgeschlagene Router-Imports brechen den Start ab."""
    d = _deps()
    if not d.router_load_errors:
        return
    detail = "; ".join(d.router_load_errors)
    opt_out = os.environ.get("ARCHON_ALLOW_BROKEN_ROUTERS", "").strip().lower() in (
        "1",
        "true",
        "yes",
    )
    if opt_out:
        logger.error(
            "[Router] OPT-OUT ARCHON_ALLOW_BROKEN_ROUTERS=true: %s Router(s) "
            "nicht geladen: %s",
            len(d.router_load_errors),
            detail,
        )
        return
    raise RuntimeError(
        f"[Router] {len(d.router_load_errors)} Router(s) nicht geladen: {detail}"
    )
