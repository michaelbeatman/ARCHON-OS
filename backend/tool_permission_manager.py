"""
backend/tool_permission_manager.py
Human-in-the-Loop Berechtigungsverwaltung für autonome Tool-Installationen durch Robert.
Wenn Robert oder ein Subagent ein fehlendes Tool/Paket benötigt:
1. Robert erstellt ein Installations-Gesuch (Status: pending_permission).
2. Der Benutzer erhält eine Benachrichtigung und kann genehmigen oder ablehnen.
3. Erst nach ausdrücklicher Genehmigung führt Robert die Installation im System aus.
"""

import os
import sys
import json
import logging
import secrets
import sqlite3
import datetime
import subprocess
import threading
from typing import Dict, Any, List, Optional

logger = logging.getLogger("archon.tool_permission_manager")

# Art der Freigabe im vorhandenen Rechte-Gate (Freigabe-Seite, Pop-up, Telegram).
GATE_KIND_INSTALL = "paket_installation"

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import resolve_db as _resolve_db
    DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")

_ALLOWED_INSTALL_BINS = frozenset({
    "pip", "pip3", "uv", "npm", "npx", "yarn", "pnpm", "apt-get",
    "python", "python3", os.path.basename(sys.executable).lower(), "git",
})

# Block 1A (Supply-Chain-Schutz): niemals blinde Auto-Confirm-Flags oder Shell-Pipes zulassen.
_FORBIDDEN_INSTALL_FLAGS = frozenset({
    "-y", "--yes", "--assume-yes", "--force", "-f", "--no-confirm", "--noconfirm",
})
_FORBIDDEN_SHELL_TOKENS = ("|", "&&", "||", ";", "$(", "`", "\n", "\r")


def _validate_install_command(cmd_args: Any) -> List[str]:
    """Erlaubt ausschließlich definierte Paketmanager-/Build-Binaries ohne Inline-Code,
    Shell-Metazeichen oder blinde Auto-Confirm-Flags (-y / --yes / --force)."""
    if not isinstance(cmd_args, (list, tuple)) or not cmd_args:
        raise ValueError("Ungültiger Installationsbefehl (leer)")
    args = [str(a) for a in cmd_args]
    binary = os.path.basename(args[0]).lower()
    if binary not in _ALLOWED_INSTALL_BINS:
        raise ValueError(f"Sicherheits-Block: Binary '{binary}' ist für autonome Installationen nicht freigegeben.")
    if binary.startswith("python") and any(a in ("-c", "--command") or a.startswith("-c") for a in args[1:]):
        raise ValueError("Sicherheits-Block: Inline-Python-Ausführung (-c) ist über tool_permissions gesperrt.")
    for arg in args[1:]:
        low = arg.strip().lower()
        if low in _FORBIDDEN_INSTALL_FLAGS:
            raise ValueError(f"Sicherheits-Block: Blindes Auto-Confirm-/Force-Flag '{arg}' ist nicht erlaubt (HITL-Pflicht).")
        if any(tok in arg for tok in _FORBIDDEN_SHELL_TOKENS):
            raise ValueError(f"Sicherheits-Block: Shell-Metazeichen in Installationsargument '{arg}' sind gesperrt.")
    return args

class ToolPermissionManager:
    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._init_db()

    def _get_conn(self):
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        with self._get_conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS tool_permissions (
                    id TEXT PRIMARY KEY,
                    tool_name TEXT NOT NULL,
                    tool_type TEXT NOT NULL,
                    reason TEXT,
                    command_to_run TEXT,
                    requested_by TEXT DEFAULT 'Robert (Lead Orchestrator)',
                    status TEXT DEFAULT 'pending_permission',
                    log_output TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    resolved_at TIMESTAMP
                )
            """)
            conn.commit()

    def propose_tool_installation(self, tool_name: str, tool_type: str = "pip", reason: str = "", command: Optional[str] = None, requested_by: str = "Robert (Lead Orchestrator)") -> Dict[str, Any]:
        """Robert reicht einen Antrag zur Installation eines neuen Tools ein."""
        req_id = f"tool-perm-{datetime.datetime.now().strftime('%m%d%H%M%S')}-{secrets.token_hex(2)}"
        if not command:
            if tool_type == "pip":
                command = f"{sys.executable} -m pip install {tool_name}"
            elif tool_type == "npm":
                command = f"npm install -g {tool_name}"
            else:
                command = f"# Manueller Installationsbefehl fuer {tool_name}"
        elif not command.strip().startswith("#"):
            # Block 1A: Supply-Chain-Prüfung bereits bei Einreichung (Fail-Closed Intake)
            import shlex
            _validate_install_command(shlex.split(command))

        with self._get_conn() as conn:
            offen = conn.execute(
                "SELECT id FROM tool_permissions WHERE status = 'pending_permission' AND command_to_run = ?",
                (command,),
            ).fetchone()
            if offen:
                # Agenten versuchen es oft mehrfach: ein Antrag, eine Freigabe.
                return {
                    "status": "pending_permission",
                    "permission_id": offen["id"],
                    "tool_name": tool_name,
                    "tool_type": tool_type,
                    "command": command,
                    "message": f"Die Installation von '{tool_name}' wartet bereits auf Freigabe.",
                }
            conn.execute("""
                INSERT INTO tool_permissions (id, tool_name, tool_type, reason, command_to_run, requested_by, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'pending_permission', CURRENT_TIMESTAMP)
            """, (req_id, tool_name, tool_type, reason, command, requested_by))
            conn.commit()

        return {
            "status": "pending_permission",
            "permission_id": req_id,
            "tool_name": tool_name,
            "tool_type": tool_type,
            "command": command,
            "message": f"Robert hat die Installation von '{tool_name}' beantragt. Benutzer-Genehmigung ausstehend."
        }

    def list_proposals(self, status: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._get_conn() as conn:
            cur = conn.cursor()
            if status:
                cur.execute("SELECT * FROM tool_permissions WHERE status = ? ORDER BY created_at DESC", (status,))
            else:
                cur.execute("SELECT * FROM tool_permissions ORDER BY created_at DESC")
            return [dict(r) for r in cur.fetchall()]

    def resolve_proposal(self, permission_id: str, action: str = "grant") -> Dict[str, Any]:
        """Benutzer genehmigt ('grant') oder verweigert ('reject') die Installation."""
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM tool_permissions WHERE id = ?", (permission_id,))
            row = cur.fetchone()
            if not row:
                return {"status": "error", "message": f"Antrag {permission_id} nicht gefunden."}

            item = dict(row)
            if item.get("status") != "pending_permission":
                return {
                    "status": "error",
                    "permission_id": permission_id,
                    "message": f"Antrag {permission_id} ist bereits abgeschlossen (Status: {item.get('status')}).",
                }
            if action.lower() != "grant":
                conn.execute("""
                    UPDATE tool_permissions
                    SET status = 'rejected', resolved_at = CURRENT_TIMESTAMP, log_output = 'Vom Benutzer abgelehnt.'
                    WHERE id = ?
                """, (permission_id,))
                conn.commit()
                return {"status": "rejected", "permission_id": permission_id, "tool_name": item["tool_name"]}

            # Benutzer hat genehmigt -> Robert führt die Installation nun autonom aus!
            cmd = item.get("command_to_run")
            now_iso = datetime.datetime.now().isoformat()
            try:
                import shlex
                raw_args = shlex.split(cmd) if isinstance(cmd, str) else cmd
                cmd_args = _validate_install_command(raw_args)
                proc = subprocess.run(cmd_args, shell=False, capture_output=True, text=True, timeout=120)
                output = f"STDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
                final_status = "installed" if proc.returncode == 0 else "failed"
            except Exception as exc:
                output = f"Execution Exception: {str(exc)}"
                final_status = "failed"

            conn.execute("""
                UPDATE tool_permissions
                SET status = ?, resolved_at = CURRENT_TIMESTAMP, log_output = ?
                WHERE id = ?
            """, (final_status, output, permission_id))
            conn.commit()

            return {
                "status": final_status,
                "permission_id": permission_id,
                "tool_name": item["tool_name"],
                "log": output[:600]
            }


def request_owner_approval(proposal: Dict[str, Any], requested_by: str) -> str:
    """Legt den Antrag in die vorhandene Freigabe (Seite, Pop-up, Telegram).

    Liefert die Gate-ID oder "". Schlaegt das fehl, bleibt die Installation gesperrt.
    """
    permission_id = proposal.get("permission_id")
    if proposal.get("status") != "pending_permission":
        return ""
    try:
        from archon.core.permissions import create_permission_gate, load_permission_gates

        for gate in load_permission_gates().get("gates") or []:
            if gate.get("status") == "pending" and (gate.get("payload") or {}).get("permission_id") == permission_id:
                return str(gate.get("id") or "")
        gate = create_permission_gate(
            GATE_KIND_INSTALL,
            f"Paket '{proposal.get('tool_name')}' installieren: {proposal.get('command')}",
            requested_by,
            {"permission_id": permission_id},
        )
        return str(gate.get("id") or "")
    except Exception as exc:
        logger.error("[ToolPermission] Freigabe fuer %s nicht anlegbar: %s", permission_id, exc)
        return ""


def start_approved_installation(permission_id: str) -> threading.Thread:
    """Installiert im Hintergrund (bis 120 s) und meldet das Ergebnis per Telegram."""

    def _run() -> None:
        result = ToolPermissionManager().resolve_proposal(permission_id, action="grant")
        status = result.get("status")
        logger.info("[ToolPermission] %s: %s", permission_id, status)
        try:
            from telegram_notify import send_telegram_message

            zeichen = "✅" if status == "installed" else "❌"
            text = result.get("log") or result.get("message") or ""
            send_telegram_message(f"{zeichen} Installation {result.get('tool_name') or permission_id}: {status}\n{text[:400]}")
        except Exception as exc:
            logger.warning("[ToolPermission] Ergebnis-Meldung fehlgeschlagen: %s", exc)

    thread = threading.Thread(target=_run, name=f"install-{permission_id}", daemon=True)
    thread.start()
    return thread


tool_permission_manager = ToolPermissionManager()
