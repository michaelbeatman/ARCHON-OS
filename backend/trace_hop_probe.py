# -*- coding: utf-8 -*-
"""Production HTTP hop probe for W3C trace correlation (stdlib-only leaf).

Instruments ``httpx.Client`` and ``httpx.AsyncClient`` transparently so
outbound requests report inbound correlation via callbacks injected by
``backend.trace_context``. Zero ``backend.*`` imports, zero import cycles.
"""

from __future__ import annotations

import functools
import os
from typing import Any, Callable, Tuple

_HOP_RESPONSE_BODY_LIMIT = 64 * 1024


def response_body_bytes(response: Any) -> bytes:
    """Read real response body bounded to 64 KiB without fabricating content."""
    for attr in ("content", "body"):
        try:
            raw = getattr(response, attr)
        except Exception:
            continue
        if isinstance(raw, (bytes, bytearray)):
            return bytes(raw)[:_HOP_RESPONSE_BODY_LIMIT]
        if isinstance(raw, str):
            return raw.encode("utf-8", "replace")[:_HOP_RESPONSE_BODY_LIMIT]
    return b""


def _probe_http_response(
    observe_fn: Callable[..., Any],
    error_fn: Callable[[str, Exception], Any],
    sent_headers: Any,
    url: Any,
    response: Any,
) -> None:
    try:
        headers = dict(response.headers)
    except Exception:
        headers = {}
    try:
        observe_fn(url, sent_headers, headers, response_body=response_body_bytes(response))
    except Exception as exc:
        error_fn("httpx-hop-response", exc)


def _probe_http_error(
    observe_fn: Callable[..., Any],
    error_fn: Callable[[str, Exception], Any],
    sent_headers: Any,
    url: Any,
    exc: BaseException,
) -> None:
    try:
        observe_fn(url, sent_headers, {}, error=f"{type(exc).__name__}: {exc}")
    except Exception as inner:
        error_fn("httpx-hop-error", inner)


class _StreamProxyBase:
    """Shared base for sync/async httpx stream() proxies (evaluate once)."""

    def __init__(
        self,
        source: Any,
        headers: Any,
        url: Any,
        observe_fn: Callable[..., Any],
        error_fn: Callable[[str, Exception], Any],
    ) -> None:
        self._source, self._headers, self._url = source, headers, url
        self._observe_fn, self._error_fn = observe_fn, error_fn
        self._response: Any = None
        self._observed = False

    def _observe(self) -> Any:
        if not self._observed:
            self._observed = True
            _probe_http_response(
                self._observe_fn, self._error_fn, self._headers, self._url, self._response
            )
        return self._response


class _AsyncStreamProxy(_StreamProxyBase):
    """Awaitable + AsyncContextManager proxy for httpx.AsyncClient.stream()."""

    async def _resolve(self) -> Any:
        if self._response is None:
            if hasattr(self._source, "__await__"):
                self._response = await self._source
            elif hasattr(self._source, "__aenter__"):
                self._response = await self._source.__aenter__()
            else:
                raise TypeError("stream() liefert weder Awaitable noch AsyncContextManager")
        return self._observe()

    def __await__(self) -> Any:
        return self._resolve().__await__()

    async def __aenter__(self) -> Any:
        return await self._resolve()

    async def __aexit__(self, *exc_info: Any) -> Any:
        aexit = getattr(self._source, "__aexit__", None)
        if aexit is not None:
            return await aexit(*exc_info)
        close = getattr(self._response, "aclose", None)
        if close is not None:
            await close()
        return False


class _SyncStreamProxy(_StreamProxyBase):
    """ContextManager proxy for httpx.Client.stream()."""

    def _resolve(self) -> Any:
        if self._response is None:
            self._response = (
                self._source.__enter__() if hasattr(self._source, "__enter__") else self._source
            )
        return self._observe()

    def __enter__(self) -> Any:
        return self._resolve()

    def __exit__(self, *exc_info: Any) -> Any:
        if hasattr(self._source, "__exit__"):
            return self._source.__exit__(*exc_info)
        return False


def _probe_call_headers(kwargs: dict[str, Any], request: Any = None) -> Any:
    headers = kwargs.get("headers")
    if headers is None and request is not None:
        headers = getattr(request, "headers", None)
    return headers


def _probe_call_url(args: Tuple[Any, ...], kwargs: dict[str, Any], request: Any = None) -> Any:
    if request is not None:
        return getattr(request, "url", "") or kwargs.get("url", "")
    return args[1] if len(args) > 1 else kwargs.get("url", "")


def install_production_hop_probe_impl(
    *,
    observe_fn: Callable[..., Any],
    error_fn: Callable[[str, Exception], Any],
) -> bool:
    """Idempotently instrument httpx.Client and httpx.AsyncClient."""
    if os.getenv("ARCHON_TRACE_HOP_PROBE", "1").strip().lower() in ("0", "false", "no"):
        return False
    try:
        import httpx
    except ImportError:
        return False

    async_cls = getattr(httpx, "AsyncClient", None)
    sync_cls = getattr(httpx, "Client", None)
    methods = ("request", "stream", "send")
    if async_cls is None or sync_cls is None:
        return False
    existing = [getattr(cls, name, None) for cls in (async_cls, sync_cls) for name in methods]
    if all(getattr(m, "__archon_hop_probe__", False) for m in existing if m is not None) and all(
        m is not None for m in existing
    ):
        return True

    def _wrap(original: Any, method_name: str, co: bool, proxy_cls: type[_StreamProxyBase]) -> Any:
        def _ctx(args: Tuple[Any, ...], kwargs: dict[str, Any]) -> Tuple[Any, Any, Any]:
            request = args[0] if method_name == "send" and args else None
            return (
                request,
                _probe_call_url(args, kwargs, request),
                _probe_call_headers(kwargs, request),
            )

        def _finish(raw: Any, headers: Any, url: Any) -> Any:
            if method_name == "stream":
                return proxy_cls(raw, headers, url, observe_fn, error_fn)
            _probe_http_response(observe_fn, error_fn, headers, url, raw)
            return raw

        if not (co and method_name != "stream"):

            @functools.wraps(original)
            def _fn(self: Any, *args: Any, **kwargs: Any) -> Any:
                _, url, headers = _ctx(args, kwargs)
                try:
                    return _finish(original(self, *args, **kwargs), headers, url)
                except Exception as exc:
                    _probe_http_error(observe_fn, error_fn, headers, url, exc)
                    raise
        else:

            @functools.wraps(original)
            async def _fn(self: Any, *args: Any, **kwargs: Any) -> Any:
                _, url, headers = _ctx(args, kwargs)
                try:
                    return _finish(await original(self, *args, **kwargs), headers, url)
                except Exception as exc:
                    _probe_http_error(observe_fn, error_fn, headers, url, exc)
                    raise

        setattr(_fn, "__archon_hop_probe__", True)
        return _fn

    for cls, co, proxy_cls in (
        (async_cls, True, _AsyncStreamProxy),
        (sync_cls, False, _SyncStreamProxy),
    ):
        for name in methods:
            original = getattr(cls, name, None)
            if original is None or getattr(original, "__archon_hop_probe__", False):
                continue
            setattr(cls, name, _wrap(original, name, co, proxy_cls))
    return True
