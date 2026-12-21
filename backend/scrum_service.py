# -*- coding: utf-8 -*-
"""
backend/scrum_service.py
========================
M125 - SCRUM-Mechanik neben dem Kanban-System.

Persistiert Sprints (Ziele, Zeitraum, Status), Sprint-Backlog-Zuweisungen mit
Story-Points & Prioritaetsrang, Definition-of-Done-Checklisten (DoD) und
Sprint-Retrospektiven in einer WAL-geschuetzten SQLite-Datenbank.
"""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

__all__ = [
    "DEFAULT_DOD_ITEMS",
    "VALID_SPRINT_STATUSES",
    "get_scrum_db_path",
    "list_sprints",
    "get_sprint_detail",
    "create_sprint",
    "update_sprint",
    "delete_sprint",
    "assign_task_to_sprint",
    "remove_task_from_sprint",
    "add_dod_item",
    "toggle_dod_item",
    "delete_dod_item",
    "save_retrospective",
]

VALID_SPRINT_STATUSES = frozenset({"planning", "active", "completed"})

DEFAULT_DOD_ITEMS: tuple[str, ...] = (
    "Artefakt / Umsetzung vollständig erstellt",
    "Qualitätsprüfung / 4-Augen-QA bestanden",
    "Dokumentation & Akzeptanzkriterien abgehakt",
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_scrum_db_path(db_path: Optional[Path] = None) -> Path:
    if db_path is not None:
        return Path(db_path)
    env_path = os.environ.get("ARCHON_SCRUM_DB_PATH", "").strip()
    if env_path:
        return Path(env_path)
    data_dir = Path(os.environ.get("ARCHON_DATA_DIR", "data"))
    return data_dir / "scrum.db"


def _connect(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = get_scrum_db_path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    _init_schema(conn)
    return conn


def _init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS scrum_sprints (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            goal TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'planning',
            start_date TEXT NOT NULL DEFAULT '',
            end_date TEXT NOT NULL DEFAULT '',
            capacity_points INTEGER NOT NULL DEFAULT 20,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS scrum_sprint_tasks (
            sprint_id TEXT NOT NULL,
            task_id TEXT NOT NULL,
            story_points INTEGER NOT NULL DEFAULT 1,
            priority_rank INTEGER NOT NULL DEFAULT 100,
            added_at TEXT NOT NULL,
            PRIMARY KEY (sprint_id, task_id),
            FOREIGN KEY (sprint_id) REFERENCES scrum_sprints(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS scrum_dod_items (
            id TEXT PRIMARY KEY,
            sprint_id TEXT NOT NULL,
            title TEXT NOT NULL,
            done INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY (sprint_id) REFERENCES scrum_sprints(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS scrum_retrospectives (
            sprint_id TEXT PRIMARY KEY,
            went_well_json TEXT NOT NULL DEFAULT '[]',
            to_improve_json TEXT NOT NULL DEFAULT '[]',
            action_items_json TEXT NOT NULL DEFAULT '[]',
            notes TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            FOREIGN KEY (sprint_id) REFERENCES scrum_sprints(id) ON DELETE CASCADE
        );
        """
    )
    conn.commit()


def _row_to_sprint(row: sqlite3.Row, conn: sqlite3.Connection) -> Dict[str, Any]:
    sid = str(row["id"])
    t_rows = conn.execute(
        """
        SELECT task_id, story_points, priority_rank, added_at
        FROM scrum_sprint_tasks
        WHERE sprint_id = ?
        ORDER BY priority_rank ASC, added_at ASC
        """,
        (sid,),
    ).fetchall()
    dod_rows = conn.execute(
        """
        SELECT id, title, done, created_at
        FROM scrum_dod_items
        WHERE sprint_id = ?
        ORDER BY created_at ASC
        """,
        (sid,),
    ).fetchall()
    retro_row = conn.execute(
        """
        SELECT went_well_json, to_improve_json, action_items_json, notes, updated_at
        FROM scrum_retrospectives
        WHERE sprint_id = ?
        """,
        (sid,),
    ).fetchone()

    tasks = [
        {
            "task_id": str(r["task_id"]),
            "story_points": int(r["story_points"]),
            "priority_rank": int(r["priority_rank"]),
            "added_at": str(r["added_at"]),
        }
        for r in t_rows
    ]
    dod = [
        {
            "id": str(r["id"]),
            "title": str(r["title"]),
            "done": bool(r["done"]),
            "created_at": str(r["created_at"]),
        }
        for r in dod_rows
    ]
    if retro_row is not None:
        retro = {
            "went_well": json.loads(retro_row["went_well_json"] or "[]"),
            "to_improve": json.loads(retro_row["to_improve_json"] or "[]"),
            "action_items": json.loads(retro_row["action_items_json"] or "[]"),
            "notes": str(retro_row["notes"] or ""),
            "updated_at": str(retro_row["updated_at"] or ""),
        }
    else:
        retro = {
            "went_well": [],
            "to_improve": [],
            "action_items": [],
            "notes": "",
            "updated_at": "",
        }

    total_points = sum(int(str(t["story_points"])) for t in tasks)
    dod_done = sum(1 for d in dod if bool(d["done"]))
    return {
        "id": sid,
        "name": str(row["name"]),
        "goal": str(row["goal"]),
        "status": str(row["status"]),
        "start_date": str(row["start_date"]),
        "end_date": str(row["end_date"]),
        "capacity_points": int(row["capacity_points"]),
        "total_points": total_points,
        "task_count": len(tasks),
        "dod_done": dod_done,
        "dod_total": len(dod),
        "tasks": tasks,
        "dod": dod,
        "retro": retro,
        "created_at": str(row["created_at"]),
        "updated_at": str(row["updated_at"]),
    }


def list_sprints(*, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    with _connect(db_path) as conn:
        rows = conn.execute(
            """
            SELECT * FROM scrum_sprints
            ORDER BY
                CASE status WHEN 'active' THEN 0 WHEN 'planning' THEN 1 ELSE 2 END,
                created_at DESC
            """
        ).fetchall()
        return [_row_to_sprint(r, conn) for r in rows]


def get_sprint_detail(sprint_id: str, *, db_path: Optional[Path] = None) -> Optional[Dict[str, Any]]:
    with _connect(db_path) as conn:
        row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        if row is None:
            return None
        return _row_to_sprint(row, conn)


def create_sprint(
    *,
    name: str,
    goal: str = "",
    status: str = "planning",
    start_date: str = "",
    end_date: str = "",
    capacity_points: int = 20,
    seed_default_dod: bool = True,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    clean_name = name.strip()
    if not clean_name:
        raise ValueError("Sprint-Name darf nicht leer sein.")
    clean_status = status.strip().lower()
    if clean_status not in VALID_SPRINT_STATUSES:
        raise ValueError(f"Ungueltiger Sprint-Status: {status!r}")
    cap = max(1, min(500, int(capacity_points)))
    sid = f"spr-{uuid.uuid4().hex[:8]}"
    now = _utc_now()

    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO scrum_sprints (id, name, goal, status, start_date, end_date, capacity_points, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (sid, clean_name, goal.strip(), clean_status, start_date.strip(), end_date.strip(), cap, now, now),
        )
        if seed_default_dod:
            for item in DEFAULT_DOD_ITEMS:
                conn.execute(
                    """
                    INSERT INTO scrum_dod_items (id, sprint_id, title, done, created_at)
                    VALUES (?, ?, ?, 0, ?)
                    """,
                    (f"dod-{uuid.uuid4().hex[:8]}", sid, item, _utc_now()),
                )
        conn.commit()
        row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sid,)).fetchone()
        assert row is not None
        return _row_to_sprint(row, conn)


def update_sprint(
    sprint_id: str,
    *,
    name: Optional[str] = None,
    goal: Optional[str] = None,
    status: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    capacity_points: Optional[int] = None,
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    with _connect(db_path) as conn:
        row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        if row is None:
            return None
        new_name = row["name"] if name is None else name.strip()
        if not new_name:
            raise ValueError("Sprint-Name darf nicht leer sein.")
        new_status = row["status"] if status is None else status.strip().lower()
        if new_status not in VALID_SPRINT_STATUSES:
            raise ValueError(f"Ungueltiger Sprint-Status: {status!r}")
        new_goal = row["goal"] if goal is None else goal.strip()
        new_start = row["start_date"] if start_date is None else start_date.strip()
        new_end = row["end_date"] if end_date is None else end_date.strip()
        new_cap = row["capacity_points"] if capacity_points is None else max(1, min(500, int(capacity_points)))

        conn.execute(
            """
            UPDATE scrum_sprints
            SET name = ?, goal = ?, status = ?, start_date = ?, end_date = ?, capacity_points = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_name, new_goal, new_status, new_start, new_end, new_cap, _utc_now(), sprint_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        assert updated is not None
        return _row_to_sprint(updated, conn)


def delete_sprint(sprint_id: str, *, db_path: Optional[Path] = None) -> bool:
    with _connect(db_path) as conn:
        cur = conn.execute("DELETE FROM scrum_sprints WHERE id = ?", (sprint_id,))
        conn.commit()
        return cur.rowcount > 0


def assign_task_to_sprint(
    sprint_id: str,
    task_id: str,
    *,
    story_points: int = 1,
    priority_rank: int = 100,
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    clean_task = task_id.strip()
    if not clean_task:
        raise ValueError("task_id darf nicht leer sein.")
    pts = max(0, min(100, int(story_points)))
    rank = max(0, min(10_000, int(priority_rank)))
    with _connect(db_path) as conn:
        exists = conn.execute("SELECT 1 FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        if exists is None:
            return None
        conn.execute(
            """
            INSERT INTO scrum_sprint_tasks (sprint_id, task_id, story_points, priority_rank, added_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(sprint_id, task_id) DO UPDATE SET
                story_points = excluded.story_points,
                priority_rank = excluded.priority_rank
            """,
            (sprint_id, clean_task, pts, rank, _utc_now()),
        )
        conn.execute("UPDATE scrum_sprints SET updated_at = ? WHERE id = ?", (_utc_now(), sprint_id))
        conn.commit()
        row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        assert row is not None
        return _row_to_sprint(row, conn)


def remove_task_from_sprint(
    sprint_id: str,
    task_id: str,
    *,
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    with _connect(db_path) as conn:
        exists = conn.execute("SELECT 1 FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        if exists is None:
            return None
        conn.execute(
            "DELETE FROM scrum_sprint_tasks WHERE sprint_id = ? AND task_id = ?",
            (sprint_id, task_id.strip()),
        )
        conn.execute("UPDATE scrum_sprints SET updated_at = ? WHERE id = ?", (_utc_now(), sprint_id))
        conn.commit()
        row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        assert row is not None
        return _row_to_sprint(row, conn)


def add_dod_item(
    sprint_id: str,
    title: str,
    *,
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    clean_title = title.strip()
    if not clean_title:
        raise ValueError("DoD-Kriterium darf nicht leer sein.")
    with _connect(db_path) as conn:
        exists = conn.execute("SELECT 1 FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        if exists is None:
            return None
        conn.execute(
            """
            INSERT INTO scrum_dod_items (id, sprint_id, title, done, created_at)
            VALUES (?, ?, ?, 0, ?)
            """,
            (f"dod-{uuid.uuid4().hex[:8]}", sprint_id, clean_title, _utc_now()),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        assert row is not None
        return _row_to_sprint(row, conn)


def toggle_dod_item(
    item_id: str,
    done: bool,
    *,
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    with _connect(db_path) as conn:
        row = conn.execute("SELECT sprint_id FROM scrum_dod_items WHERE id = ?", (item_id,)).fetchone()
        if row is None:
            return None
        sprint_id = str(row["sprint_id"])
        conn.execute("UPDATE scrum_dod_items SET done = ? WHERE id = ?", (1 if done else 0, item_id))
        conn.commit()
        s_row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        assert s_row is not None
        return _row_to_sprint(s_row, conn)


def delete_dod_item(item_id: str, *, db_path: Optional[Path] = None) -> Optional[Dict[str, Any]]:
    with _connect(db_path) as conn:
        row = conn.execute("SELECT sprint_id FROM scrum_dod_items WHERE id = ?", (item_id,)).fetchone()
        if row is None:
            return None
        sprint_id = str(row["sprint_id"])
        conn.execute("DELETE FROM scrum_dod_items WHERE id = ?", (item_id,))
        conn.commit()
        s_row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        assert s_row is not None
        return _row_to_sprint(s_row, conn)


def save_retrospective(
    sprint_id: str,
    *,
    went_well: List[str],
    to_improve: List[str],
    action_items: List[str],
    notes: str = "",
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    clean_well = [s.strip() for s in went_well if str(s).strip()]
    clean_improve = [s.strip() for s in to_improve if str(s).strip()]
    clean_actions = [s.strip() for s in action_items if str(s).strip()]
    with _connect(db_path) as conn:
        exists = conn.execute("SELECT 1 FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        if exists is None:
            return None
        conn.execute(
            """
            INSERT INTO scrum_retrospectives (sprint_id, went_well_json, to_improve_json, action_items_json, notes, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(sprint_id) DO UPDATE SET
                went_well_json = excluded.went_well_json,
                to_improve_json = excluded.to_improve_json,
                action_items_json = excluded.action_items_json,
                notes = excluded.notes,
                updated_at = excluded.updated_at
            """,
            (
                sprint_id,
                json.dumps(clean_well, ensure_ascii=False),
                json.dumps(clean_improve, ensure_ascii=False),
                json.dumps(clean_actions, ensure_ascii=False),
                notes.strip(),
                _utc_now(),
            ),
        )
        conn.commit()
        s_row = conn.execute("SELECT * FROM scrum_sprints WHERE id = ?", (sprint_id,)).fetchone()
        assert s_row is not None
        return _row_to_sprint(s_row, conn)
