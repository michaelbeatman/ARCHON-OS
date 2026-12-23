"""Uebergabeformat einer Delegation, Korrelation und Handoff-Umschlag."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class HandoffDelegationPayload(BaseModel):
    """F030/H-11-1+2: EIN kanonisches Schema an der Orchestrator→Subagent-Kante.

    Ersetzt die beiden bisher konkurrierenden, ``extra="ignore"``-Schemas
    (`DelegationPayload` hier und `KanbanDelegationPayload` in
    `backend/operations_api.py`), deren aufeinanderfolgende ``model_dump()``-
    Projektionen M75-Isolation und A2A-Korrelation vor dem Child verloren.

    ``extra="forbid"` macht Schattenfelder sichtbar. Bekannte Legacy-Keys
    werden von :func:`canonicalize_delegation_payload` explizit nach
    ``extensions`` überführt und protokolliert — nie still verworfen.
    Tenant/Budget/Cancel/Taint werden serverseitig aufgelöst und signiert
    (siehe :func:`resolve_server_delegation_context` /
    :func:`sign_delegation_payload`).
    """

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # BUG-05-03/04 (Suite 05): Steuerzeichen und Massen-Fuzzing strikt
    # abweisen — NUL/\x1f und 100-kB-Identifier haben auf der Uebergabekante
    # nichts verloren (vorher: validiert + HMAC-signiert + persistiert).
    @field_validator("ziel_agent", "auftrag")
    @classmethod
    def _reject_control_chars(cls, v: str, info: Any = None) -> str:
        allowed_ws = () if getattr(info, "field_name", "") == "ziel_agent" else ("\n", "\r", "\t")
        if any((ord(ch) < 32 and ch not in allowed_ws) or ord(ch) == 127 for ch in v):
            raise ValueError("Steuerzeichen im Delegations-Payload nicht erlaubt.")
        return v

    # Pflichtfelder des Delegationsprotokolls
    ziel_agent: str = Field(min_length=1, max_length=200)
    auftrag: str = Field(min_length=1, max_length=200_000)

    # Protokoll-/Modellfelder (altes DelegationPayload)
    modell: str = ""
    model: str = ""
    prioritaet: str = "normal"
    reasoning_level: str = "medium"
    reasoning: str = ""
    acceptance_criteria: str = ""
    reply_to: str = ""
    root_ticket_id: str = ""
    root_ticket: str = ""
    trajectory_id: str = ""
    parent_project_id: str = ""
    projekt: str = ""
    projekt_titel: str = ""
    titel: str = ""
    memory_scope: str = ""
    delegation_chain: List[str] = Field(default_factory=list)
    handed_off_via: str = ""

    # Kanban→Agent-Kante (altes KanbanDelegationPayload)
    task_id: str = ""
    title: str = ""
    assignee: str = ""
    via: str = ""
    delegator: str = ""
    tgt_session_id: str = ""
    origin_session_id: str = ""
    session_id: str = ""
    trace_id: str = ""
    correlation_id: str = ""
    isolated: bool = False
    allowed_tools: List[str] = Field(default_factory=list)
    allowed_skills: List[str] = Field(default_factory=list)
    memory_acl: List[str] = Field(default_factory=list)
    memory_ttl_seconds: int = 0
    hops_used: int = 0

    # F030: neue, serverseitig gesetzte Kontextfelder
    tenant_id: str = ""
    project_id: str = ""
    cancel_scope: str = ""
    taint_status: str = "unknown"
    budget_remaining_tokens: Optional[int] = None
    soul_mode: str = "compact"
    payload_signature: str = ""

    # D11/W3-C: serverseitig gesetzte, signierte Kontextfelder des Kindes.
    # Ohne diese Felder verliert der Subagent Trace, Warrant und sein
    # komplexitätsgewichtiges Teilbudget (M1/M5).
    trace_id: str = ""  # type: ignore[no-redef]
    # D16/M2: der vollstaendige W3C-Kontext der signierten Übergabekante.
    # Ohne span_id/traceparent kann ein Resume nach Neustart/Cross-Prozess
    # nur eine neue Root-Span starten (Kette bricht an der Orchestrator→Child-Grenze).
    span_id: str = ""
    traceparent: str = ""
    # H3/D11-02: W3C-tracestate gehoert zur selben signierten Kante. Ohne ihn
    # verliert ein Resume Vendor-Kontext (z. B. `congo=...`) im Kind.
    tracestate: str = ""
    warrant_id: str = ""
    complexity_weight: float = 1.0
    budget_share_pct: float = 0.0
    token_budget: int = 0

    # D14/F033: strukturierte Hoheits-/Guardrail-Felder (vom Dispatch-Result)
    consensus_verdict: str = ""
    verdict: str = ""
    decision_status: str = ""
    policy_violation: bool = False
    guardrail_violation: bool = False

    # Explizites Auffangbecken für unbekannte (aber nicht verworfene) Keys.
    extensions: Dict[str, Any] = Field(default_factory=dict)


def _require_handoff_criteria(criteria: Any, prof_id: str, task_id: str) -> str:
    """N11-F06: Akzeptanzkriterien sind Pflicht — nie erfinden."""
    text = str(criteria or "").strip()
    if not text:
        raise ValueError(f"ACCEPTANCE_CRITERIA_MISSING: task={task_id} agent={prof_id}")
    return text


def _a2a_correlation_id(value: Any) -> str:
    """N11-F02: nur echte Korrelation aus der signierten Kante.

    ``trace:<id>`` und ``task:<id>`` sind synthetische Formate: sie werden
    aus anderen Feldern erfunden und sind in kombinierten Läufen sogar
    fremd. Ohne echten Wert bleibt die Korrelation leer; die echte trace_id
    steht im eigenen, signierten Feld.
    """
    raw = value
    if isinstance(value, dict):
        raw = value.get("correlation_id")
    raw = str(raw or "").strip()
    if not raw or raw.lower().startswith(("trace:", "task:")):
        return ""
    return raw


def _a2a_correlation_from_trace(_trace_id: Any) -> str:
    """Aus einem Ambient-Trace darf NIE eine Korrelation abgeleitet werden."""
    return ""


def _create_child_handoff_envelope(
    *, task_id: str, from_agent: str, to_agent: str,
    deliverables: Dict[str, Any], acceptance_criteria: str,
    trace_id: str, session_id: str, signed_payload: Any,
) -> Dict[str, Any]:
    """Einziger Produzent des signierten Kind-Auftrags (phase=dispatched)."""
    from backend.handoff_desk import handoff_desk

    correlation = (
        signed_payload.get("correlation_id")
        if isinstance(signed_payload, dict) else ""
    )
    return handoff_desk.create_handoff(
        task_id=task_id,
        from_agent=from_agent,
        to_agent=to_agent,
        deliverables=deliverables,
        acceptance_criteria=acceptance_criteria,
        trace_id=trace_id,
        session_id=session_id,
        correlation_id=_a2a_correlation_id(correlation),
        phase="dispatched",
    )
