"""Steuer-Werkzeuge des MCP-Gateways: Definitionen, Rechte, Eingabepruefung, Auftraege.

Hier steht, WAS ein MCP-Client darf. Die Ausfuehrung liegt in
``archon/routers/_mcp_actions.py`` und meldet sich ueber ``configure_actions`` an,
weil ``backend`` die Router nicht importieren darf.

Bewusst nicht enthalten: Freigaben erteilen, Zugaenge und Schluessel, Benutzer,
Veroeffentlichen, Loeschen, Container-Befehle. Ein Agent soll seine eigenen
Antraege nicht genehmigen koennen.
"""

from __future__ import annotations

import contextvars
import time
import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from threading import Lock
from typing import Any, Callable, Dict, List, Mapping, Optional

Action = Callable[[Dict[str, Any], Dict[str, Any]], Dict[str, Any]]

_TEXT = {"type": "string"}
_APPROVAL_ID = {"type": "string", "description": "ID einer erteilten Freigabe (zweiter Aufruf)"}
_LIMIT = {"type": "integer", "minimum": 1, "maximum": 100, "default": 20}


def _policy(scope: str, domain: str = "", **hints: bool) -> Dict[str, Any]:
    policy: Dict[str, Any] = {"scope": scope, "hitl": bool(domain), **hints}
    if domain:
        policy["domain"] = domain
    return policy


# Freigabe-Domains wie im uebrigen Archon: Agentenlaeufe = agent_dispatch,
# Kader-Aenderungen = system (dort entscheiden nur Admins).
CONTROL_TOOL_POLICY: Dict[str, Dict[str, Any]] = {
    "archon__get_overview": _policy("read_only"),
    "archon__get_task": _policy("read_only"),
    "archon__list_agents": _policy("read_only"),
    "archon__list_workflow_templates": _policy("read_only"),
    "archon__list_workflow_runs": _policy("read_only"),
    "archon__get_workflow_run": _policy("read_only"),
    "archon__list_topics": _policy("read_only"),
    "archon__list_my_approvals": _policy("read_only"),
    "archon__get_job": _policy("read_only"),
    "archon__list_task_outputs": _policy("read_only"),
    "archon__get_task_output": _policy("read_only"),
    "archon__add_task_comment": _policy("kanban_rw"),
    "archon__start_task": _policy("agent_execute", "agent_dispatch"),
    "archon__chat_with_agent": _policy("agent_execute", "agent_dispatch"),
    # Ohne eigene Freigabe: Der Lauf haelt selbst vor dem Programmstart an.
    "archon__run_program": _policy("agent_execute"),
    "archon__get_program_changes": _policy("read_only"),
    "archon__resume_workflow_run": _policy("agent_execute", "agent_dispatch"),
    "archon__refresh_topics": _policy("agent_execute", "agent_dispatch"),
    "archon__cancel_task": _policy("admin_full", destructive=True),
    "archon__set_agent_status": _policy("admin_full", "system"),
    "archon__set_agent_model": _policy("admin_full", "system"),
}
_GENERIC_TOOLS = frozenset({"archon__find_function", "archon__describe_function", "archon__call_function"})

# Werkzeuge, deren Antwort gebuendelt geprueft wird, damit IDs und Status lesbar bleiben.
READABLE_TOOLS = frozenset(CONTROL_TOOL_POLICY) | _GENERIC_TOOLS | {
    "archon__create_task", "archon__list_tasks", "archon__update_task_status",
    "archon__trigger_boardroom_debate", "archon__run_workflow_template",
}


def _tool(
    name: str, title: str, description: str,
    properties: Optional[Dict[str, Any]] = None, required: Optional[List[str]] = None,
) -> Dict[str, Any]:
    props = dict(properties or {})
    if CONTROL_TOOL_POLICY[name]["hitl"]:
        props["hitl_approval_id"] = _APPROVAL_ID
        description += (
            " Braucht eine Freigabe: Der erste Aufruf legt den Antrag an, nach der Freigabe"
            " durch den Menschen mit denselben Angaben und hitl_approval_id erneut aufrufen."
        )
    schema: Dict[str, Any] = {"type": "object", "properties": props, "additionalProperties": False}
    if required:
        schema["required"] = required
    return {"name": name, "title": title, "description": description, "inputSchema": schema}


def get_control_tool_definitions() -> List[Dict[str, Any]]:
    return [
        _tool("archon__get_overview", "Überblick",
              "Zeigt, was gerade läuft und was auf den Menschen wartet: laufende Aufgaben, offene"
              " Freigaben und aktive Workflow-Läufe. Guter erster Aufruf."),
        _tool("archon__get_task", "Aufgabe ansehen",
              "Liest eine Aufgabe mit Ergebnis, Kommentaren und letzten Ereignissen.",
              {"task_id": _TEXT}, ["task_id"]),
        _tool("archon__list_agents", "Agenten auflisten",
              "Listet die Agenten des Kaders mit ID, Rolle, Status und Modell. Die ID brauchen die"
              " anderen Agenten-Werkzeuge.",
              {"query": {"type": "string", "description": "Suche in ID, Name und Rolle"},
               "status": {"type": "string", "enum": ["all", "active", "inactive", "standby"], "default": "all"},
               "limit": _LIMIT}),
        _tool("archon__list_workflow_templates", "Workflow-Vorlagen auflisten",
              "Listet Vorlagen mit ID und Eingabefeldern für archon__run_workflow_template."),
        _tool("archon__list_workflow_runs", "Workflow-Läufe auflisten",
              "Listet die letzten Läufe mit Status und Kosten.",
              {"status": {"type": "string", "description": "z. B. running, paused, completed, failed"},
               "limit": _LIMIT}),
        _tool("archon__get_workflow_run", "Workflow-Lauf ansehen",
              "Zeigt Status und Ergebnis jedes Schritts. Lange Ergebnisse werden gekürzt.",
              {"run_id": _TEXT,
               "node_id": {"type": "string", "description": "Nur diesen Schritt, dafür ausführlicher"}},
              ["run_id"]),
        _tool("archon__list_topics", "Themenvorschläge ansehen",
              "Liest die heutigen Video-Themen und das Wartegleis. Auswählen kann sie nur der Mensch."),
        _tool("archon__list_my_approvals", "Eigene Freigabe-Anträge ansehen",
              "Zeigt die Anträge dieses Zugangs mit Status und seine Läufe, die auf den Menschen warten. Entscheiden kann sie nur"
              " der Mensch in Archon.",
              {"request_id": {"type": "string", "description": "Nur dieser Antrag oder diese run_id"}, "limit": _LIMIT}),
        _tool("archon__get_job", "Auftrag abholen",
              "Holt das Ergebnis eines länger laufenden Auftrags. Ergebnisse bleiben eine Stunde"
              " und gehen bei einem Neustart verloren.",
              {"job_id": _TEXT}, ["job_id"]),
        _tool("archon__list_task_outputs", "Ergebnisdateien auflisten",
              "Listet die Dateien im Projektordner einer Aufgabe.",
              {"task_id": _TEXT}, ["task_id"]),
        _tool("archon__get_task_output", "Ergebnisdatei lesen",
              "Liest eine Textdatei aus dem Projektordner einer Aufgabe. Lange Dateien kommen in"
              " Teilen; next_offset nennt den nächsten.",
              {"task_id": _TEXT, "path": _TEXT, "offset": {"type": "integer", "minimum": 0}},
              ["task_id", "path"]),
        _tool("archon__add_task_comment", "Aufgabe kommentieren",
              "Schreibt einen Kommentar an eine Aufgabe.",
              {"task_id": _TEXT, "body": {"type": "string", "minLength": 1, "maxLength": 8000}},
              ["task_id", "body"]),
        _tool("archon__start_task", "Aufgabe starten",
              "Lässt den zugewiesenen Agenten eine vorhandene Aufgabe ausführen.",
              {"task_id": _TEXT}, ["task_id"]),
        _tool("archon__chat_with_agent", "Mit Agent sprechen",
              "Schickt einem Agenten eine Nachricht und liefert seine Antwort. Dauert es länger, kommt"
              " eine job_id für archon__get_job zurück.",
              {"agent_id": _TEXT, "message": {"type": "string", "minLength": 1, "maxLength": 20000}},
              ["agent_id", "message"]),
        _tool("archon__run_program", "Programmier-Agent beauftragen",
              "Lässt Claude Code, OpenCode oder Codex an einer Kopie eines Ordners arbeiten. Der Lauf"
              " wartet vor dem Start auf die Freigabe des Menschen in Archon. Ergebnis über"
              " archon__get_workflow_run, Änderungen über archon__get_program_changes.",
              {"program": {"type": "string", "enum": ["claude-code", "opencode-agent", "codex"]},
               "workspace_dir": _TEXT, "prompt": {"type": "string", "minLength": 1, "maxLength": 20000},
               "model": {"type": "string", "maxLength": 100},
               "max_cost_eur": {"type": "number", "minimum": 0.01, "maximum": 5}},
              ["program", "workspace_dir", "prompt"]),
        _tool("archon__get_program_changes", "Änderungen eines Programm-Laufs ansehen",
              "Zeigt, was ein mit archon__run_program gestarteter Lauf geändert hat. In den echten"
              " Ordner übernimmt sie nur ein Mensch in Archon.",
              {"run_id": _TEXT}, ["run_id"]),
        _tool("archon__resume_workflow_run", "Workflow-Lauf fortsetzen",
              "Setzt einen unterbrochenen Lauf fort. Wartet er auf eine Entscheidung des Menschen,"
              " bleibt er dort stehen.",
              {"run_id": _TEXT}, ["run_id"]),
        _tool("archon__refresh_topics", "Neue Themen suchen",
              "Startet die Suche nach neuen Video-Themen."),
        _tool("archon__cancel_task", "Aufgabe abbrechen",
              "Bricht eine Aufgabe endgültig ab, auch wenn sie gerade läuft.",
              {"task_id": _TEXT, "reason": {"type": "string", "maxLength": 300}}, ["task_id"]),
        _tool("archon__set_agent_status", "Agent an- oder abschalten",
              "Setzt den Status eines Agenten.",
              {"agent_id": _TEXT, "status": {"type": "string", "enum": ["active", "inactive", "standby"]}},
              ["agent_id", "status"]),
        _tool("archon__set_agent_model", "Modell eines Agenten ändern",
              "Setzt Anbieter und Modell eines Agenten.",
              {"agent_id": _TEXT, "provider": _TEXT, "model": _TEXT}, ["agent_id", "provider", "model"]),
    ]


def tool_annotations(policy: Mapping[str, Any]) -> Dict[str, Any]:
    read_only = policy["scope"] == "read_only"
    return {
        "readOnlyHint": read_only,
        "destructiveHint": bool(policy.get("destructive", False)),
        "idempotentHint": read_only,
        "requiredScope": policy["scope"],
        "hitlRequired": bool(policy.get("hitl", False)),
    }


# ----------------------------------------------------------------------
# Eingabepruefung: vor der Freigabe, damit niemand Unsinn freigeben muss
# ----------------------------------------------------------------------
_TYPES: Dict[str, tuple[type, ...]] = {
    "string": (str,), "integer": (int,), "number": (int, float), "boolean": (bool,),
    "array": (list,), "object": (dict,),
}


def _value_error(key: str, value: Any, rule: Mapping[str, Any]) -> str:
    expected = _TYPES.get(str(rule.get("type") or ""))
    if expected and (not isinstance(value, expected) or (isinstance(value, bool) and bool not in expected)):
        return f"'{key}' muss vom Typ {rule['type']} sein."
    if "enum" in rule and value not in rule["enum"]:
        return f"'{key}' muss einer dieser Werte sein: {', '.join(map(str, rule['enum']))}."
    if isinstance(value, str) and not rule.get("minLength", 0) <= len(value) <= rule.get("maxLength", 1 << 20):
        return f"'{key}' ist zu kurz oder zu lang (höchstens {rule.get('maxLength', 1 << 20)} Zeichen)."
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if value < rule.get("minimum", value) or value > rule.get("maximum", value):
            return f"'{key}' liegt außerhalb von {rule.get('minimum')} bis {rule.get('maximum')}."
    return ""


def argument_error(schema: Mapping[str, Any], arguments: Any) -> str:
    """Erste Abweichung vom Werkzeug-Schema als Satz; leer, wenn alles passt."""
    if not isinstance(arguments, dict):
        return "Die Argumente müssen ein Objekt sein."
    properties = schema.get("properties") or {}
    for key in schema.get("required") or []:
        if arguments.get(key) in (None, ""):
            return f"'{key}' fehlt."
    for key, value in arguments.items():
        if key not in properties:
            if schema.get("additionalProperties") is False:
                return f"'{key}' gibt es bei diesem Werkzeug nicht."
            continue
        problem = "" if value is None else _value_error(key, value, properties[key])
        if problem:
            return problem
    return ""


# ----------------------------------------------------------------------
# Ausfuehrung (angemeldet durch archon/routers/_mcp_actions.py)
# ----------------------------------------------------------------------
_ACTIONS: Dict[str, Action] = {}
_CHECKS: Dict[str, Action] = {}


def configure_actions(actions: Mapping[str, Action], checks: Mapping[str, Action]) -> None:
    _ACTIONS.update(actions)
    _CHECKS.update(checks)


def precheck(name: str, args: Dict[str, Any], key_info: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Fachliche Vorpruefung vor dem Freigabe-Antrag; Fehlerobjekt oder ``None``."""
    check = _CHECKS.get(name)
    return (check(args, key_info) or None) if check else None


def has_action(name: str) -> bool:
    return name in _ACTIONS or name in CONTROL_TOOL_POLICY


def run_action(name: str, args: Dict[str, Any], key_info: Dict[str, Any]) -> Dict[str, Any]:
    action = _ACTIONS.get(name)
    if action is None:
        return {"status": "error", "error_code": "ACTION_NOT_AVAILABLE",
                "message": f"'{name}' ist in dieser Archon-Instanz nicht verfügbar."}
    return action(args, key_info)


class JobStore:
    """Laenger laufende Auftraege. Das Ergebnis sieht nur der Zugang, der ihn gestartet hat."""

    def __init__(self, ttl_seconds: int = 3600, max_jobs: int = 200, workers: int = 4) -> None:
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._lock = Lock()
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="mcp-job")
        self.ttl_seconds = ttl_seconds
        self.max_jobs = max_jobs

    def _prune_locked(self) -> None:
        limit = time.monotonic() - self.ttl_seconds
        for job_id in [j for j, job in self._jobs.items() if job["future"].done() and job["started"] < limit]:
            del self._jobs[job_id]

    def run(self, owner: str, work: Callable[[], Dict[str, Any]], wait_seconds: float) -> Dict[str, Any]:
        """Startet ``work``; antwortet direkt, wenn es rechtzeitig fertig wird."""
        with self._lock:
            self._prune_locked()
            if len(self._jobs) >= self.max_jobs:
                return {"status": "error", "error_code": "TOO_MANY_JOBS",
                        "message": "Zu viele offene Aufträge. Bitte später erneut versuchen."}
            job_id = f"job_{uuid.uuid4().hex}"
            future: Future[Dict[str, Any]] = self._pool.submit(contextvars.copy_context().run, work)
            self._jobs[job_id] = {"owner": owner, "future": future, "started": time.monotonic()}
        try:
            result = future.result(timeout=wait_seconds)
        except FutureTimeout:
            if not future.done():
                return self._pending(job_id)
            return self.get(owner, job_id)
        except Exception:
            return self.get(owner, job_id)
        with self._lock:
            self._jobs.pop(job_id, None)
        return result

    @staticmethod
    def _pending(job_id: str) -> Dict[str, Any]:
        return {"status": "running", "job_id": job_id,
                "message": "Läuft noch. Ergebnis mit archon__get_job abholen."}

    def get(self, owner: str, job_id: str) -> Dict[str, Any]:
        with self._lock:
            job = self._jobs.get(job_id)
        if job is None or job["owner"] != owner:
            return {"status": "error", "error_code": "JOB_NOT_FOUND",
                    "message": "Auftrag unbekannt oder abgelaufen. Bitte neu starten."}
        if not job["future"].done():
            return self._pending(job_id)
        try:
            return dict(job["future"].result())
        except Exception as exc:
            return {"status": "error", "error_code": "JOB_FAILED", "message": f"Auftrag fehlgeschlagen: {exc}"}


job_store = JobStore()
