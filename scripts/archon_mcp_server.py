"""
scripts/archon_mcp_server.py
Offizieller Model Context Protocol (MCP) Server für Archon OS 2026.
Ermöglicht Claude Desktop, Cursor, Antigravity, Hermes und externen Agenten
den direkten Zugriff auf Archon Kern-Werkzeuge (Kanban, CRM, Inbox, Boardroom & Metriken).
Protokoll: MCP 2024-11-05 via JSON-RPC 2.0 (stdio & REST-Brücke).
"""

import datetime
import json
import os
import sqlite3
import sys
import urllib.parse
import urllib.request
import uuid
from typing import Any, Dict, List

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _resolve_kanban_db() -> str:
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


class ArchonMcpServer:
    """Implementiert die Kern-Funktionalitäten der Archon OS MCP-Tools."""

    def __init__(self):
        self.server_name = "archon-agentic-os"
        self.server_version = "2026.1.0"
        self.protocol_version = "2024-11-05"

    def get_tool_definitions(self) -> List[Dict[str, Any]]:
        """Gibt alle registrierten MCP-Werkzeuge und deren JSON-Schemas zurück."""
        return [
            {
                "name": "archon__create_task",
                "description": "Erstellt eine neue Aufgabe im Operations Kanban Board von Archon OS.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string", "description": "Titel der Aufgabe"},
                        "body": {"type": "string", "description": "Detaillierte Beschreibung oder Akzeptanzkriterien"},
                        "assignee": {"type": "string", "description": "Agenten-ID (z. B. 'executive_decision_architect', 'hermes-researcher')"},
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
                        "status": {"type": "string", "enum": ["all", "ready", "in_progress", "review", "done", "blocked"], "default": "all"},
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
                VALUES (?, ?, ?, ?, 'ready', ?, 'mcp_client', ?)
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
            "column": "ready",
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
            cur = conn.cursor()
            cur.execute("SELECT status FROM tasks WHERE id = ?", (task_id,))
            row = cur.fetchone()
            if not row:
                return {"status": "error", "message": f"Task {task_id} nicht gefunden."}
            old_status = row[0]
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


def run_stdio_server():
    """Führt den stdio JSON-RPC 2.0 MCP-Server aus (für Claude Desktop, Cursor etc.)."""
    server = ArchonMcpServer()
    sys.stderr.write(f"[ArchonMCP] Server gestartet (PID {os.getpid()})\n")
    sys.stderr.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue

        msg_id = req.get("id")
        method = req.get("method")
        params = req.get("params", {})

        if method == "initialize":
            res = {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "protocolVersion": server.protocol_version,
                    "capabilities": {"tools": {}},
                    "serverInfo": {
                        "name": server.server_name,
                        "version": server.server_version
                    }
                }
            }
        elif method == "notifications/initialized":
            continue
        elif method == "ping":
            res = {"jsonrpc": "2.0", "id": msg_id, "result": {}}
        elif method == "tools/list":
            res = {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "tools": server.get_tool_definitions()
                }
            }
        elif method == "tools/call":
            tool_name = params.get("name")
            arguments = params.get("arguments", {})
            call_res = server.execute_tool(tool_name, arguments)
            res = {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps(call_res, indent=2, ensure_ascii=False)
                        }
                    ],
                    "isError": call_res.get("status") == "error"
                }
            }
        else:
            if msg_id is not None:
                res = {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "error": {"code": -32601, "message": f"Method not found: {method}"}
                }
            else:
                continue

        sys.stdout.write(json.dumps(res) + "\n")
        sys.stdout.flush()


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
        s = ArchonMcpServer()
        print(json.dumps(s.execute_tool(t_name, t_args), indent=2, ensure_ascii=False))
    else:
        s = ArchonMcpServer()
        print(f"Archon OS MCP Server v{s.server_version}")
        print(f"Verfügbare Tools ({len(s.get_tool_definitions())}):")
        for t in s.get_tool_definitions():
            print(f"  - {t['name']}: {t['description']}")
