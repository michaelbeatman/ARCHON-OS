"""Ergebnis einer Kanban-Aufgabe pruefen, belegen, speichern und melden."""

from __future__ import annotations

import asyncio
import datetime
import logging
import sys
from typing import Any, Dict, Tuple

from archon.core.provider_registry import get_provider
from backend import kanban_task_store
from backend.kanban_admission import _KanbanRun
from backend.kanban_vault_io import _persist_obsidian_final

logger = logging.getLogger("archon_os.operations_api")



def _tokens_used(res: Dict[str, Any]) -> int:
    return int(
        res.get("total_tokens")
        or res.get("tokens_used")
        or ((res.get("input_tokens") or 0) + (res.get("output_tokens") or 0))
        or 0
    )


def _proof_limits(run: _KanbanRun) -> Tuple[str, int, int]:
    """Pruefbefehl, Token-Budget und bisherige Fehlversuche der Aufgabe."""
    t_dict = run.task
    _sidecar_tmeta: Dict[str, Any] = {}
    try:
        _sidecar_tmeta = (run.deps.load_kanban_meta().get("tasks") or {}).get(run.task_id) or {}
    except Exception:
        _sidecar_tmeta = {}
    _token_budget = int(t_dict.get("token_budget") or _sidecar_tmeta.get("token_budget") or 0)
    _proof_cmd = str(t_dict.get("proof_command") or _sidecar_tmeta.get("proof_command") or "").strip()
    _retry_cnt = int(t_dict.get("consecutive_failures") or t_dict.get("retry_count") or 0)
    return _proof_cmd, _token_budget, _retry_cnt


async def _record_proof_facts(run: _KanbanRun, res: Dict[str, Any]) -> Dict[str, Any]:
    _delegation_model = run.task.get("_delegation_payload_model")
    _delegation_dump = _delegation_model.model_dump() if _delegation_model is not None else {}
    _proof_facts: Dict[str, Any] = {}
    for _k in ("trace_id", "session_id", "correlation_id"):
        _v = res.get(_k) or _delegation_dump.get(_k)
        if _v:
            _proof_facts[_k] = str(_v)
    _prompt_info = res.get("effective_prompt_info")
    if _prompt_info:
        _proof_facts["effective_prompt_info"] = _prompt_info
    if _proof_facts:
        await asyncio.to_thread(kanban_task_store._merge_task_meta_facts, run.task_id, _proof_facts)
    return _proof_facts


async def _apply_verifier_fact(
    run: _KanbanRun, verdict: Dict[str, Any], proof_facts: Dict[str, Any]
) -> Dict[str, Any]:
    """H14: ein Verifikationsbeleg aus dem bereits vorhandenen Primär-
    Verdict + modellosem Precheck. Kein zweiter QA-Modellcall mehr.
    """
    task_id, assignee = run.task_id, run.assignee
    _cross = _single_verifier_fact(
        task_id=task_id,
        verdict=verdict,
        primary_model=str(run.model or ""),
    )
    if not _cross.get("passed"):
        verdict = dict(verdict)
        verdict["status"] = "blocked"

    # Block 1 Live-Wiring: Verifier-Fehlschläge/Blocks automatisch ins Napkin-Fehlerlog schreiben
    if verdict.get("status") in ("blocked", "retry") and assignee:
        try:
            from local_memory_bridge import LocalMemoryBridge
            _nap_reason = str(verdict.get("reason") or _cross.get("reason") or "Verifier-Check fehlgeschlagen")[:180]
            _nb_err = LocalMemoryBridge()
            await asyncio.to_thread(
                _nb_err.record_mistake,
                str(assignee),
                f"Kanban-Task {task_id} ({verdict.get('status')})",
                _nap_reason,
                "Vor Abschluss Proof-Command & Akzeptanzkriterien vollständig verifizieren.",
                severity="high" if verdict.get("status") == "blocked" else "medium",
            )
        except Exception as _nap_exc:
            logger.debug("[OpsExec] Napkin-Auto-Log uebersprungen: %s", _nap_exc)
        verdict["block_kind"] = _cross.get("block_kind") or "cross_model_verification_failed_hitl"
        verdict["reason"] = _cross.get("reason") or "Cross-Modell-Verifier abgelehnt."
        verdict["hitl_options"] = ["override_budget", "retry", "abort"]
    _cross_fact = {
        "passed": bool(_cross.get("passed")),
        "verifier_model": _cross.get("verifier_model"),
        "model_call": bool(_cross.get("model_call")),
        "reason": _cross.get("reason"),
    }
    proof_facts["cross_model_verification"] = _cross_fact
    await asyncio.to_thread(
        kanban_task_store._merge_task_meta_facts, task_id, {"cross_model_verification": _cross_fact}
    )
    return verdict


async def _persist_task_outcome(
    run: _KanbanRun,
    res: Dict[str, Any],
    raw_reply: str,
    verdict: Dict[str, Any],
    proof_facts: Dict[str, Any],
    proof_cmd: str,
) -> Tuple[str, str]:
    """Leitet den Zielstatus ab und speichert ihn; liefert Status und Antworttext."""
    is_success = verdict["status"] == "done" and res.get("status") == "success"
    _no_proof_review = (not proof_cmd) and res.get("status") == "success" and (verdict.get("proof") or {}).get("error_code") == "EMPTY_PROOF_COMMAND"
    target_status = "done" if is_success else ("review" if _no_proof_review else ("blocked" if verdict["status"] == "blocked" else "failed"))
    if _no_proof_review:
        verdict["block_kind"] = None
    reply = raw_reply or f"Aufgabe '{run.title}' abgeschlossen ({target_status})."
    if not is_success and not _no_proof_review and verdict.get("reason"):
        reply = f"{reply}\n\n[VERIFIER / HITL]: {verdict['reason']}"
    await asyncio.to_thread(
        kanban_task_store._persist_kanban_result_sync, run.task_id, mode="result", title=run.title, assignee=run.assignee,
        target_status=target_status,
        reply=reply,
        verdict=verdict,
        proof_facts=proof_facts,
        is_success=is_success,
    )
    return target_status, reply


async def _write_obsidian_result(run: _KanbanRun, target_status: str, reply: str) -> None:
    obs_status_label = "ABGESCHLOSSEN" if target_status == "done" else target_status.upper()
    # N08-F02: NS etc. ist blockierendes FS-I/O und gehoert nicht in den
    # Event-Loop. Der Sync-Helfer laeuft ueber asyncio.to_thread und
    # kappen das Reply vor dem Schreiben.
    try:
        from backend.post_task_pipeline import get_vault_dir

        await _persist_obsidian_final(
            task_id=run.task_id,
            title=run.title,
            assignee=run.assignee,
            status_label=obs_status_label,
            reply=reply,
            vault_dir=get_vault_dir(),
            rel_path=run.deps.resolve_task_obsidian_rel(run.task_id),
        )
    except Exception as e_upd:
        print(f"[OperationsAPI] Could not update obsidian markdown: {e_upd}", file=sys.stderr)


def _broadcast_task_status(run: _KanbanRun, target_status: str, *, ticker: bool) -> None:
    try:
        main = get_provider("app_main")
        if hasattr(main, "broadcast_event"):
            main.broadcast_event(
                "kanban_updated",
                {"action": "status_changed", "task_id": run.task_id, "from": "in_progress", "to": target_status},
            )
            if ticker:
                main.broadcast_event(
                    "ticker_update",
                    {
                        "agent": run.agent_name,
                        "message": f"Aufgabe '{run.title[:30]}...' ({target_status}).",
                        "time": datetime.datetime.now().strftime("%H:%M:%S"),
                    },
                )
    except Exception as exc:
        print(
            f"[OperationsAPI] WARNUNG (MEDIUM) _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
            file=sys.stderr,
        )


async def _verify_reply(
    run: _KanbanRun, raw_reply: str, limits: Tuple[str, int, int], token_used: int, *, retries: int = 0
) -> Dict[str, Any]:
    from backend.kanban_verifier import verify_card_completion

    proof_cmd, token_budget, retry_count = limits
    return await asyncio.to_thread(
        verify_card_completion,
        task_id=run.task_id,
        result_text=raw_reply,
        proof_command=proof_cmd or None,
        token_used=token_used,
        token_budget=token_budget,
        retry_count=retry_count + retries,
    )


def _single_verifier_fact(
    task_id: str,
    verdict: Dict[str, Any],
    primary_model: str,
    diff_text: str = "",
) -> Dict[str, Any]:
    """H14: EIN Verifikationsbeleg pro Task — kein zweiter QA-Modellcall.

    Der Kanban-Worker prueft das Ergebnis bereits ueber
    ``verify_card_completion`` (Budget, Proof, Inhalt). Der zusaetzliche
    ``qa_test_engineer``-Dispatch war ein zweiter kostenpflichtiger Call auf
    demselben Ergebnis. Hier wird der bestehende Verdict mit dem
    modelllosen Cross-Modell-Precheck (geloeschte Test-Assertions) zu EINEM
    Beleg verknuepft. Fail-closed: ohne bestandenen Primärverdict oder mit
    fehlgeschlagenem Precheck gibt es kein ``passed`` und kein ``done``.
    Der echte Cross-Modell-Call bleibt ausschliesslich dem expliziten
    HITL-Chokepoint (``_cross_model_verify_task_result``) vorbehalten.
    """
    from backend.kanban_verifier import cross_model_verify_card

    precheck = cross_model_verify_card(task_id, primary_model, diff_text)
    primary_ok = bool(verdict.get("verified")) and str(verdict.get("status") or "").lower() == "done"
    precheck_ok = bool(precheck.get("passed"))
    passed = primary_ok and precheck_ok
    reason = str(verdict.get("reason") or "")
    if not precheck_ok:
        reason = f"{reason} | {precheck.get('reason') or 'Cross-Model-Precheck fehlgeschlagen.'}".strip(" |")
    return {
        "passed": passed,
        "requires_hitl": not passed,
        "block_kind": (
            None if passed
            else precheck.get("block_kind") or verdict.get("block_kind") or "verifier_failed_hitl"
        ),
        "reason": reason[:1000] or "Kein Verifikationsbeleg.",
        "verifier_model": precheck.get("verifier_model"),
        "verifier": "verify_card_completion+cross_model_precheck",
        "model_call": False,
    }
