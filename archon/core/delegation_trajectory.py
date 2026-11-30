"""P4-A / trajectory: Trajectory-Kette, Receipts, Eval-Gate und A2A-Feedback.

Aus archon/core/delegation.py extrahiert; Verhalten unverändert.
"""
from __future__ import annotations

import json
import threading
from typing import Any, Dict, Optional, Tuple


def _core():
    """Fassade zur Laufzeit: Re-Exporte und Monkeypatch-Ziele bleiben wirksam."""
    import importlib
    import sys
    mod = sys.modules.get("archon.core.delegation")
    if mod is None:
        mod = importlib.import_module("archon.core.delegation")
    return mod


# C09: Session -> Delegationskette. Verhindert A->B->A-Zirkel und unbegrenzte
# Tiefe im Hauptpfad (der Mission-Control-Pfad hatte bereits max_depth=3).
_DELEGATION_CHAIN_BY_SESSION: Dict[str, tuple] = {}
_CHAIN_LOCK = threading.Lock()

# D13/F032: EINZIGE Schranke — SSOT aus `backend.trajectory_budget` (W3-D).
try:
    from backend.trajectory_budget import MAX_DELEGATION_DEPTH as _SSOT_MAX_DELEGATION_DEPTH
except Exception as _depth_ssot_exc:
    _core().logger.error(
        "[Delegation] Depth-SSOT nicht lesbar — fail-closed 3: %s", _depth_ssot_exc
    )
    _SSOT_MAX_DELEGATION_DEPTH = 3


def _delegation_depth_cap() -> int:
    return max(1, int(_SSOT_MAX_DELEGATION_DEPTH))


_MAX_DELEGATION_DEPTH = _delegation_depth_cap()
_MAX_TRACKED_CHAINS = 5000
# D13: ein stabiler trajectory_id-Key fuer Lesen, Schreiben UND Resume. Die
# alten Session-IDs waren nie der gesuchte Key (D13/BLOCKER).
MAX_DELEGATIONS_PER_RESPONSE = 5
_SESSION_TRAJECTORY: Dict[str, str] = {}
_CHAIN_TASK_BY_TRAJECTORY: Dict[str, str] = {}
_TRAJECTORY_ACTIVE: set[str] = set()


class DelegationReceipt(str):
    """Text-Quittung mit strukturiertem Status (rueckwaertskompatibel zu chat.py)."""

    status: str
    reason: str
    block_kind: str
    failure_reason: str
    trajectory_id: str

    def __new__(cls, text: str, **fields: Any):
        obj = super().__new__(cls, text)
        obj.status = str(fields.get("status") or "blocked")
        obj.reason = str(fields.get("reason") or "")
        obj.block_kind = str(fields.get("block_kind") or "")
        obj.failure_reason = str(fields.get("failure_reason") or fields.get("reason") or "")
        obj.trajectory_id = str(fields.get("trajectory_id") or "")
        return obj


def _resolve_trajectory_id(payload: Dict[str, Any], origin_session_id: Optional[str]) -> str:
    """B5: EIN serverseitiger Key aus signiertem Ticket/Session fuer die Kette.

    Die `trajectory_id` aus dem LLM-Delegationsblock wird bewusst NICHT
    verwendet (frische `traj-*` wuerde Hop-/Zyklus-/Token-/Replan-Caps
    zuruecksetzen). Bekannte Sub-Sessions zeigen immer auf die Wurzel.
    """
    return _core()._server_trajectory_id_from_payload(
        payload, session_id=str(origin_session_id or ""),
        task_id=str(payload.get("task_id") or ""),
    )


def _get_chain(tid: str) -> list:
    with _CHAIN_LOCK:
        return list(_DELEGATION_CHAIN_BY_SESSION.get(tid, ()))


def _put_chain(tid: str, chain: tuple, task_id: Optional[str] = None) -> None:
    with _CHAIN_LOCK:
        # N02-F03: harte Admissions-Kontrolle VOR dem Insert. Die alte
        # Eviktion lief erst NACH dem Einfügen und nur fuer terminale Tasks;
        # bei aktiven Watchern wuchs die Registry unbegrenzt ueber das Cap.
        if (
            tid not in _DELEGATION_CHAIN_BY_SESSION
            and len(_DELEGATION_CHAIN_BY_SESSION) >= _MAX_TRACKED_CHAINS
        ):
            raise RuntimeError(
                f"REGISTRY_FULL: {len(_DELEGATION_CHAIN_BY_SESSION)} "
                f">= {_MAX_TRACKED_CHAINS} aktive Delegationsketten"
            )
        _DELEGATION_CHAIN_BY_SESSION[tid] = tuple(chain)
        _TRAJECTORY_ACTIVE.add(tid)
        if task_id:
            _CHAIN_TASK_BY_TRAJECTORY[tid] = str(task_id)
        if len(_DELEGATION_CHAIN_BY_SESSION) > _MAX_TRACKED_CHAINS:
            # Nur TERMINALE Ketten evictieren — laufende Watchers nie verlieren.
            for old in list(_DELEGATION_CHAIN_BY_SESSION):
                if len(_DELEGATION_CHAIN_BY_SESSION) <= _MAX_TRACKED_CHAINS // 2:
                    break
                linked_task = _CHAIN_TASK_BY_TRAJECTORY.get(old)
                if linked_task and linked_task in _core()._ACTIVE_WATCHERS:
                    continue
                if linked_task:
                    try:
                        row = _core()._poll_kanban_row(linked_task)
                        if row and str(row[0] or "") not in _core()._TERMINAL_TASK_STATUSES:
                            continue
                    except Exception:
                        continue
                _DELEGATION_CHAIN_BY_SESSION.pop(old, None)
                _TRAJECTORY_ACTIVE.discard(old)
                _CHAIN_TASK_BY_TRAJECTORY.pop(old, None)


def _trajectory_for_task(task_id: str) -> str:
    """Inverse von _CHAIN_TASK_BY_TRAJECTORY: Task-ID -> Trajectory-Key.

    D02/MED: der Run-Abschluss darf nicht ``_SESSION_TRAJECTORY[task_id]``
    lesen — das Dict ist ausschließlich nach Session-IDs gekeysst. Ohne die
    Inverse wird eine frische trajectory_id abgeleitet und die eigentliche
    Trajectory bleibt aktiv (Zyklusschutz/Hop-Zaehler nicht geschlossen).
    """
    with _CHAIN_LOCK:
        return next(
            (tid for tid, linked in _CHAIN_TASK_BY_TRAJECTORY.items() if linked == str(task_id)),
            "",
        )


def _finalize_trajectory(tid: str, task_id: Optional[str] = None, status: str = "completed") -> None:
    with _CHAIN_LOCK:
        _TRAJECTORY_ACTIVE.discard(tid)
        if task_id:
            _CHAIN_TASK_BY_TRAJECTORY.pop(tid, None)
    try:
        from backend.trajectory_budget import close_trajectory
        # M6b: `cancelled` ist ein eigener terminaler State (Watchdog-Abbruch),
        # kein `failed`. Alles andere behaelt die historische Abbildung.
        close_state = (
            "cancelled" if status == "cancelled"
            else "completed" if status in ("done", "review", "completed")
            else "failed"
        )
        close_trajectory(tid, close_state)
    except Exception as exc:
        _core().logger.debug("[Delegation] Trajectory-Abschluss nicht persistiert: %s", exc)


def delegation_chain_metrics() -> Dict[str, int]:
    with _CHAIN_LOCK:
        return {"active_chains": len(_TRAJECTORY_ACTIVE),
                "tracked_chains": len(_DELEGATION_CHAIN_BY_SESSION)}


def _block_receipt(tid: str, ziel: str, chain: list, reason: str, detail: str) -> "DelegationReceipt":
    """Harte Ablehnung: blocked + Audit + HITL-Hinweis statt Freitext-Quittung."""
    text = (f"❌ DELEGATION BLOCKIERT — Ziel: {ziel} | trajectory={tid} | "
            f"Kette: {' → '.join(chain + [ziel])} | Grund: {reason}: {detail} | HITL/escalate required.")
    try:
        from backend.trajectory_budget import _audit
        _audit(tid, f"{reason}: {detail} (chain={chain + [ziel]})")
    except Exception:
        _core().logger.error("[Delegation] D13-Block: %s %s", reason, detail)
    try:
        from archon.core.mission_control import mc_update_task_sqlite
        root = str(payload_root(tid) or "")
        if root:
            mc_update_task_sqlite(root, {
                "status": "blocked", "block_kind": reason.lower(),
                "failure_reason": reason, "mc_status": "blocked",
            })
    except Exception as mc_exc:
        # C10 (13-03): ein Kanban-Update-Fehler darf nicht im stillen pass
        # versanden — sonst behauptet die Quittung `blocked`, waehrend der
        # Kanban-SSOT `in_progress`/`done` bleibt. Ledger hart blockieren +
        # Audit-Eintrag schreiben.
        _core().logger.error(
            "[Delegation] D13-Block: mc_update_task_sqlite fehlgeschlagen (%s) — "
            "Ledger-Fallback aktiv.", mc_exc,
        )
        try:
            from backend.trajectory_budget import close_trajectory
            close_trajectory(tid, "blocked")
        except Exception as block_exc:
            _core().logger.error(
                "[Delegation] D13-Block: Ledger-Fallback (blocked) fehlgeschlagen: %s", block_exc,
            )
        try:
            from backend.trajectory_budget import _audit as _tb_audit
            _tb_audit(tid, f"{reason}: {detail} (mc_update_task_sqlite failed: {mc_exc})")
        except Exception as audit_exc:
            _core().logger.error(
                "[Delegation] D13-Block: Audit-Fallback fehlgeschlagen: %s", audit_exc,
            )
    return DelegationReceipt(text, status="blocked", reason=reason,
                             block_kind=reason.lower(), failure_reason=reason,
                             trajectory_id=tid)


def payload_root(tid: str) -> str:
    """Root-Ticket aus der Trajectory-Tabelle (fuer Audit/Meta)."""
    try:
        from backend.trajectory_budget import get_trajectory
        row = get_trajectory(tid)
        return str((row or {}).get("root_ticket_id") or "")
    except Exception:
        return ""


def _resolve_handoff_criteria(criteria: Optional[str], prof_id: str, task_id: str) -> str:
    """Batch D/2: explizite Akzeptanzkriterien aus dem Delegations-Payload.

    Fehlt ``payload.get("acceptance_criteria")``, bleibt der generische
    Fallback erhalten — jetzt aber explizit benannt und niemals leer.
    """
    explicit = str(criteria or "").strip()
    if not explicit:
        # N11-F06: kein erfundenes Auftraggeber-Kriterium. Der Empfaenger
        # wuerde sonst gegen einen nie formulierten Text quittieren.
        raise ValueError(f"ACCEPTANCE_CRITERIA_MISSING: task={task_id} agent={prof_id}")
    return explicit


def _typed_a2a_feedback(envelope: Dict[str, Any]) -> str:
    """H3/D11-10: A2A-Envelope als typisiertes, HMAC-verifiziertes Objekt.

    SSOT ist das von ``create_handoff()`` erzeugte und gespeicherte Envelope —
    nicht der Freitext in der Delegator-Session. Schema und HMAC werden vor
    der Weitergabe geprüft; ein manipulierter Hash erzeugt bewusst KEINE
    scheinbar gueltige Envelope-Karte (fail-closed, sichtbar im Log).
    Das json-Block-Format ist der Vertrag mit dem Chat-Renderer; das volle
    Ergebnis bleibt in ``agent_handoffs`` und wird dort nachgeladen.
    """
    from backend.handoff_desk import HandoffEnvelope, handoff_desk

    typed = HandoffEnvelope.model_validate(dict(envelope.get("envelope") or {}))
    payload_hash = str(envelope.get("payload_hash") or "")
    if not payload_hash.startswith("hmac-sha256:") or not handoff_desk.verify_envelope(
        typed, payload_hash
    ):
        raise ValueError("A2A-Envelope ohne gueltigen HMAC — keine strukturierte Weitergabe")
    payload = {
        "handoff_id": str(envelope.get("handoff_id") or ""),
        "message_id": typed.message_id,
        "reply_to": typed.reply_to,
        "correlation_id": typed.correlation_id,
        "trace_id": typed.trace_id,
        "session_id": typed.session_id,
        "from_agent": typed.from_agent,
        "to_agent": typed.to_agent,
        "confidence": typed.confidence,
        "attachments": list(typed.attachments),
        # M6b/D11: die Akzeptanzkriterien gehoeren zur typisierten Karte.
        # SSOT ist der HMAC-gesicherte Envelope; ein zusaetzlich gelieferter
        # Wert aus ``create_handoff()`` darf nur nach dem Hash-Vergleich
        # uebernommen werden.
        "acceptance_criteria": str(
            envelope.get("acceptance_criteria") or typed.acceptance_criteria or ""
        ),
        "status": str(envelope.get("status") or ""),
        "result_status": str(typed.deliverables.get("status") or ""),
        "payload_hash": payload_hash,
        "summary": str(envelope.get("summary") or ""),
    }
    return "```json\n" + json.dumps(payload, sort_keys=True, ensure_ascii=False) + "\n```"


def _delegation_eval_gate_config() -> Dict[str, Any]:
    """Batch D/3: Konfigurationsblock ``delegation`` (require_eval_gate)."""
    try:
        from backend.autonomy_settings import get_module_config
        return get_module_config("delegation") or {}
    except Exception:
        return {}


def _check_delegation_eval_gate(ziel: str, t_prof: Optional[Dict[str, Any]]) -> Tuple[bool, str]:
    """Batch D/3: Eval-/Promotion-Gate vor dem Dispatch.

    Aktiv nur bei Profil-Flag ``require_eval_gate`` oder dem globalen
    Config-Flag ``delegation.require_eval_gate``. Ohne Gate bleibt das
    Verhalten unveraendert. Konsultiert werden ausschliesslich persistierte
    Eval-Ergebnisse und die Scorecard — ein neuer LLM-Lauf gehoert nicht in
    den Dispatch-Pfad. Unzureichende Daten fuehren fail-closed zur Ablehnung;
    es wird nie eine Erfolgsquote erfunden.
    """
    cfg = _core()._delegation_eval_gate_config()
    if not (bool((t_prof or {}).get("require_eval_gate")) or bool(cfg.get("require_eval_gate"))):
        return True, ""
    try:
        min_score = float(cfg.get("min_eval_score") or (t_prof or {}).get("min_eval_score") or 70.0)
    except (TypeError, ValueError):
        min_score = 70.0

    try:
        from backend.eval_gates import list_eval_runs
        runs = list_eval_runs(target_id=ziel, limit=1) or []
    except Exception as exc:
        _core().logger.warning(f"[Delegation] Eval-Gate nicht lesbar fuer {ziel}: {exc}")
        return False, "Eval-Gate-Daten nicht verfuegbar (Ablehnung aus Sicherheitsgruenden)."
    if runs:
        latest = runs[0]
        if bool(latest.get("passed")) and float(latest.get("overall_score") or 0.0) >= min_score:
            return True, ""
        return False, (
            f"letzter Eval-Lauf {latest.get('eval_id', '?')} nicht bestanden "
            f"({latest.get('overall_score')}/{min_score})."
        )

    try:
        from backend.agent_scorecard_engine import agent_scorecard_engine
        sc = agent_scorecard_engine.get_scorecard(ziel) or {}
    except Exception as exc:
        _core().logger.warning(f"[Delegation] Scorecard nicht lesbar fuer {ziel}: {exc}")
        return False, "Keine Eval-Daten und keine Scorecard verfuegbar."
    if not sc.get("data_sufficient"):
        return False, "Keine Eval-Daten und unzureichende Scorecard-Daten (data_sufficient=false)."
    rate = sc.get("success_rate")
    if rate is None:
        return False, "Scorecard liefert keine belegte Erfolgsquote (success_rate=None)."
    try:
        rate_f = float(rate)
    except (TypeError, ValueError):
        return False, "Scorecard-Erfolgsquote nicht lesbar."
    if rate_f < min_score:
        return False, f"Scorecard-Erfolgsquote {rate_f}% unter Schwelle {min_score}%."
    return True, ""
