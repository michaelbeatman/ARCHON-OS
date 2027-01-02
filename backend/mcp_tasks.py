"""MCP-Erweiterung ``io.modelcontextprotocol/tasks``: lange Aufrufe mit Status und Ergebnis.

Ein Client, der die Erweiterung meldet, bekommt fuer gestartete Aufgaben, Workflow-
Laeufe und lange Agentenantworten eine ``taskId`` und fragt mit ``tasks/get`` nach.
Die ID traegt die Art, das Ziel und den Schluessel, signiert. Aufgaben und Laeufe
ueberleben damit einen Neustart. Gelesen wird ueber dieselben Werkzeuge wie sonst,
also mit denselben Rechten und derselben Ausgabe-Firewall.

Quelle: https://tasks.extensions.modelcontextprotocol.io/specification/draft/tasks
"""

from __future__ import annotations

import base64
import binascii
import datetime
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any, Dict, Mapping, Optional, Tuple

EXTENSION = "io.modelcontextprotocol/tasks"
MISSING_CAPABILITY = -32021
POLL_MS = 5000
_TTL_MS = {"job": 3_600_000, "kanban": 7 * 86_400_000, "run": 7 * 86_400_000}
_METHODS = frozenset({"tasks/get", "tasks/update", "tasks/cancel"})
_RUN_STARTUP_SECONDS = 60
_LABELS = {"job": "Auftrag", "kanban": "Aufgabe", "run": "Lauf"}
_FALLBACK_SECRET = secrets.token_bytes(32)

State = Tuple[str, str, Optional[Dict[str, Any]]]  # (Status, Meldung, CallToolResult)


def _sign(body: str) -> str:
    pepper = os.environ.get("ARCHON_API_KEY_PEPPER", "").encode("utf-8") or _FALLBACK_SECRET
    return hmac.new(pepper, b"mcp-task:" + body.encode("ascii"), hashlib.sha256).hexdigest()[:32]


def make_task_id(kind: str, ref: str, key_id: str) -> str:
    raw = json.dumps([kind, ref, key_id, int(time.time())]).encode("utf-8")
    body = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    return f"{body}.{_sign(body)}"


def read_task_id(task_id: str, key_id: str) -> Optional[Tuple[str, str, int]]:
    """(Art, Ziel, Startzeit); ``None`` bei gefälschtem, fremdem oder abgelaufenem Wert."""
    body, _, signature = str(task_id or "").partition(".")
    if not body.isascii() or not hmac.compare_digest(_sign(body).encode(), signature.encode()):
        return None
    try:
        kind, ref, owner, created = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    except (ValueError, binascii.Error):
        return None
    if owner != key_id or time.time() - created > _TTL_MS.get(kind, 0) / 1000:
        return None
    return kind, ref, created


def client_supports(payload: Mapping[str, Any]) -> bool:
    params = payload.get("params")
    meta = params.get("_meta") if isinstance(params, Mapping) else None
    caps = meta.get("io.modelcontextprotocol/clientCapabilities") if isinstance(meta, Mapping) else None
    extensions = caps.get("extensions") if isinstance(caps, Mapping) else None
    return isinstance(extensions, Mapping) and EXTENSION in extensions


# ----------------------------------------------------------------------
# Stand eines Auftrags
# ----------------------------------------------------------------------
def _read(gateway: Any, tool: str, args: Dict[str, Any], key_info: Dict[str, Any]) -> Tuple[Dict[str, Any], bool]:
    code, result = gateway.execute_tool(tool, args, key_info)
    if not isinstance(result, dict):
        result = {"status": "success", "result": result}
    failed = code != 0 or str(result.get("status") or "").lower() in ("error", "partial_failure", "failed")
    return result, failed


def _call_result(result: Dict[str, Any], is_error: bool) -> Dict[str, Any]:
    return {"content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False)}], "isError": is_error}


def _job_state(gateway: Any, ref: str, key_info: Dict[str, Any], _created: int) -> State:
    result, failed = _read(gateway, "archon__get_job", {"job_id": ref}, key_info)
    if result.get("status") == "running":
        return "working", "Der Agent arbeitet noch.", None
    return "completed", "Fertig.", _call_result(result, failed)


def _kanban_state(gateway: Any, ref: str, key_info: Dict[str, Any], _created: int) -> State:
    result, failed = _read(gateway, "archon__get_task", {"task_id": ref}, key_info)
    if failed:
        return "completed", "Aufgabe nicht lesbar.", _call_result(result, True)
    task = result.get("task") or {}
    status = str(task.get("status") or "").lower()
    if status in ("cancelled", "archived"):
        return "cancelled", "Die Aufgabe wurde abgebrochen.", None
    if task.get("waits_for_human") or str(task.get("block_kind") or "") in ("approval", "hitl_gate"):
        return "working", "Wartet auf eine Entscheidung in Archon.", None
    if status in ("done", "review"):
        message = "Fertig." if status == "done" else "Ergebnis liegt zur Prüfung vor."
        return "completed", message, _call_result(result, False)
    if status in ("failed", "blocked"):
        return "completed", f"Die Aufgabe steht auf '{status}'.", _call_result(result, True)
    return "working", f"Status der Aufgabe: {status}.", None


def _run_state(gateway: Any, ref: str, key_info: Dict[str, Any], created: int) -> State:
    result, failed = _read(gateway, "archon__get_workflow_run", {"run_id": ref}, key_info)
    if result.get("error_code") == "RUN_NOT_FOUND" and time.time() - created < _RUN_STARTUP_SECONDS:
        return "working", "Der Lauf wird angelegt.", None
    if failed:
        return "completed", "Lauf nicht lesbar.", _call_result(result, True)
    status = str((result.get("run") or {}).get("status") or "").lower()
    if status == "cancelled":
        return "cancelled", "Der Lauf wurde abgebrochen.", None
    if status in ("completed", "failed"):
        return "completed", f"Lauf beendet: {status}.", _call_result(result, status == "failed")
    if status == "paused":
        return "working", f"Der Lauf {ref} wartet auf eine Entscheidung in Archon.", None
    return "working", f"Status des Laufs: {status}.", None


_STATES = {"job": _job_state, "kanban": _kanban_state, "run": _run_state}


def _task(task_id: str, kind: str, created: int, status: str, message: str) -> Dict[str, Any]:
    def iso(stamp: float) -> str:
        return datetime.datetime.fromtimestamp(stamp, datetime.timezone.utc).isoformat()

    return {"taskId": task_id, "status": status, "statusMessage": message, "createdAt": iso(created),
            "lastUpdatedAt": iso(time.time()), "ttlMs": _TTL_MS[kind], "pollIntervalMs": POLL_MS}


# ----------------------------------------------------------------------
# tools/call -> Auftrag, tasks/* -> Stand
# ----------------------------------------------------------------------
def _target(tool: str, args: Mapping[str, Any], result: Mapping[str, Any]) -> Optional[Tuple[str, str]]:
    status = result.get("status")
    if status == "running" and result.get("job_id"):
        return "job", str(result["job_id"])
    if status != "success":
        return None
    if tool == "archon__start_task":
        return "kanban", str(args.get("task_id") or "")
    if tool in ("archon__run_workflow_template", "archon__resume_workflow_run") and result.get("run_id"):
        return "run", str(result["run_id"])
    return None


def as_task(payload: Mapping[str, Any], key_info: Mapping[str, Any], response: Dict[str, Any]) -> Dict[str, Any]:
    """Ersetzt die Antwort eines gestarteten langen Aufrufs durch ``CreateTaskResult``."""
    call = response.get("result")
    if not client_supports(payload) or not call or call.get("isError"):
        return response
    params = payload.get("params") or {}
    try:
        result = json.loads(call["content"][0]["text"])
    except (KeyError, IndexError, TypeError, ValueError):
        return response
    if not isinstance(result, dict):
        return response
    target = _target(str(params.get("name") or ""), params.get("arguments") or {}, result)
    if target is None:
        return response
    kind, ref = target
    task_id = make_task_id(kind, ref, str(key_info.get("key_id") or ""))
    task = _task(task_id, kind, int(time.time()), "working", f"{_LABELS[kind]} {ref} gestartet.")
    return {**response, "result": {"resultType": "task", **task}}


def _error(request_id: Any, code: int, message: str, data: Any = None) -> Dict[str, Any]:
    error: Dict[str, Any] = {"code": code, "message": message}
    if data is not None:
        error["data"] = data
    return {"jsonrpc": "2.0", "id": request_id, "error": error}


def handle(gateway: Any, payload: Mapping[str, Any], key_info: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """``tasks/get``, ``tasks/update`` und ``tasks/cancel``."""
    method, request_id = str(payload.get("method")), payload.get("id")
    if request_id is None:
        return None
    if method not in _METHODS:
        return _error(request_id, -32601, f"Method not found: '{method}'")
    if not client_supports(payload):
        return _error(request_id, MISSING_CAPABILITY, "Missing required client capability",
                      {"requiredCapabilities": {"extensions": {EXTENSION: {}}}})
    task_id = str((payload.get("params") or {}).get("taskId") or "")
    known = read_task_id(task_id, str(key_info.get("key_id") or ""))
    if known is None:
        return _error(request_id, -32602, "Unbekannte oder abgelaufene taskId.")
    kind, ref, created = known
    if method == "tasks/get":
        status, message, result = _STATES[kind](gateway, ref, key_info, created)
        task = _task(task_id, kind, created, status, message)
        if result is not None:
            task["result"] = result
        return {"jsonrpc": "2.0", "id": request_id, "result": task}
    # Abbrechen ist laut Vorgabe nur eine Bitte. Es gelten die normalen Rechte
    # von archon__cancel_task (admin_full); ohne sie laeuft die Aufgabe weiter.
    if method == "tasks/cancel" and kind == "kanban":
        gateway.execute_tool("archon__cancel_task", {"task_id": ref, "reason": "MCP tasks/cancel"}, key_info)
    return {"jsonrpc": "2.0", "id": request_id, "result": {}}
