"""
backend/agent_scorecard_engine.py
Aggregiert Leistungsdaten, KPIs, 4-Augen-Scores, Kosten, Durchlaufzeiten
und Operator-Notizen für die Agent-Scorecards in der Personalakte (t-f257ba).
Synchronisiert qualitative Beurteilungen mit dem lokalen Obsidian HR-Vault.
"""

import datetime
import os
import sqlite3
from typing import Any, Dict, List, Optional

from backend.platform_paths import PERSONALAKTEN_DIR

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

try:
    from backend.db_paths import resolve_db as _resolve_db
    KANBAN_DB_PATH = _resolve_db("kanban.db")
    MEMORY_DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    KANBAN_DB_PATH = os.path.join(WORKSPACE_DIR, "data", "kanban.db")
    MEMORY_DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")
OBSIDIAN_VAULT_DIRS = [
    "/opt/data/obsidian/00_HR_Agenten/Personalakten",
    os.path.expanduser("~/obsidian/00_HR_Agenten/Personalakten"),
    PERSONALAKTEN_DIR
]

# Ereignisse, die eine Aufgabe als "nicht im ersten Anlauf erledigt" ausweisen.
REWORK_EVENTS = ("blocked", "failed", "quality_review_changes_requested", "quality_review_override")
MAX_DURATION_MINUTES = 7 * 24 * 60


def _agent_handles(agent_id: str) -> List[str]:
    """Alle Schreibweisen dieses Agenten samt Altnamen, exakt statt per Teilstring.

    Die fruehere Suche mit ``LIKE %id%`` rechnete fremde Aufgaben mit, sobald
    eine ID in einer anderen steckte.
    """
    from backend.agent_aliases import ALIASES

    names = {agent_id, *(alt for alt, ziel in ALIASES.items() if ziel == agent_id)}
    lowered = {n.strip().lower() for n in names}
    return sorted(lowered | {n.replace("_", "-") for n in lowered} | {n.replace("-", "_") for n in lowered})


def _to_epoch(raw: Any) -> Optional[float]:
    """Kanban speichert Zeiten je nach Schreiber als ISO-Text oder als Unix-Sekunden."""
    if raw is None or raw == "":
        return None
    try:
        return float(raw)
    except (TypeError, ValueError):
        pass
    try:
        return datetime.datetime.fromisoformat(str(raw).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _duration_minutes(task: Dict[str, Any]) -> Optional[float]:
    start, end = _to_epoch(task.get("started_at")), _to_epoch(task.get("completed_at"))
    if start is None or end is None:
        return None
    minutes = (end - start) / 60.0
    return minutes if 0 < minutes < MAX_DURATION_MINUTES else None


class AgentScorecardEngine:
    def __init__(self, kanban_db: str = KANBAN_DB_PATH, memory_db: str = MEMORY_DB_PATH):
        self.kanban_db = kanban_db
        self.memory_db = memory_db

    def _get_kanban_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.kanban_db, timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _get_memory_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.memory_db, timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _load_tasks(self, handles: List[str]) -> Optional[List[Dict[str, Any]]]:
        """Aufgaben des Agenten; ``None``, wenn die Datenbank nicht lesbar ist."""
        marks = ",".join("?" * len(handles))
        try:
            with self._get_kanban_conn() as conn:
                rows = conn.execute(
                    "SELECT id, title, status, priority, created_at, started_at, completed_at, result "
                    f"FROM tasks WHERE LOWER(assignee) IN ({marks}) ORDER BY created_at DESC",
                    handles,
                ).fetchall()
                return [dict(r) for r in rows]
        except Exception as exc:
            print(f"[ScorecardEngine] Error loading tasks: {exc}")
            return None

    def _rework_free_rate(self, done_ids: List[str]) -> Optional[float]:
        """Anteil erledigter Aufgaben, die nie blockiert, gescheitert oder beanstandet waren."""
        if not done_ids:
            return None
        marks = ",".join("?" * len(REWORK_EVENTS))
        try:
            with self._get_kanban_conn() as conn:
                rows = conn.execute(
                    f"SELECT DISTINCT task_id FROM task_events WHERE kind IN ({marks})", REWORK_EVENTS
                ).fetchall()
        except Exception as exc:
            print(f"[ScorecardEngine] Aufgaben-Verlauf nicht ladbar: {exc}")
            return None
        reworked = {str(r["task_id"]) for r in rows}
        clean = sum(1 for tid in done_ids if str(tid) not in reworked)
        return round(clean / len(done_ids) * 100.0, 1)

    def _load_usage(self, handles: List[str]) -> Dict[str, Any]:
        """Abgerechneter Verbrauch aus dem Budget-Buch (gleiche Quelle wie das Tageslimit).

        Der Kanban-Sidecar taugt dafuer nicht: im Bestand (23.12.2026) trug keine
        der 511 Aufgaben Tokens oder Kosten, die Summe war deshalb immer 0.
        """
        leer = {"total_tokens": None, "avg_tokens": None, "total_cost": None, "avg_cost": None,
                "llm_calls": None, "usage_since": None}
        marks = ",".join("?" * len(handles))
        try:
            with self._get_memory_conn() as conn:
                row = conn.execute(
                    "SELECT SUM(tokens_used) AS tok, SUM(cost_eur) AS eur, SUM(dispatch_count) AS calls, "
                    "MIN(usage_date) AS since FROM role_daily_budget_ledger "
                    f"WHERE dispatch_count > 0 AND LOWER(agent_id) IN ({marks})",
                    handles,
                ).fetchone()
        except Exception as exc:
            print(f"[ScorecardEngine] Verbrauch nicht ladbar: {exc}")
            return leer
        calls = int(row["calls"] or 0) if row else 0
        if not calls:
            return leer
        tokens, cost = int(row["tok"] or 0), float(row["eur"] or 0.0)
        return {"total_tokens": tokens, "avg_tokens": round(tokens / calls), "total_cost": round(cost, 4),
                "avg_cost": round(cost / calls, 5), "llm_calls": calls, "usage_since": row["since"]}

    def _load_feedback(self, handles: List[str]) -> tuple[int, Optional[float]]:
        marks = ",".join("?" * len(handles))
        try:
            with self._get_memory_conn() as conn:
                rows = conn.execute(
                    f"SELECT score FROM human_feedback WHERE LOWER(agent_id) IN ({marks})", handles
                ).fetchall()
        except Exception as exc:
            print(f"[ScorecardEngine] Feedback-Statistiken nicht ladbar: {exc}")
            return 0, None
        if not rows:
            return 0, None
        positive = sum(1 for r in rows if r["score"] > 0)
        return len(rows), round(positive / len(rows) * 100.0, 1)

    def _count_learnings(self, handles: List[str]) -> Optional[int]:
        marks = ",".join("?" * len(handles))
        try:
            with self._get_memory_conn() as conn:
                row = conn.execute(
                    f"SELECT COUNT(*) FROM learnings WHERE LOWER(agent_id) IN ({marks})", handles
                ).fetchone()
            return int(row[0])
        except Exception as exc:
            print(f"[ScorecardEngine] Learnings-Count nicht ladbar: {exc}")
            return None

    def get_scorecard(self, agent_id: str) -> Dict[str, Any]:
        """Berechnet die Scorecard nur aus Messwerten. ``None`` heisst: keine Daten."""
        handles = _agent_handles(agent_id)
        loaded = self._load_tasks(handles)
        tasks = loaded or []
        done = [t for t in tasks if t["status"] == "done"]
        durations = [d for d in (_duration_minutes(t) for t in done) if d is not None]

        from backend.kanban_sidecar import load_kanban_meta
        meta_tasks = load_kanban_meta().get("tasks", {})
        review_scores = []
        projects = set()
        for t in tasks:
            tmeta = meta_tasks.get(t["id"], {})
            # Note 0 vergibt nur der gescheiterte Pruef-Lauf, sie ist keine Bewertung.
            score = (tmeta.get("quality_review") or {}).get("score")
            if score:
                review_scores.append(score)
            if tmeta.get("obsidian"):
                projects.add(str(tmeta["obsidian"]).split("/")[0])

        # M-3: ohne Belege keine Quote — Consumer behandeln `None` als "keine Daten".
        success_rate, success_basis = None, None
        if review_scores:
            success_rate, success_basis = round(sum(review_scores) / len(review_scores), 1), "review"
        elif tasks:
            success_rate, success_basis = round(len(done) / len(tasks) * 100.0, 1), "completion"

        feedback_total, feedback_rate = self._load_feedback(handles)

        def count(status: str) -> Optional[int]:
            return None if loaded is None else sum(1 for t in tasks if t["status"] == status)

        return {
            "agent_id": agent_id,
            "data_sufficient": bool(tasks) or feedback_total > 0,
            "total_tasks": None if loaded is None else len(tasks),
            "completed_tasks": count("done"),
            "in_progress_tasks": count("in_progress"),
            "review_tasks": count("review"),
            "success_rate": success_rate,
            "success_basis": success_basis,
            "avg_duration_minutes": round(sum(durations) / len(durations), 1) if durations else None,
            **self._load_usage(handles),
            "feedback_rate": feedback_rate,
            "feedback_count": feedback_total,
            "autonomy_rate": self._rework_free_rate([t["id"] for t in done]),
            "learnings_count": self._count_learnings(handles),
            "projects": sorted(projects),
            "recent_tasks": [
                {
                    "id": t["id"],
                    "title": t["title"],
                    "status": t["status"],
                    "completed_at": t.get("completed_at") or t.get("created_at"),
                }
                for t in tasks[:5]
            ],
            "operator_notes": self.get_operator_notes(agent_id),
        }

    def get_operator_notes(self, agent_id: str) -> str:
        """Liest bestehende Operator-Notizen aus DB oder der Obsidian-Personalakte."""
        try:
            with self._get_memory_conn() as conn:
                conn.execute("CREATE TABLE IF NOT EXISTS kv_store (key TEXT PRIMARY KEY, value TEXT);")
                row = conn.execute("SELECT value FROM kv_store WHERE key = ?", (f"operator_notes_{agent_id}",)).fetchone()
                if row and row["value"]:
                    return row["value"]
        except Exception as exc:
            print(f"[ScorecardEngine] Operator-Notes nicht aus kv_store ladbar: {exc}")

        # Fallback: Aus Obsidian-Datei parsen
        for vdir in OBSIDIAN_VAULT_DIRS:
            file_path = os.path.join(vdir, f"{agent_id}.md")
            if os.path.exists(file_path):
                try:
                    with open(file_path, "r", encoding="utf-8") as f:
                        text = f.read()
                        if "## Operator-Beurteilung" in text:
                            parts = text.split("## Operator-Beurteilung")[1].split("##")[0]
                            return parts.strip().lstrip("& Arbeitsanweisungen").strip()
                except Exception as exc:
                    print(f"[ScorecardEngine] Obsidian-Fallback '{file_path}' nicht lesbar: {exc}")

        return ""

    def save_operator_notes(self, agent_id: str, notes: str) -> bool:
        """Speichert Notizen persistent in kv_store und synchronisiert die Obsidian-Personalakte."""
        clean_notes = notes.strip()
        try:
            with self._get_memory_conn() as conn:
                conn.execute("CREATE TABLE IF NOT EXISTS kv_store (key TEXT PRIMARY KEY, value TEXT);")
                conn.execute("""
                    INSERT INTO kv_store (key, value) VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """, (f"operator_notes_{agent_id}", clean_notes))
                conn.commit()
        except Exception as e:
            print(f"[ScorecardEngine] Error saving notes to kv_store: {e}")

        # In Obsidian Personalakte eintragen / updaten
        for vdir in OBSIDIAN_VAULT_DIRS:
            if os.path.exists(os.path.dirname(vdir)):
                os.makedirs(vdir, exist_ok=True)
                file_path = os.path.join(vdir, f"{agent_id}.md")
                try:
                    content = ""
                    if os.path.exists(file_path):
                        with open(file_path, "r", encoding="utf-8") as f:
                            content = f.read()

                    header_marker = "## Operator-Beurteilung & Arbeitsanweisungen"
                    notes_block = f"\n\n{header_marker}\n{clean_notes}\n"

                    if header_marker in content:
                        # Alten Block ersetzen
                        before = content.split(header_marker)[0].rstrip()
                        after_parts = content.split(header_marker)[1].split("\n## ")
                        after = ("\n## " + "\n## ".join(after_parts[1:])) if len(after_parts) > 1 else ""
                        new_content = before + notes_block + after
                    else:
                        new_content = (content.rstrip() + notes_block).lstrip()

                    with open(file_path, "w", encoding="utf-8") as f:
                        f.write(new_content)
                except Exception as e:
                    print(f"[ScorecardEngine] Error syncing to Obsidian file {file_path}: {e}")

        return True

agent_scorecard_engine = AgentScorecardEngine()
