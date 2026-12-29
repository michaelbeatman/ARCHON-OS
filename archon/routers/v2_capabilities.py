# -*- coding: utf-8 -*-
"""
archon/routers/v2_capabilities.py
=================================
Zentraler FastAPI-Router, der alle 26 neu entwickelten Archon-v2-Module
(Orchestrierung, Security, Memory, Research, Operations & Connectoren)
sauber ueber /api/v2/* mit RBAC (forbid_viewer_writes + require_admin_or_503) bereitstellt.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator  # noqa: E402

from archon.routers._module_gate import require_module as _require_module
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import (
    get_session_actor,
    require_admin_or_503,
    require_session_actor,
)

logger = logging.getLogger("archon.routers.v2_capabilities")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["archon_v2"])

# Treasury gehoert zum ERP-Bereich, die uebrigen Routen hier nicht.
_ERP_ONLY = [_ArchonDepends(_require_module("erp_alpha"))]


# --- Pydantic-v2 Payload-Modelle (Etappe 3, Teil 1) --------------------------
# Alle Modelle mit extra="ignore": bestehende Clients senden Zusatzfelder
# (created_by/user_id/...), die serverseitig aus der Session kommen.
# Verschachtelte Freiform-Strukturen (DAG, n8n-JSON, Tool-Args, Nodes/Edges)
# bleiben bewusst Dict/List, damit die Backend-Funktionen keine Felder verlieren.


class WarrantIssueRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    allowed_tools: List[str] = Field(default_factory=list, max_length=200)
    constraints: Optional[Dict[str, Any]] = None
    # backend.tool_warrants.issue_warrant begrenzt die Laufzeit hart auf 900 s.
    ttl_seconds: int = Field(default=900, ge=1, le=900)


class WarrantVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    warrant: Dict[str, Any] = Field(default_factory=dict)
    session_id: str = Field(default="", max_length=300)
    tool_name: str = Field(default="", max_length=200)
    args: Optional[Dict[str, Any]] = None


class CompartmentStoreRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    namespace: str = Field(default="default", min_length=1, max_length=200)
    content: str = Field(default="", max_length=1_000_000)
    tags: List[str] = Field(default_factory=list, max_length=100)


class PolicyBacktestRequest(BaseModel):
    """Policy-Regeln für den Flightlog-Backtester (Felder aus backend/flightlog_backtester.py)."""
    model_config = ConfigDict(extra="ignore")
    blocked_tools: List[str] = Field(default_factory=list, max_length=500)
    blocked_arg_patterns: List[str] = Field(default_factory=list, max_length=200)
    max_tokens_per_call: int = Field(default=0, ge=0, le=10_000_000)


class WorkflowDagRunRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    dag: Dict[str, Any] = Field(default_factory=dict)
    run_id: Optional[str] = Field(default=None, max_length=200)
    # KRITISCH (Audit 23.11.2026): `noop` und `gate_approvals` waren
    # client-gesteuerte HITL-/Erfolgs-Bypasses. Freigaben kommen ausschliesslich
    # aus dem verifizierten Decision-Store (archon/routers/decisions.py).


class WorkflowDagResumeRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")


class CustomPluginRegisterRequest(BaseModel):
    """Felder aus backend.workflow_node_plugins.register_custom_marketplace_plugin."""
    model_config = ConfigDict(extra="ignore")
    source_url: str = Field(default="", max_length=1000)
    github_url: str = Field(default="", max_length=1000)  # Legacy-Alias im Backend
    label: str = Field(default="", max_length=200)
    category: str = Field(default="business", max_length=50)
    description: str = Field(default="", max_length=2000)
    adapter: str = Field(default="http", max_length=30)
    icon: str = Field(default="", max_length=64)
    http_endpoint: str = Field(default="", max_length=1000)
    mcp_tool: str = Field(default="", max_length=200)


class WorkflowTemplateSaveRequest(BaseModel):
    """Kompletter Template-Payload; Nodes/Edges bleiben roh (viele optionale Felder)."""
    model_config = ConfigDict(extra="ignore")
    id: Optional[str] = Field(default=None, max_length=200)
    title: str = Field(min_length=1, max_length=300)
    category: str = Field(default="Eigene Workflows", max_length=200)
    description: str = Field(default="", max_length=5000)
    header_image: str = Field(default="", max_length=350_000)
    schedule_hint: str = Field(default="", max_length=500)
    n8n_webhook_hint: str = Field(default="", max_length=500)
    inputs: List[Dict[str, Any]] = Field(default_factory=list, max_length=200)
    max_budget_eur: Optional[float] = Field(default=None, gt=0, le=1000)
    token_budget: Optional[int] = Field(default=None, gt=0)
    nodes: List[Dict[str, Any]] = Field(default_factory=list, max_length=1000)
    edges: List[Dict[str, Any]] = Field(default_factory=list, max_length=2000)


class N8nImportRequest(BaseModel):
    """Studio schickt {workflow: <n8n-JSON>}; Rohes n8n-JSON bleibt als Fallback möglich."""
    model_config = ConfigDict(extra="ignore")
    workflow: Optional[Dict[str, Any]] = None
    title: Optional[str] = Field(default=None, max_length=300)
    # Fallback-Felder für den Import ohne "workflow"-Wrapper.
    name: Optional[str] = Field(default=None, max_length=300)
    nodes: Optional[List[Dict[str, Any]]] = None
    connections: Optional[Dict[str, Any]] = None
    settings: Optional[Dict[str, Any]] = None
    active: Optional[bool] = None
    pinData: Optional[Dict[str, Any]] = None
    tags: Optional[List[Dict[str, Any]]] = None
    versionId: Optional[str] = None
    id: Optional[str] = None


class WorkflowTemplateRunRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    inputs: Dict[str, Any] = Field(default_factory=dict)
    cron_schedule: Optional[str] = Field(default=None, max_length=500)
    n8n_webhook_url: Optional[str] = Field(default=None, max_length=1000)
    execute: bool = True


class WorkflowScheduleSaveRequest(BaseModel):
    """Felder aus backend.workflow_scheduler.upsert_schedule (Studio-Formular)."""
    model_config = ConfigDict(extra="ignore")
    id: Optional[str] = Field(default=None, max_length=200)
    template_id: str = Field(min_length=1, max_length=200)
    title: Optional[str] = Field(default=None, max_length=300)
    enabled: bool = True
    trigger_type: str = Field(default="cron", max_length=50)
    cron_expr: str = Field(default="", max_length=200)
    start_at: str = Field(default="", max_length=100)
    end_at: str = Field(default="", max_length=100)
    start_condition: str = Field(default="always", max_length=50)
    end_condition: str = Field(default="none", max_length=50)
    max_runs: Optional[int] = Field(default=None, ge=0, le=1_000_000)
    watchdog_keyword: str = Field(default="", max_length=200)
    n8n_webhook_url: str = Field(default="", max_length=1000)
    inputs: Dict[str, Any] = Field(default_factory=dict)

    @field_validator("max_runs", mode="before")
    @classmethod
    def _blank_max_runs_is_none(cls, value: Any) -> Any:
        # Das Studio sendet einen leeren Zahlen-Input als "" → keine Begrenzung.
        return None if value == "" else value


class WorkflowEventEmitRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    source: str = Field(default="manual", min_length=1, max_length=100)
    event_type: str = Field(default="manual_trigger", min_length=1, max_length=100)
    title: str = Field(default="Manuelles Event", max_length=300)
    summary: str = Field(default="", max_length=5000)
    payload: Dict[str, Any] = Field(default_factory=dict)
    correlation_id: Optional[str] = Field(default=None, max_length=200)


class EventPolicySaveRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    source: str = Field(default="", max_length=100)
    target: str = Field(default="", max_length=100)
    policy: str = Field(default="allow", max_length=50)
    # backend.workflow_scheduler.upsert_event_policy clampet auf mindestens 1.
    max_per_min: int = Field(default=20, ge=0, le=100_000)
    note: str = Field(default="", max_length=1000)


# --- M90: Signierte Tool-Warrants ---
@router.post("/api/v2/security/warrants/issue")
def api_v2_issue_warrant(request: Request, payload: WarrantIssueRequest):
    require_admin_or_503(request)
    from backend import warrant_audit as _wa
    from backend.tool_warrants import issue_warrant, register_warrant
    # Session aus der authentifizierten Identität, nicht aus dem Body —
    # sonst könnte ein Aufrufer ein Warrant für eine fremde Session binden.
    session_id = f"user:{get_session_actor(request)}"
    warrant = issue_warrant(
        session_id=session_id,
        allowed_tools=payload.allowed_tools,
        constraints=payload.constraints,
        ttl_seconds=payload.ttl_seconds,
    )
    register_warrant(warrant)
    # 05-02: Issuance ist fail-closed auditiert — kein Warrant ohne Kettenbeleg.
    _wa.audit_issued(session_id, warrant, payload.allowed_tools, payload.constraints, payload.ttl_seconds)
    return {"status": "success", "warrant": warrant, "session_id": session_id}


@router.post("/api/v2/security/warrants/verify")
def api_v2_verify_warrant(request: Request, payload: WarrantVerifyRequest):
    # Audit 23.11.2026: war ein oeffentliches Warrant-Orakel.
    require_admin_or_503(request)
    from backend import warrant_audit as _wa
    from backend.tool_warrants import verify_warrant_for_call
    result = verify_warrant_for_call(payload.warrant, payload.session_id, payload.tool_name, payload.args)
    # 05-02: Erfolg UND Ablehnung werden strukturiert signiert (ohne Secrets).
    _wa.audit_verify(f"user:{get_session_actor(request)}", payload.warrant or {}, payload.session_id, payload.tool_name, result)
    return result


# --- M79: Offline Encrypted Memory Vault ---
@router.post("/api/v2/memory/compartment/store")
def api_v2_compartment_store(request: Request, payload: CompartmentStoreRequest):
    require_admin_or_503(request)
    from backend.offline_memory_vault import store_memory
    eid = store_memory(
        namespace=payload.namespace,
        content=payload.content,
        tags=payload.tags,
    )
    return {"status": "success", "id": eid}


@router.get("/api/v2/memory/compartment/recall")
def api_v2_compartment_recall(request: Request, namespace: str = "default", query: str = "", top_k: int = 5):
    require_admin_or_503(request)
    from backend.offline_memory_vault import recall_memory
    return {"status": "success", "results": recall_memory(namespace, query, top_k=max(1, min(20, top_k)))}


# --- M83: Flightlog & Policy Backtester ---
@router.get("/api/v2/observability/flightlog/{run_id}")
def api_v2_flightlog_check(request: Request, run_id: str):
    require_admin_or_503(request)
    from backend.flightlog_backtester import detect_silent_failures

    # A8/D12: `final_status` darf nicht vom Client kommen — mit
    # `?final_status=failed` liesse sich die Silent-Failure-Erkennung
    # abschalten. Quelle ist der persistierte Run (workflow_runs) bzw. dessen
    # Abschluss-Flight-Event (`dag_run_complete.args_json.status`).
    persisted_status = ""
    final_output = ""
    try:
        from backend.workflow_dag_runner import get_workflow_run
        run = get_workflow_run(run_id)
        if run:
            persisted_status = str(run.get("status") or "")
            final_output = "\n".join(
                str(((v or {}).get("output") or {}).get("content") or "")[:400]
                for v in (run.get("nodes") or {}).values()
                if isinstance(v, dict)
            )
    except Exception as exc:
        logger.debug("[flightlog] persistierter Run nicht lesbar: %s", exc)
    if not persisted_status:
        try:
            import json as _json
            import sqlite3 as _sqlite3

            from backend.db_paths import resolve_db as _resolve_db
            with _sqlite3.connect(
                f"file:{_resolve_db('flightlog.db')}?mode=ro", uri=True, timeout=3
            ) as conn:
                row = conn.execute(
                    "SELECT args_json FROM flight_events WHERE run_id = ? "
                    "AND tool_name = 'dag_run_complete' ORDER BY id DESC LIMIT 1",
                    (run_id,),
                ).fetchone()
            if row:
                persisted_status = str(_json.loads(row[0] or "{}").get("status") or "")
        except Exception as exc:
            logger.debug("[flightlog] Flight-Event-Status nicht lesbar: %s", exc)

    # Der Detektor flaggt "gruen fehlgeschlagene" Runs nur aus der Annahme
    # heraus, dass der Run erfolgreich war. DAG-Status `completed`/`paused`
    # und fehlende Persistenz werden deshalb konservativ auf `success`
    # abgebildet; bereits sichtbare Fehlerzustaende bleiben stehen.
    final_status = (
        "success"
        if persisted_status in ("", "completed", "paused", "success")
        else persisted_status
    )
    diag = detect_silent_failures(
        run_id, final_status=final_status, final_output=final_output
    )
    status = "blocked" if diag.get("silent_failure") else "success"
    return {"status": status, **diag}


@router.post("/api/v2/observability/policy-backtest")
def api_v2_policy_backtest(request: Request, payload: PolicyBacktestRequest):
    require_admin_or_503(request)
    from backend.flightlog_backtester import backtest_policy
    return {"status": "success", **backtest_policy(payload.model_dump(exclude_none=True))}


# --- M77, M80, M92, M93: Workflows, SOPs, Freeze & Firewall ---
@router.post("/api/v2/workflows/dag/run")
async def api_v2_workflow_dag_run(request: Request, payload: WorkflowDagRunRequest):
    require_admin_or_503(request)
    from backend.workflow_dag_runner import run_workflow_dag

    # Immer der echte Agenten-Executor. Ein client-gesteuerter Trockenlauf oder
    # client-gesteuerte Gate-Freigaben sind nicht zulaessig (Audit 23.11.2026).
    res = await run_workflow_dag(
        dag_def=payload.dag,
        executor_fn=None,
        run_id=payload.run_id,
    )
    # Vorgabe 1: ehrlicher Status — kein pauschales "success" mehr.
    # Top-Level "status" entspricht dem Run-Status ("completed"/"paused"/"failed"/"already_running");
    # "dag_status" spiegelt ihn fuer Konsumenten, die das alte Feld-Framework erwarten.
    dag_status = str(res.get("status") or "failed")
    rest = {k: v for k, v in res.items() if k != "status"}
    return {"status": dag_status, "dag_status": dag_status, **rest}


@router.get("/api/v2/workflows/dag/runs/{run_id}")
async def api_v2_workflow_dag_run_status(request: Request, run_id: str):
    require_admin_or_503(request)
    from backend.workflow_dag_runner import get_workflow_run
    run = await asyncio.to_thread(get_workflow_run, run_id)
    if not run:
        raise HTTPException(status_code=404, detail=f"Workflow run '{run_id}' not found")
    return {"status": "ok", "run": run}


@router.get("/api/v2/workflows/dag/runs")
async def api_v2_workflow_dag_runs_list(request: Request, limit: int = 50):
    require_admin_or_503(request)
    from backend.workflow_dag_runner import list_workflow_runs
    return {"status": "ok", "runs": await asyncio.to_thread(list_workflow_runs, limit=limit)}


@router.post("/api/v2/workflows/dag/runs/{run_id}/resume")
async def api_v2_workflow_dag_resume(request: Request, run_id: str, payload: WorkflowDagResumeRequest = WorkflowDagResumeRequest()):
    require_admin_or_503(request)
    from backend.workflow_dag_runner import get_workflow_run
    existing = await asyncio.to_thread(get_workflow_run, run_id)
    if not existing:
        raise HTTPException(status_code=404, detail=f"Workflow run '{run_id}' not found")
    # "failed": der Kernel erlaubt den ausdruecklichen zweiten Versuch, fertige Schritte bleiben.
    if existing.get("status") not in ("paused", "running", "failed"):
        return {"status": "already_terminal", "run": existing}
    # Resume laeuft als Hintergrund-Task: Agenten-Knoten brauchen Minuten, die Route blockiert nicht.
    # Vorgabe 3: schedule_workflow_resume (sync, legt nur einen Task an — nicht blockierend).
    # schedule_workflow_resume ist der produktive, nicht-blockierende Pfad
    # (backend/dag_resume.py, re-exportiert aus workflow_dag_runner). Der
    # fruehere ImportError-Fallback rief ein nicht importiertes Symbol auf und
    # war toter Code — entfernt statt ihn weiter zu schleppen.
    try:
        from backend.workflow_dag_runner import schedule_workflow_resume
        schedule_workflow_resume(run_id=run_id)
    except Exception as e:
        logger.error(f"[v2 dag resume] Resume fuer {run_id} fehlgeschlagen: {e}")
        raise HTTPException(status_code=500, detail=f"resume scheduling failed: {e}") from e
    return {"status": "resume_scheduled", "run_id": run_id, "prior_status": existing.get("status")}


@router.get("/api/v2/workflows/templates")
async def api_v2_workflow_templates_list(request: Request):
    require_admin_or_503(request)
    from backend.workflow_templates import agent_aliases_in, list_workflow_templates
    templates = await asyncio.to_thread(list_workflow_templates)
    return {"status": "ok", "templates": templates, "agent_aliases": agent_aliases_in(templates)}


@router.get("/api/v2/workflows/node-plugins")
async def api_v2_workflow_node_plugins(request: Request):
    require_admin_or_503(request)
    from backend.workflow_node_plugins import list_workflow_node_plugins
    return {"status": "ok", "plugins": await asyncio.to_thread(list_workflow_node_plugins)}


@router.get("/api/v2/workflows/node-plugins/marketplace")
async def api_v2_workflow_node_plugins_marketplace(request: Request):
    require_admin_or_503(request)
    from backend.workflow_node_plugins import list_marketplace_plugins
    return {"status": "ok", "items": await asyncio.to_thread(list_marketplace_plugins)}


@router.post("/api/v2/workflows/node-plugins/marketplace/{plugin_id}/install")
async def api_v2_workflow_node_plugin_install(request: Request, plugin_id: str):
    require_admin_or_503(request)
    from backend.workflow_node_plugins import install_marketplace_plugin
    try:
        res = await asyncio.to_thread(install_marketplace_plugin, plugin_id)
        return res
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        ) from exc


@router.delete("/api/v2/workflows/node-plugins/marketplace/{plugin_id}")
async def api_v2_workflow_node_plugin_uninstall(request: Request, plugin_id: str):
    require_admin_or_503(request)
    from backend.workflow_node_plugins import uninstall_marketplace_plugin
    try:
        return await asyncio.to_thread(uninstall_marketplace_plugin, plugin_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        ) from exc


@router.post("/api/v2/workflows/node-plugins/marketplace/custom")
async def api_v2_workflow_node_plugin_register_custom(request: Request, payload: CustomPluginRegisterRequest):
    require_admin_or_503(request)
    from backend.workflow_node_plugins import register_custom_marketplace_plugin
    try:
        return await asyncio.to_thread(register_custom_marketplace_plugin, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        ) from exc


@router.post("/api/v2/workflows/templates")
async def api_v2_workflow_templates_save(request: Request, payload: WorkflowTemplateSaveRequest):
    require_admin_or_503(request)
    from backend.workflow_templates import save_workflow_template
    try:
        tpl = await asyncio.to_thread(save_workflow_template, payload.model_dump(exclude_none=True))
        return {"status": "ok", "template": tpl}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        )


@router.post("/api/v2/workflows/templates/import-n8n")
async def api_v2_workflow_templates_import_n8n(request: Request, payload: N8nImportRequest):
    require_admin_or_503(request)
    from backend.workflow_templates import import_n8n_workflow_json
    try:
        n8n_json = payload.workflow
        if not isinstance(n8n_json, dict):
            # Fallback: rohes n8n-JSON direkt im Body (ohne "workflow"-Wrapper).
            n8n_json = payload.model_dump(exclude_none=True, exclude={"workflow", "title"})
        tpl = await asyncio.to_thread(import_n8n_workflow_json, n8n_json, title_override=payload.title)
        return {"status": "ok", "template": tpl}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        )


@router.delete("/api/v2/workflows/templates/{tpl_id}")
async def api_v2_workflow_templates_delete(request: Request, tpl_id: str):
    require_admin_or_503(request)
    from backend.workflow_templates import delete_workflow_template
    deleted = await asyncio.to_thread(delete_workflow_template, tpl_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Custom template not found or built-in")
    return {"status": "ok", "deleted": tpl_id}


@router.post("/api/v2/workflows/templates/{tpl_id}/run")
async def api_v2_workflow_templates_run(request: Request, tpl_id: str, payload: WorkflowTemplateRunRequest = WorkflowTemplateRunRequest()):
    require_admin_or_503(request)
    from backend.workflow_templates import launch_workflow_run
    try:
        res = await asyncio.to_thread(
            launch_workflow_run,
            tpl_id=tpl_id,
            inputs=payload.inputs,
            cron_schedule=payload.cron_schedule,
            n8n_webhook_url=payload.n8n_webhook_url,
            execute=payload.execute,
        )
        return {"status": "success", **res}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/api/v2/workflows/schedules")
async def api_v2_workflow_schedules_list(request: Request, template_id: Optional[str] = None):
    require_admin_or_503(request)
    from backend.workflow_scheduler import list_schedules
    return {"status": "ok", "schedules": await asyncio.to_thread(list_schedules, template_id=template_id)}


@router.post("/api/v2/workflows/schedules")
async def api_v2_workflow_schedules_save(request: Request, payload: WorkflowScheduleSaveRequest):
    require_admin_or_503(request)
    from backend.workflow_scheduler import upsert_schedule
    try:
        sched = await asyncio.to_thread(upsert_schedule, payload.model_dump(exclude_none=True))
        return {"status": "ok", "schedule": sched}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        )


@router.delete("/api/v2/workflows/schedules/{schedule_id}")
async def api_v2_workflow_schedules_delete(request: Request, schedule_id: str):
    require_admin_or_503(request)
    from backend.workflow_scheduler import delete_schedule
    if not await asyncio.to_thread(delete_schedule, schedule_id):
        raise HTTPException(status_code=404, detail="Schedule not found")
    return {"status": "ok", "deleted": schedule_id}


@router.get("/api/v2/workflows/events")
async def api_v2_workflow_events_list(request: Request, limit: int = 100, source: Optional[str] = None):
    require_admin_or_503(request)
    from backend.workflow_scheduler import list_workflow_events
    return {"status": "ok", "events": await asyncio.to_thread(list_workflow_events, limit=limit, source=source)}


@router.post("/api/v2/workflows/events/emit")
async def api_v2_workflow_events_emit(request: Request, req: WorkflowEventEmitRequest):
    require_admin_or_503(request)
    from backend.workflow_scheduler import dispatch_workflow_event
    res = await asyncio.to_thread(
        dispatch_workflow_event,
        source=req.source,
        event_type=req.event_type,
        title=req.title,
        summary=req.summary,
        payload=req.payload,
        correlation_id=req.correlation_id,
    )
    return {"status": "ok", **res}


@router.get("/api/v2/workflows/event-policies")
async def api_v2_workflow_event_policies_list(request: Request):
    require_admin_or_503(request)
    from backend.workflow_scheduler import (
        EVENT_BUS_SOURCES,
        EVENT_BUS_TARGETS,
        list_event_policies,
        template_targets,
    )
    from backend.workflow_templates import list_workflow_templates
    templates = await asyncio.to_thread(list_workflow_templates)
    return {
        "template_targets": template_targets([t["id"] for t in templates]),
        "status": "ok",
        "sources": EVENT_BUS_SOURCES,
        "targets": EVENT_BUS_TARGETS,
        "policies": await asyncio.to_thread(list_event_policies),
    }


@router.post("/api/v2/workflows/event-policies")
async def api_v2_workflow_event_policies_save(request: Request, payload: EventPolicySaveRequest):
    require_admin_or_503(request)
    from backend.workflow_scheduler import upsert_event_policy
    rule = await asyncio.to_thread(
        upsert_event_policy,
        source=payload.source,
        target=payload.target,
        policy=payload.policy,
        max_per_min=payload.max_per_min,
        note=payload.note,
    )
    return {"status": "ok", "rule": rule}


@router.post("/api/v2/workflows/events/{event_id}/replay")
async def api_v2_workflow_event_replay(request: Request, event_id: str):
    require_admin_or_503(request)
    from backend.workflow_scheduler import replay_workflow_event
    try:
        res = await asyncio.to_thread(replay_workflow_event, event_id)
        return {"status": "ok", **res}
    except KeyError:
        raise HTTPException(status_code=404, detail="Event not found")


# --- Etappe 4: Pydantic-v2-Requestmodelle fuer /api/v2/treasury/* bis Dateiende ---
# Import und Modelle stehen bewusst erst hier (nach Etappe 3), damit der
# parallel bearbeitete Kopf der Datei nicht angefasst wird.
from pydantic import BaseModel, ConfigDict, Field, field_validator  # noqa: E402


class TreasuryAccountSaveRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=200)
    account_type: str = Field(default="bank", max_length=40)
    custody_mode: str = Field(default="", max_length=40)
    allowlist: List[str] = Field(default_factory=list)
    id: Optional[str] = Field(default=None, max_length=120)
    currency: str = Field(default="EUR", max_length=10)
    balance: float = Field(default=0.0, ge=0, le=1e15)
    identifier: str = Field(default="", max_length=200)
    per_tx_limit: float = Field(default=0.0, ge=0, le=1e15)
    daily_limit: float = Field(default=0.0, ge=0, le=1e15)
    active: bool = True
    # Nur serverseitig ausgewertet (HITL-Proof), nie an upsert_account durchgereicht.
    passkey_proof_token: Optional[str] = None

    @field_validator("allowlist", mode="before")
    @classmethod
    def _allowlist_from_csv(cls, value: Any) -> Any:
        """Alt-Clients senden die Allowlist als 'a,b,c' — Normalisierung wie im Backend."""
        if isinstance(value, str):
            return [x.strip() for x in value.split(",") if x.strip()]
        return value


class TreasuryPaymentRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    account_id: str = Field(min_length=1, max_length=120)
    amount: float = Field(gt=0, le=1e15)
    direction: str = Field(default="out", max_length=10)
    recipient: str = Field(default="", max_length=300)
    purpose: str = Field(default="", max_length=500)
    category: str = Field(default="Sonstiges", max_length=120)
    requested_by: Optional[str] = Field(default=None, max_length=120)
    idempotency_key: Optional[str] = Field(default=None, max_length=200)
    is_agent_request: bool = False


class TreasuryPaymentApproveRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    passkey_proof_token: Optional[str] = None


class TreasuryPaymentRejectRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    reason: str = Field(default="", max_length=1000)


class ToolOutputGuardRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    tool_name: str = Field(default="tool", max_length=200)
    output: Any = ""
    max_chars: int = Field(default=8000, ge=1, le=1_000_000)


class ReceiptHtmlRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    task_id: str = Field(default="t-0", max_length=120)
    title: str = Field(default="Session Receipt", max_length=300)
    original_ask: str = Field(default="", max_length=20_000)
    events: List[Dict[str, Any]] = Field(default_factory=list)


class ResearchTriangulateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    topic: str = Field(default="Research", max_length=300)
    summary: str = Field(default="", max_length=20_000)
    sources: List[Dict[str, Any]] = Field(default_factory=list)


class CalendarGridRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    events: List[Dict[str, Any]] = Field(default_factory=list)
    view: str = Field(default="week", max_length=20)
    anchor_date: Optional[str] = Field(default=None, max_length=40)


class CalendarSyncRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    local_events: List[Dict[str, Any]] = Field(default_factory=list)
    remote_events: List[Dict[str, Any]] = Field(default_factory=list)


class ContractDiffRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    old_text: str = Field(default="", max_length=2_000_000)
    new_text: str = Field(default="", max_length=2_000_000)


class ContractDeadlinesScanRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    contracts: List[Dict[str, Any]] = Field(default_factory=list)


class PortalLinkCreateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    offer_id: str = Field(default="", max_length=120)
    title: str = Field(default="Angebot", max_length=300)
    password: str = Field(default="", max_length=200)
    ttl_hours: int = Field(default=72, ge=1, le=8760)


class ClientDecisionSubmitRequest(BaseModel):
    """D04/MED (EU AI Act Art. 50): Produktiv-Payload fuer die Client-Entscheidung.

    ``ai_disclosure_shown`` bestaetigt die explizite UI-Bestaetigung;
    ``ai_disclosure_token`` ist der vom Server bei Link-Erzeugung signierte
    Wert. Beides zusammen ersetzt das bisher tote ``submit_client_decision()``.
    """
    model_config = ConfigDict(extra="ignore")
    token: str = Field(min_length=1, max_length=200)
    decision: str = Field(min_length=1, max_length=40)
    comment: str = Field(default="", max_length=4000)
    password: str = Field(default="", max_length=200)
    terms_accepted: bool = False
    ai_disclosure_shown: bool = False
    ai_disclosure_token: str = Field(default="", max_length=200)
    # D04/MED: Nonce/Session-Bindung der Art.-50-Bestaetigung (Einmal-Token).
    ai_disclosure_nonce: str = Field(default="", max_length=128)
    ai_disclosure_session: str = Field(default="", max_length=128)
    client_ip: str = Field(default="", max_length=64)
    document_sha256: str = Field(default="", max_length=64)


class TimeStartRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    project_id: str = Field(default="default", max_length=120)
    task_id: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=2000)
    hourly_rate_eur: float = Field(default=120.0, ge=0, le=1_000_000)


class WatchdogScoreRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    title: str = Field(default="", max_length=500)
    body: str = Field(default="", max_length=20_000)
    keywords: List[str] = Field(default_factory=list)


class GdprEraseRequest(BaseModel):
    # User-Entscheidung 3: KEIN tenant_id im Body. Der Mandant kommt aus
    # der ContextVar am Ingress. Ein client-gesteuerter Fremdmandant ist
    # eine IDOR — der Validator antwortet 403, statt still zu ignorieren.
    model_config = ConfigDict(extra="ignore")
    subject: str = Field(default="", max_length=300)

    @model_validator(mode="before")
    @classmethod
    def _reject_body_tenant(cls, values: Any) -> Any:
        if isinstance(values, dict):
            supplied = str(values.get("tenant_id") or "").strip()
            if supplied:
                raise HTTPException(
                    status_code=403,
                    detail="tenant_id im Body ist nicht zulaessig — Mandant aus dem Request-Kontext.",
                )
        return values


class TelegramRouteRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(default="", max_length=20_000)


class EvalRunRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    target_type: str = Field(default="profile", max_length=80)
    target_id: str = Field(default="default", max_length=120)
    gold_dataset: Optional[Any] = None
    judge_model: str = Field(default="auto", max_length=120)
    min_pass_score: float = Field(default=70.0, ge=0, le=100)
    # 14-04/A10: serverseitige Audit-Freigabe-ID, die ein client-geliefertes
    # Gold-Dataset an den exakten Inhalt bindet.
    gold_dataset_approval_id: Optional[str] = Field(default=None, max_length=120)


class EvalReplayRequest(BaseModel):
    """D16/MED: Trace-Replay führt den LLM-Dispatch erneut aus → HITL-pflichtig.

    Das Einmal-Token wird serverseitig ausgewertet; ein Body-Boolean darf
    niemals eine Freigabe simulieren (Vier-Augen-Prinzip).
    """

    model_config = ConfigDict(extra="ignore")
    passkey_proof_token: Optional[str] = Field(default=None, max_length=500)
    min_score: float = Field(default=65.0, ge=0, le=100)


def _treasury_actor(request: Request) -> str:
    try:
        from archon.routers.auth import _resolve_target_passkey_user
        uid, _ = _resolve_target_passkey_user(request)
        return uid
    except Exception as exc:
        # Vorgabe 5: niemals heimlich auf 'admin' fallen — Aufruf ohne identifizierbaren Actor ist 'anonymous'.
        logger.warning(f"[v2 treasury] Actor nicht aufloesbar -> 'anonymous': {exc}")
        return "anonymous"


@router.get("/api/v2/treasury/overview", dependencies=_ERP_ONLY)
async def api_v2_treasury_overview(request: Request):
    require_admin_or_503(request)
    from backend.treasury_engine import get_treasury_overview
    return {"status": "ok", **(await asyncio.to_thread(get_treasury_overview, user_id=_treasury_actor(request)))}


@router.post("/api/v2/treasury/accounts", dependencies=_ERP_ONLY)
async def api_v2_treasury_accounts_save(request: Request, req: TreasuryAccountSaveRequest):
    require_admin_or_503(request)
    from backend.passkey_hitl import consume_hitl_proof_token, is_passkey_required
    from backend.treasury_engine import upsert_account

    uid = _treasury_actor(request)
    if is_passkey_required(uid, category="payments"):
        proof = req.passkey_proof_token or request.headers.get("x-passkey-proof")
        if not await asyncio.to_thread(
            consume_hitl_proof_token, proof, uid, category="payments",
            action="Treasury-Konto speichern", resource=str(req.id or req.name or ""),
        ):
            raise HTTPException(status_code=403, detail="passkey_verification_required")
    try:
        acc = await asyncio.to_thread(
            upsert_account, req.model_dump(exclude_none=True, exclude={"passkey_proof_token"})
        )
        return {"status": "ok", "account": acc}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        )


@router.delete("/api/v2/treasury/accounts/{acc_id}", dependencies=_ERP_ONLY)
async def api_v2_treasury_accounts_delete(request: Request, acc_id: str):
    require_admin_or_503(request)
    from backend.passkey_hitl import consume_hitl_proof_token, is_passkey_required
    from backend.treasury_engine import delete_account

    uid = _treasury_actor(request)
    if is_passkey_required(uid, category="payments"):
        proof = request.headers.get("x-passkey-proof") or request.query_params.get("passkey_proof_token")
        if not await asyncio.to_thread(
            consume_hitl_proof_token, proof, uid, category="payments",
            action="Treasury-Konto entfernen", resource=acc_id,
        ):
            raise HTTPException(status_code=403, detail="passkey_verification_required")
    if not await asyncio.to_thread(delete_account, acc_id):
        raise HTTPException(status_code=404, detail="Account not found")
    return {"status": "ok", "deleted": acc_id}


@router.post("/api/v2/treasury/payments/request", dependencies=_ERP_ONLY)
async def api_v2_treasury_payment_request(request: Request, req: TreasuryPaymentRequest):
    require_admin_or_503(request)
    from backend.treasury_engine import request_payment
    try:
        tx = await asyncio.to_thread(
            request_payment, req.model_dump(exclude_none=True), actor_id=_treasury_actor(request)
        )
        return {"status": "ok", "transaction": tx}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/api/v2/treasury/payments/{tx_id}/approve", dependencies=_ERP_ONLY)
async def api_v2_treasury_payment_approve(
    request: Request,
    tx_id: str,
    req: Optional[TreasuryPaymentApproveRequest] = Body(default=None),
):
    require_admin_or_503(request)
    from backend.passkey_hitl import consume_hitl_proof_token
    from backend.treasury_engine import approve_payment

    req = req or TreasuryPaymentApproveRequest()
    uid = _treasury_actor(request)
    # Niemals dem Client-Boolean `passkey_verified` vertrauen; nur serverseitig
    # ausgestelltes Einmal-Token akzeptieren. KRITISCH: das Proof muss an die
    # KONKRETE Aktion + Ressource gebunden sein, sonst kann ein Proof fuer
    # eine harmlose Payments-Operation eine beliebige andere Zahlung freigeben.
    server_verified = await asyncio.to_thread(
        consume_hitl_proof_token,
        req.passkey_proof_token,
        uid,
        category="payments",
        action="Zahlung freigeben",
        resource=tx_id,
    )
    try:
        tx = await asyncio.to_thread(approve_payment, tx_id, approver_id=uid, passkey_verified=server_verified)
        return {"status": "ok", "transaction": tx}
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/api/v2/treasury/payments/{tx_id}/reject", dependencies=_ERP_ONLY)
async def api_v2_treasury_payment_reject(
    request: Request,
    tx_id: str,
    req: Optional[TreasuryPaymentRejectRequest] = Body(default=None),
):
    require_admin_or_503(request)
    from backend.treasury_engine import reject_payment

    req = req or TreasuryPaymentRejectRequest()
    try:
        tx = await asyncio.to_thread(
            reject_payment, tx_id, rejected_by=_treasury_actor(request), reason=req.reason
        )
        return {"status": "ok", "transaction": tx}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


# (M80 hybrid_sop_runner im Triage-Lauf 21.11.2026 entfernt: Stub-Runner ohne echten
#  Agenten — Nachfolger ist die zentrale DAG-Engine /api/v2/workflows/dag/run.)


def _verified_guard_identity(request: Any) -> tuple[str, str]:
    """H07: verifizierter Actor + Peer-IP aus dem Request (nie aus dem Body)."""
    from backend.dual_llm_sanitizer import _resolve_verified_actor

    try:
        return _resolve_verified_actor(actor="", request=request, client_ip="")
    except Exception:
        # Kein Nachweis: leere Werte. Der Guard lehnt Injektionen dann
        # deny-closed ab (VERIFIED_ACTOR_REQUIRED).
        return "", ""


@router.post("/api/v2/tools/firewall/guard")
def api_v2_tool_output_guard(req: ToolOutputGuardRequest, request: Request):
    from backend.tool_output_firewall import guard_tool_output

    # H07: der Guard braucht die verifizierte Identitaet des Aufrufers und
    # dessen Socket-Peer-IP. Beides kommt aus dem Request, nie aus dem Body.
    actor, client_ip = _verified_guard_identity(request)
    return guard_tool_output(
        tool_name=req.tool_name,
        raw_output=req.output,
        max_chars=req.max_chars,
        actor=actor,
        client_ip=client_ip,
    )


# --- M82 & M94: Session Receipts & Lossless Session DAG ---
@router.post("/api/v2/receipts/html", response_class=HTMLResponse)
def api_v2_render_receipt_html(req: ReceiptHtmlRequest):
    from backend.session_receipts import render_offline_html_receipt
    return render_offline_html_receipt(
        task_id=req.task_id,
        title=req.title,
        original_ask=req.original_ask,
        events=req.events,
    )


@router.get("/api/v2/sessions/{session_id}/lossless/search")
def api_v2_lossless_search(request: Request, session_id: str, q: str = "", tenant_id: str = ""):
    require_admin_or_503(request)
    # F011/B-11: Suche ist tenant-scoped; ohne expliziten Parameter gilt der
    # aktive Mandant (nie ein globaler, mandantenübergreifender Treffer).
    from backend.lossless_session_dag import search_lossless_history
    return {
        "status": "success",
        "turns": search_lossless_history(session_id, q, tenant_id=tenant_id or None),
    }


@router.get("/api/v2/sessions/{session_id}/lossless/expand")
def api_v2_lossless_expand(
    request: Request,
    session_id: str,
    summary_id: str = "",
    tenant_id: str = "",
):
    """D11/M11: verdichtete Turns tenant-scoped und integritaetsgeprueft expandieren."""
    require_admin_or_503(request)
    if not str(summary_id).strip():
        raise HTTPException(status_code=400, detail="summary_id is required")

    from backend.tenant_context import (
        get_request_tenant_id,
        has_request_tenant_context,
        require_active_tenant_id,
        tenant_context,
    )

    # Wie bei /api/v2/gdpr/erase: Mandant NUR aus dem Request-Kontext.
    # Ein expliziter Query-Tenant darf den Kontext nicht ueberschreiben.
    try:
        tid = (
            require_active_tenant_id()
            if has_request_tenant_context() or get_request_tenant_id()
            else tenant_context.get_active_tenant_id()
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if tenant_id and str(tenant_id).strip() != tid:
        raise HTTPException(status_code=403, detail="tenant scope mismatch")

    from backend.lossless_session_dag import expand_summary_for_api

    result = expand_summary_for_api(summary_id, session_id=session_id, tenant_id=tid)
    # Fail-closed: manipulierte oder nicht verifizierte Summaries werden nie
    # als leerer Erfolg zurueckgegeben.
    if (
        not isinstance(result, dict)
        or result.get("status") != "ok"
        or result.get("integrity_ok") is not True
    ):
        raise HTTPException(
            status_code=409,
            detail={
                "code": "summary_integrity_failed",
                "message": "Summary-Expansion nicht integritaetsgesichert — keine Turn-Ausgabe.",
            },
        )
    return result


# --- M45 & M50: Deep Research & Eval Arena ---
@router.post("/api/v2/research/triangulate")
def api_v2_research_triangulate(req: ResearchTriangulateRequest):
    from backend.deep_research_lab import compile_research_dossier
    return compile_research_dossier(
        topic=req.topic,
        summary=req.summary,
        sources=req.sources,
    )


@router.get("/api/v2/eval/gold-deck")
def api_v2_eval_gold_deck():
    from backend.agent_eval_arena import DEFAULT_GOLD_DECK
    return {"status": "success", "deck": DEFAULT_GOLD_DECK}


# --- M32, M33, M37, M38, M39, M40, M41, M42, M54, M55, M62, M85, M87, M88 ---
@router.get("/api/v2/operations/templates")
def api_v2_operations_templates(category: Optional[str] = None):
    from backend.operations_templates import list_operations_templates
    return {"status": "success", "templates": list_operations_templates(category)}


@router.post("/api/v2/calendar/grid")
def api_v2_calendar_grid(req: CalendarGridRequest):
    from backend.enterprise_calendar import build_calendar_grid
    return build_calendar_grid(
        events=req.events,
        view=req.view,
        anchor_date=req.anchor_date,
    )


@router.post("/api/v2/calendar/sync")
def api_v2_calendar_sync(request: Request, req: CalendarSyncRequest):
    require_admin_or_503(request)
    from backend.calendar_sync_blocker import sync_calendar_bidirectional
    return sync_calendar_bidirectional(
        local_events=req.local_events,
        remote_events=req.remote_events,
    )


@router.post("/api/v2/contracts/diff")
def api_v2_contract_diff(req: ContractDiffRequest):
    from backend.contract_diff_redliner import diff_contract_clauses
    return diff_contract_clauses(req.old_text, req.new_text)


@router.post("/api/v2/contracts/deadlines/scan")
def api_v2_contract_deadlines(req: ContractDeadlinesScanRequest):
    from backend.contract_deadline_watcher import scan_upcoming_deadlines
    return {"status": "success", "alerts": scan_upcoming_deadlines(req.contracts)}


@router.post("/api/v2/portal/links")
def api_v2_create_portal_link(request: Request, req: PortalLinkCreateRequest):
    require_admin_or_503(request)
    from backend.client_approval_portal import create_share_link
    return create_share_link(
        offer_id=req.offer_id,
        title=req.title,
        password=req.password,
        ttl_hours=req.ttl_hours,
    )


@router.get("/api/v2/portal/links/{token}/challenge")
def api_v2_get_portal_challenge(
    token: str,
    password: str = "",
    disclosure_session: str = "",
):
    """Art. 50 EU AI Act: Liefert die serverseitig signierte KI-Transparenz-Challenge."""
    from backend.client_approval_portal import verify_share_access

    res = verify_share_access(
        token=token,
        password=password,
        issue_disclosure_challenge=True,
        disclosure_session=disclosure_session,
    )
    if not res.get("allowed"):
        raise HTTPException(status_code=403, detail=res)
    return {"status": "success", **res}


@router.post("/api/v2/portal/decisions")
def api_v2_submit_client_decision(req: ClientDecisionSubmitRequest):
    """D04/MED: produktiver Konsument von ``submit_client_decision()``.

    Der Art.-50-Hinweis ist Pflicht: ohne explizite UI-Bestaetigung UND den
    serverseitig signierten Token gibt es keine Entscheidung. Der Legacy-
    Break-Glass-Env-Pfad der Engine wird hier bewusst nicht angeboten.
    """
    if not req.ai_disclosure_shown or not req.ai_disclosure_token:
        raise HTTPException(
            status_code=403,
            detail={
                "code": "ai_act_art50_disclosure_required",
                "message": (
                    "EU AI Act Art. 50: Der KI-Transparenzhinweis muss im Client-Dialog "
                    "explizit bestaetigt und der signierte ai_disclosure_token zurueckgegeben werden."
                ),
            },
        )
    from backend.client_approval_portal import submit_client_decision

    try:
        res = submit_client_decision(
            token=req.token,
            decision=req.decision,
            comment=req.comment,
            password=req.password,
            terms_accepted=req.terms_accepted,
            ai_disclosure_shown=True,
            ai_disclosure_token=req.ai_disclosure_token,
            ai_disclosure_nonce=req.ai_disclosure_nonce,
            ai_disclosure_session=req.ai_disclosure_session,
            client_ip=req.client_ip,
            document_sha256=req.document_sha256,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail={"code": "client_decision_invalid", "message": str(exc)},
        )
    if not res.get("allowed"):
        raise HTTPException(status_code=403, detail=res)
    return {"status": "success", **res}


@router.post("/api/v2/time/start")
def api_v2_time_start(request: Request, req: TimeStartRequest):
    require_admin_or_503(request)
    from backend.time_tracking_invoice import start_timer
    eid = start_timer(
        project_id=req.project_id,
        task_id=req.task_id,
        description=req.description,
        hourly_rate_eur=req.hourly_rate_eur,
    )
    return {"status": "success", "entry_id": eid}


@router.post("/api/v2/time/{entry_id}/stop")
def api_v2_time_stop(request: Request, entry_id: str):
    require_admin_or_503(request)
    from backend.time_tracking_invoice import stop_timer
    res = stop_timer(entry_id)
    if not res:
        raise HTTPException(status_code=404, detail="Time entry not found")
    return {"status": "success", "entry": res}


@router.post("/api/v2/watchdog/score")
def api_v2_watchdog_score(req: WatchdogScoreRequest):
    from backend.watchdog_radar_v2 import score_signal_relevance
    return score_signal_relevance(
        req.title,
        req.body,
        req.keywords,
    )


@router.post("/api/v2/gdpr/erase")
def api_v2_gdpr_erase(request: Request, req: GdprEraseRequest):
    require_admin_or_503(request)
    from backend.tenant_context import (
        get_request_tenant_id,
        has_request_tenant_context,
        require_active_tenant_id,
        tenant_context,
    )
    # B1/User-Entscheidung 3: Mandant NUR aus der ContextVar am Ingress.
    # Body-Felder sind im Modell nicht vorhanden (und werden per 403 abgelehnt).
    try:
        tid = (
            require_active_tenant_id()
            if has_request_tenant_context() or get_request_tenant_id()
            else tenant_context.get_active_tenant_id()
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    # D03/HIGH + B3: die Registry fuehrt die v2-DB-Loeschung atomar aus;
    # die kanonische Engine stellt die signierte, PII-freie Quittung aus.
    # Beide Wege laufen ueber den serverseitigen Mandanten (kein Body-Tenant).
    from backend.gdpr_compliance_engine import gdpr_engine
    from backend.tenant_db_registry import gdpr_erase_subject_data

    try:
        result = gdpr_erase_subject_data(
            subject_identifier=req.subject,
            tenant_id=tid,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_erasure_failed", "message": str(exc)},
        )

    try:
        receipt = gdpr_engine.write_erase_receipt(
            identifier=req.subject,
            count=int(result.get("total_deleted_rows") or 0),
            breakdown=result.get("deleted_by_db") or {},
            mode="anonymize",
            tenant_id=tid,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "gdpr_receipt_failed", "message": str(exc)},
        )
    return {
        "status": "success",
        "tenant_id": result.get("tenant_id"),
        "receipt": {
            "receipt_id": receipt.get("receipt_id"),
            "identifier_hash": receipt.get("identifier_hash"),
            "records_affected": receipt.get("records_affected"),
            "retained_chains": receipt.get("retained_chains") or [],
        },
        "retained_chains": receipt.get("retained_chains") or [],
        "deleted_by_db": result.get("deleted_by_db") or {},
        "total_deleted_rows": int(result.get("total_deleted_rows") or 0),
    }


@router.post("/api/v2/telegram/route")
def api_v2_telegram_route(req: TelegramRouteRequest):
    from backend.telegram_gateway_v2 import parse_telegram_agent_route
    agent, rest = parse_telegram_agent_route(req.text)
    return {"agent_id": agent, "prompt": rest}


# --- Punkt 3.2.4: Automatische Eval- & Regression-Gates (Gold-Datasets + LLM-as-a-Judge) ---
@router.post("/api/v2/eval/run")
async def api_v2_eval_run(request: Request, req: EvalRunRequest):
    require_admin_or_503(request)
    from backend.eval_gates import (
        EVAL_MIN_PASS_SCORE_FLOOR,
        is_gold_dataset_approved,
        run_evaluation,
    )
    target_type = req.target_type.strip()
    target_id = req.target_id.strip()
    judge_model = req.judge_model.strip()
    # 14-04/A10: Schwelle ist serverseitige SSOT — ein Client-Wert (z. B. 0)
    # darf den dokumentierten Mindestwert nie unterschreiten.
    min_pass_score = max(EVAL_MIN_PASS_SCORE_FLOOR, float(req.min_pass_score or 0.0))
    gold_dataset = req.gold_dataset
    # 14-04/A10: ein Fremd-Dataset ist nur mit Audit-Freigabe zulaessig; ohne
    # sie wuerde ein kriterienloses Dataset einen 100-Score-Pass ohne SSOT bauen.
    if gold_dataset is not None and not is_gold_dataset_approved(
        gold_dataset, req.gold_dataset_approval_id
    ):
        raise HTTPException(status_code=403, detail="gold_dataset_not_audit_approved")

    res = await run_evaluation(
        target_type=target_type,
        target_id=target_id,
        gold_dataset=gold_dataset,
        judge_model=judge_model,
        min_pass_score=min_pass_score,
    )
    return res


async def _replay_dispatch_step(step: Dict[str, Any], trace_id: str) -> Dict[str, Any]:
    """D13: Replay-Hops sind budgetierte Repeats, keine echten A->B->A-Zyklen.

    Der `retry:`-Prefix ist in `trajectory_budget.REPEAT_REASON_PREFIXES`
    enthalten und damit als Repeat-Klasse mit hartem, persistiertem Budget
    klassifiziert. Ein echter Agentwechsel-Zyklus bleibt CYCLE_DETECTED.
    """
    import core_dispatcher

    agent_id = str(step.get("agent_id") or "default").strip() or "default"
    model = str(step.get("model") or "").strip() or "deepseek/deepseek-chat"
    res = await core_dispatcher.dispatch_to_omniroute_or_container(
        agent_id=agent_id,
        agent_name=agent_id,
        prompt=str(step.get("input") or ""),
        model=model,
        task_id=f"replay-{trace_id}",
        trajectory_reason=f"retry:replay:{trace_id}",
    )
    if not isinstance(res, dict):
        raise RuntimeError("REPLAY_DISPATCH_INVALID_RESULT")
    status = str(res.get("status") or "").lower()
    if status in ("blocked", "error"):
        raise RuntimeError(
            f"REPLAY_DISPATCH_{status.upper()}: {res.get('error_code') or res.get('error') or ''}"
        )
    return {
        "output": str(res.get("content") or ""),
        "cost_usd": float(res.get("cost_usd") or 0.0),
    }


@router.post("/api/v2/eval/traces/{trace_id}/replay")
async def api_v2_eval_trace_replay(
    request: Request,
    trace_id: str,
    req: Optional[EvalReplayRequest] = Body(default=None),
):
    """D16/MED: Trace-to-Eval-Replay im Produktivpfad (Konsument vorhanden).

    Produzent: OTel-Spans inkl. ``delegation``/``tool``/``gate``.
    Konsument: dieser Endpunkt baut ein PII-redaktiertes Fixture und fuehrt
    die Steps ueber den echten Dispatcher erneut aus.
    Effekt: ``replay_fixtures`` + ``eval_runs`` (target_type='replay').
    Verifikation: Eval-Run-ID im Response, abrufbar ueber ``/eval/runs/{id}``.
    Da dabei LLM-Calls erneut stattfinden, ist ein passkey-gebundenes
    Einmal-HITL-Proof zwingend (kein clientseitiges ``verified``-Flag).
    """
    require_admin_or_503(request)
    actor = require_session_actor(request)
    req = req or EvalReplayRequest()
    clean_trace = str(trace_id or "").strip()
    if not clean_trace:
        raise HTTPException(status_code=400, detail="trace_id darf nicht leer sein.")

    from backend.passkey_hitl import consume_hitl_proof_token

    proof = req.passkey_proof_token or request.headers.get("x-passkey-proof")
    if not await asyncio.to_thread(
        consume_hitl_proof_token,
        proof,
        actor,
        "system",
        "Trace-Replay ausführen",
        clean_trace,
    ):
        raise HTTPException(status_code=403, detail="passkey_verification_required")

    def _replay_executor(step: Dict[str, Any]) -> Dict[str, Any]:
        """Echter Dispatcher-Hop — kein Mock, keine simulierte Erfolgsmeldung."""
        return asyncio.run(_replay_dispatch_step(step, clean_trace))

    from backend.eval_gates import replay_and_evaluate

    try:
        result = await asyncio.to_thread(
            replay_and_evaluate,
            clean_trace,
            _replay_executor,
            min_score=req.min_score,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    if str(result.get("status") or "") == "error":
        raise HTTPException(status_code=404, detail=str(result.get("error") or "Replay fehlgeschlagen."))
    logger.info("[v2 eval] Trace-Replay %s von %s: eval_id=%s score=%s", clean_trace, actor, result.get("eval_id"), result.get("overall_score"))
    return {"status": "success", **result}


@router.get("/api/v2/eval/runs")
def api_v2_eval_runs_list(request: Request, target_id: Optional[str] = None, limit: int = 50):
    require_admin_or_503(request)
    from backend.eval_gates import list_eval_runs
    return {"status": "success", "runs": list_eval_runs(target_id=target_id, limit=limit)}


@router.get("/api/v2/eval/runs/{eval_id}")
def api_v2_eval_run_detail(request: Request, eval_id: str):
    require_admin_or_503(request)
    from backend.eval_gates import get_eval_run
    run_obj = get_eval_run(eval_id)
    if not run_obj:
        raise HTTPException(status_code=404, detail=f"Eval-Run '{eval_id}' nicht gefunden.")

    return {"status": "success", "run": run_obj}


@router.get("/api/v2/eval/gold-datasets/{target_type}")
def api_v2_eval_gold_dataset(target_type: str, target_id: Optional[str] = None):
    from backend.eval_gates import get_default_gold_dataset
    return {"status": "success", "target_type": target_type, "dataset": get_default_gold_dataset(target_type, target_id or "")}

# (M84 injection-drill, M87 connectors, M88 manners, M92 freeze, M39 meetings,
#  M54 voice-analyze und M85 joust sind im Triage-Lauf 21.11.2026 entfernt:
#  Theater-Code laut Deepdive — Module liegen unter archive/20261121_triage_c_modules/)
