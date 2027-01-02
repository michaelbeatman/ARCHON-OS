"""
scripts/archon_mcp_server.py
Offizieller Model Context Protocol (MCP) Server für Archon OS 2026.
Ermöglicht Claude Desktop, Cursor, Antigravity, Hermes und externen Agenten
den Zugriff auf Archon OS.

``--stdio`` und ``--call`` sind eine Brücke zum laufenden Archon (``POST /mcp``). Sie führen
selbst nichts aus: Anmeldung, Rechte, Freigaben und Protokoll liegen an genau einer Stelle,
dem Gateway in ``backend/mcp_gateway.py``. Nötig sind zwei Umgebungsvariablen:

    ARCHON_MCP_API_KEY   API-Key aus Archon (archon_live_...)
    ARCHON_MCP_URL       Standard: http://127.0.0.1:8501/mcp

Nur Standardbibliothek: Die Datei wird unverändert ins PyPI-Paket kopiert.
"""

import base64
import datetime
import json
import os
import sqlite3
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Mapping, Optional

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _resolve_kanban_db() -> str:
    """Datenbank des Boards; ohne Archon-Quellen (PyPI-Paket) die bekannten Ablageorte."""
    try:
        from backend.operations_api import _get_active_kanban_db_path

        return str(_get_active_kanban_db_path())
    except ImportError:
        pass
    candidates = [
        "/opt/data/kanban.db",
        os.path.join(WORKSPACE_DIR, "data", "kanban.db"),
        os.path.expanduser("~/.hermes/kanban.db")
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    fallback = os.path.join(WORKSPACE_DIR, "data", "kanban.db")
    try:
        os.makedirs(os.path.dirname(fallback), exist_ok=True)
    except Exception:
        pass
    return fallback


def _resolve_inbox_dir() -> str:
    candidates = [
        "/opt/data/inbox",
        os.path.join(WORKSPACE_DIR, "data", "inbox"),
        os.path.join(WORKSPACE_DIR, "agent_workspace", "inbox")
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    fallback = os.path.join(WORKSPACE_DIR, "data", "inbox")
    try:
        os.makedirs(fallback, exist_ok=True)
    except Exception:
        pass
    return fallback


def human_gate_reason(task_id: str, task: Mapping[str, Any]) -> str:
    """Grund, warum nur ein Mensch diese Aufgabe bewegen darf; leer, wenn keiner vorliegt.

    Wie der Decision-Guard in ``operations_kanban_crud``: Unlesbare Metadaten sperren.
    """
    if str(task.get("block_kind") or "") == "approval" or task.get("status") == "awaiting_approval":
        return "Diese Aufgabe wartet auf eine Freigabe. Die kann nur ein Mensch in Archon erteilen."
    try:
        from backend.kanban_sidecar import load_kanban_meta

        meta = (load_kanban_meta().get("tasks") or {}).get(task_id) or {}
    except Exception as exc:
        return f"Ob die Aufgabe auf eine Entscheidung wartet, ist nicht prüfbar: {exc}"
    if meta.get("decision") is not None:
        return "Diese Aufgabe ist eine Entscheidung für einen Menschen und wird nur in Archon entschieden."
    return ""


class ArchonMcpServer:
    """Implementiert die Kern-Funktionalitäten der Archon OS MCP-Tools."""

    def __init__(self):
        self.server_name = "archon-agentic-os"
        self.server_version = "2026.1.1"
        self.protocol_version = "2024-11-05"

    def get_tool_definitions(self) -> List[Dict[str, Any]]:
        """Gibt alle registrierten MCP-Werkzeuge und deren JSON-Schemas zurück."""
        return [
            {
                "name": "archon__create_task",
                "description": "Erstellt eine neue Aufgabe im Kanban-Board von Archon OS. Startet sie nicht, dafür gibt es archon__start_task.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string", "description": "Titel der Aufgabe"},
                        "body": {"type": "string", "description": "Detaillierte Beschreibung oder Akzeptanzkriterien"},
                        "assignee": {"type": "string", "description": "Agenten-ID aus archon__list_agents"},
                        "priority": {"type": "integer", "description": "Priorität (1=Niedrig, 2=Mittel, 3=Hoch, 4=Kritisch)", "default": 2}
                    },
                    "required": ["title"]
                }
            },
            {
                "name": "archon__list_tasks",
                "description": "Liest Aufgaben aus dem Archon Operations Kanban Board mit Filterung nach Status.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "status": {"type": "string", "enum": ["all", "triage", "todo", "ready", "in_progress", "review", "done", "blocked", "scheduled", "failed"], "default": "all"},
                        "limit": {"type": "integer", "description": "Maximale Anzahl zurückzugebender Aufgaben", "default": 20}
                    }
                }
            },
            {
                "name": "archon__update_task_status",
                "description": "Aktualisiert den Status einer bestehenden Aufgabe im Kanban Board.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "task_id": {"type": "string", "description": "Die ID der Aufgabe (z. B. 't-123456')"},
                        "status": {"type": "string", "enum": ["ready", "in_progress", "review", "done", "blocked"]}
                    },
                    "required": ["task_id", "status"]
                }
            },
            {
                "name": "archon__search_crm_contacts",
                "description": "Durchsucht die CRM-Kontaktdatenbank in PocketBase nach Name, Firma oder E-Mail.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string", "description": "Suchbegriff (Name, Unternehmen, E-Mail)"},
                        "limit": {"type": "integer", "description": "Maximalanzahl der Kontakte", "default": 10}
                    },
                    "required": ["query"]
                }
            },
            {
                "name": "archon__get_inbox_messages",
                "description": "Liest ungelesene oder aktuelle Nachrichten aus dem Archon Triage-Postfach (E-Mails, Telegram, System).",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "category": {"type": "string", "enum": ["all", "emails", "telegram", "internal"], "default": "all"},
                        "limit": {"type": "integer", "default": 10}
                    }
                }
            },
            {
                "name": "archon__trigger_boardroom_debate",
                "description": "Startet eine strukturierte Debatte im AI Boardroom (Executive Council) zu einer strategischen Fragestellung.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "topic": {"type": "string", "description": "Die zu untersuchende Fragestellung oder Entscheidungsvorlage"},
                        "framework": {
                            "type": "string",
                            "enum": ["Steffi Kieffer Boardroom", "CLEAR-Model", "Six Thinking Hats", "Red-Teaming"],
                            "default": "Steffi Kieffer Boardroom",
                        },
                        "budget": {"type": "string", "enum": ["free", "cheap", "balanced", "premium"], "default": "balanced"}
                    },
                    "required": ["topic"]
                }
            },
            {
                "name": "archon__get_system_metrics",
                "description": "Liefert Echtzeit-Metriken über Queue-Tiefe, LLM-Kosten, Fehlerraten und Systemzustand.",
                "inputSchema": {
                    "type": "object",
                    "properties": {}
                }
            },
            {
                "name": "archon__list_workflow_node_plugins",
                "description": "Listet alle verfügbaren Workflow-Bausteine (Standard-Nodes + installierte Media/3rd-Party-Plugins inkl. params_schema), damit der Orchestrator gültige Workflows bauen kann.",
                "inputSchema": {
                    "type": "object",
                    "properties": {}
                }
            },
            {
                "name": "archon__create_workflow_template",
                "description": "Erstellt und speichert ein neues Workflow-DAG-Template im Workflow-Studio (und startet es optional direkt via auto_run=true).",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "description": "Optionale eindeutige Template-ID"},
                        "title": {"type": "string", "description": "Name des Workflows"},
                        "category": {"type": "string", "default": "Eigene Workflows"},
                        "description": {"type": "string", "default": ""},
                        "nodes": {"type": "array", "description": "Liste der Workflow-Knoten (id, title, type, agent_id, prompt, depends_on, plugin_params)"},
                        "edges": {"type": "array", "description": "Optionale Kanten-Definitionen ({from, to, condition, data_mode})"},
                        "inputs": {"type": "array", "description": "Optionale Eingabe-Parameter"},
                        "auto_run": {"type": "boolean", "default": False, "description": "Wenn true, wird der Workflow direkt gestartet"},
                        "run_inputs": {"type": "object", "description": "Optionale Laufzeit-Inputs bei auto_run=true"}
                    },
                    "required": ["title", "nodes"]
                }
            },
            {
                "name": "archon__run_workflow_template",
                "description": "Startet ein gespeichertes Workflow-Template über die zentrale DAG-Engine in Operations/Kanban.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "template_id": {"type": "string", "description": "ID des Workflow-Templates"},
                        "inputs": {"type": "object", "description": "Laufzeit-Parameter (z. B. {topic: '...'})"}
                    },
                    "required": ["template_id"]
                }
            }
        ]

    def execute_tool(self, name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """Führt ein angefordertes MCP-Werkzeug aus und liefert ein standardisiertes Ergebnis."""
        try:
            if name == "archon__create_task":
                return self._create_task(arguments)
            elif name == "archon__list_tasks":
                return self._list_tasks(arguments)
            elif name == "archon__update_task_status":
                return self._update_task_status(arguments)
            elif name == "archon__search_crm_contacts":
                return self._search_crm(arguments)
            elif name == "archon__get_inbox_messages":
                return self._get_inbox(arguments)
            elif name == "archon__trigger_boardroom_debate":
                return self._trigger_boardroom(arguments)
            elif name == "archon__get_system_metrics":
                return self._get_metrics(arguments)
            elif name == "archon__list_workflow_node_plugins":
                return self._list_workflow_node_plugins(arguments)
            elif name == "archon__create_workflow_template":
                return self._create_workflow_template(arguments)
            elif name == "archon__run_workflow_template":
                return self._run_workflow_template(arguments)
            else:
                return {"status": "error", "message": f"Unbekanntes Werkzeug: '{name}'"}
        except Exception as e:
            return {"status": "error", "message": str(e)}

    # --- Tool Implementierungen ---

    def _list_workflow_node_plugins(self, args: Dict[str, Any]) -> Dict[str, Any]:
        from backend.workflow_node_plugins import list_workflow_node_plugins
        return {
            "status": "success",
            "standard_types": ["agent", "fanout", "gate", "quality_gate", "boardroom", "research"],
            "plugins": list_workflow_node_plugins(),
        }

    def _create_workflow_template(self, args: Dict[str, Any]) -> Dict[str, Any]:
        from backend.workflow_templates import launch_workflow_run, save_workflow_template
        tpl = save_workflow_template({
            "id": args.get("id") or "",
            "title": args.get("title") or "",
            "category": args.get("category") or "Eigene Workflows",
            "description": args.get("description") or "",
            "nodes": args.get("nodes") or [],
            "edges": args.get("edges") or [],
            "inputs": args.get("inputs") or [{"key": "topic", "label": "Thema / Ziel", "default": ""}],
        })
        out: Dict[str, Any] = {"status": "success", "template": tpl}
        if bool(args.get("auto_run")):
            out["run"] = launch_workflow_run(tpl["id"], inputs=args.get("run_inputs") or {})
        return out

    def _run_workflow_template(self, args: Dict[str, Any]) -> Dict[str, Any]:
        from backend.workflow_templates import launch_workflow_run
        tpl_id = str(args.get("template_id") or "").strip()
        if not tpl_id:
            return {"status": "error", "message": "template_id fehlt."}
        res = launch_workflow_run(tpl_id, inputs=args.get("inputs") or {})
        return {"status": "success", **res}

    def _create_task(self, args: Dict[str, Any]) -> Dict[str, Any]:
        title = args.get("title", "").strip()
        if not title:
            return {"status": "error", "message": "Titel darf nicht leer sein."}
        body = args.get("body", "")
        assignee = args.get("assignee", "hermes-researcher")
        priority = int(args.get("priority", 2))
        task_id = f"t-{uuid.uuid4().hex[:6]}"
        now_iso = datetime.datetime.now().isoformat()

        db_path = _resolve_kanban_db()
        with sqlite3.connect(db_path, timeout=5.0) as conn:
            cur = conn.cursor()
            cur.execute("""
                INSERT INTO tasks (id, title, body, assignee, status, priority, created_by, created_at)
                VALUES (?, ?, ?, ?, 'todo', ?, 'mcp_client', ?)
            """, (task_id, title, body, assignee, priority, now_iso))
            conn.commit()

        # Webhook / Notification event
        try:
            from backend.notification_hub import get_notification_hub
            get_notification_hub().dispatch_notification(
                title="Neuer MCP-Task erstellt",
                message=f"Aufgabe '{title}' ({task_id}) wurde über MCP-Server angelegt.",
                severity="INFO",
                category="kanban_create"
            )
        except Exception:
            pass

        return {
            "status": "success",
            "task_id": task_id,
            "title": title,
            "column": "todo",
            "assignee": assignee,
            "created_at": now_iso
        }

    def _list_tasks(self, args: Dict[str, Any]) -> Dict[str, Any]:
        status_filter = args.get("status", "all")
        limit = min(int(args.get("limit", 20)), 100)
        db_path = _resolve_kanban_db()

        with sqlite3.connect(db_path, timeout=5.0) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.cursor()
            if status_filter and status_filter != "all":
                cur.execute("""
                    SELECT id, title, body, assignee, status, priority, created_at, result
                    FROM tasks WHERE status = ?
                    ORDER BY id DESC LIMIT ?
                """, (status_filter, limit))
            else:
                cur.execute("""
                    SELECT id, title, body, assignee, status, priority, created_at, result
                    FROM tasks
                    ORDER BY id DESC LIMIT ?
                """, (limit,))
            rows = [dict(r) for r in cur.fetchall()]

        return {"status": "success", "count": len(rows), "tasks": rows}

    def _update_task_status(self, args: Dict[str, Any]) -> Dict[str, Any]:
        task_id = args.get("task_id")
        new_status = args.get("status")
        if not task_id or not new_status:
            return {"status": "error", "message": "task_id und status sind erforderlich."}

        db_path = _resolve_kanban_db()
        with sqlite3.connect(db_path, timeout=5.0) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.cursor()
            cur.execute("SELECT * FROM tasks WHERE id = ?", (task_id,))
            row = cur.fetchone()
            if not row:
                return {"status": "error", "message": f"Task {task_id} nicht gefunden."}
            reason = human_gate_reason(task_id, dict(row))
            if reason:
                return {"status": "error", "error_code": "WAITS_FOR_HUMAN", "message": reason}
            old_status = row["status"]
            cur.execute("UPDATE tasks SET status = ? WHERE id = ?", (new_status, task_id))
            conn.commit()

        return {"status": "success", "task_id": task_id, "old_status": old_status, "new_status": new_status}

    def _search_crm(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """D12-H2: ein PocketBase-Fehler ist kein leeres CRM.

        Strukturierter Vertrag: ``status="ok"|"error"``, ``error_code``,
        ``attempts`` und ``contacts``. ``count`` wird nur bei ``status="ok"``
        ausgeliefert, damit Agenten einen leeren Bestand nicht mit einem
        ausgefallenen CRM verwechseln können.
        """
        query = str(args.get("query") or "").strip()
        try:
            limit = min(int(args.get("limit", 10)), 50)
        except (TypeError, ValueError):
            limit = 10

        pb_candidates = [
            os.getenv("POCKETBASE_URL", "http://127.0.0.1:8090"),
            "http://pocketbase:8090",
        ]
        attempts: List[Dict[str, Any]] = []
        results: List[Dict[str, Any]] = []
        succeeded = False
        last_error_code = "CRM_ALL_ENDPOINTS_UNREACHABLE"

        for base_url in pb_candidates:
            attempt: Dict[str, Any] = {"url": base_url, "status": "error", "error_code": ""}
            try:
                filter_q = urllib.parse.quote(f'name ~ "{query}" || firma ~ "{query}" || email ~ "{query}"')
                url = f"{base_url.rstrip('/')}/api/collections/kontakte/records?filter={filter_q}&perPage={limit}"
                req = urllib.request.Request(url, headers={"User-Agent": "ArchonMCP/1.0"})
                with urllib.request.urlopen(req, timeout=2.5) as resp:
                    # echtes raise_for_status (Requests-Mocks/neuere urllib),
                    # otherwise explizite HTTP-Prüfung für http.client-Responses.
                    raise_for_status = getattr(resp, "raise_for_status", None)
                    if callable(raise_for_status):
                        raise_for_status()
                    elif int(getattr(resp, "status", 0) or 0) >= 400:
                        raise RuntimeError(f"HTTP {int(resp.status)}")
                    attempt["http_status"] = int(getattr(resp, "status", 0) or 0)
                    body = resp.read().decode("utf-8")
                data = json.loads(body)
                if not isinstance(data, dict):
                    attempt["error_code"] = "INVALID_CRM_JSON"
                    last_error_code = attempt["error_code"]
                    attempts.append(attempt)
                    continue
                items = data.get("items")
                if not isinstance(items, list):
                    attempt["error_code"] = "MISSING_CRM_ITEMS"
                    last_error_code = attempt["error_code"]
                    attempts.append(attempt)
                    continue
                attempt["status"] = "ok"
                attempt["error_code"] = ""
                results = items
                succeeded = True
                attempts.append(attempt)
                break
            except json.JSONDecodeError as exc:
                attempt["error_code"] = "INVALID_CRM_JSON"
                attempt["error"] = f"{type(exc).__name__}: {exc}"
                last_error_code = attempt["error_code"]
            except Exception as exc:
                attempt["error_code"] = "CRM_REQUEST_FAILED"
                attempt["error"] = f"{type(exc).__name__}: {exc}"
            attempts.append(attempt)

        if not succeeded:
            return {
                "status": "error",
                "error_code": last_error_code,
                "query": query,
                "attempts": attempts,
                "contacts": [],
            }
        return {
            "status": "ok",
            "error_code": None,
            "query": query,
            "count": len(results),
            "contacts": results,
            "attempts": attempts,
        }

    def _get_inbox(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """D12-M4: 'leer', 'Verzeichnis fehlt' und 'Datei nicht lesbar' trennen."""
        cat = str(args.get("category") or "all")
        try:
            limit = min(int(args.get("limit", 10)), 50)
        except (TypeError, ValueError):
            limit = 10
        inbox_dir = _resolve_inbox_dir()
        messages: List[Dict[str, Any]] = []
        read_errors: List[Dict[str, str]] = []
        directory_missing = not os.path.isdir(inbox_dir)

        if not directory_missing:
            for root, dirs, files in os.walk(inbox_dir):
                if cat != "all" and cat not in root.lower():
                    continue
                for f in sorted(files, reverse=True):
                    if not (f.endswith(".json") or f.endswith(".txt")):
                        continue
                    fpath = os.path.join(root, f)
                    try:
                        with open(fpath, "r", encoding="utf-8", errors="ignore") as fh:
                            content = fh.read(1000)
                    except Exception as exc:
                        read_errors.append({"path": fpath, "error": f"{type(exc).__name__}: {exc}"})
                        continue
                    messages.append({
                        "file": f,
                        "path": fpath,
                        "preview": content[:300]
                    })
                    if len(messages) >= limit:
                        break
                if len(messages) >= limit:
                    break

        if directory_missing:
            return {
                "status": "error",
                "error_code": "INBOX_DIR_MISSING",
                "category": cat,
                "directory_missing": True,
                "read_errors": [],
                "skipped_count": 0,
                "messages": [],
            }
        return {
            "status": "partial" if read_errors else "ok",
            "error_code": "INBOX_READ_ERRORS" if read_errors else None,
            "category": cat,
            "directory_missing": False,
            "read_errors": read_errors,
            "skipped_count": len(read_errors),
            "count": len(messages),
            "messages": messages,
        }

    def _trigger_boardroom(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """K7: echte Debatte starten — früher wurde nur ein Kanban-Task erzeugt
        und trotzdem `status: success / boardroom_scheduled` gemeldet."""
        topic = str(args.get("topic") or "").strip()
        if not topic:
            return {"status": "error", "message": "topic ist erforderlich."}
        framework = str(args.get("framework") or "Steffi Kieffer Boardroom")
        budget = str(args.get("budget") or "balanced")
        # Frühere Enum-Werte existierten im Framework-Katalog gar nicht und
        # wurden still zum Default umgewandelt. Alte Clients weiter akzeptieren.
        legacy = {
            "6_thinking_hats": "Six Thinking Hats",
            "devils_advocate": "Red-Teaming",
            "first_principles": "Steffi Kieffer Boardroom",
            "swot": "Steffi Kieffer Boardroom",
        }
        framework = legacy.get(framework, framework)
        res = None
        reason = ""
        failure_code = ""
        try:
            try:
                from trigger_boardroom_debate import run_debate
            except ImportError:
                from scripts.trigger_boardroom_debate import run_debate
            res = run_debate(task=topic, framework=framework, budget=budget)
            if isinstance(res, dict) and res.get("status") == "error":
                reason = str(res.get("message", res))
                failure_code = "BOARDROOM_DEBATE_FAILED"
        except Exception as exc:
            reason = f"Boardroom-Debatte fehlgeschlagen: {exc}"
            failure_code = "BOARDROOM_DEBATE_FAILED"
        if (
            failure_code
            or not isinstance(res, dict)
            or res.get("status") not in ("ok", "success", "completed", "done")
        ):
            if not failure_code:
                failure_code = "BOARDROOM_DEBATE_FAILED"
            if not reason:
                reason = f"Boardroom-Debatte ohne bestätigten Status: {str(res)[:200]}"
            # Ein fehlgeschlagener Debate-Call ist NIE `success`. Der Task ist
            # lediglich ein nachgelagerter Nachweis der Nacharbeit — kein
            # Ersatz für die angeforderte Debatte (B/H, 00_SOLL_SPEC §13).
            task_res = self._create_task({
                "title": f"AI Boardroom: {topic[:60]}",
                "body": f"Thema: {topic}\nFramework: {framework}\nBudget: {budget}\n"
                        f"Hinweis: Debatte nicht gestartet — {reason}",
                "assignee": "executive_decision_architect",
                "priority": 3,
            })
            task_ok = isinstance(task_res, dict) and task_res.get("status") not in ("error", "failed", "blocked")
            task_error = None if task_ok else str((task_res or {}).get("message") or (task_res or {}).get("error") or "task_create_failed")
            try:
                from backend.audit_log import chained_audit_log
                chained_audit_log.record_event(
                    category="boardroom",
                    action="boardroom_debate_failed",
                    agent_id="mcp_client",
                    payload={
                        "error_code": failure_code,
                        "reason": reason,
                        "topic": topic[:200],
                        "task_queued": bool(task_ok),
                        "task_error": task_error,
                    },
                )
            except Exception as _audit_exc:
                sys.stderr.write(f"[ArchonMCP] Audit-Event fehlgeschlagen: {_audit_exc}\n")
            return {
                "status": "error" if not task_ok else "deferred",
                "action": "boardroom_debate_failed",
                "deferred": bool(task_ok),
                "error_code": failure_code,
                "reason": reason,
                "task_queued": bool(task_ok),
                "task_error": task_error,
                "task_id": (task_res or {}).get("task_id") if task_ok else None,
                "topic": topic,
                "framework": framework,
                "budget": budget,
            }
        return {
            "status": "success",
            "action": "boardroom_debate_completed",
            "task_id": res.get("history_id"),
            "topic": topic,
            "framework": framework,
            "budget": budget,
            "synthesis": str(res.get("synthesis", ""))[:2000],
            "transcript_length": len(str(res.get("transcript", ""))),
        }

    def _get_metrics(self, args: Dict[str, Any]) -> Dict[str, Any]:
        try:
            from backend.metrics_collector import metrics_collector
            return {"status": "success", "metrics": metrics_collector.get_summary_json()}
        except Exception as e:
            return {"status": "error", "message": f"Metriken konnten nicht abgerufen werden: {e}"}


# ----------------------------------------------------------------------
# Brücke zum laufenden Archon
# ----------------------------------------------------------------------
_META_VERSION = "io.modelcontextprotocol/protocolVersion"
_NAME_FIELD = {"tools/call": "name", "prompts/get": "name", "resources/read": "uri",
               "tasks/get": "taskId", "tasks/update": "taskId", "tasks/cancel": "taskId"}
_LOOPBACK = ("localhost", "127.0.0.1", "::1")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Ein Redirect würde den API-Key an eine andere Adresse schicken."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D102
        return None


def _header_value(value: str) -> str:
    """Nicht darstellbare Werte in der Base64-Form der MCP-Spezifikation."""
    plain = value.isascii() and value.isprintable() and value == value.strip()
    if plain and not value.startswith("=?base64?"):
        return value
    return "=?base64?" + base64.b64encode(value.encode("utf-8")).decode("ascii") + "?="


class McpBridge:
    """Reicht JSON-RPC-Nachrichten an ``POST /mcp`` weiter."""

    def __init__(self, url: str = "", api_key: str = "", timeout: float = 120.0) -> None:
        self.url = url or os.environ.get("ARCHON_MCP_URL", "").strip() or "http://127.0.0.1:8501/mcp"
        self.api_key = api_key or os.environ.get("ARCHON_MCP_API_KEY", "").strip()
        self.timeout = timeout
        self.session_id = ""
        self.legacy_version = ""
        parts = urllib.parse.urlsplit(self.url)
        if parts.scheme != "https" and not (parts.scheme == "http" and parts.hostname in _LOOPBACK):
            raise ValueError("ARCHON_MCP_URL muss https sein oder auf diesen Rechner zeigen.")
        # Ohne Proxy: Der Key soll diesen Rechner bei lokaler Adresse nicht verlassen.
        self._opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())

    def _headers(self, message: Dict[str, Any]) -> Dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "Authorization": f"Bearer {self.api_key}",
        }
        raw_params = message.get("params")
        params: Dict[str, Any] = raw_params if isinstance(raw_params, dict) else {}
        raw_meta = params.get("_meta")
        meta: Dict[str, Any] = raw_meta if isinstance(raw_meta, dict) else {}
        method = str(message.get("method") or "")
        if meta.get(_META_VERSION):
            headers["MCP-Protocol-Version"] = _header_value(str(meta[_META_VERSION]))
            headers["Mcp-Method"] = _header_value(method)
            if method in _NAME_FIELD:
                headers["Mcp-Name"] = _header_value(str(params.get(_NAME_FIELD[method]) or ""))
        elif self.legacy_version and method != "initialize":
            headers["MCP-Protocol-Version"] = self.legacy_version
            if self.session_id:
                headers["Mcp-Session-Id"] = self.session_id
        return headers

    def forward(self, message: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Antwort des Gateways; ``None`` bei Benachrichtigungen. Wirft ``OSError`` ohne Verbindung."""
        request = urllib.request.Request(
            self.url, data=json.dumps(message).encode("utf-8"), headers=self._headers(message), method="POST"
        )
        try:
            with self._opener.open(request, timeout=self.timeout) as response:
                raw, session_id = response.read(), response.headers.get("Mcp-Session-Id") or ""
        except urllib.error.HTTPError as exc:
            raw, session_id = exc.read(), ""
            reply = self._parse(raw)
            if reply is None or "jsonrpc" not in reply:
                detail = str((reply or {}).get("detail") or exc.reason)
                reply = _rpc_error(message.get("id"), -32000, f"Archon antwortet mit HTTP {exc.code}: {detail}")
            return reply if "id" in message else None
        reply = self._parse(raw)
        if message.get("method") == "initialize" and reply and "result" in reply:
            self.session_id = session_id
            self.legacy_version = str(reply["result"].get("protocolVersion") or "")
        return reply

    @staticmethod
    def _parse(raw: bytes) -> Optional[Dict[str, Any]]:
        try:
            data = json.loads(raw.decode("utf-8")) if raw else None
        except ValueError:
            return None
        return data if isinstance(data, dict) else None


def _rpc_error(msg_id: Any, code: int, message: str) -> Dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": message}}


def _offline_reply(server: ArchonMcpServer, message: Dict[str, Any], reason: str) -> Optional[Dict[str, Any]]:
    """Antwort ohne erreichbares Archon: Vorstellung und Werkzeugliste, aber keine Ausführung."""
    if "id" not in message:
        return None
    msg_id, method = message["id"], message.get("method")
    if method == "initialize":
        result: Dict[str, Any] = {
            "protocolVersion": server.protocol_version,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": server.server_name, "version": server.server_version},
        }
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": server.get_tool_definitions()}
    elif method == "tools/call":
        result = {"content": [{"type": "text", "text": reason}], "isError": True}
    else:
        return _rpc_error(msg_id, -32601, f"Method not found: {method}")
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}


def _answer(bridge: McpBridge, server: ArchonMcpServer, message: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if not bridge.api_key:
        return _offline_reply(server, message, "ARCHON_MCP_API_KEY fehlt. Einen API-Key in Archon anlegen und eintragen.")
    try:
        return bridge.forward(message)
    except OSError as exc:
        return _offline_reply(server, message, f"Archon ist unter {bridge.url} nicht erreichbar: {exc}")


def run_stdio_server():
    """stdio-MCP-Server für Claude Desktop, Claude Code, Cursor usw."""
    server, bridge = ArchonMcpServer(), McpBridge()
    output_lock = threading.Lock()
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")  # MCP ist UTF-8, Windows liest sonst cp1252
    sys.stderr.write(f"[ArchonMCP] Brücke zu {bridge.url} gestartet (PID {os.getpid()})\n")
    sys.stderr.flush()

    def handle(message: Dict[str, Any]) -> None:
        try:
            reply = _answer(bridge, server, message)
        except Exception as exc:
            reply = _rpc_error(message.get("id"), -32603, f"Brückenfehler: {exc}") if "id" in message else None
        if reply is not None:
            with output_lock:
                sys.stdout.write(json.dumps(reply) + "\n")
                sys.stdout.flush()

    with ThreadPoolExecutor(max_workers=8) as pool:
        for line in sys.stdin:
            try:
                message = json.loads(line)
            except ValueError:
                continue
            if not isinstance(message, dict):
                continue
            # initialize legt Version und Session für alles Folgende fest.
            if message.get("method") == "initialize":
                handle(message)
            else:
                pool.submit(handle, message)


def call_tool(name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
    """Ein einzelner Werkzeugaufruf über das Gateway (``--call``)."""
    message = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": arguments}}
    return _answer(McpBridge(), ArchonMcpServer(), message) or {}


if __name__ == "__main__":
    if "--stdio" in sys.argv:
        run_stdio_server()
    elif "--tools" in sys.argv:
        s = ArchonMcpServer()
        print(json.dumps(s.get_tool_definitions(), indent=2, ensure_ascii=False))
    elif "--call" in sys.argv:
        idx = sys.argv.index("--call")
        t_name = sys.argv[idx + 1] if len(sys.argv) > idx + 1 else ""
        t_args = json.loads(sys.argv[idx + 2]) if len(sys.argv) > idx + 2 else {}
        print(json.dumps(call_tool(t_name, t_args), indent=2, ensure_ascii=False))
    else:
        s = ArchonMcpServer()
        print(f"Archon OS MCP Server v{s.server_version}")
        print(f"Verfügbare Tools ({len(s.get_tool_definitions())}):")
        for t in s.get_tool_definitions():
            print(f"  - {t['name']}: {t['description']}")
