# -*- coding: utf-8 -*-
"""Trading Desk adapter for the Boardroom router — NO routes, NO decorators.

Thin router-layer shim between ``archon/routers/boardroom.py`` and the leaf
modules ``backend.trading_desk`` / ``backend.trading_desk_ticket``:

- maps ``TradingDeskRequestError`` -> HTTP 422 and ``TradingDeskProfileError``
  -> HTTP 422 (a non-resolvable role id is an explicit error — never a silent
  profile fallback),
- seats the fixed roster (validation happens before any LLM call),
- builds the ``desk`` block of the ``start`` frame and the ``desk_ticket`` of
  the ``done`` frame / the ``/run`` result,
- returns the extra history keys (stream, ``/run``, cancelled archive).

Without ``req.desk`` every function is the identity: unchanged arguments,
``{}`` or the request's own ``task``. A desk-less request behaves exactly as
before. This module must not import ``archon.routers.boardroom`` (that module
imports this one).
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Optional, Tuple

from fastapi import HTTPException

from backend.trading_desk import (
    DESK_PRESET,
    TradingDeskContext,
    TradingDeskProfileError,
    TradingDeskRequestError,
    apply_desk_mandates,
    compose_task,
    desk_history_block,
    desk_slot_payloads,
    desk_start_block,
    skeptic_agent_id,
    validate_desk_request,
)
from backend.trading_desk_ticket import (
    SkepticLedger,
    TradeTicket,
    build_ticket,
    ledger_from_events,
    synthesis_from_events,
)

__all__ = [
    "TradingDeskContext",
    "DeskStreamAnnotator",
    "desk_finalize",
    "desk_history_fields",
    "desk_prepare",
    "desk_run_fields",
]


def desk_prepare(
    req: Any, load_roles: Optional[Callable[[], List[Dict[str, Any]]]] = None
) -> Any:
    """Validate a desk request and seat the fixed roster (identity without ``desk``)."""
    if getattr(req, "desk", None) is None:
        return req
    try:
        validate_desk_request(req, load_roles() if load_roles is not None else [])
    except TradingDeskRequestError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except TradingDeskProfileError as exc:
        # 500-frei, aber explizit: eine nicht aufloesbare Rollen-ID ist ein
        # Konfigurationsfehler, kein stiller Fallback auf ein Fremdprofil.
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    payload = req.model_dump()
    payload["slots"] = desk_slot_payloads()
    payload["task"] = compose_task(req.task, req.desk)
    prepared = req.model_validate(payload)
    # Der Aufrufer haelt die Original-Instanz: Task + Slots muessen dort
    # ankommen, damit Dispatcher, Vault und Historie den Desk-Task sehen.
    req.task, req.slots = prepared.task, prepared.slots
    return req


def desk_finalize(
    req: Any, chairman_agent: Dict[str, Any], all_debate_agents: List[Dict[str, Any]]
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Apply seat mandate + label to the prepared agents (identity without ``desk``)."""
    return apply_desk_mandates(getattr(req, "desk", None), chairman_agent, all_debate_agents)


def _ticket(
    synthesis: Any, is_final_decision: Any, consensus_status: Any, ledger: SkepticLedger
) -> TradeTicket:
    return build_ticket(
        synthesis=synthesis,
        is_final_decision=is_final_decision,
        consensus_status=consensus_status,
        ledger=ledger,
    )


class DeskStreamAnnotator:
    """Adds ``desk`` to the ``start`` frame and ``desk_ticket`` to the ``done`` frame.

    It sees every frame of the stream, so the veto is read from the skeptic's
    own ``agent_response`` frames and stays sticky across rounds. ``done`` is
    annotated before the router's conflict-analysis cleanup: the ticket is
    parsed from the Lead's synthesis exactly as the model wrote it.
    """

    def __init__(self, req: Any, all_debate_agents: List[Dict[str, Any]]) -> None:
        self._desk: Optional[TradingDeskContext] = getattr(req, "desk", None)
        self._agents = all_debate_agents
        self._skeptic_id = skeptic_agent_id()
        self._ledger = SkepticLedger()

    def __call__(
        self, ev: Dict[str, Any], perspectives: Optional[Dict[str, Any]] = None
    ) -> None:
        if self._desk is None or not isinstance(ev, dict):
            return
        kind = str(ev.get("type") or "")
        if kind == "start":
            ev["desk"] = desk_start_block(self._desk, self._agents)
        elif kind == "agent_response":
            if str(ev.get("agent_id") or "").strip().lower() == self._skeptic_id:
                self._ledger.observe(ev.get("content"))
        elif kind == "done":
            # Der Veto-Ledger ist klebrig ueber alle Runden; die vom Router
            # gesammelten Perspektiven sind der Fallback, falls kein
            # ``agent_response``-Frame des Skeptikers gesehen wurde.
            if perspectives:
                self._ledger.observe(perspectives.get(self._skeptic_id, ""))
            ev["desk_ticket"] = _ticket(
                ev.get("synthesis"),
                ev.get("is_final_decision"),
                ev.get("consensus_verdict") or ev.get("consensus_status"),
                self._ledger,
            ).model_dump()


def desk_run_fields(req: Any, res: Dict[str, Any]) -> Dict[str, Any]:
    """``{"desk_ticket": ...}`` for the ``/run`` result; ``{}`` without ``desk``.

    The ticket comes from the raw ``final_synthesis`` event (before any
    conflict-analysis cleanup); the skeptic is read from ``res["events"]``.
    """
    if getattr(req, "desk", None) is None:
        return {}
    events = res.get("events") or []
    synthesis = synthesis_from_events(events)
    if synthesis is None:
        synthesis = res.get("synthesis")
    return {
        "desk_ticket": _ticket(
            synthesis,
            res.get("is_final_decision"),
            res.get("consensus_verdict") or res.get("consensus_status"),
            ledger_from_events(events, skeptic_agent_id()),
        ).model_dump()
    }


def desk_history_fields(req: Any, source: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Extra history keys of a desk entry (SPEC 5); ``{}`` without ``desk``.

    ``source`` is the frame/result carrying ``desk_ticket``; a cancelled run
    passes ``None`` and is archived without a ticket.
    """
    desk: Optional[TradingDeskContext] = getattr(req, "desk", None)
    if desk is None:
        return {}
    fields: Dict[str, Any] = {"desk_preset": DESK_PRESET, "desk": desk_history_block(desk)}
    ticket = (source or {}).get("desk_ticket")
    if isinstance(ticket, dict):
        fields["desk_ticket"] = ticket
    return fields
