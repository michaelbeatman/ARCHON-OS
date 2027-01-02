"""Ein Chat-Zug: Modellantwort streamen, delegieren, Kosten buchen."""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from fastapi import HTTPException

from archon.core.delegation import _execute_delegation, _parse_delegation_blocks
from archon.core.runtime import logger
from archon.routers import _chat_store
from archon.routers._chat_prompt import _effective_prompt_span_info
from archon.routers._chat_sse import _compaction_frame, _sse_event_payload
from archon.routers.llm_providers import get_llm_prices


def _m67_tenant_id() -> str:
    """Mandant ausschließlich aus dem Request-Kontext — niemals aus dem Body."""
    try:
        from backend.tenant_context import tenant_context

        tid = str(tenant_context.get_active_tenant_id() or "").strip()
        if not tid:
            raise RuntimeError("tenant_context ohne Mandant")
        return tid
    except Exception as exc:
        logger.error("[M67] Mandantenkontext nicht verfuegbar: %s", exc)
        raise HTTPException(status_code=503, detail="tenant_context_unavailable") from exc


def _m67_stream_host_state(session_id: str) -> Optional[Dict[str, Any]]:
    """Kompakter Host-State-Schatten für den SSE-Stream (rein additiv)."""
    try:
        from backend.host_state_store import HostStateStore
        from backend.prompt_compressor import format_host_state_marker

        state = HostStateStore().load(session_id, _m67_tenant_id())
        if state is None:
            return None
        # Nur Status-Metadaten in den Stream — kein Zustandsinhalt/keine Ziele.
        return {
            'type': 'host_state',
            "marker": format_host_state_marker(state),
            "version": state.version,
            "status": state.status,
        }
    except Exception as exc:
        logger.debug("[M67] Host-State-Schatten nicht verfuegbar: %s", exc)
        return None

_PRICE_LOOKUP_WARNED = {"done": False}


def _warn_price_lookup_once(exc: Exception) -> None:
    """Einmal laut meckern, wenn die Preisliste nicht kommt — nicht bei jedem Token."""
    if _PRICE_LOOKUP_WARNED["done"]:
        return
    _PRICE_LOOKUP_WARNED["done"] = True
    logger.warning(f"[Pricing] Preisliste nicht abrufbar — Kostenanzeige bleibt 0: {exc}")


def _cost_display_for_tokens(
    price_result: Any, model: str, prompt_tokens: int, completion_tokens: int
) -> tuple[str, bool]:
    """D12-MED: keine erfundenen Fallbackpreise, keine Token-Floors.

    Nur eine intakte Preis-SSOT (``status=ok``) mit echtem Modell-Eintrag
    erzeugt eine verifizierte Kostenangabe.
    """
    if not isinstance(price_result, dict) or str(price_result.get("status") or "") != "ok":
        return "unverifiziert", False
    prices = price_result.get("prices")
    if not isinstance(prices, dict):
        return "unverifiziert", False
    entry = prices.get(str(model or "")) or {}
    if not isinstance(entry, dict):
        return "unverifiziert", False
    try:
        p_rate = float(entry.get("prompt_1m") or 0.0)
        c_rate = float(entry.get("completion_1m") or 0.0)
    except (TypeError, ValueError):
        return "unverifiziert", False
    if p_rate <= 0.0 and c_rate <= 0.0:
        return "unverifiziert", False
    total = (
        max(0, int(prompt_tokens or 0)) / 1_000_000 * p_rate
        + max(0, int(completion_tokens or 0)) / 1_000_000 * c_rate
    )
    if total <= 0.0:
        return "unverifiziert", False
    return f"{total:.5f}", True


def _sync_subagents_count_from_store(mission_task_id: Optional[str]) -> Optional[int]:
    """D01/MED: `subagents_count` aus der echten Anzahl erzeugter Subtasks ableiten.

    Der Fan-Out selbst liegt in `archon/core/delegation.py` (anderer Owner).
    Dieser Chokepoint liest danach den persistierten Task und ersetzt die
    Prognose durch die tatsaechliche Anzahl — ohne Subtasks bleibt der Wert
    verifiziert 0 statt einer erfundenen Zahl.
    """
    if not mission_task_id:
        return None
    try:
        from archon.core.mission_control import mc_get_task_sqlite, mc_update_task_sqlite

        task = mc_get_task_sqlite(mission_task_id)
        if not task:
            return None
        child_ids = task.get("subtask_ids") or []
        actual = len(child_ids) if isinstance(child_ids, (list, tuple)) else 0
        mc_update_task_sqlite(
            mission_task_id,
            {
                "subagents_count": actual,
                "subagents_count_source": "actual",
                "subagents_count_estimated": False,
            },
        )
        return actual
    except Exception as exc:
        logger.warning(f"[Chat] subagents_count konnte nicht verifiziert werden: {exc}")
        return None


@dataclass
class _ChatTurn:
    """Zustand eines Direkt-Dialog-Turns vom Kontextaufbau bis zum ``done``-Event."""

    session_id: str
    agent_id: str
    user_msg: str
    prof: Dict[str, Any]
    provider: str
    model: str
    reasoning_level: str
    all_keys: Dict[str, str]
    payload_messages: List[Dict[str, Any]]
    auto_compaction: Optional[Dict[str, Any]] = None
    loaded_skills: List[str] = field(default_factory=list)
    skill_notice: Optional[str] = None
    mission_task_id: Optional[str] = None
    full_text: str = ""
    # Nur echte Provider-Chunks zaehlen als Antwort. System-Hinweise
    # (Skill-Pills) duerfen eine leere LLM-Antwort nicht ueberdecken.
    answer_text: str = ""
    prompt_tokens: int = 0
    completion_tokens: int = 0
    provider_failed: bool = False
    trace_id: str = ""
    trace_status: str = "OK"
    started: float = 0.0

    def frame(self, payload: Dict[str, Any]) -> str:
        """SSE-Frame, der die Trace-ID des Turns trägt, sobald es eine gibt."""
        return "data: " + json.dumps(_sse_event_payload(payload, self.trace_id), ensure_ascii=False) + "\n\n"


async def _begin_llm_trace(turn: _ChatTurn) -> None:
    """B8: übernimmt den Trace-Kontext des Ingress und registriert die Trace-Zeile.

    Es wird keine synthetische ID erzeugt, solange der Middleware-Ingress eine
    geliefert hat. ``_finish_llm_trace`` schreibt genau EINEN llm-Span.
    """
    from backend import trace_context as _stream_tctx
    from backend.otel_tracer import tracer as _stream_tracer

    turn.trace_id = str(_stream_tctx.current_trace_id() or "")
    if not turn.trace_id:
        try:
            turn.trace_id, _ = _stream_tctx.ensure_trace()
        except Exception as _trace_exc:
            logger.debug("[Chat Stream] Kein Trace-Kontext fuer LLM-Span: %s", _trace_exc)
            turn.trace_id = ""
    turn.started = time.perf_counter()
    if turn.trace_id:
        # Idempotente Trace-Zeile (INSERT OR IGNORE): der Ingress hat sie
        # meist schon angelegt; ohne sie waere end_trace() wirkungslos.
        try:
            await asyncio.to_thread(
                _stream_tracer.start_trace,
                name=f"llm.stream.{turn.agent_id}",
                task_id=turn.mission_task_id or turn.session_id,
                agent_id=turn.agent_id,
                trace_id=turn.trace_id,
            )
        except Exception as _trace_start_exc:
            logger.debug("[Chat Stream] Trace nicht registriert: %s", _trace_start_exc)


async def _finish_llm_trace(turn: _ChatTurn) -> None:
    """Schreibt den llm-Span und schließt den Trace genau einmal."""
    from backend.otel_tracer import tracer as _stream_tracer
    from core_dispatcher import _prompt_span_attributes

    if turn.provider_failed:
        turn.trace_status = "ERROR"
    if not turn.trace_id:
        return
    _stream_attrs: Dict[str, Any] = {
        "provider": str(turn.provider or ""),
        "stream": True,
        "session_id": str(turn.session_id or ""),
        **_prompt_span_attributes(
            _effective_prompt_span_info(turn.agent_id, turn.mission_task_id or turn.session_id)
        ),
    }
    if turn.mission_task_id:
        _stream_attrs["task_id"] = str(turn.mission_task_id)
    try:
        await asyncio.to_thread(
            _stream_tracer.record_span,
            turn.trace_id,
            name=f"llm.stream.{turn.agent_id}",
            span_type="llm",
            agent_id=turn.agent_id,
            model=turn.model,
            input_tokens=turn.prompt_tokens,
            output_tokens=turn.completion_tokens,
            duration_ms=round((time.perf_counter() - turn.started) * 1000.0, 2),
            status=turn.trace_status,
            attributes=_stream_attrs,
        )
        await asyncio.to_thread(_stream_tracer.end_trace, turn.trace_id, turn.trace_status)
    except Exception as _span_exc:
        logger.error("[Chat Stream] LLM-Span nicht geschrieben: %s", _span_exc)


async def _stream_provider_answer(turn: _ChatTurn):
    """Reicht die Modellantwort als SSE weiter und markiert Provider-Fehler am Turn.

    F-05: Eine Fehlermeldung ist keine Antwort. ``turn.provider_failed`` sorgt
    dafür, dass sie weder gespeichert noch gebucht noch mit ``done`` quittiert wird.
    """
    from backend import trace_context as _stream_tctx
    from backend.agent_router import router_instance

    await _begin_llm_trace(turn)
    _stream_span_cm = (
        _stream_tctx.child_span(_record_hop=False)
        if turn.trace_id
        else contextlib.nullcontext()
    )
    provider = turn.provider
    mission_task_id = turn.mission_task_id
    try:
        with _stream_span_cm:
            async for chunk in router_instance.stream_chat_completion(
                messages=turn.payload_messages,
                provider=provider,
                model=turn.model,
                api_keys=turn.all_keys,
                reasoning_level=turn.reasoning_level,
                agent_id=turn.agent_id,
                role=str((turn.prof or {}).get("name") or ""),
                # D13/HIGH: im Missionsmodus die echte Ticket-ID durchreichen,
                # damit reserve_tokens() gegen dieselbe Trajectory (und damit
                # dasselbe `max_tokens`) bucht wie das Task-Anlegen.
                # Direct-Chat: KEINE session_id als task_id — dafuer gibt es
                # nie eine task_budget_allocations-Zeile (fail-closed ->
                # TASK_BUDGET_NOT_REGISTERED). Ohne Task-ID greift nur das
                # dokumentierte Rollen-Tagesbudget (kein hartes Ticket-Cap).
                task_id=mission_task_id or "",
                # Direct-Chat: stabile Budget-ID oben, aber eine frische
                # Trajectory pro Turn — sonst teilen sich alle Direct-Chats
                # dieselbe 3-Hop-Trajectory und sperren sich gegenseitig.
                trajectory_key=mission_task_id or f"chat-{uuid.uuid4().hex}",
            ):
                if chunk.startswith("ERROR: "):
                    turn.provider_failed = True
                    yield turn.frame({"type": "error", "error": chunk[7:]})
                    turn.full_text += chunk[7:]
                else:
                    turn.full_text += chunk
                    turn.answer_text += chunk
                    turn.completion_tokens += 1
                    yield turn.frame({"type": "delta", "delta": chunk})

        if not turn.provider_failed and not turn.answer_text.strip():
            # BLOCKER (D12/S-12.1): HTTP 200 ohne SSE-Nutzlast ist ein
            # Provider-Fehler. Kein erfundener Text, kein `done`, keine
            # DB-Speicherung, kein Transparenztag, keine Usage-Buchung.
            turn.provider_failed = True
            err_msg = f"Leere Antwort von {provider.capitalize()} (HTTP 200 ohne SSE-Nutzlast)."
            logger.error(f"[Chat Stream] {err_msg}")
            yield "data: " + json.dumps(_sse_event_payload({'type': 'error', 'error': err_msg}), ensure_ascii=False) + "\n\n"

    except Exception as exc:
        turn.provider_failed = True
        turn.trace_status = "ERROR"
        err_msg = f"Verbindungsfehler zu {provider.capitalize()}: {str(exc)}"
        logger.error(f"[Chat Stream] {err_msg}")
        # Die Fehlermeldung gehoert in den Fehlerkanal, nicht in die
        # Antwort (sonst wird sie als Antwort gespeichert/gebucht).
        yield "data: " + json.dumps(_sse_event_payload({'type': 'error', 'error': err_msg}), ensure_ascii=False) + "\n\n"
    finally:
        await _finish_llm_trace(turn)


def _append_legacy_hermes_calls(text: str, payloads: List[Dict[str, Any]]) -> None:
    """Übernimmt ``hermes -p … chat … -q "…"``-Aufrufe, die kein Delegations-Block sind."""
    seen_hashes = {
        f"{str(p.get('ziel_agent') or '')}:{str(p.get('auftrag') or '')[:40]}"
        for p in payloads
    }
    for m in re.finditer(r'hermes\s+-p\s+([a-zA-Z0-9_-]+)\s+chat\s+.*?-q\s+["\'](.*?)["\']', text, re.DOTALL):
        mm = re.search(r'-m\s+([a-zA-Z0-9_/.:-]+)', m.group(0))
        legacy = {
            "ziel_agent": m.group(1),
            "auftrag": m.group(2),
            "modell": mm.group(1) if mm else "",
            "prioritaet": "normal"
        }
        h = f"{legacy['ziel_agent']}:{legacy['auftrag'][:40]}"
        if h in seen_hashes:
            continue
        seen_hashes.add(h)
        payloads.append(legacy)


async def _block_fanout_overflow(
    turn: _ChatTurn, omitted: List[Dict[str, Any]], cap: int,
    invalid_blocks: Any, delegation_receipts: List[str],
) -> None:
    """D13: Aufträge über dem Cap werden quittiert, auditiert und NICHT ausgeführt."""
    from archon.core.delegation import DelegationReceipt
    from backend.trajectory_budget import _audit, normalize_trajectory_id

    session_id, mission_task_id = turn.session_id, turn.mission_task_id
    _fanout_tid = normalize_trajectory_id(None, root_ticket_id=session_id)
    for _op in omitted:
        _ziel = str(_op.get("ziel_agent") or "?")
        receipt = DelegationReceipt(
            f"❌ DELEGATION BLOCKIERT — Grund: FANOUT_CAP (max {cap} pro Antwort) | "
            f"Ziel: {_ziel} | Der Auftrag wurde NICHT ausgeführt. HITL/escalate required.",
            status="blocked", reason="FANOUT_CAP", block_kind="fanout_cap",
            failure_reason="FANOUT_CAP", trajectory_id=_fanout_tid,
        )
        delegation_receipts.append(receipt)
        invalid_blocks.append({
            "raw": "", "error": "FANOUT_CAP", "blocked": True,
            "cap": cap, "ziel_agent": _ziel,
            "reason": f"MAX_DELEGATIONS_PER_RESPONSE={cap} überschritten",
        })
        try:
            _audit(_fanout_tid, f"FANOUT_CAP: {_ziel} blockiert (cap={cap})", mission_task_id or session_id)
        except Exception as _audit_exc:
            logger.error(
                "[Chat] FANOUT_CAP-Audit nicht geschrieben (Ziel=%s): %s",
                _ziel, _audit_exc,
            )
            receipt.failure_reason = "FANOUT_CAP (audit_failed)"
            if os.environ.get("ARCHON_AUDIT_STRICT", "").strip().lower() in ("1", "true", "yes"):
                raise RuntimeError("FANOUT_CAP audit_write_failed") from _audit_exc
    if mission_task_id:
        try:
            from archon.core.mission_control import mc_update_task_sqlite
            await asyncio.to_thread(
                mc_update_task_sqlite, mission_task_id,
                {"status": "blocked", "block_kind": "fanout_cap",
                 "failure_reason": "FANOUT_CAP"},
            )
        except Exception as _mc_exc:
            logger.debug("[Chat] FANOUT_CAP-Task-Meta nicht persistiert: %s", _mc_exc)
    try:
        invalid_blocks.fanout_cap = cap
        invalid_blocks.fanout_blocked = True
        invalid_blocks.omitted_count = len(omitted)
    except Exception:
        pass


async def _run_delegations(turn: _ChatTurn, delegation_receipts: List[str]) -> None:
    """Führt die Delegationen der Antwort aus und sammelt ihre Quittungen.

    Die Liste wird übergeben, damit bereits erteilte Quittungen auch dann
    erhalten bleiben, wenn ein späterer Schritt scheitert.
    """
    try:
        from backend.trajectory_budget import DEFAULT_MAX_DELEGATIONS_PER_RESPONSE

        cap = DEFAULT_MAX_DELEGATIONS_PER_RESPONSE
        payloads, invalid_blocks = _parse_delegation_blocks(
            turn.full_text, fanout_cap=max(cap, len(turn.full_text) // 8 + 1), session_id=str(turn.session_id or "")
        )
        _append_legacy_hermes_calls(turn.full_text, payloads)
        if len(payloads) > cap:
            omitted = payloads[cap:]
            payloads = payloads[:cap]
            await _block_fanout_overflow(turn, omitted, cap, invalid_blocks, delegation_receipts)
        for payload in payloads:
            try:
                delegation_receipts.append(_execute_delegation(turn.agent_id, payload, turn.provider, turn.all_keys, origin_session_id=turn.session_id))
            except Exception as de:
                delegation_receipts.append(f"⚠️ DELEGATION-FEHLER — Intern: {de}")
        for bad in invalid_blocks:
            if str(bad.get("error") or "") == "FANOUT_CAP":
                continue
            delegation_receipts.append(
                f"⚠️ DELEGATION-FEHLER — Ungültiger Delegations-Block ({bad['error']}). "
                f"Der Auftrag wurde NICHT ausgeführt. Block: {bad['raw'][:120]}"
            )
    except Exception as e:
        logger.error(f"Delegation Engine Fehler: {e}")
        delegation_receipts.append(f"⚠️ DELEGATION-FEHLER — Engine: {e}")


async def _price_turn(turn: _ChatTurn) -> tuple[str, float]:
    """Liefert den Transparenz-Zusatz der Antwort und die buchbaren Kosten."""
    try:
        p_res = await asyncio.to_thread(get_llm_prices)
    except Exception as price_err:
        p_res = {"status": "error", "message": str(price_err)}
        _warn_price_lookup_once(price_err)
    cost_str, cost_ok = _cost_display_for_tokens(
        p_res, str(turn.model or ""), turn.prompt_tokens, turn.completion_tokens
    )
    tier = "High" if turn.provider == "openrouter" else "Low"
    cost_display = f"{cost_str}$" if cost_ok else "unverifiziert"
    transparency_tag = f"\n\n*- 🧠 Antwort generiert von `@{turn.agent_id}` via `{turn.model}` | Tier: `{tier}` | Est. Cost: `{cost_display}`*"
    try:
        return transparency_tag, float(cost_str)
    except (ValueError, TypeError):
        return transparency_tag, 0.0


async def _book_turn(turn: _ChatTurn, total_cost_val: float) -> None:
    """Bucht die Nutzung und schreibt den Personalakten-Meilenstein."""
    await asyncio.to_thread(
        _chat_store._record_session_model_usage, turn.session_id, turn.model, turn.prompt_tokens, turn.completion_tokens, total_cost_val
    )
    try:
        from archon.routers.hr import maybe_record_personalakte_milestone
        await asyncio.to_thread(
            maybe_record_personalakte_milestone,
            turn.agent_id,
            turn.user_msg,
            turn.full_text,
            str(turn.session_id),
        )
    except Exception as pa_err:
        logger.debug("[Personalakte] Chat-Log uebersprungen: %s", pa_err)


async def _chat_event_stream(turn: _ChatTurn):
    """Direkt-Dialog als SSE: Hinweise, Modellantwort, Delegationen, Abschluss."""
    session_id = turn.session_id
    if turn.auto_compaction:
        yield turn.frame(_compaction_frame(turn.auto_compaction))

    # M67 (additiv): kompakter Host-State im selben Stream. Der M99-Marker
    # oben bleibt unverändert und wird weiterhin zuerst gesendet.
    try:
        _m67_event = await asyncio.to_thread(_m67_stream_host_state, session_id)
        if _m67_event:
            yield turn.frame(_m67_event)
    except Exception as m67_exc:
        logger.debug("[M67] Host-State-Schatten im Stream uebersprungen: %s", m67_exc)

    # Direkte System-Antwort bei Management-Befehlen (/skill list, /skill clear)
    if turn.skill_notice:
        yield turn.frame({'type': 'delta', 'delta': turn.skill_notice})
        turn.full_text = turn.skill_notice
        _chat_store._save_message_to_db(session_id, "assistant", turn.full_text)
        yield turn.frame({'type': 'done', 'session_id': session_id})
        return

    # Falls in diesem Turn ein neuer Skill geladen wurde, visuelle Bestätigung im Stream ausgeben
    if turn.loaded_skills:
        skill_pills = ", ".join([f"`{s}`" for s in turn.loaded_skills])
        pill_text = f"⚙️ *[System: Skill(s) erfolgreich in den Arbeitsspeicher geladen: {skill_pills}]*\n\n"
        turn.full_text += pill_text
        yield turn.frame({'type': 'delta', 'delta': pill_text})

    # aclosing: Bricht der Client ab, schließt der Span noch in diesem Kontext.
    async with contextlib.aclosing(_stream_provider_answer(turn)) as answer:
        async for frame in answer:
            yield frame

    if turn.provider_failed:
        # Harte Eskalation: der Stream endet mit `error`. Es gibt keine
        # Antwort zu delegieren, zu speichern, zu bezahlen oder zu
        # quittieren — insbesondere kein `done`-Event.
        return
    transparency_tag, total_cost_val = await _price_turn(turn)
    delegation_receipts: List[str] = []
    await _run_delegations(turn, delegation_receipts)
    synced_subagents: Optional[int] = None
    if turn.mission_task_id:
        synced_subagents = await asyncio.to_thread(_sync_subagents_count_from_store, turn.mission_task_id)
    if turn.full_text:
        from plugins.arcx.ceo_cadre_governance_bridge import append_cadre_receipt as _acr
        await asyncio.to_thread(_acr, delegation_receipts, turn.full_text, turn.agent_id)
        from backend.arcx_chat_runs import receipt_for as _harness_receipt
        if _started := await asyncio.to_thread(_harness_receipt, turn.answer_text, turn.agent_id, session_id=session_id):
            delegation_receipts.append(_started)
    if delegation_receipts:
        receipt_text = "\n\n" + "\n".join(delegation_receipts)
        yield turn.frame({"type": "delta", "delta": receipt_text})
        turn.full_text += receipt_text
    yield turn.frame({"type": "delta", "delta": transparency_tag})
    turn.full_text += transparency_tag
    await asyncio.to_thread(
        _chat_store._save_message_to_db, session_id, "assistant", turn.full_text, turn.completion_tokens
    )
    await _book_turn(turn, total_cost_val)
    done_payload: Dict[str, Any] = {"type": "done", "session_id": session_id, "tokens": turn.completion_tokens}
    if synced_subagents is not None:
        done_payload["subagents_count"] = synced_subagents

    yield turn.frame(done_payload)
