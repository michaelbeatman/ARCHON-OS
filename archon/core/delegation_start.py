"""Einen Unterauftrag starten: Ziel, Rechte, Isolation, signierte Uebergabe, Kindsitzung."""

from __future__ import annotations

import dataclasses
from typing import Any, Dict, List, Optional

from archon.core.delegation_identity import (
    build_isolation_header_with_negative_scope,
    resolve_isolated_scope_with_role_limits,
)
from archon.core.mission_control import mc_link_subtask_sqlite
from archon.core.runtime import logger
from backend.supervisor_rollover import resolve_supervisor

_DELEGATION_MODEL_ALIASES = frozenset({
    "auto", "best-reasoning", "best-coding", "best-free", "best-vision",
})


def _resolve_delegation_model(requested: str, target_profile: Any) -> str:
    """R3-02-05: LLM-Modellwünsse nie als Freitext in das Modell-Routing.

    Nur symbolische Aliase (``auto/best-*``) werden akzeptiert und gegen das
    Zielprofil aufgelöst. Das effektive Modell stammt ausschliesslich aus der
    Profil-SSOT; ein vom LLM gelieferter Provider/Modell-String wird verworfen.
    """
    raw = str(requested or "").strip()
    alias = raw.lower().removeprefix("auto/").strip()
    if raw and alias not in _DELEGATION_MODEL_ALIASES:
        logger.warning(
            "[Delegation] Modell '%s' vom LLM ist kein symbolischer Alias — "
            "verworfen; Profil-SSOT entscheidet.", raw[:120],
        )
        alias = ""
    prof = target_profile if isinstance(target_profile, dict) else {}
    profile_model = str(prof.get("model") or "").strip()
    if profile_model and profile_model.lower() != "free-forever":
        return profile_model
    # Nur wenn das Zielprofil KEIN Modell declares: symbolischer Fallback.
    role = f"{prof.get('role') or ''} {prof.get('name') or ''} {prof.get('id') or ''}".lower()
    if alias == "best-vision" or any(w in role for w in ("vision", "design", "frontend", "ui", "ux")):
        return "auto/best-vision"
    if alias == "best-reasoning" or any(
        w in role for w in ("strateg", "decision", "legal", "compliance", "law", "finance", "scrum", "board")
    ):
        return "auto/best-reasoning"
    if alias == "best-free":
        return "auto/best-free"
    return "auto/best-coding"


@dataclasses.dataclass
class _DelegationRun:
    """Zustand einer Delegation; jeder Schritt von _execute_delegation ergaenzt ihn."""

    delegator_id: Any
    payload: Dict[str, Any]
    origin_session_id: Any
    ziel_raw: str
    auftrag: str
    modell: str
    prioritaet: str
    reasoning_lvl: str
    acceptance_criteria: str
    reply_to: str
    profiles: List[Dict[str, Any]] = dataclasses.field(default_factory=list)
    ziel: str = ""
    tid: str = ""
    root_ticket: str = ""
    chain: List[str] = dataclasses.field(default_factory=list)
    persisted_chain: tuple[str, ...] = ()
    t_prof: Dict[str, Any] = dataclasses.field(default_factory=dict)
    t_name: str = ""
    d_name: str = ""
    t_model: str = ""
    hop: Dict[str, Any] = dataclasses.field(default_factory=dict)
    isolated_scope: Dict[str, Any] = dataclasses.field(default_factory=dict)
    isolation_header: str = ""
    memory_scope: str = "project"
    memory_acl: List[str] = dataclasses.field(default_factory=list)
    memory_ttl_seconds: int = 86400
    tgt_sess: str = ""
    child_task_id: str = ""
    cancel_scope: str = ""
    child_cancel_token: Any = None
    handoff_payload: Dict[str, Any] = dataclasses.field(default_factory=dict)
    handoff_json: str = ""
    task_id: Optional[str] = None
    needs_activation: bool = False


class _DelegationRejected(Exception):
    """Delegation vor dem Anlegen des Tasks beendet; `receipt` geht an den Delegator."""

    def __init__(self, receipt: Any) -> None:
        super().__init__(str(receipt))
        self.receipt = receipt


def _read_delegation_request(delegator_id: Any, payload: Any, origin_session_id: Any) -> _DelegationRun:
    return _DelegationRun(
        delegator_id=delegator_id,
        payload=payload,
        origin_session_id=origin_session_id,
        ziel_raw=str(payload.get("ziel_agent") or "").strip(),
        auftrag=str(payload.get("auftrag") or "").strip(),
        modell=str(payload.get("modell") or payload.get("model") or "").strip(),
        prioritaet=str(payload.get("prioritaet") or "normal").strip().lower(),
        reasoning_lvl=str(payload.get("reasoning_level") or payload.get("reasoning") or "medium").strip().lower(),
        # Batch D/2: explizite Akzeptanzkriterien aus dem Delegations-Payload.
        acceptance_criteria=str(payload.get("acceptance_criteria") or "").strip(),
        reply_to=str(payload.get("reply_to") or "").strip(),
    )


def _isolate_child_scope(run: _DelegationRun) -> None:
    """Modell, Tool-Grenzen und Memory-Scope des Kindes festlegen."""
    payload, delegator_id, ziel = run.payload, run.delegator_id, run.ziel
    # R3-02-05: nur symbolische Aliase aus dem LLM-Payload zulassen; das
    # tatsächliche Modell kommt immer aus der Zielprofil-SSOT.
    t_model = _resolve_delegation_model(run.modell, run.t_prof)

    # M75/H-15-1: Strikte Rollen- & Tool-Isolation inkl. negativer Grenzen.
    isolated_scope = resolve_isolated_scope_with_role_limits(ziel, t_model, run.profiles)
    isolation_header = build_isolation_header_with_negative_scope(
        isolated_scope, known_id=bool(isolated_scope.get("found"))
    )

    # Batch C: Memory-Scope-Bindung pro Delegation. Sub-Agents operieren
    # standardmäßig im Projekt-Scope; der Delegator steht in der ACL und darf
    # die Ergebnisse mitlesen. TTL verhindert unbeschränktes Wachstum.
    try:
        from backend.core_memory_manager import SCOPE_PROJECT, normalize_scope
        memory_scope = normalize_scope(str(payload.get("memory_scope") or SCOPE_PROJECT))
    except Exception:
        memory_scope = "project"
    memory_acl = [str(delegator_id)] if delegator_id else []
    memory_ttl_seconds = 86400
    isolation_header += (
        f"\nMEMORY_SCOPE: {memory_scope} | ACL: {','.join(memory_acl) or '-'} "
        f"| TTL_SECONDS: {memory_ttl_seconds}"
    )
    run.t_model, run.isolated_scope, run.isolation_header = t_model, isolated_scope, isolation_header
    run.memory_scope, run.memory_acl, run.memory_ttl_seconds = memory_scope, memory_acl, memory_ttl_seconds


def _delegation_autonomy() -> str:
    try:
        from backend.autonomy_settings import get_module_config
        _del_cfg = get_module_config("delegation") or {}
        _del_autonomy = str(_del_cfg.get("autonomy", "manual")).lower()
    except Exception as _aut_exc:
        # D07: fail-closed — ohne verifizierte Config KEIN HITL-Bypass.
        logger.error(
            "[Delegation] Autonomie-Config nicht lesbar — fail-closed manual: %s", _aut_exc
        )
        try:
            from backend.audit_log import chained_audit_log
            chained_audit_log.record_event(
                category="delegation", action="autonomy_config_unavailable",
                agent_id="system", payload={"error": str(_aut_exc)[:300]},
            )
        except Exception:
            logger.error("[Delegation] Audit AUTONOMY_CONFIG_UNAVAILABLE fehlgeschlagen")
        _del_autonomy = "manual"
    return _del_autonomy


def _allocate_child_budget(run: _DelegationRun) -> None:
    new_task_id, _handoff_payload = run.child_task_id, run.handoff_payload
    try:
        from backend.role_budget_engine import allocate_task_budget_to_subagents as _alloc_tb
        _alloc_tb(parent_task_id=new_task_id, total_token_budget=int(_handoff_payload.get("token_budget") or 60000), subtasks=[], total_cost_limit_eur=0.50, orchestrator_reserve_pct=1.0)
    except Exception as _ae:
        logger.warning("[Delegation] Budget-Allokation %s: %s", new_task_id, _ae)


def _record_delegation_span(run: _DelegationRun, worker_task: Any) -> None:
    ziel, delegator_id, task_id = run.ziel, run.delegator_id, run.task_id
    tgt_sess, _tid, _persisted_chain = run.tgt_sess, run.tid, run.persisted_chain
    # D16/MED: echte Kausalkante Parent -> Child im OTel-Baum. Ohne
    # diesen Produzenten existierten nur LLM-/Hop-Spans; Delegationen
    # waren in Trace-Baum und Replay-Fixture unsichtbar. Der aktive
    # Span des Dispatchers ist der Elternspan (kein Self-Parenting),
    # der Child-Task bekommt eine eigene Span-ID.
    try:
        from backend.trace_context import current_span_id, current_trace_id

        _parent_trace = str(current_trace_id() or "")
        _parent_span = str(current_span_id() or "")
        if _parent_trace and _parent_span and _parent_span != "0" * 16:
            from backend.otel_tracer import tracer

            tracer.record_span(
                trace_id=_parent_trace,
                name=f"delegation.{ziel}",
                span_type="delegation",
                parent_span_id=_parent_span,
                agent_id=str(ziel),
                attributes={
                    "delegation.parent_agent": str(delegator_id),
                    "delegation.child_task_id": str(task_id or ""),
                    "delegation.session_id": str(tgt_sess),
                    "delegation.trajectory_id": str(_tid),
                    "delegation.depth": len(_persisted_chain),
                },
                status="OK" if worker_task is not None else "ERROR",
            )
    except Exception as _span_exc:
        try:
            from backend.trace_context import note_local_trace_error

            note_local_trace_error("delegation-span", _span_exc)
        except Exception:
            logger.warning("[Delegation] Delegations-Span nicht geschrieben: %s", _span_exc)


def _link_delegation_to_project(run: _DelegationRun, parent_pid: str) -> None:
    payload, delegator_id, auftrag = run.payload, run.delegator_id, run.auftrag
    task_id, d_name, t_name = run.task_id, run.d_name, run.t_name
    try:
        parent_title_var = str(payload.get("projekt_titel") or payload.get("titel") or "").strip()
        mc_link_subtask_sqlite(
            parent_pid,
            task_id,  # type: ignore[arg-type]
            parent_defaults={
                "id": parent_pid,
                "title": parent_title_var or f"Delegationsprojekt {parent_pid}",
                "agent_id": delegator_id,
                "agent_name": d_name,
                "status": "active",
                "phase": "in_progress",
                "created_via": "delegation_bridge",
                "capture_input": auftrag[:400],
                "target_action": "none",
            },
            child_updates={
                "agent_name": t_name,
                "phase": "in_progress",
                "created_via": "delegation_bridge",
                "capture_input": auftrag[:400],
                "target_action": "none",
            } if task_id else None,
        )
        logger.info(f"[Delegation] Fan-in Link '{parent_pid}' -> '{task_id}' in kanban.db gespeichert")
    except Exception as fan_err:
        logger.warning(f"[Delegation] Fan-in-Anbindung fehlgeschlagen: {fan_err}")


def _delegation_receipt_text(run: _DelegationRun, delegation_error: Optional[str]) -> str:
    ziel, ziel_raw, t_name, task_id = run.ziel, run.ziel_raw, run.t_name, run.task_id
    tgt_sess, t_model = run.tgt_sess, run.t_model
    resolve_str = f" [aufgelöst von '{ziel_raw}']" if ziel_raw and ziel_raw != ziel else ""
    if delegation_error:
        # F-039: ehrlicher Fehlerstatus statt gruener Quittung.
        return (f"❌ DELEGATION BLOCKIERT — Ziel: {ziel} ({t_name}{resolve_str}) | "
                f"Kanban-Task: {task_id or 'n/a'} | Grund: {delegation_error} | "
                f"Der Fehler liegt in der DLQ (`delegation_result`). "
                f"Eskalation: @{resolve_supervisor(ziel)}")
    activated = " | Profil war inaktiv und wurde automatisch aktiviert" if run.needs_activation else ""
    return (f"✅ DELEGATION QUITTUNG — Ziel: {ziel} ({t_name}{resolve_str}){activated} | Kanban-Task: {task_id or 'n/a'} | "
            f"Sub-Session: {tgt_sess} | Modell (Empfehlung): {t_model} | "
            f"Ausführung: Hermes-Agent-Worker | Ergebnis erscheint im Kanban und wird automatisch in die Sub-Session gespiegelt."
            f" | Eskalation: @{resolve_supervisor(ziel)}")
