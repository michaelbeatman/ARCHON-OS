"""P4-A / context: Serverseitige Auflösung von Tenant, Budget, Taint, W3C-Trace und Kanonisierung.

Aus archon/core/delegation.py extrahiert; Verhalten unverändert.
"""
from __future__ import annotations

import contextlib
import re
import sqlite3
from typing import Any, Dict, Optional


def _core():
    """Fassade zur Laufzeit: Re-Exporte und Monkeypatch-Ziele bleiben wirksam."""
    import importlib
    import sys
    mod = sys.modules.get("archon.core.delegation")
    if mod is None:
        mod = importlib.import_module("archon.core.delegation")
    return mod


def _server_budget_allocation(task_id: str) -> Dict[str, Any]:
    """D11-H5: Gewichtung/Teilbudget aus der SSOT, nie aus dem LLM-Payload."""
    defaults = {"complexity_weight": 1.0, "budget_share_pct": 0.0, "token_budget": 0}
    tid = str(task_id or "").strip()
    if not tid:
        return defaults
    try:
        from backend.db_paths import resolve_db

        conn = sqlite3.connect(resolve_db("agentic_memory.db"), timeout=5.0)
        try:
            row = conn.execute(
                "SELECT complexity_weight, budget_share_pct, token_budget "
                "FROM task_budget_allocations WHERE task_id = ?",
                (tid,),
            ).fetchone()
        finally:
            conn.close()
        if not row:
            return defaults
        return {
            "complexity_weight": float(row[0] or 1.0),
            "budget_share_pct": float(row[1] or 0.0),
            "token_budget": int(row[2] or 0),
        }
    except Exception as exc:
        _core().logger.error("[Delegation] Budget-Zuweisung nicht lesbar — fail-closed: %s", exc)
        return defaults


def _server_tenant_id() -> str:
    """Mandant ausschließlich aus dem verifizierten Kontext, nie aus dem Body."""
    try:
        from backend.tenant_context import tenant_context
        return str(tenant_context.get_active_tenant_id() or "default")
    except Exception as exc:
        _core().logger.error("[Delegation] Tenant-Kontext nicht verfügbar — fail-closed 'default': %s", exc)
        return "default"


def _server_budget_remaining_tokens(trajectory_id: str) -> Optional[int]:
    """Budget-Rest aus der echten Trajectory; ohne Ticket kein Minting."""
    if not trajectory_id:
        return 0
    try:
        from backend.trajectory_budget import get_trajectory
        row = get_trajectory(trajectory_id)
        if not row:
            return 0
        return max(0, int(row.get("max_tokens", 0)) - int(row.get("tokens_used", 0)))
    except Exception as exc:
        _core().logger.error("[Delegation] Budget-Rest nicht lesbar — fail-closed 0: %s", exc)
        return 0


def _server_taint_status(session_id: str) -> str:
    """Taint aus der SSOT, nie aus dem LLM-Payload."""
    if not session_id:
        return "unknown"
    try:
        from backend.session_taint_guard import get_session_taint
        return "tainted" if get_session_taint(session_id) else "clean"
    except Exception as exc:
        _core().logger.error("[Delegation] Taint-Status nicht lesbar — fail-closed 'unknown': %s", exc)
        return "unknown"


def _server_delegation_trace_context(payload: Dict[str, Any]) -> Dict[str, str]:
    """D16/M2: EIN zentraler, serverseitiger W3C-Kontext für die Übergabe.

    Der aktive Kontext (ContextVar des Dispatchers) hat Vorrang. Nur wenn dort
    kein Trace läuft, werden validierte Upstream-Werte übernommen — das ist der
    Cross-Prozess-/Resume-Fall. Es werden nie IDs erfunden; ungültige Werte
    werden verworfen (fail-closed), damit kein zweiter Root entsteht.
    """
    try:
        from backend.trace_context import (
            current_span_id,
            current_trace_id,
            format_traceparent,
            parse_traceparent,
            should_sample,
        )

        _parse_tp, _format_tp = parse_traceparent, format_traceparent
        tid = str(current_trace_id() or "").strip().lower()
        sid = str(current_span_id() or "").strip().lower()
        if not re.fullmatch(r"[0-9a-f]{32}", tid):
            tid = ""
        if not re.fullmatch(r"[0-9a-f]{16}", sid):
            sid = ""
        traceparent = _format_tp(tid, sid, should_sample()) if tid and sid else ""
    except Exception as exc:
        _core().logger.error("[Delegation] Trace-Kontext nicht lesbar — kein Root erfunden: %s", exc)
        tid, sid, traceparent = "", "", ""
        _parse_tp, _format_tp = None, None

    # Fallback ausschliesslich fuer Cross-Prozess-Handoffs ohne aktiven Kontext.
    client_tid = str(payload.get("trace_id") or "").strip().lower()
    client_sid = str(payload.get("span_id") or "").strip().lower()
    client_tp = str(payload.get("traceparent") or "").strip().lower()
    parsed_client = _parse_tp(client_tp) if (client_tp and _parse_tp) else None
    if parsed_client:
        if not tid:
            tid = parsed_client[0]
        if not sid and (not client_tid or client_tid == parsed_client[0]):
            sid = parsed_client[1]
        if not traceparent:
            traceparent = client_tp
    else:
        # BUG-01-TRACE-ZERO: W3C verbietet All-Null-IDs (trace_context.py:74).
        # Die reine Regex-Pruefung liess Zero-IDs als signierten Fake-Root zu.
        if not tid and re.fullmatch(r"[0-9a-f]{32}", client_tid) and client_tid.strip("0"):
            tid = client_tid
        if not sid and re.fullmatch(r"[0-9a-f]{16}", client_sid) and client_sid.strip("0"):
            sid = client_sid
        if not traceparent and tid and sid and _format_tp:
            traceparent = _format_tp(tid, sid, should_sample())
    return {"trace_id": tid, "span_id": sid, "traceparent": traceparent}


def _server_delegation_tracestate(
    payload: Dict[str, Any], active_trace: Dict[str, str]
) -> str:
    """H3/D11-02: W3C-tracestate aus der SSOT, nie aus einem fremden Trace.

    Der aktive Request-/Dispatcher-Kontext hat Vorrang. Nur cross-prozess ohne
    aktiven Kontext wird ein validierter Upstream-Wert uebernommen — und nur,
    wenn er zur selben trace_id gehoert (kein Kontext-Mixing).
    """
    try:
        from backend.trace_context import current_tracestate, sanitize_tracestate

        value = str(current_tracestate() or "")
        if not value:
            client_value = str(payload.get("tracestate") or "")
            client_tid = str(payload.get("trace_id") or "").strip().lower()
            active_tid = str(active_trace.get("trace_id") or "")
            if client_value and (not active_tid or not client_tid or client_tid == active_tid):
                value = client_value
        return sanitize_tracestate(value)
    except Exception as exc:
        _core().logger.debug("[Delegation] tracestate nicht lesbar — leer signiert: %s", exc)
        return ""


def _resume_trace_context(meta: Dict[str, Any]):
    """D16/M2: SSOT für den Resume-Pfad (created-Event → alter W3C-Kontext).

    Gibt einen Kontext-Manager zurück. Ohne persistierten Trace bleibt der
    aktuelle Kontext unverändert (``nullcontext``) — es wird kein Root erfunden.
    """
    tid = str(meta.get("trace_id") or "").strip()
    sid = str(meta.get("span_id") or "").strip()
    tp = str(meta.get("traceparent") or "").strip()
    ts = str(meta.get("tracestate") or "").strip()
    if not tid and not tp:
        return contextlib.nullcontext()
    from backend.trace_context import use_trace_context

    return use_trace_context(trace_id=tid, span_id=sid, traceparent=tp, tracestate=ts or None)


def _server_trajectory_id_from_payload(
    payload: Dict[str, Any], session_id: str = "", task_id: str = ""
) -> str:
    """B5: serverseitige Trajectory aus Ticket/Session — nie aus dem LLM-Block.

    `payload["trajectory_id"]` wird bewusst NICHT gelesen. Ein `root_ticket_id`
    mit `traj-`-Praefix ist ebenfalls kein signiertes Ticket und wird von
    `server_trajectory_id()` verworfen.
    """
    from backend.trajectory_budget import server_trajectory_id

    known = _core()._SESSION_TRAJECTORY.get(str(session_id or "")) if session_id else ""
    if known:
        return str(known)
    return server_trajectory_id(
        root_ticket_id=str(payload.get("root_ticket_id") or payload.get("root_ticket") or ""),
        session_id=str(session_id or payload.get("origin_session_id") or payload.get("session_id") or ""),
        task_id=str(task_id or payload.get("task_id") or payload.get("parent_project_id") or ""),
    )


def resolve_server_delegation_context(
    payload: Dict[str, Any],
    *,
    trajectory_id: str = "",
    task_id: str = "",
    session_id: str = "",
) -> Dict[str, Any]:
    """Überschreibt client gelieferte Kontextfelder mit Server-Werten."""
    # B5: niemals die trajectory_id aus dem LLM-Payload lesen. Der Key kommt
    # ausschliesslich aus dem signierten Root-Ticket / der Server-Session.
    tid = trajectory_id or _server_trajectory_id_from_payload(payload, session_id=session_id, task_id=task_id)
    allocation = _server_budget_allocation(task_id)
    active_trace = _server_delegation_trace_context(payload)
    return {
        "tenant_id": _server_tenant_id(),
        "project_id": str(
            payload.get("parent_project_id") or payload.get("projekt")
            or payload.get("project_id") or ""
        ),
        "cancel_scope": f"task:{task_id}" if task_id else str(payload.get("cancel_scope") or ""),
        "taint_status": _server_taint_status(session_id or str(payload.get("origin_session_id") or "")),
        "budget_remaining_tokens": _server_budget_remaining_tokens(tid),
        "soul_mode": str(payload.get("soul_mode") or "compact"),
        # W3-C/M1/M5: Warrant und Budget-Gewichtung serverseitig.
        # D16/M2: kompletter W3C-Kontext (trace_id/span_id/traceparent) aus der SSOT.
        **active_trace,
        # H3: tracestate kommt aus derselben SSOT und wird mit signiert.
        "tracestate": _server_delegation_tracestate(payload, active_trace),
        "warrant_id": str(payload.get("warrant_id") or ""),
        **allocation,
    }


def canonicalize_delegation_payload(
    raw: Any,
    *,
    trajectory_id: str = "",
    task_id: str = "",
    session_id: str = "",
    require_signature: bool = False,
    legacy_alias_fallback: bool = False,
) -> Dict[str, Any]:
    """Einmalige, strikte Validierung an der Übergabekante.

    * Unknown Keys landen dokumentiert in ``extensions`` (statt still zu
      verschwinden);
    * Tenant/Budget/Taint/Cancel werden serverseitig aufgelöst;
    * die resultierende Übergabe wird signiert (HMAC-SHA256, ENV-Key).

    Diese Funktion ist die Kompatibilitätsschicht für `backend/operations_api.py`
    (W3-B): dort darf ``_load_kanban_delegation_payload`` durch genau einen
    Aufruf dieser Funktion ersetzt werden — ohne zweite ``model_dump()``-
    Projektion.
    """
    data = _core()._delegation_dict(raw)
    # D11-H1: Verify VOR der Kanonisierung. Die Signatur deckt auch
    # ``trajectory_id`` ab — das Feld darf erst NACH der Prüfung entfernt
    # werden, sonst bricht der Vergleich mit dem gespeicherten HMAC.
    verify_source = dict(data)
    # B5: die clientseitige trajectory_id wird VOR der Kanonisierung entfernt
    # und nie signiert. Nur ein serverseitig abgeleiteter Wert landet im
    # signierten Payload; ein abweichender Client-Wert wird als Beleg im
    # Extensions-Feld dokumentiert und auditiert.
    client_trajectory_id = str(data.get("trajectory_id") or "")
    data.pop("trajectory_id", None)
    if require_signature and not (
        str(verify_source.get("payload_signature") or "").startswith(_core()._DELEGATION_HMAC_PREFIX)
        and _core().verify_delegation_payload(verify_source)
    ):
        raise ValueError("Delegations-Signatur konnte nicht verifiziert werden")

    # Legacy-Aliase kanonisch benennen, bevor extra="forbid" greift.
    _aliases = {
        "agent": "ziel_agent", "target_agent": "ziel_agent", "to_agent": "ziel_agent",
        "assignee": "assignee", "prompt": "auftrag", "task": "auftrag",
        "project": "project_id", "company_id": "tenant_id", "tenant": "tenant_id",
        "session": "session_id", "trace": "trace_id",
        "cancel_token": "cancel_scope", "taint": "taint_status",
    }
    normalized: Dict[str, Any] = {}
    extensions: Dict[str, Any] = {}
    for key, value in data.items():
        target = _aliases.get(key, key)
        if target in _core().HandoffDelegationPayload.model_fields:
            # Serverseitig gesetzte Felder unten überschreiben, nie hier vertrauen.
            normalized[target] = value
        elif key in _core()._DELEGATION_EXTENSION_KEYS:
            extensions[key] = value
        else:
            _core().logger.warning(
                "[Delegation] Unbekanntes Payload-Feld '%s' → extensions (extra=forbid-Schutz aktiv)",
                key,
            )
            extensions[key] = value
    # Pflichtfelder fehlen? Nicht erfinden — harter Schemafehler.
    # BUG-05-01 (Suite 05): der fruehere setdefault-Fallback erfand
    # ziel_agent/auftrag aus assignee/title und signierte den Mangel per HMAC —
    # der Required-Field-Contract der Uebergabekante war damit umgehbar.
    # Ausnahme: legacy_alias_fallback=True ist NUR dem dokumentierten
    # Legacy-Created-Event-Pfad (operations_api) erlaubt (D11-Invariante:
    # alte created-Events speichern assignee/title statt ziel_agent/auftrag).
    # Whitespace-only-Values laeuft bewusst weiter zu Pydantic (ValidationError).
    _missing_ziel = "ziel_agent" not in normalized or str(normalized.get("ziel_agent") or "") == ""
    _missing_auftrag = "auftrag" not in normalized or str(normalized.get("auftrag") or "") == ""
    if _missing_ziel or _missing_auftrag:
        if not legacy_alias_fallback:
            raise ValueError(
                "Pflichtfeld(er) fehlen (kein stiller Fallback aus assignee/title; "
                "Legacy-Pfad benoetigt legacy_alias_fallback=True)."
            )
        _core().logger.info(
            "[Delegation] Legacy-Created-Event: ziel_agent/auftrag werden aus "
            "assignee/title abgeleitet (dokumentierter D11-Kompatibilitaetspfad)."
        )
        if _missing_ziel:
            normalized["ziel_agent"] = str(normalized.get("assignee") or "")
        if _missing_auftrag:
            normalized["auftrag"] = str(normalized.get("title") or "")
    normalized["extensions"] = {**extensions, **dict(data.get("extensions") or {})}

    validated = _core().HandoffDelegationPayload.model_validate(normalized).model_dump()
    # B5: die signierte ID ist IMMER serverseitig abgeleitet (Ticket/Session).
    server_tid = trajectory_id or _server_trajectory_id_from_payload(
        validated, session_id=session_id, task_id=task_id,
    )
    validated["trajectory_id"] = server_tid
    if client_trajectory_id and client_trajectory_id != server_tid:
        validated.setdefault("extensions", {})["_client_trajectory_id"] = client_trajectory_id[:200]
        _core().logger.warning(
            "[Delegation] B5/TRAJECTORY_MISMATCH: Client-ID %s verworfen, "
            "serverseitige Trajectory %s signiert.", client_trajectory_id[:80], server_tid,
        )
    validated.update(resolve_server_delegation_context(
        validated, trajectory_id=server_tid, task_id=task_id, session_id=session_id,
    ))
    validated["payload_signature"] = _core().sign_delegation_payload(validated)
    return validated
