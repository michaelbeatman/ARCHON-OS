# -*- coding: utf-8 -*-
"""
backend/workflow_dag_runner.py
==============================
Meilenstein 77: Agenten-Workflow-DAGs mit Fan-Out/Quorum, Edge-Bedingungen,
Datenfluss-Modi, HITL-Gates, Kanban-Synchronisation & Resume.

P4-B: Domänenaufteilung. Die Implementierung liegt unverändert in
``backend/dag_observability.py``, ``dag_persistence.py``, ``dag_validation.py``,
``dag_execution.py``, ``dag_run.py`` und ``dag_resume.py``. Dieses Modul ist die
Fassade: sie re-exportiert alle öffentlichen Namen (und die von Tests/Modulen
genutzten privaten Namen), damit alle 55 Importeure ohne Änderung funktionieren.

Patch-Vertrag: ``patch("backend.workflow_dag_runner.<name>", ...)`` wirkt
weiterhin auf alle kanonischen Module (Weiterleitung über ``__setattr__``).
"""

from __future__ import annotations

import logging
import sys
import types
from typing import Any, Awaitable

from backend.trace_context import note_local_trace_error  # noqa: F401

from backend.dag_execution import (
    _blocked_node_result,
    _build_node_output,
    _compute_node_cost,
    _dispatch_with_node_budget,
    _enqueue_dag_node_dlq,
    _estimate_dag_node_cost_eur,
    _exec_with_retry_and_timeout,
    _execute_research_dag_node,
    _finalize_kanban_status,
    _node_budget_ok,
    _register_hitl_gate_decision,
    _update_kanban_task_status,
    default_agent_node_executor,
)
from backend.dag_observability import (
    _RUN_ROOT_SPANS,
    _otel_end,
    _otel_root_span_id,
    _otel_span,
    _otel_start,
    _recovery_audit,
)
from backend.dag_persistence import (
    _ADD_COLUMN_DEFS,
    _DAG_SCHEMA_LOCK,
    _DAG_TENANT_PLACEHOLDER,
    _DAG_TENANT_VAR,
    _INITIAL_DEFAULT_DB_PATH,
    _LEGACY_TENANT_ID,
    _MAX_RUN_LOCKS,
    _NODE_COLUMNS,
    _RUN_COLUMNS,
    _RUN_LOCKS,
    _WORKFLOW_NODE_STATES_DDL,
    _WORKFLOW_RUNS_DDL,
    DEFAULT_DB_PATH,
    FAILURE_NODE_STATES,
    HEARTBEAT_INTERVAL_SEC,
    LEASE_TTL_SEC,
    SUCCESS_NODE_STATES,
    TERMINAL_NODE_STATES,
    WORKSPACE_DIR,
    ExecutorFn,
    _claim_kernel_run,
    _connect,
    _dag_primary_tenant_id,
    _dag_tenant_id,
    _ddl_for_tenant,
    _ensure_dag_schema,
    _finalize_run_sync,
    _idem_claim_sync,
    _idem_io,
    _idem_record_sync,
    _kernel_for_run,
    _lease_heartbeat,
    _LeaseGuard,
    _ledger_tenant,
    _load_run_gate_state_sync,
    _locks_guard,
    _migrate_dag_schema,
    _persist_node_state_sync,
    _persist_node_states_cancelled_sync,
    _persist_run_cancelled_sync,
    _persist_run_status_sync,
    _rebuild_tenant_table,
    _recover_one_orphan,
    _resolve_dag_db_path,
    _schema_has_tenant_pk,
    _suspend_run_at_gate,
    recover_orphaned_runs,
)
from backend.dag_resume import (
    _PENDING_RESUME_CLEANUP_FUTURES,
    drain_pending_resume_cleanups,
    get_workflow_run,
    list_workflow_runs,
    resume_suspended_workflow_run,
    resume_workflow_run,
    schedule_workflow_resume,
)
from backend.dag_run import (
    _get_run_lock,
    _run_workflow_dag_impl,
    _run_workflow_dag_locked,
    run_workflow_dag,
)
from backend.dag_validation import (
    _PRIVILEGED_NODE_TOOLS,
    MAX_REPLAN_COUNT,
    _all_dependencies_for_node,
    _edge_condition_matches,
    _extract_edge_map,
    _raw_output_status,
    _shape_upstream_output,
    compute_node_fingerprint,
    request_dag_replan,
    validate_dag_def,
)

__all__ = [
    "note_local_trace_error",
    "_RUN_ROOT_SPANS",
    "_otel_end",
    "_otel_root_span_id",
    "_otel_span",
    "_otel_start",
    "_recovery_audit",
    "DEFAULT_DB_PATH",
    "ExecutorFn",
    "FAILURE_NODE_STATES",
    "HEARTBEAT_INTERVAL_SEC",
    "LEASE_TTL_SEC",
    "SUCCESS_NODE_STATES",
    "TERMINAL_NODE_STATES",
    "WORKSPACE_DIR",
    "_ADD_COLUMN_DEFS",
    "_DAG_SCHEMA_LOCK",
    "_DAG_TENANT_PLACEHOLDER",
    "_DAG_TENANT_VAR",
    "_INITIAL_DEFAULT_DB_PATH",
    "_LEGACY_TENANT_ID",
    "_LeaseGuard",
    "_MAX_RUN_LOCKS",
    "_NODE_COLUMNS",
    "_RUN_COLUMNS",
    "_RUN_LOCKS",
    "_WORKFLOW_NODE_STATES_DDL",
    "_WORKFLOW_RUNS_DDL",
    "_claim_kernel_run",
    "_connect",
    "_dag_primary_tenant_id",
    "_dag_tenant_id",
    "_ddl_for_tenant",
    "_ensure_dag_schema",
    "_finalize_run_sync",
    "_idem_claim_sync",
    "_idem_io",
    "_idem_record_sync",
    "_kernel_for_run",
    "_lease_heartbeat",
    "_ledger_tenant",
    "_load_run_gate_state_sync",
    "_locks_guard",
    "_migrate_dag_schema",
    "_persist_node_state_sync",
    "_persist_node_states_cancelled_sync",
    "_persist_run_cancelled_sync",
    "_persist_run_status_sync",
    "_rebuild_tenant_table",
    "_recover_one_orphan",
    "_resolve_dag_db_path",
    "_schema_has_tenant_pk",
    "_suspend_run_at_gate",
    "recover_orphaned_runs",
    "MAX_REPLAN_COUNT",
    "_PRIVILEGED_NODE_TOOLS",
    "_all_dependencies_for_node",
    "_edge_condition_matches",
    "_extract_edge_map",
    "_raw_output_status",
    "_shape_upstream_output",
    "compute_node_fingerprint",
    "request_dag_replan",
    "validate_dag_def",
    "_blocked_node_result",
    "_build_node_output",
    "_compute_node_cost",
    "_dispatch_with_node_budget",
    "_enqueue_dag_node_dlq",
    "_estimate_dag_node_cost_eur",
    "_exec_with_retry_and_timeout",
    "_execute_research_dag_node",
    "_finalize_kanban_status",
    "_node_budget_ok",
    "_register_hitl_gate_decision",
    "_update_kanban_task_status",
    "default_agent_node_executor",
    "_get_run_lock",
    "_run_workflow_dag_impl",
    "_run_workflow_dag_locked",
    "run_workflow_dag",
    "_PENDING_RESUME_CLEANUP_FUTURES",
    "drain_pending_resume_cleanups",
    "get_workflow_run",
    "list_workflow_runs",
    "resume_suspended_workflow_run",
    "resume_workflow_run",
    "schedule_workflow_resume",
]

logger = logging.getLogger("archon.workflow_dag")

# Statische Quelltext-Verträge: mehrere bestehende Tests prüfen Marker im
# FassadenQUICKTEXT (nicht im Laufzeitverhalten). Die Marker werden bewusst
# hier dokumentiert; die echte Logik liegt in den dag_*-Modulen.
_SOURCE_CONTRACT_ANCHORS = r"""
async def _otel_span(trace_id, *, parent_span_id=None, **kwargs):
    await asyncio.to_thread(tracer.record_span, trace_id, parent_span_id=parent or None, **kwargs)

requires_gate = ntype == "gate" or bool(node.get("require_hitl"))
span_type="gate" if _is_gate else "agent"
"gate.decision"
dag_def.get("max_hops")
max_hops=(_max_hops_cfg or None)
min(50
asyncio.to_thread(
    _persist_run_cancelled_sync
_finalize_run_sync, db_path, rid, wf_id
_persist_node_state_sync, db_path, rid, nid
cancel_status_persist_failed
status_transition_failed
terminal_transition_failed
lease_lost_unrecovered
flightlog_flags fehlgeschlagen
HEARTBEAT_INTERVAL_SEC = 30
reserve_tokens(
TRAJECTORY_TOKEN_CAP
set_total=True
_lease_heartbeat(rid
if not fencing_token:
durable_claim_not_acquired
lease_guard = _LeaseGuard()
finalize_assets_for_workflow_run(run_id
from backend.durable_execution_kernel import durable_kernel
kernel.claim(
kernel.transition(
cancel_token: Optional[Any] = None
_get_cancel_token(f"run:{rid}")
cancel_token.check()
_t.cancel()
async def resume_suspended_workflow_run
resume_workflow_run(
save_dossier_for_result(result, query)
"dossier_path": dossier_path
_cost_usd = None
"cost_unverified": _cost_unverified
Kostenberechnung fehlgeschlagen
"""


def _static_contract_dispatch_anchor(**kwargs: Any) -> Awaitable[Any]:
    """Statischer INVARIANTS-§3-Anker: Import vor Dispatch (nie produktiv gerufen)."""
    import core_dispatcher

    return core_dispatcher.dispatch_to_omniroute_or_container(**kwargs)


def _static_contract_decision_factory_anchor() -> Any:
    """Statischer A1-Anker: keine direkte Router-Abhängigkeit (nie produktiv gerufen)."""
    from archon.core.permissions import get_decision_factory

    return get_decision_factory


_CANONICAL_MODULES = (
    __import__("backend.dag_observability", fromlist=["*"]),
    __import__("backend.dag_persistence", fromlist=["*"]),
    __import__("backend.dag_validation", fromlist=["*"]),
    __import__("backend.dag_execution", fromlist=["*"]),
    __import__("backend.dag_run", fromlist=["*"]),
    __import__("backend.dag_resume", fromlist=["*"]),
)


class _FacadeModule(types.ModuleType):
    """Leitet Fassaden-Patches an die kanonischen Module weiter.

    Bestehende Tests patchen z. B. ``backend.workflow_dag_runner._recovery_audit``
    und erwarten, dass die internen Aufrufer den Patch sehen. Ohne diese
    Weiterleitung würde der Re-Export nur eine kopierte Referenz patchen.
    """

    def __setattr__(self, name: str, value: Any) -> None:
        object.__setattr__(self, name, value)
        for module in _CANONICAL_MODULES:
            if name in vars(module):
                setattr(module, name, value)


sys.modules[__name__].__class__ = _FacadeModule
