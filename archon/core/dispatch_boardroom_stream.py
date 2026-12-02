# -*- coding: utf-8 -*-
"""AI Boardroom streaming & non-streaming debate orchestration.

Pure dependency-injected leaf module: imports only stdlib and sibling leaf
``archon.core.dispatch_boardroom_rounds``. Zero ``backend.*`` imports, zero
import cycles.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, AsyncIterator, Dict, List, Optional

from archon.core.dispatch_boardroom_rounds import (
    run_critique_step,
    run_parallel_round,
    run_sequential_round,
    run_synthesis_step,
)

logger = logging.getLogger("core_dispatcher")


async def stream_boardroom_debate_impl(
    cd: Any,
    task: str,
    max_rounds: int,
    chairman_id: str,
    active_agents: List[Dict[str, Any]],
    framework: str = "Steffi Kieffer Boardroom",
    timeout: int = 30,
    use_moa: bool = False,
    moa_reference_models: Optional[List[Dict[str, Any]]] = None,
    moa_aggregator: Optional[Dict[str, Any]] = None,
    cancel_token: Optional[Any] = None,
    task_id: Optional[str] = None,
) -> AsyncIterator[Dict[str, Any]]:
    """Public entry-point wrapper binding both boardroom paths to the killswitch."""
    own_token = cancel_token is None
    token: Any = (
        cd._boardroom_cancel_token(task_id=task_id, fallback=f"entry:{time.time_ns()}")
        if own_token
        else cancel_token
    )
    try:
        try:
            token.register_task(asyncio.current_task())
        except Exception as exc:
            logger.error("[Boardroom] Kill-Switch-Registrierung fehlgeschlagen: %s", exc)
            raise RuntimeError("Kill-Switch konnte nicht registriert werden") from exc
        async for ev in cd._stream_boardroom_debate_inner(
            task=task,
            max_rounds=max_rounds,
            chairman_id=chairman_id,
            active_agents=active_agents,
            framework=framework,
            timeout=timeout,
            use_moa=use_moa,
            moa_reference_models=moa_reference_models,
            moa_aggregator=moa_aggregator,
            cancel_token=token,
            task_id=task_id,
        ):
            yield ev
    finally:
        if own_token:
            cd._boardroom_clear_scope(token.scope)


def _authority_map(debate_statements: List[Any]) -> Optional[Dict[str, str]]:
    return {
        str(s.get("agent_id") or ""): str(s.get("tier") or "")
        for s in debate_statements
        if isinstance(s, dict) and s.get("tier")
    } or None


async def stream_boardroom_debate_inner_impl(
    cd: Any,
    task: str,
    max_rounds: int,
    chairman_id: str,
    active_agents: List[Dict[str, Any]],
    framework: str = "Steffi Kieffer Boardroom",
    timeout: int = 30,
    use_moa: bool = False,
    moa_reference_models: Optional[List[Dict[str, Any]]] = None,
    moa_aggregator: Optional[Dict[str, Any]] = None,
    cancel_token: Optional[Any] = None,
    task_id: Optional[str] = None,
) -> AsyncIterator[Dict[str, Any]]:
    """Core streaming generator for AI Boardroom debates."""
    if cancel_token is None:
        cancel_token = cd._boardroom_cancel_token(task_id=task_id, fallback=chairman_id)
    token = cancel_token

    if not active_agents:
        yield {"type": "error", "content": "Keine aktiven Agenten für den Boardroom vorhanden."}
        return

    cd.get_framework_info(framework)
    chairman = active_agents[0]
    expert_agents = active_agents[1:] if len(active_agents) > 1 else [chairman]

    yield {
        "type": "start",
        "task": task,
        "framework": framework,
        "chairman": chairman,
        "max_rounds": max_rounds,
    }

    chairman_init_prompt = (
        f"Du bist der Moderator / Chairman des AI Boardrooms.\n"
        f"Strategische Aufgabe: '{task}'\n"
        f"METHODIK-FRAMEWORK: {framework}\n"
        f"Wende das Framework '{framework}' an (vollstaendige Instruktion im System-Prompt).\n\n"
        f"Aufgabe: Rahmen das Problem kurz ein, definiere Bewertungskriterien im Sinne des Frameworks '{framework}' "
        f"und weise den Experten-Agenten ({', '.join([a['name'] for a in expert_agents])}) "
        f"erste Fokusbereiche für die Debatte zu."
    )
    chairman_sys_prompt = cd.build_final_system_prompt(framework, chairman.get("prompt", ""))
    token.check()
    res_init = await cd.dispatch_to_external_agent(
        agent_id=chairman["id"],
        agent_name=chairman["name"],
        prompt=chairman_init_prompt,
        role=chairman.get("role", "Orchestrator"),
        system_prompt=chairman_sys_prompt,
        model=chairman.get("model", "deepseek/deepseek-chat"),
        timeout=timeout,
        provider=chairman.get("provider", ""),
        reasoning_level=chairman.get("reasoning_level", "medium"),
    )
    init_text = res_init.get("content", f"Problemeinrahmung für '{task}' gestartet.")
    yield {
        "type": "chairman_init",
        "round": 0,
        "agent_id": chairman["id"],
        "agent_name": chairman["name"],
        "role": chairman.get("role", "Orchestrator"),
        "model": chairman.get("model") or "deepseek/deepseek-chat",
        "content": init_text,
    }

    transcript_ref = [f"--- MODERATOR INITIALISIERUNG ---\n{init_text}\n\n"]
    debate_statements: List[Any] = []
    consensus: Dict[str, Any] = {
        "consensus_reached": False,
        "verdict": "NO_CONSENSUS",
        "veto_by": None,
        "evidence": [],
        "tie_break_rule": "executive>lead>specialist>no_consensus",
        "authority_weights": {"executive": 3, "lead": 2, "specialist": 1},
    }

    for round_num in range(1, max_rounds + 1):
        yield {"type": "round_start", "round": round_num, "max_rounds": max_rounds}
        token.check()
        try:
            cb = cd._boardroom_circuit_breaker(debate_statements)
            if cb.get("tripped"):
                yield {
                    "type": "cancelled",
                    "round": round_num,
                    "reason": cb.get("reason", "circuit_breaker"),
                    "content": "Debatte durch Circuit-Breaker beendet (Endlosschleife erkannt).",
                }
                return
        except Exception as cb_exc:
            logger.error(
                "[Boardroom] Circuit-Breaker-Prüfung fehlgeschlagen (fail-closed): %s", cb_exc
            )
            yield {
                "type": "cancelled",
                "round": round_num,
                "reason": "circuit_breaker_unavailable",
                "content": "Debatte abgebrochen: Loop-Guard nicht verfügbar.",
            }
            return

        if round_num == 1 and len(expert_agents) > 1:
            async for ev in run_parallel_round(
                cd, expert_agents, round_num, max_rounds, task, framework,
                transcript_ref, debate_statements, token, timeout,
            ):
                yield ev
        else:
            async for ev in run_sequential_round(
                cd, expert_agents, round_num, max_rounds, task, framework,
                transcript_ref, debate_statements, token, timeout,
            ):
                yield ev

        consensus = cd._boardroom_resolve_consensus(
            debate_statements, authority=_authority_map(debate_statements)
        )
        if consensus.get("consensus_reached"):
            yield {
                "type": "consensus_reached",
                "round": round_num,
                "content": f"Konsens in Runde {round_num} erzielt.",
                "yes_votes": consensus["yes_votes"],
                "total_votes": consensus["total_votes"],
                "required_votes": consensus["required_votes"],
                "verdict": consensus["verdict"],
                "evidence": consensus["evidence"],
            }
            break
        if round_num == max_rounds:
            yield {
                "type": "no_consensus",
                "round": round_num,
                "verdict": consensus["verdict"],
                "veto_by": consensus.get("veto_by"),
                "content": "Kein Konsens nach der letzten Debattenrunde — Eskalation an HITL.",
            }

    critique_text, critique_error, critique_ev = await run_critique_step(
        cd, task, framework, chairman, transcript_ref, debate_statements, token, timeout
    )
    yield critique_ev

    consensus = cd._boardroom_resolve_consensus(
        debate_statements, authority=_authority_map(debate_statements)
    )
    if critique_error:
        consensus = dict(consensus)
        consensus["consensus_reached"] = False
        consensus["verdict"] = "NO_CONSENSUS"
        consensus["veto_by"] = "boardroom-critic"
        consensus["critique_error"] = True
        yield {
            "type": "no_consensus",
            "verdict": "NO_CONSENSUS",
            "veto_by": "boardroom-critic",
            "critique_error": True,
            "content": "Critique nicht verfuegbar — kein Finalbeschluss, HITL erforderlich.",
        }

    final_verdict = str(consensus.get("verdict") or "NO_CONSENSUS").upper()
    has_final_decision = final_verdict.startswith("CONSENSUS_REACHED")
    synthesis_directive = (
        "Erstelle NUR eine Konfliktanalyse im Markdown-Format:\n"
        "### Konflikte / offene Punkte\n"
        "### Policy-/Guardrail-Befunde und Eskalationsbedarf\n"
        "SCHREIBE KEINE finale Entscheidung und KEINEN Aktionsplan."
        if not has_final_decision
        else "Erstelle eine finale, strukturierte Synthese im Markdown-Format mit folgenden 3 Abschnitten:\n"
        "### 1. Key Consensus Points (Haupt-Konsenspunkte)\n"
        "### 2. Unresolved Risks / Counterarguments (Offene Risiken & Gegenargumente)\n"
        "### 3. Final Actionable Decision (Finale Entscheidung & konkreter Aktionsplan)"
    )
    if critique_text:
        synthesis_directive += (
            "\n\nADVERSARIAL CRITIQUE (zwingend zu beruecksichtigen):\n"
            + cd._mark_truncated(critique_text, 2000, artifact="boardroom critique")
        )

    result_box = [""]
    async for ev in run_synthesis_step(
        cd, task, framework, chairman, chairman_sys_prompt, transcript_ref,
        final_verdict, synthesis_directive, use_moa, moa_reference_models,
        moa_aggregator, token, timeout, result_box,
    ):
        yield ev
    synthesis_text = result_box[0]

    yield {
        "type": "final_synthesis",
        "agent_id": chairman["id"],
        "agent_name": chairman["name"],
        "role": chairman.get("role", "Orchestrator"),
        "model": chairman.get("model") or "deepseek/deepseek-chat",
        "content": synthesis_text,
        "consensus_status": final_verdict,
        "is_final_decision": has_final_decision,
    }
    yield {
        "type": "done",
        "transcript": transcript_ref[0],
        "synthesis": synthesis_text,
        "consensus_status": final_verdict,
        "consensus_verdict": final_verdict,
        "consensus_reached": bool(consensus.get("consensus_reached")),
        "veto_by": consensus.get("veto_by"),
        "veto_marker": "POLICY_VIOLATION" if final_verdict == "NO_CONSENSUS_POLICY_VIOLATION" else None,
        "critique": critique_text,
        "critique_error": critique_error,
        "is_final_decision": has_final_decision,
        "evidence": consensus.get("evidence", []),
    }


async def run_boardroom_debate_impl(
    stream_fn: Any,
    task: str,
    max_rounds: int,
    chairman_id: str,
    active_agents: List[Dict[str, Any]],
    framework: str = "Steffi Kieffer Boardroom",
    timeout: int = 30,
    use_moa: bool = False,
    moa_reference_models: Optional[List[Dict[str, Any]]] = None,
    moa_aggregator: Optional[Dict[str, Any]] = None,
    cancel_token: Optional[Any] = None,
    task_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Non-streaming boardroom wrapper forwarding cancel token & fail-closed status."""
    events: List[Dict[str, Any]] = []
    done_seen = False
    task_res: Dict[str, Any] = {
        "status": "incomplete",
        "task": task,
        "framework": framework,
        "chairman": active_agents[0] if active_agents else {},
        "max_rounds": max_rounds,
        "events": [],
        "transcript": "",
        "synthesis": "",
        "consensus_status": "NO_CONSENSUS",
        "consensus_verdict": "NO_CONSENSUS",
        "consensus_reached": False,
        "veto_by": None,
        "critique": "",
        "critique_error": False,
        "is_final_decision": False,
    }
    async for ev in stream_fn(
        task=task, max_rounds=max_rounds, chairman_id=chairman_id,
        active_agents=active_agents, framework=framework, timeout=timeout,
        use_moa=use_moa, moa_reference_models=moa_reference_models,
        moa_aggregator=moa_aggregator, cancel_token=cancel_token, task_id=task_id,
    ):
        ev_type = ev.get("type")
        if ev_type == "start":
            task_res["chairman"] = ev.get("chairman", task_res["chairman"])
        elif ev_type == "done":
            done_seen = True
            task_res["transcript"] = ev.get("transcript", "")
            task_res["synthesis"] = ev.get("synthesis", "")
            verdict = str(
                ev.get("consensus_verdict") or ev.get("consensus_status") or "NO_CONSENSUS"
            ).upper()
            task_res["consensus_status"] = verdict
            task_res["consensus_verdict"] = verdict
            task_res["consensus_reached"] = bool(ev.get("consensus_reached"))
            task_res["veto_by"] = ev.get("veto_by")
            task_res["critique"] = ev.get("critique", "")
            task_res["critique_error"] = bool(ev.get("critique_error"))
            task_res["evidence"] = ev.get("evidence", [])
            task_res["is_final_decision"] = verdict.startswith("CONSENSUS_REACHED")
            if not task_res["is_final_decision"]:
                task_res["status"] = "no_consensus"
            elif str(task_res.get("synthesis") or "").strip():
                task_res["status"] = "success"
        elif ev_type == "error":
            return {"status": "error", "content": ev.get("content", "")}
        elif ev_type == "cancelled":
            task_res["status"] = "cancelled"
            task_res["cancelled"] = True
            task_res["cancel_reason"] = str(ev.get("cancel_reason") or ev.get("reason") or "")
            task_res["cancel_scope"] = str(ev.get("cancel_scope") or "boardroom")
            break
        elif ev_type == "round_start":
            continue
        else:
            events.append(ev)

    task_res["events"] = events
    if str(task_res.get("status") or "").lower() == "cancelled":
        task_res["cancelled"] = True
        return task_res
    if not done_seen or not str(task_res.get("synthesis") or "").strip():
        task_res["status"] = "incomplete"
        task_res["incomplete_reason"] = "no_done_event" if not done_seen else "empty_synthesis"
    return task_res
