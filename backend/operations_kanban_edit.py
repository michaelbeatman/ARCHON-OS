"""Nachträgliches Ändern einer Kanban-Aufgabe (Auftragstext, Agent, Priorität, Modell).

Fälligkeit und Schlagworte liegen im Sidecar und laufen weiter über ``/kanban/meta``.
Aufgaben mit Entscheidung oder in laufender Ausführung bleiben unveränderbar: Ihr Inhalt
ist an die Freigabe beziehungsweise an den Lauf gebunden.
"""

from __future__ import annotations

import json
import time
from typing import Any, Callable, Dict, Optional

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict

_EDITABLE = ("title", "body", "assignee", "priority", "model_override", "provider_override")


class TaskEditRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = None
    body: Optional[str] = None
    assignee: Optional[str] = None
    priority: Optional[int] = None
    model_override: Optional[str] = None
    provider_override: Optional[str] = None


def _clean_changes(req: TaskEditRequest, profiles: Dict[str, Any]) -> Dict[str, Any]:
    changes = {k: v for k, v in req.model_dump(exclude_unset=True).items() if k in _EDITABLE}
    if "title" in changes:
        changes["title"] = str(changes["title"] or "").strip()
        if not changes["title"]:
            raise HTTPException(status_code=422, detail="Der Titel darf nicht leer sein.")
    if "body" in changes:
        changes["body"] = str(changes["body"] or "").strip()
    if "priority" in changes and changes["priority"] not in (0, 1, 2, 3):
        raise HTTPException(status_code=422, detail="Priorität muss zwischen 0 und 3 liegen.")
    if changes.get("assignee") and changes["assignee"] not in profiles:
        raise HTTPException(status_code=422, detail="Diesen Agenten gibt es nicht.")
    for key in ("assignee", "model_override", "provider_override"):
        if key in changes:
            changes[key] = str(changes[key] or "").strip() or None
    return changes


def update_task_fields(
    task_id: str,
    req: TaskEditRequest,
    actor: str,
    *,
    get_connection: Callable[..., Any],
    load_meta: Callable[[], Dict[str, Any]],
    load_profiles_map: Callable[[], Dict[str, Any]],
) -> Dict[str, Any]:
    """Schreibt die geänderten Felder und hält die Änderung im Verlauf fest."""
    changes = _clean_changes(req, load_profiles_map())
    if not changes:
        raise HTTPException(status_code=400, detail="Keine Änderung übergeben.")
    if ((load_meta().get("tasks") or {}).get(task_id) or {}).get("decision"):
        raise HTTPException(
            status_code=409,
            detail="Diese Aufgabe gehört zu einer Freigabe und kann nicht mehr geändert werden.",
        )
    conn = get_connection(maintenance=True)
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM tasks WHERE id = ?", (task_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Task nicht gefunden.")
        before = dict(row)
        changed = {k: v for k, v in changes.items() if (before.get(k) or None) != (v or None)}
        if "priority" in changes and before.get("priority") == changes["priority"]:
            changed.pop("priority", None)
        elif "priority" in changes:
            changed["priority"] = changes["priority"]
        if not changed:
            return {"status": "success", "task_id": task_id, "changed": []}
        # Spaltennamen stammen aus der festen Liste _EDITABLE, nie aus der Anfrage.
        assignments = ", ".join(f"{key} = ?" for key in changed)
        cursor.execute(
            f"UPDATE tasks SET {assignments} WHERE id = ? AND status NOT IN ('in_progress', 'running', 'archived')",
            [*changed.values(), task_id],
        )
        if cursor.rowcount != 1:
            conn.rollback()
            raise HTTPException(
                status_code=409,
                detail="Die Aufgabe läuft gerade oder ist archiviert. Ändern geht erst danach.",
            )
        cursor.execute(
            "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, ?, ?, ?)",
            (
                task_id,
                "task_edited",
                json.dumps({"fields": sorted(changed), "by": actor}, ensure_ascii=False),
                int(time.time()),
            ),
        )
        conn.commit()
    finally:
        conn.close()
    return {"status": "success", "task_id": task_id, "changed": sorted(changed)}
