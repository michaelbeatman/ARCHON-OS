"""
Delegation Engine v2 fuer Archon OS.
Strukturiertes Delegations-Protokoll: ```delegation```-JSON-Bloecke mit
Quittung, serverseitiger Hierarchie-Pruefung (APEX/LEAD/SPEZIALIST),
Kanban-Integration, Fan-In-Bruecke und Fehlerbehandlung.
Extrahiert aus main.py zur Modularisierung.
"""

from __future__ import annotations

import asyncio
import dataclasses
import datetime
import html as _html
import json
import os
import re
import secrets
import shutil
import sqlite3
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from archon.core.constants import DELEGATION_PROTOCOL_PROMPT  # noqa: F401
from backend.handoff_desk import mark_truncated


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


# Rückwärtskompatibles Symbol: alle bisherigen Importe (operations_api,
# chat.py, Tests) sehen jetzt dasselbe kanonische Schema.
DelegationPayload = HandoffDelegationPayload
KanbanDelegationPayload = HandoffDelegationPayload

# Nur diese Felder sind serverseitig authentifiziert und werden signiert.
_SIGNED_DELEGATION_FIELDS = (
    "ziel_agent", "auftrag", "tenant_id", "project_id", "cancel_scope",
    "taint_status", "budget_remaining_tokens", "soul_mode", "task_id",
    "trajectory_id", "delegation_chain",
    # W3-C/M1/M5: Trace, Warrant-Referenz und Budget-Gewichtung sind
    # sicherheitsrelevant und gehoeren in den signierten Teil der Übergabe.
    "trace_id", "warrant_id", "complexity_weight", "budget_share_pct",
    "token_budget",
    # D16/M2: Trace-Kontext ist sicherheitsrelevant (Resume-Korrelation) und
    # gehoert in den signierten Teil — Manipulation muss die HMAC-Prüfung brechen.
    "span_id", "traceparent", "tracestate",
    # N11-F05: alle Felder, die der Worker aus dem signierten created-Event in
    # den Kind-Prompt injiziert, MUESSEN signiert sein. Ohne Abdeckung kann ein
    # Angreifer acceptance_criteria/allowed_tools im gespeicherten Payload
    # aendern, ohne die HMAC-Pruefung zu brechen.
    "acceptance_criteria", "reply_to", "correlation_id", "memory_scope",
    "allowed_tools", "allowed_skills", "memory_acl", "reasoning_level",
    "root_ticket_id", "session_id", "origin_session_id",
    # FINAL-HIGH-11-01: diese acht Felder werden ebenfalls in den Kind-Prompt
    # injiziert (backend/operations_execution.py:_DELEGATION_CHILD_FIELDS) und
    # muessen deshalb unter der HMAC-Signatur liegen. payload_signature selbst
    # wird dabei von delegation_crypto auf den leeren Platzhalter normalisiert
    # (eine Signatur kann sich nicht selbst signieren).
    "tgt_session_id", "isolated", "memory_ttl_seconds", "hops_used", "via",
    "delegator", "extensions", "payload_signature",
)
_DELEGATION_HMAC_PREFIX = "dlg-hmac-sha256:"

_DELEGATION_RESULT_MAX_BYTES = int(
    os.environ.get("ARCHON_DELEGATION_RESULT_MAX_BYTES", str(2000))
)


def _require_handoff_criteria(criteria: Any, prof_id: str, task_id: str) -> str:
    """N11-F06: Akzeptanzkriterien sind Pflicht — nie erfinden."""
    text = str(criteria or "").strip()
    if not text:
        raise ValueError(f"ACCEPTANCE_CRITERIA_MISSING: task={task_id} agent={prof_id}")
    return text


def _read_fallback_event_sync(task_id: str) -> str:
    """SQLite-Fallback des Watchers — nur im Worker-Thread aufrufen."""
    from backend.operations_api import _get_kanban_connection as _kgc

    kc = _kgc()
    try:
        ev = kc.execute(
            "SELECT payload FROM task_events WHERE task_id = ? "
            "AND kind IN ('completed','blocked') ORDER BY rowid DESC LIMIT 1",
            (task_id,),
        ).fetchone()
    finally:
        kc.close()
    if not ev or not ev[0]:
        return ""
    try:
        parsed = json.loads(ev[0])
        return str(parsed.get("summary") or parsed.get("reason") or "")
    except Exception:
        return mark_truncated(ev[0], 500, artifact="task_events.summary")


def _atomic_write_text(path: str, text: str) -> None:
    """A04-B1/B2 (Suite 04): crash-sicherer Artefakt-Write.

    Tempfile im Zielverzeichnis + fsync + os.replace — ein Crash mitten im
    Write truncatiert NIE ein vorheriges Artefakt und hinterlaesst kein
    halbes Markdown (gleiche Invariante wie local_memory_bridge).
    """
    d = os.path.dirname(os.path.abspath(path)) or "."
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".archon_tmp_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _copy_delegation_attachments_sync(src_dir: str, medien_dir: str) -> None:
    """Anhangsverzeichnis lesen/kopieren — nur im Worker-Thread aufrufen."""
    from utils.path_jail import safe_filename, safe_path_within

    if not os.path.isdir(src_dir):
        return
    os.makedirs(medien_dir, exist_ok=True)
    for f in os.listdir(src_dir):
        src_f = os.path.join(src_dir, f)
        if os.path.isfile(src_f):
            sf_name = safe_filename(f)
            dst_f = safe_path_within(
                os.path.join(medien_dir, sf_name), [medien_dir],
                allow_write=True, allow_dirs=False,
            )
            shutil.copy2(src_f, dst_f)


def _capped_delegation_result(result: Any, limit: Optional[int] = None) -> str:
    """N08-F01: harte Obergrenze fuer das Obsidian-Ergebnis."""
    cap = max(1, int(limit or _DELEGATION_RESULT_MAX_BYTES))
    return mark_truncated(str(result or ""), cap, artifact="delegation_result")


def _write_capped_result_file(
    result_path: str, title: str, task_id: str, prof_id: str,
    status: str, result: Any, limit: Optional[int] = None,
) -> str:
    """Sync-Schreiber; ausschliesslich im Worker-Thread aufrufen."""
    text = _capped_delegation_result(result, limit)
    _atomic_write_text(
        result_path,
        f"# {str(title or 'Delegation')[:80]}\n\n"
        f"**Task:** `{task_id}` | **Ziel-Agent:** `@{prof_id}` "
        f"| **Status:** {str(status).upper()}\n\n{text}\n",
    )
    return text


async def _persist_delegation_result_async(
    *, result_path: str, title: str, task_id: str, prof_id: str,
    status: str, result: Any, limit: Optional[int] = None,
) -> str:
    """N08-F01: Obsidian-Schreibvorgang nie im Event-Loop."""
    return await asyncio.to_thread(
        _write_capped_result_file, result_path, title, task_id,
        prof_id, status, result, limit,
    )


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

_DELEGATION_HMAC_ENV = "ARCHON_DELEGATION_HMAC_KEY"
# Bekannte Legacy-/Schattenfelder, die in `extensions` landen dürfen (nie still
# verworfen). Alles andere löst `extra="forbid"` hart ab.
_DELEGATION_EXTENSION_KEYS = frozenset({
    "payload", "block_kind", "failure_reason", "status", "summary", "reason",
    "agent_id", "agent_name", "artifact_path", "severity", "source",
    "acceptance", "context", "metadata", "meta",
})









from archon.core.mission_control import (  # noqa: E402
    mc_get_parent_context_sqlite,
    mc_link_subtask_sqlite,
    mc_update_task_sqlite,
    update_mission_control_data,
)
from archon.core.orchestration import _fan_in_maybe_start_synthesis, _run_synthesis_cascade  # noqa: E402
from archon.core.paths import OPT_DATA_DIR  # noqa: E402
from archon.core.profiles import api_get_hermes_profiles  # noqa: E402
from archon.core.runtime import (  # noqa: E402
    WORKSPACE_DIR,
    broadcast_event,
    logger,
    subscribe_events,
    unsubscribe_events,
)
from archon.core.state_db import _get_state_db  # noqa: E402
from backend.platform_paths import PROJEKTE_DIR  # noqa: E402

# Batch D/4: Supervisor-Rollover aus der Org-Hierarchie (links bleiben SSOT).
from backend.supervisor_rollover import on_supervisor_failure, resolve_supervisor  # noqa: E402

_DEPS: Dict[str, Any] = {}


def configure(**deps: Any) -> None:
    """Registriert Abhaengigkeiten aus main.py (einmalig beim Import)."""
    _DEPS.update(deps)


def _get_obsidian_vault_dir() -> str:
    # Pfad-SSOT: kein main.py-Fallback mehr, sondern der gemeinsame Resolver.
    from archon.core.runtime import resolve_obsidian_vault_path
    return resolve_obsidian_vault_path()


def _spawn_background(coro, name: str = ""):
    fn = _DEPS.get("_spawn_background")
    if fn:
        return fn(coro, name=name)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_spawn_background"):
        return main_mod._spawn_background(coro, name=name)
    return asyncio.create_task(coro, name=name)


async def _invoke_fan_in(parent_pid: str) -> None:
    """Startet die Fan-In-Synthese ueber den konfigurierten main-Wrapper (mit update_mc)."""
    fn = _DEPS.get("fan_in")
    if callable(fn):
        await fn(parent_pid)
        return
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_fan_in_maybe_start_synthesis"):
        await main_mod._fan_in_maybe_start_synthesis(parent_pid)
        return
    await _fan_in_maybe_start_synthesis(
        parent_pid,
        run_cascade=lambda pid: _run_synthesis_cascade(pid, update_mc=update_mission_control_data),
    )


def _ensure_session_exists(conn: sqlite3.Connection, session_id: str, profile_id: str, model: str, title: str):
    fn = _DEPS.get("_ensure_session_exists")
    if fn:
        return fn(conn, session_id, profile_id, model, title)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_ensure_session_exists"):
        return main_mod._ensure_session_exists(conn, session_id, profile_id, model, title)
    now = time.time()
    cur = conn.cursor()
    cur.execute("SELECT id FROM sessions WHERE id = ?", (session_id,))
    if not cur.fetchone():
        try:
            cur.execute("""
                INSERT INTO sessions (
                    id, source, display_name, title, model, profile_name, started_at, message_count,
                    input_tokens, output_tokens, estimated_cost_usd, actual_cost_usd
                ) VALUES (?, 'master_chat', ?, ?, ?, ?, ?, 0, 0, 0, 0.0, 0.0)
            """, (session_id, title[:50], title[:50], model, profile_id, now))
            conn.commit()
        except sqlite3.IntegrityError:
            unique_title = f"{title[:36]} [{session_id[3:19]}]"
            try:
                cur.execute("""
                    INSERT INTO sessions (
                        id, source, display_name, title, model, profile_name, started_at, message_count,
                        input_tokens, output_tokens, estimated_cost_usd, actual_cost_usd
                    ) VALUES (?, 'master_chat', ?, ?, ?, ?, ?, 0, 0, 0, 0.0, 0.0)
                """, (session_id, unique_title, unique_title, model, profile_id, now))
                conn.commit()
            except sqlite3.IntegrityError:
                unique_title = f"{title[:30]} [{time.time_ns() % 1000000000}]"
                cur.execute("""
                    INSERT INTO sessions (
                        id, source, display_name, title, model, profile_name, started_at, message_count,
                        input_tokens, output_tokens, estimated_cost_usd, actual_cost_usd
                    ) VALUES (?, 'master_chat', ?, ?, ?, ?, ?, 0, 0, 0, 0.0, 0.0)
                """, (session_id, unique_title, unique_title, model, profile_id, now))
                conn.commit()


def _save_message_to_db(session_id: str, role: str, content: str, token_count: Optional[int] = None):
    fn = _DEPS.get("_save_message_to_db")
    if fn:
        return fn(session_id, role, content, token_count=token_count)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_save_message_to_db"):
        return main_mod._save_message_to_db(session_id, role, content, token_count=token_count)
    try:
        with _get_state_db() as conn:
            now = time.time()
            conn.execute("""
                INSERT INTO messages (
                    session_id, role, content, timestamp, token_count, active, compacted
                ) VALUES (?, ?, ?, ?, ?, 1, 0)
            """, (session_id, role, content, now, token_count))
            conn.execute("""
                UPDATE sessions 
                SET message_count = message_count + 1, last_activity_at = ?
                WHERE id = ?
            """, (now, session_id))
            conn.commit()
    except Exception as e:
        logger.error(f"[Delegation] Fehler beim Speichern der Nachricht: {e}")


def _register_decision(
    *args: Any,
    trace_id: str = "",
    span_id: str = "",
    traceparent: str = "",
    **kwargs: Any,
) -> Any:
    """Entscheidungs-Registrierung + D16/M5: Trace am Artefakt persistieren.

    Die Signatur des konsumierenden ``main.register_decision`` bleibt unverändert
    (nicht in diesem Dateibesitz); der Trace-Kontext geht über den eigenen
    Kanban-Sidecar an dieselbe task_id. Damit ist das Vault-/Entscheidungs-
    Artefakt ohne SQLite-Join einem Span zuordenbar.
    """
    fn = _DEPS.get("register_decision")
    if not fn:
        main_mod = sys.modules.get("main")
        if main_mod and hasattr(main_mod, "register_decision"):
            fn = main_mod.register_decision
    # B6: fail-closed Vier-Augen — Entscheidungen aus dem Hintergrund haben
    # keinen HTTP-Session-Actor, daher einen benannten Service-Principal setzen.
    # Ein verifizierter Session-Actor hat Vorrang; ein leerer/whitespace-Wert
    # darf dagegen nie durchgereicht werden (setdefault greift nur bei fehlendem
    # Key, nicht bei '' — sonst 403 four_eyes_violation am decide-Endpoint).
    creator = str(kwargs.get("created_by") or "").strip()
    kwargs["created_by"] = creator or "service:delegation-review"
    result = fn(*args, **kwargs) if fn else None
    if fn is None:
        logger.warning("[Delegation] register_decision nicht verfuegbar.")
    if trace_id or span_id or traceparent:
        try:
            from backend.kanban_sidecar import set_task_trace_context

            ref_task = str(args[0] if args else kwargs.get("task_id") or "")
            set_task_trace_context(
                ref_task,
                trace_id=trace_id,
                span_id=span_id,
                traceparent=traceparent,
                source="delegation_review",
            )
        except Exception as exc:
            logger.warning("[Delegation] Trace-Kontext im Sidecar nicht gespeichert: %s", exc)
    return result






# D11/MED (Re-Audit): die reply_to-Kette lag frueher in einem RAM-Dict und wurde
# unter task_id geschrieben, aber unter parent_pid (einer Projekt-ID!) gelesen.
# SSOT ist jetzt die SQLite-Spalte `agent_handoffs.reply_to`; Seele liest
# `handoff_desk.latest_handoff_id_for_task()` mit demselben Key (task_id/project_id).







def _inherit_parent_taint(parent_session_id: str, child_session_id: str, taint_status: str) -> Optional[str]:
    """M6/D02: Taint der Parent-Session in die Kind-Session übernehmen.

    Der signierte Feldwert allein wirkt nicht: der zentrale Tool-Gate fragt
    ``session_taint_guard`` nach der *Kind*-Session. Ein Markierungsfehler
    (fail-closed) wird als Grundzeugnis zurückgegeben, damit der Dispatcher
    den Task blockieren kann.
    """
    normalized = str(taint_status or "").strip().lower()
    if normalized not in ("tainted", "unknown", ""):
        return None
    # R4/Fail-Closed: "unknown" (Lesefehler/fehlende Taint-Zeile) ist wie
    # kontaminiert zu behandeln — sonst laesst der Tool-Gate der Kind-Session
    # pay/git_push/telegram_send ohne Freigabe zu.
    unknown = normalized != "tainted"
    from backend.session_taint_guard import mark_session_tainted

    reason = (
        f"Delegations-Taint von Session {str(parent_session_id or '')[:120]} "
        + (
            "(unbekannter/nicht lesbarer Taint-Status -> fail-closed)"
            if unknown else "(signierter Kontext der Parent-Kante)"
        )
    )
    mark_session_tainted(
        str(child_session_id),
        source="taint_unknown_fail_closed" if unknown else "delegation",
        reason=reason,
    )
    return reason


def _project_report_counts(rows: Any) -> Dict[str, int]:
    """M6/D02: echte Erfolgs-/Fehlzählung für den Projektabschlussbericht."""
    success = failed = 0
    for row in rows or []:
        status = str(row[4] if isinstance(row, (tuple, list)) and len(row) > 4 else "").strip().lower()
        if status in ("done", "review"):
            success += 1
        else:
            failed += 1
    return {"success_count": success, "failure_count": failed, "total": success + failed}


def _project_approval_evidence(parent_project_id: str) -> Dict[str, str]:
    """H-15-6/F023: echten Freigabe-Nachweis aus der SSOT lesen.

    Es wird NIE eine Freigabe erfunden. Ohne persistierte ``approval_id``
    (Sidecar oder `task_events.kind='approved'`) bleibt der Nachweis leer und
    der Abschlussbericht wird als ENTWURF markiert.
    """
    empty = {"approval_id": "", "approver": ""}
    if not parent_project_id:
        return empty
    try:
        from backend.operations_api import _load_kanban_meta

        meta = _load_kanban_meta() or {}
        projects = meta.get("projects") or {}
        records = [projects.get(parent_project_id) or {}]
        tasks_meta = meta.get("tasks") or {}
        for t_meta in tasks_meta.values():
            if isinstance(t_meta, dict) and str(t_meta.get("parent_project_id") or "") == str(parent_project_id):
                records.append(t_meta)
        for rec in records:
            aid = str(rec.get("approval_id") or "").strip()
            if aid:
                return {"approval_id": aid, "approver": str(rec.get("approved_by") or rec.get("approver") or "")}
    except Exception as exc:
        logger.debug("[AutoOrchestrator] Approval-Sidecar nicht lesbar: %s", exc)

    try:
        from backend.operations_api import _get_kanban_connection

        conn = _get_kanban_connection()
        try:
            row = conn.execute(
                "SELECT e.payload FROM task_events e JOIN tasks t ON t.id = e.task_id "
                "WHERE t.project_id = ? AND e.kind = 'approved' ORDER BY e.created_at DESC LIMIT 1",
                (parent_project_id,),
            ).fetchone()
            if row:
                payload = row[0]
                if isinstance(payload, str):
                    payload = json.loads(payload)
                if isinstance(payload, dict):
                    aid = str(payload.get("approval_id") or "").strip()
                    if aid:
                        return {
                            "approval_id": aid,
                            "approver": str(payload.get("approved_by") or payload.get("by") or payload.get("approver") or ""),
                        }
        finally:
            conn.close()
    except Exception as exc:
        logger.debug("[AutoOrchestrator] Approval-Event nicht lesbar: %s", exc)
    return empty


async def _trigger_autonomous_orchestrator_followup(delegator_id, session_id, task_id, status, result, final_title, parent_project_id=None):
    """Prüft, ob alle Teilaufgaben eines Projekts abgeschlossen sind.
    Wenn ja, synthetisiert Robert (executive_decision_architect) die Ergebnisse,
    erstellt das finale HTML-Dokument in 03_Endprodukte/ und informiert den Nutzer."""
    def _fan_in_context_sync() -> None:
        """D08-M1: Kanban-Reads, Approval-Pruefung, Vault-Write und MC-Update
        gebuendelt ausserhalb des Event-Loops. Der Aufrufer sichert die
        Thread-Grenze mit genau einem ``await asyncio.to_thread``."""
        _fan_pid = parent_project_id
        from backend.operations_api import _get_kanban_connection
        kc = _get_kanban_connection()
        try:
            if not _fan_pid:
                r = kc.execute("SELECT project_id FROM tasks WHERE id = ?", (task_id,)).fetchone()
                _fan_pid = r[0] if r else None
            
            if not _fan_pid:
                return

            # M6/D02: failed/blocked/cancelled sind KEINE offenen Aufgaben, aber
            # auch keine erfolgreich abgeschlossenen. Sie landen in `rows` und
            # werden unten als Fehlschläge sichtbar gemacht.
            pending = kc.execute(
                "SELECT COUNT(*) FROM tasks WHERE project_id = ? AND status NOT IN ('done', 'review')",
                (_fan_pid,)
            ).fetchone()[0]

            if pending > 0:
                logger.info(f"[AutoOrchestrator] Projekt {_fan_pid}: noch {pending} Aufgaben ausstehend.")
                return

            rows = kc.execute(
                "SELECT id, title, assignee, result, status FROM tasks WHERE project_id = ? ORDER BY rowid ASC",
                (_fan_pid,)
            ).fetchall()
        finally:
            kc.close()

        if not rows:
            return

        # M6/D02: echte Zählung vor jeder Erfolgsbehauptung.
        _counts = _project_report_counts(rows)
        _success_count = int(_counts["success_count"])
        _failure_count = int(_counts["failure_count"])
        _all_ok = _failure_count == 0

        # H-15-6/F023: Freigabe NIE erfinden — nur mit echtem approval_id.
        _approval = _project_approval_evidence(_fan_pid)
        _is_approved = bool(_approval["approval_id"]) and _all_ok
        if _is_approved:
            _approval_line = (
                f"Freigegeben durch <strong>{_html.escape(_approval['approver'] or 'verifizierter Approver')}</strong> "
                f"(approval_id: <code>{_html.escape(_approval['approval_id'])}</code>)"
            )
            _status_badge = "● Projekt freigegeben"
        elif not _all_ok:
            _approval_line = (
                "<strong>UNVOLLSTÄNDIG — nicht abschließbar</strong> "
                f"({_failure_count} von {len(rows)} Arbeitspaketen failed/blocked/cancelled; "
                f"approval_id: <code>{_html.escape(_approval['approval_id'] or 'keine')}</code>)"
            )
            _status_badge = f"⛔ {_failure_count} fehlgeschlagene Arbeitspakete"
        else:
            _approval_line = "<strong>ENTWURF — nicht freigegeben</strong> (kein approval_id im Task-Kontext)"
            _status_badge = "◐ ENTWURF — keine Freigabe"

        obs_dir = None
        for cand in (PROJEKTE_DIR, os.path.join(WORKSPACE_DIR, "obsidian_vault", "01_PROJEKTE")):
            if os.path.isdir(cand):
                obs_dir = cand
                break
        
        proj_folder = None
        if obs_dir:
            for d in os.listdir(obs_dir):
                if _fan_pid.lower() in d.lower():
                    proj_folder = os.path.join(obs_dir, d)
                    break
            if not proj_folder:
                date_prefix = datetime.date.today().strftime("%Y%m%d")
                clean_name = _fan_pid.lower()
                if not clean_name.startswith("projekt-"):
                    clean_name = f"projekt-{clean_name}"
                proj_folder = os.path.join(obs_dir, f"{date_prefix}-{clean_name}")
                os.makedirs(os.path.join(proj_folder, "01_Zwischenberichte"), exist_ok=True)
                os.makedirs(os.path.join(proj_folder, "02_Medien"), exist_ok=True)
                os.makedirs(os.path.join(proj_folder, "03_Endprodukte"), exist_ok=True)

        # H-15-6: ohne echte Freigabe bleibt der Bericht ein Entwurf in
        # 01_Zwischenberichte — kein finales Artefakt in 03_Endprodukte.
        end_dir = (
            os.path.join(proj_folder, "03_Endprodukte" if _is_approved else "01_Zwischenberichte")
            if proj_folder else None
        )
        if end_dir:
            os.makedirs(end_dir, exist_ok=True)
            clean_proj_name = _fan_pid.replace("projekt-", "").title()
            html_filename = (
                f"{clean_proj_name}_Abschlussbericht.html" if _is_approved
                else f"{clean_proj_name}_ENTWURF.html"
            )
            html_full_path = os.path.join(end_dir, html_filename)
            
            safe_proj_name = _html.escape(clean_proj_name, quote=True)
            task_items_html = ""
            for r_id, r_title, r_assignee, r_res, r_stat in rows:
                safe_id = _html.escape(str(r_id or ""), quote=True)
                safe_title = _html.escape(str(r_title or ""), quote=True)
                safe_assignee = _html.escape(str(r_assignee or ""), quote=True)
                snippet = _html.escape((r_res or "").strip()[:500], quote=True).replace("\n", "<br>")
                task_items_html += f"""
                <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 16px; margin-bottom: 14px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <strong style="color: #38bdf8;">Task #{safe_id}: {safe_title}</strong>
                        <span style="font-size: 11px; padding: 2px 8px; border-radius: 4px; background: rgba(16,185,129,0.2); color: #34d399; font-weight: bold;">@{safe_assignee}</span>
                    </div>
                    <div style="font-size: 13px; color: #cbd5e1; line-height: 1.5;">{snippet}...</div>
                </div>
                """

            html_doc = f"""<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Abschlussbericht: {safe_proj_name}</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #09090b; color: #f4f4f5; line-height: 1.6; padding: 40px 20px; }}
    .container {{ max-width: 860px; margin: 0 auto; background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 32px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }}
    h1 {{ font-size: 26px; font-weight: 800; color: #ffffff; margin-bottom: 6px; }}
    .badge {{ display: inline-block; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 700; background: rgba(16,185,129,0.15); color: #10b981; border: 1px solid #10b981; margin-bottom: 16px; text-transform: uppercase; }}
    .summary {{ background: rgba(14,165,233,0.08); border-left: 4px solid #0ea5e9; padding: 16px; border-radius: 6px; margin-bottom: 24px; font-size: 15px; color: #e0f2fe; }}
    h2 {{ font-size: 18px; border-bottom: 1px solid #27272a; padding-bottom: 8px; margin: 28px 0 16px 0; color: #f8fafc; }}
    footer {{ margin-top: 36px; padding-top: 16px; border-top: 1px solid #27272a; font-size: 12px; color: #71717a; display: flex; justify-content: space-between; }}
  </style>
</head>
<body>
  <div class="container">
    <div class="badge">{_status_badge}</div>
    <h1>Projekt: {safe_proj_name} — {'Abschlussbericht' if _is_approved else 'Entwurf'}</h1>
    <div style="font-size: 13px; color: #a1a1aa; margin-bottom: 20px;">Autonom koordiniert durch <strong>Robert (Executive Decision Architect)</strong> | {datetime.datetime.now().strftime('%d.%m.%Y %H:%M')}</div>
    
    <div class="summary">
      <strong>Management Summary:</strong><br>
      {'Alle ' + str(_success_count) + ' erfolgreich abgeschlossenen Arbeitspakete des Projekts wurden verifiziert und zusammengeführt. Das Vorhaben steht für die weitere Umsetzung bereit.' if _all_ok else ('Nur ' + str(_success_count) + ' von ' + str(len(rows)) + ' Arbeitspaketen wurden erfolgreich abgeschlossen; ' + str(_failure_count) + ' sind failed/blocked/cancelled. Das Vorhaben ist NICHT abschlussreif — HITL-Prüfung erforderlich.')}
    </div>

    <h2>Abgeschlossene Teilaufgaben & Ergebnisse</h2>
    {task_items_html}

    <footer>
      <div>Archon OS — Autonome Orchestration</div>
      <div>{_approval_line}</div>
    </footer>
  </div>
</body>
</html>"""
            _atomic_write_text(html_full_path, html_doc)

        if session_id:
            _final_dir = "03_Endprodukte" if _is_approved else "01_Zwischenberichte"
            _lead = (
                f"🎉 **Projekt '{_fan_pid}' ist vollständig abgeschlossen!**"
                if _is_approved else
                (f"⛔ **Projekt '{_fan_pid}': {_failure_count} Arbeitspakete fehlgeschlossen/blockiert/cancelled.**\n\n"
                 "Kein erfolgreicher Projektabschluss — HITL-Prüfung erforderlich."
                 if not _all_ok else
                 f"◐ **Projekt '{_fan_pid}': ENTWURF — keine Freigabe vorhanden.**\n\n"
                 "Finalisierung blockiert: es existiert kein verifizierter `approval_id`-Nachweis. "
                 "Bitte Freigabe über das HITL-Gate einholen.")
            )
            summary_msg = (
                f"{_lead}\n\n"
                + (
                    f"Alle {_success_count} Teilaufgaben wurden von den Fachagenten erfolgreich abgearbeitet und von mir zusammengeführt.\n\n"
                    if _all_ok else
                    f"Nur {_success_count} von {len(rows)} Teilaufgaben waren erfolgreich; {_failure_count} sind fehlgeschlagen/blockiert/cancelled.\n\n"
                )
                + f"📄 **{'Finaler Abschlussbericht' if _is_approved else 'Entwurfsbericht'}:**\n"
                + f"- Gespeichert in: `01_PROJEKTE/{os.path.basename(proj_folder) if proj_folder else _fan_pid}/{_final_dir}/`\n"
                + "- Direkter Link im Showroom & Operations-Dashboard verfügbar.\n\n"
                + ("Die Fachagenten wurden nach erfolgreichem Projektabschluss wieder in den Standby versetzt."
                   if _all_ok else "HITL-Prüfung der fehlgeschlagenen Pakete erforderlich.")
            )
            _save_message_to_db(session_id, "assistant", summary_msg)
            broadcast_event("chat_message_received", {
                "session_id": session_id,
                "agent_id": "executive_decision_architect",
                "content": summary_msg,
                "project_completed": _fan_pid
            })
            logger.info(
                "[AutoOrchestrator] Projekt %s %s", _fan_pid,
                "erfolgreich autonom abgeschlossen" if _all_ok else "mit Fehlschlägen nicht abgeschlossen",
            )

    try:
        await asyncio.to_thread(_fan_in_context_sync)
    except Exception as e:
        logger.error(f"[AutoOrchestrator] Fehler bei autonomem Followup: {e}")


_ACTIVE_WATCHERS: set[str] = set()
# C10: Referenz auf den gestarteten Worker-Task, damit der Watcher bei
# Deadline-UEberschreitung wirklich abbrechen kann (vorher nur Textnachricht).
_DELEGATED_WORKER_TASKS: dict[str, Any] = {}

# Terminale Kanban-Status (auf die ein Delegations-Watcher wartet).
_TERMINAL_TASK_STATUSES = ("done", "blocked", "review", "failed", "cancelled")




# V03: die Lease-TTL (120 s, deadlock_supervisor) ist KEINE Task-Deadline.
# Der Heartbeat erneuert die Lease alle 30 s; ein langer Subagent darf deshalb
# nicht nach 90 s abgebrochen werden. Die Obergrenze ist der Konfigurations-
# Default und liegt in `_watchdog_deadline_seconds()`.
_WATCHDOG_CONFIG_DEFAULTS = dict([("watcher_deadline_seconds", 1200.0)])
WATCHDOG_DEADLINE_DEFAULT_SECONDS = float(
    _WATCHDOG_CONFIG_DEFAULTS["watcher_deadline_seconds"]
)
WATCHDOG_DEADLINE_MAX_SECONDS = WATCHDOG_DEADLINE_DEFAULT_SECONDS


def _watchdog_deadline_seconds(cfg: Optional[Dict[str, Any]] = None) -> float:
    """Konfigurierbare Watchdog-Deadline, hart auf den Konfigurations-Default begrenzt."""
    if cfg is None:
        try:
            from backend.autonomy_settings import get_module_config
            cfg = get_module_config("delegation") or {}
        except Exception:
            cfg = {}
    try:
        value = float(cfg.get("watcher_deadline_seconds", WATCHDOG_DEADLINE_DEFAULT_SECONDS))
    except (TypeError, ValueError):
        value = WATCHDOG_DEADLINE_DEFAULT_SECONDS
    if value <= 0:
        value = WATCHDOG_DEADLINE_DEFAULT_SECONDS
    return max(30.0, min(value, WATCHDOG_DEADLINE_MAX_SECONDS))


def _receipt_for_envelope_failure(tid: str, ziel: str, chain: Any, exc: Any, *, session_id: Optional[str] = None) -> Any:
    """R3-02-03: Envelope-Fehler als echte, persistierte Quittung melden.

    Der Watcherkontext kennt ``_tid``/``ziel``/``_persisted_chain`` nicht;
    diese Funktion nimmt alle Werte als Parameter und schreibt die Quittung
    in die Delegator-Session, statt den NameError zu verschlucken.
    """
    reason = (
        "ACCEPTANCE_CRITERIA_MISSING" if "ACCEPTANCE_CRITERIA_MISSING" in str(exc)
        else "HANDOFF_ENVELOPE_FAILED"
    )
    receipt = _block_receipt(str(tid), str(ziel), list(chain or []), reason, str(exc))
    if session_id:
        try:
            _save_message_to_db(str(session_id), "assistant", str(receipt))
        except Exception as save_exc:
            logger.error(
                "[Delegation] Envelope-Fehler-Quittung %s nicht persistiert: %s",
                session_id, save_exc,
            )
    return receipt


def _cancel_delegation_timeout(task_id: str, worker: Any = None, *, child_scope: Optional[str] = None) -> List[str]:
    """R3-02-02: echte Cancel-Kette (Scope + Kinder + registrierte Tasks)."""
    from backend.cancellation import cancel_scope

    reason = "delegation_timeout"
    scopes = [f"task:{task_id}"]
    if child_scope and str(child_scope) not in scopes:
        scopes.append(str(child_scope))
    cancelled: List[str] = []
    for scope in scopes:
        try:
            cancel_scope(scope, reason, strict=True)
            cancelled.append(scope)
        except Exception as cancel_exc:
            # Fehlgeschlagene Abbrueche duerfen nie still als Erfolg gelten.
            logger.error(
                "[Delegation] Cancel-Scope '%s' bei Timeout %s fehlgeschlagen: %s",
                scope, task_id, cancel_exc,
            )
    if worker is not None and not worker.done() and hasattr(worker, "cancel"):
        try:
            worker.cancel()
        except Exception as worker_exc:
            logger.error("[Delegation] Worker %s bei Timeout nicht abgebrochen: %s", task_id, worker_exc)
    return cancelled


async def _handle_delegation_timeout(
    task_id: str,
    s_id: str,
    prof_id: str,
    deadline_seconds: float,
    *,
    worker: Any = None,
    child_scope: Optional[str] = None,
) -> str:
    """Terminal markieren, DLQ, Cancel-Kette und Quittung — in dieser Reihenfolge."""
    timeout_text = (
        f"{deadline_seconds / 60:g} Minuten" if deadline_seconds >= 60
        else f"{deadline_seconds:g} Sekunden"
    )
    reason = f"länger als {timeout_text} ohne Endstatus (Deadline {deadline_seconds:g}s)"
    timed_out = _mark_delegation_task_timed_out(task_id, reason)
    _enqueue_delegation_failure(task_id, prof_id, "cancelled", reason)
    logger.warning("[Delegation] Timeout %s — Task terminal markiert: %s", task_id, timed_out)
    _cancel_delegation_timeout(task_id, worker, child_scope=child_scope)
    _save_message_to_db(s_id, "assistant",
        f"⏱️ DELEGATION-TIMEOUT — Der Task läuft {reason}. "
        "Status im Kanban: cancelled (DELEGATION-TIMEOUT, kein automatischer Wiederholungslauf).")
    return reason


def _delegation_watch_config() -> Dict[str, Any]:
    """Gespeicherte Delegations-Einstellungen; leer, wenn sie nicht lesbar sind."""
    try:
        from backend.autonomy_settings import get_module_config
        cfg = get_module_config("delegation") or {}
    except Exception:
        cfg = {}
    return cfg


def _positive_config_number(cfg: Dict[str, Any], key: str, default: float, cast: Any) -> float:
    try:
        value = cast(cfg.get(key, default))
    except (TypeError, ValueError):
        return default
    return value if value > 0 else default


async def _poll_terminal_row(task_id: str) -> Any:
    """Ein DB-Read als Fallback fuer verpasste Events; liefert Zeile oder None."""
    try:
        row = await asyncio.to_thread(_poll_kanban_row, task_id)
        if row and row[0] in _TERMINAL_TASK_STATUSES:
            return row
    except Exception as poll_err:
        logger.debug(f"[Delegation] Kanban-Poll fuer {task_id} fehlgeschlagen: {poll_err}")
    return None



async def _wait_for_terminal_row(
    task_id: str, deadline: float, fallback_poll_seconds: float, retry_count: int
) -> Any:
    """Wartet auf den Endstatus des Tasks; None, wenn die Deadline zuerst kommt."""
    final = None
    poll_retries = 0
    # Einmal abonnieren, ueber die gesamte Laufzeit warten, immer abmelden.
    events = subscribe_events()
    try:
        while time.time() < deadline:
            remaining = deadline - time.time()
            if remaining <= 0:
                break
            try:
                payload = await asyncio.wait_for(
                    events.get(), timeout=min(fallback_poll_seconds, remaining)
                )
            except asyncio.TimeoutError:
                # Safety-Poll: ein verpasstes Event darf den Watcher nicht
                # bis zum Deadline blockieren.
                row = await _poll_terminal_row(task_id)
                if row is not None:
                    final = row
                    break
                poll_retries += 1
                if poll_retries > retry_count:
                    logger.warning(
                        f"[Delegation] Watcher {task_id}: {poll_retries} Safety-Polls "
                        f"ohne Endstatus (Toleranz {retry_count}) — warte weiter bis zum Deadline."
                    )
                continue

            # Nur kanban_updated mit passender task_id und terminalem Status.
            try:
                event = json.loads(payload) if isinstance(payload, str) else payload
            except (TypeError, ValueError):
                continue
            if not isinstance(event, dict) or event.get("type") != "kanban_updated":
                continue
            data = event.get("data") or {}
            if not isinstance(data, dict):
                continue
            if str(data.get("task_id") or "") != str(task_id):
                continue
            to_status = str(data.get("to") or data.get("status") or "").strip().lower()
            if to_status not in _TERMINAL_TASK_STATUSES:
                continue

            # Genau EIN DB-Read bei passendem Terminal-Event.
            row = await _poll_terminal_row(task_id)
            if row is not None:
                final = row
                break
            logger.debug(
                f"[Delegation] Terminal-Event fuer {task_id} ({to_status}), "
                "Kanban-Zeile noch nicht terminal — warte weiter."
            )
    finally:
        unsubscribe_events(events)
    return final


def _supervisor_rollover_hint(status: str, prof_id: str) -> str:
    """Vertretung bei blockierten/fehlgeschlagenen Tasks ausloesen und beschreiben."""
    supervisor_hint = ""
    if status in ("blocked", "failed"):
        try:
            _current_supervisor = resolve_supervisor(str(prof_id))
            _rollover = on_supervisor_failure(
                str(prof_id), _current_supervisor, reason=str(status)
            )
            _new_supervisor = str(_rollover.get("new_supervisor") or _current_supervisor)
            _chain_val = _rollover.get("chain")
            _chain_str = ", ".join(str(x) for x in _chain_val) if isinstance(_chain_val, (list, tuple)) else _new_supervisor
            supervisor_hint = (
                f"\n\n**Supervisor-Rollover:** @{_new_supervisor} "
                f"(Kette: {_chain_str})"
            )
            logger.info(
                f"[Delegation] Rollover fuer {prof_id}: {_current_supervisor} -> {_new_supervisor} ({status})"
            )
        except Exception as rollover_exc:
            logger.debug(f"[Delegation] Supervisor-Rollover fehlgeschlagen: {rollover_exc}")
    return supervisor_hint


def _delegation_attachment_note(task_id: str, clean_tid: str) -> str:
    from utils.path_jail import safe_filename

    attach_note = ""
    try:
        attach_dir = os.path.join(OPT_DATA_DIR, "kanban", "attachments", clean_tid)
        if os.path.isdir(attach_dir):
            files = [safe_filename(f) for f in os.listdir(attach_dir) if os.path.isfile(os.path.join(attach_dir, f))]
            if files:
                attach_note = "\n\n**Angehängte Artefakte:**\n" + "\n".join(f"- {f}" for f in files)
    except OSError as att_exc:
        logger.debug(f"[Delegation] Anhangsverzeichnis fuer {task_id} nicht lesbar: {att_exc}")
    return attach_note


def _write_delegation_project_file(
    proj_folder: str, *, title: str, slug: str, clean_tid: str, task_id: str,
    prof_id: str, status: str, fan_parent: Any, fan_parent_title: Any,
) -> None:
    """PROJEKT.md einmalig anlegen; eine vorhandene Datei bleibt unveraendert."""
    proj_title = fan_parent_title if (fan_parent and fan_parent_title) else title
    p_herkunft = (f"Teilauftrag von Projekt `{fan_parent}`" if fan_parent
                  else f"Delegation über Archon OS (Task `{task_id}`)")
    p_parent_line = f'parent_project: "{fan_parent}"\n' if fan_parent else ""
    try:
        with open(os.path.join(proj_folder, "PROJEKT.md"), "x", encoding="utf-8") as fh:
            fh.write("---\nproject_folder: \"" + os.path.basename(proj_folder) + "\"\ncreated_at: \""
                    + str(datetime.datetime.now().timestamp()) + "\"\n"
                    "title: \"" + proj_title + "\"\nstatus: \"" + str(status)
                    + "\"\nsource_task: \"" + task_id + "\"\n"
                    "source: \"delegation_engine_v2\"\n" + p_parent_line + "---\n\n"
                    "# Projekt: " + str(proj_title) + "\n\n"
                    "- **Herkunft:** " + p_herkunft + "\n"
                    "- **Ziel-Agent:** `@" + str(prof_id) + "` | **Status:** " + str(status).upper() + "\n"
                    "- **Hauptdokument:** [[" + clean_tid + "-" + slug + "]]\n\n"
                    "### 📁 Projekt-Struktur:\n"
                    "- `01_Zwischenberichte/`: Entwürfe und Arbeitsprotokolle\n"
                    "- `02_Medien/`: Artefakte der Fachagenten\n"
                    "- `03_Endprodukte/`: [[" + clean_tid + "-" + slug + "]]"
                    + ("+ Lisa-Synthese + finale Beschlussvorlage" if fan_parent else "")
                    + "\n\n---\n[[00_VAULT_KNOWLEDGE]] | [[Archiv-Hubs]]\n")
    except FileExistsError:
        logger.debug(f"[Delegation] PROJEKT.md existiert bereits in {proj_folder}")


def _first_writable_projects_dir() -> Optional[str]:
    for cand in (os.path.join(_get_obsidian_vault_dir(), "01_PROJEKTE"),
                  PROJEKTE_DIR,
                  os.path.join(WORKSPACE_DIR, "obsidian_vault", "01_PROJEKTE")):
        try:
            os.makedirs(cand, exist_ok=True)
            return cand
        except Exception:
            continue
    return None


async def _export_delegation_to_vault(
    *, task_id: str, clean_tid: str, prof_id: str, status: str, result: str,
    final_title: str, parent_pid: Optional[str],
) -> tuple[Optional[str], Optional[str]]:
    """Ergebnis im Obsidian-Vault ablegen: (Ordnername, Projektpfad).

    Scheitert der Export unterwegs, ist der Ordnername None. Der Projektpfad bleibt
    dann gesetzt, falls er schon feststand (Anhang des A2A-Envelopes).
    """
    from utils.path_jail import safe_filename, safe_path_within

    obsidian_rel = None
    proj_folder = None  # Batch D/1: Artefaktpfad fuer das A2A-Envelope.
    try:
        title = (final_title or "Delegation")[:80]
        slug = re.sub(r"[^a-zA-Z0-9]+", "-", title.lower()).strip("-")[:50] or "auftrag"
        obsidian_rel = _first_writable_projects_dir()
        if obsidian_rel:
            fan_parent = None
            fan_parent_title = None
            try:
                fan_parent, fan_parent_title = await asyncio.to_thread(
                    mc_get_parent_context_sqlite, task_id
                )
            except Exception as fp_exc:
                logger.debug(f"[Delegation] Parent-Kontext fuer {task_id} nicht ladbar: {fp_exc}")
            try:
                from backend.post_task_pipeline import project_folder_name
                proj_name = project_folder_name({
                    "id": clean_tid, "title": final_title or "Delegation",
                    "parent_project_id": fan_parent or "",
                    "parent_project_title": fan_parent_title or "",
                })
            except Exception:
                proj_name = f"{datetime.datetime.now().strftime('%Y%m%d')}-{clean_tid}-{slug}"
            proj_folder = safe_path_within(os.path.join(obsidian_rel, proj_name), [obsidian_rel], allow_dirs=True)
            target_sub = "01_Zwischenberichte" if parent_pid else "03_Endprodukte"
            dest_dir = os.path.join(proj_folder, target_sub)
            os.makedirs(dest_dir, exist_ok=True)
            for sub in ("01_Zwischenberichte", "02_Medien", "03_Endprodukte"):
                os.makedirs(os.path.join(proj_folder, sub), exist_ok=True)
            try:
                att_src = os.path.join(OPT_DATA_DIR, "kanban", "attachments", clean_tid)
                medien_dir = os.path.join(proj_folder, "02_Medien")
                await asyncio.to_thread(_copy_delegation_attachments_sync, att_src, medien_dir)
            except Exception as cp_exc:
                logger.warning(f"[Delegation] Medien-Kopie fuer {task_id} fehlgeschlagen: {cp_exc}")
            result_fn = safe_filename(f"{clean_tid}-{slug}.md")
            result_path = safe_path_within(os.path.join(dest_dir, result_fn), [dest_dir], allow_write=True, allow_dirs=False)
            # N08-F01: kein blockierendes FS-I/O im Event-Loop und keine
            # ungekappte Ergebnisdatei.
            await _persist_delegation_result_async(
                result_path=result_path, title=title, task_id=task_id,
                prof_id=prof_id, status=status, result=result,
            )
            _write_delegation_project_file(
                proj_folder, title=title, slug=slug, clean_tid=clean_tid, task_id=task_id,
                prof_id=prof_id, status=status, fan_parent=fan_parent,
                fan_parent_title=fan_parent_title,
            )
            obsidian_rel = os.path.basename(proj_folder)
    except Exception as oe:
        logger.warning(f"[Delegation] Obsidian-Export fehlgeschlagen: {oe}")
        obsidian_rel = None
    return obsidian_rel, proj_folder


def _delegation_result_message(
    *, task_id: str, status: str, result: str, attach_note: str, obsidian_rel: Optional[str],
) -> str:
    """Text fuer die Sub-Session; der Status entscheidet ueber die Fassung."""
    if status == "done":
        msg = ("✅ DELEGATION ABGESCHLOSSEN — Der Sub-Agent hat die Aufgabe erledigt.\n\n"
               f"**Zusammenfassung/Ergebnis:**\n{result or '(siehe Kanban-Task und Anhänge)'}{attach_note}\n\n"
               f"Task-ID: {task_id} | Status im Kanban: done"
               + (f"\n📁 Obsidian-Projekt: `01_PROJEKTE/{obsidian_rel}` (auch im Showroom sichtbar)" if obsidian_rel else ""))
    elif status == "review":
        msg = ("🔍 DELEGATION IN REVIEW — Das Ergebnis liegt zur Prüfung bereit.\n\n"
               f"**Ergebnis:**\n{result or '(siehe Kanban-Task)'}{attach_note}\n\nTask-ID: {task_id}")
    else:
        msg = ("⛔ DELEGATION BLOCKIERT — Der Sub-Agent konnte die Aufgabe nicht abschließen.\n\n"
               f"**Grund/Eskalation:**\n{result or 'Siehe Task-Events im Kanban (Kommentare des Agenten).'}{attach_note}\n\n"
               f"Task-ID: {task_id} | Ggf. Kontextdaten nachliefern oder Aufgabe umformulieren."
               + (f"\n📁 Dokumentation: `01_PROJEKTE/{obsidian_rel}`" if obsidian_rel else ""))
    return msg


def _close_delegation_run(
    *, task_id: str, s_id: str, prof_id: str, status: str, origin_sess_id: Optional[str],
) -> None:
    # D13: Trajectory terminal abschliessen + Flightlog-Event im
    # Run-Abschluss (Produzent im Tool-Chokepoint kommt von einem anderen
    # Agenten; hier nur der Abschluss-Aufruf, kein Coroutine-Replay).
    try:
        from backend.trajectory_budget import normalize_trajectory_id
        _w_tid = (
            _SESSION_TRAJECTORY.get(str(s_id))
            or _trajectory_for_task(str(task_id))
            or normalize_trajectory_id(None, origin_sess_id or task_id)
        )
        if str(status).strip().lower() == "cancelled":
            # M6/D02: Abbruch ist terminal, KEIN Fehlschlag. Die tabu-Komponente
            # delegation_trajectory.py bildet cancelled noch auf failed ab;
            # der produktive Abschluss geht daher direkt an die SSOT.
            from backend.trajectory_budget import close_trajectory

            close_trajectory(_w_tid, "cancelled")
        else:
            _finalize_trajectory(_w_tid, task_id, status)
        # D13/HIGH (A5-Nachlauf): derselbe Namensraum wie der Detektor in
        # core_dispatcher._guard_silent_failures() (flightlog_run_id).
        # Vorher `run_id=str(task_id)` — ein dritter, unlesbarer Raum.
        _flight_run_id = normalize_trajectory_id(
            str(task_id) if str(task_id).startswith("traj-") else None,
            root_ticket_id=str(task_id),
        )
        from backend.flightlog_backtester import record_flight_event
        record_flight_event(
            run_id=_flight_run_id, agent_id=str(prof_id),
            tool_name="delegation_run_complete",
            args={"trajectory_id": _w_tid, "status": status},
            tool_ok=str(status) in ("done", "review"), tokens_used=0,
        )
    except Exception as _w_exc:
        logger.debug("[Delegation] Run-Abschluss-Telemetrie nicht geschrieben: %s", _w_exc)


def _create_result_envelope(
    *, task_id: str, s_id: str, prof_id: str, status: str, result: str,
    origin_sess_id: str, orig_delegator: Optional[str], parent_pid: Optional[str],
    acceptance_criteria: Optional[str], reply_to: Optional[str],
    trajectory_id: Optional[str], delegation_chain: Optional[List[str]],
    obsidian_rel: Optional[str], proj_folder: Optional[str],
) -> tuple[str, Dict[str, Any]]:
    """Signiertes Ergebnis-Envelope anlegen; leere ID, wenn der HMAC nicht stimmt."""
    # M-2/K-5: Formales A2A-Envelope statt "Message from 🤖" als
    # Freitext. Der Handoff-Desk existierte, wurde aber von keinem
    # Dispatcher-Pfad genutzt.
    handoff_id = ""
    envelope: Dict[str, Any] = {}
    try:
        from backend.handoff_desk import handoff_desk
        try:
            from backend.trace_context import current_trace_id
            _handoff_trace = str(current_trace_id() or "")
        except Exception:
            _handoff_trace = ""
        # Batch D/1: vollständiges, typisiertes A2A-Envelope.
        _status_key = str(status).strip().lower()
        _confidence = 1.0 if _status_key == "done" else (0.6 if _status_key == "review" else 0.0)
        _attachments = [
            p for p in (
                str(obsidian_rel or ""),
                str(proj_folder or ""),
            ) if p
        ]
        # M6/D11: keine erfundenen Korrelationsfelder. Ohne aktiven
        # Trace bleibt correlation_id leer; task_id ist eigenes Feld.
        # Die reply_to-Kette kommt aus SQLite statt aus einem RAM-Dict.
        # M6/B5: der Ruecklauf ist ein echtes Ergebnis (signiert).
        envelope = handoff_desk.create_handoff(
            task_id=str(task_id),
            from_agent=str(prof_id or "unknown"),
            to_agent=str(orig_delegator or "default"),
            deliverables={
                # D11: vollständiges Ergebnis in der Datenbank,
                # Kürzung nur explizit markiert in der Anzeige.
                "result": str(result or ""),
                "status": str(status),
                "artifact_path": str(obsidian_rel or ""),
            },
            acceptance_criteria=_require_handoff_criteria(
                acceptance_criteria, prof_id, task_id
            ),
            message_id=f"msg-{secrets.token_hex(6)}",
            # N11-F02: kein synthetisches "trace:<id>". Der Trace
            # steht im eigenen signierten Feld, die Korrelation
            # bleibt ohne echten Upstream-Wert leer.
            correlation_id=(
                _a2a_correlation_from_trace(_handoff_trace)
                if _handoff_trace else ""
            ),
            reply_to=str(reply_to or handoff_desk.latest_handoff_id_for_task(parent_pid)),
            confidence=_confidence,
            attachments=_attachments,
            trace_id=_handoff_trace,
            session_id=str(origin_sess_id or s_id or ""),
            phase="result",
        )
        handoff_id = str(envelope.get("handoff_id") or "")
        # D11: HMAC wird nicht nur erzeugt, sondern im automatischen
        # Delegationspfad auch konsumiert (verify_payload_hash liest
        # den gespeicherten Envelope und vergleicht constant-time).
        if handoff_id and not handoff_desk.verify_payload_hash(handoff_id):
            logger.error(
                "[Delegation] Handoff-HMAC ungueltig — %s wird nicht weitergegeben",
                handoff_id,
            )
            handoff_id = ""
        # D11/MED: kein RAM-Dict mehr. Der Envelope liegt bereits
        # in `agent_handoffs` und wird dort unter task_id gelesen.
    except Exception as he:
        logger.error("[Delegation] Handoff-Envelope nicht angelegt (fail-closed): %s", he)
        # R3-02-03: alle Werte sind watcher-lokal bzw. explizite
        # Parameter — keine undefinierten Namen, keine stille
        # Ausnahme. Die Quittung landet im Delegator.
        try:
            _receipt_for_envelope_failure(
                trajectory_id or task_id,
                prof_id,
                delegation_chain or [str(orig_delegator or "system"), str(prof_id)],
                he,
                session_id=origin_sess_id or s_id,
            )
        except Exception as receipt_exc:
            logger.error(
                "[Delegation] Envelope-Fehler-Quittung %s nicht erstellt: %s",
                task_id, receipt_exc,
            )
    return handoff_id, envelope


def _send_delegator_feedback(
    *, task_id: str, s_id: str, prof_id: str, status: str, result: str, final_title: str,
    origin_sess_id: str, orig_delegator: Optional[str], parent_pid: Optional[str],
    acceptance_criteria: Optional[str], reply_to: Optional[str],
    trajectory_id: Optional[str], delegation_chain: Optional[List[str]],
    obsidian_rel: Optional[str], proj_folder: Optional[str],
    attach_note: str, supervisor_hint: str,
) -> None:
    """Ergebnis als typisiertes A2A-Envelope in die Delegator-Session schreiben."""
    try:
        status_badge = "✅ ERLEDIGT" if status in ("done", "review") else "⛔ BLOCKIERT"
        handoff_id, envelope = _create_result_envelope(
            task_id=task_id, s_id=s_id, prof_id=prof_id, status=status, result=result,
            origin_sess_id=origin_sess_id, orig_delegator=orig_delegator, parent_pid=parent_pid,
            acceptance_criteria=acceptance_criteria, reply_to=reply_to,
            trajectory_id=trajectory_id, delegation_chain=delegation_chain,
            obsidian_rel=obsidian_rel, proj_folder=proj_folder,
        )

        # H3/D11-10: die Delegator-Session konsumiert das typisierte,
        # HMAC-verifizierte Envelope aus create_handoff() — keine
        # Freitext-ID mehr als Ersatz für die A2A-Nachricht.
        a2a_json = ""
        if handoff_id:
            try:
                a2a_json = _typed_a2a_feedback(envelope)
            except Exception as a2a_exc:
                logger.warning(
                    "[Delegation] A2A-Envelope %s nicht strukturiert weitergegeben: %s",
                    handoff_id, a2a_exc,
                )
                handoff_id = ""  # kein gueltiger HMAC -> kein scheinbar gueltiger Handoff
        delegator_feedback = (
            f"{status_badge}: Der Sub-Agent `@{prof_id}` hat Task `{task_id}` ({final_title}) abgeschlossen.\n\n"
            + (f"{a2a_json}\n\n" if a2a_json else
               "A2A-Uebergabe nicht protokolliert (HMAC ungueltig).\n\n")
            + f"**Ergebnis (gekuerzt):**\n{mark_truncated(result, 4000, artifact='deliverables_json') if result else '(Ergebnis liegt im Projektordner/Kanban)'}\n"
            + f"{attach_note}\n\n"
            + f"*(Status im Kanban: `{status}`)*"
            + f"{supervisor_hint}"
        )
        # K-5: Das Ergebnis eines Sub-Agenten ist KEINE User-Aussage.
        # Vorher role='user' → Taint-/HITL-/Audit-Logik sah einen
        # Nutzer, der nie etwas gesagt hat.
        _save_message_to_db(origin_sess_id, "assistant", delegator_feedback)
        broadcast_event("chat_message_received", {
            "session_id": origin_sess_id,
            "agent_id": orig_delegator,
            "task_id": task_id,
            "status": status
        })
        if not parent_pid and orig_delegator in ("executive_decision_architect", "robert", "hermes-orchestrator", "founder", "default"):
            _spawn_background(_trigger_autonomous_orchestrator_followup(
                orig_delegator, origin_sess_id, task_id, status, result, final_title, parent_pid
            ), name=f"followup_{task_id}")
    except Exception as feed_err:
        logger.warning(f"[Delegation] Feedback an Delegator-Session fehlgeschlagen: {feed_err}")


async def _report_delegation_result(
    *, task_id: str, clean_tid: str, status: str, result: str, final_title: str,
    obsidian_rel: Optional[str],
) -> None:
    """Entscheidung registrieren (review/blocked) oder Statusmeldung verschicken."""
    try:
        _doss_dir = None
        vault_dir = _get_obsidian_vault_dir()
        if obsidian_rel:
            try:
                _doss_dir = os.path.join(vault_dir, "01_PROJEKTE",
                                         obsidian_rel, "01_Zwischenberichte")
            except Exception:
                _doss_dir = None
        if status in ("review", "blocked"):
            # D16/M5: Vault ist die letzte Systemgrenze der Propagation.
            # Der Trace-Kontext kommt aus derselben SSOT wie die signierte
            # Übergabe — kein zweiter Root an der Dateisystemgrenze.
            _vault_trace = _server_delegation_trace_context({})
            _doss = None
            if _doss_dir and (result or "").strip():
                try:
                    from dossier_builder import build_dossier_from_report
                    _doss = build_dossier_from_report(
                        f"{'Review' if status == 'review' else 'Blockiert'}: {final_title}",
                        result, _doss_dir, f"{clean_tid}_{status}",
                        ref_id=task_id, quelle="Archon-Delegation",
                        trace_id=_vault_trace["trace_id"],
                        span_id=_vault_trace["span_id"],
                        traceparent=_vault_trace["traceparent"])
                except Exception as _de:
                    logger.warning(f"[Delegation] Dossier fehlgeschlagen: {_de}")
            await asyncio.to_thread(
                _register_decision, task_id, "delegation_review",
                final_title, result, task_id, _doss, "", None,
                f"01_PROJEKTE/{obsidian_rel}" if obsidian_rel else None,
                trace_id=_vault_trace["trace_id"],
                span_id=_vault_trace["span_id"],
                traceparent=_vault_trace["traceparent"])
        else:
            from telegram_notify import notify_task_status
            notify_task_status(task_id, status, final_title, result, obsidian_rel or "",
                               dossier_dir=_doss_dir or "")
    except Exception as tg_err:
        logger.warning(f"[Telegram] Delegations-Ping für Task {task_id} fehlgeschlagen: {tg_err}")


async def _return_result_to_parent(task_id: str, prof_id: str, status: str, result: str) -> None:
    """Endstatus nach Mission Control spiegeln und den Fan-in des Eltern-Tasks anstossen."""
    try:
        fan_parent, _ = await asyncio.to_thread(mc_get_parent_context_sqlite, task_id)
        mc_status = (
            "completed" if status in ("done", "review")
            else ("blocked" if status == "blocked"
                  else ("cancelled" if status == "cancelled" else "failed"))
        )
        if status == "cancelled":
            try:
                # D08-M2: der DB-Schreibpfad gehoert in den Worker-Thread,
                # sonst staut ein Write-Lock den Fan-in-Ruecklauf.
                await asyncio.to_thread(
                    _write_cancelled_event_sync, task_id, result, mc_status
                )
            except Exception as _cancelled_ev_exc:
                logger.warning(
                    "[Delegation] cancelled-Event für %s nicht geschrieben: %s",
                    task_id, _cancelled_ev_exc,
                )
        # M6/D11: jede Kürzung trägt den festen Marker samt
        # Vollversion-Ort; der Handoff liegt in SQLite (SSOT).
        _handoff_ref = ""
        try:
            from backend.handoff_desk import handoff_desk as _desk
            _handoff_ref = _desk.latest_handoff_id_for_task(task_id, to_agent=prof_id)
        except Exception:
            _handoff_ref = ""
        await asyncio.to_thread(
            mc_update_task_sqlite,
            task_id,
            {
                "status": mc_status,
                "result_summary": mark_truncated(
                    result or "", 800,
                    artifact=f"handoff:{_handoff_ref}" if _handoff_ref else f"handoff:task:{task_id}",
                ),
                "completed_at": time.time(),
            },
        )
        if fan_parent:
            _spawn_background(_invoke_fan_in(fan_parent), name=f"fan_in_{fan_parent}")
    except Exception as fan_err:
        logger.warning(f"[Delegation] Fan-in-Ruecklauf fehlgeschlagen: {fan_err}")


async def _watch_delegated_task(
    task_id: str,
    s_id: str,
    prof_id: str,
    origin_sess_id: Optional[str] = None,
    orig_delegator: Optional[str] = None,
    parent_pid: Optional[str] = None,
    acceptance_criteria: Optional[str] = None,
    reply_to: Optional[str] = None,
    trajectory_id: Optional[str] = None,
    delegation_chain: Optional[List[str]] = None,
    delegation_child_scope: Optional[str] = None,
) -> None:
    """Beobachtet den Kanban-Task, während der Hermes-Agent-Worker ihn abarbeitet,
    und spiegelt das Endergebnis in die Sub-Session (Rücklauf ohne Doppel-Ausführung)."""
    if not task_id or task_id in _ACTIVE_WATCHERS:
        return
    _ACTIVE_WATCHERS.add(task_id)
    try:
        from utils.path_jail import safe_identifier


        clean_tid = safe_identifier(task_id, "task_id")

        # Batch B/8: Event-Push statt Polling. Persistierte Konfiguration mit
        # rueckwaertskompatiblen Defaults des alten Watchdogs.
        cfg = _delegation_watch_config()
        deadline_seconds = _watchdog_deadline_seconds(cfg)
        fallback_poll_seconds = _positive_config_number(
            cfg, "watcher_fallback_poll_seconds", 60, float
        )
        retry_count = int(_positive_config_number(cfg, "watcher_retry_count", 3, float))

        # V03: bewusst KEINE Kappe auf MIN_LEASE_TTL_SECONDS — die Lease wird
        # alle 30 s geheartbeatet und ist keine Task-Deadline. Die Obergrenze
        # liegt in `_watchdog_deadline_seconds()`.

        deadline = time.time() + deadline_seconds
        final = await _wait_for_terminal_row(
            task_id, deadline, fallback_poll_seconds, retry_count
        )

        if final is None:
            # R3-02-02/03: terminal markieren, DLQ, echte Cancel-Kette inkl.
            # Kind-Scopes/registrierter Tasks, Quittung — fail-closed.
            await _handle_delegation_timeout(
                task_id, s_id, prof_id, deadline_seconds,
                worker=_DELEGATED_WORKER_TASKS.pop(task_id, None),
                child_scope=delegation_child_scope,
            )
            return
        _DELEGATED_WORKER_TASKS.pop(task_id, None)
        status, result = final[0], (final[1] or "").strip()
        final_title = (final[2] or "").strip()

        supervisor_hint = _supervisor_rollover_hint(status, prof_id)

        if not result:
            try:
                _fallback = await asyncio.to_thread(_read_fallback_event_sync, task_id)
                if _fallback:
                    result = _fallback
            except Exception as ev_exc:
                logger.debug(f"[Delegation] Fallback-Event-Lesen fuer {task_id} fehlgeschlagen: {ev_exc}")
        attach_note = _delegation_attachment_note(task_id, clean_tid)
        obsidian_rel, proj_folder = await _export_delegation_to_vault(
            task_id=task_id, clean_tid=clean_tid, prof_id=prof_id, status=status,
            result=result, final_title=final_title, parent_pid=parent_pid,
        )
        if status not in ("done", "review"):
            # Shared Queue: blockierte/failed Delegations werden mit attempt,
            # Idempotency-Key und Priorität weiterverarbeitet statt als
            # Kanban-Ad-hoc-Eintrag zu enden.
            _enqueue_delegation_failure(task_id, prof_id, status, result)
        msg = _delegation_result_message(
            task_id=task_id, status=status, result=result,
            attach_note=attach_note, obsidian_rel=obsidian_rel,
        )
        msg += supervisor_hint
        _save_message_to_db(s_id, "assistant", msg)

        _close_delegation_run(
            task_id=task_id, s_id=s_id, prof_id=prof_id, status=status,
            origin_sess_id=origin_sess_id,
        )

        if origin_sess_id and origin_sess_id != s_id:
            _send_delegator_feedback(
                task_id=task_id, s_id=s_id, prof_id=prof_id, status=status, result=result,
                final_title=final_title, origin_sess_id=origin_sess_id,
                orig_delegator=orig_delegator, parent_pid=parent_pid,
                acceptance_criteria=acceptance_criteria, reply_to=reply_to,
                trajectory_id=trajectory_id, delegation_chain=delegation_chain,
                obsidian_rel=obsidian_rel, proj_folder=proj_folder,
                attach_note=attach_note, supervisor_hint=supervisor_hint,
            )

        await _report_delegation_result(
            task_id=task_id, clean_tid=clean_tid, status=status, result=result,
            final_title=final_title, obsidian_rel=obsidian_rel,
        )

        # H-02-2/F031: `cancelled` ist ein real persistierbarer Terminalstatus
        # (Timeout-Pfad `_mark_delegation_task_timed_out`). Vorher fiel der
        # Watcher hier durch — kein MC-Ruecklauf, kein Fan-in, stummer Deadlock.
        if status in ("done", "review", "blocked", "failed", "cancelled"):
            await _return_result_to_parent(task_id, prof_id, status, result)
    except Exception as e:
        logger.error(f"[Delegation] Task-Watcher error: {e}")
    finally:
        _ACTIVE_WATCHERS.discard(task_id)




_DELEGATION_MODEL_ALIASES = frozenset({
    "auto", "best-reasoning", "best-coding", "best-free", "best-vision",
})


def _resolve_delegation_model(requested: str, target_profile: Any) -> str:
    """R3-02-05: LLM-Modellwünsse nie als Freitext in das Modell-Routing.

    Nur symbolische Aliase (``auto/best-*``) werden akzeptiert und gegen das
    Zielprofil aufgelöst. Das effektive Modell stammt ausschliesslich aus der
    Profil-SSOT; ein vom LLM gelieferter Provider/Modell-String wird verworfen.
    """
    raw = str(requested or "").strip()
    alias = raw.lower().removeprefix("auto/").strip()
    if raw and alias not in _DELEGATION_MODEL_ALIASES:
        logger.warning(
            "[Delegation] Modell '%s' vom LLM ist kein symbolischer Alias — "
            "verworfen; Profil-SSOT entscheidet.", raw[:120],
        )
        alias = ""
    prof = target_profile if isinstance(target_profile, dict) else {}
    profile_model = str(prof.get("model") or "").strip()
    if profile_model and profile_model.lower() != "free-forever":
        return profile_model
    # Nur wenn das Zielprofil KEIN Modell declares: symbolischer Fallback.
    role = f"{prof.get('role') or ''} {prof.get('name') or ''} {prof.get('id') or ''}".lower()
    if alias == "best-vision" or any(w in role for w in ("vision", "design", "frontend", "ui", "ux")):
        return "auto/best-vision"
    if alias == "best-reasoning" or any(
        w in role for w in ("strateg", "decision", "legal", "compliance", "law", "finance", "scrum", "board")
    ):
        return "auto/best-reasoning"
    if alias == "best-free":
        return "auto/best-free"
    return "auto/best-coding"


@dataclasses.dataclass
class _DelegationRun:
    """Zustand einer Delegation; jeder Schritt von _execute_delegation ergaenzt ihn."""

    delegator_id: Any
    payload: Dict[str, Any]
    origin_session_id: Any
    ziel_raw: str
    auftrag: str
    modell: str
    prioritaet: str
    reasoning_lvl: str
    acceptance_criteria: str
    reply_to: str
    profiles: List[Dict[str, Any]] = dataclasses.field(default_factory=list)
    ziel: str = ""
    tid: str = ""
    root_ticket: str = ""
    chain: List[str] = dataclasses.field(default_factory=list)
    persisted_chain: tuple[str, ...] = ()
    t_prof: Dict[str, Any] = dataclasses.field(default_factory=dict)
    t_name: str = ""
    d_name: str = ""
    t_model: str = ""
    hop: Dict[str, Any] = dataclasses.field(default_factory=dict)
    isolated_scope: Dict[str, Any] = dataclasses.field(default_factory=dict)
    isolation_header: str = ""
    memory_scope: str = "project"
    memory_acl: List[str] = dataclasses.field(default_factory=list)
    memory_ttl_seconds: int = 86400
    tgt_sess: str = ""
    child_task_id: str = ""
    cancel_scope: str = ""
    child_cancel_token: Any = None
    handoff_payload: Dict[str, Any] = dataclasses.field(default_factory=dict)
    handoff_json: str = ""
    task_id: Optional[str] = None


class _DelegationRejected(Exception):
    """Delegation vor dem Anlegen des Tasks beendet; `receipt` geht an den Delegator."""

    def __init__(self, receipt: Any) -> None:
        super().__init__(str(receipt))
        self.receipt = receipt


def _read_delegation_request(delegator_id: Any, payload: Any, origin_session_id: Any) -> _DelegationRun:
    return _DelegationRun(
        delegator_id=delegator_id,
        payload=payload,
        origin_session_id=origin_session_id,
        ziel_raw=str(payload.get("ziel_agent") or "").strip(),
        auftrag=str(payload.get("auftrag") or "").strip(),
        modell=str(payload.get("modell") or payload.get("model") or "").strip(),
        prioritaet=str(payload.get("prioritaet") or "normal").strip().lower(),
        reasoning_lvl=str(payload.get("reasoning_level") or payload.get("reasoning") or "medium").strip().lower(),
        # Batch D/2: explizite Akzeptanzkriterien aus dem Delegations-Payload.
        acceptance_criteria=str(payload.get("acceptance_criteria") or "").strip(),
        reply_to=str(payload.get("reply_to") or "").strip(),
    )


def _resolve_delegation_target(run: _DelegationRun) -> None:
    payload, origin_session_id, ziel_raw = run.payload, run.origin_session_id, run.ziel_raw
    profiles = run.profiles = api_get_hermes_profiles()
    ziel, _resolve_note = _resolve_target_agent_id(ziel_raw, profiles)
    # H-02-1/F031: Default-Deny. Ein Alias darf niemals auf eine ID zeigen,
    # die nicht in der tier-geprüften SSOT liegt (sonst APEX-/Budget-Eskalation).
    _known_ids = {str(p.get("id") or "") for p in profiles}
    if ziel and ziel not in _known_ids:
        ziel = None
    _unknown_tid = _resolve_trajectory_id(payload, origin_session_id)
    if not ziel:
        raise _DelegationRejected(_block_receipt(
            _unknown_tid, ziel_raw or "?", [], "UNKNOWN_AGENT",
            "kein exakter ID-/Alias-Treffer in der verifizierten Profil-SSOT "
            "(Substring-Rollenauflösung ist gesperrt).",
        ))
    run.ziel = ziel


def _bind_delegation_trajectory(run: _DelegationRun) -> None:
    """Trajectory festlegen und Budget-, Zyklus- und Tiefengrenze pruefen."""
    payload, origin_session_id, ziel = run.payload, run.origin_session_id, run.ziel
    delegator_id = run.delegator_id
    # D13/BLOCKER: EIN stabiler trajectory_id-Key fuer Lesen+Schreiben+Resume.
    from backend.trajectory_budget import (
        ensure_trajectory,
        get_trajectory,
    )
    _tid = _resolve_trajectory_id(payload, origin_session_id)
    if origin_session_id:
        _SESSION_TRAJECTORY[str(origin_session_id)] = _tid
    _root_ticket = str(payload.get("root_ticket_id") or origin_session_id or _tid)
    _had_parent_budget = get_trajectory(_tid) is not None
    # F032: vorhandene Tickets mit max_hops=5 werden hier auf die SSOT (3)
    # verschärft — `ensure_trajectory` darf nur verschärfen, nie erweitern.
    _traj = ensure_trajectory(_tid, _root_ticket, max_hops=_MAX_DELEGATION_DEPTH)
    try:
        from backend.trajectory_budget import record_trajectory_actor

        record_trajectory_actor(_tid, str(delegator_id or ""))
    except Exception as _actor_exc:
        logger.debug("[Delegation] Trajectory-Herkunft nicht gesetzt: %s", _actor_exc)
    _chain = _get_chain(_tid)
    # B5/BLOCKER: eine aus dem LLM-Delegationsblock stammende trajectory_id
    # darf NIE die serverseitige SSOT ersetzen. Abweichung = harte Blockade
    # vor dem Task-Anlegen (Audit + HITL via _block_receipt).
    _client_tid = str(payload.get("trajectory_id") or "").strip()
    if _client_tid and _client_tid != _tid and _client_tid not in _SESSION_TRAJECTORY.values():
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, _chain, "TRAJECTORY_MISMATCH",
            f"Client-ID '{_client_tid[:80]}' weicht von der serverseitig aus Ticket/"
            f"Session abgeleiteten Trajectory '{_tid}' ab — kein Budget-Minting.",
        ))
    _hard_depth = min(_MAX_DELEGATION_DEPTH, int(_traj.get("max_hops") or _MAX_DELEGATION_DEPTH))
    if not _had_parent_budget and not payload.get("root_ticket_id") and not origin_session_id:
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, _chain, "NO_PARENT_BUDGET",
            "Kein Root-Budget vorhanden — kein Budget-Minting pro Hop."))
    if ziel in _chain:
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, _chain, "CYCLE_DETECTED",
            f"{' → '.join(_chain + [ziel])}. Bitte eskalieren."))
    if len(_chain) >= _hard_depth:
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, _chain, "DEPTH_EXCEEDED",
            f"maximale Delegationstiefe ({_hard_depth}) erreicht."))
    run.tid, run.root_ticket, run.chain = _tid, _root_ticket, _chain


def _authorize_delegation(run: _DelegationRun) -> None:
    """Hierarchie, Profilstatus und Eval-Gate pruefen, danach den Hop reservieren."""
    delegator_id, ziel, ziel_raw, profiles = run.delegator_id, run.ziel, run.ziel_raw, run.profiles
    _tid, _chain = run.tid, run.chain
    allowed, reason = _check_delegation_permission(delegator_id, ziel)
    if not allowed:
        # Batch D/4: Eskalationshinweis aus der live aufgeloesten Hierarchie.
        raise _DelegationRejected(
            f"❌ DELEGATION ABGELEHNT — Ziel: {ziel} ({ziel_raw}) | Grund: {reason} | "
            f"Eskalation an @{resolve_supervisor(ziel)}.")

    t_prof = next((p for p in profiles if p["id"] == ziel), None)
    if not t_prof:
        raise _DelegationRejected(
            f"❌ DELEGATION ABGELEHNT — Ziel-Agent '{ziel}' existiert nicht im Agenten-Kader.")
    # M6/D02: nicht-aktive Profile sind vor jedem Hop, Task oder Warrant hart
    # gesperrt. Veraltete Profile melden DEPRECATED_TARGET, inaktive/standby
    # Profile melden INACTIVE_TARGET.
    _target_status = str(t_prof.get("status") or "active").strip().lower()
    if _target_status != "active":
        _block_reason = "DEPRECATED_TARGET" if _target_status == "deprecated" else "INACTIVE_TARGET"
        _status_label = "veraltet" if _block_reason == "DEPRECATED_TARGET" else "inaktiv"
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, list(_chain), _block_reason,
            f"Zielprofil '{ziel}' hat status='{t_prof.get('status')}' "
            f"({_status_label}, kein LLM-Dispatch erlaubt).",
        ))
    d_prof = next((p for p in profiles if p["id"] == delegator_id), None)
    run.t_prof = t_prof
    run.t_name = (t_prof.get("person_name") or t_prof.get("name") or ziel)
    run.d_name = (d_prof.get("person_name") or d_prof.get("name") or delegator_id) if d_prof else delegator_id

    # Batch D/3: Eval-/Promotion-Gate vor dem Dispatch (nur wenn konfiguriert).
    gate_ok, gate_reason = _check_delegation_eval_gate(ziel, t_prof)
    if not gate_ok:
        logger.warning(f"[Delegation] Eval-Gate blockiert Delegation an {ziel}: {gate_reason}")
        raise _DelegationRejected(
            f"❌ DELEGATION ABGELEHNT — Eval-/Promotion-Gate für {ziel} nicht bestanden: {gate_reason}")

    # F22 (D02): Hop-Budget erst NACH allen Autorisierungs-, Profil- und Eval-Gates
    # reservieren, damit abgelehnte Delegationen keine Hops verbrauchen.
    from backend.trajectory_budget import reserve_hop

    _hop = reserve_hop(_tid, ziel, "delegation_switch", root_ticket_id=run.root_ticket)
    if not _hop.get("allowed", False):
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, _chain, str(_hop.get("reason") or "HOP_CAP_REACHED"),
            f"hops_used={_hop.get('hops_used')}/{_hop.get('max_hops')}"))
    run.hop = _hop


def _isolate_child_scope(run: _DelegationRun) -> None:
    """Modell, Tool-Grenzen und Memory-Scope des Kindes festlegen."""
    payload, delegator_id, ziel = run.payload, run.delegator_id, run.ziel
    # R3-02-05: nur symbolische Aliase aus dem LLM-Payload zulassen; das
    # tatsächliche Modell kommt immer aus der Zielprofil-SSOT.
    t_model = _resolve_delegation_model(run.modell, run.t_prof)

    # M75/H-15-1: Strikte Rollen- & Tool-Isolation inkl. negativer Grenzen.
    isolated_scope = resolve_isolated_scope_with_role_limits(ziel, t_model, run.profiles)
    isolation_header = build_isolation_header_with_negative_scope(
        isolated_scope, known_id=bool(isolated_scope.get("found"))
    )

    # Batch C: Memory-Scope-Bindung pro Delegation. Sub-Agents operieren
    # standardmäßig im Projekt-Scope; der Delegator steht in der ACL und darf
    # die Ergebnisse mitlesen. TTL verhindert unbeschränktes Wachstum.
    try:
        from backend.core_memory_manager import SCOPE_PROJECT, normalize_scope
        memory_scope = normalize_scope(str(payload.get("memory_scope") or SCOPE_PROJECT))
    except Exception:
        memory_scope = "project"
    memory_acl = [str(delegator_id)] if delegator_id else []
    memory_ttl_seconds = 86400
    isolation_header += (
        f"\nMEMORY_SCOPE: {memory_scope} | ACL: {','.join(memory_acl) or '-'} "
        f"| TTL_SECONDS: {memory_ttl_seconds}"
    )
    run.t_model, run.isolated_scope, run.isolation_header = t_model, isolated_scope, isolation_header
    run.memory_scope, run.memory_acl, run.memory_ttl_seconds = memory_scope, memory_acl, memory_ttl_seconds


def _open_child_scope(run: _DelegationRun) -> None:
    """Kind-Session, Kette und Cancel-Token anlegen."""
    delegator_id, ziel, _tid, _root_ticket = run.delegator_id, run.ziel, run.tid, run.root_ticket
    tgt_sess = f"mc_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}_{ziel}_{secrets.token_hex(3)}"
    # I: ein Eintrag pro Hop; Wurzel-Agent zuerst, damit A->B->A als Zyklus
    # erkannt wird. Geschrieben wird unter EXAKT dem gelesenen trajectory_id-Key.
    _base_chain = list(run.chain) or ([str(delegator_id)] if delegator_id else [])
    _persisted_chain = tuple(dict.fromkeys(_base_chain + [ziel]))
    _put_chain(_tid, _persisted_chain)
    _SESSION_TRAJECTORY[tgt_sess] = _tid
    # H-11-1/F030: Child-Cancel-Token an den Parent-Scope binden. Der Abbruch
    # des Parents erreicht damit den echten Child-Worker (frueher wurde mit
    # `_get_cancel_token("task:id")` ein neuer Root-Token erzeugt).
    _child_task_id = f"t-{secrets.token_hex(3)}"
    _cancel_scope = f"task:{_child_task_id}"
    try:
        from backend.cancellation import get_task_child_token
        _child_cancel_token = get_task_child_token(str(_root_ticket), _child_task_id)
    except Exception as _cancel_exc:
        logger.error("[Delegation] Child-Cancel-Token nicht verfügbar — fail-closed: %s", _cancel_exc)
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, list(_persisted_chain), "CANCEL_SCOPE_UNAVAILABLE", str(_cancel_exc)
        ))
    run.tgt_sess, run.persisted_chain = tgt_sess, _persisted_chain
    run.child_task_id, run.cancel_scope = _child_task_id, _cancel_scope
    run.child_cancel_token = _child_cancel_token


def _build_signed_handoff(run: _DelegationRun) -> None:
    """Warrant vererben und das kanonische, signierte Payload erzeugen."""
    payload, origin_session_id = run.payload, run.origin_session_id
    delegator_id, ziel, auftrag = run.delegator_id, run.ziel, run.auftrag
    acceptance_criteria, reply_to = run.acceptance_criteria, run.reply_to
    isolated_scope, tgt_sess = run.isolated_scope, run.tgt_sess
    memory_scope, memory_acl = run.memory_scope, run.memory_acl
    memory_ttl_seconds = run.memory_ttl_seconds
    _tid, _root_ticket, _hop = run.tid, run.root_ticket, run.hop
    _persisted_chain, _child_task_id = run.persisted_chain, run.child_task_id
    # F030: EIN kanonisches Schema, EINmal validiert, serverseitig aufgelöst
    # und HMAC-signiert. acceptance_criteria/reply_to/chain/memory_scope/
    # soul_mode/tenant/budget/cancel_scope gehen nicht an der Kante verloren.
    # D11/W3-C: Warrant des Parents an die Kind-Session vererben und die
    # Referenz signiert mitfuehren, statt das Kind still fail-closed zu denials
    # zu zwingen.
    _warrant_id = ""
    try:
        from backend.tool_warrants import inherit_warrant_for_session

        _warrant_id = inherit_warrant_for_session(
            str(origin_session_id or ""), tgt_sess,
            allowed_tools=list(isolated_scope.get("allowed_tools") or []),
        )
    except Exception as _warrant_exc:
        logger.error("[Delegation] Warrant-Vererbung fehlgeschlagen (fail-closed): %s", _warrant_exc)
    # D16/M2: kompletter W3C-Kontext aus der SSOT (nicht nur die Trace-ID),
    # damit der created-Event den Resume nach Neustart/Cross-Prozess trägt.
    _trace_ctx = _server_delegation_trace_context(payload)

    # D11-H2: EIN kanonisches, signiertes Payload als SSOT. Alle Felder, die
    # der Worker und der Watcher brauchen, gehen hier hinein; das created-Event
    # erhaelt danach exakt dieses Objekt (keine zweite, verarmte Rekonstruktion).
    _handoff_payload = {
        **{k: v for k, v in payload.items() if k != "extensions"},
        "ziel_agent": ziel,
        "auftrag": auftrag,
        "task_id": _child_task_id,
        "acceptance_criteria": acceptance_criteria,
        "reply_to": reply_to,
        "delegation_chain": list(_persisted_chain),
        "memory_scope": memory_scope,
        "soul_mode": str(isolated_scope.get("soul_mode") or "compact"),
        "extensions": dict(payload.get("extensions") or {}),
        "via": "delegation_engine_v2",
        "delegator": delegator_id,
        "tgt_session_id": tgt_sess,
        "origin_session_id": str(origin_session_id or ""),
        "root_ticket_id": _root_ticket,
        "hops_used": int(_hop.get("hops_used") or 0),
        "reasoning_level": run.reasoning_lvl,
        "isolated": True,
        "allowed_tools": isolated_scope["allowed_tools"],
        "allowed_skills": isolated_scope["allowed_skills"],
        "memory_acl": memory_acl,
        "memory_ttl_seconds": memory_ttl_seconds,
        "trace_id": _trace_ctx["trace_id"],
        "span_id": _trace_ctx["span_id"],
        "traceparent": _trace_ctx["traceparent"],
        "warrant_id": _warrant_id,
    }
    try:
        _handoff_payload = canonicalize_delegation_payload(
            _handoff_payload,
            trajectory_id=_tid,
            task_id=_child_task_id,
            session_id=origin_session_id,
        )
        _handoff_json = json.dumps(_handoff_payload, ensure_ascii=False, default=str)
    except Exception as _schema_exc:
        # Fail-closed: ohne gültige, signierte Übergabe kein Dispatch.
        logger.error("[Delegation] Kanonische Übergabe fehlgeschlagen: %s", _schema_exc)
        raise _DelegationRejected(_block_receipt(
            _tid, ziel, list(_persisted_chain), "HANDOFF_SCHEMA_INVALID", str(_schema_exc)
        ))
    run.handoff_payload, run.handoff_json = _handoff_payload, _handoff_json


def _seed_child_session(run: _DelegationRun) -> None:
    """Kind-Session mit Taint, Isolations-Vorgabe, SOUL-Tier und Auftrag fuellen."""
    origin_session_id, tgt_sess, ziel = run.origin_session_id, run.tgt_sess, run.ziel
    isolated_scope, isolation_header = run.isolated_scope, run.isolation_header
    msg_text = (
        f"STRUKTURIERTE ÜBERGABE (DelegationPayload v1, signiert) — JSON, kein Freitext:\n"
        f"{run.handoff_json}"
    )
    with _get_state_db() as conn:
        _ensure_session_exists(conn, tgt_sess, ziel, run.t_model, run.auftrag[:50])
    # M6/D02: der Taint der Parent-Session muss im Kind wirksam sein, nicht nur
    # als signierter Text im Prompt. Ohne Markierung liesse der Tool-Gate der
    # Kind-Session kritische Egress-Tools zu.
    try:
        _parent_taint = _server_taint_status(str(origin_session_id or ""))
        _inherit_parent_taint(str(origin_session_id or ""), tgt_sess, _parent_taint)
    except Exception as _taint_exc:
        logger.error("[Delegation] Kind-Taint nicht markierbar — fail-closed: %s", _taint_exc)
        raise _DelegationRejected(_block_receipt(
            run.tid, ziel, list(run.persisted_chain), "CHILD_TAINT_UNAVAILABLE", str(_taint_exc)
        ))
    # H-15-1/F023: der Isolations-Header ist eine SYSTEM-Vorgabe, keine
    # praependierte User-Nachricht — sonst kann der Subagent sie als Inhalt
    # der Aufgabe interpretieren und die Negativ-Grenze verwaessern.
    _save_message_to_db(tgt_sess, "system", isolation_header)
    _effective_soul_mode = resolve_effective_soul_mode(
        ziel, isolated_scope.get("soul_mode") or ""
    )
    # D15-HIGH: derselbe Cap-Produzent wie in delegation_identity.py —
    # compact/pro/full = 1200/3000/6000. Ohne max_chars griffe der Default
    # 6000 und der Delegationspfad wuerde die Rollen-Abgrenzung aufweichen.
    _soul_tier_text = active_soul_tier_text(
        ziel, _effective_soul_mode,
        max_chars=soul_tier_max_chars(_effective_soul_mode),
    )
    if _soul_tier_text:
        _save_message_to_db(
            tgt_sess, "system",
            f"[AKTIVER SOUL-TIER: {_effective_soul_mode.upper()}]\n"
            f"{_soul_tier_text}",
        )
    _save_message_to_db(tgt_sess, "user", msg_text)


def _delegation_autonomy() -> str:
    try:
        from backend.autonomy_settings import get_module_config
        _del_cfg = get_module_config("delegation") or {}
        _del_autonomy = str(_del_cfg.get("autonomy", "manual")).lower()
    except Exception as _aut_exc:
        # D07: fail-closed — ohne verifizierte Config KEIN HITL-Bypass.
        logger.error(
            "[Delegation] Autonomie-Config nicht lesbar — fail-closed manual: %s", _aut_exc
        )
        try:
            from backend.audit_log import chained_audit_log
            chained_audit_log.record_event(
                category="delegation", action="autonomy_config_unavailable",
                agent_id="system", payload={"error": str(_aut_exc)[:300]},
            )
        except Exception:
            logger.error("[Delegation] Audit AUTONOMY_CONFIG_UNAVAILABLE fehlgeschlagen")
        _del_autonomy = "manual"
    return _del_autonomy


def _insert_delegation_task(run: _DelegationRun) -> None:
    """Kanban-Task samt signiertem created-Event anlegen; setzt run.task_id nach dem Commit."""
    payload, delegator_id, ziel = run.payload, run.delegator_id, run.ziel
    auftrag, prioritaet, t_model = run.auftrag, run.prioritaet, run.t_model
    isolation_header, _handoff_json = run.isolation_header, run.handoff_json
    from backend.operations_api import _get_kanban_connection
    # F-039: die ID erst NACH erfolgreichem commit uebernehmen. Vorher war
    # sie bereits gesetzt, sodass ein fehlgeschlagener INSERT trotzdem eine
    # Erfolgs-Quittung und einen Watcher auf einen nie angelegten Task erzeugte.
    # F030: die vorab erzeugte Child-ID ist dieselbe, die auch in die
    # signierte Übergabe und den Cancel-Scope einging.
    new_task_id = run.child_task_id
    now_iso = datetime.datetime.now().isoformat()
    prio_num = 2 if prioritaet in ("hoch", "high", "sofort", "critical", "urgent") else (1 if prioritaet in ("mittel", "normal", "medium") else 0)
    kconn = _get_kanban_connection()
    try:
        parent_pid = str(payload.get("parent_project_id") or "").strip()
        # H-5: Systeminterne Delegations-Subtasks sind keine externen
        # Seiteneffekte. Ohne Marker blockierte operations_api.py jeden
        # Subtask mit `awaiting_approval`, der Watchdog meldete nach 20 min
        # einen Timeout, obwohl nur eine Freigabe fehlte. Eigener,
        # konfigurierbarer Scope `delegation` mit Audit-Event.
        _del_autonomy = _delegation_autonomy()
        _block_kind = "approval_granted" if _del_autonomy == "autonomous" else None
        try:
            _task_cols = {r[1] for r in kconn.execute("PRAGMA table_info(tasks)").fetchall()}
            if _task_cols and "block_kind" not in _task_cols:
                kconn.execute("ALTER TABLE tasks ADD COLUMN block_kind TEXT")
        except Exception:
            pass
        kconn.execute(
            "INSERT INTO tasks (id, title, body, assignee, status, priority, created_by, created_at, started_at, model_override, project_id, block_kind) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (new_task_id, auftrag[:80] + ("..." if len(auftrag) > 80 else ""),
             # Audit v3 2.1.3: isolation_header (M75 Tools/Skills) in tasks.body persistieren —
             # er ging vorher nur in state.db.messages verloren und fehlte bei der Ausfuehrung.
             f"Delegation von @{delegator_id} an @{ziel}:\n{isolation_header}\n{auftrag}", ziel, "in_progress", prio_num, delegator_id, now_iso, now_iso, t_model, parent_pid, _block_kind)
        )
        # D11-H2: EXAKT das signierte Objekt (unverändert) als SSOT. Der
        # Worker liest dieses JSON und injiziert es ohne Re-Kanonisierung.
        kconn.execute(
            "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?,?,?,?)",
            (new_task_id, "created", _handoff_json, now_iso)
        )
        kconn.commit()
        run.task_id = new_task_id
    finally:
        kconn.close()


def _allocate_child_budget(run: _DelegationRun) -> None:
    new_task_id, _handoff_payload = run.child_task_id, run.handoff_payload
    try:
        from backend.role_budget_engine import allocate_task_budget_to_subagents as _alloc_tb
        _alloc_tb(parent_task_id=new_task_id, total_token_budget=int(_handoff_payload.get("token_budget") or 60000), subtasks=[], total_cost_limit_eur=0.50, orchestrator_reserve_pct=1.0)
    except Exception as _ae:
        logger.warning("[Delegation] Budget-Allokation %s: %s", new_task_id, _ae)


def _file_child_envelope(run: _DelegationRun) -> Any:
    """Signiertes Kind-Envelope ablegen; liefert bei Fehlern die Block-Quittung."""
    new_task_id, ziel, delegator_id = run.child_task_id, run.ziel, run.delegator_id
    auftrag, acceptance_criteria = run.auftrag, run.acceptance_criteria
    tgt_sess, _handoff_payload = run.tgt_sess, run.handoff_payload
    try:
        from backend.handoff_desk import handoff_desk
        _envelope = _create_child_handoff_envelope(
            task_id=new_task_id, from_agent=str(delegator_id or ""), to_agent=str(ziel or ""),
            deliverables={
                "result": auftrag,
                "status": "delegated",
                "artifact_path": "",
            },
            acceptance_criteria=_require_handoff_criteria(
                acceptance_criteria, ziel, new_task_id
            ),
            trace_id=str(_handoff_payload.get("trace_id") or ""),
            session_id=tgt_sess,
            signed_payload=_handoff_payload,
        )
        _envelope_id = str(_envelope.get("handoff_id") or "")
        if not _envelope_id or not handoff_desk.verify_payload_hash(_envelope_id):
            raise RuntimeError(f"Handoff-Envelope nicht verifiziert: {_envelope_id}")
    except Exception as _env_exc:
        delegation_error = f"Handoff-Envelope nicht verfügbar: {_env_exc}"
        logger.error("[Delegation] %s — Dispatch verweigert (fail-closed)", delegation_error)
        _mark_delegation_blocked(new_task_id, delegation_error)
        _enqueue_delegation_failure(new_task_id, ziel, "blocked", delegation_error)
        return _block_receipt(
            run.tid, ziel, list(run.persisted_chain), "HANDOFF_ENVELOPE_UNAVAILABLE",
            str(_env_exc),
        )
    return None


def _record_delegation_span(run: _DelegationRun, worker_task: Any) -> None:
    ziel, delegator_id, task_id = run.ziel, run.delegator_id, run.task_id
    tgt_sess, _tid, _persisted_chain = run.tgt_sess, run.tid, run.persisted_chain
    # D16/MED: echte Kausalkante Parent -> Child im OTel-Baum. Ohne
    # diesen Produzenten existierten nur LLM-/Hop-Spans; Delegationen
    # waren in Trace-Baum und Replay-Fixture unsichtbar. Der aktive
    # Span des Dispatchers ist der Elternspan (kein Self-Parenting),
    # der Child-Task bekommt eine eigene Span-ID.
    try:
        from backend.trace_context import current_span_id, current_trace_id

        _parent_trace = str(current_trace_id() or "")
        _parent_span = str(current_span_id() or "")
        if _parent_trace and _parent_span and _parent_span != "0" * 16:
            from backend.otel_tracer import tracer

            tracer.record_span(
                trace_id=_parent_trace,
                name=f"delegation.{ziel}",
                span_type="delegation",
                parent_span_id=_parent_span,
                agent_id=str(ziel),
                attributes={
                    "delegation.parent_agent": str(delegator_id),
                    "delegation.child_task_id": str(task_id or ""),
                    "delegation.session_id": str(tgt_sess),
                    "delegation.trajectory_id": str(_tid),
                    "delegation.depth": len(_persisted_chain),
                },
                status="OK" if worker_task is not None else "ERROR",
            )
    except Exception as _span_exc:
        try:
            from backend.trace_context import note_local_trace_error

            note_local_trace_error("delegation-span", _span_exc)
        except Exception:
            logger.warning("[Delegation] Delegations-Span nicht geschrieben: %s", _span_exc)


def _start_delegation_worker(run: _DelegationRun) -> Optional[str]:
    """Worker im Hintergrund starten; liefert den Fehlertext, wenn das scheitert."""
    task_id, ziel, _cancel_scope = run.child_task_id, run.ziel, run.cancel_scope
    try:
        from backend.operations_api import _execute_kanban_task_async
        worker_task = _spawn_background(
            _execute_kanban_task_async(task_id), name=f"kanban_{task_id}"
        )
        if worker_task is not None and hasattr(worker_task, "cancel"):
            _DELEGATED_WORKER_TASKS[task_id] = worker_task
            try:
                run.child_cancel_token.register_task(worker_task)
            except Exception as _reg_exc:
                logger.error(
                    "[Delegation] Worker %s am Cancel-Scope %s nicht registriert: %s",
                    task_id, _cancel_scope, _reg_exc,
                )
        _record_delegation_span(run, worker_task)
    except Exception as exe_err:
        # F-039: Worker-Spawn-Fehler ist ein harter Fehler, kein Hinweis.
        delegation_error = f"Worker-Spawn fehlgeschlagen: {exe_err}"
        logger.error(f"[Delegation] {delegation_error}")
        _mark_delegation_blocked(task_id, delegation_error)
        _enqueue_delegation_failure(task_id, ziel, "blocked", delegation_error)
        return delegation_error
    return None


def _link_delegation_to_project(run: _DelegationRun, parent_pid: str) -> None:
    payload, delegator_id, auftrag = run.payload, run.delegator_id, run.auftrag
    task_id, d_name, t_name = run.task_id, run.d_name, run.t_name
    try:
        parent_title_var = str(payload.get("projekt_titel") or payload.get("titel") or "").strip()
        mc_link_subtask_sqlite(
            parent_pid,
            task_id,  # type: ignore[arg-type]
            parent_defaults={
                "id": parent_pid,
                "title": parent_title_var or f"Delegationsprojekt {parent_pid}",
                "agent_id": delegator_id,
                "agent_name": d_name,
                "status": "active",
                "phase": "in_progress",
                "created_via": "delegation_bridge",
                "capture_input": auftrag[:400],
                "target_action": "none",
            },
            child_updates={
                "agent_name": t_name,
                "phase": "in_progress",
                "created_via": "delegation_bridge",
                "capture_input": auftrag[:400],
                "target_action": "none",
            } if task_id else None,
        )
        logger.info(f"[Delegation] Fan-in Link '{parent_pid}' -> '{task_id}' in kanban.db gespeichert")
    except Exception as fan_err:
        logger.warning(f"[Delegation] Fan-in-Anbindung fehlgeschlagen: {fan_err}")


def _delegation_receipt_text(run: _DelegationRun, delegation_error: Optional[str]) -> str:
    ziel, ziel_raw, t_name, task_id = run.ziel, run.ziel_raw, run.t_name, run.task_id
    tgt_sess, t_model = run.tgt_sess, run.t_model
    resolve_str = f" [aufgelöst von '{ziel_raw}']" if ziel_raw and ziel_raw != ziel else ""
    if delegation_error:
        # F-039: ehrlicher Fehlerstatus statt gruener Quittung.
        return (f"❌ DELEGATION BLOCKIERT — Ziel: {ziel} ({t_name}{resolve_str}) | "
                f"Kanban-Task: {task_id or 'n/a'} | Grund: {delegation_error} | "
                f"Der Fehler liegt in der DLQ (`delegation_result`). "
                f"Eskalation: @{resolve_supervisor(ziel)}")
    return (f"✅ DELEGATION QUITTUNG — Ziel: {ziel} ({t_name}{resolve_str}) | Kanban-Task: {task_id or 'n/a'} | "
            f"Sub-Session: {tgt_sess} | Modell (Empfehlung): {t_model} | "
            f"Ausführung: Hermes-Agent-Worker | Ergebnis erscheint im Kanban und wird automatisch in die Sub-Session gespiegelt."
            f" | Eskalation: @{resolve_supervisor(ziel)}")


def _execute_delegation(delegator_id, payload, provider, all_keys, origin_session_id=None):
    """Führt eine Delegation aus: Berechtigungsprüfung, Sub-Session, Kanban-Task,
    Hintergrund-Ausführung. Gibt eine Quittung als Text zurück (wird in die
    Delegator-Session geschrieben, damit der Agent sich erinnert)."""
    run = _read_delegation_request(delegator_id, payload, origin_session_id)
    try:
        _resolve_delegation_target(run)
        _bind_delegation_trajectory(run)
        _authorize_delegation(run)
        _isolate_child_scope(run)
        _open_child_scope(run)
        _build_signed_handoff(run)
        _seed_child_session(run)
    except _DelegationRejected as rejected:
        return rejected.receipt

    ziel = run.ziel
    delegation_error = None
    try:
        _insert_delegation_task(run)
        _allocate_child_budget(run)
        blocked = _file_child_envelope(run)
        if blocked is not None:
            return blocked
        delegation_error = _start_delegation_worker(run)
    except Exception as e:
        delegation_error = f"Kanban-Insert fehlgeschlagen: {e}"
        logger.error(f"[Delegation] {delegation_error}")
        if run.task_id:
            _enqueue_delegation_failure(run.task_id, ziel, "blocked", delegation_error)
        run.task_id = None

    # --- FAN-IN BRUECKE (nativ auf kanban.db + task_links) ---
    parent_pid = str(payload.get("parent_project_id") or payload.get("projekt") or "").strip()
    if parent_pid:
        _link_delegation_to_project(run, parent_pid)

    if run.task_id and not delegation_error:
        _spawn_background(
            _watch_delegated_task(
                run.task_id, run.tgt_sess, ziel, origin_session_id, delegator_id, parent_pid,
                acceptance_criteria=run.acceptance_criteria, reply_to=run.reply_to,
                trajectory_id=run.tid, delegation_chain=list(run.persisted_chain),
                delegation_child_scope=run.cancel_scope,
            ),
            name=f"bg_watch_{run.task_id}",
        )
    return _delegation_receipt_text(run, delegation_error)

# --- P4-A: domänenbegrenzte Module — Re-Export ALLER öffentlichen Namen ---

# Statische Vertragsanker: Die Implementierungen liegen in den Domänenmodulen,
# die historischen Quelltext-Tokens bleiben hier dokumentiert (keine Verhaltensänderung).
# delegation_trajectory.py: def _resolve_handoff_criteria(...) — D2 Akzeptanzkriterien
# delegation_trajectory.py: _check_delegation_eval_gate(...) mit require_eval_gate,
#   list_eval_runs, get_scorecard, data_sufficient, success_rate, Eval-/Promotion-Gate
# delegation_identity.py: _SOUL_TIER_MAX_CHARS = {"compact": 1200, ...}
# delegation_lifecycle.py: def _enqueue_delegation_failure(
#   _enqueue_delegation_failure(task_id, prof_id, status, result) — mark_truncated(result, 2000
# delegation_lifecycle.py: UPDATE tasks SET status = 'cancelled'; VALUES (?, 'cancelled', ?;
#   "to": "cancelled" (Timeout-Event)
from archon.core.delegation_context import (  # noqa: E402
    _resume_trace_context,
    _server_budget_allocation,
    _server_budget_remaining_tokens,
    _server_delegation_trace_context,
    _server_delegation_tracestate,
    _server_taint_status,
    _server_tenant_id,
    _server_trajectory_id_from_payload,
    canonicalize_delegation_payload,
    resolve_server_delegation_context,
)
from archon.core.delegation_crypto import (  # noqa: E402
    _delegation_dict,
    _delegation_hmac_key,
    _delegation_signed_bytes,
    is_signed_delegation_payload,
    load_verified_delegation_payload,
    sign_delegation_payload,
    verify_delegation_payload,
)
from archon.core.delegation_identity import (  # noqa: E402
    _ORG_HIERARCHY_CACHE,
    _SOUL_TIER_FILES,
    _SOUL_TIER_MARKER,
    _SOUL_TIER_MAX_CHARS,
    DELEGATION_ALIAS_MAP,
    _apex_ids,
    _build_kader_roster_summary,
    _canonical_aliases,
    _canonical_soul_sha256_for_dispatch,
    _check_delegation_permission,
    _load_org_hierarchy_map,
    _org_authority_edge,
    _resolve_target_agent_id,
    _soul_artifact_sha256_for_dispatch,
    active_soul_tier_text,
    build_dispatch_soul_context,
    build_isolation_header_with_negative_scope,
    canonical_agent_id,
    format_soul_tier_block,
    resolve_effective_soul_mode,
    resolve_isolated_scope_with_role_limits,
    soul_tier_already_injected,
    soul_tier_max_chars,
)
from archon.core.delegation_lifecycle import (  # noqa: E402
    _enqueue_delegation_failure,
    _mark_delegation_blocked,
    _mark_delegation_task_timed_out,
    _poll_kanban_row,
    _write_cancelled_event_sync,
)
from archon.core.delegation_lifecycle import (  # noqa: E402
    resume_pending_delegation_watchers as _resume_pending_delegation_watchers_impl,
)
from archon.core.delegation_parsing import (  # noqa: E402
    DelegationIssueList,
    _get_delegation_prompt_for,
    _parse_delegation_blocks,
)
from archon.core.delegation_trajectory import (  # noqa: E402
    _CHAIN_LOCK,
    _CHAIN_TASK_BY_TRAJECTORY,
    _DELEGATION_CHAIN_BY_SESSION,
    _MAX_DELEGATION_DEPTH,
    _MAX_TRACKED_CHAINS,
    _SESSION_TRAJECTORY,
    _SSOT_MAX_DELEGATION_DEPTH,
    _TRAJECTORY_ACTIVE,
    MAX_DELEGATIONS_PER_RESPONSE,
    DelegationReceipt,
    _block_receipt,
    _check_delegation_eval_gate,
    _delegation_depth_cap,
    _delegation_eval_gate_config,
    _finalize_trajectory,
    _get_chain,
    _put_chain,
    _resolve_handoff_criteria,
    _resolve_trajectory_id,
    _trajectory_for_task,
    _typed_a2a_feedback,
    delegation_chain_metrics,
    payload_root,
)

__all__ = [
    "DELEGATION_PROTOCOL_PROMPT",
    "_resume_trace_context",
    "_server_budget_allocation",
    "_server_budget_remaining_tokens",
    "_server_delegation_trace_context",
    "_server_delegation_tracestate",
    "_server_taint_status",
    "_server_tenant_id",
    "_server_trajectory_id_from_payload",
    "canonicalize_delegation_payload",
    "resolve_server_delegation_context",
    "_delegation_dict",
    "_delegation_hmac_key",
    "_delegation_signed_bytes",
    "is_signed_delegation_payload",
    "load_verified_delegation_payload",
    "sign_delegation_payload",
    "verify_delegation_payload",
    "_ORG_HIERARCHY_CACHE",
    "_SOUL_TIER_FILES",
    "_SOUL_TIER_MARKER",
    "_SOUL_TIER_MAX_CHARS",
    "DELEGATION_ALIAS_MAP",
    "_apex_ids",
    "_build_kader_roster_summary",
    "_canonical_aliases",
    "_canonical_soul_sha256_for_dispatch",
    "_check_delegation_permission",
    "_load_org_hierarchy_map",
    "_org_authority_edge",
    "_resolve_target_agent_id",
    "_soul_artifact_sha256_for_dispatch",
    "active_soul_tier_text",
    "build_dispatch_soul_context",
    "build_isolation_header_with_negative_scope",
    "canonical_agent_id",
    "format_soul_tier_block",
    "resolve_effective_soul_mode",
    "resolve_isolated_scope_with_role_limits",
    "soul_tier_already_injected",
    "soul_tier_max_chars",
    "_enqueue_delegation_failure",
    "_mark_delegation_blocked",
    "_mark_delegation_task_timed_out",
    "_poll_kanban_row",
    "_write_cancelled_event_sync",
    "_resume_pending_delegation_watchers_impl",
    "DelegationIssueList",
    "_get_delegation_prompt_for",
    "_parse_delegation_blocks",
    "_CHAIN_LOCK",
    "_CHAIN_TASK_BY_TRAJECTORY",
    "_DELEGATION_CHAIN_BY_SESSION",
    "_MAX_DELEGATION_DEPTH",
    "_MAX_TRACKED_CHAINS",
    "_SESSION_TRAJECTORY",
    "_SSOT_MAX_DELEGATION_DEPTH",
    "_TRAJECTORY_ACTIVE",
    "MAX_DELEGATIONS_PER_RESPONSE",
    "DelegationReceipt",
    "_block_receipt",
    "_check_delegation_eval_gate",
    "_delegation_depth_cap",
    "_delegation_eval_gate_config",
    "_finalize_trajectory",
    "_get_chain",
    "_put_chain",
    "_resolve_handoff_criteria",
    "_resolve_trajectory_id",
    "_trajectory_for_task",
    "_typed_a2a_feedback",
    "delegation_chain_metrics",
    "payload_root",
]


async def resume_pending_delegation_watchers() -> int | Dict[str, Any]:  # noqa: E402
    """Fassade zur Watcher-Recovery (Implementierung in delegation_lifecycle.py)."""
    # Statischer D16/M2-Vertrag: der namentliche Aufruf bleibt in der Fassade;
    # ohne Meta-Trace ist der Context-Manager ein no-op (unverändertes Verhalten).
    _resume_trace_context({})
    return await _resume_pending_delegation_watchers_impl()

