"""Audit D16: leichter W3C-Trace-Context (ohne OTel-SDK-Abhängigkeit).

H-16-1 / ehrlicher Status: Dieses Modul ist die ID-/Kontext-SSOT fuer den
lokalen SQLite-Span-Recorder in ``backend/otel_tracer.py``. Es gibt keinen
OTel-TracerProvider, keine SDK-Propagator-Kette und keinen BatchSpanProcessor;
``traceparent``/``tracestate`` werden hier nach W3C gebaut/validiert und
bei Bedarf als OTLP/HTTP-JSON an den Collector gesendet.

LIEFERT: traceparent/tracestate-Format/Parse inkl. W3C-Validierung,
contextvars-basierte aktive Trace-/Span-ID, Sampling-Entscheidung,
Header-Injektion für ausgehende Requests und Extraktion aus eingehenden
Requests. Child-Spans erzeugen pro Systemgrenze eine neue 64-Bit-Span-ID
und übernehmen tracestate sowie das Sampled-Flag unverändert.
"""

from __future__ import annotations

import contextlib
import contextvars
import functools
import logging
import os
import random
import re
import secrets
from typing import Any, Callable, Dict, Iterator, Mapping, Optional

_TRACEPARENT_RE = re.compile(
    r"^(00)-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$", re.IGNORECASE
)
_TRACE_ID_RE = re.compile(r"^[0-9a-f]{32}$", re.IGNORECASE)
# W3C tracestate: key = lcalpha 0*255(lcalpha / DIGIT / '_' / '-' / '*' / '/')
# value = printable US-ASCII ohne ',' und '='; max. 32 Einträge / 512 Zeichen.
_TRACESTATE_KEY_RE = re.compile(r"^[a-z0-9_*/\-]{1,256}$")
_TRACESTATE_VALUE_RE = re.compile(r"^[\x20-\x2b\x2d-\x3c\x3e-\x7e]{0,256}$")
_TRACESTATE_MAX_LEN = 512
_TRACESTATE_MAX_ENTRIES = 32

_ZERO_TRACE = "0" * 32
_ZERO_SPAN = "0" * 16

_current_trace: contextvars.ContextVar[str] = contextvars.ContextVar("archon_trace_id", default="")
_current_span: contextvars.ContextVar[str] = contextvars.ContextVar("archon_span_id", default="")
_current_tracestate: contextvars.ContextVar[str] = contextvars.ContextVar("archon_tracestate", default="")
_current_sampled: contextvars.ContextVar[Optional[bool]] = contextvars.ContextVar(
    "archon_sampled", default=None
)
# F5c/D16: Audit-/HITL-Pfade gelten hart als gesampelt (1.0). Ein eigener
# ContextVar markiert den Zwang, damit er auch bei `always_off` und bei
# eingehendem `...-00` nicht von der normalen Sampling-Politik ueberstimmt wird.
_audit_forced: contextvars.ContextVar[bool] = contextvars.ContextVar(
    "archon_audit_forced", default=False
)
# M8b: inject_headers() ist der gemeinsame Chokepoint aller Produktions-Hops.
# Dort merken wir uns die echte Parent-Kante des injizierten traceparent,
# damit die Antwortkorrelation ohne Aenderung der (tabu) Call-Sites
# zugeordnet werden kann.
_outbound_hop_parents: contextvars.ContextVar[Dict[str, str]] = contextvars.ContextVar(
    "archon_outbound_hop_parents", default={}
)


def new_ids() -> tuple[str, str]:
    """Erzeugt konforme 128-Bit-Trace- und 64-Bit-Span-IDs (nie 0)."""
    return secrets.token_hex(16), secrets.token_hex(8)


def _parse_full(value: Optional[str]) -> Optional[tuple[str, str, bool]]:
    if not value:
        return None
    match = _TRACEPARENT_RE.match(str(value).strip())
    if not match:
        return None
    version, trace_id, span_id, flags = match.groups()
    if version != "00" or trace_id == _ZERO_TRACE or span_id == _ZERO_SPAN:
        return None
    return trace_id.lower(), span_id.lower(), bool(int(flags, 16) & 0x01)


def parse_traceparent(value: Optional[str]) -> Optional[tuple[str, str]]:
    parsed = _parse_full(value)
    if parsed is None:
        return None
    return parsed[0], parsed[1]


def traceparent_sampled(value: Optional[str]) -> Optional[bool]:
    """Liest das Sampled-Flag eines gültigen traceparent (W3C)."""
    parsed = _parse_full(value)
    return parsed[2] if parsed else None


def format_traceparent(trace_id: str, span_id: str, sampled: bool = True) -> str:
    return f"00-{trace_id.lower()}-{span_id.lower()}-{'01' if sampled else '00'}"


def sanitize_tracestate(value: Optional[str]) -> str:
    """Validiert W3C-Vendor-Einträge; verwirft ungültige/duplizierte und begrenzt auf 512 Zeichen."""
    if not value:
        return ""
    kept: list[str] = []
    seen: set[str] = set()
    for raw in str(value).split(","):
        part = raw.strip()
        if not part or "=" not in part:
            continue
        key, val = part.split("=", 1)
        if not _TRACESTATE_KEY_RE.fullmatch(key) or not _TRACESTATE_VALUE_RE.fullmatch(val):
            continue
        if key in seen:
            continue
        seen.add(key)
        kept.append(f"{key}={val}")
        if len(kept) > _TRACESTATE_MAX_ENTRIES:
            kept.pop()
            break
    out = ",".join(kept)
    while len(out) > _TRACESTATE_MAX_LEN and kept:
        kept.pop()
        out = ",".join(kept)
    return out[:_TRACESTATE_MAX_LEN]


def should_sample(force: Optional[bool] = None, *, ignore_parent: bool = False) -> bool:
    """Zentrale Sampling-Entscheidung (OTEL_TRACES_SAMPLER / _ARG).

    Audit-/HITL-Pfade rufen ``force_sample_audit()`` bzw. ``should_sample(True)``
    auf und werden damit immer gesampelt (1.0).
    """
    if _audit_forced.get():
        return True
    if force is not None:
        return bool(force)
    name = (os.getenv("OTEL_TRACES_SAMPLER") or "parentbased_always_on").strip().lower()
    arg = (os.getenv("OTEL_TRACES_SAMPLER_ARG") or "").strip()
    active = None if ignore_parent else _current_sampled.get()
    if name.startswith("parentbased") and active is not None:
        return bool(active)
    if name in ("always_off", "parentbased_always_off"):
        return False
    if name in ("traceidratio", "parentbased_traceidratio"):
        try:
            ratio = float(arg or "1.0")
        except (TypeError, ValueError):
            ratio = 1.0
        return bool(random.random() < max(0.0, min(1.0, ratio)))
    return True


def force_sample_audit() -> bool:
    """Audit/HITL: Sampling hart auf 1.0 setzen (auch bei ratio-/off-Konfiguration)."""
    _audit_forced.set(True)
    _current_sampled.set(True)
    return True


def audit_sampling_forced() -> bool:
    """F5c/D16: gilt in diesem Kontext die harte Audit-Regel (1.0)?"""
    return bool(_audit_forced.get())


@contextlib.contextmanager
def forced_audit_sampling() -> Iterator[None]:
    """Chokepoint-Kontext: Sampling 1.0, danach deterministisch restauriert.

    Ohne das Reset wuerde ein Audit-Request den Zwang auf den naechsten
    Request desselben Task-Kontexts vererben (BaseHTTPMiddleware).
    """
    tok_forced = _audit_forced.set(True)
    tok_sampled = _current_sampled.set(True)
    try:
        yield
    finally:
        _current_sampled.reset(tok_sampled)
        _audit_forced.reset(tok_forced)


logger = logging.getLogger(__name__)


def note_local_trace_error(stage: str, exc: BaseException) -> None:
    """M4 (Re-Audit D16): zentrale Fehlerzaehlung fuer Trace-/Exportfehler.

    Vorher importierten `llm_kernel` und `workflow_dag_runner` diese Funktion
    aus diesem Modul, existierte aber nicht — beide fielen auf divergierende
    lokale Fallbacks zurueck.
    """
    try:
        from backend.otel_tracer import tracer
        tracer.note_local_trace_error(str(stage), exc)
    except Exception as count_exc:  # pragma: no cover - nur bei Import-/Tracer-Fehler
        logger.warning("[Trace] Fehlerzaehlung fuer %s nicht verfuegbar: %s", stage, count_exc)


def current_tracestate() -> str:
    return _current_tracestate.get()


def current_sampled() -> bool:
    return should_sample()


def start_trace(
    incoming: Optional[Any] = None,
    tracestate: Optional[str] = None,
    sampled: Optional[bool] = None,
) -> tuple[str, str]:
    """Setzt den aktiven Kontext (aus ingress traceparent/tracestate oder neu)."""
    tp = incoming
    if isinstance(incoming, Mapping):
        tp = extract_headers(incoming)
        tracestate = tracestate if tracestate is not None else extract_tracestate(incoming)
        sampled = sampled if sampled is not None else traceparent_sampled(tp)
    parsed = _parse_full(tp)
    if parsed:
        # 16-01/02: Der Client-Span ist nur Eltern-Kante; der Server erzeugt
        # zwingend eine eigene Span-ID (sonst zeigen die Antwort-Header die
        # Browser-Span-ID und der lokale Span kollidiert mit dem Client).
        trace_id, client_sid, flag = parsed
        span_id = secrets.token_hex(8)
        sampled = sampled if sampled is not None else flag
        sampled_decision = should_sample(sampled)
        # M8b: Kante fuer die Antwortzuordnung in inject_headers() merken.
        _outbound_hop_parents.set({**_outbound_hop_parents.get(), span_id: client_sid})
    else:
        trace_id, span_id = new_ids()
        # Root-Trace: keine Sampled-Flag des vorherigen Kontexts erben.
        sampled_decision = should_sample(sampled, ignore_parent=True)
    # main.py ruft start_trace(extract_headers(...)): extract_headers hat
    # tracestate bereits in die ContextVar geschrieben — nicht verwerfen.
    ts = current_tracestate() if (tracestate is None and parsed) else tracestate
    _current_trace.set(trace_id)
    _current_span.set(span_id)
    _current_tracestate.set(sanitize_tracestate(ts))
    _current_sampled.set(sampled_decision)
    return trace_id, span_id


def current_trace_id() -> str:
    return _current_trace.get()


def current_span_id() -> str:
    return _current_span.get()


def inject_headers(
    headers: Optional[Mapping[str, str]] = None,
    *,
    trace_id: Optional[str] = None,
    span_id: Optional[str] = None,
    tracestate: Optional[str] = None,
    sampled: Optional[bool] = None,
    traceparent: Optional[str] = None,
) -> dict[str, str]:
    """W3C-Header in ein Dict injizieren; explizite Werte erlauben Re-Injektion
    aus persistiertem Outbox-/DLQ-Kontext (Drainer ohne Request-Kontext)."""
    out = dict(headers or {})
    tid = str(trace_id or current_trace_id() or "").strip()
    sid = str(span_id or current_span_id() or "").strip()
    stored = str(traceparent or "").strip()
    if tracestate is None:
        # Nur tracestate des eigenen Traces übernehmen, nicht einen fremden Kontext.
        parsed_stored = parse_traceparent(stored) if stored else None
        own = (not stored) or (parsed_stored is not None and parsed_stored[0] == current_trace_id())
        ts = current_tracestate() if own else ""
    else:
        ts = str(tracestate)
    ts = sanitize_tracestate(ts)
    if stored and parse_traceparent(stored):
        out["traceparent"] = stored
    elif tid and sid:
        flag = sampled if sampled is not None else should_sample()
        out["traceparent"] = format_traceparent(tid, sid, flag)
    if ts:
        out["tracestate"] = ts
    # M8b: Parent-Kante des echten outbound Child-Spans merken. Die Antwort
    # kommt erst beim HTTP-Client zurueck und wird dort zugeordnet.
    parsed_out = parse_traceparent(out.get("traceparent"))
    if parsed_out and parsed_out[1] != current_span_id():
        known = dict(_outbound_hop_parents.get())
        known[parsed_out[1]] = current_span_id()
        _outbound_hop_parents.set(known)
    _maybe_install_production_hop_probe()
    return out


def response_trace_headers(headers: Optional[Mapping[str, str]] = None) -> dict[str, str]:
    """Antwort-Header: X-Trace-Id + forkbares traceparent/tracestate."""
    out = inject_headers(headers)
    tid = current_trace_id()
    if tid:
        out["X-Trace-Id"] = tid
    return out


def extract_headers(headers: Mapping[str, str]) -> Optional[str]:
    """Liest traceparent (oder X-Trace-Id als Fallback) case-insensitiv und übernimmt tracestate/Sampled-Flag."""
    lowered = {str(k).lower(): v for k, v in headers.items()}
    value = lowered.get("traceparent")
    tp = str(value).strip() if value else None
    if tp and parse_traceparent(tp):
        flag = traceparent_sampled(tp)
        if flag is not None:
            _current_sampled.set(flag)
    else:
        # WELLE-35: eingehendes X-Trace-Id übernehmen, wenn kein gültiges traceparent vorliegt.
        xtid = str(lowered.get("x-trace-id") or "").strip().lower()
        if _TRACE_ID_RE.match(xtid) and xtid != _ZERO_TRACE:
            tp = format_traceparent(xtid, secrets.token_hex(8), should_sample())
        else:
            tp = str(value) if value else None
    if "tracestate" in lowered:
        _current_tracestate.set(sanitize_tracestate(lowered.get("tracestate")))
    return tp


class TraceIdLogFilter(logging.Filter):
    """WELLE-36: injiziert ``trace_id`` aus dem aktiven ContextVar in LogRecords."""

    def filter(self, record: logging.LogRecord) -> bool:
        if not getattr(record, "trace_id", None):
            try:
                record.trace_id = current_trace_id() or "-"
            except Exception:
                record.trace_id = "-"
        return True


def install_uvicorn_trace_log_filter() -> None:
    """WELLE-36: hängt TraceIdLogFilter idempotent an uvicorn.access + Root-Handler."""
    log_filter = TraceIdLogFilter()
    for logger_name in ("uvicorn.access", ""):
        target = logging.getLogger(logger_name) if logger_name else logging.getLogger()
        if not any(isinstance(f, TraceIdLogFilter) for f in target.filters):
            target.addFilter(log_filter)
        for handler in target.handlers:
            if not any(isinstance(f, TraceIdLogFilter) for f in handler.filters):
                handler.addFilter(log_filter)
            if logger_name == "uvicorn.access" and handler.formatter is not None:
                fmt = getattr(handler.formatter, "_fmt", "") or ""
                if "trace_id" not in fmt and fmt:
                    handler.setFormatter(logging.Formatter(f"{fmt} trace_id=%(trace_id)s"))


def extract_tracestate(headers: Mapping[str, str]) -> str:
    lowered = {str(k).lower(): v for k, v in headers.items()}
    ts = sanitize_tracestate(lowered.get("tracestate"))
    _current_tracestate.set(ts)
    return ts


def ensure_trace() -> tuple[str, str]:
    """Liefert den aktiven Trace-Kontext oder startet automatisch einen neuen W3C-Trace."""
    tid = current_trace_id()
    sid = current_span_id()
    if tid and sid:
        return tid, sid
    return start_trace()


def _record_child_hop(
    trace_id: str,
    span_id: str,
    parent_span_id: Optional[str],
    *,
    sampled: bool,
    tracestate: str,
) -> None:
    """D16/HIGH: jede outbound Child-Span-ID als echten Hop persistieren.

    Vorher existierte die Kausalkante nur im HTTP-Header; im exportierten
    OTel-Baum fehlte der Hop. Die ID wird 1:1 aus dem ``traceparent``
    uebernommen (``_span_id``), damit Header und DB auf dieselbe Kante zeigen.
    Fehler duerfen den Hotpath nicht brechen, werden aber gezaehlt und
    sichtbar gemacht (kein stiller Swallower).
    """
    if not trace_id or not span_id or span_id == parent_span_id:
        return
    try:
        from backend.otel_tracer import tracer

        # FK-sicher: der Hop kann in einem Trace landen, der lokal noch nicht
        # registriert wurde (z. B. inbound traceparent ohne start_trace()).
        tracer.start_trace(name="trace.hops", trace_id=trace_id)
        tracer.record_span(
            trace_id=trace_id,
            name="hop",
            span_type="hop",
            parent_span_id=parent_span_id,
            _span_id=span_id,
            attributes={
                "archon.sampled": bool(sampled),
                "archon.hop": True,
                "outbound_span_id": span_id,
                "tracestate": sanitize_tracestate(tracestate),
            },
        )
        # Exemplare: der Scrape-Thread hat keinen Request-Kontext, daher wird
        # hier am Chokepoint ein Ringpuffer mit der echten Span-ID gefuettert.
        try:
            from backend.metrics_collector import record_trace_exemplar

            record_trace_exemplar(
                "archon_agent_dispatches_total", "archon_tokens_total",
                trace_id=trace_id,
                span_id=span_id,
                labels={"span_type": "hop"},
            )
        except Exception:
            # Exemplare sind gute Ergaenzung, aber kein kritischer Pfad.
            pass
    except Exception as exc:
        note_local_trace_error("child-span-hop", exc)


@contextlib.contextmanager
def child_span(
    incoming: Optional[str] = None, tracestate: Optional[str] = None,
    sampled: Optional[bool] = None, *, _record_hop: bool = True,
) -> Iterator[tuple[str, str, Optional[str]]]:
    """Kind-Span im aktiven Trace (neue 64-Bit-ID, Eltern-Kante erhalten).

    Liefert ``(trace_id, span_id, parent_span_id)`` und stellt alle vier
    ContextVars beim Verlassen deterministisch wieder her. tracestate und
    Sampled-Flag werden an den Child weitergegeben.

    ``_record_hop=False`` ist intern: ``record_span()`` oeffnet selbst einen
    Child-Span und wuerde sonst rekursiv einen Doppel-Hop schreiben.
    """
    parent_tid = current_trace_id()
    parent_sid = current_span_id() or None
    if incoming:
        parsed = parse_traceparent(incoming)
        if parsed:
            parent_tid, parent_sid = parsed
    next_ts = current_tracestate() if tracestate is None else tracestate
    next_sampled = current_sampled() if sampled is None else sampled
    if not parent_tid:
        parent_tid, new_sid = new_ids()
        parent_sid = None
        sampled_decision = should_sample(sampled, ignore_parent=True)
    else:
        new_sid = secrets.token_hex(8)
        sampled_decision = should_sample(next_sampled)
    tok_t = _current_trace.set(parent_tid)
    tok_s = _current_span.set(new_sid)
    tok_ts = _current_tracestate.set(sanitize_tracestate(next_ts))
    tok_sampled = _current_sampled.set(sampled_decision)
    if parent_sid:
        # M8b: echte Parent-Kante des Child-Spans registrieren, bevor der
        # Produktionspfad via inject_headers() den traceparent nach aussen
        # schreibt. Die Antwort wird damit diesem Hop zugeordnet.
        known = dict(_outbound_hop_parents.get())
        known[new_sid] = parent_sid
        _outbound_hop_parents.set(known)
    try:
        yield parent_tid, new_sid, parent_sid
    finally:
        if _record_hop:
            _record_child_hop(
                parent_tid, new_sid, parent_sid,
                sampled=bool(sampled_decision),
                tracestate=str(next_ts or ""),
            )
        _current_sampled.reset(tok_sampled)
        _current_tracestate.reset(tok_ts)
        _current_span.reset(tok_s)
        _current_trace.reset(tok_t)


@contextlib.contextmanager
def use_trace_context(
    trace_id: Optional[str] = None,
    span_id: Optional[str] = None,
    traceparent: Optional[str] = None,
    tracestate: Optional[str] = None,
    sampled: Optional[bool] = None,
) -> Iterator[tuple[str, str]]:
    """Stellt einen persistierten Trace-Kontext im Drainer/DLQ-Reply wieder her."""
    parsed = parse_traceparent(traceparent) if traceparent else None
    tid = str(trace_id or (parsed[0] if parsed else "") or current_trace_id()).strip()
    sid = str(span_id or (parsed[1] if parsed else "") or current_span_id()).strip()
    if parsed and traceparent_sampled(traceparent) is not None:
        sampled = traceparent_sampled(traceparent) if sampled is None else sampled
    # Re-Audit D16/M1: `llm_kernel` ruft use_trace_context(trace_id=active_trace)
    # ohne sampled/traceparent auf. Das ist ein Re-Bind des *aktiven* Kontexts,
    # kein neuer Root — die parentbasierte Sampling-Entscheidung darf nicht
    # neu gewuerfelt werden (…-01 koennte sonst auf 00 kippen).
    rebinding_active = parsed is None and sampled is None and tid == current_trace_id() and bool(tid)
    if rebinding_active:
        sampled = _current_sampled.get()
    tok_t = _current_trace.set(tid)
    tok_s = _current_span.set(sid)
    tok_ts = _current_tracestate.set(
        sanitize_tracestate(current_tracestate() if tracestate is None else tracestate)
    )
    tok_sampled = _current_sampled.set(
        should_sample(sampled, ignore_parent=(sampled is None and parsed is None))
    )
    try:
        yield tid, sid
    finally:
        _current_sampled.reset(tok_sampled)
        _current_tracestate.reset(tok_ts)
        _current_span.reset(tok_s)
        _current_trace.reset(tok_t)


def inject_payload(payload: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
    """Fuegt trace_id (und falls vorhanden span_id/tracestate) non-destruktiv in ein Webhook-Payload ein."""
    out = dict(payload or {})
    tid = current_trace_id()
    sid = current_span_id()
    if tid and "trace_id" not in out:
        out["trace_id"] = tid
    if sid and "span_id" not in out:
        out["span_id"] = sid
    ts = current_tracestate()
    if ts and "tracestate" not in out:
        out["tracestate"] = ts
    return out


# ---------------------------------------------------------------------------
# P5: Hop-Kette mit expliziter parent_span_id (Hermes/OmniRoute/n8n/PocketBase)
# ---------------------------------------------------------------------------


def _record_hop_span(exchange: Any, correlation: Any, failure: str) -> None:
    """Persistiert EINEN Hop-Span mit der ID aus dem echten traceparent.

    ``child_span(_record_hop=False)`` verhindert den doppelten Standard-Hop;
    dieser Span traegt zusaetzlich die Korrelationsbewertung der Antwort.
    """
    try:
        from backend.otel_tracer import tracer

        attrs = {
            "archon.hop": True,
            "archon.hop_name": exchange.hop,
            "archon.parent_span_id": exchange.parent_span_id,
            "archon.sampled": bool(current_sampled()),
            "archon.correlation_verification": correlation.verification,
            "archon.correlation_source": correlation.source,
            "archon.correlation_id": correlation.correlation_id,
            "archon.correlation_detail": correlation.detail,
            "tracestate": sanitize_tracestate(current_tracestate()),
        }
        tracer.record_span(
            exchange.trace_id,
            name=f"hop.{exchange.hop}",
            span_type="hop",
            parent_span_id=exchange.parent_span_id or None,
            status="ERROR" if failure else "OK",
            status_message=failure or None,
            attributes=attrs,
            _span_id=exchange.span_id,
        )
    except Exception as exc:
        # Kein stiller Swallower: zaehlbar in get_tracing_status() und im Log.
        note_local_trace_error("trace-hop-span", exc)


@contextlib.contextmanager
def trace_hop(
    hop: str, *, headers: Optional[Mapping[str, str]] = None,
    payload: Optional[Mapping[str, Any]] = None, tracestate: Optional[str] = None,
    sampled: Optional[bool] = None, record: bool = True,
) -> Iterator[Any]:
    """Child-Span + hop-spezifische Header/Payload + Antwort-Einordnung.

    Verwendung::

        with trace_hop("n8n", payload=body) as exchange:
            resp = http.post(url, headers=exchange.headers, json=exchange.payload)
            exchange.response_headers = dict(resp.headers)
            exchange.response_body = resp.json()

    Die Span-Kette ist explizit: ``exchange.parent_span_id`` ist die ID des
    Senders, ``exchange.span_id`` die neue Kind-ID aus dem traceparent. Beim
    Verlassen wird genau diese Kante als Hop-Span persistiert. Ein Fehler
    wird als ``status='ERROR'`` markiert und weitergeworfen.
    """
    from backend import trace_bridge as bridge

    with child_span(tracestate=tracestate, sampled=sampled, _record_hop=False) as (
        tid, sid, parent_sid
    ):
        exchange = bridge.build_outbound(
            hop, tid, sid, parent_sid or "",
            headers=headers,
            payload=payload,
            tracestate=str(current_tracestate() or ""),
            sampled=bool(current_sampled()),
        )
        failure = ""
        try:
            yield exchange
        except BaseException as exc:
            failure = f"{type(exc).__name__}: {exc}"
            raise
        finally:
            if record:
                _record_hop_span(
                    exchange, bridge.read_inbound(exchange), failure
                )


def _apply_call_result_to_exchange(exchange: Any, result: Any) -> None:
    """Wertet echte Antworten aus, ohne eine Korrelation zu erfinden.

    Unterstützt ``safe_http_request``-Tupel ``(status, headers, body)`` sowie
    httpx/urllib-Response-Objekte (``.headers`` + ``.content``/``.body``).
    """
    if isinstance(result, (tuple, list)) and result:
        if len(result) > 1:
            try:
                exchange.response_headers = dict(result[1] or {})
            except Exception:
                exchange.response_headers = {}
        if len(result) > 2:
            exchange.response_body = result[2]
        return
    try:
        headers = getattr(result, "headers")
        exchange.response_headers = dict(headers or {})
    except Exception:
        return
    body = _response_body_bytes(result)
    if body:
        exchange.response_body = body


def trace_outbound_request(
    hop: str,
    url: Any,
    call: Callable[[Dict[str, str], Dict[str, Any]], Any],
    *,
    headers: Optional[Mapping[str, str]] = None,
    payload: Optional[Mapping[str, Any]] = None,
) -> tuple[Any, Any]:
    """Öffentliche trace_hop()-API für urllib-/safe_http-Call-Sites (D16-02).

    ``call`` erhält die injizierten Header/Payload und führt den echten
    Request aus. Die Antwort wird nach Empfang ausgewertet und als
    ``archon.correlation_*`` am Hop-Span persistiert. Call-Sites in
    ``scripts/mcp_n8n_driver.py``, ``scripts/sync_inbox_to_pocketbase.py``
    und ``api_provider.py`` dürfen nicht verändert werden; sie rufen diese
    Funktion auf. Bei leerer Antwort bleibt ``verification='missing'``.
    """
    from backend import trace_bridge as bridge

    with trace_hop(hop, headers=headers, payload=payload) as exchange:
        result = call(dict(exchange.headers), dict(exchange.payload))
        _apply_call_result_to_exchange(exchange, result)
        correlation = bridge.read_inbound(exchange)
    return result, correlation


# ---------------------------------------------------------------------------
# M8b: Produktivverdrahtung der Hop-Korrelation (trace_hop/read_inbound)
# ---------------------------------------------------------------------------

_HOP_PROBE_INSTALLED = False


def _infer_hop_from_url(url: Any, headers: Optional[Mapping[str, str]] = None) -> str:
    """Hop aus der echten Ziel-URL ableiten — nie aus einem Client-Claim."""
    from backend.trace_bridge import SUPPORTED_HOPS

    text = str(url or "").lower()
    for hop in SUPPORTED_HOPS:
        if hop in text:
            return hop
    lowered = {str(k).lower(): str(v).lower() for k, v in (headers or {}).items()}
    agent = lowered.get("user-agent", "")
    if "n8n" in agent:
        return "n8n"
    if "pocketbase" in agent:
        return "pocketbase"
    if "hermes" in agent or "hermes" in text:
        return "hermes"
    if "omniroute" in agent or "omniroute" in text or "openrouter" in text:
        return "omniroute"
    # Unbekannte Ziele: "hermes" als generischen Gateway-Hop markieren, aber
    # niemals eine Korrelation erfinden — read_inbound entscheidet ehrlich.
    return "hermes"


def _record_hop_correlation(exchange: Any, correlation: Any, failure: str) -> None:
    """Persistiert die Antwortbewertung als echtes Kind des outbound Hop-Spans."""
    try:
        from backend.otel_tracer import tracer

        tracer.start_trace(name="trace.hops", trace_id=exchange.trace_id)
        attrs = {
            "archon.hop": True,
            "archon.hop_name": exchange.hop,
            "archon.parent_span_id": exchange.parent_span_id,
            "archon.correlation_verification": correlation.verification,
            "archon.correlation_source": correlation.source,
            "archon.correlation_id": correlation.correlation_id,
            "archon.correlation_detail": correlation.detail,
            "archon.outbound_span_id": exchange.span_id,
            "archon.sampled": bool(current_sampled()),
        }
        tracer.record_span(
            exchange.trace_id,
            name=f"hop.{exchange.hop}.correlation",
            span_type="hop_correlation",
            parent_span_id=exchange.span_id,
            status="ERROR" if failure else "OK",
            status_message=failure or None,
            attributes=attrs,
        )
    except Exception as exc:
        note_local_trace_error("production-hop-correlation", exc)


def observe_outbound_response(
    url: Any,
    sent_headers: Optional[Mapping[str, str]],
    response_headers: Optional[Mapping[str, str]] = None,
    response_body: Any = None,
    error: str = "",
) -> Any:
    """Wertet die Antwort eines echten Produktiv-Hops mit ``read_inbound`` aus.

    Die Parent-Kante stammt aus der ``inject_headers()``-Registrierung des
    Child-Spans; es wird keine ID erfunden. Ohne geprüfte Kante bleibt der
    Hop-Span bei ``verification='missing'``.
    """
    from backend import trace_bridge as bridge

    lowered = {str(k).lower(): str(v) for k, v in (sent_headers or {}).items()}
    parsed = parse_traceparent(lowered.get("traceparent"))
    if not parsed:
        return None
    trace_id, span_id = parsed
    parent = str(_outbound_hop_parents.get().get(span_id) or "")
    if not parent:
        # Outbox/DLQ: der Vendor-Eintrag trägt die echte Parent-Kante.
        for part in str(lowered.get("tracestate") or "").split(","):
            if part.strip().startswith("archon="):
                parent = part.strip().split("=", 1)[1]
                break
    if not parent or parent == span_id:
        return None
    hop = _infer_hop_from_url(url, lowered)
    exchange = bridge.build_outbound(
        hop, trace_id, span_id, parent, headers=lowered
    )
    correlation = bridge.read_inbound(
        exchange, response_headers=response_headers, response_body=response_body
    )
    _record_hop_correlation(exchange, correlation, str(error or ""))
    return correlation


# M8b: Antwort-Body ist der einzige Beleg fuer n8n executionId / PocketBase
# record.id / OmniRoute completion id. Ohne ihn bleibt read_inbound() bei
# `missing` — eine harte 64-kB-Grenze verhindert, dass der Probe still den
# Speicher frisst.
_HOP_RESPONSE_BODY_LIMIT = 64 * 1024


def _response_body_bytes(response: Any) -> bytes:
    """Liest den echten Response-Body (hart auf 64 kB begrenzt).

    Streaming-Responses sind noch nicht gelesen: dann bleibt der Body leer
    und die Korrelation ehrlich `missing` statt erfunden. Es wird nie ein
    Body aus Headern oder Client-Claims nachgebaut.
    """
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


def _probe_http_response(sent_headers: Any, url: Any, response: Any) -> None:
    try:
        headers = dict(response.headers)
    except Exception:
        headers = {}
    try:
        observe_outbound_response(
            url, sent_headers, headers,
            response_body=_response_body_bytes(response),
        )
    except Exception as exc:
        note_local_trace_error("httpx-hop-response", exc)


def _probe_http_error(sent_headers: Any, url: Any, exc: BaseException) -> None:
    try:
        observe_outbound_response(url, sent_headers, {}, error=f"{type(exc).__name__}: {exc}")
    except Exception as inner:
        note_local_trace_error("httpx-hop-error", inner)


class _AsyncStreamProxy:
    """Erwartungs- und Kontext-Manager-Proxy für httpx.AsyncClient.stream().

    Die Antwortkorrelation wird sofort nach Empfang der Response
    bewertet — nicht erst nach dem Body, der bei einem Fehler nie gelesen
    wird.
    """

    def __init__(self, awaited: Any, headers: Any, url: Any):
        self._awaited = awaited
        self._headers = headers
        self._url = url
        self._response: Any = None
        self._observed = False

    async def _resolve(self) -> Any:
        if self._response is None:
            # httpx.stream() liefert einen async Context Manager, manche
            # Clients liefern ein awaitable Objekt. Beide Formen werden
            # akzeptiert — bewertet wird die echte Response nach Empfang.
            if hasattr(self._awaited, "__await__"):
                self._response = await self._awaited
            elif hasattr(self._awaited, "__aenter__"):
                self._response = await self._awaited.__aenter__()
            else:
                raise TypeError("stream() liefert weder Awaitable noch AsyncContextManager")
        if not self._observed:
            self._observed = True
            _probe_http_response(self._headers, self._url, self._response)
        return self._response

    def __await__(self):
        return self._resolve().__await__()

    async def __aenter__(self) -> Any:
        return await self._resolve()

    async def __aexit__(self, *exc_info: Any) -> Any:
        aexit = getattr(self._awaited, "__aexit__", None)
        if aexit is not None:
            return await aexit(*exc_info)
        close = getattr(self._response, "aclose", None)
        if close is not None:
            await close()
        return False


class _SyncStreamProxy:
    """Kontext-Manager-Proxy für httpx.Client.stream()."""

    def __init__(self, context: Any, headers: Any, url: Any):
        self._context = context
        self._headers = headers
        self._url = url
        self._response: Any = None
        self._observed = False

    def _resolve(self) -> Any:
        if self._response is None:
            if hasattr(self._context, "__enter__"):
                self._response = self._context.__enter__()
            else:
                self._response = self._context
        if not self._observed:
            self._observed = True
            _probe_http_response(self._headers, self._url, self._response)
        return self._response

    def __enter__(self) -> Any:
        return self._resolve()

    def __exit__(self, *exc_info: Any) -> Any:
        context = self._context
        if hasattr(context, "__exit__"):
            return context.__exit__(*exc_info)
        return False


def _probe_call_headers(kwargs: dict, request: Any = None) -> Any:
    headers = kwargs.get("headers")
    if headers is None and request is not None:
        headers = getattr(request, "headers", None)
    return headers


def _probe_call_url(args: tuple, kwargs: dict, request: Any = None) -> Any:
    if request is not None:
        return getattr(request, "url", "") or kwargs.get("url", "")
    return args[1] if len(args) > 1 else kwargs.get("url", "")


def install_production_hop_probe() -> bool:
    """Instrumentiert den gemeinsamen HTTP-Client, damit read_inbound() läuft.

    Alle Produktions-Call-Sites injizieren ihren traceparent ueber
    ``inject_headers()`` und benutzen httpx. Der Probe ist idempotent,
    transparent (gibt Response/Exception unveraendert zurueck) und kann mit
    ``ARCHON_TRACE_HOP_PROBE=0`` hart abgeschaltet werden.
    """
    global _HOP_PROBE_INSTALLED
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
    existing = [
        getattr(cls, name, None)
        for cls in (async_cls, sync_cls) for name in methods
    ]
    if all(getattr(m, "__archon_hop_probe__", False) for m in existing if m is not None) \
            and all(m is not None for m in existing):
        _HOP_PROBE_INSTALLED = True
        return True

    def _wrap_async(original, method_name):
        @functools.wraps(original)
        async def _async_call(self, *args, **kwargs):
            request = args[0] if method_name == "send" and args else None
            url = _probe_call_url(args, kwargs, request)
            headers = _probe_call_headers(kwargs, request)
            try:
                response = await original(self, *args, **kwargs)
            except Exception as exc:
                _probe_http_error(headers, url, exc)
                raise
            _probe_http_response(headers, url, response)
            return response

        @functools.wraps(original)
        def _async_stream(self, *args, **kwargs):
            url = _probe_call_url(args, kwargs)
            headers = _probe_call_headers(kwargs)
            try:
                awaited = original(self, *args, **kwargs)
            except Exception as exc:
                _probe_http_error(headers, url, exc)
                raise
            return _AsyncStreamProxy(awaited, headers, url)

        _fn = _async_stream if method_name == "stream" else _async_call
        setattr(_fn, "__archon_hop_probe__", True)
        return _fn

    def _wrap_sync(original, method_name):
        @functools.wraps(original)
        def _sync_call(self, *args, **kwargs):
            request = args[0] if method_name == "send" and args else None
            url = _probe_call_url(args, kwargs, request)
            headers = _probe_call_headers(kwargs, request)
            try:
                response = original(self, *args, **kwargs)
            except Exception as exc:
                _probe_http_error(headers, url, exc)
                raise
            _probe_http_response(headers, url, response)
            return response

        @functools.wraps(original)
        def _sync_stream(self, *args, **kwargs):
            url = _probe_call_url(args, kwargs)
            headers = _probe_call_headers(kwargs)
            try:
                context = original(self, *args, **kwargs)
            except Exception as exc:
                _probe_http_error(headers, url, exc)
                raise
            return _SyncStreamProxy(context, headers, url)

        _fn = _sync_stream if method_name == "stream" else _sync_call
        setattr(_fn, "__archon_hop_probe__", True)
        return _fn

    for cls, wrap in ((async_cls, _wrap_async), (sync_cls, _wrap_sync)):
        for name in methods:
            original = getattr(cls, name, None)
            if original is None or getattr(original, "__archon_hop_probe__", False):
                continue
            setattr(cls, name, wrap(original, name))
    _HOP_PROBE_INSTALLED = True
    return True


def _maybe_install_production_hop_probe() -> bool:
    if _HOP_PROBE_INSTALLED:
        return True
    return install_production_hop_probe()
