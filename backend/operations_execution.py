"""Kanban Task-Ausfuehrung, Lease/Cancel-Fencing & Cross-Model-Verification (D3/6).

Ausgelagert aus ``backend/operations_api.py`` nach dem S3-Muster
(Call-Time-Dependency-Injection ueber ``register_execution_deps_provider``):
* Kein Rueckimport auf ``backend.operations_api``.
* Kein Import aus ``archon.routers.*`` (wahrt Layer-Contract D09/H-09-2).
* Alle Monkeypatches auf ``backend.operations_api._get_kanban_connection``,
  ``_load_profiles_map``, ``_load_kanban_meta``, ``_sync_to_memory_bridge``,
  ``_resolve_task_obsidian_rel``, ``_load_kanban_delegation_payload`` und
  ``_get_active_kanban_db_path`` greifen unveraendert zur Aufrufzeit.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import sys
from typing import Any, Dict, Optional, Tuple

from backend import kanban_admission, kanban_outcome, kanban_task_store
from backend.kanban_admission import (
    _DELEGATION_CHILD_FIELDS,
    _block_dispatch,
    _handoff_gate_ok,
    _KanbanRun,
    _open_cancel_token,
    _register_for_shutdown,
    _resolve_assignee,
    _resolve_task_model,
)
from backend.kanban_outcome import (
    _apply_verifier_fact,
    _broadcast_task_status,
    _persist_task_outcome,
    _proof_limits,
    _record_proof_facts,
    _tokens_used,
    _write_obsidian_result,
)
from backend.kanban_outcome import _verify_reply as _verify_reply
from backend.kanban_start_rules import (
    hold_if_waiting,
    inline_attachments,
    needs_approval_gate,
    task_reasoning_level,
)
from backend.kanban_task_store import (
    _CONSECUTIVE_FAILURES_MIGRATED_DBS as _CONSECUTIVE_FAILURES_MIGRATED_DBS,
)
from backend.kanban_task_store import _DEPS_PROVIDER as _DEPS_PROVIDER
from backend.kanban_task_store import ExecutionDeps as ExecutionDeps
from backend.kanban_task_store import (
    _accept_loaded_handoff,
    _cancel_persist_failed,
    _ensure_consecutive_failures_column,
)
from backend.kanban_task_store import (
    _kanban_assign_orchestrator_sync as _kanban_assign_orchestrator_sync,
)
from backend.kanban_task_store import _kanban_autonomy_gate_sync as _kanban_autonomy_gate_sync
from backend.kanban_task_store import _kanban_mark_started_sync as _kanban_mark_started_sync
from backend.kanban_task_store import _merge_task_meta_facts as _merge_task_meta_facts
from backend.kanban_task_store import _persist_kanban_result_sync as _persist_kanban_result_sync
from backend.kanban_task_store import (
    register_execution_deps_provider as register_execution_deps_provider,
)
from backend.kanban_vault_io import (
    _obsidian_project_context_async as _obsidian_project_context_async,
)
from backend.kanban_vault_io import _obsidian_reply_capped as _obsidian_reply_capped
from backend.kanban_vault_io import _persist_obsidian_final as _persist_obsidian_final
from backend.kanban_vault_io import _persist_obsidian_final_sync as _persist_obsidian_final_sync

logger = logging.getLogger("archon_os.operations_api")


def _kanban_load_task_sync(task_id: str) -> Optional[Dict[str, Any]]:
    """F-055: SQLite-Punktabfrage im Worker-Thread statt im Event-Loop."""
    deps = kanban_task_store._resolve_deps()
    conn = deps.get_kanban_connection(maintenance=True)
    try:
        _ensure_consecutive_failures_column(conn)
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not row:
            return None
        task = dict(row)
        task["_waiting_for_dependency"] = hold_if_waiting(conn, task_id)
        ev = conn.execute(
            "SELECT payload FROM task_events WHERE task_id = ? AND kind = 'created' "
            "ORDER BY rowid DESC LIMIT 1",
            (task_id,),
        ).fetchone()
        if ev is not None:
            raw_payload = ev["payload"] if hasattr(ev, "keys") else ev[0]
            # D11-H1/H2: signierte Übergaben werden vor jeder Kanonisierung
            # geprüft und unverändert konsumiert. Manipulation → harter Block.
            from archon.core.delegation import is_signed_delegation_payload

            signed = is_signed_delegation_payload(raw_payload)
            model = deps.load_kanban_delegation_payload(
                raw_payload, task_id=task_id, require_signature=signed
            )
            if signed and model is None:
                task["_delegation_signature_invalid"] = True
                logger.error(
                    "[KanbanWorker] Signatur des created-Events fuer %s ungueltig — Dispatch gesperrt.",
                    task_id,
                )
            elif model is not None:
                # Unverändert: genau die signierte Fassung, kein neues Dict.
                task["_delegation_payload"] = model.model_dump()
                task["_delegation_payload_model"] = model
                task["_delegation_signed"] = signed
                _accept_loaded_handoff(conn, task_id, model)
        return task
    finally:
        conn.close()


async def _execute_kanban_task_async(task_id: str) -> Any:
    """CAS-gesicherter Einstieg: nur ein Worker darf einen Task ausfuehren."""
    lease_token = ""
    heartbeat_task: Optional[asyncio.Task[None]] = None
    try:
        from backend.deadlock_supervisor import deadlock_supervisor

        claim = await asyncio.to_thread(deadlock_supervisor.acquire_lease, task_id)
        if not claim.get("acquired"):
            # D07-H2: auch `task_exists=False` ist fail-closed. Ein Fallthrough
            # mit leerem Lease-Token wuerde einen Dispatch ohne Fencing erlauben.
            reason = "lease_held" if claim.get("task_exists") else "lease_unavailable"
            logger.warning(
                "[KanbanWorker] Lease fuer '%s' nicht erworben (%s) — Skip (fail-closed).",
                task_id, reason,
            )
            return {"skipped": reason, "task_id": task_id}
        lease_token = str(claim.get("lease_token") or "")
        if not lease_token:
            # Nie ohne Gueltigkeitsnachweis dispatchen (CAS/Heartbeat waeren tot).
            logger.error(
                "[KanbanWorker] Lease-Claim fuer '%s' ohne Token — Skip (fail-closed).", task_id
            )
            return {"skipped": "lease_unavailable", "task_id": task_id}
        from backend.cancellation import get_token as _get_cancel_token

        cancel_token = _get_cancel_token(f"task:{task_id}")

        async def _hb() -> None:
            while True:
                await asyncio.sleep(30)
                try:
                    ok = await asyncio.to_thread(
                        deadlock_supervisor.heartbeat, task_id, lease_token
                    )
                    if not ok:
                        logger.warning(
                            "[KanbanWorker] Lease '%s' verloren — Ausfuehrung wird abgebrochen.",
                            task_id,
                        )
                        if cancel_token is not None:
                            cancel_token.cancel("lease_lost")
                        return
                except Exception as exc:
                    logger.warning(
                        "[KanbanWorker] Heartbeat fehlgeschlagen — Task %s wird abgebrochen: %s",
                        task_id,
                        exc,
                    )
                    if cancel_token is not None:
                        cancel_token.cancel("lease_heartbeat_failed")
                    return

        heartbeat_task = asyncio.create_task(_hb(), name=f"kanban_lease_{task_id}")
    except Exception as exc:
        # D07-H2: ARCHON_LEASE_FAIL_OPEN entfernt. Jeder Claim-Fehler ist
        # fail-closed: kein Dispatch ohne CAS-gesicherte Lease.
        logger.error(
            "[KanbanWorker] Lease-Claim fehlgeschlagen (%s) — Task %s wird nicht ausgefuehrt (fail-closed).",
            exc, task_id,
        )
        try:
            from backend.audit_log import _require_audit_event

            _require_audit_event(
                "recovery", "lease_unavailable", "system",
                {"task_id": task_id, "error": str(exc)[:300]},
            )
        except Exception as audit_exc:
            logger.error("[KanbanWorker] Audit lease_unavailable fehlgeschlagen: %s", audit_exc)
        return {"skipped": "lease_unavailable", "task_id": task_id}

    if not lease_token:
        # Letzte Barriere: nie mit leerem Token in den Dispatch laufen.
        return {"skipped": "lease_unavailable", "task_id": task_id}

    try:
        return await _execute_kanban_task_inner(task_id, lease_token=lease_token)
    finally:
        if heartbeat_task is not None:
            heartbeat_task.cancel()
        if lease_token:
            try:
                await asyncio.to_thread(
                    deadlock_supervisor.release_lease, task_id, lease_token
                )
            except Exception as exc:
                logger.debug("[KanbanWorker] Lease-Release-Hinweis: %s", exc)


async def _apply_task_settings(run: _KanbanRun) -> None:
    """Denkaufwand und Anhang aus dem Dialog; signierte Delegationen bleiben unveraendert."""
    if run.task.get("_delegation_signed"):
        return
    try:
        meta = await asyncio.to_thread(run.deps.load_kanban_meta)
        run.reasoning_level = task_reasoning_level(meta, run.task_id) or run.reasoning_level
    except Exception as exc:
        logger.warning("[KanbanWorker] Denkaufwand nicht lesbar, Standard gilt: %s", exc)
    run.body = await asyncio.to_thread(inline_attachments, run.body)


async def _admit_task(task_id: str) -> Tuple[Optional[Dict[str, Any]], Any]:
    """Laedt die Aufgabe und prueft Signatur und Autonomie.

    ``(aufgabe, None)`` = weiter, ``(None, ergebnis)`` = hier ist Schluss.
    """
    t_dict = await asyncio.to_thread(_kanban_load_task_sync, task_id)
    if not t_dict:
        return None, None

    if t_dict.get("_delegation_signature_invalid"):
        # D11-H1: manipuliertes created-Event → kein LLM-Call, harter Block.
        reason = "delegation_signature_invalid"
        logger.error("[KanbanWorker] %s fuer Task %s — Dispatch verweigert.", reason, task_id)
        await _block_dispatch(
            task_id, reason, "Signatur der Delegationsuebergabe ungueltig", reply_reason=reason
        )
        return None, {"blocked": reason, "task_id": task_id}

    if t_dict["id"].startswith("dag-") and not any(
        t_dict["id"].endswith(f"-{s}") for s in ["1", "2", "3", "4", "syn"]
    ):
        print(
            f"[OperationsAPI] WARNUNG (MEDIUM) _execute_kanban_task_async: Task {task_id} ist ein dag-*-Epic des entfernten "
            "dag_scheduler — Ausfuehrung nicht moeglich. Nachfolger: Workflow-Engine (/api/v2/workflows/templates/{id}/run).",
            file=sys.stderr,
        )
        return None, None

    try:
        from backend.model_routing import autonomy_level

        _autonomy = autonomy_level("operations")
    except Exception:
        _autonomy = "approval"

    if t_dict.get("_waiting_for_dependency"):
        return None, {"skipped": "waiting_for_dependency", "task_id": task_id}

    if needs_approval_gate(t_dict, _autonomy):
        if await asyncio.to_thread(kanban_task_store._kanban_autonomy_gate_sync, task_id, _autonomy) != "continue":
            return None, None

    try:
        await asyncio.to_thread(kanban_task_store._kanban_mark_started_sync, task_id, t_dict.get("assignee") or "")
    except Exception as exc:
        print(
            f"[OperationsAPI] WARNUNG (MEDIUM) _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
            file=sys.stderr,
        )
    return t_dict, None


async def _inject_soul_tier(run: _KanbanRun) -> Optional[Dict[str, Any]]:
    """D15-H1/D08-M8: der 3-Tier-SOUL-Text wird HIER konsumiert — im echten
    Worker, nicht nur als Systemnachricht in state.db. Der effektive Tier
    wird aus Risikoklasse/Organigramm aufgelöst; der SOUL-Pin gegen das
    Inventar geprüft. Bei Drift fail-closed VOR dem kostenpflichtigen
    Dispatch. Rollen ohne Inventar-Pin bleiben dem Default-Deny des
    zentralen Compliance-Gates überlassen (kein Pin -> kein Driftbegriff).

    Liefert bei Drift das Ergebnis, mit dem die Aufgabe endet.
    """
    from archon.core.delegation import (
        build_dispatch_soul_context,
        format_soul_tier_block,
        soul_tier_already_injected,
    )

    task_id, assignee = run.task_id, run.assignee
    _soul_ctx = await asyncio.to_thread(
        build_dispatch_soul_context, assignee, str(run.profile.get("soul_mode") or "")
    )
    if not _soul_ctx.get("pin_ok", False) and _soul_ctx.get("inventory_known"):
        _soul_error_code = str(_soul_ctx.get("error_code") or "SOUL_SHA256_MISMATCH")
        _soul_reason = (
            f"SOUL-Pin nicht verifiziert: "
            f"{_soul_ctx.get('pin_error') or _soul_error_code}"
        )
        logger.error("[KanbanWorker] %s — Task %s wird nicht dispatched.", _soul_reason, task_id)
        await _block_dispatch(
            task_id, "SOUL_PIN_DRIFT", _soul_reason,
            error_code=_soul_error_code, title=run.title, assignee=assignee,
        )
        return {
            "blocked": "SOUL_PIN_DRIFT",
            "error_code": _soul_error_code,
            "task_id": task_id,
        }
    _soul_block = format_soul_tier_block(_soul_ctx.get("tier"), _soul_ctx.get("text"))
    if _soul_block and not soul_tier_already_injected(run.system_prompt):
        run.system_prompt = f"{run.system_prompt}\n\n{_soul_block}"
    return None


def _append_active_soul_tier(run: _KanbanRun, soul_mode: str) -> None:
    """W3-C/M2: der signierte soul_mode wird produktiv konsumiert, statt
    nur als tote System-Nachricht in state.db zu landen.
    """
    try:
        from archon.core.delegation import active_soul_tier_text, soul_tier_already_injected

        if soul_tier_already_injected(run.system_prompt):
            # D15-H1/D08-M8: der kanonische Konsument hat den effektiven
            # Tier bereits injiziert — kein doppelter SOUL-Block.
            logger.debug(
                "[KanbanWorker] SOUL-Tier fuer %s bereits im System-Prompt.", run.assignee
            )
            return
        _soul_text = active_soul_tier_text(run.assignee, soul_mode)
        if _soul_text:
            run.system_prompt += (
                f"\n\n[AKTIVER_SOUL_TIER: {soul_mode.upper()}]\n{_soul_text}\n"
                "[/AKTIVER_SOUL_TIER]"
            )
        elif soul_mode in ("pro", "full"):
            logger.error(
                "[KanbanWorker] SOUL-Tier '%s' fuer %s nicht gefunden — kompakter Fallback sichtbar.",
                soul_mode, run.assignee,
            )
    except Exception as _soul_exc:
        logger.error("[KanbanWorker] SOUL-Tier nicht konsumierbar: %s", _soul_exc)


def _apply_delegation_payload(run: _KanbanRun) -> None:
    """Haengt die signierte Delegation strukturiert an den System-Prompt."""
    task_id, _delegation_model = run.task_id, run.task.get("_delegation_payload_model")
    if _delegation_model is None:
        return
    structured = {
        k: v for k, v in _delegation_model.model_dump().items()
        if k in _DELEGATION_CHILD_FIELDS
    }
    structured.setdefault("task_id", task_id)
    try:
        from backend.trace_context import current_trace_id

        _active_trace = str(current_trace_id() or "")
    except Exception:
        _active_trace = ""
    # M6/D11: keine erfundenen Korrelations-IDs. Ein fehlender Trace
    # bleibt leer; `task_id` wird als eigenes, klar benanntes Feld
    # weitergegeben (kein `task:`-Pseudo-Trace, kein `trace:`-Pseudo-Corr).
    structured.setdefault("trace_id", _active_trace)
    structured.setdefault("correlation_id", "")
    structured.setdefault("task_id", task_id)
    run.reasoning_level = str(_delegation_model.reasoning_level or "medium")
    run.system_prompt = (
        f"{run.system_prompt}\n\n[STRUKTURIERTE_DELEGATION_JSON]\n"
        + json.dumps(structured, sort_keys=True, ensure_ascii=False)
        + "\n[/STRUKTURIERTE_DELEGATION_JSON]"
    )
    _append_active_soul_tier(run, str(structured.get("soul_mode") or "compact"))


async def _fenced_dispatch(
    run: _KanbanRun, prompt: str, *, cancel_suffix: str = "", **extra: Any
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Der einzige Weg zum kostenpflichtigen Modellaufruf dieser Aufgabe.

    Vor JEDEM Aufruf: Abbruch pruefen, Lease bestaetigen, Handoff-Gate. Liefert
    ``(antwort, None)`` oder ``({}, ergebnis)``, wenn die Aufgabe hier endet.
    """
    import core_dispatcher

    task_id, token = run.task_id, run.cancel_token
    if token is not None:
        token.check()
    if run.lease_token:
        from backend.deadlock_supervisor import deadlock_supervisor as _fence

        if not await asyncio.to_thread(_fence.heartbeat, task_id, run.lease_token):
            if token is not None:
                token.cancel("lease_lost")
            raise asyncio.CancelledError("lease_lost")
    if not await _handoff_gate_ok(run):
        return {}, {"blocked": "handoff_not_accepted", "task_id": task_id}
    res = await core_dispatcher.dispatch_to_omniroute_or_container(
        agent_id=run.assignee,
        agent_name=run.agent_name,
        prompt=prompt,
        role=run.role,
        system_prompt=run.system_prompt,
        model=run.model,
        provider=run.provider,
        reasoning_level=run.reasoning_level,
        task_id=task_id,
        **extra,
    )
    # V04/DAG-Cancel: ein vom DAG/Dispatcher quittierter Cancel ist ein
    # Terminalzustand — nicht als `error`/`blocked` fehlinterpretieren.
    if str(res.get("status") or "").lower() == "cancelled" or bool(res.get("cancelled")):
        await asyncio.to_thread(
            kanban_task_store._persist_kanban_result_sync, task_id, mode="cancelled",
            reply=f"Aufgabe durch DAG-/Dispatch-Cancel abgebrochen{cancel_suffix}",
        )
        return {}, {"cancelled": True, "task_id": task_id}
    return res, None


async def _work_on_task(run: _KanbanRun) -> Any:
    """Dispatch, Pruefung mit hoechstens einem Nachversuch, Ergebnis speichern."""
    task_prompt = await kanban_admission._build_task_prompt(run)
    res, ended = await _fenced_dispatch(run, task_prompt)
    if ended is not None:
        return ended
    raw_reply = (res.get("content") or "").strip()
    token_used = _tokens_used(res)
    limits = _proof_limits(run)
    verdict = await kanban_outcome._verify_reply(run, raw_reply, limits, token_used)
    if verdict["status"] == "retry":
        res, ended = await _fenced_dispatch(
            run,
            f"{task_prompt}\n\n[VERIFIER RETRY]: {verdict['reason']}",
            cancel_suffix=" (Retry)",
            trajectory_reason="retry:verifier",
        )
        if ended is not None:
            return ended
        raw_reply = (res.get("content") or "").strip()
        token_used += _tokens_used(res)
        verdict = await kanban_outcome._verify_reply(run, raw_reply, limits, token_used, retries=1)

    proof_facts = await _record_proof_facts(run, res)
    verdict = await _apply_verifier_fact(run, verdict, proof_facts)
    target_status, reply = await _persist_task_outcome(
        run, res, raw_reply, verdict, proof_facts, limits[0]
    )
    await _write_obsidian_result(run, target_status, reply)
    _broadcast_task_status(run, target_status, ticker=True)
    return None


async def _execute_kanban_task_inner(task_id: str, *, lease_token: str = "") -> Any:
    """Fuehrt eine Kanban-Aufgabe autonom ueber core_dispatcher aus (alter dag_scheduler entfernt)."""
    import core_dispatcher

    deps = kanban_task_store._resolve_deps()
    cancel_token = await _open_cancel_token(task_id)
    t_dict, ended = await _admit_task(task_id)
    if t_dict is None:
        return ended

    profiles = await asyncio.to_thread(deps.load_profiles_map)
    assignee = await _resolve_assignee(task_id, t_dict, profiles)
    if assignee is None:
        return {"blocked": "UNKNOWN_AGENT_ID", "task_id": task_id}

    prof = profiles.get(assignee, {})
    title = t_dict.get("title") or "Aufgabe"
    run = _KanbanRun(
        task_id=task_id, lease_token=lease_token, task=t_dict, deps=deps, cancel_token=cancel_token,
        assignee=assignee, profile=prof, title=title, body=t_dict.get("body") or title,
        agent_name=prof.get("name") or assignee,
    )
    _resolve_task_model(run)
    run.role = core_dispatcher._dispatch_role_from_profile(prof)
    run.system_prompt = (
        prof.get("prompt")
        or prof.get("system_prompt")
        or f"Du bist {run.agent_name} in Archon OS. Bearbeite die Aufgabe präzise, lösungsorientiert und strukturiert."
    )
    ended = await _inject_soul_tier(run)
    if ended is not None:
        return ended
    _apply_delegation_payload(run)
    await _apply_task_settings(run)

    try:
        _register_for_shutdown(run)
        return await _work_on_task(run)
    except asyncio.CancelledError:
        try:
            await asyncio.to_thread(
                kanban_task_store._persist_kanban_result_sync,
                task_id,
                mode="cancelled",
                reply="Aufgabe abgebrochen (Cancel oder Lease-Verlust)",
            )
        except Exception as exc:
            await asyncio.to_thread(_cancel_persist_failed, task_id, exc)
        raise
    except Exception as ex:
        print(f"[OperationsAPI] Execution failed for {task_id}: {ex}", file=sys.stderr)
        await asyncio.to_thread(
            kanban_task_store._persist_kanban_result_sync,
            task_id,
            mode="error",
            title=title,
            assignee=assignee,
            reply=f"Fehler bei Ausführung: {ex}",
        )
        _broadcast_task_status(run, "blocked", ticker=False)
    finally:
        try:
            from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator

            graceful_shutdown_coordinator.unregister_task(task_id)
        except Exception as exc:
            print(
                f"[OperationsAPI] Fallback _execute_kanban_task_async: Exception im Fehler-/Fallback-Pfad: {exc}",
                file=sys.stderr,
            )
    return None


async def _cross_model_verify_task_result(
    *,
    task_id: str,
    result_text: str,
    primary_model: str,
    diff_text: str = "",
    system_prompt: str = "",
) -> Dict[str, Any]:
    """D14/MED: echter Cross-Modell-Call im regulaeren Abschluss-Gate."""
    from backend.kanban_verifier import cross_model_verify_card

    min_chars = 200
    try:
        min_chars = int(os.environ.get("ARCHON_CROSS_MODEL_VERIFY_MIN_CHARS", "200"))
    except (TypeError, ValueError):
        pass
    # N14-F08/N13-F03: der alte Kurzschluss lieferte bei <min_chars und
    # leerem Diff `passed=True, model_call=False, skipped=True` — der
    # Konsument setzte daraufhin `done` ohne jeden Verifikationsbeleg.
    # Kurze Resultate sind gerade der riskante Fall: immer Precheck + echten
    # Verifier-Call (fail-closed), kein Fail-Open-Default über die Env.
    short_result = (
        len(str(result_text or "").strip()) < min_chars
        and not str(diff_text or "").strip()
    )
    short_note = "Kurzergebnis ohne Diff; " if short_result else ""

    precheck = cross_model_verify_card(task_id, primary_model, diff_text)
    if not precheck.get("passed"):
        return {
            "passed": False,
            "requires_hitl": True,
            "block_kind": precheck.get("block_kind") or "cross_model_precheck_hitl",
            "reason": precheck.get("reason") or "Cross-Model-Precheck fehlgeschlagen.",
            "verifier_model": precheck.get("verifier_model"),
            "model_call": False,
        }

    verifier_model = str(precheck.get("verifier_model") or "").strip()
    if not verifier_model or verifier_model == str(primary_model or "").strip():
        return {
            "passed": False,
            "requires_hitl": True,
            "block_kind": "cross_model_unavailable_hitl",
            "reason": "Kein unabhaengiges Verifier-Modell bestimmbar (fail-closed).",
            "verifier_model": verifier_model,
            "model_call": False,
        }

    prompt = (
        "Du bist der UNABHAENGIGE Cross-Modell-Verifier einer anderen Modellfamilie. "
        "Pruefe das folgende Arbeitsergebnis auf unbelegte Behauptungen, logische "
        "Brueche und fehlende Nachweise. Antworte AUSSCHLIESSLICH als JSON: "
        '{"passed": true|false, "reason": "..."}. Bei Zweifeln passed=false.\n\n'
        f"ERGEBNIS ZUR PRUEFUNG:\n{(result_text or '')[:12000]}"
    )
    try:
        import core_dispatcher

        verifier_system = (
            str(system_prompt or "").strip()
            + "\n\n[ROLLENWECHSEL] Du bist jetzt der UNABHAENGIGE Cross-Modell-Verifier "
            'einer anderen Modellfamilie. Antworte ausschliesslich mit reinem JSON '
            '{"passed": bool, "reason": str}.'
        )
        res = await core_dispatcher.dispatch_to_omniroute_or_container(
            agent_id="qa_test_engineer",
            agent_name="Cross-Model Verifier",
            prompt=prompt,
            role="Independent QA verifier (different model family)",
            system_prompt=verifier_system,
            model=verifier_model,
            task_id=task_id,
            trajectory_reason="tool:cross_model_verify",
        )
        content = str(res.get("content") or "").strip()
        # N14-F06: nur ein valides JSON-Objekt mit bool `passed` und
        # nichtleerer Begründung gilt. Freitext-Marker wie FREIGABE/PASS
        # sind kein Verifier-Urteil und duerfen nie eine Finalisierung
        # ohne Decide-Chokepoint erlauben (fail-closed).
        parsed: Dict[str, Any] = {}
        match = re.search(r"\{.*\}", content, re.DOTALL)
        if match:
            try:
                candidate = json.loads(match.group(0))
            except (TypeError, ValueError):
                candidate = None
            if isinstance(candidate, dict):
                parsed = candidate
        passed = (
            parsed.get("passed") is True
            and isinstance(parsed.get("reason"), str)
            and bool(str(parsed.get("reason") or "").strip())
        )
        return {
            "passed": passed,
            "requires_hitl": not passed,
            "block_kind": None if passed else "cross_model_verification_failed_hitl",
            "reason": (short_note + str(parsed.get("reason") or "Keine Begruendung geliefert."))[:1000],
            "verifier_model": verifier_model,
            "model_call": True,
        }
    except Exception as exc:
        logger.error("[CrossModel] Verifier-Dispatch fehlgeschlagen (fail-closed): %s", exc)
        return {
            "passed": False,
            "requires_hitl": True,
            "block_kind": "cross_model_verification_failed_hitl",
            "reason": f"Cross-Modell-Verifikation nicht abschliessbar: {exc}"[:1000],
            "verifier_model": verifier_model,
            "model_call": True,
        }
