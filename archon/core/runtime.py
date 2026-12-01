"""
Gemeinsame Laufzeit-Basis für Archon OS.

Alles, was main.py UND die ausgelagerten Router brauchen: Pfade, Ticker,
SSE-Broadcast, JSON-Helfer, atomare Writes. Dieses Modul importiert niemals
main.py — dadurch ist es zyklenfrei und von überall nutzbar.
"""

from __future__ import annotations

import asyncio
import datetime
import json

# --------------------------------------------------------------------------
# Pfade
# --------------------------------------------------------------------------
import logging
import os
import sys
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional

from archon.core.config import config
from backend.platform_paths import OBSIDIAN_VAULT, OBSIDIAN_VAULT_ALT

logger = logging.getLogger("archon_os")

# Gemeinsames Lock fuer alle Read-Modify-Write-Zugriffe auf agent_profiles.json / org_hierarchy.json (WP-6)
PROFILE_SSOT_LOCK = threading.RLock()

# Wurzel des Projekts (archon/core/runtime.py -> ../..) - Ersatz fuer das
# frueher verwendete os.path.dirname(__file__) aus main.py.
APP_ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))

# Container-Erkennung: Windows bildet '/app/...' auf 'C:\app\...' ab — dort
# darf NICHT der Linux-Container-Pfad gewaehlt werden (die Pfad-Baselines
# sind POSIX). /.dockerenv ist das zuverlaessige Signal im Docker-Container.
_IN_CONTAINER = os.name != "nt" and (
    os.path.exists("/app/agent_workspace") or os.path.exists("/.dockerenv")
)
WORKSPACE_DIR = "/app/agent_workspace" if _IN_CONTAINER else "./agent_workspace"
MEMORY_DIR = "/app/data" if (_IN_CONTAINER and os.path.exists("/app/data")) else "."
DATA_DIR = MEMORY_DIR
SETTINGS_FILE = os.path.join(WORKSPACE_DIR, "settings.json")


def resolve_obsidian_vault_path() -> str:
    env_path = config.obsidian_vault_path
    if env_path and os.path.exists(env_path):
        return env_path

    if sys.platform != "win32":
        candidates = [
            OBSIDIAN_VAULT,
            "/app/data/obsidian",
            os.path.join(WORKSPACE_DIR, "obsidian_vault"),
        ]
    else:
        candidates = [
            OBSIDIAN_VAULT,
            OBSIDIAN_VAULT_ALT,
            os.path.expanduser("~/Documents/Obsidian Vault"),
            os.path.join(WORKSPACE_DIR, "obsidian_vault"),
        ]
    for candidate in candidates:
        if candidate and os.path.exists(candidate) and os.path.isdir(candidate):
            return candidate
    parent = os.path.dirname(OBSIDIAN_VAULT.rstrip("/\\")) or "/"
    if os.path.isdir(parent) and os.access(parent, os.W_OK):
        return OBSIDIAN_VAULT
    return os.path.join(WORKSPACE_DIR, "obsidian_vault")


OBSIDIAN_VAULT_DIR = resolve_obsidian_vault_path()

# --------------------------------------------------------------------------
# In-Memory Ticker + SSE-Broadcast
# --------------------------------------------------------------------------
ticker_entries: List[str] = []
_TICKER_LOCK = threading.Lock()
_SSE_SUBSCRIBERS: List[asyncio.Queue] = []
# F-08: broadcast_event laeuft aus mehreren Threads (main.py-Hintergrund,
# operations_api); Appends/Removes auf der Liste brauchen eine Sperre.
_SSE_SUB_LOCK = threading.Lock()
# Batch B/8: begrenzte Puffer fuer Event-Push-Abonnenten (z. B. Delegations-
# Watcher). Verhindert unbegrenztes Wachstum, wenn ein Consumer nicht liest.
_SSE_QUEUE_MAXSIZE = 256
_IO_EXECUTOR = None
_IO_EXECUTOR_LOCK = threading.Lock()


def _get_io_executor():
    global _IO_EXECUTOR
    if _IO_EXECUTOR is None:
        with _IO_EXECUTOR_LOCK:
            if _IO_EXECUTOR is None:
                from concurrent.futures import ThreadPoolExecutor
                _IO_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="archon_io")
    return _IO_EXECUTOR


async def run_io_bound(func, *args, **kwargs):
    """Führt blockierende Sync-I/O in einem begrenzten 4-Worker-Threadpool aus (verhindert pids_limit-Exhaustion)."""
    import functools
    loop = asyncio.get_running_loop()
    call = functools.partial(func, *args, **kwargs) if kwargs else (lambda: func(*args))
    return await loop.run_in_executor(_get_io_executor(), call)


def _put_sse_nowait_safe(q: asyncio.Queue, payload: str) -> None:
    try:
        q.put_nowait(payload)
    except asyncio.QueueFull:
        logger.debug("[Runtime] SSE-Queue voll, Event verworfen")
    except Exception:
        with _SSE_SUB_LOCK:
            try:
                _SSE_SUBSCRIBERS.remove(q)
            except ValueError as exc:
                logger.debug(f"[Runtime] SSE-Abonnent bereits entfernt: {exc}")


def _sse_trace_context() -> Dict[str, str]:
    """D16: Trace-Kontext in das SSE-Payload (Systemgrenze SSE → Browser/Telegram)."""
    try:
        from backend.trace_context import (
            child_span,
            current_trace_id,
            current_tracestate,
            format_traceparent,
            should_sample,
        )
        if not current_trace_id():
            return {}
        # Jedes Broadcast-Event ist eine eigene Systemgrenze: neuer Child-Span
        # bei gleicher trace_id, sonst wuerden alle SSE-Frames die Span-ID des
        # Senders wiederholen (Self-Parenting).
        with child_span() as (tid, sid, parent_sid):
            ctx = {
                "trace_id": tid,
                "span_id": sid,
                "traceparent": format_traceparent(tid, sid, should_sample()),
            }
            ts = current_tracestate()
            if ts:
                ctx["tracestate"] = ts
            return ctx
    except Exception as exc:
        # A9-DELEGATED (D16/MED): kein stiller DEBUG-Swallower mehr. Der
        # Fehlerzaehler ist in get_tracing_status() als sse_trace sichtbar.
        logger.warning("[Runtime] SSE-Trace-Kontext nicht verfügbar: %s", exc)
        try:
            from backend.trace_context import note_local_trace_error
            note_local_trace_error("sse-trace", exc)
        except Exception as _count_exc:
            logger.debug("[Runtime] SSE-Trace-Fehlerzaehler nicht erreichbar: %s", _count_exc)
        return {}


def broadcast_event(event_type: str, data: Optional[Dict[str, Any]] = None) -> None:
    """Typisiertes Server-Sent Event an alle verbundenen Web-Clients.

    F-08: Ein voller Client-Puffer (QueueFull) trennt den Client NICHT mehr ab.
    """
    payload = json.dumps({
        "type": event_type,
        "timestamp": time.time(),
        **_sse_trace_context(),
        "data": data or {},
    })
    try:
        running_loop = asyncio.get_running_loop()
    except RuntimeError:
        running_loop = None

    dead = []
    with _SSE_SUB_LOCK:
        subscribers = list(_SSE_SUBSCRIBERS)

    for q in subscribers:
        q_loop = getattr(q, "_loop", None)
        if q_loop is not None and q_loop.is_running() and q_loop is not running_loop:
            try:
                q_loop.call_soon_threadsafe(_put_sse_nowait_safe, q, payload)
            except Exception:
                dead.append(q)
            continue
        try:
            q.put_nowait(payload)
        except asyncio.QueueFull:
            continue
        except Exception:
            dead.append(q)

    if dead:
        with _SSE_SUB_LOCK:
            for dq in dead:
                try:
                    _SSE_SUBSCRIBERS.remove(dq)
                except ValueError as exc:
                    logger.debug(f"[Runtime] Toter SSE-Abonnent bereits entfernt: {exc}")


def subscribe_events() -> asyncio.Queue:
    """Registriert eine neue, begrenzte Event-Queue am In-Process-Bus.

    Gegenstueck zu ``broadcast_event``: alles, was ueber den Bus gesendet wird
    (u. a. ``kanban_updated``), landet auch in dieser Queue. Der Aufrufer muss
    ``unsubscribe_events`` in einem ``finally`` aufrufen.
    """
    q: asyncio.Queue = asyncio.Queue(maxsize=_SSE_QUEUE_MAXSIZE)
    with _SSE_SUB_LOCK:
        _SSE_SUBSCRIBERS.append(q)
    return q


def unsubscribe_events(q: asyncio.Queue) -> None:
    """Entfernt eine zuvor registrierte Event-Queue sicher und idempotent."""
    with _SSE_SUB_LOCK:
        try:
            _SSE_SUBSCRIBERS.remove(q)
        except ValueError as exc:
            logger.debug(f"[Runtime] Event-Abonnent bereits entfernt: {exc}")


def add_ticker(agent_name: str, message: str) -> None:
    ts = datetime.datetime.now().strftime("%H:%M:%S")
    with _TICKER_LOCK:
        ticker_entries.append(f"[{ts}] {agent_name}: {message}")
        if len(ticker_entries) > 20:
            ticker_entries.pop(0)
    broadcast_event("ticker_update", {"agent": agent_name, "message": message, "time": ts})


# --------------------------------------------------------------------------
# JSON-Helfer
# --------------------------------------------------------------------------
def _load_json(filepath: str, default: Any) -> Any:
    if os.path.exists(filepath):
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return default
    return default


def _save_json(filepath: str, data: Any) -> None:
    try:
        atomic_write_json(filepath, data)
    except Exception as e:
        print(f"Error saving {filepath}: {e}", file=sys.stderr)
        raise


def atomic_write_json(filepath: str, data: Any, indent: int = 2) -> None:
    """Schreibt JSON atomar: Temp-Datei + fsync + os.replace.

    Verhindert halb geschriebene Zustandsdateien bei Absturz oder parallelem
    Schreiben (vorher gab es 8 eigene Implementierungen davon).
    """
    directory = os.path.dirname(os.path.abspath(filepath)) or "."
    os.makedirs(directory, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=directory, prefix=".tmp_", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=indent)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, filepath)
        # A3-DELEGATED (M16/M17): ohne dir-fsync kann der Rename nach
        # Stromausfall im FS-Journal verloren gehen (Muster vault.py:94-104).
        try:
            dir_fd = os.open(directory, os.O_RDONLY)
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
        except OSError as exc:
            logger.debug("[Runtime] Dir-fsync fuer %s nicht moeglich: %s", filepath, exc)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError as exc:
            logger.debug(f"[Runtime] Temp-Datei {tmp} konnte nicht aufgeraeumt werden: {exc}")
        raise


async def read_upload_capped(
    file: Any,
    max_bytes: int = 25 * 1024 * 1024,
    *,
    status_code: int = 413,
    detail: Optional[Any] = None,
) -> bytes:
    """Liest einen FastAPI-UploadFile mit harter Byte-Obergrenze (Memory-DoS-Schutz, B-02).

    Liest hoechstens ``max_bytes + 1`` Bytes ein, bevor der gesamte Body im RAM
    materialisiert wird, und bricht bei Ueberschreitung mit HTTP 413 (oder
    uebergebenem ``status_code``) ab.
    """
    from fastapi import HTTPException

    limit = max(1, int(max_bytes))
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status_code=status_code,
            detail=detail
            if detail is not None
            else f"Upload ueberschreitet das Limit von {limit // (1024 * 1024) or 1} MB.",
        )
    return bytes(data)




__all__ = [
    "APP_ROOT", "logger", "WORKSPACE_DIR", "MEMORY_DIR", "DATA_DIR", "SETTINGS_FILE", "OBSIDIAN_VAULT_DIR",
    "resolve_obsidian_vault_path", "ticker_entries", "add_ticker", "broadcast_event",
    "subscribe_events", "unsubscribe_events",
    "_SSE_SUBSCRIBERS", "_SSE_SUB_LOCK", "_load_json", "_save_json", "atomic_write_json",
]