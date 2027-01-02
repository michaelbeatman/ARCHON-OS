"""Gebuendeltes Schreiben der HTTP-Klammern (Root-Span + Trace-Ende).

Frueher oeffnete jede Anfrage mehrere SQLite-Verbindungen und schrieb drei
einzelne Transaktionen. Hier landen Beginn und Ende im Speicher, ein Thread
schreibt sie hoechstens eine Sekunde spaeter gemeinsam. Ohne Eintraege schlaeft
der Thread, er kostet im Leerlauf also nichts.

Nur HTTP-Klammern laufen hierueber. KI-, Agenten- und Werkzeug-Schritte sowie
die Pruefkette schreiben weiterhin sofort. Anfragen auf Audit-Pfaden werden vom
Aufrufer direkt nach der Antwort geschrieben (``flush``).
"""
from __future__ import annotations

import datetime
import json
import logging
import threading
import time
from collections import deque
from typing import Any, Deque, Dict, List, NamedTuple, Optional, Union

logger = logging.getLogger("archon.trace_ingress")

FLUSH_DELAY_S = 1.0
MAX_PENDING = 20_000


class _Begin(NamedTuple):
    trace_id: str
    span_id: str
    name: str
    started: datetime.datetime
    attributes: Optional[Dict[str, Any]]  # None = nicht gesampelt, nur Klammer


class _End(NamedTuple):
    trace_id: str
    status: str
    ended: datetime.datetime


_Event = Union[_Begin, _End]


def _now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


def _root_attributes(attributes: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Sampling-Entscheidung im Kontext der Anfrage, gleiche Regel wie record_span."""
    from backend.trace_context import audit_sampling_forced, current_sampled, current_tracestate

    attrs = {**attributes, "archon.root": True, "archon.sampled": bool(current_sampled())}
    if not attrs["archon.sampled"]:
        if not audit_sampling_forced():
            return None
        attrs["archon.sampled"] = True
        attrs["archon.audit_sampling"] = "forced_1.0"
    tracestate = current_tracestate()
    if tracestate:
        attrs["tracestate"] = tracestate
    return attrs


class TraceIngressQueue:
    def __init__(self, tracer: Any, delay_s: float = FLUSH_DELAY_S) -> None:
        self._tracer = tracer
        self._delay_s = delay_s
        self._pending: Deque[_Event] = deque()
        self._lock = threading.Lock()
        self._flush_lock = threading.Lock()
        self._wakeup = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self.dropped = 0

    def begin(self, trace_id: str, span_id: str, name: str, attributes: Dict[str, Any]) -> None:
        attrs = _root_attributes(attributes)
        if attrs is None:
            self._tracer.count_sampled_out()
        self._put(_Begin(trace_id, span_id, name, _now(), attrs))

    def end(self, trace_id: str, status: str) -> None:
        self._put(_End(trace_id, status, _now()))

    def _put(self, event: _Event) -> None:
        with self._lock:
            if len(self._pending) >= MAX_PENDING:
                # Datenbank dauerhaft gesperrt: Aelteste weichen, Anfragen laufen weiter.
                self._pending.popleft()
                self.dropped += 1
            self._pending.append(event)
            if self._thread is None or not self._thread.is_alive():
                self._thread = threading.Thread(
                    target=self._run, name="archon-trace-ingress", daemon=True
                )
                self._thread.start()
        self._wakeup.set()

    def _run(self) -> None:
        while True:
            self._wakeup.wait()
            time.sleep(self._delay_s)
            self._wakeup.clear()
            self.flush()

    def flush(self) -> int:
        """Schreibt alles Wartende in einer Transaktion; Fehler bleiben in der Warteschlange."""
        with self._flush_lock:
            with self._lock:
                batch = list(self._pending)
                self._pending.clear()
            if not batch:
                return 0
            try:
                self._tracer.write_ingress(lambda conn: self._write(conn, batch))
            except Exception as exc:
                with self._lock:
                    room = max(0, MAX_PENDING - len(self._pending))
                    keep = batch[-room:] if room else []
                    self.dropped += len(batch) - len(keep)
                    self._pending.extendleft(reversed(keep))
                self._tracer.note_local_trace_error("ingress-flush", exc)
                return 0
        for event in batch:
            if isinstance(event, _End):
                self._tracer.export_finished(event.trace_id)
        return len(batch)

    def _write(self, conn: Any, batch: List[_Event]) -> None:
        for event in batch:
            if isinstance(event, _End):
                later = conn.execute(
                    "SELECT 1 FROM otel_traces WHERE trace_id = ? AND end_time > ?",
                    (event.trace_id, event.ended.isoformat()),
                ).fetchone()
                if later:
                    continue  # Hintergrundarbeit hat die Trace danach selbst beendet.
                self._tracer.close_trace(conn.cursor(), event.trace_id, event.status, event.ended)
                continue
            started = event.started.isoformat()
            # Ein Schritt innerhalb der Anfrage kann die Zeile schon angelegt haben.
            # Dann gilt wie bisher der Name der Anfrage. Eine aeltere, fortgesetzte
            # Trace behaelt ihren.
            conn.execute(
                "INSERT INTO otel_traces (trace_id, task_id, name, status, start_time, metadata_json) "
                "VALUES (?, ?, ?, 'RUNNING', ?, '{}') "
                "ON CONFLICT(trace_id) DO UPDATE SET name = excluded.name, start_time = excluded.start_time "
                "WHERE otel_traces.start_time > excluded.start_time",
                (event.trace_id, event.trace_id, event.name, started),
            )
            if event.attributes is not None:
                conn.execute(
                    "INSERT OR IGNORE INTO otel_spans (span_id, trace_id, span_type, name, input_data, "
                    "output_data, status, start_time, end_time, attributes_json) "
                    "VALUES (?, ?, 'root', ?, '', '', 'OK', ?, ?, ?)",
                    (event.span_id, event.trace_id, event.name, started, started,
                     json.dumps(event.attributes)),
                )
