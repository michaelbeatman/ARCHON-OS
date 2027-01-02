"""Meldet offenen Oberflaechen, dass sich Daten geaendert haben (SSE ``data_changed``).

Geschrieben wird an Dutzenden Stellen und auch von anderen Prozessen (Hermes, MCP).
Deshalb beobachtet ein einziger Waechter die Dateien selbst, statt dass jede Stelle
einzeln meldet. Er laeuft nur, solange eine Oberflaeche zuschaut, vergleicht zuerst
Zeit und Groesse der Dateien und liest eine Datenbank nur nach einer Aenderung
(nur lesend, ohne sie offen zu halten). Gesendet werden nur Bereichsnamen, keine Inhalte.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Dict, List, NamedTuple, Optional, Set, Tuple

from archon.core.runtime import broadcast_event

logger = logging.getLogger("archon_os")

INTERVAL_S = 2.0
EVENT = "data_changed"

_Stamp = Tuple[Tuple[int, int], ...]

# Spalten, die in den Listen sichtbar sind. Herzschlaege und Zeitstempel zaehlen nicht als Aenderung.
_TASKS_SQL = "SELECT id, title, status, assignee, priority, block_kind FROM tasks ORDER BY id"
_RUNS_SQL = "SELECT tenant_id, run_id, status FROM workflow_runs ORDER BY tenant_id, run_id"
_REQUESTS_SQL = "SELECT id, status, first_approver FROM approval_requests ORDER BY id"
_OPS_TASKS_SQL = "SELECT id, status FROM tasks ORDER BY id"


class Source(NamedTuple):
    """Eine beobachtete Datei; ohne ``sql`` zaehlt jede Aenderung an der Datei."""

    area: str
    path: Path
    sql: str = ""


def sources() -> List[Source]:
    """Alle derzeit vorhandenen Quellen; neue Mandanten kommen von selbst dazu."""
    from archon.core.permissions import PERMISSION_GATES_FILE
    from backend.db_paths import APP_DATA_DIR, resolve_db

    data = Path(APP_DATA_DIR)
    found = [
        Source("approvals", Path(resolve_db("agentic_memory.db")), _REQUESTS_SQL),
        Source("approvals", data / "ops.db", _OPS_TASKS_SQL),
        Source("approvals", Path(PERMISSION_GATES_FILE)),
    ]
    try:
        with os.scandir(data / "tenants") as entries:
            tenants = sorted(e.path for e in entries if e.is_dir())
    except OSError:
        tenants = []
    for tenant in tenants:
        found.append(Source("kanban", Path(tenant) / "kanban.db", _TASKS_SQL))
        found.append(Source("workflows", Path(tenant) / "ops.db", _RUNS_SQL))
    return found


def _stamp(path: Path, with_wal: bool) -> _Stamp:
    marks: List[Tuple[int, int]] = []
    for name in (str(path), f"{path}-wal") if with_wal else (str(path),):
        try:
            st = os.stat(name)
            # Schon das Lesen kann eine leere -wal anlegen; die zaehlt nicht.
            marks.append((st.st_mtime_ns, st.st_size) if st.st_size else (0, 0))
        except OSError:
            marks.append((0, 0))
    return tuple(marks)


def _digest(source: Source) -> str:
    """Pruefsumme der sichtbaren Spalten; ohne passende Tabelle leer."""
    if not source.path.is_file():
        return ""
    seen = hashlib.sha256()
    with closing(sqlite3.connect(f"{source.path.resolve().as_uri()}?mode=ro", uri=True, timeout=1.0)) as conn:
        try:
            for row in conn.execute(source.sql):
                seen.update(repr(row).encode("utf-8", "replace"))
        except sqlite3.OperationalError as exc:
            if "no such" in str(exc):
                return ""
            raise
    return seen.hexdigest()


class ChangeDetector:
    """Vergleicht den Stand der Quellen mit dem vorigen Blick."""

    def __init__(self) -> None:
        self._stamps: Dict[Tuple[str, str], _Stamp] = {}
        self._digests: Dict[Tuple[str, str], str] = {}

    def poll(self) -> Set[str]:
        changed: Set[str] = set()
        for source in sources():
            key = (source.area, str(source.path))
            stamp = _stamp(source.path, bool(source.sql))
            if self._stamps.get(key) == stamp:
                continue
            try:
                digest = _digest(source) if source.sql else repr(stamp)
            except sqlite3.Error as exc:
                # Gerade gesperrt oder in Wiederherstellung: beim naechsten Blick erneut versuchen.
                logger.debug("[Live] %s gerade nicht lesbar: %s", source.path.name, exc)
                continue
            if key in self._digests and self._digests[key] != digest:
                changed.add(source.area)
            self._stamps[key] = stamp
            self._digests[key] = digest
        return changed


_viewers = 0
_task: Optional[asyncio.Task[None]] = None


async def _watch() -> None:
    detector = ChangeDetector()
    while True:
        try:
            areas = await asyncio.to_thread(detector.poll)
            if areas:
                broadcast_event(EVENT, {"areas": sorted(areas)})
        except Exception as exc:
            logger.warning("[Live] Aenderungen nicht lesbar: %s", exc)
        await asyncio.sleep(INTERVAL_S)


def viewer_joined() -> None:
    """Eine Oberflaeche schaut zu; die erste startet den Waechter."""
    global _viewers, _task
    _viewers += 1
    if _task is None or _task.done():
        _task = asyncio.get_running_loop().create_task(_watch(), name="archon-live-changes")


def viewer_left() -> None:
    """Die letzte Oberflaeche ist weg: Waechter anhalten."""
    global _viewers, _task
    _viewers = max(0, _viewers - 1)
    if _viewers == 0 and _task is not None:
        _task.cancel()
        _task = None
