"""Protokoll eines Agenten: Aufgaben, Läufe und Verbrauch als einzelne Einträge mit Ursache.

Liefert Rohwerte (Art, Titel, Ursache, Zeitpunkt). Den lesbaren Satz bildet die Oberfläche.
"""
from __future__ import annotations

import json
import logging
import sqlite3
import time
from typing import Any, Callable, Dict, List, Optional

from backend.agent_scorecard_engine import _agent_handles, _to_epoch

logger = logging.getLogger(__name__)

ERROR_KINDS = {"failed", "worker_timeout", "timed_out", "crashed", "spawn_failed", "gave_up", "zombie_reset"}
WARN_KINDS = {"blocked", "awaiting_approval", "quality_review_changes_requested", "waiting_for_dependency"}
CAUSE_KEYS = ("error", "reason", "message", "detail", "summary", "note")
MAX_ENTRIES = 400


def _cause(payload: Any) -> str:
    """Die aussagekräftigste Angabe aus dem Ereignis, sonst leer."""
    try:
        data = json.loads(payload) if isinstance(payload, str) else payload
    except ValueError:
        return str(payload).strip()[:400]
    if not isinstance(data, dict):
        return str(data or "").strip()[:400]
    for key in CAUSE_KEYS:
        if data.get(key):
            return str(data[key]).strip()[:400]
    return ""


def _level(kind: str) -> str:
    if kind in ERROR_KINDS or kind.endswith(("_failed", "_error")):
        return "error"
    return "warn" if kind in WARN_KINDS else "info"


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}


def _task_entries(conn: sqlite3.Connection, tasks: Dict[str, Dict[str, Any]], since: float) -> List[Dict[str, Any]]:
    if not tasks:
        return []
    marks = ",".join("?" * len(tasks))
    rows = conn.execute(
        f"SELECT id, task_id, kind, payload, created_at FROM task_events WHERE task_id IN ({marks}) "
        "ORDER BY id DESC LIMIT 1000",
        list(tasks),
    ).fetchall()
    entries, explained = [], set()
    for row in rows:
        stamp = _to_epoch(row[4]) or 0.0
        if stamp < since:
            continue
        kind = str(row[2] or "")
        task = tasks[row[1]]
        level = _level(kind)
        cause = _cause(row[3])
        if level == "error":
            explained.add(row[1])
            cause = cause or str(task.get("last_failure_error") or "")
        entries.append({
            "id": f"e{row[0]}", "ts": stamp, "group": "task", "kind": kind, "level": level,
            "task_id": row[1], "title": task["title"], "cause": cause, "status": task["status"],
        })
    # Fehlgeschlagene Aufgaben ohne eigenes Ereignis dürfen nicht still fehlen.
    for task_id, task in tasks.items():
        stamp = _to_epoch(task.get("completed_at")) or _to_epoch(task.get("started_at")) or _to_epoch(task.get("created_at")) or 0.0
        error = str(task.get("last_failure_error") or "").strip()
        if task_id in explained or stamp < since or not (error or task["status"] == "failed"):
            continue
        entries.append({
            "id": f"t{task_id}", "ts": stamp, "group": "task", "kind": "failed", "level": "error",
            "task_id": task_id, "title": task["title"], "cause": error[:400], "status": task["status"],
        })
    return entries


def _run_entries(conn: sqlite3.Connection, tasks: Dict[str, Dict[str, Any]], since: float) -> List[Dict[str, Any]]:
    """Läufe des Hermes-Dispatchers; die Tabelle gibt es nur, wenn Hermes sie angelegt hat."""
    cols = _columns(conn, "task_runs")
    if not tasks or not {"id", "task_id"} <= cols:
        return []
    wanted = [c for c in ("id", "task_id", "status", "outcome", "error", "summary", "started_at", "ended_at") if c in cols]
    marks = ",".join("?" * len(tasks))
    rows = conn.execute(
        f"SELECT {', '.join(wanted)} FROM task_runs WHERE task_id IN ({marks}) ORDER BY id DESC LIMIT 200",
        list(tasks),
    ).fetchall()
    entries = []
    for row in rows:
        run = dict(zip(wanted, row))
        start, end = _to_epoch(run.get("started_at")), _to_epoch(run.get("ended_at"))
        stamp = end or start or 0.0
        if stamp < since:
            continue
        outcome = str(run.get("outcome") or run.get("status") or "")
        error = str(run.get("error") or "").strip()
        entries.append({
            "id": f"r{run['id']}", "ts": stamp, "group": "run", "kind": outcome or "run",
            "level": "error" if error or _level(outcome) == "error" else "info",
            "task_id": run["task_id"], "title": tasks[run["task_id"]]["title"],
            "cause": (error or str(run.get("summary") or ""))[:400], "status": tasks[run["task_id"]]["status"],
            "seconds": round(end - start) if start and end and end >= start else None,
        })
    return entries


def _usage_entries(conn: sqlite3.Connection, handles: List[str], since: float) -> List[Dict[str, Any]]:
    marks = ",".join("?" * len(handles))
    rows = conn.execute(
        "SELECT usage_date, SUM(tokens_used), SUM(cost_eur), SUM(dispatch_count) FROM role_daily_budget_ledger "
        f"WHERE dispatch_count > 0 AND LOWER(agent_id) IN ({marks}) GROUP BY usage_date ORDER BY usage_date DESC LIMIT 60",
        handles,
    ).fetchall()
    day = 86_400
    return [
        {"id": f"u{row[0]}", "ts": _to_epoch(row[0]) or 0.0, "group": "usage", "kind": "usage", "level": "info",
         "tokens": int(row[1] or 0), "cost": float(row[2] or 0.0), "calls": int(row[3] or 0)}
        for row in rows
        if (_to_epoch(row[0]) or 0.0) >= since - day
    ]


def agent_log(
    agent_id: str,
    hours: int,
    kanban: Callable[[], sqlite3.Connection],
    memory: Callable[[], sqlite3.Connection],
    now: Optional[float] = None,
) -> Dict[str, Any]:
    """Einträge der letzten ``hours`` Stunden, neueste zuerst. ``missing`` nennt nicht lesbare Quellen."""
    since = (now or time.time()) - hours * 3600
    handles = _agent_handles(agent_id)
    entries: List[Dict[str, Any]] = []
    missing: List[str] = []
    try:
        conn = kanban()
        try:
            cols = _columns(conn, "tasks")
            wanted = [c for c in ("id", "title", "status", "last_failure_error", "created_at", "started_at", "completed_at") if c in cols]
            marks = ",".join("?" * len(handles))
            rows = conn.execute(
                f"SELECT {', '.join(wanted)} FROM tasks WHERE LOWER(assignee) IN ({marks}) ORDER BY created_at DESC LIMIT 300",
                handles,
            ).fetchall()
            tasks = {str(row[0]): dict(zip(wanted, row)) for row in rows}
            entries += _task_entries(conn, tasks, since) + _run_entries(conn, tasks, since)
        finally:
            conn.close()
    except Exception as exc:
        logger.warning("Protokoll: Aufgaben von %s nicht lesbar: %s", agent_id, exc)
        missing.append("Aufgaben")
    try:
        conn = memory()
        try:
            entries += _usage_entries(conn, handles, since)
        finally:
            conn.close()
    except Exception as exc:
        logger.warning("Protokoll: Verbrauch von %s nicht lesbar: %s", agent_id, exc)
        missing.append("Verbrauch")
    entries.sort(key=lambda entry: entry["ts"], reverse=True)
    return {
        "agent_id": agent_id,
        "hours": hours,
        "entries": entries[:MAX_ENTRIES],
        "errors": sum(1 for entry in entries if entry["level"] == "error"),
        "missing": missing,
    }
