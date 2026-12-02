# -*- coding: utf-8 -*-
"""AI Boardroom round execution, adversarial critique, and MoA/standard synthesis.

Pure dependency-injected leaf module: zero ``backend.*`` imports, zero
import cycles. Runtime dependencies are passed explicitly via ``cd``.
"""

from __future__ import annotations

import asyncio
import datetime
import json
import logging
import time
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

logger = logging.getLogger("core_dispatcher")


def prompt_transcript(full: str, limit: int = 24000) -> str:
    """W5 / Z5: keep full transcript in history/audit, bound LLM prompt window."""
    if len(full) <= limit:
        return full
    head = full[: limit // 3]
    tail = full[-(limit - limit // 3) :]
    return (
        head
        + "\n\n... [gekürzt — vollständiges Protokoll in der Audit-Historie] ...\n\n"
        + tail
    )


def _persist_boardroom_turn_sync(
    get_conn_fn: Any,
    agent_id: str,
    round_num: int,
    content: str,
    framework: str,
) -> None:
    conn = get_conn_fn()
    try:
        now = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
        payload = json.dumps(
            {
                "author": agent_id,
                "message": f"[BOARDROOM RUNDE {round_num}] {content}",
                "target": "boardroom",
                "broadcast": True,
                "framework": framework,
            },
            ensure_ascii=False,
        )
        conn.execute(
            "INSERT INTO task_events (task_id, kind, payload, created_at) "
            "VALUES (?, 'boardroom_turn', ?, ?)",
            (f"boardroom_{int(time.time())}", payload, now),
        )
        conn.commit()
    finally:
        conn.close()


def _agent_event(
    cd: Any,
    ag: Dict[str, Any],
    round_num: int,
    res: Dict[str, Any],
) -> Dict[str, Any]:
    return {
        "type": "agent_response",
        "round": round_num,
        "agent_id": ag["id"],
        "agent_name": ag["name"],
        "role": ag.get("role", "Expert"),
        "model": ag.get("model") or "deepseek/deepseek-chat",
        "tier": cd._boardroom_tier(ag),
        **cd._boardroom_guardrail_result(res),
        "content": res.get("content", "Keine Antwort."),
    }


def _round_prompt(
    round_num: int,
    max_rounds: int,
    task: str,
    framework: str,
    transcript: str,
    role: str,
    parallel_first: bool,
) -> str:
    react_line = (
        f"Instruktion: Reagiere auf die Initialisierung des Moderators. "
        f"Behalte strikt deine Rolle ({role}) bei und wende das Framework '{framework}' an. "
        f"Formuliere deine klare Fachperspektive. "
        if parallel_first
        else f"Instruktion: Reagiere auf die Aussagen der anderen Agenten. "
        f"Behalte strikt deine Rolle ({role}) bei und wende das Framework '{framework}' an. "
        f"Hinterfrage, validiere oder erweitere die Argumente deiner Vorredner explizit. "
    )
    return (
        f"--- AI BOARDROOM DEBATTE - RUNDE {round_num} VON {max_rounds} ---\n"
        f"Ursprüngliche Aufgabe: {task}\n"
        f"METHODIK-FRAMEWORK: {framework}\n"
        f"Wende das Framework '{framework}' an (vollstaendige Instruktion im System-Prompt).\n\n"
        f"Bisheriger Diskussionsverlauf:\n{prompt_transcript(transcript)}\n\n"
        + react_line
        + "Beende deine Aussage mit EINER eigenen Zeile, die genau einen der "
        "Marker enthält: `KONSENS_ERREICHT` (du stimmst zu) oder `KEIN KONSENS` "
        "(du widersprichst oder hast Vorbehalte). Ohne Marker zählt deine "
        "Aussage nicht als Konsens. Wenn du einen Regel-/Policy-Verstoß "
        "feststellst, schreibe zusätzlich eine eigene Zeile `POLICY_VIOLATION` "
        "— dieses Veto ist stärker als jede Mehrheit."
    )


async def run_parallel_round(
    cd: Any, expert_agents: List[Dict[str, Any]], round_num: int, max_rounds: int,
    task: str, framework: str, transcript_ref: List[str],
    debate_statements: List[Any], token: Any, timeout: int,
) -> AsyncIterator[Dict[str, Any]]:
    """Round 1 parallel fan-out with guaranteed task cancellation + audit."""
    snapshot = transcript_ref[0]

    async def _dispatch_agent(ag: Dict[str, Any]) -> Dict[str, Any]:
        prompt = _round_prompt(
            round_num, max_rounds, task, framework, snapshot, ag.get("role", "Expert"), True
        )
        sys_prompt = cd.build_final_system_prompt(framework, ag.get("prompt", ""))
        token.check()
        res = await cd.dispatch_to_external_agent(
            agent_id=ag["id"], agent_name=ag["name"], prompt=prompt,
            role=ag.get("role", "Expert"), system_prompt=sys_prompt,
            model=ag.get("model", "deepseek/deepseek-chat"), timeout=timeout,
            provider=ag.get("provider", ""), reasoning_level=ag.get("reasoning_level", "medium"),
        )
        return _agent_event(cd, ag, round_num, res)

    tasks = [
        cd._boardroom_spawn_task(_dispatch_agent(a), name=f"boardroom_agent_{a.get('id')}")
        for a in expert_agents
    ]
    try:
        for coro in asyncio.as_completed(tasks):
            res_event = await coro
            debate_statements.append(res_event)
            transcript_ref[0] += (
                f"[{res_event['agent_name']} ({res_event['role']}) - Runde {round_num}]:\n"
                f"{res_event['content']}\n\n"
            )
            try:
                await asyncio.to_thread(
                    _persist_boardroom_turn_sync, cd._boardroom_kanban_conn,
                    res_event["agent_id"], round_num, res_event["content"], framework,
                )
            except Exception as rep_exc:
                logger.debug("[Dispatcher] Boardroom-Turn Kanban-Protokollierung fehlgeschlagen: %s", rep_exc)
            yield res_event
    finally:
        for t in tasks:
            if not t.done():
                t.cancel()
        try:
            cancel_results = await asyncio.wait_for(asyncio.gather(*tasks, return_exceptions=True), timeout=10.0)
        except asyncio.TimeoutError:
            cancel_results = []
            for t in tasks:
                if not t.done():
                    cd._record_failed_cancel(
                        t.get_name() or "boardroom_agent",
                        "cancel_timeout: Task nicht innerhalb von 10s beendet",
                    )
        for t, cres in zip(tasks, cancel_results):
            if isinstance(cres, asyncio.CancelledError):
                continue
            if isinstance(cres, BaseException):
                cd._record_failed_cancel(t.get_name() or "boardroom_agent", f"{type(cres).__name__}: {cres}")


async def run_sequential_round(
    cd: Any, expert_agents: List[Dict[str, Any]], round_num: int, max_rounds: int,
    task: str, framework: str, transcript_ref: List[str],
    debate_statements: List[Any], token: Any, timeout: int,
) -> AsyncIterator[Dict[str, Any]]:
    """Sequential expert responses for rounds >= 2 (or single-expert round 1)."""
    for agent in expert_agents:
        agent_prompt = _round_prompt(
            round_num, max_rounds, task, framework, transcript_ref[0],
            agent.get("role", "Expert"), False,
        )
        agent_sys_prompt = cd.build_final_system_prompt(framework, agent.get("prompt", ""))
        token.check()
        res = await cd.dispatch_to_external_agent(
            agent_id=agent["id"], agent_name=agent["name"], prompt=agent_prompt,
            role=agent.get("role", "Expert"), system_prompt=agent_sys_prompt,
            model=agent.get("model", "deepseek/deepseek-chat"), timeout=timeout,
            provider=agent.get("provider", ""), reasoning_level=agent.get("reasoning_level", "medium"),
        )
        ev_agent = _agent_event(cd, agent, round_num, res)
        debate_statements.append(ev_agent)
        transcript_ref[0] += (
            f"[{agent['name']} ({agent.get('role', 'Expert')}) - Runde {round_num}]:\n"
            f"{ev_agent['content']}\n\n"
        )
        yield ev_agent


async def run_critique_step(
    cd: Any, task: str, framework: str, chairman: Dict[str, Any],
    transcript_ref: List[str], debate_statements: List[Any], token: Any, timeout: int,
) -> Tuple[str, bool, Dict[str, Any]]:
    """Dedicated adversarial critique dispatch (D14/HIGH, fail-closed)."""
    token.check()
    try:
        critique_prompt = (
            f"Du bist der unabhaengige Boardroom-Critic (Adversarial Review).\n"
            f"Aufgabe: '{task}' | Framework: '{framework}'\n\n"
            f"Debattenprotokoll:\n{prompt_transcript(transcript_ref[0])}\n\n"
            f"Pruefe schonungslos: logische Brueche, unbelegte Behauptungen, "
            f"Regel-/Policy-Verstoesse, blinde Flecken und ungeloeste Konflikte. "
            f"Benenne mindestens ein konkretes Risiko. Formuliere deine Befunde knapp.\n"
            f"Wenn du einen Regel-/Policy-Verstoß findest, schreibe zusaetzlich eine "
            f"eigene Zeile `POLICY_VIOLATION` — dieses Veto ist staerker als jede Mehrheit."
        )
        critique_profile = cd._require_dispatch_profile("boardroom-critic")
        critique_system_prompt = cd._dedupe_negative_scope(
            (
                "Du bist ein extrem kritischer, unabhaengiger Revisor. "
                "Du stimmst keiner Position zu, bevor du sie nicht widerlegt hast. "
                "Antworte nur mit praezisen Befunden."
            ),
            critique_profile,
        )
        res_critique = await cd.dispatch_to_external_agent(
            agent_id="boardroom-critic",
            agent_name="Boardroom Critic",
            prompt=critique_prompt,
            role="Adversarial Reviewer",
            system_prompt=critique_system_prompt,
            model=chairman.get("model", "deepseek/deepseek-chat"),
            timeout=timeout,
        )
        critique_text = str(res_critique.get("content") or "").strip()
        critique_ev = {
            "type": "critique",
            "agent_id": "boardroom-critic",
            "agent_name": "Boardroom Critic",
            "role": "Adversarial Reviewer",
            "tier": "specialist",
            **cd._boardroom_guardrail_result(res_critique),
            "content": critique_text,
        }
        debate_statements.append(critique_ev)
        transcript_ref[0] += f"\n--- CRITIQUE (Adversarial Review) ---\n{critique_text}\n\n"
        return critique_text, False, critique_ev
    except Exception as critique_exc:
        logger.error(
            "[Boardroom] Critique-Dispatch fehlgeschlagen (fail-closed): %s", critique_exc
        )
        return "", True, {"type": "critique_error", "content": str(critique_exc)}


async def run_synthesis_step(
    cd: Any,
    task: str,
    framework: str,
    chairman: Dict[str, Any],
    chairman_sys_prompt: str,
    transcript_ref: List[str],
    final_verdict: str,
    synthesis_directive: str,
    use_moa: bool,
    moa_reference_models: Optional[List[Dict[str, Any]]],
    moa_aggregator: Optional[Dict[str, Any]],
    token: Any,
    timeout: int,
    result_box: List[str],
) -> AsyncIterator[Dict[str, Any]]:
    """Run MoA Layer-1 + Aggregator or single Chairman synthesis."""
    if use_moa:
        ref_models = moa_reference_models or [
            {"model": "deepseek/deepseek-chat", "provider": "openrouter", "name": "DeepSeek V3 (MoA Ref)"},
            {"model": "anthropic/claude-3.5-sonnet", "provider": "openrouter", "name": "Claude 3.5 Sonnet (MoA Ref)"},
            {"model": "meta-llama/llama-3.3-70b-instruct", "provider": "openrouter", "name": "Llama 3.3 70B (MoA Ref)"},
        ]
        agg_model = moa_aggregator or {
            "model": chairman.get("model", "deepseek/deepseek-chat"),
            "provider": chairman.get("provider", "openrouter"),
            "name": f"{chairman['name']} (MoA Aggregator)",
        }
        yield {
            "type": "moa_start",
            "reference_models": ref_models,
            "aggregator": agg_model,
            "message": f"MoA aktiviert: Starte parallele Layer-1 Synthese über {len(ref_models)} Sprachmodelle...",
        }
        moa_prompt = (
            f"Du bist ein unabhängiges Referenz-Modell im Mixture-of-Agents (MoA) Verbund.\n"
            f"Debatten-Aufgabe: '{task}'\n"
            f"Framework: '{framework}'\n\n"
            f"Diskussionsprotokoll:\n{prompt_transcript(transcript_ref[0])}\n\n"
            f"Erstelle eine präzise, eigenständige Entscheidungsvorlage mit Konsenspunkten, offenen Risiken und Empfehlungen."
        )

        async def _run_moa_ref(m_item: Dict[str, Any]) -> Dict[str, Any]:
            m_id = m_item.get("model", "deepseek/deepseek-chat")
            m_prov = m_item.get("provider", "openrouter")
            m_name = m_item.get("name", m_id)
            token.check()
            try:
                res = await cd.dispatch_to_external_agent(
                    agent_id=f"moa_ref_{m_name}",
                    agent_name=m_name,
                    prompt=moa_prompt,
                    role="MoA Reference Model",
                    system_prompt=f"Du bist {m_name}. Liefere eine objektive, strukturierte Entscheidungsvorlage.",
                    model=m_id,
                    provider=m_prov,
                    timeout=timeout,
                )
                return {"model": m_id, "provider": m_prov, "name": m_name, "content": res.get("content", ""), "status": "ok"}
            except Exception as exc:
                return {"model": m_id, "provider": m_prov, "name": m_name, "content": f"Fehler bei {m_name}: {exc}", "status": "error"}

        moa_tasks = [asyncio.create_task(_run_moa_ref(m)) for m in ref_models]
        moa_results = await cd._gather_with_cancellation(moa_tasks, token)
        transcript_ref[0] += "\n--- MIXTURE OF AGENTS (MoA) LAYER-1 REFERENZEN ---\n"
        for r in moa_results:
            transcript_ref[0] += f"[{r['name']}]:\n{r['content']}\n\n"
            yield {
                "type": "moa_ref_done",
                "model": r["model"],
                "name": r["name"],
                "status": r["status"],
                "content": r["content"],
            }
        agg_prompt = (
            f"Du bist der MoA-Aggregator (Mixture of Agents) für den AI Boardroom.\n"
            f"Aufgabe: '{task}' | Framework: '{framework}'\n\n"
            f"Vorheriger Diskussionsverlauf:\n{prompt_transcript(transcript_ref[0])}\n\n"
            f"Die folgenden Referenzmodelle haben unabhängig voneinander Analysen geliefert:\n"
        )
        for idx, r in enumerate(moa_results):
            agg_prompt += f"=== MODELL {idx + 1}: {r['name']} ({r['model']}) ===\n{r['content']}\n\n"
        agg_prompt += (
            f"Synthetisiere als Aggregator alle Perspektiven:\n"
            f"1. Extrahiere die stärksten Konsenspunkte aller Modelle\n"
            f"2. Hebe Kontroversen, blinde Flecken oder Risiken hervor\n"
            f"3. {synthesis_directive}"
        )
        yield {
            "type": "moa_aggregating",
            "aggregator": agg_model,
            "message": f"Aggregator {agg_model.get('name', 'Chair')} synthetisiert alle Layer-1 Ergebnisse...",
        }
        token.check()
        res_agg = await cd.dispatch_to_external_agent(
            agent_id=chairman["id"],
            agent_name=agg_model.get("name", chairman["name"]),
            prompt=agg_prompt,
            role="MoA Aggregator",
            system_prompt=chairman_sys_prompt,
            model=agg_model.get("model", chairman.get("model", "deepseek/deepseek-chat")),
            provider=agg_model.get("provider", chairman.get("provider", "openrouter")),
            timeout=timeout,
        )
        result_box[0] = res_agg.get("content", "MoA Aggregator konnte keine Synthese erstellen.")
        return

    synthesis_prompt = (
        f"Du bist der Chairman ({chairman['name']}).\n"
        f"Die Debatte zu '{task}' unter Anwendung des Frameworks '{framework}' ist beendet.\n"
        f"Konsens-Status: {final_verdict}\n"
        f"Wende das Framework '{framework}' an (vollstaendige Instruktion im System-Prompt).\n\n"
        f"Gesamter Diskussionsverlauf:\n{prompt_transcript(transcript_ref[0])}\n\n"
        f"{synthesis_directive}"
    )
    token.check()
    res_synth = await cd.dispatch_to_external_agent(
        agent_id=chairman["id"],
        agent_name=chairman["name"],
        prompt=synthesis_prompt,
        role=chairman.get("role", "Orchestrator"),
        system_prompt=chairman_sys_prompt,
        model=chairman.get("model", "deepseek/deepseek-chat"),
        timeout=timeout,
        provider=chairman.get("provider", ""),
        reasoning_level=chairman.get("reasoning_level", "medium"),
    )
    result_box[0] = res_synth.get("content", "Synthese konnte nicht erstellt werden.")
