"""Ausfuehrung der MCP-Steuer-Werkzeuge ueber dieselben Funktionen wie die Oberflaeche.

Das Gateway ruft diese Funktionen aus einem Arbeits-Thread auf, erst nach Rechte-,
Freigabe- und ToolRuntime-Pruefung. Async-Fachfunktionen laufen auf dem Event-Loop
der App (``bind_loop``), weil sie dort Hintergrund-Tasks starten.
"""

from __future__ import annotations

import asyncio
import json
import os
from typing import Any, Callable, Coroutine, Dict, List, Optional

from fastapi import HTTPException
from fastapi.responses import JSONResponse

from backend import mcp_generic, mcp_rights
from backend.mcp_catalog import Catalog
from backend.mcp_control_tools import configure_actions, job_store
from backend.tool_output_firewall import unwrap_tool_output

Args = Dict[str, Any]
Result = Dict[str, Any]

# So lange wartet ein Aufruf auf das Ergebnis, bevor er eine job_id liefert.
# Unter dem ueblichen 60-Sekunden-Limit der MCP-Clients.
JOB_WAIT_SECONDS = float(os.environ.get("ARCHON_MCP_JOB_WAIT_SECONDS", "45"))
_TEXT_LIMIT = 600
_NODE_TEXT_LIMIT = 20_000
_FILE_CHUNK = 16_000  # passt in die Buendel der Ausgabe-Firewall

_loop: Optional[asyncio.AbstractEventLoop] = None
_app: Any = None
_catalog: Optional[Catalog] = None


def bind_loop(loop: asyncio.AbstractEventLoop, app: Any = None) -> None:
    global _loop, _app, _catalog
    _loop = loop
    if app is not None and app is not _app:
        _app, _catalog = app, None


def _functions() -> Catalog:
    global _catalog
    if _app is None:
        raise RuntimeError("Archon ist noch nicht bereit.")
    if _catalog is None:
        _catalog = Catalog(_app.openapi())
    return _catalog


def _await(coro: Coroutine[Any, Any, Any]) -> Any:
    if _loop is None or not _loop.is_running():
        coro.close()
        raise RuntimeError("Archon ist noch nicht bereit.")
    return asyncio.run_coroutine_threadsafe(coro, _loop).result()


def _actor(key_info: Args) -> str:
    return f"mcp-key:{key_info.get('key_id') or 'unknown'}"


def _error(code: str, message: str) -> Result:
    return {"status": "error", "error_code": code, "message": message}


def _detail_text(detail: Any) -> str:
    return detail if isinstance(detail, str) else json.dumps(detail, ensure_ascii=False)


def _guarded(action: Callable[[Args, Args], Any]) -> Callable[[Args, Args], Result]:
    """Fachfehler der Router als Werkzeug-Ergebnis melden statt als Absturz."""

    def run(args: Args, key_info: Args) -> Result:
        try:
            result = action(args, key_info)
        except HTTPException as exc:
            return _error(f"HTTP_{exc.status_code}", _detail_text(exc.detail))
        except Exception as exc:
            return _error("ACTION_FAILED", f"{type(exc).__name__}: {exc}")
        if isinstance(result, JSONResponse):
            return dict(json.loads(bytes(result.body)))
        return result if isinstance(result, dict) else {"status": "success", "result": result}

    return run


def _short(value: Any, limit: int = _TEXT_LIMIT) -> Any:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, default=str)
    if len(text) <= limit:
        return value
    return f"{text[:limit]} … [gekürzt, {len(text)} Zeichen]"


def _pick(row: Any, keys: tuple[str, ...]) -> Result:
    return {k: _short(row[k]) for k in keys if row.get(k) not in (None, "")}


# ----------------------------------------------------------------------
# Lesen
# ----------------------------------------------------------------------
def _overview(_args: Args, key_info: Args) -> Result:
    from archon.core.mission_control import _load_mission_control_data
    from archon.routers.operations_approvals import list_open_requests
    from backend.for_you import human_inbox

    tasks = _load_mission_control_data().get("tasks", [])
    running = [t for t in tasks if t.get("status") == "in_progress"]
    inbox = human_inbox(_actor(key_info), list_open_requests(), str(key_info.get("tenant_id") or "default"))
    waiting, attention = inbox["decisions"], inbox["attention"]
    runs = [r for r in _runs(50) if r.get("status") in ("running", "paused")]
    return {
        "status": "success",
        "running_tasks": [_pick(t, ("id", "title", "agent_id", "started_at")) for t in running[:20]],
        "running_tasks_total": len(running),
        "waiting_for_human": [{**i, "title": _short(i["title"])} for i in waiting[:20]],
        "waiting_for_human_total": len(waiting),
        "needs_attention": attention[:20],
        "needs_attention_total": len(attention),
        "active_workflow_runs": runs[:20],
    }


def _get_task(args: Args, _key: Args) -> Result:
    from backend.operations_api import get_task_details

    data = get_task_details(args["task_id"])
    task = data["task"]
    return {
        "status": "success",
        "task": {
            **_pick(task, ("id", "title", "assignee", "status", "priority", "created_at", "started_at",
                           "completed_at", "block_kind")),
            "body": _short(task.get("body") or "", 4000),
            "result": _short(unwrap_tool_output(task.get("result") or ""), 8000),
            "waits_for_human": str((task.get("decision") or {}).get("status") or "").strip().lower() == "offen",
        },
        "comments": [_pick(c, ("author", "body", "created_at")) for c in data["comments"][-10:]],
        "events": [_pick(e, ("kind", "payload", "created_at")) for e in data["events"][-10:]],
        "subtasks": [_pick(s, ("child_id", "title")) for s in data["subtasks"]],
    }


def _list_tasks(args: Args, _key: Args) -> Result:
    from backend.operations_kanban_crud import list_kanban_tasks

    status = str(args.get("status") or "all")
    columns = list_kanban_tasks()["columns"]
    rows = [t for name, tasks in columns.items() if status in ("all", name) for t in tasks]
    rows.sort(key=lambda t: str(t.get("created_at") or ""), reverse=True)
    keys = ("id", "title", "assignee", "status", "priority", "created_at")
    limit = max(1, min(int(args.get("limit") or 20), 100))
    return {"status": "success", "total": len(rows), "count": len(rows[:limit]),
            "tasks": [_pick(t, keys) for t in rows[:limit]]}


def _list_task_files(args: Args, _key: Args) -> Result:
    from backend.operations_api import get_kanban_project_files

    try:
        files = get_kanban_project_files(args["task_id"])["files"]
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
        return {"status": "success", "total": 0, "files": [], "note": str(exc.detail)}
    return {"status": "success", "total": len(files),
            "files": [{"path": f["path"], "size": f["size"]} for f in files[:100]]}


def _get_task_file(args: Args, _key: Args) -> Result:
    from backend.operations_api import _build_projects_deps, _read_kanban_project_file_text

    data = _read_kanban_project_file_text(args["task_id"], args["path"], _build_projects_deps())
    start = int(args.get("offset") or 0)
    end = start + _FILE_CHUNK
    result = {"status": "success", "path": args["path"], "size": data["size"],
              "content": data["content"][start:end]}
    if end < len(data["content"]):
        result["next_offset"] = end
    return result


def _profiles() -> List[Result]:
    from archon.core.profiles import api_get_hermes_profiles

    return [p for p in api_get_hermes_profiles() if isinstance(p, dict)]


def _list_agents(args: Args, _key: Args) -> Result:
    query = str(args.get("query") or "").strip().lower()
    status = str(args.get("status") or "all")
    hits = []
    for prof in _profiles():
        haystack = " ".join(str(prof.get(k) or "") for k in ("id", "name", "person_name")).lower()
        if query in haystack and status in ("all", str(prof.get("status") or "active").lower()):
            hits.append(_pick(prof, ("id", "name", "person_name", "category", "status", "provider", "model")))
    limit = int(args.get("limit") or 20)
    return {"status": "success", "total": len(hits), "agents": hits[:limit]}


def _list_templates(_args: Args, _key: Args) -> Result:
    from backend.workflow_templates import list_workflow_templates

    return {"status": "success", "templates": [
        {**_pick(t, ("id", "title", "category", "description")), "inputs": t.get("inputs") or []}
        for t in list_workflow_templates()
    ]}


def _runs(limit: int) -> List[Result]:
    from backend.workflow_dag_runner import list_workflow_runs

    keys = ("run_id", "workflow_id", "status", "created_at", "updated_at", "total_cost_usd")
    return [_pick(r, keys) for r in list_workflow_runs(limit=limit)]


def _list_runs(args: Args, _key: Args) -> Result:
    status = str(args.get("status") or "").strip().lower()
    limit = int(args.get("limit") or 20)
    runs = [r for r in _runs(200) if not status or r.get("status") == status]
    return {"status": "success", "runs": runs[:limit]}


def _get_run(args: Args, _key: Args) -> Result:
    from backend.workflow_dag_runner import get_workflow_run

    run = get_workflow_run(args["run_id"])
    if run is None:
        return _error("RUN_NOT_FOUND", f"Lauf '{args['run_id']}' gibt es nicht.")
    only = str(args.get("node_id") or "")
    if only and only not in run["nodes"]:
        return _error("NODE_NOT_FOUND", f"Schritt '{only}' gibt es in diesem Lauf nicht.")
    limit = _NODE_TEXT_LIMIT if only else _TEXT_LIMIT
    outputs = unwrap_tool_output({nid: node["output"] for nid, node in run["nodes"].items()})
    return {
        "status": "success",
        "run": _pick(run, ("run_id", "workflow_id", "status", "total_cost_usd", "created_at", "updated_at")),
        "nodes": {
            nid: {"status": node["status"], "output": _short(outputs[nid], limit)}
            for nid, node in run["nodes"].items() if not only or nid == only
        },
    }


def _list_topics(_args: Args, _key: Args) -> Result:
    from backend.topic_suggestions import overview

    data = overview()
    return {"status": "success", "day": data["day"], "is_today": data["is_today"],
            "search": {"status": data["status"], "message": data["message"]},
            "open": data["open"], "parked": data["parked"]}


def _waiting_runs(owner: str) -> List[Result]:
    """Laeufe dieses Zugangs, die an einem Haltepunkt auf den Menschen warten."""
    from backend.for_you import list_for_you
    from backend.workflow_dag_runner import get_workflow_run

    waiting = []
    for item in list_for_you():
        run = get_workflow_run(item["run_id"]) if item.get("run_id") else None
        if run and run["dag"].get("started_by") == owner:
            waiting.append({"id": item["id"], "title": _short(item["topic"] or item["title"]), "domain": "workflow",
                            "status": "pending", "run_id": item["run_id"], "created_at": item["created_at"]})
    return waiting


def _my_approvals(args: Args, key_info: Args) -> Result:
    from backend.approval_policy_engine import approval_engine

    own = f"mcp:{key_info.get('key_id', 'unknown')}"
    wanted = str(args.get("request_id") or "")
    if wanted:
        row = approval_engine.get_request(wanted)
        rows = [row] if row else []
    else:
        rows = approval_engine.get_requests()
    keys = ("id", "title", "domain", "status", "rejected_reason", "created_at", "expires_at")
    mine = [_pick(r, keys) for r in rows if r.get("reference_id") == own]
    mine = [w for w in _waiting_runs(_actor(key_info)) if wanted in ("", w["id"], w["run_id"])] + mine
    if wanted and not mine:
        return _error("APPROVAL_NOT_FOUND", "Diesen Antrag gibt es für diesen Zugang nicht.")
    return {"status": "success", "approvals": mine[: int(args.get("limit") or 20)]}


def _get_job(args: Args, key_info: Args) -> Result:
    return job_store.get(_actor(key_info), args["job_id"])


# ----------------------------------------------------------------------
# Vorpruefungen (laufen vor dem Freigabe-Antrag)
# ----------------------------------------------------------------------
def _known_agent(args: Args, _key: Args) -> Result:
    if any(p.get("id") == args["agent_id"] for p in _profiles()):
        return {}
    return _error("AGENT_NOT_FOUND", f"Agent '{args['agent_id']}' gibt es nicht. Siehe archon__list_agents.")


def _usable_agent(args: Args, _key: Args) -> Result:
    from archon.routers._profile_lock import ensure_id_unlocked

    problem = _known_agent(args, _key)
    if not problem:
        ensure_id_unlocked(args["agent_id"])
    return problem


def _creatable_task(args: Args, _key: Args) -> Result:
    return _known_agent({"agent_id": args["assignee"]}, _key) if args.get("assignee") else {}


def _startable_task(args: Args, _key: Args) -> Result:
    from backend.operations_api import get_task_details
    from scripts.archon_mcp_server import human_gate_reason

    task = get_task_details(args["task_id"])["task"]
    reason = human_gate_reason(args["task_id"], task)
    if reason:
        return _error("WAITS_FOR_HUMAN", reason)
    if task.get("status") in ("in_progress", "done", "failed", "archived", "cancelled"):
        return _error("NOT_STARTABLE", f"Die Aufgabe hat den Status '{task['status']}'.")
    return {}


def _movable_task(args: Args, _key: Args) -> Result:
    if args["status"] == "in_progress":
        return _error("USE_START_TASK", "Zum Starten bitte archon__start_task verwenden.")
    from backend.operations_api import get_task_details
    from scripts.archon_mcp_server import human_gate_reason

    task = get_task_details(args["task_id"])["task"]
    reason = human_gate_reason(args["task_id"], task)
    if reason:
        return _error("WAITS_FOR_HUMAN", reason)
    if args["status"] == "ready" and task.get("status") in ("review", "failed", "blocked", "done"):
        return _error("USE_START_TASK", "Das würde die Aufgabe neu ausführen. Bitte archon__start_task verwenden.")
    return {}


def _cancellable_task(args: Args, _key: Args) -> Result:
    from backend.operations_api import get_task_details
    from scripts.archon_mcp_server import human_gate_reason

    reason = human_gate_reason(args["task_id"], get_task_details(args["task_id"])["task"])
    return _error("WAITS_FOR_HUMAN", reason) if reason else {}


def _resumable_run(args: Args, _key: Args) -> Result:
    from backend.workflow_dag_runner import get_workflow_run

    run = get_workflow_run(args["run_id"])
    if run is None:
        return _error("RUN_NOT_FOUND", f"Lauf '{args['run_id']}' gibt es nicht.")
    if run["status"] not in ("paused", "running"):
        return _error("NOT_RESUMABLE", f"Der Lauf hat den Status '{run['status']}'.")
    return {}


# ----------------------------------------------------------------------
# Steuern
# ----------------------------------------------------------------------
def _create_task(args: Args, key_info: Args) -> Result:
    """Legt die Aufgabe im Board an, ohne sie zu starten (Spalte ``todo``)."""
    from backend.operations_kanban_crud import TaskCreateRequest, create_kanban_task_impl

    request = TaskCreateRequest(
        title=args["title"], body=args.get("body") or "", assignee=args.get("assignee") or None,
        priority=args.get("priority") if args.get("priority") is not None else 2,
    )
    result = create_kanban_task_impl(request, _actor(key_info))
    return _pick(result, ("status", "task_id", "title", "assigned_to", "reason"))


def _add_comment(args: Args, key_info: Args) -> Result:
    from backend.operations_api import (
        _build_kanban_meta_deps,
        _insert_task_comment,
        get_task_details,
    )

    get_task_details(args["task_id"])  # 404, wenn es die Aufgabe nicht gibt
    author = f"MCP: {key_info.get('name') or key_info.get('key_id')}"
    return dict(_insert_task_comment(args["task_id"], author, args["body"], _build_kanban_meta_deps()))


def _set_task_status(task_id: str, status: str, key_info: Args) -> Result:
    from backend.operations_kanban_crud import TaskStatusUpdateRequest, update_task_status_impl

    request = TaskStatusUpdateRequest(status=status, source="mcp")
    return dict(_await(update_task_status_impl(task_id, _actor(key_info), request)))


def _start_task(args: Args, key_info: Args) -> Result:
    problem = _startable_task(args, key_info)  # Stand kann sich seit dem Antrag geaendert haben
    return problem or _set_task_status(args["task_id"], "in_progress", key_info)


def _update_task_status(args: Args, key_info: Args) -> Result:
    problem = _movable_task(args, key_info)
    if problem:
        return problem
    status = "todo" if args["status"] == "ready" else args["status"]  # Name der Spalte im Kanban
    return _set_task_status(args["task_id"], status, key_info)


def _cancel_task(args: Args, key_info: Args) -> Result:
    from archon.routers.mission_control import cancel_task

    result = dict(_await(cancel_task(args["task_id"], f"{_actor(key_info)}: {args.get('reason') or 'Abbruch'}")))
    if not result["persisted"]:
        return _error("TASK_NOT_FOUND", f"Aufgabe '{args['task_id']}' wurde nicht gefunden.")
    return result


def _chat(args: Args, key_info: Args) -> Result:
    from archon.routers.agent_chat import DirectAgentChatRequest, api_direct_agent_chat

    def work() -> Result:
        request = DirectAgentChatRequest(agent_id=args["agent_id"], message=args["message"])
        answer = _guarded(lambda _a, _k: _await(api_direct_agent_chat(request)))({}, {})
        if answer.get("status") == "error":
            return answer
        return {"status": "success", **{k: answer[k] for k in ("agent_id", "agent_name", "reply", "model", "duration")}}

    return job_store.run(_actor(key_info), work, JOB_WAIT_SECONDS)


def _boardroom(args: Args, key_info: Args) -> Result:
    from scripts.archon_mcp_server import ArchonMcpServer

    clean = {k: v for k, v in args.items() if k != "hitl_approval_id"}
    return job_store.run(
        _actor(key_info),
        lambda: ArchonMcpServer().execute_tool("archon__trigger_boardroom_debate", clean),
        JOB_WAIT_SECONDS,
    )


def _run_template(args: Args, key_info: Args) -> Result:
    from backend.workflow_templates import launch_workflow_run

    inputs = args.get("inputs") or {}
    return {"status": "success", **launch_workflow_run(args["template_id"], inputs=inputs, started_by=_actor(key_info))}


def _run_program(args: Args, key_info: Args) -> Result:
    from backend.arcx_chat_runs import launch
    from backend.arcx_harness import HarnessError

    order = {**{k: args.get(k) for k in ("workspace_dir", "prompt", "model")}, "id": args["program"]}
    if args.get("max_cost_eur") is not None:
        order["max_cost_eur"] = args["max_cost_eur"]
    try:
        dag = launch(order, "default", _actor(key_info))
    except HarnessError as exc:
        return _error("PROGRAM_NOT_STARTED", str(exc))
    params = dag["nodes"][0]["plugin_params"]
    return {"status": "success", "run_id": dag["root_ticket_id"], "workspace_dir": params["workspace_dir"],
            "max_cost_eur": params["max_cost_eur"], "waits_for_human": True,
            "message": "Der Lauf wartet auf die Freigabe des Menschen in Archon unter „Freigaben“. Danach Stand und"
                       " Ergebnis mit archon__get_workflow_run und dieser run_id holen."}


def _program_changes(args: Args, _key: Args) -> Result:
    from backend import arcx_harness_apply

    try:
        found = arcx_harness_apply.preview(arcx_harness_apply.result_dir_of(args["run_id"], "auftrag"))
    except arcx_harness_apply.ApplyError as exc:
        return _error("NO_CHANGES", str(exc))
    return {"status": "success", "changes": _short({k: v for k, v in found.items() if k != "token"}, _NODE_TEXT_LIMIT)}


def _resume_run(args: Args, key_info: Args) -> Result:
    from backend.workflow_dag_runner import schedule_workflow_resume

    problem = _resumable_run(args, key_info)
    if problem:
        return problem

    async def schedule() -> None:
        schedule_workflow_resume(run_id=args["run_id"])

    _await(schedule())
    return {"status": "success", "run_id": args["run_id"], "message": "Lauf wird fortgesetzt."}


def _refresh_topics(_args: Args, _key: Args) -> Result:
    from backend.topic_suggestions import start_generation

    return {"status": "success", "search": start_generation(manual=True)}


def _find_function(args: Args, key_info: Args) -> Result:
    return mcp_generic.find(_functions(), args, key_info.get("rights") or {})


def _describe_function(args: Args, key_info: Args) -> Result:
    catalog = _functions()
    operation = catalog.get(args.get("function"))
    rights = key_info.get("rights")
    if operation is None or not mcp_rights.allows(rights, operation.access.area, operation.access.write):
        return _error("UNKNOWN_FUNCTION", "Diese Funktion gibt es für diesen Zugang nicht.")
    return {"status": "success", **catalog.describe(operation)}


def _known_function(args: Args, _key: Args) -> Result:
    problem = _functions().prepare(args)[1]
    return _error("INVALID_FUNCTION", problem) if problem else {}


def _call_function(args: Args, key_info: Args) -> Result:
    call, problem = _functions().prepare(args)
    if call is None:
        return _error("INVALID_FUNCTION", problem)
    # Bis hierher kommt ein heikler Aufruf nur mit verbrauchter Freigabe (Gateway).
    user = mcp_generic.principal(key_info, call.operation.access.sensitive)
    return job_store.run(
        _actor(key_info), lambda: _await(mcp_generic.request(_app, call, args, user)), JOB_WAIT_SECONDS
    )


def _set_agent_status(args: Args, _key: Args) -> Any:
    from archon.routers.hermes_profiles import apply_profile_status

    return apply_profile_status(args["agent_id"], args["status"])


def _set_agent_model(args: Args, key_info: Args) -> Any:
    from archon.routers.hermes_profiles import SetProfileModelRequest, apply_profile_model

    problem = _usable_agent(args, key_info)
    request = SetProfileModelRequest(provider=args["provider"], model=args["model"])
    return problem or apply_profile_model(args["agent_id"], request)


configure_actions(
    actions={name: _guarded(fn) for name, fn in {
        "archon__get_overview": _overview,
        "archon__list_tasks": _list_tasks,
        "archon__create_task": _create_task,
        "archon__get_task": _get_task,
        "archon__list_agents": _list_agents,
        "archon__list_workflow_templates": _list_templates,
        "archon__list_workflow_runs": _list_runs,
        "archon__get_workflow_run": _get_run,
        "archon__list_topics": _list_topics,
        "archon__list_my_approvals": _my_approvals,
        "archon__get_job": _get_job,
        "archon__list_task_outputs": _list_task_files,
        "archon__get_task_output": _get_task_file,
        "archon__add_task_comment": _add_comment,
        "archon__start_task": _start_task,
        "archon__update_task_status": _update_task_status,
        "archon__cancel_task": _cancel_task,
        "archon__chat_with_agent": _chat,
        "archon__trigger_boardroom_debate": _boardroom,
        "archon__run_workflow_template": _run_template,
        "archon__run_program": _run_program,
        "archon__get_program_changes": _program_changes,
        "archon__resume_workflow_run": _resume_run,
        "archon__refresh_topics": _refresh_topics,
        "archon__set_agent_status": _set_agent_status,
        "archon__set_agent_model": _set_agent_model,
        "archon__find_function": _find_function,
        "archon__describe_function": _describe_function,
        "archon__call_function": _call_function,
    }.items()},
    checks={name: _guarded(fn) for name, fn in {
        "archon__create_task": _creatable_task,
        "archon__start_task": _startable_task,
        "archon__update_task_status": _movable_task,
        "archon__cancel_task": _cancellable_task,
        "archon__chat_with_agent": _usable_agent,
        "archon__resume_workflow_run": _resumable_run,
        "archon__set_agent_status": _known_agent,
        "archon__set_agent_model": _usable_agent,
        "archon__call_function": _known_function,
    }.items()},
)
