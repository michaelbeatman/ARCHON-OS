"""P4-B: Node-Ausfuehrung, HITL-Registrierung, Budget und Kanban-Sync.

Exakt aus workflow_dag_runner.py extrahiert; keine Verhaltensaenderung.
"""

from __future__ import annotations

import asyncio
import datetime
import json
import logging
import random
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.workflow_dag")

from backend.dag_observability import _recovery_audit  # noqa: E402
from backend.dag_persistence import (  # noqa: E402
    ExecutorFn,
    _connect,
    _idem_claim_sync,
    _idem_io,
    _idem_record_sync,
    _ledger_tenant,
)


def _update_kanban_task_status(
    task_id: Optional[str],
    status: str,
    *,
    result: Optional[str] = None,
    block_kind: Optional[str] = None,
    event_kind: Optional[str] = None,
    event_payload: Optional[Dict[str, Any]] = None,
) -> None:
    if not task_id:
        return
    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    # Ein transienter SQLite-Lock (z. B. paralleler Task-Write) darf den Kanban-Sync
    # NICHT still schlucken — sonst bleibt ein wartender Gate-Task sichtbar falsch.
    # Deshalb: 1 Retry mit kurzem Backoff, erst danach sichtbarer DEBUG-Log.
    last_exc: Exception = RuntimeError("nicht ausgefuehrt")
    for _attempt in range(2):
        try:
            from backend.operations_api import _get_kanban_connection

            conn = _get_kanban_connection()
            try:
                if status == "in_progress":
                    conn.execute(
                        "UPDATE tasks SET status = 'in_progress', started_at = COALESCE(started_at, ?) WHERE id = ?",
                        (now_iso, task_id),
                    )
                elif status == "done":
                    conn.execute(
                        "UPDATE tasks SET status = 'done', completed_at = ?, result = ?, block_kind = NULL WHERE id = ?",
                        (now_iso, (result or "")[:12000], task_id),
                    )
                elif status in ("blocked", "failed", "review"):
                    conn.execute(
                        "UPDATE tasks SET status = ?, result = COALESCE(?, result), block_kind = COALESCE(?, block_kind) WHERE id = ?",
                        (status, (result or "")[:12000] if result is not None else None, block_kind, task_id),
                    )
                else:
                    conn.execute("UPDATE tasks SET status = ? WHERE id = ?", (status, task_id))

                if event_kind:
                    conn.execute(
                        "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, ?, ?, ?)",
                        (task_id, event_kind, json.dumps(event_payload or {}, ensure_ascii=False), now_iso),
                    )
                conn.commit()
            finally:
                conn.close()
            last_exc = None  # type: ignore[assignment]
            break
        except Exception as exc:
            last_exc = exc
            if _attempt == 0:
                time.sleep(0.5)
    if last_exc is not None:
        logger.debug(f"[WorkflowDAG] Kanban-Sync fuer {task_id} fehlgeschlagen (2 Versuche): {last_exc}")

    try:
        from archon.core.runtime import broadcast_event
        broadcast_event("kanban_updated", {"action": "workflow_node", "task_id": task_id, "status": status})
    except Exception as exc:
        logger.debug(f"[WorkflowDAG] broadcast_event fuer {task_id} fehlgeschlagen (Fallback): {exc}")

def _register_hitl_gate_decision(
    run_id: str,
    wf_id: str,
    node: Dict[str, Any],
    upstream: Dict[str, Any],
    db_path: Optional[str] = None,
    tenant_id: Optional[str] = None,
) -> Optional[str]:
    node_id = str(node.get("id") or "")
    # Doppelte HITL-Decisions verhindern: falls fuer (run_id, node_id) bereits
    # eine Decision existiert, diese wiederverwenden statt neu anzulegen.
    try:
        with _connect(db_path, tenant_id=tenant_id) as conn:
            row = conn.execute(
                "SELECT output_json FROM workflow_node_states "
                "WHERE tenant_id = ? AND run_id = ? AND node_id = ?",
                (_ledger_tenant(), run_id, node_id),
            ).fetchone()
        if row:
            prev_out = json.loads(row["output_json"] or "{}")
            prev_id = prev_out.get("decision_id")
            if prev_id:
                return str(prev_id)
    except RuntimeError:
        # D03/H2: Tenant-/Pfad-Auflösung nie als "kein Duplikat" fehlinterpretieren.
        raise
    except Exception as exc:
        logger.debug(f"[WorkflowDAG] HITL-Decision-Dedupe-Check fehlgeschlagen: {exc}")
    try:
        # A1: bestehende Factory-Injektion statt backend -> archon.routers.
        from archon.core.permissions import get_decision_factory

        create_decision = get_decision_factory()
        if create_decision is None:
            logger.debug("[WorkflowDAG] Decision-Factory nicht registriert — HITL-Gate bleibt ohne Decision-ID")
            return None
        node_title = str(node.get("title") or node.get("id") or "Haltepunkt").strip()
        node_prompt = str(node.get("prompt") or "").strip()
        title = f"Workflow-Freigabe: {node_title} ({run_id})"
        gate_warnings: List[str] = []
        for _up_val in (upstream or {}).values():
            if isinstance(_up_val, dict):
                for _w in (_up_val.get("warnings") or []):
                    _ws = str(_w or "").strip()
                    if _ws and _ws not in gate_warnings:
                        gate_warnings.append(_ws)
        summary_lines = [
            f"Vorlage: {wf_id} (Lauf {run_id})",
            f"Haltepunkt: {node_title} ({node_id})",
        ]
        if node_prompt:
            summary_lines.append(f"Zu pruefen: {node_prompt}")
        else:
            summary_lines.append("Zu pruefen: Ergebnisse der vorherigen Schritte im Detailbereich pruefen und freigeben.")
        if gate_warnings:
            summary_lines.append("Warnung: " + " | ".join(gate_warnings))
        deci = create_decision(
            "workflow_hitl_gate",
            title,
            "\n".join(summary_lines),
            ref_id=f"{run_id}:{node.get('id')}",
            # A6/D04: Vier-Augen-Fail-Closed verlangt einen zuordenbaren Ersteller.
            # Hintergrund-DAG ohne interaktive Session -> dokumentierter
            # Service-Principal als verantwortlicher Produzent.
            created_by="workflow-dag-service",
        )
        if isinstance(deci, dict):
            return str(deci.get("id") or deci.get("task_id") or "")
    except Exception as exc:
        logger.warning(f"[WorkflowDAG] HITL-Decision konnte nicht angelegt werden: {exc}")
    return None


@dataclass
class _ResearchStep:
    """Aufgelöste Modell- und Agentenangaben eines Research-Knotens."""

    node: Dict[str, Any]
    model: str
    agent_id: str
    provider: str
    # Verbrauch aller Modellaufrufe dieses Knotens.
    usage: Dict[str, Any]


def _research_step(node: Dict[str, Any]) -> _ResearchStep:
    step_model = str(node.get("model") or "").strip()
    step_agent_id = str(node.get("agent_id") or "research_scout").strip() or "research_scout"
    step_provider = str(node.get("provider") or "").strip()
    if not step_provider and step_model.lower().startswith("openrouter/"):
        step_provider = "openrouter"
    return _ResearchStep(
        node=node, model=step_model, agent_id=step_agent_id, provider=step_provider,
        usage={"input_tokens": 0, "output_tokens": 0, "model": step_model},
    )


def _research_query(node: Dict[str, Any], upstream: Dict[str, Any]) -> str:
    query = str(node.get("query") or node.get("prompt") or "").strip()
    # Upstream-Kontext (z. B. Quell-Notizen der Campaign) anhaengen.
    extra = []
    for _nid, up in (upstream or {}).items():
        if isinstance(up, dict):
            txt = str(up.get("content") or up.get("synthesis") or "").strip()
            if txt:
                extra.append(txt[:2000])
    if extra:
        query = f"{query}\n\nZusaetzlicher Kontext:\n" + "\n---\n".join(extra[:4])
    return query


def _research_llm_call(step: _ResearchStep, loop: asyncio.AbstractEventLoop) -> Callable[..., Dict[str, Any]]:
    """Modellaufruf für den Research-Thread: budgetiert und auf dem Haupt-Loop."""
    node, agg_res = step.node, step.usage

    def _workflow_research_llm_call(
        call_model: str,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int = 1200,
        phase: str = "research_llm",
    ) -> Dict[str, Any]:
        eff_model = str(call_model or step.model or "openrouter/mistralai/mistral-5-flash").strip()
        eff_prov = step.provider or ("openrouter" if eff_model.lower().startswith("openrouter/") else "")
        coro = _dispatch_with_node_budget(
            node,
            agg_res,
            eff_model,
            prompt=user_prompt,
            agent_id=step.agent_id,
            agent_name=str(node.get("title") or step.agent_id),
            role="Research Analyst",
            system_prompt=system_prompt,
            model=eff_model,
            provider=eff_prov,
            timeout=int(node.get("timeout_sec") or 120),
            reasoning_level=str(node.get("reasoning_effort") or "medium"),
            task_id=str(node.get("kanban_task_id") or node.get("id") or ""),
            _phase=phase,
        )
        fut = asyncio.run_coroutine_threadsafe(coro, loop)
        d_out, blocked = fut.result(timeout=float(node.get("timeout_sec") or 180))
        if isinstance(d_out, dict):
            agg_res["input_tokens"] = int(agg_res.get("input_tokens") or 0) + int(d_out.get("input_tokens") or 0)
            agg_res["output_tokens"] = int(agg_res.get("output_tokens") or 0) + int(d_out.get("output_tokens") or 0)
            if d_out.get("model"):
                agg_res["model"] = str(d_out["model"])
        if blocked:
            return d_out if isinstance(d_out, dict) else {"status": "blocked", "error": "NODE_BUDGET_BLOCKED"}
        return d_out if isinstance(d_out, dict) else {"status": "error", "error": "invalid_dispatch_response"}

    return _workflow_research_llm_call


def _research_run_kwargs(step: _ResearchStep, llm_call: Callable[..., Dict[str, Any]]) -> Dict[str, Any]:
    node = step.node
    run_kwargs: Dict[str, Any] = {
        "max_rounds": max(1, min(4, int(node.get("max_rounds", 2)))),
        "max_pages": max(1, min(10, int(node.get("max_pages", 4)))),
        "depth": max(1, min(5, int(node.get("depth", 3)))),
        "llm_call": llm_call,
    }
    if step.model:
        run_kwargs["model"] = step.model
        run_kwargs["fast_model"] = step.model
    search_query = str(node.get("search_query") or "").strip()
    if search_query:
        run_kwargs["search_query"] = search_query
    if isinstance(node.get("engines"), list) and node.get("engines"):
        run_kwargs["engines"] = [str(e).strip() for e in node["engines"] if str(e).strip()]
    return run_kwargs


def _research_failure_reason(result: Dict[str, Any], sources: List[Any]) -> str:
    raw_reason = str(result.get("failure_reason") or "").strip()
    if raw_reason:
        return raw_reason
    if result.get("status") == "no_evidence" or not sources:
        return "keine Treffer gefunden"
    err_code = str(result.get("error_code") or result.get("synthesis_error_code") or result.get("status") or "").strip()
    return f"Modellfehler ({err_code})" if err_code else "Modellfehler (leere Synthese)"


def _research_source_lines(sources: List[Any]) -> List[str]:
    source_lines = []
    for idx, src in enumerate(sources[:12], start=1):
        if not isinstance(src, dict):
            continue
        title = str(src.get("title") or src.get("name") or "")[:120]
        url = str(src.get("url") or src.get("link") or "")[:200]
        domain = str(src.get("domain") or "")
        source_lines.append(f"[{idx}] {title} — {domain} — {url}")
    return source_lines


def _save_research_dossier(result: Dict[str, Any], query: str) -> str:
    """Batch D: Dossier aus dem strukturierten v2-Ergebnis schreiben.

    Gleicher Pfad wie run_research_mission_reflect. Fehler dürfen den
    Research-Knoten nicht scheitern lassen.
    """
    import research_engine_v2

    try:
        return str(research_engine_v2.save_dossier_for_result(result, query) or "")
    except Exception as exc:
        logger.debug("[WorkflowDAG] Research-Dossier nicht gespeichert: %s", exc)
        return ""


def _research_usage(step: _ResearchStep, result: Dict[str, Any]) -> Dict[str, Any]:
    """Tokens, Modell und Kosten (Modellaufrufe plus bezahlte Websuche)."""
    agg_res = step.usage
    r_in = int(agg_res.get("input_tokens") or result.get("input_tokens") or 0)
    r_out = int(agg_res.get("output_tokens") or result.get("output_tokens") or 0)
    r_model = str(agg_res.get("model") or result.get("model") or step.model or "")
    r_cost_usd, r_cost_unverified = _compute_node_cost(
        res={"input_tokens": r_in, "output_tokens": r_out},
        model=r_model,
        _esc_model="",
        _repair_in=0,
        _repair_out=0,
        _esc_in=0,
        _esc_out=0,
        _repair_model_used="",
    )
    r_cost_usd = float(r_cost_usd or 0.0) + float(result.get("search_cost_usd") or 0.0)
    return {
        "model": r_model,
        "input_tokens": r_in,
        "output_tokens": r_out,
        "cost_usd": r_cost_usd,
        "cost_unverified": r_cost_unverified,
    }


def _research_warnings(
    step: _ResearchStep, result: Dict[str, Any], usage: Dict[str, Any], single_domain: bool
) -> List[str]:
    """Bucht die Suchkosten und sammelt alle sichtbaren Hinweise."""
    from backend.daily_budget import book_external_cost
    from backend.price_notice import price_warning
    from backend.role_budget_engine import record_budget_usage

    source_warnings: List[str] = [str(w) for w in (result.get("search_warnings") or [])]
    source_warnings += [w for w in (
        book_external_cost(record_budget_usage, step.agent_id, float(result.get("search_cost_usd") or 0.0)),
        price_warning(usage["model"]) if usage["input_tokens"] or usage["output_tokens"] else "",
    ) if w]
    if single_domain:
        source_warnings.append("Hinweis: Alle Quellen stammen von weniger als zwei unabhaengigen Domains.")
    return source_warnings


async def _execute_research_dag_node(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
    """Nativer Research-Knoten: ruft research_engine_v2 (echte Quellen) statt
    eines Prompt-Agenten auf. P1/Content B1: vorher war 'Research' nur ein
    LLM-Auftrag ohne Triangulation, Quellenbewertung oder Zitationen.

    Laeuft in einem Thread, weil die Research-Engine synchron HTTP + LLM macht.
    """
    from backend.daily_budget import exhausted_message
    budget_stop = exhausted_message()
    if budget_stop:
        # Vor der ersten bezahlten Websuche stoppen, nicht erst beim Modellaufruf.
        return {**_blocked_node_result(node, "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED"), "content": budget_stop}
    query = _research_query(node, upstream)
    step = _research_step(node)
    llm_call = _research_llm_call(step, asyncio.get_running_loop())

    try:
        import research_engine_v2
        from backend.research_web_search import format_hook_examples
        result = await asyncio.to_thread(
            research_engine_v2.run_research_mission_v2,
            query,
            **_research_run_kwargs(step, llm_call),
        )
    except Exception as exc:
        logger.error("[WorkflowDAG] Research-Knoten fehlgeschlagen: %s", exc, exc_info=exc)
        reason = f"Recherche abgebrochen ({type(exc).__name__}): {exc}"
        return {
            "status": "error",
            "error": reason,
            "content": f"Research fehlgeschlagen ({reason})",
            "agent_id": step.agent_id,
            "node_id": node.get("id"),
            "input_tokens": int(step.usage.get("input_tokens") or 0),
            "output_tokens": int(step.usage.get("output_tokens") or 0),
        }

    synthesis = str(result.get("synthesis") or "")
    # research_engine_v2 liefert 'triangulation_verdict'; alte Mocks/Fixtures
    # nutzen 'verdict'. Beide Keys werden unterstuetzt (P2-Verdict-Fix).
    verdict = str(result.get("triangulation_verdict") or result.get("verdict") or "")
    sources = result.get("sources") or []
    ok = bool(synthesis) and result.get("status") not in ("no_evidence", "error")
    failure_reason = "" if ok else _research_failure_reason(result, sources)
    source_lines = _research_source_lines(sources)
    dossier_path = ""
    if ok and str(result.get("status")) == "success":
        dossier_path = _save_research_dossier(result, query)

    content = (
        "### Research-Synthese (quellenbasiert)\n"
        f"{synthesis or ('(keine Synthese — Grund: ' + failure_reason + ')')}\n\n"
        f"### Verifikationsstatus\n{verdict}\n\n"
        f"### Belegquellen ({len(sources)})\n" + "\n".join(source_lines)
        + (f"\n\n### Research-Dossier\n{dossier_path}" if dossier_path else "")
        + format_hook_examples(result.get("hook_examples") or [])
    )
    usage = _research_usage(step, result)
    unique_domains = sorted({
        str(src.get("domain") or "").strip().lower()
        for src in sources
        if isinstance(src, dict) and str(src.get("domain") or "").strip() and not src.get("ai_generated")
    })
    source_warnings = _research_warnings(step, result, usage, ok and len(unique_domains) < 2)

    out_dict: Dict[str, Any] = {
        "status": "success" if ok else "error",
        "content": content,
        "synthesis": synthesis,
        "sources": sources,
        "verdict": verdict,
        "total_sources": len(sources),
        "unique_domains": len(unique_domains),
        "dossier_path": dossier_path,
        "agent_id": step.agent_id,
        "node_id": node.get("id"),
        **usage,
    }
    if source_warnings:
        out_dict["warnings"] = source_warnings
    if not ok:
        out_dict["error"] = failure_reason
    return out_dict


def _estimate_dag_node_cost_eur(node: Dict[str, Any], model: str) -> float:
    """D02/M1: konservative Kostenprognose VOR dem ersten Dispatch.

    Ein Node ohne eigenes ``max_budget_eur`` lieferte bisher die Schaetzung 0.
    Damit griff der Run-Cap erst NACH dem ersten (unerbezifferten) Call — ein
    einziger Dispatch konnte den Run-Cap sprengen. Die Prognose nutzt die
    deklarierten Token-Schaetzungen des Nodes und sonst einen konservativen
    Default. Ist keine Prognose moeglich, bleibt der Run-Rest zusaetzlich
    ueber ``_dag_run_cap_remaining_eur`` in ``_node_budget_ok`` erzwungen.
    """
    declared = float(node.get("max_budget_eur") or 0.0)
    if declared > 0.0:
        return declared
    projected_in = max(0, int(float(node.get("estimated_input_tokens") or node.get("token_budget") or 0)))
    projected_out = max(0, int(float(node.get("estimated_output_tokens") or node.get("estimated_tokens") or 0)))
    if projected_in <= 0 and projected_out <= 0:
        projected_in, projected_out = 4096, 1024
    try:
        from backend.llm_kernel import estimate_model_cost_usd
        from backend.role_budget_engine import USD_TO_EUR_RATE
        return float(estimate_model_cost_usd(
            model or "deepseek/deepseek-chat", projected_in, projected_out,
        )) * USD_TO_EUR_RATE
    except Exception:
        return 0.0


def _node_budget_ok(node: Dict[str, Any], res: Dict[str, Any], model: str, phase: str) -> bool:
    """D13/MED: kumulierter Node-Verbrauch vor JEDEM Folge-Dispatch pruefen."""
    used = max(0, int(res.get("input_tokens") or 0) + int(res.get("output_tokens") or 0))
    tok_cap = int(float(node.get("token_budget") or 0))
    if tok_cap > 0 and used > tok_cap:
        logger.error("[WorkflowDAG] Node-Budget %s: %s/%s Tokens (%s)", phase, used, tok_cap, node.get("id"))
        return False
    # D02/M1: der verbleibende Run-Rest ist der effektive Cap, sobald der Node
    # keinen eigenen hat — nicht der volle Run-Cap. Sonst koennen Tool-Loop-
    # Folgedispatche den bereits verbrauchten Betrag erneut ausgeben.
    cap = (
        node.get("max_budget_eur")
        or node.get("_dag_run_cap_remaining_eur")
        or node.get("_dag_max_budget_eur")
    )
    if cap:
        try:
            from backend.llm_kernel import estimate_model_cost_usd
            from backend.role_budget_engine import USD_TO_EUR_RATE
            cost_eur = float(estimate_model_cost_usd(
                model or "deepseek/deepseek-chat",
                max(0, int(res.get("input_tokens") or 0)),
                max(0, int(res.get("output_tokens") or 0)),
            )) * USD_TO_EUR_RATE
            if cost_eur > float(cap) + 1e-6:
                logger.error("[WorkflowDAG] Node-EUR-Cap %s: %.4f/%.4f (%s)", phase, cost_eur, float(cap), node.get("id"))
                return False
        except Exception:
            return False
    tid = str(node.get("_trajectory_id") or "")
    if tid.startswith("traj-"):
        try:
            from backend.trajectory_budget import get_trajectory
            row = get_trajectory(tid)
            if row and str(row.get("state") or "") == "blocked":
                return False
            if row and used + int(row.get("tokens_used") or 0) > int(row.get("max_tokens") or 0):
                return False
        except Exception:
            return False
    return True


def _blocked_node_result(node: Dict[str, Any], reason: str) -> Dict[str, Any]:
    return {
        "status": "error", "error": reason, "block_kind": "node_budget",
        "needs_human": True, "failure_reason": reason,
        "node_id": node.get("id"),
        "agent_id": str(node.get("agent_id") or ""),
        "content": "", "cost_usd": 0.0,
    }


async def _dispatch_with_node_budget(
    node: Dict[str, Any], res: Dict[str, Any], base_model: str, **kwargs: Any
) -> tuple:
    phase = str(kwargs.pop("_phase", "dispatch"))
    if not _node_budget_ok(node, res, str(kwargs.get("model") or base_model), phase):
        return _blocked_node_result(node, "NODE_TOKEN_BUDGET_EXCEEDED"), True
    # D13/MED: Token-Cap ZUR LAUFZEIT durchsetzen. `record_tokens()` lief frueher
    # erst nach dem Run — `tokens_used` blieb waehrenddessen konstant 0.
    _tid = str(node.get("_trajectory_id") or "")
    _rid = ""
    if _tid.startswith("traj-"):
        _projected = max(1, int(res.get("input_tokens") or 0) + int(res.get("output_tokens") or 0))
        try:
            from backend.trajectory_budget import reserve_tokens
            _token_res = reserve_tokens(
                _tid, _projected, reason=f"dag_dispatch:{node.get('id')}:{phase}"
            )
            if not _token_res.get("allowed", False):
                logger.error("[WorkflowDAG] Trajectory-Token-Cap vor Dispatch: %s", _token_res.get("reason"))
                return _blocked_node_result(node, "TRAJECTORY_TOKEN_CAP"), True
            _rid = str(_token_res.get("reservation_id") or "")
        except Exception as _tok_exc:
            logger.error("[WorkflowDAG] Token-Reservierung fehlgeschlagen (fail-closed): %s", _tok_exc)
            return _blocked_node_result(node, "TRAJECTORY_TOKEN_CAP"), True
    import core_dispatcher
    _out: Any = None
    try:
        _out = await core_dispatcher.dispatch_to_omniroute_or_container(**kwargs)
        return _out, False
    finally:
        # H01: JEDER Dispatch-Beleg wird einzeln abgerechnet — nicht erst am
        # Run-Ende gegen die juengste offene Reservierung. Bei Block/Fehler/
        # Cancel wird die Schätzung freigegeben (kein dauerhaftes reserved_tokens).
        if _rid:
            try:
                from backend.trajectory_budget import finalize_tokens, release_tokens
                _ok = isinstance(_out, dict) and str(_out.get("status") or "success").lower() not in (
                    "error", "failed", "blocked", "cancelled"
                )
                if _ok:
                    _actual = max(0, int(_out.get("input_tokens") or 0)) + max(0, int(_out.get("output_tokens") or 0))
                    finalize_tokens(
                        _tid, reservation_id=_rid, actual_tokens=_actual, outcome="settled",
                        reason=f"dag_dispatch:{node.get('id')}:{phase}",
                    )
                else:
                    release_tokens(
                        _tid, reservation_id=_rid,
                        reason=f"dag_dispatch_failed:{node.get('id')}:{phase}",
                    )
            except Exception as _settle_exc:
                logger.error("[WorkflowDAG] Trajectory-Reservierung %s nicht abgerechnet: %s", _rid, _settle_exc)
                _recovery_audit("trajectory_settle_failed", {
                    "reservation_id": _rid, "node_id": str(node.get("id") or ""),
                    "detail": f"{type(_settle_exc).__name__}: {_settle_exc}"[:500],
                })


def _compute_node_cost(
    *,
    res: Dict[str, Any],
    model: str,
    _esc_model: str,
    _repair_in: int,
    _repair_out: int,
    _esc_in: int,
    _esc_out: int,
    _repair_model_used: str,
) -> Tuple[Optional[float], bool]:
    """B8/S2: Kosten-Tail als modul-lokaler Helper.

    Bewusst IN dieser Datei (nicht in ``backend/workflow_nodes/``): der
    Source-Text-Test ``test_reaudit_stage9.py:54-58`` sucht die Marker
    ``_cost_usd = None`` und ``Kostenberechnung fehlgeschlagen`` in der ganzen
    Datei. Sie muessen physisch hier stehen bleiben.

    Der ``locals().get(...)``-Zugriff bleibt 1:1 erhalten: die 5 Werte aus
    Cluster 7 kommen als **gleichnamige Parameter** herein, ``locals()`` findet
    sie also exakt wie zuvor im Facade-Scope. Keine Mechanik-Aenderung.
    """
    _cost_usd: Optional[float] = 0.0
    _cost_unverified = True
    try:
        from backend.llm_kernel import estimate_model_cost_usd as _est_cost
        _rep_in_tok = int(locals().get("_repair_in", 0) or 0)
        _rep_out_tok = int(locals().get("_repair_out", 0) or 0)
        _esc_in_tok = int(locals().get("_esc_in", 0) or 0)
        _esc_out_tok = int(locals().get("_esc_out", 0) or 0)
        _base_in = int(res.get("input_tokens") or 0) - _rep_in_tok - _esc_in_tok
        _base_out = int(res.get("output_tokens") or 0) - _rep_out_tok - _esc_out_tok
        if not (_base_in or _base_out or _rep_in_tok or _rep_out_tok or _esc_in_tok or _esc_out_tok):
            return None, True
        if _base_in or _base_out:
            _cost_usd += _est_cost(model, _base_in, _base_out)
        if _rep_in_tok or _rep_out_tok:
            _cost_usd += _est_cost(locals().get("_repair_model_used") or model, _rep_in_tok, _rep_out_tok)
        if _esc_in_tok or _esc_out_tok:
            _cost_usd += _est_cost(_esc_model or model, _esc_in_tok, _esc_out_tok)
        _cost_usd = round(_cost_usd, 6)
        _cost_unverified = False
    except Exception as _cost_exc:
        # D12: kein 0.0 als realer Wert bei fehlgeschlagener Berechnung.
        logger.error("[WorkflowDAG] Kostenberechnung fehlgeschlagen: %s", _cost_exc)
        _cost_usd = None
        _cost_unverified = True
    return _cost_usd, _cost_unverified


def _build_node_output(
    *,
    node: Dict[str, Any],
    agent_id: str,
    model: str,
    res: Dict[str, Any],
    content: str,
    is_error: bool,
    kanban_task_id: Optional[str],
    _cost_usd: Optional[float],
    _cost_unverified: bool,
    quality_report: Optional[Dict[str, Any]],
    revisions_used: int,
    deliverable_path: str,
    tool_trace: List[Dict[str, Any]],
    parsed_output: Optional[Any],
) -> Dict[str, Any]:
    """B8/S2: Return-Normalisierung als modul-lokaler Helper.

    Ebenfalls bewusst in dieser Datei: ``test_reaudit_stage9.py:57`` sucht
    ``"cost_unverified": _cost_unverified`` im Dateitext.
    """
    out: Dict[str, Any] = {
        "status": "error" if is_error else "success",
        "node_id": node.get("id"),
        "agent_id": agent_id,
        "model": res.get("model") or model,
        "content": content,
        "error": res.get("error") or "",
        "input_tokens": int(res.get("input_tokens") or 0),
        "output_tokens": int(res.get("output_tokens") or 0),
        "kanban_task_id": kanban_task_id,
        "cost_usd": _cost_usd,
        "cost_unverified": _cost_unverified,
    }
    if quality_report is not None:
        out["quality_score"] = int(quality_report.get("score", 0))
        out["quality_report"] = quality_report
        out["revisions_used"] = revisions_used
    if deliverable_path:
        out["deliverable_path"] = deliverable_path
    if tool_trace:
        out["tool_trace"] = tool_trace
    if parsed_output is not None:
        out["parsed_output"] = parsed_output
    return out


def _finalize_kanban_status(
    kanban_task_id: Optional[str],
    is_error: bool,
    content: str,
    out: Dict[str, Any],
    node: Dict[str, Any],
    agent_id: str,
    kanban_update: Callable[..., None],
) -> None:
    """B8/S2: Kanban-Final als Helper (3 Ternaries aus der Facade heraus).

    S3: ``kanban_update`` wird zur Aufrufzeit uebergeben, damit
    ``patch("backend.workflow_dag_runner._update_kanban_task_status")`` greift.
    """
    kanban_update(
        kanban_task_id,
        "blocked" if is_error else "done",
        result=content or out["error"],
        block_kind="workflow_error" if is_error else None,
        event_kind="workflow_node_failed" if is_error else "workflow_node_completed",
        event_payload={"node_id": node.get("id"), "agent_id": agent_id, "status": out["status"]},
    )

async def default_agent_node_executor(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
    """Echter Standard-Executor fuer DAG-Knoten: loest Agenten-Profil auf, reicht
    Upstream-Outputs weiter, ruft core_dispatcher auf und synchronisiert Kanban.

    Der Dispatch laeuft ueber _dispatch_with_node_budget (dort wird
    core_dispatcher bei Bedarf importiert); ein zweiter Import hier war redundant
    und wurde als vorbestehender F401 entfernt.
    """
    from backend.agent_aliases import resolve_agent_id
    from backend.daily_budget import cost_stop_message
    from backend.price_notice import price_warning

    raw_agent = str(node.get("agent_id") or node.get("branch") or "default").strip()
    agent_id = resolve_agent_id(raw_agent)
    kanban_task_id = node.get("kanban_task_id")

    # Agenten-Profil laden
    explicit_agent = str(node.get("agent_id") or "").strip()
    prof: Dict[str, Any] = {}
    profiles: List[Dict[str, Any]] = []
    try:
        from archon.core.profiles import api_get_hermes_profiles
        profiles = await asyncio.to_thread(api_get_hermes_profiles) or []
        prof = next((p for p in profiles if p.get("id") == agent_id), {})
    except Exception as exc:
        # D02-H3 (HIGH): eine gestoerte Profil-SSOT darf NEVER zu einem
        # Generik-Prompt unter ungepruefter Identitaet fuehren. Sichtbar
        # eskalieren statt still `prof={}` zu setzen; der Fail-Closed-Guard
        # unten blockiert den Node unabhaengig von der SSOT-Verfuegbarkeit.
        logger.error(
            "[WorkflowDAG] Profil-SSOT nicht verfuegbar (Node '%s', agent_id '%s'): %s",
            node.get("id"), agent_id, exc,
        )
        _recovery_audit("profile_ssot_unavailable", {
            "node_id": str(node.get("id") or ""),
            "agent_id": str(agent_id or ""),
            "detail": str(exc)[:300],
        })
        prof = {}

    node_type = str(node.get("type") or "agent").strip().lower()
    kanban_task_id = node.get("kanban_task_id")

    # F22 (D02) / D02-H3: explizit angeforderte, aber unbekannte agent_id darf
    # nicht mit leerem Profil + Generik-Prompt laufen. Die fruehere Klausel
    # `and profiles` war fail-open: bei leerer/gescheiterter SSOT lief der Node
    # unter ungepruefter Identitaet weiter. Jetzt IMMER blockieren.
    if node_type == "agent" and explicit_agent and explicit_agent.lower() != "default" and not prof:
        logger.error("[WorkflowDAG] Unbekannte agent_id '%s' (Node '%s') — fail-closed.", agent_id, node.get("id"))
        return {
            "status": "blocked",
            "error_code": "UNKNOWN_AGENT_ID",
            "error": f"Unbekannte agent_id '{agent_id}' — kein Profil im Agenten-Kader.",
            "content": "",
        }

    # P1/Content B1: nativer Research-Knoten mit echter Quellen-Triangulation.
    if node_type == "research":
        await asyncio.to_thread(_update_kanban_task_status, kanban_task_id, "in_progress")
        res = await _execute_research_dag_node(node, upstream)
        if isinstance(res, dict) and res.get("status") == "error":
            await asyncio.to_thread(
                _update_kanban_task_status,
                kanban_task_id,
                "blocked",
                result=str(res.get("content") or "Research fehlgeschlagen")[:4000],
                block_kind="research_failed",
            )
        else:
            await asyncio.to_thread(
                _update_kanban_task_status,
                kanban_task_id,
                "done",
                result=str((res or {}).get("content") or "Research abgeschlossen")[:4000]
                if isinstance(res, dict) else "Research abgeschlossen",
            )
        return res

    # Standardisierte Node-Plugins ("VST-Schnittstelle": ffmpeg, kinocut, tts, suno, image_gen, calendar_publish, 3rd-Party)
    # B1/S2: Cluster 2 nach backend/workflow_nodes/plugin_nodes.py extrahiert.
    # Reine Delegation, keine Logikaenderung. Der Kanban-Sync wird zur
    # AUFRUFZEIT als Callable uebergeben (S3), damit die 7 Patches auf
    # backend.workflow_dag_runner._update_kanban_task_status weiter greifen.
    from backend.workflow_node_plugins import is_workflow_node_plugin
    if is_workflow_node_plugin(node_type):
        from backend.workflow_nodes.plugin_nodes import execute_plugin_node

        return await execute_plugin_node(
            node, upstream, node_type, kanban_task_id,
            _update_kanban_task_status,
        )

    # Nativer Media-Render / Clip-Matrix Knoten (Content-Maschine im DAG)
    # B2/S2: Cluster 3 nach backend/workflow_nodes/media_nodes.py extrahiert.
    # Reine Delegation, keine Logikaenderung; Kanban-Sync per DI zur Aufrufzeit.
    if node_type in ("media_render", "clip_matrix"):
        from backend.workflow_nodes.media_nodes import execute_media_node

        return await execute_media_node(
            node, upstream, node_type, kanban_task_id,
            _update_kanban_task_status,
        )

    # Kurzvideo-Schnitt: eigener Code auf eigenen Dateien, kein Sprachmodell und kein Fremdergebnis.
    if node_type == "short_video_cut":
        from backend.short_video_cut import execute_cut_node

        return await execute_cut_node(node, kanban_task_id, _update_kanban_task_status)

    if node_type == "short_video_upload":
        from backend.short_video_upload import execute_upload_node

        return await execute_upload_node(node, upstream, kanban_task_id, _update_kanban_task_status)

    # B3/S2: Cluster 4 (Profil-Aufloesung + Prompt-Bau) nach
    # backend/workflow_nodes/prompt.py extrahiert. Reine Delegation, keine
    # Logikaenderung. Das PromptContext traegt auch die Werte, die C6-C10
    # brauchen, damit die Facade saemtliche Locals behaelt.
    from backend.workflow_nodes.prompt import build_agent_prompt

    pctx = build_agent_prompt(node, upstream, prof, agent_id)
    agent_name = pctx.agent_name
    role = pctx.role
    model = pctx.model
    _esc_model = pctx.escalation_model
    reasoning_level = pctx.reasoning_level
    _channel_hint = pctx.channel_hint
    _is_content_node = pctx.is_content_node
    node_title = pctx.node_title
    full_prompt = pctx.full_prompt
    eff_system_prompt = pctx.eff_system_prompt

    await asyncio.to_thread(
        _update_kanban_task_status,
        kanban_task_id,
        "in_progress",
        event_kind="workflow_node_started",
        event_payload={"node_id": node.get("id"), "agent_id": agent_id, "model": model},
    )

    res, _dispatch_blocked = await _dispatch_with_node_budget(
        node, {"input_tokens": 0, "output_tokens": 0}, model,
        agent_id=agent_id,
        agent_name=agent_name,
        prompt=full_prompt,
        role=role,
        system_prompt=eff_system_prompt,
        model=model,
        reasoning_level=reasoning_level,
        task_id=str(kanban_task_id or node.get("id") or ""),
        _phase="initial_dispatch",
    )
    if _dispatch_blocked:
        await asyncio.to_thread(
            _update_kanban_task_status, kanban_task_id, "blocked",
            result=cost_stop_message(res) or str(res.get("error")), block_kind="node_budget",
            event_kind="workflow_node_failed",
        )
        return res

    status_raw = str(res.get("status") or "success").lower()
    content = str(res.get("content") or "").strip()
    is_error = status_raw in ("error", "failed", "blocked") or (not content and bool(res.get("error")))

    # B4/S2: Cluster 6 (Multi-Turn Tool-Loop) nach
    # backend/workflow_nodes/tool_loop.py extrahiert. Reine Delegation, keine
    # Logikaenderung; Rueckgabe-Tupel haelt die Locals in der Facade.
    # S3: _dispatch_with_node_budget und _connect werden zur AUFRUFZEIT als
    # Callables uebergeben (kein Rueckimport, alle Patch-Punkte bleiben aktiv).
    from backend.workflow_nodes.tool_loop import run_tool_loop

    content, res, is_error, tool_trace = await run_tool_loop(
        node=node,
        res=res,
        content=content,
        is_error=is_error,
        model=model,
        agent_id=agent_id,
        agent_name=agent_name,
        eff_system_prompt=eff_system_prompt,
        role=role,
        reasoning_level=reasoning_level,
        kanban_task_id=kanban_task_id,
        full_prompt=full_prompt,
        dispatch_with_budget=_dispatch_with_node_budget,
        connect=_connect,
    )

    # B5/S2: Cluster 7 (Schema + Repair + Frontier-Eskalation) nach
    # backend/workflow_nodes/schema_contract.py extrahiert. Reine Delegation,
    # keine Logikaenderung.
    from backend.workflow_nodes.schema_contract import validate_and_repair

    output_schema = node.get("output_schema")
    # VERSTECKTE KOPPLUNG (B5-Fund): der Kosten-Tail liest diese 5 Namen per
    # locals().get(...) (siehe :1539-1548). Sie MUESSEN in locals() der Facade
    # stehen bleiben — sonst waere die Semantik stillschweigend veraendert,
    # auch wenn der D12-except-Zweig das Ergebnis auf cost_usd=None festnagelt.
    _repair_in = 0
    _repair_out = 0
    _esc_in = 0
    _esc_out = 0
    _repair_model_used = ""
    _schema_outcome = await validate_and_repair(
        node=node,
        res=res,
        content=content,
        is_error=is_error,
        model=model,
        escalation_model=_esc_model,
        agent_id=agent_id,
        agent_name=agent_name,
        eff_system_prompt=eff_system_prompt,
        role=role,
        reasoning_level=reasoning_level,
        kanban_task_id=kanban_task_id,
        full_prompt=full_prompt,
        dispatch_with_budget=_dispatch_with_node_budget,
    )
    content = _schema_outcome.content
    res = _schema_outcome.res
    is_error = _schema_outcome.is_error
    parsed_output = _schema_outcome.parsed_output
    _repair_in = _schema_outcome.repair_in
    _repair_out = _schema_outcome.repair_out
    _esc_in = _schema_outcome.esc_in
    _esc_out = _schema_outcome.esc_out
    _repair_model_used = _schema_outcome.repair_model_used

    # B6/S2: Cluster 8 (Self-Critique / Anti-AI-Slop) nach
    # backend/workflow_nodes/quality.py extrahiert. Reine Delegation, keine
    # Logikaenderung — der output_schema-Schutz bleibt ausdruecklich erhalten.
    from backend.workflow_nodes.quality import run_quality_revisions

    _quality_outcome = await run_quality_revisions(
        node=node,
        res=res,
        content=content,
        is_error=is_error,
        output_schema=output_schema,
        parsed_output=parsed_output,
        channel_hint=_channel_hint,
        is_content_node=_is_content_node,
        model=model,
        agent_id=agent_id,
        agent_name=agent_name,
        eff_system_prompt=eff_system_prompt,
        role=role,
        reasoning_level=reasoning_level,
        kanban_task_id=kanban_task_id,
        full_prompt=full_prompt,
        dispatch_with_budget=_dispatch_with_node_budget,
    )
    content = _quality_outcome.content
    res = _quality_outcome.res
    is_error = _quality_outcome.is_error
    quality_report = _quality_outcome.quality_report
    revisions_used = _quality_outcome.revisions_used

    # B7/S2: Cluster 9 (Deliverable-Export) nach
    # backend/workflow_nodes/deliverable.py extrahiert. Reine Delegation, keine
    # Logikaenderung (inkl. dem bewusst NICHT zurueckgesetzten Pfad bei OSError).
    from backend.workflow_nodes.deliverable import write_deliverable

    deliverable_path = write_deliverable(
        node=node,
        res=res,
        content=content,
        is_error=is_error,
        is_content_node=_is_content_node,
        agent_id=agent_id,
        model=model,
        node_title=node_title,
        quality_report=quality_report,
        revisions_used=revisions_used,
    )

    # B8/S2: Cluster 10 (Kosten + Return-Normalisierung) in die beiden
    # MODUL-LOKALEN Helper _compute_node_cost / _build_node_output verschoben.
    # Bewusst nicht nach workflow_nodes/: die drei D12-Marker muessen physisch
    # in dieser Datei bleiben (test_reaudit_stage9.py:54-58). Reine Delegation.
    _cost_usd, _cost_unverified = _compute_node_cost(
        res=res,
        model=model,
        _esc_model=_esc_model,
        _repair_in=_repair_in,
        _repair_out=_repair_out,
        _esc_in=_esc_in,
        _esc_out=_esc_out,
        _repair_model_used=_repair_model_used,
    )
    out = _build_node_output(
        node=node,
        agent_id=agent_id,
        model=model,
        res=res,
        content=content,
        is_error=is_error,
        kanban_task_id=kanban_task_id,
        _cost_usd=_cost_usd,
        _cost_unverified=_cost_unverified,
        quality_report=quality_report,
        revisions_used=revisions_used,
        deliverable_path=deliverable_path,
        tool_trace=tool_trace,
        parsed_output=parsed_output,
    )
    node_warnings = list(_schema_outcome.warnings)
    if out["input_tokens"] or out["output_tokens"]:
        price_note = price_warning(model)
        if price_note:
            node_warnings.append(price_note)
    if node_warnings:
        out["warnings"] = node_warnings

    await asyncio.to_thread(
        _finalize_kanban_status,
        kanban_task_id, is_error, content, out, node, agent_id,
        _update_kanban_task_status,
    )
    return out


def _enqueue_dag_node_dlq(
    node: Dict[str, Any],
    idempotency_key: Optional[str],
    error_text: str,
) -> None:
    """H: Retry-Erschöpfung in die bestehende DLQ stellen — stabiler Key verhindert Duplikate."""
    stable_key = (
        "dag-node-retry-exhausted:"
        f"{idempotency_key or node.get('id') or 'unknown'}"
    )
    payload = {
        "node_id": str(node.get("id") or ""),
        "node_type": str(node.get("type") or ""),
        "idempotency_key": str(idempotency_key or ""),
        "error": str(error_text)[:1000],
    }
    try:
        from backend.dead_letter_queue import dead_letter_queue_manager as _dlq
        result = _dlq.enqueue_task(
            job_type="workflow_node",
            source_module="backend.workflow_dag_runner",
            payload=payload,
            priority=1,
            idempotency_key=stable_key,
        )
        if result.get("queued"):
            logger.warning(
                "[WorkflowDAG] Node '%s' nach Retry-Erschöpfung in DLQ gestellt: %s",
                node.get("id"), stable_key,
            )
        else:
            logger.debug("[WorkflowDAG] DLQ-Eintrag %s bereits vorhanden: %s", stable_key, result)
    except Exception as exc:
        logger.warning("[WorkflowDAG] DLQ-Eintrag für Node '%s' fehlgeschlagen: %s", node.get("id"), exc)


# ---------------------------------------------------------------------------
# D08-H1 (HIGH 8): Idempotency-Claim und -Record sind SQLite-Calls mit
# timeout=15.0 und liefen frueher direkt im async-Retry-Pfad. Bei Lock-
# Contention blockierten sie genau den Event-Loop, auf dem alle parallelen
# DAGs, /livez und der SSE-Bus laufen. Fix:
#   1) sync Hilfsfunktionen + asyncio.to_thread (echte Thread-Grenze),
#   2) asyncio.shield im finally — ein bereits gestarteter Claim/Record
#      ueberlebt CancelledError/Timeout des umgebenden DAG-Runs.
# Die CAS-/Lease-Semantik bleibt vollstaendig im idempotency_guard; der
# Fail-Closed-Guard (kein Executor ohne erfolgreichen Claim) bleibt erhalten.
# ---------------------------------------------------------------------------


async def _exec_with_retry_and_timeout(
    executor_fn: ExecutorFn,
    node: Dict[str, Any],
    upstream: Dict[str, Any],
    idempotency_key: Optional[str] = None,
) -> Dict[str, Any]:
    """Fuehrt einen Node aus. ``idempotency_key`` (run_id + node_id +
    fingerprint) verhindert doppelte Seiteneffekte bei Replay/Resume — der
    leichte Ersatz fuer Coroutinen-Replay: bereits verbuchte Effekte werden
    aus dem Ledger zurueckgegeben statt erneut auszufuehren.
    """
    # D13/MED: harter Retry-Cap von 2 — höhere Node-Werte werden heruntergeklemmt.
    max_retries = max(0, min(2, int(node.get("max_retries") or 0)))
    timeout_sec = max(5.0, min(900.0, float(node.get("timeout_sec") or 180.0)))
    last_err = ""
    for attempt in range(max_retries + 1):
        try:
            # D13: nur ECHTE Wiederholungen (attempt > 0) als Repeat/Hop
            # verbuchen. Der erste Dispatch eines DAG-Knotens ist keine
            # Delegationswiederholung: mit M04s trajectory-weitem Repeat-Cap
            # (max_hops-1) wuerde sonst bereits der vierte Node eines Runs
            # faelschlich als REPEAT_STEPS_EXCEEDED blockiert.
            _tid_node = str(node.get("_trajectory_id") or "")
            if attempt > 0 and _tid_node.startswith("traj-"):
                from backend.trajectory_budget import reserve_hop
                _hop = await asyncio.to_thread(
                    reserve_hop, _tid_node,
                    str(node.get("agent_id") or "dag_node"),
                    f"retry:{node.get('id')}:{attempt}",
                )
                if not _hop.get("allowed", False):
                    return _blocked_node_result(node, str(_hop.get("reason") or "HOP_CAP_REACHED"))
            if idempotency_key:
                try:
                    # D08-H1: Claim (SQLite, timeout=15) im Worker-Thread —
                    # Lock-Contention blockiert nicht den Event-Loop.
                    idem = await _idem_io(
                        _idem_claim_sync,
                        "dag_node",
                        {"key": idempotency_key, "attempt": attempt},
                        explicit_key=idempotency_key,
                    )
                    if idem.get("blocked") and idem.get("cached_result"):
                        cached = idem["cached_result"]
                        if isinstance(cached, dict) and cached.get("status") != "error":
                            return cached
                except Exception as _idem_exc:
                    # D07/M4: kein Executor-Aufruf ohne erfolgreichen Check,
                    # wenn ein idempotency_key gesetzt ist. Sonst wird der
                    # Seiteneffekt bei Retry/Resume erneut ausgefuehrt.
                    logger.error(
                        "[WorkflowDAG] Idempotency-Check nicht verfuegbar (Node '%s'): %s",
                        node.get("id"), _idem_exc,
                    )
                    _recovery_audit("idempotency_check_failed", {
                        "node_id": str(node.get("id") or ""),
                        "idempotency_key": str(idempotency_key or ""),
                        "detail": str(_idem_exc)[:300],
                    })
                    return _blocked_node_result(node, "IDEMPOTENCY_UNAVAILABLE")
            res = await asyncio.wait_for(executor_fn(node, upstream), timeout=timeout_sec)
            if isinstance(res, dict):
                out = res
            elif res is None or (isinstance(res, str) and not res.strip()):
                # F-045: None/leere Strings duerfen nicht als Erfolg gewertet
                # werden — sonst wird ein fehlgeschlagener Node-Dispatch als
                # 'completed' persistiert (S-7.4).
                out = {
                    "status": "error",
                    "error": "executor returned non-dict/empty",
                    "node_id": node.get("id"),
                }
            else:
                # Erfolgreiche Nicht-Dict-Werte explizit als Erfolg kennzeichnen.
                out = {"status": "success", "result": res}
            # H02: harte Budget-/Hop-Blockaden sind terminal — kein Retry, keine DLQ.
            # Nur echte Provider-/Timeout-Fehler werden wiederholt.
            if isinstance(out, dict) and (
                out.get("needs_human") or str(out.get("block_kind") or "") in {
                    "node_budget", "TRAJECTORY_TOKEN_CAP", "HOP_CAP_REACHED",
                    "CYCLE_DETECTED", "DEPTH_EXCEEDED",
                }
            ):
                return out
            if out.get("status") != "error":
                if idempotency_key:
                    try:
                        # D08-H1: Record im Worker-Thread; das shield in
                        # _idem_io sichert den Abschluss bei Cancel/Timeout.
                        await _idem_io(_idem_record_sync, idempotency_key, out)
                    except Exception as _idem_exc:
                        # D07/M4: ohne erfolgreich persistiertes Result ist der
                        # naechste Retry nicht dedupliziert. Node als Fehler
                        # markieren + Audit statt still `success` zu quittieren.
                        logger.error(
                            "[WorkflowDAG] Idempotency-Record fehlgeschlagen (Node '%s'): %s",
                            node.get("id"), _idem_exc,
                        )
                        _recovery_audit("idempotency_record_failed", {
                            "node_id": str(node.get("id") or ""),
                            "idempotency_key": str(idempotency_key or ""),
                            "detail": str(_idem_exc)[:300],
                        })
                        return {
                            "status": "error",
                            "error": "IDEMPOTENCY_RECORD_FAILED",
                            "block_kind": "idempotency",
                            "needs_human": True,
                            "failure_reason": "IDEMPOTENCY_RECORD_FAILED",
                            "node_id": node.get("id"),
                            "content": "",
                            "cost_usd": 0.0,
                        }
                return out
            last_err = str(out.get("error") or "node_returned_error")
            if attempt == max_retries:
                _enqueue_dag_node_dlq(node, idempotency_key, last_err)
                return out
        except asyncio.TimeoutError:
            last_err = f"Timeout nach {timeout_sec}s (Versuch {attempt + 1}/{max_retries + 1})"
        except Exception as exc:
            last_err = str(exc)
        if attempt < max_retries:
            # H: Jitter bricht die Synchronisation paralleler Nodes auf.
            await asyncio.sleep(min(2.0 * (attempt + 1), 6.0) * random.uniform(0.75, 1.25))
    _enqueue_dag_node_dlq(node, idempotency_key, last_err)
    return {"status": "error", "error": last_err, "node_id": node.get("id")}

