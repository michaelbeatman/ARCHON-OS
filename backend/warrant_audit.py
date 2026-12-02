# -*- coding: utf-8 -*-
"""
backend/warrant_audit.py
========================
05-02: Strukturierte Audit-Events fuer Warrant-Issue/Verify (Erfolg + Ablehnung).

Jede Warrant-Entscheidung landet in der signierten Zentralkette
(``audit_log.chained_audit_log``). Fail-CLOSED: ein fehlgeschlagener
Audit-Schreibvorgang ist ein ``AuditDispatchError`` — eine erteilte
Tool-Berechtigung darf niemals ohne Kettenbeleg existieren.

Keine Secrets im Klartext: keine Signaturen, HMAC-Secrets oder Tool-Args —
protokolliert werden nur IDs, Tool-Namen, Gruende und Zaehler.
"""

from __future__ import annotations

from typing import Any, Dict, Optional

from backend.llm_egress_guard import AuditDispatchError

WARRANT_ISSUED = "warrant_issued"
WARRANT_VERIFIED = "warrant_verified"
WARRANT_DENIED = "warrant_denied"


def record_warrant_event(
    action: str,
    *,
    actor: str,
    session_id: str = "",
    warrant_id: str = "",
    tool_name: str = "",
    allowed_tools: Optional[list] = None,
    reason: str = "",
    reason_code: str = "",
    constraints: Optional[Dict[str, Any]] = None,
    ttl_seconds: Optional[int] = None,
) -> None:
    """Schreibt ``warrant_issued``/``warrant_verified``/``warrant_denied``.

    ``allowed`` wird aus ``action`` abgeleitet. Die Constraint-Keys werden
    mitgezaehlt (nie deren Werte), damit Limits nachvollziehbar bleiben.
    """
    payload: Dict[str, Any] = {
        "warrant_action": str(action),
        "allowed": action != WARRANT_DENIED,
        "session_id": str(session_id or ""),
        "warrant_id": str(warrant_id or ""),
        "tool_name": str(tool_name or ""),
        "allowed_tool_count": len(allowed_tools or []),
        "reason": str(reason or ""),
        "reason_code": str(reason_code or ""),
        "constraint_keys": sorted(str(k) for k in (constraints or {})),
    }
    if ttl_seconds is not None:
        payload["ttl_seconds"] = int(ttl_seconds)
    try:
        from backend.audit_log import chained_audit_log

        chained_audit_log.record_event(
            category="security_warrant",
            action=str(action),
            agent_id=str(actor or "unknown"),
            payload=payload,
        )
    except Exception as exc:  # noqa: BLE001 — in AuditDispatchError uebersetzen
        raise AuditDispatchError(
            f"Warrant-Audit-Event '{action}' konnte nicht geschrieben werden: {exc}"
        ) from exc


def audit_issued(actor: str, warrant: Dict[str, Any], allowed_tools: Optional[list], constraints: Optional[Dict[str, Any]], ttl_seconds: Optional[int]) -> None:
    """05-02: ``warrant_issued`` fuer ein frisch ausgestelltes Warrant."""
    record_warrant_event(
        WARRANT_ISSUED, actor=actor,
        session_id=str((warrant.get("payload") or {}).get("session_id") or ""),
        warrant_id=str((warrant.get("payload") or {}).get("warrant_id") or ""),
        allowed_tools=allowed_tools, constraints=constraints, ttl_seconds=ttl_seconds,
    )


def audit_verify(actor: str, warrant: Dict[str, Any], session_id: str, tool_name: str, result: Dict[str, Any]) -> None:
    """05-02: ``warrant_verified``/``warrant_denied`` — Ablehnung ist Pflicht."""
    payload = warrant.get("payload") if isinstance(warrant, dict) else None
    payload = payload if isinstance(payload, dict) else {}
    denied = not result.get("allowed")
    record_warrant_event(
        WARRANT_DENIED if denied else WARRANT_VERIFIED, actor=actor,
        session_id=session_id, warrant_id=str(result.get("warrant_id") or payload.get("warrant_id") or ""),
        tool_name=tool_name, allowed_tools=payload.get("allowed_tools"),
        constraints=payload.get("constraints"), reason=str(result.get("reason") or ""),
        reason_code="warrant_denied" if denied else "",
    )
