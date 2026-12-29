"""Startregeln einer Kanban-Aufgabe: Budget, Freigabe, Abhaengigkeit, Zeitplan, Anhang.

Der Dialog „Neue Aufgabe“ legt diese Angaben beim Erstellen ab. Hier stehen die
Stellen, an denen sie wirken; angelegt wird in ``operations_kanban_crud``,
ausgefuehrt in ``operations_execution``.
"""
from __future__ import annotations

import asyncio
import datetime
import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from backend.db_paths import WORKSPACE_DIR

logger = logging.getLogger("archon_os.operations_api")

DEFAULT_TASK_TOKENS = 60_000
EUR_PER_100K_TOKENS = 1.25

# --- Budget -----------------------------------------------------------------


def root_token_budget(token_budget: Optional[int], cost_limit_eur: Optional[float]) -> int:
    """Token-Rahmen einer neuen Aufgabe.

    Ohne Budgetzeile verweigert die BudgetBank jeden Start
    (``TASK_BUDGET_NOT_REGISTERED``). Jede neue Aufgabe bekommt deshalb einen
    Rahmen; ein hoeheres Kostenlimit hebt ihn passend an.
    """
    from backend.role_budget_engine import TASK_BUDGET_TOKEN_CEILING

    if token_budget and int(token_budget) > 0:
        return int(token_budget)
    from_cost = int(float(cost_limit_eur or 0.0) / EUR_PER_100K_TOKENS * 100_000)
    return min(max(DEFAULT_TASK_TOKENS, from_cost), TASK_BUDGET_TOKEN_CEILING)


# --- Freigabe ---------------------------------------------------------------


def needs_approval_gate(task: Dict[str, Any], autonomy: str) -> bool:
    """Freigabe noetig: wegen der Autonomie-Stufe oder weil die Aufgabe es verlangt.

    ``approval_granted`` geht ebenfalls durch das Gate; dort wird die erteilte
    Freigabe eingeloest.
    """
    return autonomy != "autonomous" or str(task.get("block_kind") or "") in (
        "hitl_gate", "approval", "approval_granted",
    )


# --- Wartet auf -------------------------------------------------------------

_PARENT_DONE = "(p.status = 'done' OR (p.status = 'archived' AND p.completed_at IS NOT NULL))"
_OPEN_WAIT = """
    EXISTS (
        SELECT 1 FROM task_events w WHERE w.task_id = t.id AND w.kind = 'waiting_for_dependency'
    ) AND NOT EXISTS (
        SELECT 1 FROM task_events r WHERE r.task_id = t.id AND r.kind = 'dependency_released'
    )
"""


def _event(conn: Any, task_id: str, kind: str, payload: Dict[str, Any]) -> None:
    conn.execute(
        "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, ?, ?, ?)",
        (task_id, kind, json.dumps(payload, ensure_ascii=False), datetime.datetime.now().isoformat()),
    )


def mark_waiting(conn: Any, task_id: str, parent_id: str) -> None:
    """Nur so markierte Aufgaben starten spaeter von selbst, keine Altbestaende."""
    _event(conn, task_id, "waiting_for_dependency", {"parent_id": parent_id})


def task_exists(conn: Any, task_id: str) -> bool:
    return conn.execute("SELECT 1 FROM tasks WHERE id = ?", (task_id,)).fetchone() is not None


def open_dependency(conn: Any, task_id: str) -> Optional[str]:
    """Titel der Aufgabe, auf die noch gewartet wird, sonst ``None``."""
    marked = conn.execute(
        "SELECT 1 FROM task_events WHERE task_id = ? AND kind = 'waiting_for_dependency'", (task_id,)
    ).fetchone()
    if marked is None:
        return None
    row = conn.execute(
        f"""
        SELECT p.title FROM tasks t
        JOIN task_links l ON l.child_id = t.id AND l.kind = 'blocks'
        JOIN tasks p ON p.id = l.parent_id
        WHERE t.id = ? AND NOT {_PARENT_DONE} AND {_OPEN_WAIT} LIMIT 1
        """,
        (task_id,),
    ).fetchone()
    return str(row[0] or task_id) if row else None


def hold_if_waiting(conn: Any, task_id: str) -> bool:
    """Stellt eine wartende Aufgabe zurueck nach To-Do; ``True`` = nicht starten."""
    waiting_for = open_dependency(conn, task_id)
    if waiting_for is None:
        return False
    conn.execute("UPDATE tasks SET status = 'todo' WHERE id = ?", (task_id,))
    _event(conn, task_id, "start_deferred", {"reason": "dependency", "waiting_for": waiting_for})
    conn.commit()
    return True


def release_ready_dependencies(conn: Any) -> List[str]:
    """Gibt Aufgaben frei, deren Vorgaenger erledigt sind; jede genau einmal."""
    conn.execute("BEGIN IMMEDIATE")
    try:
        rows = conn.execute(
            f"""
            SELECT t.id FROM tasks t WHERE t.status = 'todo' AND {_OPEN_WAIT}
            AND NOT EXISTS (
                SELECT 1 FROM task_links l JOIN tasks p ON p.id = l.parent_id
                WHERE l.child_id = t.id AND l.kind = 'blocks' AND NOT {_PARENT_DONE}
            )
            """
        ).fetchall()
        ready = [str(row[0]) for row in rows]
        for task_id in ready:
            _event(conn, task_id, "dependency_released", {})
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return ready


# --- Wiederholen ------------------------------------------------------------


def _local_zone() -> datetime.tzinfo:
    """Zeitplaene meinen die Uhrzeit des Nutzers; der Container laeuft auf UTC."""
    name = os.environ.get("ARCHON_LOCAL_TZ", "").strip() or "Europe/Berlin"
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        logger.error("[KanbanZeitplan] Zeitzone '%s' unbekannt, es gilt UTC.", name)
        return datetime.timezone.utc


def next_run(cron: str, after: Optional[datetime.datetime] = None) -> Optional[str]:
    from backend.runtime_hooks import resolve_hook

    base = (after or datetime.datetime.now(datetime.timezone.utc)).astimezone(_local_zone())
    return resolve_hook("backend.workflow_scheduler", "parse_cron_next")(cron, base)


def schedule_meta(request: Dict[str, Any], cron: str) -> Dict[str, Any]:
    """Sidecar-Eintrag der Vorlage: Auftrag fuer die Kopien und naechster Termin."""
    skipped = ("cron_schedule", "depends_on", "due_date", "column")
    return {
        "cron_schedule": cron,
        "cron_next": next_run(cron),
        "cron_request": {k: v for k, v in request.items() if k not in skipped and v not in (None, False, "")},
    }


def _is_due(entry: Any, now: datetime.datetime) -> bool:
    if not isinstance(entry, dict) or not entry.get("cron_next") or not entry.get("cron_request"):
        return False
    try:
        return datetime.datetime.fromisoformat(str(entry["cron_next"])) <= now
    except (TypeError, ValueError):
        return False


def claim_due_schedules(now: datetime.datetime) -> List[Tuple[str, Dict[str, Any]]]:
    """Faellige Zeitplaene; der naechste Termin steht danach schon fest."""
    from backend.kanban_sidecar import load_kanban_meta, update_kanban_meta

    if not any(_is_due(entry, now) for entry in load_kanban_meta()["tasks"].values()):
        return []
    claimed: List[Tuple[str, Dict[str, Any]]] = []

    def _advance(meta: Dict[str, Any]) -> None:
        for task_id, entry in meta.get("tasks", {}).items():
            if _is_due(entry, now):
                claimed.append((task_id, dict(entry)))
                entry["cron_next"] = next_run(str(entry.get("cron_schedule") or ""), now)

    update_kanban_meta(_advance)
    return claimed


def _status(conn: Any, task_id: str) -> str:
    row = conn.execute("SELECT status FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return str(row[0]) if row else ""


def create_scheduled_copies(conn: Any, now: datetime.datetime) -> List[str]:
    """Legt je faelligem Zeitplan eine neue Aufgabe an.

    Eine archivierte Vorlage beendet die Reihe. Solange der letzte Lauf noch offen
    ist (zum Beispiel auf Freigabe wartet), kommt kein weiterer dazu.
    """
    from backend.kanban_sidecar import update_kanban_meta
    from backend.runtime_hooks import resolve_hook

    crud = "backend.operations_kanban_crud"
    task_request = resolve_hook(crud, "TaskCreateRequest")
    create_task = resolve_hook(crud, "create_kanban_task_impl")

    started: List[str] = []
    for source_id, entry in claim_due_schedules(now):
        if _status(conn, source_id) in ("", "archived"):
            continue
        if _status(conn, str(entry.get("cron_last_task") or "")) in ("todo", "in_progress", "blocked"):
            logger.info("[KanbanZeitplan] %s uebersprungen: letzter Lauf ist noch offen.", source_id)
            continue
        created = create_task(task_request(**entry["cron_request"]), "Zeitplan")
        copy_id = str(created["task_id"])

        def _remember(meta: Dict[str, Any], source: str = source_id, copy: str = copy_id) -> None:
            meta["tasks"].setdefault(source, {})["cron_last_task"] = copy

        update_kanban_meta(_remember)
        if created.get("status") == "success":
            started.append(copy_id)
    return started


def collect_startable_tasks(now: Optional[datetime.datetime] = None) -> List[str]:
    """Aufgaben, die jetzt von selbst starten: Vorgaenger erledigt oder Termin erreicht."""
    from backend.kanban_task_store import _resolve_deps

    moment = now or datetime.datetime.now(datetime.timezone.utc)
    conn = _resolve_deps().get_kanban_connection(maintenance=True)
    try:
        return release_ready_dependencies(conn) + create_scheduled_copies(conn, moment)
    finally:
        conn.close()


async def start_due_tasks() -> None:
    """Ein Takt des Hintergrunddienstes. Autonomie und Freigabe prueft der Worker."""
    from archon.core.task_registry import spawn
    from backend.runtime_hooks import resolve_hook

    task_ids = await asyncio.to_thread(collect_startable_tasks)
    execute = resolve_hook("backend.operations_api", "_execute_kanban_task_async")
    for task_id in task_ids:
        spawn(execute(task_id), name=f"kanban_task:{task_id}")


# --- Denkaufwand ------------------------------------------------------------

REASONING_LEVELS = ("off", "minimal", "low", "medium", "high", "max")


def task_reasoning_level(meta: Dict[str, Any], task_id: str) -> str:
    level = str(((meta.get("tasks") or {}).get(task_id) or {}).get("reasoning_effort") or "").lower()
    return level if level in REASONING_LEVELS else ""


# --- Anhang -----------------------------------------------------------------

ATTACHMENT_RE = re.compile(r"\[Datei angehängt:\s*([^\]]+)\]")
MAX_ATTACHMENTS = 5
MAX_ATTACHMENT_CHARS = 60_000
_TEXT_SUFFIXES = (".txt", ".md", ".csv", ".json", ".py", ".js", ".ts", ".html")


def _pdf_text(path: str) -> str:
    from pypdf import PdfReader

    parts: List[str] = []
    length = 0
    for page in PdfReader(path).pages:
        parts.append(page.extract_text() or "")
        length += len(parts[-1])
        if length > MAX_ATTACHMENT_CHARS:
            break
    return "\n".join(parts)


def _attachment_text(raw_path: str) -> str:
    from utils.path_jail import safe_path_within

    # Nur der Upload-Ordner: der Auftragstext kann auch von Agenten stammen.
    path = str(safe_path_within(
        raw_path, [os.path.join(WORKSPACE_DIR, "agent_workspace", "uploads")], must_exist=True, allow_dirs=False,
    ))
    lower = path.lower()
    if lower.endswith(".pdf"):
        text = _pdf_text(path)
    elif lower.endswith(_TEXT_SUFFIXES):
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            text = handle.read(MAX_ATTACHMENT_CHARS + 1)
    else:
        raise ValueError("Dateityp wird nicht gelesen")
    if not text.strip():
        raise ValueError("kein lesbarer Text")
    if len(text) > MAX_ATTACHMENT_CHARS:
        text = text[:MAX_ATTACHMENT_CHARS] + "\n[Rest der Datei gekürzt]"
    return text


def inline_attachments(body: str) -> str:
    """Setzt den Text angehaengter Dateien in den Auftrag ein.

    Eine nicht lesbare Datei wird im Auftrag benannt, damit das Ergebnis sie nicht
    stillschweigend uebergeht.
    """
    def _inline(match: "re.Match[str]") -> str:
        name = os.path.basename(match.group(1).strip().replace("\\", "/"))
        try:
            return f"--- DATEI {name} ---\n{_attachment_text(match.group(1).strip())}\n--- ENDE DATEI ---"
        except Exception as exc:
            logger.warning("[KanbanWorker] Anhang '%s' nicht lesbar: %s", name, exc)
            return f"[Anhang {name} konnte nicht gelesen werden. Weise im Ergebnis darauf hin.]"

    return ATTACHMENT_RE.sub(_inline, body, count=MAX_ATTACHMENTS)
