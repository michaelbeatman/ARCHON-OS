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
import logging
import os
import random
import re
import secrets
import sys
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


@contextlib.contextmanager
def _scope(trace: str, span: str, tracestate: str, sampled: Optional[bool]) -> Iterator[None]:
    """Setzt alle vier Kontext-Variablen und restauriert sie umgekehrt.

    Single Source of Truth fuer jeden Kontextwechsel — kein ``reset``-Vergessen.
    """
    tok_t = _current_trace.set(trace)
    tok_s = _current_span.set(span)
    tok_ts = _current_tracestate.set(tracestate)
    tok_sampled = _current_sampled.set(sampled)
    try:
        yield
    finally:
        _current_sampled.reset(tok_sampled)
        _current_tracestate.reset(tok_ts)
        _current_span.reset(tok_s)
        _current_trace.reset(tok_t)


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

# --- P19: Callback-Slots statt Rueck-Importe (Layer 0) ----------------------
# Die Zielmodule registrieren ihre Funktionen beim eigenen Import (Muster:
# warrant_registry.set_warrant_verifier). None = sicherer No-Op.
_HOOKS: Dict[str, Optional[Callable[..., Any]]] = {"error_sink": None, "spans": None, "bridge": None}


def _call_hook(slot: str, *args: Any, **kw: Any) -> Any:
    """Hook aufrufen; jeder Hook-Fehler wird geloggt, nie geworfen (Hotpath)."""
    hook = _HOOKS.get(slot)
    if hook is None:
        return None
    try:
        return hook(*args, **kw)
    except Exception as exc:
        logger.warning("[Trace] Hook '%s' fehlgeschlagen: %s", slot, exc)
        return None


def register_trace_error_sink(fn: Optional[Callable[[str, BaseException], None]]) -> None:
    """Registriert die zentrale Fehlerzaehlung (otel_tracer); None loescht sie."""
    _HOOKS["error_sink"] = fn


def register_otel_span_hook(fn: Optional[Callable[[], Any]]) -> None:
    """Registriert den Recorder-Lieferanten ``lambda: tracer`` (nie gecacht)."""
    _HOOKS["spans"] = fn


def _span_sink() -> Any:
    """Liefert den Span-Recorder — dynamisch, damit monkeypatch auf ``tracer`` greift.

    Reihenfolge: Modul aus ``sys.modules`` (Tests stubben ``backend.otel_tracer``
    genau dort und erwarten, dass der Stub gewinnt) → registrierter Hook
    (Modul-Global ``tracer``, nie gecacht) → None.

    P19-Hinweis: Der Hook liefert ``lambda: tracer``, also das Modul-Global des
    *echten* otel_tracer. Wuerde er vor dem ``sys.modules``-Blick greifen, liesse
    sich der Recorder nicht mehr per ``monkeypatch.setitem`` ersetzen — genau das
    braucht ``test_p10_tracing_and_proxy``. Deshalb gewinnt das Modulobjekt.
    """
    mod = sys.modules.get("backend.otel_tracer")
    from_module = getattr(mod, "tracer", None) if mod is not None else None
    if from_module is not None:
        return from_module
    return _call_hook("spans")


def register_trace_bridge_hook(fn: Optional[Callable[..., Any]]) -> None:
    """Registriert den Hop-Uebersetzer (trace_bridge); None loescht ihn."""
    _HOOKS["bridge"] = fn


def _bridge_hook() -> Optional[Callable[..., Any]]:
    """Liefert den Hop-Uebersetzer — registriert oder aus ``sys.modules``.

    Der Import von ``backend.trace_bridge`` zieht wiederum dieses Modul: wer
    zuerst laedt, gewinnt, und der andere Slot bleibt zunaechst leer. Genau
    das trat ein, wenn ein Prozess nur ``trace_context`` + ``otel_tracer``
    benutzte und der Uebersetzer nie importiert wurde — die Korrelation fiel
    dann auf ``missing`` zurueck, obwohl der Uebersetzer verfuegbar war.

    Deshalb laedt der Kern den Uebersetzer hier *lazy* nach. Das ist ein
    ``sys.modules``-Zugriff bzw. ein Import **zur Laufzeit**, keine
    Import-Anweisung auf Modulebene — die gerichtete Kante
    ``trace_context -> trace_bridge`` bleibt damit entfernt (P19). Ist das
    Modul nicht importierbar, bleibt es ehrlich bei ``None``.
    """
    hook = _HOOKS.get("bridge")
    if hook is not None:
        return hook
    mod = sys.modules.get("backend.trace_bridge")
    if mod is None:
        try:
            import importlib

            mod = importlib.import_module("backend.trace_bridge")
        except Exception as exc:  # pragma: no cover - Defensivpfad
            logger.debug("[Trace] trace_bridge nicht verfuegbar: %s", exc)
            return None
        hook = _HOOKS.get("bridge")
        if hook is not None:
            return hook
    return getattr(mod, "_kernel_bridge_hook", None)


def _bridge_result(hop: str, trace_id: str, span_id: str, parent: str, **kw: Any) -> Any:
    """Ein Slot fuer Outbound-*und* Inbound; ``response_*`` markiert inbound.

    Ohne registrierten Hook gewinnt ``trace_bridge`` aus ``sys.modules``
    (es registriert sich zwar beim Import, aber der Kern laeuft auch dann,
    wenn nur der Uebersetzer geladen wurde) — sonst ehrlich ``None``.
    """
    hook = _bridge_hook()
    if hook is None:
        return None
    try:
        return hook(
            hop, trace_id, span_id, parent, headers=kw.get("headers"),
            payload=kw.get("payload"), tracestate=kw.get("tracestate"),
            sampled=kw.get("sampled", True),
            response_headers=kw.get("response_headers"),
            response_body=kw.get("response_body"),
        )
    except Exception as exc:
        logger.warning("[Trace] Bridge-Hook fehlgeschlagen: %s", exc)
        return None


def note_local_trace_error(stage: str, exc: BaseException) -> None:
    """M4 (Re-Audit D16): zentrale Fehlerzaehlung fuer Trace-/Exportfehler.

    Vorher importierten `llm_kernel` und `workflow_dag_runner` diese Funktion
    aus diesem Modul, existierte aber nicht — beide fielen auf divergierende
    lokale Fallbacks zurueck. P19: der Sink ist registriert, nicht importiert.
    """
    _call_hook("error_sink", str(stage), exc)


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


def _lowered(headers: Optional[Mapping[str, str]] = None, *, values: bool = False) -> dict[str, str]:
    """Header case-insensitiv als Dict (W3C-Namen sind case-insensitiv)."""
    return {
        str(k).lower(): (str(v).lower() if values else v)
        for k, v in (headers or {}).items()
    }


def extract_headers(headers: Mapping[str, str]) -> Optional[str]:
    """Liest traceparent (oder X-Trace-Id als Fallback) case-insensitiv und übernimmt tracestate/Sampled-Flag."""
    lowered = _lowered(headers)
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
                    # uvicorns eigener Formatter füllt %(levelprefix)s; logging.Formatter kennt es nicht.
                    handler.formatter._fmt = handler.formatter._style._fmt = f"{fmt} trace_id=%(trace_id)s"


def extract_tracestate(headers: Mapping[str, str]) -> str:
    lowered = _lowered(headers)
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
        tracer = _span_sink()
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
        # P19: derselbe Meta-Hook; ein Fehler bleibt optional (nie Failures zaehlen).
        getattr(tracer, "record_trace_exemplar")(
            "archon_agent_dispatches_total", "archon_tokens_total",
            trace_id=trace_id,
            span_id=span_id,
            labels={"span_type": "hop"},
        )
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
    if parent_sid:
        # M8b: echte Parent-Kante des Child-Spans registrieren, bevor der
        # Produktionspfad via inject_headers() den traceparent nach aussen
        # schreibt. Die Antwort wird damit diesem Hop zugeordnet.
        _outbound_hop_parents.set({**_outbound_hop_parents.get(), new_sid: parent_sid})
    with _scope(parent_tid, new_sid, sanitize_tracestate(next_ts), sampled_decision):
        try:
            yield parent_tid, new_sid, parent_sid
        finally:
            if _record_hop:
                _record_child_hop(
                    parent_tid, new_sid, parent_sid,
                    sampled=bool(sampled_decision),
                    tracestate=str(next_ts or ""),
                )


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
    ts = sanitize_tracestate(current_tracestate() if tracestate is None else tracestate)
    decision = should_sample(sampled, ignore_parent=(sampled is None and parsed is None))
    with _scope(tid, sid, ts, decision):
        yield tid, sid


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

# P19: die vier Hop-Namen stehen als Kern-Konstante (statt trace_bridge-Import);
# tests/test_p19_layer0_cycle_breakers.py haelt beide Mengen deckungsgleich.
SUPPORTED_HOPS = frozenset({"hermes", "omniroute", "n8n", "pocketbase"})


class _HopExchange:
    """Minimal-Exchange des Kerns (Spiegel von ``trace_bridge.HopExchange``).

    Der Hook liefert Header/Payload/Korrelation; die Kante (``parent_span_id``)
    kennt dieser Kern selbst und setzt sie hier, damit die Hop-Persistenz stimmt.
    """

    def __init__(self, hop: str, trace_id: str, span_id: str, parent_span_id: str,
                 headers: Optional[Mapping[str, str]] = None,
                 payload: Optional[Dict[str, Any]] = None) -> None:
        self.hop, self.trace_id = hop, trace_id
        self.span_id, self.parent_span_id = span_id, parent_span_id
        self.headers: Dict[str, str] = dict(headers or {})
        self.payload: Dict[str, Any] = dict(payload or {})
        self.response_headers: Dict[str, str] = {}
        self.response_body: Any = None
        self.error = ""


def _build_outbound(hop: str, tid: str, sid: str, parent: str, **kw: Any) -> _HopExchange:
    """Baut die Exchange ueber den Bridge-Hook (Header/Payload vom Uebersetzer)."""
    shaped = _bridge_result(hop, tid, sid, parent, **kw)
    exchange = _HopExchange(hop, tid, sid, parent,
                            headers=getattr(shaped, "headers", None),
                            payload=getattr(shaped, "payload", None))
    if not exchange.headers:
        # Ohne Hook: die W3C-Header sind das, was der Kern selbst garantieren kann.
        exchange.headers = {
            str(k): str(v) for k, v in (kw.get("headers") or {}).items()
        }
    exchange.headers.setdefault(
        "traceparent", format_traceparent(tid, sid, bool(kw.get("sampled", True)))
    )
    ts = sanitize_tracestate(str(kw.get("tracestate") or ""))
    if ts:
        exchange.headers.setdefault("tracestate", ts)
    return exchange


class _Correlation:
    """Antwort-Einordnung des Kerns (Spiegel von ``trace_bridge.HopCorrelation``).

    Call-Sites lesen ``correlation.verification``/``.source``/``.correlation_id``
    und rufen ``.as_dict()``; ohne registrierten Uebersetzer bleibt alles
    ehrlich ``missing``.
    """

    __slots__ = ("verification", "source", "correlation_id", "detail")

    def __init__(self, verification: str, source: str, correlation_id: str, detail: str) -> None:
        self.verification, self.source = verification, source
        self.correlation_id, self.detail = correlation_id, detail

    def as_dict(self) -> Dict[str, str]:
        return {
            "verification": self.verification, "source": self.source,
            "correlation_id": self.correlation_id, "detail": self.detail,
        }


MISSING_CORRELATION = _Correlation("missing", "none", "", "")


def _read_inbound(exchange: _HopExchange, response_headers: Any = None,
                  response_body: Any = None) -> Any:
    """Ordnet die Antwort ueber den Bridge-Hook zu; ohne Hook ehrlich ``missing``.

    Der registrierte Uebersetzer liefert sein eigenes Objekt (``HopCorrelation``)
    unveraendert durch — der Kern erfindet keine Huelle.
    """
    shaped = _bridge_result(
        exchange.hop, exchange.trace_id, exchange.span_id, exchange.parent_span_id,
        headers=exchange.headers, response_headers=response_headers,
        response_body=response_body,
    )
    return MISSING_CORRELATION if shaped is None else shaped


def _hop_attrs(exchange: Any, correlation: Any = None, **extra: Any) -> Dict[str, Any]:
    """Gemeinsame Hop-Attribute fuer Hop- und Korrelations-Span."""
    attrs: Dict[str, Any] = {
        "archon.hop": True,
        "archon.hop_name": exchange.hop,
        "archon.parent_span_id": exchange.parent_span_id,
        "archon.sampled": bool(current_sampled()),
    }
    if correlation is not None:
        attrs.update({
            "archon.correlation_verification": correlation.verification,
            "archon.correlation_source": correlation.source,
            "archon.correlation_id": correlation.correlation_id,
            "archon.correlation_detail": correlation.detail,
        })
    attrs.update(extra)
    return attrs


def _record_hop_span(exchange: Any, correlation: Any, failure: str) -> None:
    """Persistiert EINEN Hop-Span mit der ID aus dem echten traceparent.

    ``child_span(_record_hop=False)`` verhindert den doppelten Standard-Hop;
    dieser Span traegt zusaetzlich die Korrelationsbewertung der Antwort.
    """
    try:
        sink = _span_sink()
        if sink is None:
            return
        sink.record_span(
            exchange.trace_id,
            name=f"hop.{exchange.hop}",
            span_type="hop",
            parent_span_id=exchange.parent_span_id or None,
            status="ERROR" if failure else "OK",
            status_message=failure or None,
            attributes=_hop_attrs(
                exchange, correlation,
                tracestate=sanitize_tracestate(current_tracestate()),
            ),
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
    with child_span(tracestate=tracestate, sampled=sampled, _record_hop=False) as (
        tid, sid, parent_sid
    ):
        exchange = _build_outbound(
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
                    exchange,
                    _read_inbound(exchange, exchange.response_headers, exchange.response_body),
                    failure,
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
    with trace_hop(hop, headers=headers, payload=payload) as exchange:
        result = call(dict(exchange.headers), dict(exchange.payload))
        _apply_call_result_to_exchange(exchange, result)
        correlation = _read_inbound(
            exchange, exchange.response_headers, exchange.response_body
        )
    return result, correlation


# ---------------------------------------------------------------------------
# M8b: Produktivverdrahtung der Hop-Korrelation (trace_hop/read_inbound)
# ---------------------------------------------------------------------------

_HOP_PROBE_INSTALLED = False


def _infer_hop_from_url(url: Any, headers: Optional[Mapping[str, str]] = None) -> str:
    """Hop aus der echten Ziel-URL ableiten — nie aus einem Client-Claim."""
    text = str(url or "").lower()
    for hop in SUPPORTED_HOPS:
        if hop in text:
            return hop
    lowered = _lowered(headers, values=True)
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
        tracer = _span_sink()
        if tracer is None:
            return
        tracer.start_trace(name="trace.hops", trace_id=exchange.trace_id)
        tracer.record_span(
            exchange.trace_id,
            name=f"hop.{exchange.hop}.correlation",
            span_type="hop_correlation",
            parent_span_id=exchange.span_id,
            status="ERROR" if failure else "OK",
            status_message=failure or None,
            attributes=_hop_attrs(
                exchange, correlation, **{"archon.outbound_span_id": exchange.span_id}
            ),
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
    lowered = _lowered(sent_headers)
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
    exchange = _build_outbound(hop, trace_id, span_id, parent, headers=lowered)
    correlation = _read_inbound(exchange, response_headers, response_body)
    exchange.response_headers = dict(response_headers or {})
    exchange.error = str(error or "")
    _record_hop_correlation(exchange, correlation, str(error or ""))
    return correlation


from backend.trace_hop_probe import (  # noqa: E402, I001
    _HOP_RESPONSE_BODY_LIMIT as _HOP_RESPONSE_BODY_LIMIT,
    _AsyncStreamProxy as _AsyncStreamProxy,
    _SyncStreamProxy as _SyncStreamProxy,
    install_production_hop_probe_impl as _install_production_hop_probe_impl,
    response_body_bytes as _response_body_bytes,
)


def install_production_hop_probe() -> bool:
    """Instrumentiert httpx transparent fuer read_inbound()-Korrelation."""
    global _HOP_PROBE_INSTALLED
    ok = _install_production_hop_probe_impl(
        observe_fn=lambda *a, **k: observe_outbound_response(*a, **k),
        error_fn=lambda *a, **k: note_local_trace_error(*a, **k),
    )
    if ok:
        _HOP_PROBE_INSTALLED = True
    return ok


def _maybe_install_production_hop_probe() -> bool:
    if _HOP_PROBE_INSTALLED:
        return True
    return install_production_hop_probe()
