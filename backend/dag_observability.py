"""P4-B: OTEL-Span-Kontext und Recovery-Audit der DAG-Engine.

Exakt aus workflow_dag_runner.py (Z. 45-54, 57-105, 122-139) extrahiert.
"""

from __future__ import annotations

import asyncio
import contextvars
import datetime
import hashlib
import json
import logging
import os
import random
import re
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from typing import Any, Awaitable, Callable, Dict, Iterator, List, Optional, Tuple

from backend.db_paths import DB_BUSY_TIMEOUT_MS, DB_BUSY_TIMEOUT_S
from backend.trace_context import note_local_trace_error

logger = logging.getLogger("archon.workflow_dag")

# D16/H4: `asyncio.to_thread()` kopiert ContextVars in den Worker, aber nicht
# zurueck in den Aufrufer. Der Runner muss sich die persistierte Root-Span-ID
# daher selbst merken und sie als explizite Parent-Kante an jeden Node-Span
# reichen — sonst entstehen parentlose Roots im Trace-Baum.
_RUN_ROOT_SPANS: Dict[str, str] = {}


def _otel_root_span_id(trace_id: str) -> str:
    """Persistierte Root-Span-ID eines DAG-Runs (fail-closed: leerer String)."""
    return str(_RUN_ROOT_SPANS.get(str(trace_id or "")) or "")

async def _otel_start(name: str, run_id: str) -> Optional[str]:
    try:
        from backend.otel_tracer import tracer

        tid = await asyncio.to_thread(tracer.start_trace, name, run_id, "workflow_engine")
        if tid:
            root_sid = await asyncio.to_thread(
                tracer.record_root_span,
                tid,
                secrets.token_hex(8),
                name,
                {"archon.run_id": run_id, "archon.workflow": True},
            )
            if root_sid:
                _RUN_ROOT_SPANS[str(tid)] = str(root_sid)
        return tid
    except Exception as exc:
        note_local_trace_error("OTel-Trace-Start fehlgeschlagen", exc)
        return None


async def _otel_span(
    trace_id: str, *, parent_span_id: Optional[str] = None, **kwargs: Any
) -> None:
    """Node-Span mit EXPLIZITER Parent-Kante am Tracer anmelden.

    Ohne uebergebenen Parent gilt der persistierte Root-Span des Runs. Ein
    leerer Wert wird als ``None`` gereicht (kein erfundener Parent, kein
    Selbstloop) — der Tracer entscheidet dann fail-closed.
    """
    try:
        from backend.otel_tracer import tracer

        parent = str(parent_span_id or _otel_root_span_id(trace_id) or "")
        await asyncio.to_thread(
            tracer.record_span, trace_id, parent_span_id=parent or None, **kwargs
        )
    except Exception as exc:
        note_local_trace_error("OTel-Span fehlgeschlagen", exc)


async def _otel_end(trace_id: str, status: str) -> None:
    try:
        from backend.otel_tracer import tracer
        await asyncio.to_thread(tracer.end_trace, trace_id, status)
        # Cache nicht ueber die Lebensdauer des Prozesses wachsen lassen.
        _RUN_ROOT_SPANS.pop(str(trace_id or ""), None)
    except Exception as exc:
        note_local_trace_error("OTel-Trace-Ende fehlgeschlagen", exc)

# ---------------------------------------------------------------------------
# D08/F035-DAG: alle SQLite-Schreibzugriffe des DAG-Hotpaths liegen in
# SYNCHRONEN Hilfsfunktionen und werden ausschliesslich ueber asyncio.to_thread
# aufgerufen. Damit bleibt /livez bei busy_timeout=5000 responsiv.
# ---------------------------------------------------------------------------

def _recovery_audit(action: str, payload: Dict[str, Any]) -> None:
    """D07/F024: Audit-Schreibfehler nie verschlucken (einheitliche Eskalation)."""
    try:
        from backend.audit_log import chained_audit_log

        chained_audit_log.record_event(  # type: ignore[call-arg]
            category="recovery", action=action,
            payload={"ts": time.time(), **payload},
        )
    except Exception as exc:
        logger.error("[WorkflowDAG] Audit '%s' fehlgeschlagen: %s", action, exc, exc_info=exc)
        note_local_trace_error(f"DAG-Audit {action} fehlgeschlagen", exc)

