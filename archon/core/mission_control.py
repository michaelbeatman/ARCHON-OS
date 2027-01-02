"""Mission-Control-Store (SQLite-backed über kanban.db mit atomarem Adapter).

Seit v0.5.1 (Ablösung von mission_control_data.json):
- Primärer Persistenzspeicher in Produktion ist ``kanban.db`` (Tabellen ``tasks``,
  ``task_links``, ``task_events`` plus die kompakten Erweiterungstabellen
  ``mc_task_meta`` und ``mc_kv``).
- Existiert beim ersten Zugriff noch eine historische ``mission_control_data.json``,
  werden alle Einträge einmalig nach ``kanban.db`` migriert und die JSON-Datei nach
  ``mission_control_data.json.bak`` verschoben.
- Legacy-Kompatibilität für isolierte Unit-Tests: Wird ``MISSION_CONTROL_FILE``
  explizit auf eine Test-Datei umgebogen, greift für diesen Testpfad weiterhin
  der atomare Temp+fsync+os.replace-Dateimodus.
"""

from __future__ import annotations

import asyncio
import datetime
import json
import os
import sqlite3
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional

from archon.core.paths import OPT_DATA_DIR
from archon.core.runtime import MEMORY_DIR, WORKSPACE_DIR, logger
from backend.kanban_row_order import fetch_ordered, ordered_tasks_cte

MISSION_CONTROL_FILE = os.path.join(MEMORY_DIR, "mission_control_data.json")
_DEFAULT_MISSION_CONTROL_FILE = MISSION_CONTROL_FILE

# Optionaler Override für gezielte SQLite-Unit-Tests
KANBAN_DB_PATH: Optional[str] = None

# Thread-Lock (RLock, verschachtelbar) und Async-Lock zur Serialisierung von RMW-Sequenzen.
_MC_DATA_LOCK = threading.RLock()
_MC_ASYNC_LOCK = asyncio.Lock()

# State-Cache für /api/mission-control/state (3s TTL)
_MC_STATE_CACHE: Dict[str, Any] = {"ts": 0.0, "data": None, "tenant": ""}
# D08/MED (A5-Delegation): frueher wurden ts/data/tenant ohne Lock einzeln
# mutiert — ein Leser konnte neuen ts mit alter data sehen (torn read).
# Invalidierungen laufen jetzt zentral ueber invalidate(); die Feld-Zuweisungen
# in invalidate() und im Router erfolgen unter diesem Lock. Die Objekt-
# Identitaet von _MC_STATE_CACHE bleibt bewusst erhalten (Importe/Tests).
_MC_CACHE_LOCK = threading.RLock()


def invalidate() -> None:
    """Atomare Invalidierung des MC-State-Caches (unter Lock)."""
    with _MC_CACHE_LOCK:
        cache = _MC_STATE_CACHE
        cache["ts"] = 0.0
        cache["data"] = None
        cache["tenant"] = ""


_MIGRATION_DONE = False

_EXTENDED_TASK_KEYS = (
    "plan",
    "agent_name",
    "estimated_tokens",
    "estimated_cost_eur",
    "subagents_count",
    "artifact_path",
    "parent_project_id",
    "parent_project_title",
    "parent_task_id",
    "kanban_task_id",
    "subtask_ids",
    "target_action",
    "phase",
    "active_tool",
    "created_via",
    "synthesis_started",
    "synthesis_started_at",
    "synthesis_retry_count",
    "synthesis_draft_path",
    "synthesis_finalized",
    "paperclip_issue",
    "mc_status",
    "capture_input",
    "created_at_str",
    "completed_at_str",
    "result_summary",
    "started_at",
    "completed_at",
    "delegation_depth",
    "delegation_chain",
    "replan_count",
    "failure_reason",
    # D13: ticketbezogene Caps + Verbrauchszähler (persistiert, CHECK-validiert).
    "trajectory_id", "root_ticket_id",
    "max_hops", "hops_used", "max_tokens", "tokens_used",
    "max_replans", "replans_used",
    "block_kind", "needs_human",
    # D11 (Re-Audit): Fan-in-Korrelation darf nicht am SQLite-Whitelist-Filter
    # verloren gehen — Kind-IDs und Trace-Kontext nach Reload wiederfindbar.
    "fan_in_child_ids", "fan_in_statements",
    "trace_id", "session_id", "correlation_id",
)


def _is_file_override() -> bool:
    """True, wenn Tests MISSION_CONTROL_FILE auf eine eigene Testdatei umgeleitet haben."""
    return os.path.abspath(MISSION_CONTROL_FILE) != os.path.abspath(_DEFAULT_MISSION_CONTROL_FILE)


def _resolve_kanban_db_path() -> str:
    """Ermittelt den autoritativen Pfad zu kanban.db (über zentrales db_paths-Gateway)."""
    if KANBAN_DB_PATH:
        return KANBAN_DB_PATH
    env_override = os.environ.get("ARCHON_MC_KANBAN_DB", "").strip()
    if env_override:
        return env_override
    try:
        from backend.tenant_context import tenant_context
        return tenant_context.resolve_active_db("kanban.db")
    except Exception:
        pass
    try:
        from backend.db_paths import resolve_db
        return resolve_db("kanban.db")
    except Exception as exc:
        logger.debug(f"[MissionControl] Fallback bei Kanban-Pfadermittlung: {exc}")
    for candidate in (
        "/opt/data/kanban.db",
        os.path.join(OPT_DATA_DIR, "kanban.db"),
        os.path.join(WORKSPACE_DIR, "data", "kanban.db"),
        os.path.expanduser("~/.hermes/kanban.db"),
    ):
        if os.path.exists(candidate):
            return candidate
    return os.path.join(WORKSPACE_DIR, "data", "kanban.db")


_KANBAN_PRAGMA_INITIALIZED: set[str] = set()


class _ClosingKanbanConnection(sqlite3.Connection):
    def __enter__(self):
        super().__enter__()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()


def _connect_kanban(db_path: Optional[str] = None) -> sqlite3.Connection:
    from backend.db_paths import DB_BUSY_TIMEOUT_MS
    path = os.path.abspath(db_path or _resolve_kanban_db_path())
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    conn = sqlite3.connect(
        path, timeout=DB_BUSY_TIMEOUT_MS / 1000.0, factory=_ClosingKanbanConnection
    )
    # D03/HIGH: SSOT busy_timeout + FK-Integritaet fuer JEDE Connection.
    conn.execute(f"PRAGMA busy_timeout={DB_BUSY_TIMEOUT_MS};")
    conn.execute("PRAGMA foreign_keys = ON;")
    wal_enabled = os.environ.get("ARCHON_DISABLE_WAL", "").strip().lower() not in ("1", "true", "yes")
    if path not in _KANBAN_PRAGMA_INITIALIZED:
        try:
            if wal_enabled:
                conn.execute("PRAGMA journal_mode=WAL;")
            _KANBAN_PRAGMA_INITIALIZED.add(path)
        except sqlite3.Error as exc:
            logger.warning(f"[MissionControl] SQLite WAL-PRAGMA fehlgeschlagen ({path}): {exc}")
    # D03/MED: `synchronous` ist verbindungsbezogen — nicht cache-guardieren.
    if wal_enabled:
        conn.execute("PRAGMA synchronous=NORMAL;")
    conn.row_factory = sqlite3.Row
    return conn


def invalidate_caches_after_restore(target_path: Optional[str] = None) -> None:
    """D03/MED: Restore-Pfad muss alle SQLite-Caches dieser Datei verwerfen."""
    _KANBAN_PRAGMA_INITIALIZED.clear()
    _MC_TABLES_INITIALIZED.clear()
    invalidate()


_MC_TABLES_INITIALIZED: set[str] = set()


def _ensure_mc_tables(conn: sqlite3.Connection) -> None:
    """Stellt sicher, dass Kern- und MC-Erweiterungstabellen in kanban.db existieren."""
    db_file = ""
    try:
        rows = conn.execute("PRAGMA database_list").fetchall()
        if rows:
            db_file = str(rows[0][2] or "")
    except Exception:
        db_file = ""
    if db_file and db_file in _MC_TABLES_INITIALIZED:
        return
    # WICHTIG: keinesfalls executescript() verwenden — das fuehrt vor der
    # Ausfuehrung ein implizites COMMIT der laufenden Transaktion durch
    # (sqlite3-Dokumentation). Da diese Funktion aus _load_sqlite_state_from_conn
    # innerhalb von BEGIN IMMEDIATE gerufen wird, war damit die gesamte
    # Read-Modify-Write-Atomaritaet aller MC-Mutationen gebrochen.
    # Einzelne execute()-DDL-Statements sind innerhalb der Transaktion
    # transaktional und duerfen hier sicher verwendet werden.
    _DDL = (
        """CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            body TEXT,
            assignee TEXT,
            status TEXT NOT NULL,
            priority INTEGER DEFAULT 0,
            created_by TEXT,
            created_at INTEGER NOT NULL,
            started_at INTEGER,
            completed_at INTEGER,
            project_id TEXT,
            result TEXT,
            model_override TEXT
        )""",
        """CREATE TABLE IF NOT EXISTS task_links (
            parent_id TEXT NOT NULL,
            child_id TEXT NOT NULL,
            kind TEXT DEFAULT 'subtask',
            created_at TEXT,
            PRIMARY KEY (parent_id, child_id)
        )""",
        """CREATE TABLE IF NOT EXISTS task_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT NOT NULL,
            run_id INTEGER,
            kind TEXT NOT NULL,
            payload TEXT,
            created_at INTEGER NOT NULL
        )""",
        """CREATE TABLE IF NOT EXISTS mc_task_meta (
            task_id TEXT PRIMARY KEY,
            meta_json TEXT NOT NULL,
            updated_at REAL NOT NULL
        )""",
        """CREATE TABLE IF NOT EXISTS mc_kv (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_at REAL NOT NULL
        )""",
        "CREATE INDEX IF NOT EXISTS idx_mc_events_kind ON task_events(kind, id)",
        "CREATE INDEX IF NOT EXISTS idx_events_task_kind ON task_events(task_id, kind, id)",  # D08-M7
        "CREATE INDEX IF NOT EXISTS idx_tasks_status_created ON tasks(status, created_at DESC)",  # 08-03
        "CREATE INDEX IF NOT EXISTS idx_tasks_assignee_status ON tasks(assignee, status)",
        "CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id)",
        "CREATE INDEX IF NOT EXISTS idx_task_links_parent ON task_links(parent_id)",
        "CREATE INDEX IF NOT EXISTS idx_task_links_child ON task_links(child_id)",
    )
    for _ddl in _DDL:
        conn.execute(_ddl)
    try:
        tl_cols = {r[1] for r in conn.execute("PRAGMA table_info(task_links)").fetchall()}
        if "kind" not in tl_cols:
            conn.execute("ALTER TABLE task_links ADD COLUMN kind TEXT DEFAULT 'subtask'")
        if "created_at" not in tl_cols:
            conn.execute("ALTER TABLE task_links ADD COLUMN created_at TEXT")
    except sqlite3.Error as exc:
        logger.warning(f"[MissionControl] task_links Schema-Migration fehlgeschlagen: {exc}")
    if db_file:
        _MC_TABLES_INITIALIZED.add(db_file)


def _mc_status_to_db(mc_status: Optional[str]) -> str:
    s = (mc_status or "").strip().lower()
    if s in ("completed", "done", "finished"):
        return "done"
    if s in ("in_progress", "running", "active"):
        return "in_progress"
    if s in ("approval", "waiting_approval", "review", "gate"):
        return "review"
    if s in ("cancelled", "canceled"):
        return "cancelled"
    if s == "paused":
        return "paused"
    if s in ("failed", "blocked"):
        return "blocked"
    if s == "archived":
        return "archived"
    if s == "ready":
        return "ready"
    return "todo"


def _db_status_to_mc(db_status: Optional[str], meta_mc_status: Optional[str] = None) -> str:
    s = (db_status or "").strip().lower()
    m = (meta_mc_status or "").strip().lower()
    if s in ("done", "completed", "finished", "archived"):
        return "completed"
    if s == "in_progress":
        return "active" if m == "active" else "in_progress"
    if s in ("review", "waiting_approval", "approval", "gate"):
        return "approval"
    if s in ("cancelled", "canceled"):
        return "cancelled"
    if s == "paused":
        return "paused"
    if s in ("blocked", "failed"):
        # Vorher wurde 'blocked' beim Reload immer zu 'failed' — die Eskalation
        # in orchestration.py war damit dauerhaft verloren.
        return m if m in ("blocked", "failed") else "failed"
    return "backlog"


def _parse_epoch(value: Any, fallback: Optional[int] = None) -> int:
    if isinstance(value, (int, float)) and value > 0:
        return int(value)
    if isinstance(value, str) and value.strip():
        s = value.strip()
        try:
            return int(float(s))
        except ValueError:
            logger.debug(f"[MissionControl] Zeitstempel nicht numerisch: {s!r}")
        for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S"):
            try:
                return int(datetime.datetime.strptime(s[:19], fmt).timestamp())
            except ValueError:
                continue
        try:
            return int(datetime.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
        except ValueError:
            logger.debug(f"[MissionControl] ISO-Zeitstempel nicht parsbar: {s!r}")
    return fallback if fallback is not None else int(time.time())


def _format_created_str(epoch_val: Any, stored_str: Optional[str] = None) -> str:
    if stored_str:
        return str(stored_str)
    try:
        if isinstance(epoch_val, (int, float)) and epoch_val > 0:
            return datetime.datetime.fromtimestamp(float(epoch_val)).strftime("%Y-%m-%d %H:%M")
        if isinstance(epoch_val, str) and epoch_val.strip():
            return epoch_val.strip()[:16]
    except (ValueError, TypeError, OSError) as exc:
        logger.debug(f"[MissionControl] Zeitstempel-Formatierung fehlgeschlagen ({epoch_val!r}): {exc}")
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M")


def _extract_meta_payload(task: Dict[str, Any]) -> Dict[str, Any]:
    meta: Dict[str, Any] = {}
    for k in _EXTENDED_TASK_KEYS:
        if k in task and task[k] is not None:
            meta[k] = task[k]
    if task.get("status"):
        meta["mc_status"] = task["status"]
    if isinstance(task.get("created_at"), str):
        meta["created_at_str"] = task["created_at"]
    if isinstance(task.get("completed_at"), str):
        meta["completed_at_str"] = task["completed_at"]
    return meta


def enforce_task_budget_caps(meta: Dict[str, Any]) -> Dict[str, Any]:
    """D13/MED: CHECK-Constraints auf JSON-Ebene für persistierte Caps.

    SQLite erlaubt keine nachtraeglichen CHECKs auf `meta_json`; die Invariante
    `used <= cap` wird deshalb beim Upsert atomar erzwungen und ein Ueberlauf
    als `blocked` markiert (nie still weitergezaehlt).
    """
    # D11/MED: `replan_count` ist im Soll-Spec der persistierte Zaehler, im
    # Produktivpfad schreibt `enforce_task_budget_caps` aber `replans_used`.
    # Beide Namen muessen denselben Wert tragen, sonst geht der Zaehler über
    # einen SQLite-Reload verloren (nur strukturell, nicht funktional).
    if "replans_used" in meta:
        meta["replan_count"] = meta["replans_used"]
    elif "replan_count" in meta:
        meta["replans_used"] = meta["replan_count"]
    for used_key, cap_key in (
        ("hops_used", "max_hops"), ("tokens_used", "max_tokens"),
        ("replans_used", "max_replans"), ("delegation_depth", "max_hops"),
    ):
        if used_key not in meta or cap_key not in meta:
            continue
        try:
            used, cap = int(meta[used_key]), int(meta[cap_key])
        except (TypeError, ValueError):
            meta[used_key] = 0
            meta["block_kind"] = "invalid_budget_meta"
            meta["needs_human"] = True
            continue
        if used > cap:
            meta[used_key] = cap
            meta["status"] = "blocked"
            meta["mc_status"] = "blocked"
            meta["block_kind"] = "trajectory_cap_exceeded"
            meta["failure_reason"] = f"CAP_EXCEEDED:{used_key}"
            meta["needs_human"] = True
            logger.error("[MissionControl] Cap-Ueberlauf %s=%s > %s=%s -> blocked",
                         used_key, used, cap_key, cap)
    return meta


def _upsert_task_in_conn(conn: sqlite3.Connection, task: Dict[str, Any], *, overwrite: bool = True) -> None:
    tid = str(task.get("id") or "").strip()
    if not tid:
        return
    title = str(task.get("title") or tid)
    body = task.get("capture_input") if task.get("capture_input") is not None else task.get("body") or ""
    assignee = task.get("agent_id") if task.get("agent_id") is not None else task.get("assignee")
    db_status = _mc_status_to_db(task.get("status"))
    created_epoch = _parse_epoch(task.get("created_at"))
    started_val = task.get("started_at")
    if isinstance(started_val, str):
        started_val = _parse_epoch(started_val, None)
    completed_val = task.get("completed_at")
    if isinstance(completed_val, str):
        completed_val = _parse_epoch(completed_val, None)
    project_id = task.get("parent_project_id") or task.get("parent_task_id") or task.get("project_id")
    if project_id == tid:
        project_id = None
    result_text = task.get("result_summary") if task.get("result_summary") is not None else task.get("result")
    model_val = task.get("model") if task.get("model") is not None else task.get("model_override")
    created_by = task.get("created_by") or task.get("created_via") or "mission_control"

    if overwrite:
        conn.execute(
            """
            INSERT INTO tasks (
                id, title, body, assignee, status, priority, created_by,
                created_at, started_at, completed_at, project_id, result, model_override
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                body = COALESCE(NULLIF(excluded.body, ''), tasks.body),
                assignee = COALESCE(excluded.assignee, tasks.assignee),
                status = excluded.status,
                started_at = COALESCE(excluded.started_at, tasks.started_at),
                completed_at = COALESCE(excluded.completed_at, tasks.completed_at),
                project_id = COALESCE(excluded.project_id, tasks.project_id),
                result = COALESCE(NULLIF(excluded.result, ''), tasks.result),
                model_override = COALESCE(excluded.model_override, tasks.model_override)
            """,
            (
                tid,
                title,
                str(body or ""),
                assignee,
                db_status,
                int(task.get("priority") or 0),
                created_by,
                created_epoch,
                started_val,
                completed_val,
                project_id,
                result_text,
                model_val,
            ),
        )
    else:
        conn.execute(
            """
            INSERT OR IGNORE INTO tasks (
                id, title, body, assignee, status, priority, created_by,
                created_at, started_at, completed_at, project_id, result, model_override
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tid,
                title,
                str(body or ""),
                assignee,
                db_status,
                int(task.get("priority") or 0),
                created_by,
                created_epoch,
                started_val,
                completed_val,
                project_id,
                result_text,
                model_val,
            ),
        )

    meta = enforce_task_budget_caps(_extract_meta_payload(task))
    meta_json = json.dumps(meta, ensure_ascii=False)
    now_ts = time.time()
    if overwrite:
        conn.execute(
            """
            INSERT INTO mc_task_meta (task_id, meta_json, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(task_id) DO UPDATE SET
                meta_json = excluded.meta_json,
                updated_at = excluded.updated_at
            """,
            (tid, meta_json, now_ts),
        )
    else:
        conn.execute(
            "INSERT OR IGNORE INTO mc_task_meta (task_id, meta_json, updated_at) VALUES (?, ?, ?)",
            (tid, meta_json, now_ts),
        )

    if project_id:
        conn.execute(
            "INSERT OR IGNORE INTO task_links (parent_id, child_id) VALUES (?, ?)",
            (str(project_id), tid),
        )
    for sub_id in task.get("subtask_ids") or []:
        if sub_id and str(sub_id) != tid:
            conn.execute(
                "INSERT OR IGNORE INTO task_links (parent_id, child_id) VALUES (?, ?)",
                (tid, str(sub_id)),
            )


def migrate_mission_control_json_to_sqlite(json_path: Optional[str] = None, *, backup: bool = True) -> int:
    """Migriert bestehende Einträge aus mission_control_data.json einmalig nach kanban.db."""
    global _MIGRATION_DONE
    src = json_path or _DEFAULT_MISSION_CONTROL_FILE
    if not os.path.exists(src):
        _MIGRATION_DONE = True
        return 0

    with _MC_DATA_LOCK:
        if not os.path.exists(src):
            _MIGRATION_DONE = True
            return 0
        try:
            with open(src, "r", encoding="utf-8") as f:
                raw = json.load(f)
        except Exception as e:
            logger.warning(f"[MissionControl] Migration: konnte {src} nicht lesen: {e}")
            return 0

        if not isinstance(raw, dict):
            raw = {}

        tasks = raw.get("tasks") if isinstance(raw.get("tasks"), list) else []
        audit_logs = raw.get("audit_logs") if isinstance(raw.get("audit_logs"), list) else []
        migrated_count = 0

        conn = _connect_kanban()
        try:
            conn.execute("BEGIN IMMEDIATE")
            _ensure_mc_tables(conn)
            for t in tasks:  # type: ignore[union-attr]
                if isinstance(t, dict) and t.get("id"):
                    _upsert_task_in_conn(conn, t, overwrite=False)
                    migrated_count += 1
            for entry in reversed(audit_logs):  # type: ignore[arg-type]
                if isinstance(entry, dict):
                    conn.execute(
                        "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, NULL, 'mc_audit', ?, ?)",
                        ("_system", json.dumps(entry, ensure_ascii=False), int(time.time())),
                    )
            for k, v in raw.items():
                if k not in ("tasks", "audit_logs", "source"):
                    conn.execute(
                        "INSERT OR IGNORE INTO mc_kv (key, value_json, updated_at) VALUES (?, ?, ?)",
                        (str(k), json.dumps(v, ensure_ascii=False), time.time()),
                    )
            conn.commit()
        finally:
            conn.close()

        if backup:
            bak_path = f"{src}.bak"
            try:
                os.replace(src, bak_path)
                logger.info(f"[MissionControl] {migrated_count} Task(s) nach kanban.db migriert; JSON archiviert -> {bak_path}")
            except Exception as mv_err:
                logger.warning(f"[MissionControl] Konnte {src} nicht nach {bak_path} verschieben: {mv_err}")

        _MIGRATION_DONE = True
        return migrated_count


def _maybe_auto_migrate() -> None:
    if _is_file_override():
        return
    if not _MIGRATION_DONE or os.path.exists(_DEFAULT_MISSION_CONTROL_FILE):
        migrate_mission_control_json_to_sqlite(_DEFAULT_MISSION_CONTROL_FILE, backup=True)


def _load_sqlite_state_from_conn(conn: sqlite3.Connection) -> Dict[str, Any]:
    _ensure_mc_tables(conn)

    # D08/MED (A5-Delegation): harte Obergrenze statt unbegrenztem Scan.
    link_rows = conn.execute(
        "SELECT parent_id, child_id FROM task_links "
        "WHERE COALESCE(kind, 'subtask') = 'subtask' LIMIT 5000"
    ).fetchall()
    children_map: Dict[str, List[str]] = {}
    parent_map: Dict[str, str] = {}
    for lr in link_rows:
        p_id = str(lr["parent_id"])
        c_id = str(lr["child_id"])
        children_map.setdefault(p_id, []).append(c_id)
        parent_map.setdefault(c_id, p_id)

    cursor = conn.execute(
        ordered_tasks_cte("created_at DESC", "LOWER(COALESCE(status, '')) != 'archived'", limit=5000)
        + """
        SELECT o.sort_pos, t.id, t.title, t.body, t.assignee, t.status, t.priority, t.created_by,
               t.created_at, t.started_at, t.completed_at, t.project_id, t.result,
               t.model_override, m.meta_json
        FROM sorted_tasks o CROSS JOIN tasks t ON t.rowid = o.rid
        LEFT JOIN mc_task_meta m ON m.task_id = t.id
        """
    )
    rows = fetch_ordered(cursor)

    tasks: List[Dict[str, Any]] = []
    for r in rows:
        tid = r["id"]
        meta: Dict[str, Any] = {}
        if r["meta_json"]:
            try:
                parsed = json.loads(r["meta_json"])
                if isinstance(parsed, dict):
                    meta = parsed
            except (ValueError, TypeError) as exc:
                logger.warning(f"[MissionControl] Beschaedigtes meta_json uebersprungen: {exc}")

        mc_status = _db_status_to_mc(r["status"], meta.get("mc_status"))
        agent_id = r["assignee"] or ""
        agent_name = meta.get("agent_name") or agent_id or "Auto-Orchestrator"
        parent_pid = r["project_id"] or meta.get("parent_project_id") or meta.get("parent_task_id") or parent_map.get(tid)
        if parent_pid == tid:
            parent_pid = None

        sub_ids: List[str] = []
        for sid in (meta.get("subtask_ids") or []) + children_map.get(tid, []):
            if sid and sid not in sub_ids and sid != tid:
                sub_ids.append(sid)

        task_dict: Dict[str, Any] = {
            "id": tid,
            "title": r["title"] or tid,
            "capture_input": meta.get("capture_input") if meta.get("capture_input") is not None else (r["body"] or ""),
            "plan": meta.get("plan") if isinstance(meta.get("plan"), list) else ["Autonomer Task aus kanban.db"],
            "agent_id": agent_id,
            "agent_name": agent_name,
            "model": r["model_override"] or "",
            "estimated_tokens": meta.get("estimated_tokens", 15000),
            "estimated_cost_eur": meta.get("estimated_cost_eur", 0.0),
            "subagents_count": meta.get("subagents_count", max(1, len(sub_ids))),
            "status": mc_status,
            "created_at": _format_created_str(r["created_at"], meta.get("created_at_str")),
            "result_summary": r["result"] if r["result"] is not None else meta.get("result_summary", ""),
            "artifact_path": meta.get("artifact_path", ""),
            "parent_project_id": parent_pid,
            "subtask_ids": sub_ids,
            "target_action": meta.get("target_action", "none"),
            "phase": meta.get("phase", "execution"),
        }
        for opt_k in (
            "parent_project_title",
            "parent_task_id",
            "kanban_task_id",
            "active_tool",
            "created_via",
            "synthesis_started",
            "synthesis_started_at",
            "synthesis_retry_count",
            "synthesis_draft_path",
            "synthesis_finalized",
            "paperclip_issue",
            "delegation_depth",
            "delegation_chain",
            "replan_count",
            "failure_reason",
            "trajectory_id", "root_ticket_id",
            "max_hops", "hops_used", "max_tokens", "tokens_used",
            "max_replans", "replans_used", "block_kind", "needs_human",
        ):
            if opt_k in meta and meta[opt_k] is not None:
                task_dict[opt_k] = meta[opt_k]
        # D11/MED: Alias auch nach dem SQLite-Reload synchronisieren.
        if "replans_used" in task_dict:
            task_dict["replan_count"] = task_dict["replans_used"]
        elif "replan_count" in task_dict:
            task_dict["replans_used"] = task_dict["replan_count"]
        if r["started_at"] is not None:
            task_dict["started_at"] = r["started_at"]
        elif meta.get("started_at") is not None:
            task_dict["started_at"] = meta["started_at"]
        if meta.get("completed_at_str"):
            task_dict["completed_at"] = meta["completed_at_str"]
        elif r["completed_at"] is not None:
            task_dict["completed_at"] = r["completed_at"]

        tasks.append(task_dict)

    ev_rows = conn.execute(
        "SELECT payload, created_at FROM task_events WHERE kind = 'mc_audit' ORDER BY id DESC LIMIT 25"
    ).fetchall()
    audit_logs: List[Dict[str, Any]] = []
    for er in ev_rows:
        try:
            item = json.loads(er["payload"] or "{}")
            if isinstance(item, dict):
                audit_logs.append(item)
        except (ValueError, TypeError) as exc:
            logger.debug(f"[MissionControl] Ungueltiges audit_log JSON uebersprungen: {exc}")

    state: Dict[str, Any] = {
        "tasks": tasks,
        "metrics": {
            "tpm_current": 0,
            "tpm_limit": 0,
            "cost_today_usd": 0.0,
            "cost_limit_usd": 0.0,
        },
        "audit_logs": audit_logs,
        "source": "kanban.db",
    }

    kv_rows = conn.execute("SELECT key, value_json FROM mc_kv").fetchall()
    for kv in kv_rows:
        try:
            state[kv["key"]] = json.loads(kv["value_json"])
        except (ValueError, TypeError) as exc:
            logger.warning(f"[MissionControl] Ungueltiges mc_kv JSON fuer Key {kv['key']!r}: {exc}")

    return state


def _save_sqlite_state_to_conn(
    conn: sqlite3.Connection,
    data: Dict[str, Any],
    *,
    previous_ids: Optional[set] = None,
    previous_audit_sigs: Optional[set] = None,
) -> None:
    _ensure_mc_tables(conn)
    tasks = data.get("tasks") if isinstance(data.get("tasks"), list) else []
    new_ids = {str(t.get("id")) for t in tasks if isinstance(t, dict) and t.get("id")}  # type: ignore[union-attr]

    if previous_ids is not None:
        removed_ids = previous_ids - new_ids
        for rid in removed_ids:
            # D03/MED: ein Full-State-Save darf KEINE Tasks loeschen, die
            # Fremdschreiber (Hermes, Kanban-Sidecar, Watchdog) eingefuegt
            # haben. Nur MC-eigene Tasks (created_by='mission_control') sind
            # Teil des MC-State und duerfen entfernt werden.
            owner = conn.execute(
                "SELECT created_by FROM tasks WHERE id = ?", (rid,)
            ).fetchone()
            if owner is not None and str(owner[0] or "") not in ("mission_control", "mc", "mission-control"):
                continue
            conn.execute("DELETE FROM tasks WHERE id = ?", (rid,))
            conn.execute("DELETE FROM mc_task_meta WHERE task_id = ?", (rid,))
            conn.execute("DELETE FROM task_links WHERE parent_id = ? OR child_id = ?", (rid, rid))

    for t in tasks:  # type: ignore[union-attr]
        if isinstance(t, dict) and t.get("id"):
            _upsert_task_in_conn(conn, t, overwrite=True)

    # Neue audit_logs in task_events schreiben (listen sind newest-first)
    audit_logs = data.get("audit_logs") if isinstance(data.get("audit_logs"), list) else []
    seen_sigs = previous_audit_sigs if previous_audit_sigs is not None else set()
    new_entries: List[Dict[str, Any]] = []
    for entry in audit_logs:  # type: ignore[union-attr]
        if not isinstance(entry, dict):
            continue
        sig = json.dumps(entry, sort_keys=True, ensure_ascii=False)
        if sig in seen_sigs:
            if previous_audit_sigs is not None:
                break
            continue
        new_entries.append(entry)
    for entry in reversed(new_entries):
        conn.execute(
            "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, NULL, 'mc_audit', ?, ?)",
            ("_system", json.dumps(entry, ensure_ascii=False), int(time.time())),
        )

    for k, v in data.items():
        if k not in ("tasks", "audit_logs", "source"):
            conn.execute(
                """
                INSERT INTO mc_kv (key, value_json, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
                """,
                (str(k), json.dumps(v, ensure_ascii=False), time.time()),
            )


def mc_load_state_from_sqlite() -> Dict[str, Any]:
    """Lädt den vollständigen Mission-Control-State direkt aus kanban.db."""
    _maybe_auto_migrate()
    conn = _connect_kanban()
    try:
        return _load_sqlite_state_from_conn(conn)
    finally:
        conn.close()


def _load_single_task_from_conn(conn: sqlite3.Connection, task_id: str) -> Optional[Dict[str, Any]]:
    """Lädt einen einzelnen Task samt task_links und mc_task_meta ohne Full-DB-Scan."""
    _ensure_mc_tables(conn)
    tid_str = str(task_id)
    r = conn.execute(
        """
        SELECT t.id, t.title, t.body, t.assignee, t.status, t.priority, t.created_by,
               t.created_at, t.started_at, t.completed_at, t.project_id, t.result,
               t.model_override, m.meta_json
        FROM tasks t
        LEFT JOIN mc_task_meta m ON m.task_id = t.id
        WHERE t.id = ? AND LOWER(COALESCE(t.status, '')) != 'archived'
        LIMIT 1
        """,
        (tid_str,),
    ).fetchone()
    if r is None:
        return None

    parent_id: Optional[str] = None
    children: List[str] = []
    for lr in conn.execute(
        "SELECT parent_id, child_id FROM task_links WHERE (parent_id = ? OR child_id = ?) AND COALESCE(kind, 'subtask') = 'subtask'",
        (tid_str, tid_str),
    ).fetchall():
        p, c = lr["parent_id"], lr["child_id"]
        if c == tid_str and p and p != tid_str and parent_id is None:
            parent_id = p
        if p == tid_str and c and c != tid_str and c not in children:
            children.append(c)

    meta: Dict[str, Any] = {}
    if r["meta_json"]:
        try:
            parsed = json.loads(r["meta_json"])
            if isinstance(parsed, dict):
                meta = parsed
        except (ValueError, TypeError) as exc:
            logger.warning(f"[MissionControl] Beschaedigtes Einzel-Task meta_json: {exc}")

    mc_status = _db_status_to_mc(r["status"], meta.get("mc_status"))
    agent_id = r["assignee"] or "system"
    agent_name = meta.get("agent_name") or agent_id or "System Agent"
    parent_pid = r["project_id"] or meta.get("parent_project_id") or meta.get("parent_task_id") or parent_id
    if parent_pid == tid_str:
        parent_pid = None

    sub_ids: List[str] = []
    for sid in (meta.get("subtask_ids") or []) + children:
        if sid and sid not in sub_ids and sid != tid_str:
            sub_ids.append(sid)

    task_dict: Dict[str, Any] = {
        "id": tid_str,
        "title": r["title"] or tid_str,
        "capture_input": meta.get("capture_input") if meta.get("capture_input") is not None else (r["body"] or ""),
        "plan": meta.get("plan") if isinstance(meta.get("plan"), list) else ["Autonomer Task aus kanban.db"],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "model": r["model_override"] or "omniroute/best-free",
        "estimated_tokens": meta.get("estimated_tokens", 15000),
        "estimated_cost_eur": meta.get("estimated_cost_eur", 0.0),
        "subagents_count": meta.get("subagents_count", max(1, len(sub_ids))),
        "status": mc_status,
        "created_at": _format_created_str(r["created_at"], meta.get("created_at_str")),
        "result_summary": r["result"] if r["result"] is not None else meta.get("result_summary", ""),
        "artifact_path": meta.get("artifact_path", ""),
        "parent_project_id": parent_pid,
        "subtask_ids": sub_ids,
        "target_action": meta.get("target_action", "none"),
        "phase": meta.get("phase", "execution"),
    }
    for opt_k in (
        "parent_project_title",
        "parent_task_id",
        "kanban_task_id",
        "active_tool",
        "created_via",
        "synthesis_started",
        "synthesis_started_at",
        "synthesis_retry_count",
        "synthesis_draft_path",
        "synthesis_finalized",
        "paperclip_issue",
        "delegation_depth",
        "delegation_chain",
        "replan_count",
        "failure_reason",
        "trajectory_id", "root_ticket_id",
        "max_hops", "hops_used", "max_tokens", "tokens_used",
        "max_replans", "replans_used", "block_kind", "needs_human",
    ):
        if opt_k in meta and meta[opt_k] is not None:
            task_dict[opt_k] = meta[opt_k]
    # D11/MED: Alias auch beim Laden eines einzelnen Tasks synchronisieren.
    if "replans_used" in task_dict:
        task_dict["replan_count"] = task_dict["replans_used"]
    elif "replan_count" in task_dict:
        task_dict["replans_used"] = task_dict["replan_count"]
    if r["started_at"] is not None:
        task_dict["started_at"] = r["started_at"]
    elif meta.get("started_at") is not None:
        task_dict["started_at"] = meta["started_at"]
    if meta.get("completed_at_str"):
        task_dict["completed_at"] = meta["completed_at_str"]
    elif r["completed_at"] is not None:
        task_dict["completed_at"] = r["completed_at"]
    return task_dict


def mc_get_task_sqlite(task_id: str) -> Optional[Dict[str, Any]]:
    """Lädt einen einzelnen Task samt Erweiterungs-Metadaten direkt aus kanban.db."""
    if not task_id:
        return None
    if _is_file_override():
        data = _load_mission_control_data()
        return next((t for t in data.get("tasks", []) if t.get("id") == task_id), None)
    _maybe_auto_migrate()
    conn = _connect_kanban()
    try:
        return _load_single_task_from_conn(conn, task_id)
    finally:
        conn.close()


def mc_append_audit_sqlite(
    source: str,
    msg: str,
    task_id: str = "_system",
    time_str: Optional[str] = None,
) -> None:
    """Schreibt einen Mission-Control-Audit-Eintrag direkt nach kanban.db (task_events)."""
    entry = {
        "time": time_str or datetime.datetime.now().strftime("%H:%M:%S"),
        "source": source,
        "msg": msg,
    }
    if _is_file_override():
        def _mut(d: dict) -> None:
            d.setdefault("audit_logs", []).insert(0, entry)
            d["audit_logs"] = d["audit_logs"][:25]
        update_mission_control_data(_mut)
        return

    _maybe_auto_migrate()
    with _MC_DATA_LOCK:
        conn = _connect_kanban()
        try:
            conn.execute("BEGIN IMMEDIATE")
            _ensure_mc_tables(conn)
            conn.execute(
                "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, NULL, 'mc_audit', ?, ?)",
                (task_id or "_system", json.dumps(entry, ensure_ascii=False), int(time.time())),
            )
            conn.commit()
        finally:
            conn.close()


def mc_capture_task_sqlite(
    new_task: Dict[str, Any],
    audit_entry: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Legt einen neuen Task samt optionalem Audit-Eintrag atomar in kanban.db an."""
    if _is_file_override():
        def _mut(d: dict) -> dict:
            d.setdefault("tasks", []).insert(0, new_task)
            if audit_entry:
                d.setdefault("audit_logs", []).insert(0, audit_entry)
                d["audit_logs"] = d["audit_logs"][:25]
            return new_task
        return update_mission_control_data(_mut)

    _maybe_auto_migrate()
    with _MC_DATA_LOCK:
        conn = _connect_kanban()
        try:
            conn.execute("BEGIN IMMEDIATE")
            _ensure_mc_tables(conn)
            _upsert_task_in_conn(conn, new_task, overwrite=True)
            if audit_entry:
                conn.execute(
                    "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, NULL, 'mc_audit', ?, ?)",
                    (str(new_task.get("id") or "_system"), json.dumps(audit_entry, ensure_ascii=False), int(time.time())),
                )
            conn.commit()
        finally:
            conn.close()
    invalidate()
    return new_task


def mc_update_task_sqlite(
    task_id: str,
    updates: Dict[str, Any],
    audit_entry: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    """Aktualisiert gezielt Felder eines Tasks in kanban.db."""
    if _is_file_override():
        def _mut(d: dict) -> Optional[dict]:
            t = next((x for x in d.get("tasks", []) if x.get("id") == task_id), None)
            if not t:
                return None
            t.update(updates)
            if audit_entry:
                d.setdefault("audit_logs", []).insert(0, audit_entry)
                d["audit_logs"] = d["audit_logs"][:25]
            return t
        return update_mission_control_data(_mut)

    _maybe_auto_migrate()
    with _MC_DATA_LOCK:
        conn = _connect_kanban()
        try:
            conn.execute("BEGIN IMMEDIATE")
            t = _load_single_task_from_conn(conn, task_id)
            if t is None:
                conn.rollback()
                return None
            t.update(updates)
            _upsert_task_in_conn(conn, t, overwrite=True)
            if audit_entry:
                conn.execute(
                    "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?, NULL, 'mc_audit', ?, ?)",
                    (str(task_id), json.dumps(audit_entry, ensure_ascii=False), int(time.time())),
                )
            conn.commit()
            return t
        finally:
            conn.close()


class TaskLinkCycleError(ValueError):
    """D13/MED: indirekter Zyklus im Task-Graphen — Schreibpfad abbrechen."""

    def __init__(self, parent_id: str, child_id: str):
        self.status = "blocked"
        self.reason = "_TASK_LINK_CYCLE"
        self.parent_id = parent_id
        self.child_id = child_id
        super().__init__(f"_TASK_LINK_CYCLE: {child_id} -> {parent_id}")


def _reject_task_link_cycle(parent_id: str, child_id: str) -> None:
    try:
        mc_append_audit_sqlite(
            "mission_control",
            f"_TASK_LINK_CYCLE blocked: {child_id} -> {parent_id}",
            child_id or parent_id or "_system",
        )
    except Exception:
        logger.error("[MissionControl] _TASK_LINK_CYCLE Audit fehlgeschlagen")
    raise TaskLinkCycleError(parent_id, child_id)


def _task_link_would_cycle(conn: sqlite3.Connection, parent_id: str, child_id: str) -> bool:
    """DFS/recursive CTE über task_links: ist `child` bereits Vorfahre von `parent`?"""
    if not parent_id or not child_id or parent_id == child_id:
        return bool(parent_id and child_id and parent_id == child_id)
    row = conn.execute(
        """
        WITH RECURSIVE ancestors(id) AS (
            SELECT child_id FROM task_links WHERE parent_id = ?
            UNION
            SELECT l.child_id FROM task_links l JOIN ancestors a ON l.parent_id = a.id
        )
        SELECT 1 FROM ancestors WHERE id = ? LIMIT 1
        """,
        (parent_id, child_id),
    ).fetchone()
    return bool(row)


def _file_link_would_cycle(data: Dict[str, Any], parent_id: str, child_id: str) -> bool:
    if not parent_id or not child_id or parent_id == child_id:
        return bool(parent_id and child_id and parent_id == child_id)
    by_id = {str(t.get("id") or ""): t for t in (data.get("tasks") or []) if isinstance(t, dict)}
    seen, stack = set(), [parent_id]
    while stack:
        cur = stack.pop()
        if cur == child_id:
            return True
        if cur in seen:
            continue
        seen.add(cur)
        node = by_id.get(cur) or {}
        refs = list(node.get("depends_on") or [])
        if node.get("parent_project_id"):
            refs.append(node["parent_project_id"])
        stack.extend(str(x) for x in refs if x)
    return False


def mc_link_subtask_sqlite(
    parent_id: str,
    child_id: str,
    *,
    parent_defaults: Optional[Dict[str, Any]] = None,
    child_updates: Optional[Dict[str, Any]] = None,
) -> str:
    """Verknüpft Parent und Child über task_links + project_id direkt in kanban.db."""
    if _is_file_override():
        def _mut(d: dict) -> str:
            if _file_link_would_cycle(d, parent_id, child_id):
                _reject_task_link_cycle(parent_id, child_id)
            tasks = d.setdefault("tasks", [])
            parent = next((x for x in tasks if x.get("id") == parent_id), None)
            if parent is None and parent_defaults:
                parent = dict(parent_defaults)
                parent["id"] = parent_id
                tasks.append(parent)
            p_title = str((parent or {}).get("title") or (parent_defaults or {}).get("title") or parent_id)
            child = next((x for x in tasks if x.get("id") == child_id), None)
            if child is not None:
                child["parent_project_id"] = parent_id
                child["parent_project_title"] = p_title
                if child_updates:
                    child.update(child_updates)
            elif child_updates:
                new_c = dict(child_updates)
                new_c.setdefault("id", child_id)
                new_c["parent_project_id"] = parent_id
                new_c["parent_project_title"] = p_title
                tasks.append(new_c)
            return p_title
        return update_mission_control_data(_mut)

    _maybe_auto_migrate()
    with _MC_DATA_LOCK:
        conn = _connect_kanban()
        try:
            conn.execute("BEGIN IMMEDIATE")
            _ensure_mc_tables(conn)
            if _task_link_would_cycle(conn, parent_id, child_id):
                conn.rollback()
                _reject_task_link_cycle(parent_id, child_id)
            p_row = conn.execute("SELECT id, title FROM tasks WHERE id = ?", (parent_id,)).fetchone()
            if p_row is None:
                p_doc = dict(parent_defaults or {})
                p_doc["id"] = parent_id
                p_doc.setdefault("title", f"Delegationsprojekt {parent_id}")
                p_doc.setdefault("status", "active")
                p_doc.setdefault("phase", "in_progress")
                p_doc.setdefault("created_via", "delegation_bridge")
                _upsert_task_in_conn(conn, p_doc, overwrite=True)
                p_title = str(p_doc["title"])
            else:
                p_title = str(p_row["title"] or parent_id)

            if child_id:
                conn.execute("UPDATE tasks SET project_id = ? WHERE id = ?", (parent_id, child_id))
                conn.execute(
                    "INSERT OR IGNORE INTO task_links (parent_id, child_id) VALUES (?, ?)",
                    (parent_id, child_id),
                )
                c_meta_row = conn.execute(
                    "SELECT meta_json FROM mc_task_meta WHERE task_id = ?", (child_id,)
                ).fetchone()
                c_meta: Dict[str, Any] = {}
                if c_meta_row and c_meta_row["meta_json"]:
                    try:
                        c_meta = json.loads(c_meta_row["meta_json"]) or {}
                    except Exception:
                        c_meta = {}
                c_meta["parent_project_id"] = parent_id
                c_meta["parent_project_title"] = p_title
                c_meta["kanban_task_id"] = child_id
                if child_updates:
                    for k, v in child_updates.items():
                        if v is not None:
                            c_meta[k] = v
                enforce_task_budget_caps(c_meta)
                conn.execute(
                    """
                    INSERT INTO mc_task_meta (task_id, meta_json, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(task_id) DO UPDATE SET meta_json = excluded.meta_json, updated_at = excluded.updated_at
                    """,
                    (child_id, json.dumps(c_meta, ensure_ascii=False), time.time()),
                )
            conn.commit()
            return p_title
        finally:
            conn.close()


def mc_get_parent_context_sqlite(task_id: str) -> tuple[Optional[str], Optional[str]]:
    """Liefert (parent_project_id, parent_project_title) zu einem Child-Task aus kanban.db."""
    if _is_file_override():
        mc = _load_mission_control_data()
        for t in mc.get("tasks", []):
            if t.get("id") == task_id or t.get("kanban_task_id") == task_id:
                return t.get("parent_project_id"), t.get("parent_project_title")
        return None, None

    _maybe_auto_migrate()
    conn = _connect_kanban()
    try:
        _ensure_mc_tables(conn)
        row = conn.execute(
            """
            SELECT t.project_id, l.parent_id, m.meta_json
            FROM tasks t
            LEFT JOIN task_links l ON l.child_id = t.id AND COALESCE(l.kind, 'subtask') = 'subtask'
            LEFT JOIN mc_task_meta m ON m.task_id = t.id
            WHERE t.id = ?
            LIMIT 1
            """,
            (task_id,),
        ).fetchone()
        if not row:
            return None, None
        meta: Dict[str, Any] = {}
        if row["meta_json"]:
            try:
                meta = json.loads(row["meta_json"]) or {}
            except Exception:
                meta = {}
        parent_id = row["project_id"] or row["parent_id"] or meta.get("parent_project_id")
        parent_title = meta.get("parent_project_title")
        if parent_id and not parent_title:
            pr = conn.execute("SELECT title FROM tasks WHERE id = ?", (parent_id,)).fetchone()
            if pr:
                parent_title = pr["title"]
        return parent_id, parent_title
    finally:
        conn.close()


def _write_mc_atomic(data: dict):
    """Atomarer MC-Store-Write.

    In Produktion schreibt diese Funktion direkt nach ``kanban.db``; nur wenn
    Tests ``MISSION_CONTROL_FILE`` explizit umleiten, nutzt sie atomares
    Temp-Datei + fsync + os.replace auf die Test-JSON-Datei.
    """
    with _MC_DATA_LOCK:
        if not _is_file_override():
            conn = _connect_kanban()
            try:
                conn.execute("BEGIN IMMEDIATE")
                _save_sqlite_state_to_conn(conn, data)
                conn.commit()
            finally:
                conn.close()
            invalidate()
            return

        _dir = os.path.dirname(os.path.abspath(MISSION_CONTROL_FILE)) or "."
        os.makedirs(_dir, exist_ok=True)
        _fd, _tmp = tempfile.mkstemp(dir=_dir, prefix=".mission_control_", suffix=".tmp")
        try:
            with os.fdopen(_fd, "w", encoding="utf-8") as _f:
                json.dump(data, _f, indent=2, ensure_ascii=False)
                _f.flush()
                os.fsync(_f.fileno())
            os.replace(_tmp, MISSION_CONTROL_FILE)
        except BaseException:
            try:
                os.unlink(_tmp)
            except OSError as rm_exc:
                logger.debug(f"[MissionControl] Temp-Datei {_tmp} konnte nicht entfernt werden: {rm_exc}")
            raise


def _load_mission_control_data() -> dict:
    """Lädt den Mission-Control-State (kanban.db in Produktion; JSON nur bei Test-Override)."""
    if not _is_file_override():
        try:
            return mc_load_state_from_sqlite()
        except Exception as e:
            logger.warning(f"[MissionControl] Fehler beim Laden aus kanban.db: {e}")

    if os.path.exists(MISSION_CONTROL_FILE):
        try:
            with open(MISSION_CONTROL_FILE, "r", encoding="utf-8") as f:
                d = json.load(f)
                if isinstance(d, dict) and isinstance(d.get("tasks"), list):
                    return d
        except Exception as e:
            print(f"Error loading mission_control_data: {e}")

    # Test-Fallback ohne Store: keine erfundenen Telemetriewerte (Z-08)
    return {
        "tasks": [],
        "metrics": {
            "tpm_current": 0,
            "tpm_limit": 0,
            "cost_today_usd": 0.0,
            "cost_limit_usd": 0.0,
        },
        "audit_logs": [],
        "source": "fallback_no_store",
    }


_ORIG_WRITE_MC = _write_mc_atomic
_ORIG_LOAD_MC = _load_mission_control_data


def _save_mission_control_data(data: dict):
    """Schreibt den Store. Serialisiert gegen alle anderen Schreiber."""
    try:
        _write_mc_atomic(data)
    except Exception as e:
        logger.error(f"[MissionControl] Speichern fehlgeschlagen: {e}", exc_info=True)


def update_mission_control_data(mutator):
    """Atomares Read-Modify-Write unter EINEM Lock (kanban.db BEGIN IMMEDIATE bzw. Test-JSON)."""
    with _MC_DATA_LOCK:
        if _is_file_override() or _load_mission_control_data is not _ORIG_LOAD_MC or _write_mc_atomic is not _ORIG_WRITE_MC:
            data = _load_mission_control_data()
            result = mutator(data)
            _write_mc_atomic(data)
            return result

        _maybe_auto_migrate()
        conn = _connect_kanban()
        try:
            conn.execute("BEGIN IMMEDIATE")
            data = _load_sqlite_state_from_conn(conn)
            before_ids = {
                str(t.get("id")) for t in data.get("tasks", [])
                if isinstance(t, dict) and t.get("id")
            }
            before_audit_sigs = {
                json.dumps(x, sort_keys=True, ensure_ascii=False)
                for x in (data.get("audit_logs") or [])
                if isinstance(x, dict)
            }
            result = mutator(data)
            _save_sqlite_state_to_conn(
                conn,
                data,
                previous_ids=before_ids,
                previous_audit_sigs=before_audit_sigs,
            )
            conn.commit()
        finally:
            conn.close()
        invalidate()
        return result


__all__ = [
    "MISSION_CONTROL_FILE",
    "KANBAN_DB_PATH",
    "_MC_DATA_LOCK",
    "_MC_ASYNC_LOCK",
    "_write_mc_atomic",
    "_load_mission_control_data",
    "_save_mission_control_data",
    "update_mission_control_data",
    "migrate_mission_control_json_to_sqlite",
    "mc_load_state_from_sqlite",
    "mc_get_task_sqlite",
    "mc_capture_task_sqlite",
    "mc_update_task_sqlite",
    "mc_link_subtask_sqlite",
    "mc_get_parent_context_sqlite",
    "TaskLinkCycleError", "enforce_task_budget_caps",
    "mc_append_audit_sqlite",
    "_MC_STATE_CACHE",
    "_MC_CACHE_LOCK",
    "invalidate",
]
