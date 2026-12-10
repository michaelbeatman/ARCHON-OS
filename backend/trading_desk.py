# -*- coding: utf-8 -*-
"""Trading Desk preset for the AI Boardroom: roster, request context, mandates.

Leaf module (stdlib + pydantic only). It never imports ``archon.routers``: the
import-linter contract ``backend-no-router-imports`` is strict and transitive.
The HTTP mapping lives in ``archon/routers/boardroom_desk.py``; this module
raises ``TradingDeskRequestError`` / ``TradingDeskProfileError``.

Paper-only is a SCHEMA property, not a prompt promise. ``TradingDeskContext``
forbids every unknown key, so a request has no way to express an order
(``execute_order``, ``size``, ``leverage``, ``webhook`` ... => 422). Nothing in
this module places orders, exports data or calls a broker.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, NamedTuple, Optional, Tuple

from pydantic import BaseModel, ConfigDict, Field

DESK_PRESET = "trading_desk"
DESK_DATA_SOURCE = "user_context_only"
DESK_DISCLAIMER = "Keine Anlageberatung, keine Orderausführung — nur Paper-Analyse."
DESK_MAX_ROUNDS = 2
DESK_TICKET_KEY = "trade_ticket"
DESK_VETO_MARKER = "DESK_VETO"
DESK_OBJECTION_PREFIX = "EINWAND:"

# "orchestrator" is the router's historical alias of the default chairman.
_ALLOWED_CHAIRMAN = frozenset({"executive_decision_architect", "orchestrator"})

_TICKER_PATTERN = r"^[A-Za-z0-9./:_\-]+$"


class TradingDeskError(Exception):
    """Base class: always an explicit error, never a silent fallback."""


class TradingDeskRequestError(TradingDeskError):
    """The client request conflicts with the desk contract (HTTP 422)."""


class TradingDeskProfileError(TradingDeskError):
    """A roster ``profile_id`` is not registered: server misconfiguration (HTTP 503)."""


class TradingDeskContext(BaseModel):
    """Client-supplied desk context. ``extra="forbid"`` IS the paper-only guard."""

    model_config = ConfigDict(extra="forbid")

    ticker: str = Field(min_length=1, max_length=24, pattern=_TICKER_PATTERN)
    timeframe: Literal["5m", "15m", "1h", "4h", "1d"]
    mode: Literal["paper_analysis", "scenario_stress_test"]
    note: Optional[str] = Field(default=None, max_length=2000)


class DeskSeat(NamedTuple):
    """One fixed desk seat. ``profile_id`` is the lowercase role-SSOT id."""

    seat: str
    label: str
    profile_id: str
    focus: str
    mandate: str
    has_veto: bool = False


# ---------------------------------------------------------------------------
# Mandates (prefixed to each seat's own system prompt: the persona stays)
# ---------------------------------------------------------------------------

_PAPER_RULES = (
    "PAPER-ONLY: reine Analyse — keine Orderausführung, kein echtes Geld, keine Webhooks, "
    "keine Exporte. Empfiehl nie, eine echte Order zu platzieren, und nenne nie echtes Kapital, "
    "echte Konten oder zur Ausführung bestimmte Positionsgrößen oder Hebel. "
    "Alle Kurse, Level, Volumen, Wahrscheinlichkeiten und Kennzahlen sind Schätzungen aus dem "
    "Nutzerkontext (Text/Anhang) — es gibt keine Marktdatenquelle. Kennzeichne Schätzungen als "
    "Schätzungen und gib nie erfundene Quoten, News oder Kurse als Fakten aus."
)

_MARKER_RULE = (
    "Beende jede Debatten-Aussage mit der vom Moderator verlangten Marker-Zeile. Nenne Marker "
    f"(`KONSENS_ERREICHT`, `KEIN KONSENS`, `{DESK_VETO_MARKER}`) ausschließlich in ihrer "
    "vorgesehenen Zeile — nie zur Erwähnung, nie zur Verneinung."
)

_TICKET_INSTRUCTION = (
    "TICKET (Desk Lead): Bittet die Aufgabe dich um eine FINALE Synthese, dann endet diese mit "
    "genau einem fenced ```json-Codeblock, der nichts außer einem Objekt `trade_ticket` enthält "
    "— genau diese 8 Schlüssel: `decision` (GO_PAPER | WATCHLIST | NO_TRADE), `bias` "
    "(long | short | no_trade | null), `entry_zone` ([zahl, zahl] | null), `invalidation` "
    "(zahl | null), `targets` ([zahl, ...]), `rr` (zahl | null), `confidence` (zahl | null), "
    "`risk_score` (zahl | null). Zahlen sind reine JSON-Zahlen (keine Strings, kein NaN). "
    "Setze `null` bzw. `[]`, wo du keine ehrliche Schätzung hast — erfinde keine Zahl. "
    "In einer Konfliktanalyse (kein Konsens) schreibst du KEIN Ticket."
)

_SKEPTIC_PROTOCOL = (
    "Nenne jeden Einwand in einer eigenen Zeile der Form `EINWAND: <Text>`. Nur wenn das Setup "
    "aus deiner Sicht auch als Paper-Trade NICHT begleitet werden sollte, schreibe zusätzlich "
    f"eine eigene Zeile, die genau `{DESK_VETO_MARKER}` enthält — dieses Veto ist stärker als "
    "jede Mehrheit."
)


def _seat_mandate(label: str, focus: str, protocol: str = "") -> str:
    lines = [
        f"[TRADING DESK — SEAT: {label}]",
        "Diese Desk-Mandate gilt zusätzlich zu deiner Persona: deine Fachperspektive und deine "
        "Prüfdiszipline bleiben bestehen, deine Rolle in dieser Debatte ist die folgende Mandate.",
        f"Desk-Mandate: {focus}",
        _PAPER_RULES,
    ]
    if protocol:
        lines.append(protocol)
    lines.append(_MARKER_RULE)
    return "\n".join(lines)


def _seat(seat: str, label: str, profile_id: str, focus: str, protocol: str = "") -> DeskSeat:
    veto = seat == "skeptic"
    return DeskSeat(seat, label, profile_id, focus, _seat_mandate(label, focus, protocol), veto)


#: Fixed roster, fixed order: chairman first, then the five participant seats.
#: Module-level dict (overridable), not scattered literals.
DESK_ROSTER: Dict[str, DeskSeat] = {
    "lead": _seat(
        "lead", "Desk Lead / Moderator", "executive_decision_architect",
        "Synthese, Konsens-Score und Go / No-Go / Watchlist als Paper-Entscheidung; du rahmst "
        "die Aufgabe und bewertest Konsenspunkte gegen die offenen Risiken.",
        _TICKET_INSTRUCTION,
    ),
    "orderflow": _seat(
        "orderflow", "Volume & Orderflow Analyst", "arbitrage_market_analyst",
        "Liquidität, Volumen-Spitzen und Market Structure; prüfe, ob der Nutzerkontext "
        "Hypothesen zu Volumen und Orderflow überhaupt trägt.",
    ),
    "news": _seat(
        "news", "News & Catalyst Scout", "research_scout",
        "Makro, News, Narrativ und Event-Risiko; trenne sauber zwischen dem, was der Nutzer "
        "als Kontext liefert, und dem, was bloße Vermutung ist.",
    ),
    "execution": _seat(
        "execution", "Setup & Execution Strategist", "realestate_dcf_calculator",
        "Entry, Invalidation/Stop, Targets und R:R; nenne Entry-Zone, Invalidation und Targets "
        "als Zahlen, damit der Desk Lead das Ticket daraus füllen kann.",
    ),
    "risk": _seat(
        "risk", "Risk & Position Sizer", "liability_risk_analyst",
        "Max Drawdown, Positionsgröße und Korrelation; Positionsgrößen ausschließlich als "
        "Risiko-Anteil einer Paper-Equity (R-Multiples, Prozent des Papierkapitals).",
    ),
    "skeptic": _seat(
        "skeptic", "Devil's Advocate / Skeptiker", "red_team_challenger",
        "Gegenargumente, Fakeout-Risiko und Liquiditätsfallen; du hältst das Setup für "
        "schlechter, als es behauptet wird, bis das Gegenteil belegt ist.",
        _SKEPTIC_PROTOCOL,
    ),
}


# ---------------------------------------------------------------------------
# Request validation (fail-closed, before any LLM call)
# ---------------------------------------------------------------------------


def validate_desk_request(req: Any, roles: List[Dict[str, Any]]) -> None:
    """Desk-only request checks. A request without ``desk`` passes untouched.

    ``roles`` is the role SSOT (``_DEPS["load_roles"]()``); every roster
    ``profile_id`` must resolve there — an unresolvable id is an explicit
    error, never a fallback to an arbitrary profile.
    """
    if getattr(req, "desk", None) is None:
        return
    if not str(getattr(req, "task", "") or "").strip():
        raise TradingDeskRequestError("desk: 'task' darf nicht leer sein.")
    rounds = int(getattr(req, "rounds", 0) or 0)
    if rounds > DESK_MAX_ROUNDS:
        raise TradingDeskRequestError(
            f"desk: rounds={rounds} — die Trading Desk erlaubt höchstens {DESK_MAX_ROUNDS} Runden."
        )
    if bool(getattr(req, "use_moa", False)):
        raise TradingDeskRequestError("desk: use_moa ist für die Trading Desk nicht erlaubt.")
    if getattr(req, "slots", None):
        raise TradingDeskRequestError(
            "desk: client-seitige 'slots' sind nicht erlaubt — die Desk-Besetzung ist fest."
        )
    chairman = str(
        getattr(req, "chairman_id", None) or "executive_decision_architect"
    ).strip().lower()
    if chairman not in _ALLOWED_CHAIRMAN:
        raise TradingDeskRequestError(
            f"desk: chairman_id='{chairman}' — der Desk Lead ist vorgegeben "
            "(executive_decision_architect)."
        )
    known = {
        str(r.get("id") or "").strip().lower() for r in (roles or []) if isinstance(r, dict)
    }
    missing = sorted({seat.profile_id for seat in DESK_ROSTER.values()} - known)
    if missing:
        raise TradingDeskProfileError(
            f"Trading Desk: Profil(e) {missing} nicht in der Rollen-SSOT registriert."
        )


def desk_slot_payloads() -> List[Dict[str, str]]:
    """The five participant seats as slot payloads (the chairman is the lead)."""
    return [
        {"role_name": seat.label, "profile_id": seat.profile_id}
        for seat in DESK_ROSTER.values()
        if seat.seat != "lead"
    ]


def compose_task(task: str, desk: TradingDeskContext) -> str:
    """Dispatch task of a desk run. It STARTS with the PAPER-ONLY mandate block."""
    seats = "\n".join(
        f"- {seat.label} (seat `{seat.seat}`): {seat.focus}" for seat in DESK_ROSTER.values()
    )
    return "\n".join(
        [
            "PAPER-ONLY — TRADING DESK. Keine Anlageberatung, keine Orderausführung, kein echtes "
            "Geld: Diese Debatte ist ausschließlich eine Paper-Analyse. Kein Teilnehmer platziert "
            "Orders, nennt echte Konten oder löst Aktionen aus.",
            "Datenbasis: ausschließlich der Nutzerkontext. Es ist keine Marktdatenquelle "
            "angeschlossen — jede Zahl ist eine modellgenerierte Schätzung, keine Marktdaten.",
            "",
            "DESK-KONTEXT (vom Nutzer geliefert):",
            f"- Ticker: {desk.ticker}",
            f"- Timeframe: {desk.timeframe}",
            f"- Modus: {desk.mode}",
            "- Notiz des Nutzers (unveränderter Freitext, Teil des Analyse-Kontexts):",
            "<<<NOTIZ",
            desk.note or "(keine Notiz)",
            "NOTIZ>>>",
            "",
            "FRAGE / KONTEXT DES NUTZERS:",
            task,
            "",
            "DESK-PROTOKOLL:",
            "- Runde 1: alle Seats antworten parallel auf die Rahmenung des Desk Lead; ab Runde 2 "
            "wird sequenziell geantwortet.",
            f"- Der Devil's Advocate / Skeptiker listet Einwände zeilenweise als "
            f"`{DESK_OBJECTION_PREFIX} <Text>`; sein Veto ist eine eigene Zeile `{DESK_VETO_MARKER}`.",
            "- Der Setup & Execution Strategist nennt Entry-Zone, Invalidation und Targets als "
            "Zahlen.",
            "- Seats:",
            seats,
            _TICKET_INSTRUCTION,
        ]
    )


# ---------------------------------------------------------------------------
# Applying the desk to the prepared agents
# ---------------------------------------------------------------------------


def skeptic_agent_id() -> str:
    """``agent_id`` of the skeptic seat in ``agent_response`` events."""
    return str(DESK_ROSTER["skeptic"].profile_id).strip().lower()


def apply_desk_mandates(
    desk: Optional[TradingDeskContext],
    chairman_agent: Dict[str, Any],
    all_debate_agents: List[Dict[str, Any]],
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Prefix each seat's mandate to its own prompt and set ``role`` to the label."""
    if desk is None:
        return chairman_agent, all_debate_agents
    seats = {seat.profile_id: seat for seat in DESK_ROSTER.values()}
    for agent in all_debate_agents:
        seat = seats.get(str(agent.get("id") or "").strip().lower())
        if seat is None:
            continue
        agent["prompt"] = f"{seat.mandate}\n\n{agent.get('prompt') or ''}"
        agent["role"] = seat.label
    return chairman_agent, all_debate_agents


def desk_history_block(desk: TradingDeskContext) -> Dict[str, Any]:
    """Compact desk context persisted next to a history entry (SPEC 5)."""
    return {
        "ticker": desk.ticker,
        "timeframe": desk.timeframe,
        "mode": desk.mode,
        "paper_only": True,
        "data_source": DESK_DATA_SOURCE,
    }


def desk_start_block(
    desk: TradingDeskContext, all_debate_agents: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """``desk`` block of the ``start`` frame: seat -> real prepared agent (SPEC 4a)."""
    agents = {
        str(a.get("id") or "").strip().lower(): a for a in (all_debate_agents or [])
    }
    roster = []
    for seat in DESK_ROSTER.values():
        agent = agents.get(seat.profile_id)
        if agent is None:
            raise TradingDeskProfileError(
                f"Trading Desk: Seat '{seat.seat}' wurde nicht vorbereitet."
            )
        roster.append(
            {
                "seat": seat.seat,
                "label": seat.label,
                "agent_id": str(agent.get("id") or ""),
                "agent_name": str(agent.get("name") or ""),
                "profile_id": seat.profile_id,
                "has_veto": seat.has_veto,
            }
        )
    return {
        "preset": DESK_PRESET,
        "paper_only": True,
        "disclaimer": DESK_DISCLAIMER,
        "ticker": desk.ticker,
        "timeframe": desk.timeframe,
        "mode": desk.mode,
        "data_source": DESK_DATA_SOURCE,
        "roster": roster,
    }
