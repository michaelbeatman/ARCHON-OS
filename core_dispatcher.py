"""Central Archon OS dispatcher facade (public API, re-exports, and SCC ports).

All heavy logic lives in pure, strictly typed, cycle-free leaf modules under
``archon/core/dispatch_*.py``. Every public and test-patched symbol remains an
explicit top-level attribute on ``core_dispatcher`` with zero new import cycles.
"""

from __future__ import annotations

import asyncio
import contextvars
import copy
import functools
import importlib
import logging
import os
import sys
import threading
import weakref
from typing import Any, Dict, List, Optional

import httpx

from archon.core import dispatch_boardroom_guards as _bg
from archon.core import dispatch_boardroom_stream as _bs
from archon.core import dispatch_budget_cache as _bc
from archon.core import dispatch_containers as _cont
from archon.core import dispatch_context_builder as _ctx_b
from archon.core import dispatch_helpers as _dh
from archon.core import dispatch_llm_fallback as _llm_fb
from archon.core import dispatch_n8n_trigger as _n8n
from archon.core import dispatch_orchestrator as _orch
from archon.core import dispatch_ports_leaf as _pl
from archon.core import dispatch_silent_guards as _sg
from archon.core import dispatcher_frameworks as _fw
from backend.dispatch_chokepoint import guarded_dispatch as _guarded_dispatch  # noqa: F401
from backend.handoff_desk import mark_truncated as _mark_truncated  # noqa: F401
from backend.llm_kernel import AUTO_MODEL_MAP, estimate_model_cost_usd  # noqa: F401
from backend.structured_output_enforcer import structured_output_enforcer  # noqa: F401

logger = logging.getLogger("archon.core_dispatcher")
_SELF = sys.modules[__name__]

from archon.core.dispatch_budget_cache import (  # noqa: E402, I001
    _DispClosingConn as _DispClosingConn,
    _cache_policy_context as _cache_policy_context,
    _dispatch_cache_scope as _dispatch_cache_scope,
    _reserve_trajectory_budget_sync as _reserve_trajectory_budget_sync,
    _validate_cache_hit_gate as _validate_cache_hit_gate,
)
from archon.core.dispatch_parsing import (  # noqa: E402, I001
    _OMNIROUTE_OPENROUTER_FALLBACK_MAP as _OMNIROUTE_OPENROUTER_FALLBACK_MAP,
    _extract_tokens_usage as _extract_tokens_usage,
    _resolve_openrouter_fallback_model as _resolve_openrouter_fallback_model,
    clean_think_tags as clean_think_tags,
    parse_omniroute_response as parse_omniroute_response,
)

# --- Explicit Re-Exports (Public API & Test Monkeypatch Points) ---
detect_target_action = _n8n.detect_target_action
_dedupe_negative_scope = _dh.dedupe_negative_scope
_dispatch_role_from_profile = _dh.dispatch_role_from_profile
_is_usable_cache_hit = _dh.is_usable_cache_hit
_mark_cache_store_failed = _dh.mark_cache_store_failed
_prompt_span_attributes = _dh.prompt_span_attributes
_prompt_version_fallback = _dh.prompt_version_fallback
_require_dispatch_profile = _dh.require_dispatch_profile
_provider_backoff = _sg.provider_backoff_impl
_record_provider_hop = _sg.record_provider_hop
_gather_with_cancellation = _bg.gather_with_cancellation
_inject_child_trace_headers = _pl.inject_child_trace_headers
_inject_child_trace_with_ids = _pl.inject_child_trace_with_ids
DEFAULT_CATEGORIZED_FRAMEWORKS = _fw.DEFAULT_CATEGORIZED_FRAMEWORKS
DEFAULT_CATEGORIZED_FRAMEWORKS_EN = _fw.DEFAULT_CATEGORIZED_FRAMEWORKS_EN
UNIVERSAL_METHODOLOGY_HEADER = _fw.UNIVERSAL_METHODOLOGY_HEADER
UNIVERSAL_METHODOLOGY_HEADER_EN = _fw.UNIVERSAL_METHODOLOGY_HEADER_EN

# --- ContextVars, Locks, Constants & Mutable Runtime State ---
_PROMPT_VERSION_CTX: contextvars.ContextVar[Optional[Dict[str, Any]]] = contextvars.ContextVar(
    "archon_dispatch_prompt_version", default=None
)
_STRUCTURED_OUTPUT_SCHEMA_CTX: contextvars.ContextVar[Optional[Dict[str, Any]]] = (
    contextvars.ContextVar("archon_structured_output_schema", default=None)
)
_SCHEDULING_CLASS_CTX: contextvars.ContextVar[str] = contextvars.ContextVar(
    "archon_dispatch_scheduling_class", default="chat"
)
_AUDIT_WRITE_LOCK = threading.Lock()
_FAILED_CANCELS: list = []

HERMES_URL = os.getenv("HERMES_URL", "http://hermes-dashboard:9119")
ODYSSEUS_URL = os.getenv("ODYSSEUS_URL", "http://odysseus:7000")
OPENCLAW_URL = os.getenv("OPENCLAW_URL", "http://openclaw:8080")
OMNIROUTE_URL = os.getenv("OMNIROUTE_URL", "http://omniroute:20128/v1")
OMNIROUTE_API_KEY = os.getenv("OMNIROUTE_API_KEY", "").strip()
N8N_URL = os.getenv("N8N_URL", "http://n8n:5678")

MAX_CONCURRENT_AGENT_TASKS = int(os.getenv("MAX_CONCURRENT_AGENT_TASKS", "5"))
_TASK_SEMAPHORES: Any = weakref.WeakKeyDictionary()
_DISPATCHER_HTTP_CLIENTS: Any = weakref.WeakKeyDictionary()
CATEGORIZED_FRAMEWORKS = copy.deepcopy(DEFAULT_CATEGORIZED_FRAMEWORKS)
CATEGORIZED_FRAMEWORKS_EN = copy.deepcopy(DEFAULT_CATEGORIZED_FRAMEWORKS_EN)


def __getattr__(name: str) -> Any:
    """Delegate internal leaf port & constant lookups without adding static edges."""
    if name.startswith(("_orch_", "_llm_", "_ctx_", "_boardroom_")) and hasattr(_pl, name[1:]):
        return getattr(_pl, name[1:])
    for mod in (_dh, _sg, _bc):
        if hasattr(mod, name):
            return getattr(mod, name)
        if name.startswith("_") and hasattr(mod, name[1:]):
            return getattr(mod, name[1:])
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


# --- Task-Local Scheduling, Schema, Keys & HTTP Pooling ---
def set_structured_output_schema(schema: Optional[Dict[str, Any]]) -> None:
    _STRUCTURED_OUTPUT_SCHEMA_CTX.set(dict(schema) if isinstance(schema, dict) else None)


def set_scheduling_class(value: str) -> str:
    return _pl.set_scheduling_class_leaf(value, _SCHEDULING_CLASS_CTX)


def current_scheduling_class() -> str:
    return _pl.current_scheduling_class_leaf(_SCHEDULING_CLASS_CTX)


def refresh_cached_provider_keys() -> Dict[str, bool]:
    global OMNIROUTE_API_KEY
    OMNIROUTE_API_KEY = os.getenv("OMNIROUTE_API_KEY", "").strip()
    return {"omniroute_key_present": bool(OMNIROUTE_API_KEY)}


def _get_omniroute_api_key() -> str:
    live = os.getenv("OMNIROUTE_API_KEY", "").strip()
    if live or OMNIROUTE_API_KEY:
        return live or OMNIROUTE_API_KEY
    try:
        return str(_pl.llm_collect_api_keys().get("OMNIROUTE_API_KEY") or "").strip()
    except Exception:
        return ""


def _get_task_semaphore() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    sem = _TASK_SEMAPHORES.get(loop)
    if sem is None:
        sem = asyncio.Semaphore(MAX_CONCURRENT_AGENT_TASKS)
        _TASK_SEMAPHORES[loop] = sem
    return sem


def _get_dispatcher_http_client() -> httpx.AsyncClient:
    loop = asyncio.get_running_loop()
    c = _DISPATCHER_HTTP_CLIENTS.get(loop)
    if c is None or c.is_closed:
        c = httpx.AsyncClient(
            timeout=90.0, limits=httpx.Limits(max_keepalive_connections=25, max_connections=100)
        )
        _DISPATCHER_HTTP_CLIENTS[loop] = c
    return c


async def close_dispatcher_clients() -> Dict[str, Any]:
    return await _dh.close_dispatcher_clients_impl(_DISPATCHER_HTTP_CLIENTS)


# --- Audit, Budget, Guardrail & Silent-Failure Adapters ---
def _record_failed_cancel(task_name: str, detail: str) -> Dict[str, Any]:
    from backend.audit_log import chained_audit_log
    return _dh.record_failed_cancel_impl(
        task_name, detail, failed_cancels=_FAILED_CANCELS,
        audit_lock=_AUDIT_WRITE_LOCK, record_event_fn=chained_audit_log.record_event,
    )


def _attach_guardrail_result(res: dict) -> dict:
    return _dh.attach_guardrail_result_impl(res, current_trace_id_fn=_pl.current_trace_id_leaf)


def _with_prompt_info(res: dict, info: Optional[Dict[str, Any]] = None) -> dict:
    return _dh.with_prompt_info_impl(
        res, info, attach_guardrail_fn=_attach_guardrail_result, prompt_ctx_get_fn=_PROMPT_VERSION_CTX.get
    )


def _recheck_bandit_model(agent_id: str, current_model: str, b_res: Dict[str, Any]) -> tuple:
    from backend.dispatch_chokepoint import EgressDecision, recheck_after_model_change
    prev = EgressDecision(allowed=True, provider="", model=str(current_model))
    try:
        rechecked = recheck_after_model_change(
            previous=prev, candidate_provider=str(b_res.get("provider") or ""),
            candidate_model=str(b_res["selected_model"]), agent_id=agent_id,
        )
    except Exception as rc_exc:
        logger.error("[Dispatcher] Bandit-Modellwechsel nicht re-pruefbar: %s", rc_exc)
        return str(current_model), "reverted"
    return rechecked.model, ("egress_ok" if rechecked.model != prev.model else "reverted")


def _resolve_prompt_ref(agent_id: str, task_id: str = "", model: str = "") -> Dict[str, Any]:
    from backend.prompt_registry import prompt_registry
    return _dh.resolve_prompt_ref_impl(
        agent_id, task_id, model, get_effective_prompt_fn=prompt_registry.get_effective_prompt
    )


async def _audit_log_async(**kwargs: Any) -> Optional[dict]:
    from backend.llm_egress_guard import log_completed_llm_dispatch
    return await _sg.audit_log_async_impl(_AUDIT_WRITE_LOCK, log_completed_llm_dispatch, **kwargs)


def _record_silent_failure_audit(**kwargs: Any) -> Any:
    from backend.audit_log import chained_audit_log
    return chained_audit_log.record_event(**kwargs)


def _resolve_silent_failure_run_ids(task_id: str) -> list[str]:
    run_ids: list[str] = []
    try:
        from backend.trajectory_budget import normalize_trajectory_id
        if str(task_id or "").strip():
            run_ids.append(normalize_trajectory_id(
                task_id if str(task_id).startswith("traj-") else None, root_ticket_id=str(task_id)
            ))
    except Exception:
        pass
    trace = _pl.current_trace_id_leaf().strip()
    if trace and trace not in run_ids:
        run_ids.append(trace)
    return run_ids


def _load_silent_failure_detector() -> Any:
    from backend.flightlog_backtester import detect_silent_failures
    return detect_silent_failures


async def _block_on_detector_unavailable(
    res: dict, *, agent_id: str, task_id: str, run_id: str, reason: str
) -> dict:
    return await _sg.block_on_detector_unavailable_impl(
        res, agent_id=agent_id, task_id=task_id, run_id=run_id, reason=reason,
        audit_write_lock=_AUDIT_WRITE_LOCK, record_event_fn=_record_silent_failure_audit,
    )


async def _guard_silent_failures(res: dict, agent_id: str, task_id: str) -> dict:
    return await _sg.guard_silent_failures_impl(
        res, agent_id, task_id, audit_write_lock=_AUDIT_WRITE_LOCK,
        resolve_run_ids_fn=_resolve_silent_failure_run_ids,
        load_detector_fn=_load_silent_failure_detector, record_event_fn=_record_silent_failure_audit,
    )


def _audit_dispatch_failure(action: str, detail: str, **extra: Any) -> None:
    _bc._audit_dispatch_failure_with_lock(_AUDIT_WRITE_LOCK, action, detail, **extra)


def _mark_budget_settlement_failed(res: dict, detail: Any, agent_id: str = "system") -> None:
    from backend.role_budget_engine import set_role_budget_status
    _dh.mark_budget_settlement_failed_impl(
        res, detail, agent_id, audit_failure_fn=_audit_dispatch_failure, set_role_status_fn=set_role_budget_status
    )


def _settle_confirmed(res: dict, settle_res: Any, agent_id: str = "") -> bool:
    return _dh.settle_confirmed_impl(res, settle_res, agent_id, mark_failed_fn=_mark_budget_settlement_failed)


async def _log_dispatcher_usage(agent_id: str, model: str, in_tok: int, out_tok: int, task_id: str = "") -> None:
    try:
        await asyncio.to_thread(_log_dispatcher_usage_sync, agent_id, model, in_tok, out_tok, task_id)
    except Exception as exc:
        _audit_dispatch_failure("usage_log_failed", str(exc), stage="async_usage_log")


def _log_dispatcher_usage_sync(agent_id: str, model: str, in_tok: int, out_tok: int, task_id: str = "") -> None:
    _bc._log_dispatcher_usage_sync_impl(agent_id, model, in_tok, out_tok, task_id, audit_failure_fn=_audit_dispatch_failure)


def _clean_dispatch_output(text: Any, session_id: Optional[str] = None, is_local: bool = False) -> str:
    from backend.llm_kernel import finalize_llm_output
    return finalize_llm_output(text, session_id=session_id, is_local=is_local)


# --- Legacy SCC Runtime Ports (Zero Cycles in Leaf Modules) ---
def _orch_require_audit_event(cat: str, act: str, aid: str, payload: dict) -> Any:
    from backend.audit_log import _require_audit_event
    return _require_audit_event(cat, act, aid, payload)

def _orch_usd_to_eur_rate() -> float:
    from backend.role_budget_engine import USD_TO_EUR_RATE
    return float(USD_TO_EUR_RATE)

def _orch_budget_reserve(**kwargs: Any) -> Any:
    from backend.role_budget_engine import budget_bank
    return budget_bank.reserve(**kwargs)

def _orch_budget_settle(res_id: str, *, actual_tokens: int, actual_cost_usd: float) -> Any:
    from backend.role_budget_engine import budget_bank
    return budget_bank.settle(res_id, actual_tokens=actual_tokens, actual_cost_usd=actual_cost_usd)

def _orch_budget_release(res_id: str, *, reason: str) -> Any:
    from backend.role_budget_engine import budget_bank
    return budget_bank.release(res_id, reason=reason)

def _ctx_prefetch_for_task(prompt: str, *, agent_id: str) -> Any:
    from backend.speculative_prefetcher import get_speculative_prefetcher
    return get_speculative_prefetcher().prefetch_for_task(prompt, agent_id=agent_id)

def _ctx_get_effective_prompt(agent_id: str, task_id: str) -> Any:
    from backend.prompt_registry import prompt_registry
    return prompt_registry.get_effective_prompt(agent_id, task_id)

def _ctx_soul_helpers(agent_id: str) -> tuple:
    from archon.core import delegation as _del
    return _del.build_dispatch_soul_context(agent_id, ""), _del.format_soul_tier_block, _del.soul_tier_already_injected

def _chat_history_marker_port(history: Any, cap: int, *, artifact: str) -> Any:
    return importlib.import_module("archon.routers.chat").history_with_dropped_marker(history, cap, artifact=artifact)

def _llm_active_tenant_id() -> str:
    try:
        from backend.tenant_context import tenant_context as _tc
        return str(_tc.get_active_tenant_id() or "")
    except Exception:
        return ""

def _llm_compliance_engine() -> Any:
    from backend.compliance_engine import compliance_engine
    return compliance_engine

def _llm_compliance_check(agent_id: str, *, system_prompt: str) -> Dict[str, Any]:
    return dict(_llm_compliance_engine().check_activation_allowed(agent_id, system_prompt=system_prompt))

def _llm_compliance_record_proof(*, agent_id: str, reason: str, error_code: str) -> Any:
    return _llm_compliance_engine().record_blocked_proof(agent_id=agent_id, reason=reason, error_code=error_code)

def _llm_zero_egress_exc_cls() -> type:
    from backend.llm_egress_guard import ZeroEgressBlockedError
    return ZeroEgressBlockedError

def _llm_record_classifier_blocked_proof(**kw: Any) -> Dict[str, Any]:
    from backend.audit_log import chained_audit_log
    from backend.llm_egress_guard import _record_blocked_proof
    kw.setdefault("target_endpoint", "egress-firewall://proof.local")
    return dict(_record_blocked_proof(
        alog=chained_audit_log, action="llm_dispatch_blocked_classifier_unavailable",
        error_code="DATA_CLASSIFIER_UNAVAILABLE", data_category="confidential", **kw,
    ))

def _llm_evaluate_egress(**kwargs: Any) -> Dict[str, Any]:
    from backend.llm_egress_guard import evaluate_and_gate_llm_dispatch
    return dict(evaluate_and_gate_llm_dispatch(**kwargs))

def _llm_get_privacy_config() -> Dict[str, Any]:
    from backend.privacy_router import get_privacy_config
    return dict(get_privacy_config())

def _llm_enforce_egress_firewall(url: str, *, agent_id: str) -> None:
    from backend.llm_egress_guard import enforce_egress_firewall_for_url
    enforce_egress_firewall_for_url(url, agent_id=agent_id)

def _llm_sanitize_endpoint(url: str) -> tuple:
    from backend.llm_egress_guard import sanitize_llm_endpoint
    return sanitize_llm_endpoint(url)

def _llm_endpoint_zone(url: str) -> str:
    return str(_llm_sanitize_endpoint(url)[2])

def _llm_sanitize_payload(json_body: Any, *, agent_id: str, session_id: str, is_local: bool) -> Any:
    from backend.llm_egress_guard import sanitize_outbound_llm_payload
    return sanitize_outbound_llm_payload(json_body, agent_id=agent_id, session_id=session_id, is_local=is_local)

def _container_issue_receipt(**kw: Any) -> Any:
    from backend.execution_receipt_ledger import execution_receipt_ledger
    return execution_receipt_ledger.issue_receipt(**kw)

def _boardroom_circuit_breaker(debate_statements: List[Any]) -> Dict[str, Any]:
    from backend.runtime_hooks import resolve_hook
    router_instance = resolve_hook("backend.agent_router", "router_instance")
    window = max(8, int(router_instance.guard_window_size()))
    msgs = [{"role": "agent", "content": str(s.get("content", ""))} for s in debate_statements[-window:] if isinstance(s, dict)]
    return router_instance.check_loop_or_circuit_breaker(msgs)

def _boardroom_resolve_consensus(debate_statements: List[Any], *, authority: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    from backend.runtime_hooks import resolve_hook
    return resolve_hook("backend.consensus_gate", "resolve_debate_consensus")(debate_statements, authority=authority)

def _boardroom_kanban_conn() -> Any:
    from backend.runtime_hooks import resolve_hook
    return resolve_hook("backend.operations_api", "_get_kanban_connection")()

def _boardroom_tier(agent: dict) -> str:
    from backend.runtime_hooks import resolve_hook
    return _bg.boardroom_tier(agent, infer_tier_fn=resolve_hook("backend.consensus_gate", "_infer_tier"))

def _boardroom_guardrail_result(res: dict) -> Dict[str, Any]:
    return _bg.boardroom_guardrail_result(res, current_trace_id_fn=_pl.current_trace_id_leaf)

def _boardroom_cancel_token(task_id: Optional[str] = None, fallback: Optional[str] = None):
    return _pl.boardroom_cancel_token_leaf(task_id=task_id, fallback=fallback, impl_fn=_bg.boardroom_cancel_token)

# --- Public & Patched Dispatch Entry Points ---
async def trigger_n8n_execution(
    parent_project_id: str, title: str, final_report_path: str, content: str,
    target_action: str = "none", timeout: int = 10, *, execution_id: str = "", idempotency_key: Optional[str] = None,
) -> dict:
    async def _emit(*args: Any, **kwargs: Any) -> Dict[str, Any]:
        from backend.event_mesh import event_mesh
        return await event_mesh.emit_outbound_event_async(*args, **kwargs)
    return await _n8n.trigger_n8n_execution_impl(
        parent_project_id, title, final_report_path, content, target_action=target_action,
        timeout=timeout, n8n_url=N8N_URL, emit_outbound_event_fn=_emit,
        inject_child_trace_fn=_inject_child_trace_headers, execution_id=execution_id,
        idempotency_key=idempotency_key, httpx_client_cls=httpx.AsyncClient,
    )

_gate_container_dispatch = functools.partial(_cont.gate_container_via_cd, _SELF)
_dispatch_to_container_endpoint = functools.partial(_cont.dispatch_container_via_cd, _SELF)
dispatch_to_hermes = functools.partial(_cont.dispatch_named_container, _SELF, "hermes")
dispatch_to_odysseus = functools.partial(_cont.dispatch_named_container, _SELF, "odysseus")
dispatch_to_openclaw = functools.partial(_cont.dispatch_named_container, _SELF, "openclaw")

_build_dispatch_context_sync = functools.partial(
    _ctx_b.build_dispatch_context_sync_impl, _SELF, profiles_dir=os.path.dirname(os.path.abspath(__file__))
)
_chat_history_with_marker = functools.partial(_ctx_b.chat_history_with_marker_impl, _SELF)
_build_chat_history_turns = functools.partial(_ctx_b.build_chat_history_turns_impl, _SELF)

def _is_compaction_summary_turn(msg: Any) -> bool:
    try:
        return bool(importlib.import_module("archon.routers.chat").is_compaction_summary_turn(msg))
    except Exception:
        return False

dispatch_to_omniroute_or_container = functools.partial(_orch.dispatch_to_omniroute_or_container_impl_entry, _SELF)
_dispatch_to_omniroute_or_container_exec = functools.partial(_orch.dispatch_exec_with_budget_impl, _SELF)
_dispatch_to_omniroute_or_container_impl = functools.partial(_llm_fb.dispatch_llm_chain_impl, _SELF)
_dispatch_container_branch = functools.partial(_dh.dispatch_container_branch_impl, _SELF)

async def dispatch_to_external_agent(
    agent_id: str, agent_name: str, prompt: str, role: str = "Custom", system_prompt: str = "",
    model: str = "free-forever", timeout: int = 30, provider: str = "",
    reasoning_level: str = "medium", task_id: str = "",
) -> dict:
    container_res = await _dispatch_container_branch(agent_id, agent_name, prompt, model, timeout, task_id)
    if container_res is not None:
        return container_res
    return await dispatch_to_omniroute_or_container(
        agent_id=agent_id, agent_name=agent_name, prompt=prompt, role=role, system_prompt=system_prompt,
        model=model, provider=provider, timeout=timeout, reasoning_level=reasoning_level, task_id=task_id,
    )

def get_flat_framework_map(lang: str = "de") -> dict:
    return _fw.build_flat_framework_map(CATEGORIZED_FRAMEWORKS, CATEGORIZED_FRAMEWORKS_EN, lang=lang)

def _is_english_framework(name: str) -> bool:
    return _fw.is_english_framework(name, CATEGORIZED_FRAMEWORKS, CATEGORIZED_FRAMEWORKS_EN)

def get_framework_info(name: str, lang: str = "") -> dict:
    return _fw.resolve_framework_info(name, CATEGORIZED_FRAMEWORKS, CATEGORIZED_FRAMEWORKS_EN, lang=lang)

def build_final_system_prompt(selected_framework_id: str, base_system_prompt: str = "", lang: str = "") -> str:
    return _fw.build_final_system_prompt_text(
        selected_framework_id, CATEGORIZED_FRAMEWORKS, CATEGORIZED_FRAMEWORKS_EN,
        base_system_prompt=base_system_prompt, lang=lang,
        framework_info_fn=lambda fw_id, target_lang: get_framework_info(fw_id, lang=target_lang),
    )

stream_boardroom_debate = functools.partial(_bs.stream_boardroom_debate_impl, _SELF)

@_bg.boardroom_cancellation_guard
async def _stream_boardroom_debate_inner(*args: Any, **kwargs: Any):
    async for ev in _bs.stream_boardroom_debate_inner_impl(_SELF, *args, **kwargs):
        yield ev

async def run_boardroom_debate(*args: Any, **kwargs: Any) -> dict:
    return await _bs.run_boardroom_debate_impl(stream_boardroom_debate, *args, **kwargs)

async def execute_with_self_correction(*args: Any, **kwargs: Any) -> dict:
    return await _bg.execute_with_self_correction_impl(
        *args, dispatch_fn=dispatch_to_omniroute_or_container, **kwargs
    )
