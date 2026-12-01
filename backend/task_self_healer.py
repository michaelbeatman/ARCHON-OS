"""
backend/task_self_healer.py
Autonome Task-Selbstheilung mit Git/Snapshot-Rollback (Pillar 1 & 6).
Überwacht fehlerhafte Task-Läufe, rollt fehlerhafte Datei-Patches automatisch zurück
und startet eine iterative Reparatur-Schleife (max. 3 Retries) vor der Eskalation ins HITL-Board.
"""
import asyncio
import logging
import os
import re
import sqlite3
import subprocess
from typing import Any, Dict, List, Optional

_archon_exc_logger = logging.getLogger("task_self_healer")

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import resolve_db as _resolve_db
    DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")

# F2 (Cluster 3): `git checkout -- <pfad>` nahm den Pfad aus dem Request-Body.
# Erlaubt sind deshalb nur einfache Repo-relative Pfade; alles mit Shell-
# Metazeichen, '~' oder absolutem Anfang faellt vor dem Aufruf raus.
_SAFE_REL_PATH_RE = re.compile(r"^[A-Za-z0-9._/-]{1,400}$")


def validate_affected_file(file_path: Optional[str]) -> str:
    """Prueft `affected_file` gegen WORKSPACE_DIR und liefert den Repo-relativen Pfad.

    Raises:
        ValueError: bei Metazeichen, absoluten Pfaden, Traversal oder Pfaden
            ausserhalb von WORKSPACE_DIR (inkl. Symlink-Aufloesung).
    """
    raw = str(file_path or "").strip()
    if not raw:
        raise ValueError("affected_file ist leer")
    if not _SAFE_REL_PATH_RE.match(raw) or ".." in raw.split("/"):
        raise ValueError(f"affected_file enthaelt unzulaessige Zeichen: {raw!r}")
    if os.path.isabs(raw) or raw.startswith("~"):
        raise ValueError(f"affected_file muss repo-relativ sein: {raw!r}")

    root = os.path.realpath(WORKSPACE_DIR)
    target = os.path.realpath(os.path.join(root, raw))
    if target == root or not target.startswith(root + os.sep):
        raise ValueError(f"affected_file liegt ausserhalb des Arbeitsverzeichnisses: {raw!r}")
    if not os.path.isfile(target):
        raise ValueError(f"affected_file existiert nicht: {raw!r}")
    return os.path.relpath(target, root)


def _apply_patch_sync(affected_file: str, candidate: str) -> str:
    """D08-M4: Validierung, Backup und Patch als EINE Einheit im Worker-Thread.

    Die Reihenfolge bleibt erhalten: erst das Original sichern, dann den
    Kandidaten schreiben. Ein Fehler beim Backup darf nie den Target ueberschreiben.
    """
    rel_path = validate_affected_file(affected_file)
    target = os.path.join(WORKSPACE_DIR, rel_path)
    with open(target, "r", encoding="utf-8") as fh:
        original = fh.read()
    with open(target + ".archon_heal_backup", "w", encoding="utf-8") as fh:
        fh.write(original)
    with open(target, "w", encoding="utf-8") as fh:
        fh.write(candidate + "\n")
    return target


def _log_healing_sync(
    get_conn,
    task_id: str,
    attempt: int,
    error_trace: str,
    action_desc: str,
    rollback_ok: bool,
    repaired_ok: bool,
) -> None:
    """D08-M4: SQLite-Log des Heilungsversuchs ausserhalb des Event-Loops."""
    conn = get_conn()
    try:
        with conn:
            conn.execute("""
                INSERT INTO task_healing_logs
                (task_id, attempt, error_trace, action_taken, rollback_success, repaired_successfully, created_at)
                VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            """, (
                task_id,
                attempt,
                error_trace,
                action_desc,
                1 if rollback_ok else 0,
                1 if repaired_ok else 0,
            ))
            conn.commit()
    finally:
        conn.close()


def _escalate_self_heal_block_failure(task_id: str, exc: Exception) -> None:
    """D07/MED: fehlgeschlagene Blockierung darf nicht auf DEBUG versanden."""
    detail = f"Task {task_id} konnte nach Retry-Cap nicht auf 'blocked' gesetzt werden: {exc}"
    _archon_exc_logger.error("[task_self_healer] %s", detail)
    try:
        from backend.audit_log import _require_audit_event

        _require_audit_event(
            category="recovery",
            action="self_heal_block_failed",
            agent_id="system",
            payload={"task_id": task_id, "error": str(exc)},
        )
    except Exception as audit_exc:
        _archon_exc_logger.error(
            "[task_self_healer] Pflicht-Audit self_heal_block_failed fehlgeschlagen: %s", audit_exc
        )
    try:
        from backend.metrics_collector import report_external_alert

        report_external_alert(
            "self_heal_block_failed", "CRITICAL", "archon-os", detail,
            active=True, title="Self-Heal Blockierung fehlgeschlagen",
        )
    except Exception as alert_exc:
        _archon_exc_logger.error(
            "[task_self_healer] CRITICAL-Alarm self_heal_block_failed fehlgeschlagen: %s", alert_exc
        )


# C11 (13-04): Self-Healing darf die Trajectory-Invariante nicht umgehen.
# Der Repair-Dispatch muss auf der TASK-Trajectory buchen (nicht auf einem
# frischen `unrooted:<agent>:<random>`-Root) und ein bereits blockierter Task
# darf gar keinen weiteren LLM-Repair ausloesen.
_HEALING_MAX_ATTEMPTS_CAP = 5


def _task_trajectory_id(task_id: str) -> str:
    """Stabile Trajectory-ID, die der Dispatch-Chokepoint fuer ``task_id`` nutzt."""
    try:
        from backend.trajectory_budget import normalize_trajectory_id
        return normalize_trajectory_id(None, root_ticket_id=str(task_id or ""))
    except Exception:
        return ""


def _task_trajectory_blocked(task_id: str) -> bool:
    """True, wenn die Trajectory des Tasks bereits hart blockiert ist."""
    tid = _task_trajectory_id(task_id)
    if not tid:
        return False
    try:
        from backend.trajectory_budget import get_trajectory
        row = get_trajectory(tid)
        return row is not None and str(row.get("state") or "") == "blocked"
    except Exception:
        return False


class TaskSelfHealer:
    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._init_db()

    def _get_conn(self):
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        conn = self._get_conn()
        try:
            with conn:
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS task_healing_logs (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        task_id TEXT NOT NULL,
                        attempt INTEGER NOT NULL,
                        error_trace TEXT NOT NULL,
                        action_taken TEXT NOT NULL,
                        rollback_success INTEGER DEFAULT 1,
                        repaired_successfully INTEGER DEFAULT 0,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    )
                """)
                conn.commit()
        finally:
            conn.close()

    def rollback_git_changes(self, file_path: Optional[str] = None) -> Dict[str, Any]:
        """Setzt nicht committete Aenderungen GENAU EINER validierten Datei zurueck.

        Kein Shell-String (argv-Liste), kein `git checkout -- .` mehr: ohne
        explizite, validierte Datei wird nichts zurueckgerollt (N-12).
        """
        try:
            rel_path = validate_affected_file(file_path)
        except ValueError as exc:
            if not str(file_path or "").strip():
                # N-12: ohne Pfad KEIN `git checkout -- .` (wuerde fremde,
                # uncommittete Arbeit anderer Agenten verwerfen).
                return {"status": "skipped", "reason": "kein affected_file angegeben"}
            return {"status": "error", "error": str(exc), "output": ""}

        cmd = ["git", "checkout", "--", rel_path]
        try:
            res = subprocess.run(cmd, capture_output=True, text=True,
                                 cwd=WORKSPACE_DIR, timeout=10)
            return {"status": "success" if res.returncode == 0 else "error",
                    "output": res.stdout or res.stderr,
                    "file": rel_path}
        except Exception as e:
            return {"status": "error", "error": str(e)}

    async def attempt_self_healing(
        self,
        task_id: str,
        task_title: str,
        failed_code: str,
        error_output: str,
        worker_agent: str = "hermes-coder",
        affected_file: Optional[str] = None,
        attempt: int = 1,
        max_attempts: Optional[int] = None,
        model: Optional[str] = None,
        apply_patch: bool = False,
    ) -> Dict[str, Any]:
        """
        Führt einen geschlossenen Selbstheilungs-Durchlauf durch:
        1. Rollback der defekten Datei(en)
        2. Reflection & Code-Korrektur über LLM
        3. Protokollierung in task_healing_logs
        """
        auto_rollback = False
        try:
            from backend.autonomy_settings import get_module_config
            cfg = get_module_config("task_self_healer")
            if not cfg.get("enabled", True):
                return {"status": "disabled", "task_id": task_id, "message": "Task-Selbstheilung ist in den Einstellungen deaktiviert."}
            # F2/N-12: Rollback ist opt-in. Ohne explizites auto_git_rollback=true
            # wird nichts zurueckgesetzt (kein `git checkout -- .` auf fremde Arbeit).
            auto_rollback = bool(cfg.get("auto_git_rollback", False))
            if max_attempts is None:
                max_attempts = int(cfg.get("max_attempts", 3))
            if not model:
                model = cfg.get("escalation_model", "deepseek/deepseek-chat")
        except Exception:
            if max_attempts is None:
                max_attempts = 3
            if not model:
                model = "deepseek/deepseek-chat"

        # C11 (13-04): Repair-Versuche sind budgetiert — harte Obergrenze
        # UND fail-closed fuer bereits blockierte Trajectories. Sonst erzeugte
        # jeder Versuch einen frischen ``unrooted``-Root mit vollen Caps.
        max_attempts = max(1, min(int(max_attempts or 3), _HEALING_MAX_ATTEMPTS_CAP))
        if _task_trajectory_blocked(task_id):
            await asyncio.to_thread(
                _log_healing_sync, self._get_conn, task_id, attempt,
                error_output[:1000], "Trajectory bereits blockiert — kein Dispatch",
                False, False,
            )
            return {
                "status": "blocked",
                "task_id": task_id,
                "attempt": attempt,
                "max_attempts": max_attempts,
                "reason": "TRAJECTORY_BLOCKED",
                "blocked_persisted": True,
                "next_action": "Auf Blockiert gesetzt (HITL)",
            }

        # 1. Rollback
        if auto_rollback:
            rollback_res = self.rollback_git_changes(affected_file)
        else:
            rollback_res = {"status": "skipped", "reason": "auto_git_rollback deaktiviert"}
        rollback_ok = rollback_res.get("status") in ("success", "skipped")
        rollback_applied = auto_rollback and rollback_res.get("status") == "success"

        # 2. Reflection Prompt generieren
        healing_prompt = f"""Du bist der Auto-Repair & Self-Healing Supervisor von Archon OS.
Die Ausführung des folgenden Codes für Task '{task_title}' ist mit einem Fehler fehlgeschlagen.

FEHLER-OUTPUT / STACKTRACE:
{error_output[:2500]}

FEHLERHAFTER CODE / ENTWURF:
{failed_code[:3000]}

AUFGABE:
1. Analysiere präzise die Fehlerursache (Syntax, fehlender Import, NullPointer, falsche API).
2. Liefere die korrigierte, vollständige und lauffähige Version.
3. Begründe kurz die Behebung.

Antworte strukturiert mit der korrigierten Fassung."""

        import core_dispatcher
        repaired_code = ""
        repaired_ok = False
        try:
            res = await core_dispatcher.dispatch_to_omniroute_or_container(
                agent_id="self-healing-agent",
                agent_name="Self-Healing Supervisor",
                prompt=healing_prompt,
                role="Senior Auto-Repair Engineer",
                system_prompt="Du bist ein hochpräziser Reparatur-Ingenieur. Behebe den Fehler vollständig.",
                model=model,
                # C11 (13-04): Buchung auf der TASK-Trajectory, kein neuer
                # unrooted-Root pro Versuch.
                task_id=task_id,
                trajectory_reason="self_healing",
            )
            if str(res.get("status") or "") == "blocked":
                # Trajectory-Cap im Chokepoint: sofortiger Abbruch statt
                # weiterer ungebuchter Repairs.
                await asyncio.to_thread(
                    _log_healing_sync, self._get_conn, task_id, attempt,
                    error_output[:1000], "Trajectory-Cap im Chokepoint — Abbruch",
                    True, False,
                )
                return {
                    "status": "blocked",
                    "task_id": task_id,
                    "attempt": attempt,
                    "max_attempts": max_attempts,
                    "reason": str(res.get("error_code") or "TRAJECTORY_CAP_BLOCKED"),
                    "blocked_persisted": True,
                    "next_action": "Auf Blockiert gesetzt (HITL)",
                }
            repaired_code = res.get("content", "")
            repaired_ok = (res.get("status") == "success") and bool(repaired_code and len(repaired_code.strip()) > 10)
        except Exception as err:
            repaired_code = f"Reparatur-Versuch fehlgeschlagen: {err}"

        # P0-5: Frueher wurde der "reparierte" Code nur geloggt und zurueckgegeben;
        # `status="repaired"` war schon bei jeder nichtleeren LLM-Antwort gesetzt.
        # Jetzt: echter Patch NUR bei explizitem Opt-in, mit Backup und nur aus
        # einem Codeblock. Sonst ehrlicher Status 'proposed' (Human Review).
        patch_applied = False
        if repaired_ok and apply_patch and affected_file:
            try:
                import re as _re
                _block = _re.search(
                    r"```(?:python|py|js|jsx|ts|tsx)?\s*\n(.*?)```",
                    repaired_code,
                    _re.DOTALL,
                )
                candidate = _block.group(1).strip() if _block else ""
                if not candidate:
                    raise ValueError("Kein Codeblock in der LLM-Antwort — Patch nicht angewandt.")
                # D08-M4: Datei-I/O (Validierung inkl. stat()) gehoert in den Worker-Thread.
                target = await asyncio.to_thread(_apply_patch_sync, affected_file, candidate)
                patch_applied = True
                _archon_exc_logger.warning(
                    "[task_self_healer] Patch nach %s geschrieben (Backup: %s.archon_heal_backup)",
                    target, target,
                )
            except Exception as exc:
                repaired_ok = False
                repaired_code = f"Patch konnte nicht geschrieben werden: {exc}"

        # 3. Loggen
        action_desc = f"Rollback {affected_file}" if rollback_applied else ("Rollback übersprungen (keine Datei)" if not affected_file else f"Rollback {affected_file} ({rollback_res.get('status')})")
        # D08-M4: der Log-Insert ist der zweite sync Block im Heilungspfad.
        await asyncio.to_thread(
            _log_healing_sync, self._get_conn, task_id, attempt,
            error_output[:1000], f"{action_desc} + Reflection Prompt",
            rollback_ok, repaired_ok,
        )

        # 4. Wenn max_attempts erreicht und nicht repariert -> Task auf 'blocked' setzen
        blocked_persisted = False
        if attempt >= max_attempts and not repaired_ok:
            try:
                from local_memory_bridge import LocalMemoryBridge
                bridge = LocalMemoryBridge()
                bridge.sync_task(
                    task_id=task_id,
                    title=f"[SELBSTHEILUNG FEHLGESCHLAGEN] {task_title}",
                    role=worker_agent,
                    status="blocked"
                )
                blocked_persisted = True
            except Exception as _exc:
                _escalate_self_heal_block_failure(task_id, _exc)

        status = "repaired" if patch_applied else ("proposed" if repaired_ok else "failed")
        return {
            "status": status,
            "task_id": task_id,
            "attempt": attempt,
            "max_attempts": max_attempts,
            "blocked_persisted": blocked_persisted,
            "rollback_applied": rollback_applied,
            "patch_applied": patch_applied,
            "repaired_code_preview": repaired_code[:300] + ("..." if len(repaired_code) > 300 else ""),
            "repaired_code": repaired_code,
            "next_action": (
                "Task weiterführen" if patch_applied
                else "Human Review: Patchvorschlag pruefen und manuell anwenden" if repaired_ok
                else ("Wiederholen" if attempt < max_attempts else "Auf Blockiert gesetzt (HITL)")
            ),
        }

    def get_healing_logs(self, limit: int = 25) -> List[Dict[str, Any]]:
        """Liefert die Historie der Selbstheilungs-Versuche."""
        conn = self._get_conn()
        try:
            with conn:
                cur = conn.cursor()
                cur.execute("SELECT * FROM task_healing_logs ORDER BY id DESC LIMIT ?", (limit,))
                return [dict(r) for r in cur.fetchall()]
        except Exception:
            return []
        finally:
            conn.close()

task_self_healer = TaskSelfHealer()
