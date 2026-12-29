"""Schritte einer Freigabe: Sperren, Marker, Folgeaktion, Ruecknahme, Pflicht-Audit, Quittung."""

from __future__ import annotations

import asyncio
import datetime
import logging
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

from fastapi import HTTPException, Request

from archon.routers import _decision_api
from archon.routers._decision_api import _PK_REG_HINT, _decision_task_lock
from backend.agent_authenticator import decision_needs_passkey

logger = logging.getLogger("archon.routers.decisions")



@dataclass
class _DecisionTurn:
    """Zustand eines Aufrufs von ``/api/decisions/decide``."""

    request: Request
    body: Any
    task_id: str
    decision: str
    von: str
    # Selbst-API des laufenden Servers; Tests ersetzen sie ueber app_main.
    self_api: Any
    # Kommen ausschliesslich aus _decision_hitl_proof(), nie aus dem Body.
    proof_token: str = ""
    proof_uid: str = ""
    dec: Dict[str, Any] = field(default_factory=dict)
    typ: Any = None
    ziel: str = ""
    # Änderungswunsch an einem Workflow-Haltepunkt: diese Fassung ist abgelehnt, eine neue folgt.
    wish: str = ""


def _four_eyes_claim_error(turn: _DecisionTurn, dec_local: dict) -> Optional[dict]:
    task_id, von = turn.task_id, turn.von
    creator = str(dec_local.get("created_by") or "").strip()
    # Audit D04/D14 (HIGH): fail-closed. Der alte Check `if creator and ...`
    # war toter Code, weil kein Produktivaufrufer created_by setzte. Ein
    # leerer Ersteller ist jetzt EBENSO eine Vier-Augen-Verletzung.
    # Handoff: chat.py / workflow_scheduler.py / workflow_dag_runner.py
    # (andere Agents) müssen created_by=require_session_actor(...) bzw.
    # den verantwortlichen Service-Principal übergeben.
    if not creator:
        logger.error(
            "[Decision] Vier-Augen-Fail-Closed: Task %s hat keinen zuordenbaren "
            "Ersteller (created_by leer) — Freigabe verweigert.", task_id
        )
        return {
            "_error": "four_eyes_violation",
            "detail": "Ersteller nicht zuordenbar — Freigabe verweigert (Vier-Augen-Prinzip, fail-closed).",
        }
    # R3-14-03/HIGH: kanonische Identitaet statt rohem Stringvergleich.
    # `_actor_identity_tokens` ist die SSOT, die Gross-/Kleinschreibung
    # und Stellvertretungs-Suffixe (i.V.) auflöst.
    from backend.approval_policy_engine import _actor_identity_tokens

    if _actor_identity_tokens(creator) & _actor_identity_tokens(von):
        logger.warning(
            "[Decision] Vier-Augen-Verletzung: Task %s wurde von '%s' erstellt "
            "und soll von derselben Person freigegeben werden.", task_id, von
        )
        return {"_error": "four_eyes_violation", "detail": "Ersteller darf nicht selbst freigeben (Vier-Augen-Prinzip)."}
    return None


def _authority_claim_error(turn: _DecisionTurn, dec_local: dict) -> Optional[dict]:
    """M5/D14: RBAC-admin allein ist keine Freigabeinstanz.

    Die SSOT liegt im Organigramm; Vertretung nur als verifizierter Mensch mit
    aktiver Delegation (kein Agent-Fallback).
    """
    task_id, von = turn.task_id, turn.von
    autorisiert, grund = _decision_api._decision_authority_check(von)
    if autorisiert:
        return None
    try:
        from backend.audit_log import chained_audit_log

        chained_audit_log.record_event(
            category="governance",
            action="decision_authority_violation",
            agent_id=str(von or "unknown"),
            payload={
                "task_id": task_id,
                "actor": str(von or ""),
                "typ": str(dec_local.get("typ") or ""),
                "grund": grund,
            },
        )
    except Exception as audit_exc:
        logger.error("[Decision] Authority-Audit fehlgeschlagen: %s", audit_exc)
    return {
        "_error": "authority_violation",
        "status": 403,
        "detail": {
            "code": "authority_violation",
            "message": "Keine Freigabeautoritaet im Organigramm und keine verifizierte Vertretung.",
            "grund": grund,
        },
    }


def _hitl_proof_claim_error(turn: _DecisionTurn, dec_local: dict) -> Optional[dict]:
    try:
        turn.proof_token, turn.proof_uid = _decision_api._decision_hitl_proof(
            turn.request, turn.body, str(dec_local.get("typ")), str(dec_local.get("ref_id") or "")
        )
    except HTTPException as proof_err:
        logger.error(
            f"[Decision] HITL-Proof fehlt/ungueltig für Task {turn.task_id} "
            f"(typ={dec_local.get('typ')}): {proof_err.detail} — Decision bleibt pending."
        )
        return {
            "_error": "hitl_proof_required",
            "status": proof_err.status_code,
            "detail": proof_err.detail,
        }
    return None


def _content_hash_claim_error(turn: _DecisionTurn, dec_local: dict, proof_override: str = "") -> Optional[dict]:
    try:
        _decision_api._verify_decision_content_hash(
            turn.request, turn.body, turn.task_id, dec_local, proof_override or turn.proof_token
        )
    except HTTPException as ch_err:
        return {"_error": "content_changed", "status": ch_err.status_code, "detail": ch_err.detail}
    return None


def _workflow_waiting_claim_error(dec_local: dict) -> Optional[dict]:
    from backend.workflow_gate_context import check_workflow_gate_waiting

    _wf_ref = str(dec_local.get("ref_id") or "")
    _wf_rid, _, _wf_nid = _wf_ref.partition(":")
    _wf_ok, _wf_reason = check_workflow_gate_waiting(_wf_rid, _wf_nid)
    if not _wf_ok:
        return {"_error": "workflow_not_waiting", "detail": _wf_reason}
    return None


def _set_cas_marker(turn: _DecisionTurn) -> Optional[dict]:
    task_id, von, decision = turn.task_id, turn.von, turn.decision
    try:
        # N14-F04: der CAS-Marker ist ebenfalls ein Hoheitsakt und
        # braucht den serverseitig signierten Beleg gegen Sidecar-Reset.
        from backend.operations_kanban_crud import issue_decision_patch_proof

        turn.self_api(
            "POST",
            "/api/operations/kanban/meta",
            {
                "kind": "task",
                "task_id": task_id,
                "decision": {
                    "status": "in_bearbeitung",
                    "decided_by": von,
                    "decision": decision,
                    "cas_proof": issue_decision_patch_proof(task_id, "in_bearbeitung"),
                },
            },
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
    except Exception as e:
        logger.warning(f"[Decision] CAS-Marker ('in_bearbeitung') konnte nicht gesetzt werden: {e}")
        return {"_error": "cas_write_failed", "detail": str(e)}
    return None


def _cas_claim(turn: _DecisionTurn) -> dict:
    """Vorgabe 4: Compare-And-Set atomar in EINEM to_thread-Block.

    Sidecar-Status-Read -> already_decided-Check -> 'in_bearbeitung'-Marker vor
    dem Followup. Wer 'offen' nicht mehr antrifft, bekommt already_decided (kein
    doppeltes Followup). D08/H1: Lock pro task_id und harte 2-s-Timeouts, damit
    der globale Lock waehrend der Selbst-HTTP-Calls frei bleibt.

    A (HITL-Bypass): Der Proof wird VOR dem CAS-Marker geprueft. Bei Fehlschlag
    bleibt der Decision-Block 'offen' (pending) und es laeuft keine Folgeaktion.
    """
    task_id, approve = turn.task_id, turn.decision == "approve"
    with _decision_task_lock(task_id):
        meta = turn.self_api(
            "GET", "/api/operations/kanban/meta",
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
        dec_local = (meta.get("tasks", {}).get(task_id, {}) or {}).get("decision")
        if not dec_local:
            return {"_error": "no_decision"}
        if (dec_local.get("status") or "offen") != "offen":
            return {"_error": "already_decided", "dec": dec_local}
        error = _four_eyes_claim_error(turn, dec_local)
        if not error and approve:
            error = _authority_claim_error(turn, dec_local)
        if not error and approve:
            is_hitl_typ = decision_needs_passkey(str(dec_local.get("typ") or ""), str(dec_local.get("ref_id") or ""))
            req_hdrs = getattr(turn.request, "headers", None)
            raw_proof = (
                (str((turn.body or {}).get("passkey_proof_token") or "") if isinstance(turn.body, dict) else "").strip()
                or (str(req_hdrs.get("x-passkey-proof") or "") if req_hdrs else "").strip()
            )
            if is_hitl_typ and raw_proof:
                # Token-Validitaet vor Content-Hash pruefen (403 bei abgelaufenem/fremdem Token),
                # aber Content-Hash vor endgueltigem Verbrauch (consume=True) pruefen.
                from backend import passkey_hitl as _pk_mod

                _saved_entry = None
                with _pk_mod._LOCK:
                    _pk_mod._cleanup_challenges()
                    _saved_entry = _pk_mod._PROOF_TOKENS.get(raw_proof)
                if _saved_entry is not None:
                    error = _content_hash_claim_error(turn, dec_local, proof_override=raw_proof)
                if not error:
                    error = _hitl_proof_claim_error(turn, dec_local)
            elif is_hitl_typ:
                error = _hitl_proof_claim_error(turn, dec_local)
                if not error:
                    error = _content_hash_claim_error(turn, dec_local)
            else:
                error = _content_hash_claim_error(turn, dec_local)
        if not error and str(dec_local.get("typ") or "") == "workflow_hitl_gate":
            error = _workflow_waiting_claim_error(dec_local)
        if not error:
            error = _set_cas_marker(turn)
        return error or {"_ok": True, "dec": dec_local}


def _raise_claim_error(claim: dict, task_id: str) -> None:
    if claim.get("_error") == "cas_write_failed":
        raise HTTPException(status_code=502, detail={"code": "decisions_cas_write_failed", "params": {"error": claim.get("detail", "")}})
    if claim.get("_error") == "no_decision":
        raise HTTPException(status_code=404, detail={"code": "decisions_no_decision_block", "params": {"task_id": task_id}})
    if claim.get("_error") == "hitl_proof_required":
        raise HTTPException(status_code=int(claim.get("status") or 403), detail=(claim.get("detail") or "Passkey-Verifizierung erforderlich.") + _PK_REG_HINT)
    if claim.get("_error") == "four_eyes_violation":
        raise HTTPException(status_code=403, detail=claim.get("detail") or "Vier-Augen-Prinzip verletzt.")
    if claim.get("_error") == "workflow_not_waiting":
        raise HTTPException(status_code=409, detail=claim.get("detail") or "Workflow wartet nicht an diesem Haltepunkt.")
    if claim.get("_error") == "authority_violation":
        raise HTTPException(status_code=int(claim.get("status") or 403), detail=claim.get("detail"))
    if claim.get("_error") == "content_changed":
        raise HTTPException(status_code=int(claim.get("status") or 409), detail=claim.get("detail"))


async def _patch_decided_status(turn: _DecisionTurn) -> str:
    """Setzt den Kanban-Zielstatus; liefert den Fehlertext oder ''."""
    task_id, ziel = turn.task_id, turn.ziel
    # N14-F03: serverseitig signierter Beleg fuer den internen Followup.
    # `source="decision"` allein ist clientgesteuert und ab jetzt wirkungslos.
    from backend.operations_kanban_crud import issue_decision_patch_proof

    patch_beleg = issue_decision_patch_proof(task_id, ziel)

    # D14/HIGH: ein fehlgeschlagener Kanban-PATCH darf nicht zu einer
    # Erfolgsquittung führen (früher nur eine Warnung im Log).
    try:
        patch_payload: Dict[str, Any] = {
            "status": ziel,
            "source": "decision",
            "decision_patch_proof": patch_beleg,
        }
        if turn.decision == "reject" and ziel == "blocked":
            patch_payload["block_kind"] = "hitl_rejected"
        await asyncio.to_thread(
            turn.self_api,
            "PATCH",
            f"/api/operations/kanban/tasks/{task_id}/status",
            patch_payload,
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
    except Exception as e:
        logger.error(f"[Decision] Kanban-Statusupdate fehlgeschlagen (keine Quittung): {e}")
        return str(e)
    return ""


async def _verify_decided_status(turn: _DecisionTurn) -> str:
    """Prueft, ob der Kanban-Zielstatus wirklich steht; liefert den Grund oder ''."""
    task_id, ziel = turn.task_id, turn.ziel
    try:
        task_nachher = await asyncio.to_thread(
            turn.self_api, "GET", f"/api/operations/kanban/tasks/{task_id}",
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
        _task_obj = (task_nachher or {}).get("task") if isinstance(task_nachher, dict) else None
        status_nachher = str(
            (_task_obj.get("status") if isinstance(_task_obj, dict) else None)
            or (task_nachher or {}).get("status")
            or ""
        )
        if status_nachher != ziel:
            return f"Kanban-Status '{status_nachher}' statt '{ziel}'"
    except Exception as e:
        return f"Kanban-Zielstatus nicht verifizierbar: {e}"
    return ""


def _rollback_decision_sync(turn: _DecisionTurn, marker_status: str, grund: str) -> None:
    """CAS-Marker und Kanban-Status zurücknehmen — keine halbe Freigabe.

    D08/H1: auch der Fehlerpfad darf keine Selbst-HTTP-Calls im Event-Loop
    ausfuehren und keinen globalen Lock ueber Netzwerk-I/O halten.
    """
    from backend.operations_kanban_crud import issue_decision_patch_proof

    task_id, von, decision = turn.task_id, turn.von, turn.decision
    with _decision_task_lock(task_id):
        try:
            turn.self_api(
                "POST", "/api/operations/kanban/meta",
                {"kind": "task", "task_id": task_id, "decision": {
                    "status": marker_status, "decided_by": von,
                    "decision": decision, "fehler": grund[:300],
                    "cas_proof": issue_decision_patch_proof(task_id, marker_status),
                }},
                timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
            )
        except Exception as exc:
            logger.error(f"[Decision] CAS-Rollback fehlgeschlagen: {exc}")
    try:
        rollback_beleg = issue_decision_patch_proof(task_id, "review")
        turn.self_api(
            "PATCH", f"/api/operations/kanban/tasks/{task_id}/status",
            {"status": "review", "source": "decision", "decision_patch_proof": rollback_beleg},
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
    except Exception as exc:
        logger.error(f"[Decision] Kanban-Rollback fehlgeschlagen: {exc}")


async def _rollback_decision(turn: _DecisionTurn, marker_status: str, grund: str) -> None:
    await asyncio.to_thread(_rollback_decision_sync, turn, marker_status, grund)


async def _audit_decision(turn: _DecisionTurn, folge: dict, entscheidungs_hash: str) -> Any:
    """Pflicht-Audit: ohne Audit-Eintrag gibt es keine Quittung."""
    task_id, von, decision = turn.task_id, turn.von, turn.decision
    dec, typ, ziel = turn.dec, turn.typ, turn.ziel
    try:
        from backend.audit_log import _require_audit_event

        return await asyncio.to_thread(
            _require_audit_event,
            category="governance",
            action="decision_resolved",
            agent_id=von,
            payload={
                "task_id": task_id,
                "decision_id": task_id,
                "typ": typ,
                "decision": decision,
                "creator": str(dec.get("created_by") or ""),
                "actor": von,
                "proof_uid": turn.proof_uid or None,
                "applied_tie_break": (dec.get("extra") or {}).get("applied_tie_break")
                if isinstance(dec.get("extra"), dict) else None,
                "veto_by": (dec.get("extra") or {}).get("veto_by")
                if isinstance(dec.get("extra"), dict) else None,
                "ref_id": str(dec.get("ref_id") or ""),
                "ergebnis": folge["ergebnis"][:2000],
                "ergebnis_ok": folge["ok"],
                "kanban_status": ziel,
                "entschieden_am": datetime.datetime.now().isoformat(),
                "decision_hash": entscheidungs_hash,
            },
        )
    except Exception as audit_exc:
        logger.error(f"[Decision] Pflicht-Audit fehlgeschlagen (keine Quittung): {audit_exc}")
        await _rollback_decision(turn, "blocked", f"audit_write_failed: {audit_exc}")
        raise HTTPException(status_code=503, detail={
            "code": "decision_audit_failed", "status": "error",
            "params": {"error": str(audit_exc)[:300]},
        })


async def _write_decision_receipt(
    turn: _DecisionTurn, folge: dict, audit_ereignis: Any, entscheidungs_hash: str
) -> None:
    task_id, von, decision, dec = turn.task_id, turn.von, turn.decision, turn.dec
    try:
        await asyncio.to_thread(
            turn.self_api,
            "POST",
            "/api/operations/kanban/meta",
            {
                "kind": "task",
                "task_id": task_id,
                "decision": {
                    "status": "freigegeben" if decision == "approve" else "abgelehnt",
                    "decision_id": task_id,
                    "entschieden_von": von,
                    "entschieden_am": datetime.datetime.now().isoformat(),
                    "ergebnis_status": "ausgeführt" if folge["ok"] else "fehlgeschlagen",
                    "ergebnis": folge["ergebnis"][:600],
                    "audit_event_id": str(
                        audit_ereignis.get("event_id") or audit_ereignis.get("id") or ""
                    )
                    if isinstance(audit_ereignis, dict) else "",
                    "decision_hash": entscheidungs_hash,
                    "creator": str(dec.get("created_by") or ""),
                    "wunsch": turn.wish,
                },
            },
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
    except Exception as e:
        logger.error(f"[Decision] Sidecar-Quittung fehlgeschlagen: {e}")
        raise HTTPException(status_code=503, detail={
            "code": "decision_receipt_write_failed", "status": "error",
            "params": {"error": str(e)[:300]},
        })


def _send_decision_ping(turn: _DecisionTurn, ergebnis: str) -> None:
    try:
        from telegram_notify import send_telegram_message, tg_escape

        _e = tg_escape
        send_telegram_message(
            f"{'✅' if turn.decision == 'approve' else '❌'} <b>{_e(turn.dec.get('titel') or turn.task_id)}</b>\n"
            f"Kanban: <code>{_e(turn.ziel)}</code>\n{_e(ergebnis[:700])}"
        )
    except Exception as e:
        logger.warning(f"[Decision] Bestätigungs-Ping fehlgeschlagen: {e}")
