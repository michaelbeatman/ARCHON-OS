"""
backend/async_write_batcher.py
Paket 1 (Feature 5): SQLite Connection-Pool & Async Write-Batching.
Puffert hochfrequente Telemetrie-, Audit- und Trace-Schreibzugriffe im RAM und schreibt sie
gebündelt in einer einzigen SQLite-WAL-Transaktion auf die Festplatte (`batch_size` Standard: 25,
`flush_interval_seconds` Standard: 2.0s). Reduziert Disk-I/O und SQLite-Lock-Contention um ~80 %.
"""

import asyncio
import json
import logging
import os
import sqlite3
import threading
import time
from collections import deque
from datetime import datetime
from types import MappingProxyType
from typing import Any, Deque, Dict, List, Optional

logger = logging.getLogger("archon.write_batcher")


class _ArchonClosingConn(sqlite3.Connection):
    def __enter__(self):
        super().__enter__()
        return self
    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()


WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# D08/M10: `max_queue` ist nur ein Flush-Trigger, kein Kapazitätslimit.
# Der Puffer braucht ein HARTES Limit, sonst wächst er bei dauerhaft
# schreibgeschützter/voller DB prozessweit bis zum OOM.
HARD_MAX_BUFFER = 10_000
MAX_SPOOL_EVENTS = 100_000
_SPOOL_LOCK = threading.Lock()


def _spool_path() -> str:
    from backend.db_paths import APP_DATA_DIR

    return os.path.join(APP_DATA_DIR, "async_write_batcher_spool.jsonl")


def _initial_db_path() -> str:
    """Startpfad NUR als Basis fuer explizite Test-Overrides — kein Datenpfad."""
    try:
        from backend.db_paths import resolve_db
        return os.path.abspath(resolve_db("agentic_memory.db"))
    except Exception as exc:
        # D03/HIGH: kein globaler Fallback. Bei FULL_TENANT_ISOLATION ist eine
        # gemeinsame agentic_memory.db eine echte Cross-Tenant-Vermischung.
        raise RuntimeError(
            f"[AsyncWriteBatcher] Resolver fuer agentic_memory.db fehlgeschlagen: {exc}"
        ) from exc


_INITIAL_DB_PATH = _initial_db_path()
# DB_PATH bleibt als expliziter Override (Tests) erhalten; produktiv wird der
# Zielpfad PRO EVENT ueber den Mandanten-Resolver bestimmt (siehe unten).
DB_PATH = _INITIAL_DB_PATH


def _resolve_batcher_db_path(tenant_id: Optional[str] = None) -> str:
    """D03/HIGH: physisch mandantenisolierter Zielpfad, nie der globale Default."""
    if DB_PATH != _INITIAL_DB_PATH:
        return os.path.abspath(DB_PATH)  # expliziter Test-Override
    from backend.db_paths import APP_DATA_DIR
    from backend.tenant_context import sanitize_tenant_id, tenant_context
    from backend.tenant_db_registry import resolve_tenant_db_path

    tid = sanitize_tenant_id(tenant_id) if tenant_id else tenant_context.get_active_tenant_id()
    name = "agentic_memory.db"
    try:
        from backend.db_consolidation import is_consolidation_active, resolve_consolidated_domain
        if is_consolidation_active(APP_DATA_DIR):
            name = resolve_consolidated_domain(name)
    except Exception:
        pass  # Konsolidierung inaktiv/unklar -> physische Tenant-DB bleibt gueltig
    return resolve_tenant_db_path(name, tid, base_dir=APP_DATA_DIR)


def _active_tenant_id() -> str:
    """D03/HIGH: kein Event ohne Mandanten-Zuordnung enqueuen."""
    from backend.tenant_context import tenant_context
    return tenant_context.get_active_tenant_id()

_CFG_TTL = 5.0
# D08/S-8.4: harte Retention fuer die gebündelte Telemetrie-Tabelle. Ohne
# Begrenzung waechst sie linear und der Statistik-Endpoint wird mit der Zeit
# langsamer. Konfigurierbar via `retention_max_rows` im write_batcher-Modul.
_DEFAULT_MAX_ROWS = 100_000
_CFG_CACHE_LOCK = threading.Lock()
# F-059: Ein EINZIGER unveraenderlicher Wert. Die Referenz-Zuweisung ist atomar,
# damit parallele Reader (Event-Loop + FastAPI-Threadpool) nie ein teils
# aktualisiertes Cache-Paar (ts/cfg) sehen.
_CFG_CACHE = MappingProxyType({"ts": 0.0, "cfg": None})


def _get_cfg() -> Dict[str, Any]:
    global _CFG_CACHE
    now = time.monotonic()
    cached = _CFG_CACHE
    cfg = cached["cfg"]
    if cfg is not None and (now - cached["ts"]) < _CFG_TTL:  # type: ignore[operator]
        return cfg  # type: ignore[return-value]

    with _CFG_CACHE_LOCK:
        cached = _CFG_CACHE
        now = time.monotonic()
        cfg = cached["cfg"]
        if cfg is not None and (now - cached["ts"]) < _CFG_TTL:  # type: ignore[operator]
            return cfg  # type: ignore[return-value]
        try:
            from backend.autonomy_settings import get_module_config
            cfg = get_module_config("write_batcher")  # type: ignore[assignment]
        except Exception:
            cfg = {  # type: ignore[assignment]
                "enabled": True,
                "batch_size": 25,
                "flush_interval_seconds": 2.0,
                "max_queue_size": 1000
            }
        _CFG_CACHE = MappingProxyType({"ts": now, "cfg": cfg})
        return cfg  # type: ignore[return-value]
_TELEMETRY_DDL = """
    CREATE TABLE IF NOT EXISTS batched_telemetry_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT,
        source_module TEXT,
        payload_json TEXT,
        created_at TEXT,
        flushed_at TEXT,
        tenant_id TEXT DEFAULT 'default'
    )
"""
def _ensure_telemetry_table(conn: sqlite3.Connection) -> None:
    """Idempotent in JEDER Ziel-DB: Tabelle plus tenant_id-Spalte sicherstellen.

    Die Migration darf nicht nur auf DB_PATH laufen: der Flush schreibt in
    physisch getrennte Mandanten-DBs, in denen die alte Tabelle ohne tenant_id
    existiert. Sonst wiederholt sich der Drain-Flush-Fehler systemisch.
    """
    conn.execute(_TELEMETRY_DDL)
    cols = {r[1] for r in conn.execute("PRAGMA table_info(batched_telemetry_events)")}
    if "tenant_id" not in cols:
        conn.execute(
            "ALTER TABLE batched_telemetry_events "
            "ADD COLUMN tenant_id TEXT DEFAULT 'default'"
        )
def _init_db() -> None:
    from backend.db_paths import get_db_connection
    with get_db_connection(DB_PATH) as conn:
        _ensure_telemetry_table(conn)
        conn.commit()
class AsyncWriteBatcher:
    def __init__(self):
        _init_db()
        self._lock = threading.Lock()
        self._buffer: Deque[Dict[str, Any]] = deque()
        self._total_enqueued = 0
        self._total_flushed_events = 0
        self._total_batch_commits = 0
        self._last_flush_time = time.time()
        self._persisted_in_db: Optional[int] = None
        self._persisted_by_db: Dict[str, int] = {}
        self._drain_lock = threading.Lock()
        self._drain_loop: Optional[asyncio.AbstractEventLoop] = None
        self._drain_thread: Optional[threading.Thread] = None
        self._drain_wakeup: Optional[asyncio.Event] = None
        self._stopped = False
        self._spooled_events = 0
        self._failed_events = 0
        def _spool_inner( items: List[Dict[str, Any]]) -> int:
            """Persistiert fehlgeschlagene Events in einer bounded JSONL-Spool-Datei.
    
            Kein stiller Drop: bei voller Spool-Datei wird hart abgebrochen, der
            Aufrufer bekommt die Exception und meldet den Schreibfehler sichtbar.
            """
            if not items:
                return 0
            path = _spool_path()
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with _SPOOL_LOCK:
                existing = 0
                if os.path.isfile(path):
                    with open(path, "r", encoding="utf-8") as fh:
                        existing = sum(1 for line in fh if line.strip())
                if existing + len(items) > MAX_SPOOL_EVENTS:
                    raise RuntimeError("spool_capacity_exceeded")
                with open(path, "a", encoding="utf-8") as fh:
                    for item in items:
                        fh.write(json.dumps(item, ensure_ascii=False, default=str) + "\n")
                self._spooled_events += len(items)
                self._failed_events += len(items)
            return len(items)
        self._spool_failed_events = _spool_inner
    async def _drain_worker(self, wakeup: asyncio.Event) -> None:
        """Eigener Task: wartet auf Signal + Intervall, flusht im Threadpool."""
        while True:
            try:
                cfg = _get_cfg()
                interval = max(0.05, min(10.0, float(cfg.get("flush_interval_seconds", 2.0))))
            except Exception:
                interval = 2.0
            try:
                await asyncio.wait_for(wakeup.wait(), timeout=interval)
            except (asyncio.TimeoutError, TimeoutError):
                pass
            wakeup.clear()
            try:
                await asyncio.to_thread(self.flush)
            except Exception as exc:
                logger.error("[AsyncWriteBatcher] Drain-Flush fehlgeschlagen: %s", exc)
    def _request_drain(self) -> None:
        """Signal an den dedizierten Drain-Loop (auch aus Sync-Callern)."""
        with self._drain_lock:
            if self._stopped:
                return  # nach stop() nie wieder einen Thread starten
            loop = self._drain_loop
            wakeup = self._drain_wakeup
            if loop is None or not loop.is_running() or wakeup is None:
                ready = threading.Event()
                holder: dict = {}
                def _run_loop() -> None:
                    own_loop = asyncio.new_event_loop()
                    asyncio.set_event_loop(own_loop)
                    own_wakeup = asyncio.Event()
                    holder["loop"] = own_loop
                    holder["wakeup"] = own_wakeup
                    own_loop.create_task(self._drain_worker(own_wakeup))
                    ready.set()
                    try:
                        own_loop.run_forever()
                    finally:
                        asyncio.set_event_loop(None)
                        own_loop.close()
                thread = threading.Thread(
                    target=_run_loop, name="archon-write-batcher-drain", daemon=True
                )
                self._drain_thread = thread
                thread.start()
                ready.wait(timeout=5.0)
                loop = holder.get("loop")
                wakeup = holder.get("wakeup")
                self._drain_loop = loop
                self._drain_wakeup = wakeup
        if loop is not None and wakeup is not None:
            try:
                loop.call_soon_threadsafe(wakeup.set)
            except RuntimeError as exc:
                logger.warning("[AsyncWriteBatcher] Drain-Signal nicht zustellbar: %s", exc)
    def stop(self, timeout: float = 5.0) -> Dict[str, Any]:
        """Shutdown-Drain: Loop stoppen, Thread joinen, Puffer final schreiben.

        Der Batcher lief vorher als reiner Daemon-Thread ohne Stopp; bei Reload
        blieb die eigene Event-Loop zurueck und der RAM-Puffer ging verloren.
        Fehlschlaege werden geloggt und im Rueckgabewert sichtbar gemacht.
       """
        with self._drain_lock:
            self._stopped = True
            loop = self._drain_loop
            thread = self._drain_thread
            wakeup = self._drain_wakeup
            self._drain_loop = None
            self._drain_wakeup = None
            if loop is None or thread is None:
                final = self.flush()
                return {
                    "stopped": True, "thread_was_running": False,
                    "thread_alive": False, "final_flush": final,
                }
            try:
                if wakeup is not None:
                    loop.call_soon_threadsafe(wakeup.set)
                loop.call_soon_threadsafe(loop.stop)
            except RuntimeError as exc:
                logger.warning("[AsyncWriteBatcher] Drain-Loop-Stopp nicht zustellbar: %s", exc)
        thread.join(timeout=timeout)
        still_alive = thread.is_alive()
        if still_alive:
            logger.error(
                "[AsyncWriteBatcher] Drain-Thread %s nach %.1fs nicht gestoppt",
                thread.name, timeout,
            )
        try:
            final = self.flush()
        except Exception as exc:
            logger.error("[AsyncWriteBatcher] Finaler Drain-Flush fehlgeschlagen: %s", exc)
            final = {"status": "error", "error": str(exc)}
        return {
            "stopped": not still_alive, "thread_was_running": True,
            "thread_alive": still_alive, "final_flush": final,
        }
    def enqueue(self, event_type: str, source_module: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        cfg = _get_cfg()
        enabled = bool(cfg.get("enabled", True))
        batch_size = int(cfg.get("batch_size", 25))
        flush_interval = float(cfg.get("flush_interval_seconds", 2.0))
        max_queue = int(cfg.get("max_queue_size", 1000))
        entry = {
            "event_type": event_type,
            "source_module": source_module,
            "payload_json": json.dumps(payload, ensure_ascii=False),
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "tenant_id": _active_tenant_id(),
        }
        should_flush = False
        with self._lock:
            if len(self._buffer) >= HARD_MAX_BUFFER:
                logger.error(
                    "[AsyncWriteBatcher] Harter Puffer-Grenzwert %s erreicht — Event abgewiesen (kein stiller Drop)",
                    HARD_MAX_BUFFER,
                )
                return {
                    "enqueued": False,
                    "error": "buffer_capacity_exceeded",
                    "batching_enabled": enabled,
                    "buffer_size": len(self._buffer),
                    "auto_flushed": False,
                }
            queue_full = len(self._buffer) >= max_queue
            self._buffer.append(entry)
            self._total_enqueued += 1
            elapsed = time.time() - self._last_flush_time
            if queue_full or not enabled or len(self._buffer) >= batch_size or elapsed >= flush_interval:
                should_flush = True
        if should_flush:
            self._request_drain()
        return {
            "enqueued": True,
            "batching_enabled": enabled,
            "buffer_size": len(self._buffer),
            "auto_flushed": should_flush,
            "flush_result": {"drain_scheduled": bool(should_flush)}
        }
    def flush(self) -> Dict[str, Any]:
        t0 = time.perf_counter()
        with self._lock:
            if not self._buffer:
                return {"flushed_count": 0, "duration_ms": 0.0}
            batch = list(self._buffer)
            self._buffer.clear()
            self._last_flush_time = time.time()
        now_iso = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        cfg = _get_cfg()
        max_rows = max(1, int(cfg.get("retention_max_rows", _DEFAULT_MAX_ROWS)))
        from backend.db_paths import get_db_connection
        groups: Dict[str, List[Dict[str, Any]]] = {}
        for item in batch:
            groups.setdefault(str(item.get("tenant_id") or "default"), []).append(item)
        failed: List[Dict[str, Any]] = []
        first_error: Optional[BaseException] = None
        for tenant_id, items in groups.items():
            db_path = _resolve_batcher_db_path(tenant_id)
            try:
                with get_db_connection(db_path) as conn:
                    _ensure_telemetry_table(conn)
                    baseline = self._persisted_by_db.get(db_path)
                    if baseline is None:
                        row = conn.execute(
                            "SELECT COUNT(*) FROM (SELECT id FROM batched_telemetry_events LIMIT ?)",
                            (max_rows,),
                        ).fetchone()
                        baseline = int(row[0] if row else 0)
                    conn.executemany("""
                        INSERT INTO batched_telemetry_events
                        (event_type, source_module, payload_json, created_at, flushed_at, tenant_id)
                        VALUES (?, ?, ?, ?, ?, ?)
                    """, [
                        (item["event_type"], item["source_module"], item["payload_json"],
                         item["created_at"], now_iso, tenant_id)
                        for item in items
                    ])
                    conn.execute(
                        # Grenz-ID per Primaerschluessel statt NOT IN: sonst liest
                        # jeder Flush (alle 2 s) die ganze Tabelle.
                        "DELETE FROM batched_telemetry_events WHERE id <= "
                        "(SELECT id FROM batched_telemetry_events ORDER BY id DESC LIMIT 1 OFFSET ?)",
                        (max_rows,),
                    )
                    conn.commit()
                self._persisted_by_db[db_path] = min(baseline + len(items), max_rows)
            except Exception as exc:
                failed.extend(items)
                if first_error is None:
                    first_error = exc
        if failed:
            failed_ids = {id(item) for item in failed}
            restore = [item for item in batch if id(item) in failed_ids]
            with self._lock:
                space = max(0, HARD_MAX_BUFFER - len(self._buffer))
                self._buffer.extendleft(reversed(restore[:space]))
            self._spool_failed_events(restore[space:])
            assert first_error is not None  # failed => ein Fehler wurde gespeichert
            raise first_error
        with self._lock:
            self._total_flushed_events += len(batch)
            self._total_batch_commits += 1
            self._persisted_in_db = sum(self._persisted_by_db.values())
        return {
            "flushed_count": len(batch),
            "batch_commits_total": self._total_batch_commits,
            "duration_ms": round((time.perf_counter() - t0) * 1000, 2)
        }
    def get_stats(self) -> Dict[str, Any]:
        cfg = _get_cfg()
        with self._lock:
            buf_len = len(self._buffer)
            enq = self._total_enqueued
            flushed = self._total_flushed_events
            commits = self._total_batch_commits
            persisted = self._persisted_in_db or 0
        io_reduction_pct = round((1.0 - (commits / max(1, flushed))) * 100, 1) if flushed > 0 else 0.0
        return {
            "enabled": bool(cfg.get("enabled", True)),
            "batch_size": int(cfg.get("batch_size", 25)),
            "flush_interval_seconds": float(cfg.get("flush_interval_seconds", 2.0)),
            "pending_in_ram_buffer": buf_len,
            "total_enqueued": enq,
            "total_flushed_events": flushed,
            "total_batch_commits": commits,
            "persisted_in_db": persisted,
            "failed_events": int(getattr(self, "_failed_events", 0) or 0),
            "spooled": int(getattr(self, "_spooled_events", 0) or 0),
            "estimated_io_reduction_pct": max(0.0, io_reduction_pct),
        }
async_write_batcher = AsyncWriteBatcher()
