"""Pure dependency-injected Boardroom guardrails, cancellation helpers & self-correction loop."""
from __future__ import annotations

import asyncio
import functools
import json
import time
from typing import Any, Awaitable, Callable, Dict, Iterable, List, Optional


def boardroom_tier(
    agent: Dict[str, Any],
    *,
    infer_tier_fn: Optional[Callable[[str], str]] = None,
) -> str:
    """Tier aus der verifizierten Slot-SSOT."""
    explicit = agent.get("tier")
    if explicit:
        return str(explicit)
    aid = str(agent.get("id") or "")
    if infer_tier_fn is not None:
        return str(infer_tier_fn(aid))
    return "standard"


def boardroom_guardrail_result(
    res: Dict[str, Any],
    *,
    current_trace_id_fn: Optional[Callable[[], str]] = None,
) -> Dict[str, Any]:
    """D14/HIGH: strukturiertes Guardrail-Result aus einem Boardroom-Dispatch-Ergebnis."""
    out: Dict[str, Any] = {
        "policy_violation": False,
        "guardrail_violation": False,
        "severity": None,
        "source_trace_id": None,
    }
    if not isinstance(res, dict):
        return out
    gr = res.get("guardrail_result")
    if isinstance(gr, dict):
        out["policy_violation"] = bool(gr.get("policy_violation"))
        out["guardrail_violation"] = bool(gr.get("guardrail_violation"))
        out["severity"] = gr.get("severity")
        out["source_trace_id"] = gr.get("source_trace_id")
    for key in ("policy_violation", "guardrail_violation"):
        if bool(res.get(key)):
            out[key] = True
    out["severity"] = str(out["severity"] or res.get("severity") or "") or None
    trace = out["source_trace_id"] or res.get("source_trace_id") or res.get("trace_id")
    out["source_trace_id"] = str(trace) if trace else None
    if not out["source_trace_id"] and current_trace_id_fn is not None:
        try:
            out["source_trace_id"] = str(current_trace_id_fn() or "") or None
        except Exception:
            pass
    if str(res.get("status") or "").strip().lower() == "blocked":
        out["guardrail_violation"] = True
        out["policy_violation"] = True
        out["severity"] = out["severity"] or "high"
    return out


# =============================================================================
# Block 2: Institutionalisiertes Skeptiker-/Inspector-Vetorecht & Kunden-Panel
# =============================================================================

_VETO_MARKERS = ("VETO:", "[VETO]", "BLOCK:", "ABGELEHNT:", "UNBELEGTE BEHAUPTUNG")


def evaluate_skeptic_veto(
    inspector_text: str,
    *,
    sources: Optional[List[str]] = None,
    require_evidence: bool = True,
) -> Dict[str, Any]:
    """Block 2: Prüft das Votum des Boardroom-Skeptikers/Inspectors auf ein formales Veto
    oder fehlende Belege (REM-Evidenzpflicht).

    Gibt ein strukturiertes Ergebnis zurück, das eine Boardroom-Entscheidung vor
    Freigabe stoppt und in Kanban-HITL eskaliert.
    """
    text = str(inspector_text or "").strip()
    upper = text.upper()
    explicit_veto = any(marker in upper for marker in _VETO_MARKERS)
    clean_sources = [str(s).strip() for s in (sources or []) if str(s).strip()]
    missing_evidence = bool(require_evidence and not clean_sources)

    vetoed = explicit_veto or missing_evidence
    reasons: List[str] = []
    if explicit_veto:
        reasons.append("Formales Skeptiker-/Inspector-Veto ausgelöst.")
    if missing_evidence:
        reasons.append("Evidenzpflicht verletzt: Keine prüfbaren Quellen/Belege hinterlegt.")

    return {
        "vetoed": vetoed,
        "explicit_veto": explicit_veto,
        "missing_evidence": missing_evidence,
        "evidence_count": len(clean_sources),
        "reasons": reasons,
        "requires_hitl": vetoed,
    }


DEFAULT_CUSTOMER_SEGMENTS: List[Dict[str, str]] = [
    {"id": "kmu_ceo", "role": "KMU-Geschäftsführer", "focus": "ROI, Zeitersparnis, kein Vendor-Lock-in"},
    {"id": "cfo_controller", "role": "Finanz-/Budget-Controller", "focus": "Planbare Kosten, Token-Deckel, Lizenzrisiken"},
    {"id": "dpo_compliance", "role": "Datenschutzbeauftragter (DSGVO/EU AI Act)", "focus": "Zero-Egress, Audit-Chain, Nachvollziehbarkeit"},
    {"id": "ops_poweruser", "role": "Operativer Team-Lead", "focus": "Alltagstauglichkeit, Onboarding-Reibung, Zuverlässigkeit"},
]


def build_customer_panel_prompt_pack(
    topic: str,
    *,
    competitor_pains: Optional[List[str]] = None,
    segments: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    """Block 2 (Founder-Skill-Muster): Erzeugt ein strukturiertes Boardroom-Debattenpaket
    für das Framework `customer_panel_audit` (Kunden-Panel + Competitor-Pain-Abgleich)."""
    active_segments = segments or DEFAULT_CUSTOMER_SEGMENTS
    pains = [str(p).strip() for p in (competitor_pains or []) if str(p).strip()]
    return {
        "framework": "customer_panel_audit",
        "topic": str(topic or "").strip(),
        "competitor_pains": pains,
        "panel_segments": active_segments,
        "required_outputs": [
            "top_objections_by_segment",
            "willingness_to_pay_signal",
            "competitor_pain_fit",
            "skeptic_evidence_check",
            "go_no_go_verdict",
        ],
    }


async def gather_with_cancellation(tasks: Iterable[Any], token: Any = None) -> List[Any]:
    """Fan-out mit garantiertem Abbruch aller Geschwister-Tasks bei Fehler/Cancel."""
    task_list = list(tasks)
    if token is not None:
        for task in task_list:
            try:
                token.register_task(task)
            except Exception:
                pass
    try:
        return list(await asyncio.gather(*task_list))
    except BaseException:
        for task in task_list:
            if not task.done():
                task.cancel()
        await asyncio.gather(*task_list, return_exceptions=True)
        raise


def boardroom_cancel_token(
    task_id: Optional[str] = None,
    fallback: Optional[str] = None,
    *,
    get_child_token_fn: Callable[[str, str], Any],
    task_scope_fn: Callable[[str], str],
) -> Any:
    """B3: Boardroom-Token immer als Kind des globalen 'boardroom'-Scopes."""
    raw = str(task_id or "").strip()
    if raw.startswith("task:"):
        raw = raw[5:]
    if raw:
        parent = get_child_token_fn("boardroom", task_scope_fn(raw))
        return get_child_token_fn(parent.scope, f"boardroom:{raw}")
    scope = str(fallback or time.time_ns())
    return get_child_token_fn("boardroom", f"boardroom:{scope}")


def boardroom_cancellation_guard(fn: Callable[..., Any]) -> Callable[..., Any]:
    """Uebersetzt asyncio.CancelledError in ein finales ``cancelled``-Event."""
    @functools.wraps(fn)
    async def _wrapped(*args: Any, **kwargs: Any) -> Any:
        last_round = 0
        token = kwargs.get("cancel_token")
        if token is None:
            token = next(
                (a for a in args if hasattr(a, "cancelled") and hasattr(a, "scope")),
                None,
            )
        try:
            async for ev in fn(*args, **kwargs):
                if isinstance(ev, dict) and isinstance(ev.get("round"), int):
                    last_round = ev["round"]
                yield ev
        except asyncio.CancelledError:
            reason = str(getattr(token, "reason", "") or "")
            scope = str(getattr(token, "scope", "") or "boardroom")
            yield {
                "type": "cancelled",
                "round": last_round,
                "reason": reason,
                "cancel_reason": reason,
                "cancel_scope": scope,
                "cancelled": True,
                "content": "Debatte abgebrochen",
            }
            return

    return _wrapped


async def execute_with_self_correction_impl(
    agent_id: str,
    agent_name: str,
    task_description: str,
    execution_fn: Callable[[Dict[str, Any]], Any],
    initial_args: Dict[str, Any],
    *,
    dispatch_fn: Callable[..., Awaitable[Dict[str, Any]]],
    max_retries: int = 3,
    role: str = "Developer",
    model: str = "deepseek/deepseek-chat",
    task_id: str = "",
) -> Dict[str, Any]:
    """Pillar 2 / Self-Correction & Reflection Loop mit budgetiertem Retry-Hop."""
    attempt = 1
    current_args = dict(initial_args)
    correction_history: List[Any] = []

    while attempt <= max_retries:
        try:
            if asyncio.iscoroutinefunction(execution_fn):
                res = await execution_fn(current_args)
            else:
                res = await asyncio.to_thread(execution_fn, current_args)

            is_error = False
            err_msg = ""
            if isinstance(res, dict):
                if res.get("status") in ("error", "failed") or (
                    res.get("code") is not None and res.get("code") != 0
                ):
                    is_error = True
                    err_msg = str(
                        res.get("stderr")
                        or res.get("message")
                        or res.get("content")
                        or "Unbekannter Fehler"
                    )

            if not is_error:
                return {
                    "status": "success",
                    "attempts": attempt,
                    "result": res,
                    "corrections": correction_history,
                }

            if attempt == max_retries:
                return {
                    "status": "error",
                    "attempts": attempt,
                    "message": f"Selbstkorrektur nach {max_retries} Versuchen fehlgeschlagen: {err_msg}",
                    "corrections": correction_history,
                    "last_result": res,
                }

            reflection_prompt = (
                f"[SELBSTKORREKTUR-REFLEXION - VERSUCH {attempt}/{max_retries}]\n"
                f"Aufgabe: {task_description}\n"
                f"Bisherige Parameter/Code:\n{json.dumps(current_args, ensure_ascii=False, indent=2)}\n\n"
                f"FEHLER-AUSGABE:\n{err_msg[:1200]}\n\n"
                "Instruktion: Analysiere den Fehler präzise. Liefere als Antwort ein valides JSON-Objekt "
                "mit den korrigierten Parametern/Feldern, um diesen Fehler zu beheben."
            )

            llm_res = await dispatch_fn(
                agent_id=agent_id,
                agent_name=agent_name,
                prompt=reflection_prompt,
                role=role,
                system_prompt="Du bist ein Experte für Fehleranalyse und autonome Selbstkorrektur. Antworte ausschließlich mit JSON.",
                model=model,
                task_id=task_id,
                trajectory_reason=f"retry:{attempt}",
            )

            content = str(llm_res.get("content", ""))
            if llm_res.get("status") in ("blocked", "error"):
                return {
                    "status": llm_res.get("status"),
                    "error_code": llm_res.get("error_code", "SELF_CORRECTION_BLOCKED"),
                    "message": str(llm_res.get("error") or "Selbstkorrektur blockiert"),
                    "attempts": attempt,
                    "corrections": correction_history,
                }
            try:
                clean_json = content
                if "```json" in clean_json:
                    clean_json = clean_json.split("```json")[1].split("```")[0].strip()
                elif "```" in clean_json:
                    clean_json = clean_json.split("```")[1].split("```")[0].strip()
                parsed = json.loads(clean_json)
                if isinstance(parsed, dict):
                    correction_history.append({"attempt": attempt, "error": err_msg, "correction": parsed})
                    current_args.update(parsed)
            except Exception:
                correction_history.append({"attempt": attempt, "error": err_msg, "raw_response": content[:300]})

        except Exception as exc:
            if attempt == max_retries:
                return {
                    "status": "error",
                    "attempts": attempt,
                    "message": f"Unerwarteter Ausführungsfehler: {str(exc)}",
                    "corrections": correction_history,
                }
            correction_history.append({"attempt": attempt, "exception": str(exc)})

        attempt += 1

    return {"status": "error", "attempts": attempt, "corrections": correction_history}
