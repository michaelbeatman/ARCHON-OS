"""
backend/trace_retention.py
Begrenzt die technischen Ablaufprotokolle (otel_spans/otel_traces).

Ohne Begrenzung bestand agentic_memory.db zu ueber 90 Prozent aus Protokollen
einzelner Seitenaufrufe. Jede Sicherung kopierte sie mit.

Aufbewahrung (einstellbar unter ``fleet_and_hygiene``):
* Lebenszeichen-Abfragen (/livez, /readyz, /metrics): 1 Tag. Sie kommen alle
  paar Sekunden, und ein fehlgeschlagenes Lebenszeichen steht als Fehler da.
* uebrige erfolgreiche Aufrufe: 7 Tage, so lange wie die fertigen Sicherungen.
* Fehler: 30 Tage, damit sich wiederkehrende Stoerungen vergleichen lassen.
* KI-, Agenten- und Werkzeug-Schritte sowie alles mit Token oder Kosten: nie.
  Darauf beruhen die Kostenanzeige und die Nachweise.

``audit_log`` wird hier bewusst nicht angefasst (verkettetes GoBD-Protokoll).
"""
from __future__ import annotations

import datetime
import logging
import os
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.trace_retention")

_PROBE_NAMES = ("http.get./livez", "http.get./readyz", "http.get./metrics")
_KEEP_SPAN_TYPES = ("llm", "agent", "tool", "delegation", "gate")
_BATCH = 5000
_VACUUM_MIN_FREE_RATIO = 0.2


def _config() -> Dict[str, Any]:
    from backend.autonomy_settings import get_module_config

    return get_module_config("fleet_and_hygiene")


def _cutoff(now: datetime.datetime, days: int) -> str:
    return (now - datetime.timedelta(days=max(1, days))).isoformat()


def _delete_batched(conn: sqlite3.Connection, table: str, where: str, params: Tuple[Any, ...]) -> int:
    """Loescht in kleinen Schritten, damit andere Schreiber nicht warten muessen."""
    rowids: List[Tuple[int]] = conn.execute(f"SELECT rowid FROM {table} WHERE {where}", params).fetchall()
    for start in range(0, len(rowids), _BATCH):
        with conn:
            conn.executemany(f"DELETE FROM {table} WHERE rowid = ?", rowids[start : start + _BATCH])
    return len(rowids)


def _compact(conn: sqlite3.Connection) -> bool:
    """Gibt frei gewordenen Platz zurueck, aber nur wenn es sich lohnt."""
    pages = conn.execute("PRAGMA page_count").fetchone()[0]
    free = conn.execute("PRAGMA freelist_count").fetchone()[0]
    if not pages or free / pages < _VACUUM_MIN_FREE_RATIO:
        return False
    try:
        conn.execute("VACUUM")
    except sqlite3.OperationalError as exc:
        # Gerade in Benutzung: der freie Platz wird wiederverwendet, der
        # naechste Lauf versucht es erneut.
        logger.info("[TraceRetention] Verkleinern verschoben: %s", exc)
        return False
    return True


def prune_traces(db_path: Optional[str] = None, now: Optional[datetime.datetime] = None) -> Dict[str, Any]:
    """Entfernt abgelaufene Protokollzeilen; liefert Anzahl und Groesse."""
    cfg = _config()
    if not cfg.get("trace_retention_enabled", False):
        return {"status": "disabled", "spans": 0, "traces": 0}
    from backend.db_paths import DB_BUSY_TIMEOUT_S, resolve_db

    if db_path is None:
        db_path = resolve_db("agentic_memory.db")
    if not os.path.isfile(db_path):
        return {"status": "skipped", "spans": 0, "traces": 0}

    now = now or datetime.datetime.now(datetime.timezone.utc)
    probes = _cutoff(now, int(cfg.get("trace_probe_keep_days", 1)))
    normal = _cutoff(now, int(cfg.get("trace_keep_days", 7)))
    errors = _cutoff(now, int(cfg.get("trace_error_keep_days", 30)))
    size_before = os.path.getsize(db_path)

    conn = sqlite3.connect(db_path, timeout=DB_BUSY_TIMEOUT_S)
    try:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {"otel_spans", "otel_traces"} <= tables:
            return {"status": "skipped", "spans": 0, "traces": 0}
        kept = ",".join("?" * len(_KEEP_SPAN_TYPES))
        names = ",".join("?" * len(_PROBE_NAMES))
        spans = _delete_batched(
            conn,
            "otel_spans",
            f"COALESCE(cost_usd, 0) = 0 AND COALESCE(total_tokens, 0) = 0 "
            f"AND LOWER(span_type) NOT IN ({kept}) AND ("
            f"(status = 'OK' AND name IN ({names}) AND start_time < ?) "
            f"OR (status = 'OK' AND start_time < ?) OR start_time < ?)",
            (*_KEEP_SPAN_TYPES, *_PROBE_NAMES, probes, normal, errors),
        )
        # Klammern um Aufrufe ohne verbliebene Schritte.
        traces = _delete_batched(
            conn,
            "otel_traces",
            "COALESCE(total_cost_usd, 0) = 0 AND COALESCE(total_tokens, 0) = 0 "
            "AND NOT EXISTS (SELECT 1 FROM otel_spans s WHERE s.trace_id = otel_traces.trace_id) "
            f"AND ((name IN ({names}) AND start_time < ?) "
            "OR (status <> 'ERROR' AND start_time < ?) OR start_time < ?)",
            (*_PROBE_NAMES, probes, normal, errors),
        )
        compacted = _compact(conn)
    finally:
        conn.close()
    return {
        "status": "success",
        "spans": spans,
        "traces": traces,
        "compacted": compacted,
        "freed_bytes": max(0, size_before - os.path.getsize(db_path)),
    }
