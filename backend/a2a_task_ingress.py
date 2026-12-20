# -*- coding: utf-8 -*-
"""
backend/a2a_task_ingress.py
===========================
M120 Phase 2 - A2A-Task-Ingress mit RBAC-, Egress- und HITL-Gate.

Externe A2A-Agenten koennen ueber ``POST /api/a2a/tasks`` Aufgaben einreichen.
Sicherheitsinvarianten:
  - Fail-Closed: Ingress ist standardmaessig deaktiviert (``ARCHON_A2A_INGRESS_ENABLED=1`` Opt-in).
  - Jede schreibende, externe oder als kritisch markierte Aufgabe landet zwingend
    im Zustand ``input-required`` (HITL-Freigabe erforderlich) und wird nie blind ausgefuehrt.
  - Vollstaendige Persistenz in einer WAL-SQLite-Datenbank (``data/a2a_tasks.db``).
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
    "A2A_STATES",
    "HIGH_RISK_SKILLS",
    "is_a2a_ingress_enabled",
    "get_a2a_db_path",
    "submit_a2a_task",
    "list_a2a_tasks",
    "get_a2a_task",
    "decide_a2a_task",
]

A2A_STATES = frozenset({"submitted", "input-required", "working", "completed", "rejected"})

HIGH_RISK_SKILLS = frozenset({
    "publish",
    "deploy",
    "payment",
    "delete",
    "shell",
    "code_exec",
    "external_write",
    "linkedin-publish",
    "calendar-publish",
    "n8n-webhook",
})


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def is_a2a_ingress_enabled() -> bool:
    return os.environ.get("ARCHON_A2A_INGRESS_ENABLED", "").strip() == "1"


def get_a2a_db_path(db_path: Optional[Path] = None) -> Path:
    if db_path is not None:
        return Path(db_path)
    env_path = os.environ.get("ARCHON_A2A_DB_PATH", "").strip()
    if env_path:
        return Path(env_path)
    data_dir = Path(os.environ.get("ARCHON_DATA_DIR", "data"))
    return data_dir / "a2a_tasks.db"


def _connect(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = get_a2a_db_path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS a2a_tasks (
            task_id TEXT PRIMARY KEY,
            sender_agent TEXT NOT NULL,
            on_behalf_of TEXT NOT NULL DEFAULT '',
            skill_id TEXT NOT NULL DEFAULT 'general',
            prompt TEXT NOT NULL,
            payload_json TEXT NOT NULL DEFAULT '{}',
            priority TEXT NOT NULL DEFAULT 'normal',
            state TEXT NOT NULL,
            hitl_required INTEGER NOT NULL DEFAULT 1,
            hitl_decision TEXT NOT NULL DEFAULT '',
            decision_by TEXT NOT NULL DEFAULT '',
            decision_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "task_id": str(row["task_id"]),
        "sender_agent": str(row["sender_agent"]),
        "on_behalf_of": str(row["on_behalf_of"]),
        "skill_id": str(row["skill_id"]),
        "prompt": str(row["prompt"]),
        "payload": json.loads(row["payload_json"] or "{}"),
        "priority": str(row["priority"]),
        "state": str(row["state"]),
        "hitl_required": bool(row["hitl_required"]),
        "hitl_decision": str(row["hitl_decision"]),
        "decision_by": str(row["decision_by"]),
        "decision_note": str(row["decision_note"]),
        "created_at": str(row["created_at"]),
        "updated_at": str(row["updated_at"]),
    }


def _needs_hitl(skill_id: str, prompt: str, explicit_hitl: Optional[bool]) -> bool:
    if explicit_hitl is True:
        return True
    sk = skill_id.strip().lower()
    if sk in HIGH_RISK_SKILLS or any(k in sk for k in ("publish", "delete", "exec", "write", "deploy", "pay")):
        return True
    low_p = prompt.lower()
    if any(tok in low_p for tok in ("delete ", "drop ", "rm -rf", "publish", "transfer", "wire ", "deploy")):
        return True
    return explicit_hitl is not False


def submit_a2a_task(
    *,
    sender_agent: str,
    prompt: str,
    skill_id: str = "general",
    on_behalf_of: str = "",
    payload: Optional[Dict[str, Any]] = None,
    priority: str = "normal",
    requires_hitl: Optional[bool] = None,
    task_id: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    clean_sender = sender_agent.strip()
    clean_prompt = prompt.strip()
    if not clean_sender:
        raise ValueError("sender_agent darf nicht leer sein.")
    if not clean_prompt:
        raise ValueError("prompt darf nicht leer sein.")
    clean_skill = (skill_id or "general").strip()
    clean_prio = (priority or "normal").strip().lower()
    if clean_prio not in {"low", "normal", "high", "critical"}:
        clean_prio = "normal"

    hitl = _needs_hitl(clean_skill, clean_prompt, requires_hitl)
    state = "input-required" if hitl else "submitted"
    tid = (task_id or "").strip() or f"a2a-{uuid.uuid4().hex[:12]}"
    now = _utc_now()

    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO a2a_tasks (
                task_id, sender_agent, on_behalf_of, skill_id, prompt,
                payload_json, priority, state, hitl_required, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tid,
                clean_sender,
                on_behalf_of.strip(),
                clean_skill,
                clean_prompt,
                json.dumps(payload or {}, ensure_ascii=False),
                clean_prio,
                state,
                1 if hitl else 0,
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM a2a_tasks WHERE task_id = ?", (tid,)).fetchone()
        assert row is not None
        return _row_to_dict(row)


def list_a2a_tasks(*, limit: int = 50, state: Optional[str] = None, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    cap = max(1, min(200, int(limit)))
    with _connect(db_path) as conn:
        if state and state in A2A_STATES:
            rows = conn.execute(
                "SELECT * FROM a2a_tasks WHERE state = ? ORDER BY created_at DESC LIMIT ?",
                (state, cap),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM a2a_tasks ORDER BY created_at DESC LIMIT ?",
                (cap,),
            ).fetchall()
        return [_row_to_dict(r) for r in rows]


def get_a2a_task(task_id: str, *, db_path: Optional[Path] = None) -> Optional[Dict[str, Any]]:
    with _connect(db_path) as conn:
        row = conn.execute("SELECT * FROM a2a_tasks WHERE task_id = ?", (task_id,)).fetchone()
        return _row_to_dict(row) if row is not None else None


def decide_a2a_task(
    task_id: str,
    *,
    decision: str,
    decision_by: str = "admin",
    note: str = "",
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    clean_dec = decision.strip().lower()
    if clean_dec not in {"approve", "reject"}:
        raise ValueError("decision muss 'approve' oder 'reject' sein.")
    new_state = "submitted" if clean_dec == "approve" else "rejected"

    with _connect(db_path) as conn:
        row = conn.execute("SELECT * FROM a2a_tasks WHERE task_id = ?", (task_id,)).fetchone()
        if row is None:
            return None
        conn.execute(
            """
            UPDATE a2a_tasks
            SET state = ?, hitl_decision = ?, decision_by = ?, decision_note = ?, updated_at = ?
            WHERE task_id = ?
            """,
            (new_state, clean_dec, decision_by.strip() or "admin", note.strip(), _utc_now(), task_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM a2a_tasks WHERE task_id = ?", (task_id,)).fetchone()
        assert updated is not None
        return _row_to_dict(updated)
