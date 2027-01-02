"""
Generischer Reverse-Proxy für eingebettete Oberflächen (n8n, OmniRoute, …).

Vorher gab es in main.py zwei nahezu identische Implementierungen
(`forward_to_omniroute`, `forward_to_n8n`) mit je ~90 Zeilen, inklusive
doppeltem Fallback-Block. Jede Korrektur musste zweimal gemacht werden.

Jetzt: eine Klasse, konfiguriert pro Ziel. Verhalten identisch:
  * entfernt X-Frame-Options / CSP (damit iframe-Einbettung funktioniert)
  * korrigiert Location-Header auf das lokale Mount-Prefix
  * injiziert <base href> und optionale HTML-Ersetzungen
  * Fallback auf host.docker.internal, wenn der Container-Name nicht auflöst
  * reicht traceparent/tracestate/X-Trace-Id an den Upstream weiter und
    spiegelt X-Trace-Id/traceparent der Antwort (16-04)

09-Med: Security-Header werden nicht pauschal entfernt. Jede Antwort bekommt
``X-Content-Type-Options: nosniff`` und
``Referrer-Policy: strict-origin-when-cross-origin`` (Upstream-Werte gelten).
Entfernt wird nur ``X-Frame-Options`` — der Proxy existiert fuer iframe-Embeds
der lokalen Embed-UIs (n8n, OmniRoute). Fuer fremde Ziele gibt es
``allow_iframe_embed=False``; dann bleibt ``SAMEORIGIN`` stehen.
"""

from __future__ import annotations

import asyncio
import weakref
from typing import Optional, Sequence

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from starlette.background import BackgroundTask

from backend import trace_context as trace_ctx

__all__ = ["ReverseProxy", "get_shared_client", "close_proxy_clients"]

# H12: Loop-Objekt als schwacher Schlüssel (kein id()-Recycling, kein Leak).
_PROXY_CLIENTS: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncClient]" = weakref.WeakKeyDictionary()


def get_shared_client() -> httpx.AsyncClient:
    """Ein AsyncClient pro Event-Loop (verhindert 'bound to different loop')."""
    loop = asyncio.get_running_loop()
    client = _PROXY_CLIENTS.get(loop)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(
            follow_redirects=False,
            timeout=60.0,
            limits=httpx.Limits(max_keepalive_connections=30, max_connections=120, keepalive_expiry=2.0),
        )
        _PROXY_CLIENTS[loop] = client
    return client


async def close_proxy_clients() -> int:
    """A5/D08: alle loop-keyed Proxy-Clients zentral am Shutdown schliessen.

    Snapshot der Dict-Values (WeakKeyDictionary kann während aclose() Items
    verlieren), ``await client.aclose()`` und explizites ``clear()`` gegen
    Cross-Loop-Reuse. Fehler bleiben fail-safe (Shutdown nicht blockieren).
    """
    closed = 0
    for client in list(_PROXY_CLIENTS.values()):
        try:
            if not client.is_closed:
                await client.aclose()
                closed += 1
        except Exception:
            # Ein bereits an einem beendeten Loop haengender Client darf den
            # Gesamt-Shutdown nicht verhindern.
            pass
    _PROXY_CLIENTS.clear()
    return closed


_DROP_HEADERS = {
    "x-frame-options",
    "content-security-policy",
    "content-length",
    "content-encoding",
    "transfer-encoding",
}

# 16-04: diese Hop-Header werden an den Upstream propagiert.
_TRACE_HEADERS = ("traceparent", "tracestate", "x-trace-id")

_SECURITY_DEFAULTS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
}


class ReverseProxy:
    def __init__(
        self,
        name: str,
        target_host: str,
        mount_prefix: str,
        *,
        fallback_host: Optional[str] = None,
        base_href: Optional[str] = None,
        html_replacements: Sequence[tuple[str, str]] = (),
        static_overrides: Optional[dict[str, tuple[str, str]]] = None,
        allow_iframe_embed: bool = True,
    ) -> None:
        self.name = name
        self.target_host = target_host
        self.mount_prefix = mount_prefix.rstrip("/")
        self.fallback_host = fallback_host
        self.base_href = base_href or (self.mount_prefix + "/")
        self.html_replacements = tuple(html_replacements)
        # z. B. {"base-path.js": ("window.BASE_PATH = '/n8n-proxy/';", "application/javascript")}
        self.static_overrides = static_overrides or {}
        # 09-Med: Nur fuer lokale Embed-UIs (n8n, OmniRoute) wird X-Frame-Options
        # entfernt. Bei fremden Zielen bleibt SAMEORIGIN stehen (Clickjacking).
        self.allow_iframe_embed = allow_iframe_embed

    # ---------------- intern ----------------

    def _build_target(self, host: str, path: str, query: str) -> str:
        import posixpath
        from urllib.parse import unquote

        raw_path = str(path or "")
        decoded = unquote(raw_path)
        if "\x00" in decoded or "\r" in decoded or "\n" in decoded or "\\" in decoded:
            raise ValueError("Ungueltiger Proxy-Zielpfad (Steuerzeichen/Backslash).")
        if ".." in decoded.split("/"):
            raise ValueError("Path-Traversal ('..') im Proxy-Zielpfad blockiert.")
        normalized = posixpath.normpath("/" + raw_path.lstrip("/"))
        if raw_path.endswith("/") and not normalized.endswith("/"):
            normalized += "/"
        clean_path = normalized.lstrip("/")
        url = f"http://{host}/{clean_path}"
        if query:
            url += f"?{query}"
        return url

    def _prepare_headers(self, request: Request) -> dict:
        headers = dict(request.headers)
        for h in (
            "host",
            "accept-encoding",
            "authorization",
            "proxy-authorization",
            "x-archon-session",
            "x-archon-service-token",
        ):
            headers.pop(h, None)
        # F14: Archon-Session-Cookie und Auth-Header nicht an Fremd-Upstreams durchreichen
        cookie_header = headers.get("cookie", "")
        if "archon_session=" in cookie_header:
            cleaned_cookies = [
                c.strip() for c in cookie_header.split(";")
                if not c.strip().startswith("archon_session=")
            ]
            if cleaned_cookies:
                headers["cookie"] = "; ".join(cleaned_cookies)
            else:
                headers.pop("cookie", None)
        # 16-04: Trace-Kontext an den Upstream propagieren. Fehlt ein eingehendes
        # traceparent, wird der aktive Server-Kontext injiziert (Child-Hop).
        lowered = {k.lower() for k in headers}
        if not any(h in lowered for h in _TRACE_HEADERS):
            headers.update(trace_ctx.inject_headers())
        return headers

    def _rewrite_headers(self, upstream: httpx.Response) -> dict:
        out: dict[str, str] = {}
        is_html = "text/html" in upstream.headers.get("content-type", "")
        for key, value in upstream.headers.items():
            lower = key.lower()
            if lower in _DROP_HEADERS or lower == "set-cookie":
                continue
            if is_html and lower in ("cache-control", "etag", "last-modified", "pragma", "expires"):
                continue
            if lower == "location":
                if value.startswith("/") and not value.startswith(self.mount_prefix):
                    value = f"{self.mount_prefix}{value}"
                out["Location"] = value
            else:
                out[key] = value
        # F14: Kein unbegrenztes Access-Control-Allow-Origin: * fuer Proxies
        out.pop("Access-Control-Allow-Origin", None)
        # 09-Med: Security-Header nicht pauschal entfernen, sondern setzen.
        # X-Frame-Options nur fuer explizit erlaubte Embed-UIs weglassen.
        if not self.allow_iframe_embed:
            out["X-Frame-Options"] = "SAMEORIGIN"
        existing = {k.lower() for k in out}
        for name, default in _SECURITY_DEFAULTS.items():
            # Der Upstream darf eigene Werte setzen; nur fehlende werden ergaenzt.
            if name.lower() not in existing:
                out[name] = default
        # 16-04: echte Server-Span des Upstreams zurueckspiegeln.
        for header in ("x-trace-id", "traceparent"):
            value = upstream.headers.get(header)
            if value:
                out["X-Trace-Id" if header == "x-trace-id" else "traceparent"] = value
        if is_html:
            out["Cache-Control"] = "no-store, no-cache, must-revalidate"
        return out

    def _transform_content(self, upstream: httpx.Response, path: str) -> tuple[bytes, Optional[str]]:
        content_type = upstream.headers.get("content-type", "")

        for suffix, (body, media_type) in self.static_overrides.items():
            if path.endswith(suffix):
                return body.encode("utf-8"), media_type

        content = upstream.content
        if "text/html" in content_type:
            html = content.decode("utf-8", errors="ignore")
            if "<head>" in html:
                html = html.replace("<head>", f'<head><base href="{self.base_href}">', 1)
            for old, new in self.html_replacements:
                html = html.replace(old, new)
            content = html.encode("utf-8")
        return content, None

    async def _do_request(self, request: Request, url: str, path: str) -> Response:
        client = get_shared_client()
        body = await request.body()
        req_headers = self._prepare_headers(request)

        if not isinstance(client, httpx.AsyncClient):
            upstream = await client.request(
                method=request.method,
                url=url,
                headers=req_headers,
                content=body,
            )
            headers = self._rewrite_headers(upstream)
            content, media_override = self._transform_content(upstream, path)
            resp: Response = Response(
                content=content,
                status_code=upstream.status_code,
                headers=headers,
                media_type=media_override or upstream.headers.get("content-type"),
            )
            for cookie_val in upstream.headers.get_list("set-cookie"):
                resp.headers.append("set-cookie", cookie_val)
            return resp

        req = client.build_request(
            method=request.method,
            url=url,
            headers=req_headers,
            content=body,
        )
        upstream = await client.send(req, stream=True)
        content_type = upstream.headers.get("content-type", "")
        has_override = any(path.endswith(suffix) for suffix in self.static_overrides)
        headers = self._rewrite_headers(upstream)

        if "text/html" in content_type or has_override:
            try:
                await upstream.aread()
            finally:
                await upstream.aclose()
            content, media_override = self._transform_content(upstream, path)
            resp = Response(
                content=content,
                status_code=upstream.status_code,
                headers=headers,
                media_type=media_override or content_type,
            )
        else:
            async def _stream_chunks():
                try:
                    async for chunk in upstream.aiter_bytes(65536):
                        yield chunk
                finally:
                    await upstream.aclose()

            resp = StreamingResponse(
                _stream_chunks(),
                status_code=upstream.status_code,
                headers=headers,
                media_type=content_type or None,
                background=BackgroundTask(upstream.aclose),
            )

        for cookie_val in upstream.headers.get_list("set-cookie"):
            resp.headers.append("set-cookie", cookie_val)
        return resp

    # ---------------- oeffentlich ----------------

    def _error_response(self, err: Exception) -> JSONResponse:
        """502 mit denselben Sicherheits-/Trace-Headern wie der Erfolgsfall."""
        headers = dict(_SECURITY_DEFAULTS)
        headers.update(trace_ctx.response_trace_headers())
        return JSONResponse(
            status_code=502,
            content={"error": f"{self.name} proxy error: {err}"},
            headers=headers,
        )

    async def forward(self, request: Request, path: str = "") -> Response:
        query = request.url.query or ""
        primary = self._build_target(self.target_host, path, query)
        try:
            return await self._do_request(request, primary, path)
        except Exception as first_err:
            if not self.fallback_host:
                return self._error_response(first_err)
            fallback = self._build_target(self.fallback_host, path, query)
            try:
                return await self._do_request(request, fallback, path)
            except Exception as second_err:
                return self._error_response(second_err)