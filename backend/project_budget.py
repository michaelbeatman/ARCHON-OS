# -*- coding: utf-8 -*-
"""Budget je Projekt: Tages- und Monatslimit in EUR, ohne Eintrag kein Limit.

Ein Projekt ist, was die Projekt-Zentrale zeigt: ein Ordner in ``01_PROJEKTE`` oder
eine ``project_id`` aus ``kanban.db``. Jede bezahlte Buchung mit Aufgabe landet im
Projekt-Beleg, auch ohne Limit, damit ein spaeter gesetztes Limit sofort stimmt.
Gebucht wird der Pfad der Aufgabe (eigene Kennung, Projekt, uebergeordnete
Aufgaben); so zaehlen Unteraufgaben zum Projekt, ohne doppelt zu zaehlen.

Geprueft und gebucht wird ausschliesslich in der Transaktion der ``BudgetBank``.
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import sqlite3
from contextlib import closing
from typing import Any, Callable, Dict, Iterable, List, NamedTuple, Optional, Tuple

logger = logging.getLogger("archon.project_budget")

_MAX_DEPTH = 5

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS project_daily_ledger (
    project_path TEXT NOT NULL,
    usage_date TEXT NOT NULL,
    tokens_used INTEGER NOT NULL DEFAULT 0,
    cost_eur REAL NOT NULL DEFAULT 0.0,
    PRIMARY KEY (project_path, usage_date)
);
CREATE INDEX IF NOT EXISTS idx_project_ledger_date ON project_daily_ledger(usage_date);
CREATE TABLE IF NOT EXISTS project_budget_policies (
    project_id TEXT PRIMARY KEY,
    daily_cost_limit_eur REAL DEFAULT NULL,
    monthly_cost_limit_eur REAL DEFAULT NULL,
    updated_at TEXT NOT NULL
);
"""


class ProjectLookup(NamedTuple):
    """Projekt-Pfad einer Aufgabe; ``error`` ist gesetzt, wenn kanban.db nicht lesbar war."""

    path: str = ""
    project_ids: Tuple[str, ...] = ()
    error: str = ""


def _substring_match(pid: str, folder_names: List[Any]) -> Optional[str]:
    hits = [str(name) for name in folder_names if name == pid or (len(pid) >= 4 and pid in name)]
    return hits[0] if len(hits) == 1 else None


def pid_matches_folder(
    pid: str,
    folder: str,
    all_pids: Iterable[str],
    exact_match: Callable[[str, List[Any]], Optional[str]] = _substring_match,
) -> bool:
    """Gehoert die ``project_id`` zum Projektordner? Dieselbe Regel wie die Projekt-Zentrale."""
    if not pid:
        return False
    if pid.lower() == folder.lower() or exact_match(pid, [folder]) is not None:
        return True
    for part in folder.lower().split("-"):
        if len(part) < 4 or part in ("projekt", "2026") or part not in pid.lower():
            continue
        if sum(1 for other in all_pids if part in str(other).lower()) == 1:
            return True
    return False


def _kanban_db_path() -> str:
    from backend.runtime_hooks import resolve_hook

    return str(resolve_hook("backend.operations_api", "_get_active_kanban_db_path")() or "")


def _has_table(conn: sqlite3.Connection, name: str) -> bool:
    return conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (name,)
    ).fetchone() is not None


def _parents(conn: sqlite3.Connection, task_id: str, with_links: bool) -> List[str]:
    found = [str(r[0]) for r in conn.execute(
        "SELECT project_id FROM tasks WHERE id = ? AND COALESCE(project_id, '') != ''", (task_id,))]
    if with_links:
        found += [str(r[0]) for r in conn.execute(
            "SELECT parent_id FROM task_links WHERE child_id = ? AND COALESCE(parent_id, '') != ''",
            (task_id,))]
    return found


def _read_kanban(task_id: str) -> ProjectLookup:
    db_path = _kanban_db_path()
    if not db_path or not os.path.exists(db_path):
        return ProjectLookup()
    with closing(sqlite3.connect(db_path, timeout=5.0)) as conn:
        if not _has_table(conn, "tasks"):
            return ProjectLookup()
        pids = tuple(sorted(str(r[0]) for r in conn.execute(
            "SELECT DISTINCT project_id FROM tasks WHERE COALESCE(project_id, '') != ''")))
        if not task_id:
            return ProjectLookup("", pids)
        with_links = _has_table(conn, "task_links")
        path, level = [task_id], [task_id]
        for _ in range(_MAX_DEPTH):
            level = [p for tid in level for p in _parents(conn, tid, with_links)]
            level = [p for p in dict.fromkeys(level) if p not in path]
            if not level:
                break
            path += level
    if len(path) == 1 and task_id not in pids:
        return ProjectLookup("", pids)  # Aufgabe ohne Projekt
    return ProjectLookup(json.dumps(path, ensure_ascii=False), pids)


def lookup_project(*task_ids: Optional[str]) -> ProjectLookup:
    """Projekt der ersten genannten Aufgabe. Vor der Budget-Transaktion aufrufen, liest eine andere Datei."""
    tid = next((str(t).strip() for t in task_ids if str(t or "").strip()), "")
    if not tid:
        return ProjectLookup()
    try:
        return _read_kanban(tid)
    except Exception as exc:
        logger.error("[Projektbudget] Projekt von '%s' nicht lesbar: %s", tid, exc)
        return ProjectLookup(error=str(exc) or type(exc).__name__)


def _belongs(path: str, project_id: str, all_pids: Tuple[str, ...]) -> bool:
    try:
        keys = [str(k) for k in json.loads(path or "[]")]
    except (TypeError, ValueError):
        return False
    wanted = project_id.lower()
    if any(key.lower() == wanted for key in keys):
        return True
    return any(key in all_pids and pid_matches_folder(key, project_id, all_pids) for key in keys)


def _spent(
    conn: sqlite3.Connection, project_id: str, all_pids: Tuple[str, ...], date_prefix: str
) -> Tuple[int, float]:
    tokens, cost = 0, 0.0
    for path, tok, eur in conn.execute(
        "SELECT project_path, SUM(tokens_used), SUM(cost_eur) FROM project_daily_ledger "
        "WHERE usage_date LIKE ? GROUP BY project_path", (f"{date_prefix}%",)
    ).fetchall():
        if _belongs(path, project_id, all_pids):
            tokens, cost = tokens + int(tok or 0), cost + float(eur or 0.0)
    return tokens, cost


def _reserved(conn: sqlite3.Connection, project_id: str, all_pids: Tuple[str, ...], now: str) -> float:
    return sum(
        float(eur or 0.0) for path, eur in conn.execute(
            "SELECT project_path, SUM(cost_eur_reserved) FROM budget_reservations "
            "WHERE status = 'reserved' AND expires_at > ? AND project_path != '' "
            "GROUP BY project_path", (now,)).fetchall()
        if _belongs(path, project_id, all_pids)
    )


def _limits(conn: sqlite3.Connection) -> List[Tuple[str, Optional[float], Optional[float]]]:
    return [(str(r[0]), r[1], r[2]) for r in conn.execute(
        "SELECT project_id, daily_cost_limit_eur, monthly_cost_limit_eur FROM project_budget_policies "
        "WHERE daily_cost_limit_eur IS NOT NULL OR monthly_cost_limit_eur IS NOT NULL").fetchall()]


def _eur(value: float) -> str:
    return f"{value:.2f}".replace(".", ",") + " €"


def project_block(
    conn: sqlite3.Connection, project: ProjectLookup, now: str, estimated_eur: float
) -> Optional[Tuple[str, str]]:
    """(Fehlercode, Meldung), falls der naechste Aufruf ein Projektlimit sprengt, sonst None."""
    if estimated_eur <= 0.0 or not (project.path or project.error):
        return None
    limits = _limits(conn)
    if not limits:
        return None
    if project.error:
        return ("PROJECT_BUDGET_UNAVAILABLE",
                "Das Projekt dieser Aufgabe ist nicht lesbar, deshalb kann das Projektbudget nicht geprüft werden.")
    today = datetime.datetime.now().strftime("%Y-%m-%d")
    for project_id, daily, monthly in limits:
        if not _belongs(project.path, project_id, project.project_ids):
            continue
        reserved = _reserved(conn, project_id, project.project_ids, now)
        for limit, prefix, code, label in (
            (daily, today, "PROJECT_DAILY_EUR_BUDGET_EXCEEDED", "Tagesbudget"),
            (monthly, today[:7], "PROJECT_MONTHLY_EUR_BUDGET_EXCEEDED", "Monatsbudget"),
        ):
            if limit is None:
                continue
            used = _spent(conn, project_id, project.project_ids, prefix)[1] + reserved
            if used + estimated_eur > float(limit):
                return code, (
                    f"{label} des Projekts „{project_id}“ erreicht: {_eur(used)} von {_eur(float(limit))} "
                    "verbraucht oder reserviert. Du kannst den Betrag in der Projekt-Zentrale ändern."
                )
    return None


def book_project(conn: sqlite3.Connection, path: str, tokens: int, cost_eur: float) -> None:
    """Bucht Verbrauch auf den Projekt-Pfad, innerhalb der Transaktion der BudgetBank."""
    if not path:
        return
    conn.execute(
        "INSERT INTO project_daily_ledger (project_path, usage_date, tokens_used, cost_eur) "
        "VALUES (?, ?, ?, ?) ON CONFLICT(project_path, usage_date) DO UPDATE SET "
        "tokens_used = tokens_used + excluded.tokens_used, cost_eur = cost_eur + excluded.cost_eur",
        (path, datetime.datetime.now().strftime("%Y-%m-%d"), tokens, cost_eur),
    )


def _open_bank() -> sqlite3.Connection:
    from backend.runtime_hooks import resolve_hook

    engine = "backend.role_budget_engine"
    db_path = resolve_hook(engine, "budget_bank").db_path
    resolve_hook(engine, "init_budget_tables")(db_path)
    return resolve_hook(engine, "_get_conn")(db_path)


def get_project_budget(project_id: str) -> Dict[str, Any]:
    """Limits und Verbrauch eines Projekts. ``None`` als Limit bedeutet: keine Grenze."""
    all_pids = _read_kanban("").project_ids
    now = datetime.datetime.now()
    with closing(_open_bank()) as conn:
        row = conn.execute(
            "SELECT daily_cost_limit_eur, monthly_cost_limit_eur FROM project_budget_policies "
            "WHERE project_id = ?", (project_id,)).fetchone()
        tokens_today, eur_today = _spent(conn, project_id, all_pids, now.strftime("%Y-%m-%d"))
        tokens_month, eur_month = _spent(conn, project_id, all_pids, now.strftime("%Y-%m"))
        reserved = _reserved(conn, project_id, all_pids, now.isoformat())
    return {
        "project_id": project_id,
        "daily_cost_limit_eur": row[0] if row else None,
        "monthly_cost_limit_eur": row[1] if row else None,
        "cost_eur_today": round(eur_today, 6), "cost_eur_month": round(eur_month, 6),
        "tokens_today": tokens_today, "tokens_month": tokens_month,
        "cost_eur_reserved": round(reserved, 6),
    }


def set_project_budget(
    project_id: str, daily_cost_limit_eur: Optional[float], monthly_cost_limit_eur: Optional[float]
) -> Dict[str, Any]:
    """Setzt beide Limits; ``None`` hebt das jeweilige Limit auf."""
    with closing(_open_bank()) as conn:
        conn.execute(
            "INSERT INTO project_budget_policies "
            "(project_id, daily_cost_limit_eur, monthly_cost_limit_eur, updated_at) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(project_id) DO UPDATE SET daily_cost_limit_eur = excluded.daily_cost_limit_eur, "
            "monthly_cost_limit_eur = excluded.monthly_cost_limit_eur, updated_at = excluded.updated_at",
            (project_id, daily_cost_limit_eur, monthly_cost_limit_eur, datetime.datetime.now().isoformat()),
        )
        conn.commit()
    return get_project_budget(project_id)
