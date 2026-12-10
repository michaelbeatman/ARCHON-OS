# -*- coding: utf-8 -*-
"""Trading Desk ticket: strict parsing of the Lead's final synthesis (fail-closed).

Deterministic and server-side — never prompt-only (SPEC 4b):
- Source is the Lead's FINAL synthesis. Exactly one fenced ```json block holding
  a ``{"trade_ticket": {...}}`` object; parsed with ``json.loads`` and
  validated by a STRICT pydantic model. No json_repair, no regex number
  salvage, no default numbers, never an invented value. Anything off =>
  status "unparsed", every numeric field null/[], decision NO_TRADE.
- Skeptic veto: the skeptic's ``agent_response`` content contains a standalone
  line ``DESK_VETO`` (word-boundary match, style of backend/consensus_gate.py).
  A veto is sticky: once seen in any round it stays.
- Override: skeptic veto or non-final debate => decision NO_TRADE.

Leaf module: stdlib + pydantic + sibling ``backend.trading_desk`` only.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any, Iterable, List, Literal, Optional, Sequence

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from backend.trading_desk import DESK_OBJECTION_PREFIX, DESK_TICKET_KEY, DESK_VETO_MARKER

Decision = Literal["GO_PAPER", "WATCHLIST", "NO_TRADE"]
Bias = Literal["long", "short", "no_trade"]

#: ``rr_model`` and ``rr_computed`` are consistent within +/- this tolerance.
RR_TOLERANCE = 0.25
MAX_OBJECTIONS = 20
MAX_OBJECTION_CHARS = 300
_NO_TRADE: Decision = "NO_TRADE"


class TicketBlock(BaseModel):
    """The LLM's ``trade_ticket`` object. ``strict=True``: no str->number coercion."""

    model_config = ConfigDict(extra="ignore", strict=True)

    decision: Decision
    bias: Optional[Bias]
    entry_zone: Optional[List[float]] = Field(default=None, min_length=2, max_length=2)
    invalidation: Optional[float]
    targets: List[float]
    rr: Optional[float]
    confidence: Optional[float]
    risk_score: Optional[float]

    @field_validator("entry_zone", "invalidation", "targets", "rr", "confidence", "risk_score")
    @classmethod
    def _finite_numbers(cls, value: Any) -> Any:
        # json.loads accepts NaN/Infinity; such a "number" is not a value.
        values = value if isinstance(value, list) else [value]
        if any(isinstance(v, float) and not math.isfinite(v) for v in values):
            raise ValueError("Zahlen müssen endlich sein (kein NaN/Infinity).")
        return value


class TradeTicket(BaseModel):
    """Wire shape of ``desk_ticket`` (done frame, /run result, history)."""

    status: Literal["ok", "unparsed"]
    decision: Decision
    bias: Optional[Bias] = None
    entry_zone: Optional[List[float]] = None
    invalidation: Optional[float] = None
    targets: List[float] = Field(default_factory=list)
    rr_model: Optional[float] = None
    rr_computed: Optional[float] = None
    rr_consistent: Optional[bool] = None
    confidence: Optional[float] = None
    risk_score: Optional[float] = None
    skeptic_objections: List[str] = Field(default_factory=list)
    skeptic_veto: bool = False
    consensus_status: str = ""
    execution: Literal["none"] = "none"
    provenance: Literal["model_generated"] = "model_generated"


_FENCE_RE = re.compile(r"```json[ \t]*\r?\n(.*?)```", re.IGNORECASE | re.DOTALL)
# Same word-boundary classes as backend/consensus_gate.py::_match_debate_marker.
_VETO_RE = re.compile(
    r"(?<![A-Z0-9_ÄÖÜß])" + re.escape(DESK_VETO_MARKER) + r"(?![A-Z0-9_ÄÖÜß])"
)
# Markdown decoration a standalone marker line may carry: bullets, quotes, bold.
# No "_": the marker itself contains one, and it is part of the word boundary.
_DECORATION = " \t`*>|-+#"
_TRAILING = " \t`*:.,;!?"
# A line may label the marker ("Veto: DESK_VETO") — the label is optional.
_VETO_LABEL_RE = re.compile(r"^(?:VETO)\s*[:\-–—]\s*", re.IGNORECASE)
# ... but an explicit negation before the marker must never read as a veto.
_VETO_NEGATION_RE = re.compile(
    r"^(?:KEIN|KEINE|KEINEN|NICHT|OHNE|NO|NOT|NEVER)(?![A-Z0-9_ÄÖÜß])", re.IGNORECASE
)


def parse_ticket_block(synthesis: Any) -> Optional[TicketBlock]:
    """Last fenced ```json block of the synthesis -> validated block, else ``None``."""
    blocks = _FENCE_RE.findall(str(synthesis or ""))
    if not blocks:
        return None
    try:
        payload = json.loads(blocks[-1])
    except ValueError:
        return None
    ticket = payload.get(DESK_TICKET_KEY) if isinstance(payload, dict) else None
    if not isinstance(ticket, dict):
        return None
    try:
        return TicketBlock.model_validate(ticket)
    except ValidationError:
        return None


def detect_skeptic_veto(content: Any) -> bool:
    """True if any line consists of nothing but the ``DESK_VETO`` marker.

    A standalone line (``DESK_VETO``, ``- DESK_VETO``, ``**DESK_VETO**``)
    counts, and so does the same marker behind an explicit ``Veto:`` label;
    a marker mentioned inside a sentence does not. Negations such as
    ``KEIN DESK_VETO`` are therefore never a veto.
    """
    for raw_line in str(content or "").splitlines():
        line = raw_line.strip().strip(_DECORATION).rstrip(_TRAILING)
        if _VETO_NEGATION_RE.match(line):
            continue
        line = _VETO_LABEL_RE.sub("", line).strip(_DECORATION).rstrip(_TRAILING)
        if _VETO_RE.fullmatch(line.upper()):
            return True
    return False


def objection_from_line(line: str) -> Optional[str]:
    """Text of one ``EINWAND: <Text>`` line (verbatim), else ``None``."""
    text = line.strip().lstrip(_DECORATION)
    if not text.upper().startswith(DESK_OBJECTION_PREFIX):
        return None
    objection = text[len(DESK_OBJECTION_PREFIX):].strip()
    return objection[:MAX_OBJECTION_CHARS] or None


class SkepticLedger:
    """The skeptic's statements across rounds: sticky veto + verbatim objections."""

    def __init__(self) -> None:
        self.veto: bool = False
        self.objections: List[str] = []

    def observe(self, content: Any) -> None:
        text = str(content or "")
        if detect_skeptic_veto(text):
            self.veto = True
        for line in text.splitlines():
            objection = objection_from_line(line)
            if objection is not None and objection not in self.objections:
                if len(self.objections) < MAX_OBJECTIONS:
                    self.objections.append(objection)


def ledger_from_events(events: Optional[Iterable[Any]], skeptic_agent_id: str) -> SkepticLedger:
    """Ledger over every ``agent_response`` event of the skeptic (all rounds)."""
    ledger = SkepticLedger()
    wanted = skeptic_agent_id.strip().lower()
    for ev in events or []:
        if not isinstance(ev, dict) or str(ev.get("type") or "") != "agent_response":
            continue
        if str(ev.get("agent_id") or "").strip().lower() == wanted:
            ledger.observe(ev.get("content"))
    return ledger


def synthesis_from_events(events: Optional[Iterable[Any]]) -> Optional[str]:
    """Raw ``final_synthesis`` content — before any conflict-analysis cleanup."""
    for ev in events or []:
        if isinstance(ev, dict) and str(ev.get("type") or "") == "final_synthesis":
            return str(ev.get("content") or "")
    return None


def rr_computed(
    bias: Optional[Bias], entry_zone: Optional[Sequence[float]],
    invalidation: Optional[float], targets: Sequence[float],
) -> Optional[float]:
    """Risk-reward from the parsed levels; ``None`` if levels are missing.

    long: (t - e) / (e - s); short: (e - t) / (s - e) with e = mid of the
    entry zone, t = first target, s = invalidation. A denominator <= 0 is not
    a ratio -> ``None`` (never a clamped or defaulted number).
    """
    if bias not in ("long", "short") or not entry_zone or len(entry_zone) != 2:
        return None
    if invalidation is None or not targets:
        return None
    entry = (float(entry_zone[0]) + float(entry_zone[1])) / 2.0
    stop, target = float(invalidation), float(targets[0])
    numerator, denominator = (
        (target - entry, entry - stop) if bias == "long" else (entry - target, stop - entry)
    )
    return numerator / denominator if denominator > 0 else None


def rr_consistent(rr_model: Optional[float], computed: Optional[float]) -> Optional[bool]:
    """Both present => within +/- RR_TOLERANCE; otherwise ``None``."""
    if rr_model is None or computed is None:
        return None
    return abs(float(rr_model) - float(computed)) <= RR_TOLERANCE + 1e-9


def build_ticket(
    *,
    synthesis: Any,
    is_final_decision: Any,
    consensus_status: Any,
    ledger: SkepticLedger,
) -> TradeTicket:
    """Server-side ticket: strict parse of the synthesis + fail-closed override."""
    verdict = str(consensus_status or "").strip().upper()
    is_final = bool(is_final_decision) and verdict.startswith("CONSENSUS_REACHED")
    block = parse_ticket_block(synthesis)
    if block is None:
        return TradeTicket(
            status="unparsed", decision=_NO_TRADE, consensus_status=verdict,
            skeptic_objections=list(ledger.objections), skeptic_veto=ledger.veto,
        )
    rr_computed_value = rr_computed(
        block.bias, block.entry_zone, block.invalidation, block.targets
    )
    return TradeTicket(
        status="ok",
        decision=block.decision if (is_final and not ledger.veto) else _NO_TRADE,
        bias=block.bias,
        entry_zone=list(block.entry_zone) if block.entry_zone is not None else None,
        invalidation=block.invalidation,
        targets=list(block.targets),
        rr_model=block.rr,
        rr_computed=rr_computed_value,
        rr_consistent=rr_consistent(block.rr, rr_computed_value),
        confidence=block.confidence,
        risk_score=block.risk_score,
        skeptic_objections=list(ledger.objections),
        skeptic_veto=ledger.veto,
        consensus_status=verdict,
    )
