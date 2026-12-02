# -*- coding: utf-8 -*-
"""Cycle-free runtime port adapters for core_dispatcher leaf modules.

Imports ONLY modules verified to have zero transitive path back to
``core_dispatcher`` (0 new SCC cycles) and zero ``archon.routers.*`` imports.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.core_dispatcher")


def boardroom_clear_scope(scope: str) -> None:
    from backend.cancellation import clear_scope

    clear_scope(scope)


def boardroom_spawn_task(coro: Any, *, name: str) -> Any:
    from archon.core.task_registry import spawn as _tracked_spawn

    return _tracked_spawn(coro, name=name)


def ctx_compile_core_memory(*, agent_id: str) -> Any:
    from backend.core_memory_manager import core_memory_manager

    return core_memory_manager.compile_system_prompt_injection(agent_id=agent_id)


def ctx_select_bandit_model() -> Any:
    from backend.bandit_model_router import bandit_model_router

    return bandit_model_router.select_best_model()


async def orch_throttle_acquire(agent_id: str, slot_id: str, *, priority: int) -> Any:
    from backend.concurrency_throttle import concurrency_throttle

    return await concurrency_throttle.acquire_slot(agent_id, slot_id, priority=priority)


async def orch_throttle_release(slot_id: str, *, slot_key: Any) -> Any:
    from backend.concurrency_throttle import concurrency_throttle

    return await concurrency_throttle.release_slot(slot_id, slot_key=slot_key)


async def orch_bulkhead_acquire(scheduling_class: str, *, owner_id: str) -> Tuple[Any, Any]:
    from backend.scheduling_bulkheads import scheduling_bulkheads

    return scheduling_bulkheads, await scheduling_bulkheads.acquire(
        scheduling_class, owner_id=owner_id
    )


def orch_cache_lookup(prompt: str, *, model: str, scope_key: str) -> Any:
    from backend.semantic_cache import semantic_cache_manager

    return semantic_cache_manager.lookup(prompt, model=model, scope_key=scope_key)


def orch_cache_invalidate(prompt: str, *, model: str, scope_key: str) -> Any:
    from backend.semantic_cache import semantic_cache_manager

    return semantic_cache_manager.invalidate(prompt, model=model, scope_key=scope_key)


def orch_cache_store(prompt: str, content: str, *, model: str, scope_key: str) -> Any:
    from backend.semantic_cache import semantic_cache_manager

    return semantic_cache_manager.store(prompt, content, model=model, scope_key=scope_key)


def orch_ensure_trace_parent_span() -> Optional[str]:
    try:
        from backend.trace_context import current_span_id, current_trace_id, ensure_trace

        if not current_trace_id():
            ensure_trace()
        return current_span_id() or None
    except Exception:
        return None


def orch_start_trace(name: str, *, task_id: Optional[str], agent_id: str) -> Optional[str]:
    try:
        from backend.otel_tracer import tracer

        return tracer.start_trace(name, task_id=task_id, agent_id=agent_id)
    except Exception:
        return None


def orch_record_and_end_trace(**kwargs: Any) -> None:
    from backend.otel_tracer import tracer

    tr_id = kwargs["trace_id"]
    status = kwargs["status"]
    tracer.record_span(span_type="llm", **kwargs)
    tracer.end_trace(tr_id, status=status)


def orch_note_trace_error(stage: str, exc: Exception) -> None:
    from backend.trace_context import note_local_trace_error

    note_local_trace_error(stage, exc)


def orch_finalize_trace_on_error(
    tr_id: str, err: BaseException, *, parent_span_id: Optional[str], agent_id: str
) -> None:
    from backend.otel_tracer import finalize_trace_on_error

    finalize_trace_on_error(tr_id, err, parent_span_id=parent_span_id, agent_id=agent_id)


def orch_bandit_record_outcome(*, model_id: str, success: bool, latency_ms: float) -> Any:
    from backend.bandit_model_router import bandit_model_router

    return bandit_model_router.record_outcome(
        model_id=model_id, success=success, latency_ms=latency_ms
    )


def llm_prune_tools(prompt: str, tools: List[Dict[str, Any]]) -> Any:
    import jev_router

    return jev_router.prune_tools(prompt, tools)


def llm_search_learnings(query_hint: str, *, limit: int, agent_id: str, tenant_id: str) -> Any:
    from local_memory_bridge import memory_bridge as bridge

    return bridge.search_learnings(
        query_hint, limit=limit, agent_id=agent_id, tenant_id=tenant_id
    )


def llm_collect_api_keys() -> Dict[str, Any]:
    import api_provider

    return dict(api_provider.collect_keys() or {})


def llm_select_fallback_plan(*, preferred: str) -> Dict[str, Any]:
    from backend.provider_circuit_breaker import provider_breaker

    return dict(provider_breaker.select_provider(preferred=preferred)[1])


def llm_classify_execution_request(*, prompt: str) -> Dict[str, Any]:
    from backend.execution_routing_guard import classify_execution_request

    return dict(classify_execution_request(prompt=prompt))


def llm_classify_data(prompt: str) -> Dict[str, Any]:
    from backend.data_classifier import DataClassifier

    return dict(DataClassifier.classify(prompt))


def llm_provider_breaker() -> Any:
    from backend.provider_circuit_breaker import provider_breaker

    return provider_breaker


def inject_child_trace_headers(headers: Dict[str, str]) -> Dict[str, str]:
    from backend.trace_context import child_span, inject_headers

    with child_span():
        return inject_headers(headers)


def inject_child_trace_with_ids(headers: Dict[str, str]) -> Tuple[Dict[str, str], str, str]:
    from backend.trace_context import child_span, current_span_id, current_trace_id, inject_headers

    with child_span() as (_tid, _sid, _parent):
        return inject_headers(headers), current_trace_id(), str(current_span_id() or _sid or "")


def set_scheduling_class_leaf(value: str, ctx_var: Any) -> str:
    from backend.scheduling_bulkheads import set_scheduling_class as _set

    cls = _set(value)
    ctx_var.set(cls)
    return cls


def current_scheduling_class_leaf(ctx_var: Any) -> str:
    from backend.scheduling_bulkheads import current_scheduling_class as _current

    return str(_current() or ctx_var.get())


def current_trace_id_leaf() -> str:
    from backend.trace_context import current_trace_id

    return str(current_trace_id() or "")


def boardroom_cancel_token_leaf(
    *, task_id: Optional[str], fallback: Optional[str], impl_fn: Any
) -> Any:
    from backend.cancellation import get_child_token, task_scope

    return impl_fn(
        task_id=task_id, fallback=fallback, get_child_token_fn=get_child_token, task_scope_fn=task_scope
    )

