"""Sub-Router fuer Approval Policies & 4-Augen-Prinzip (t-5596bd).

Ausgelagert aus backend/operations_api.py.
"""
import asyncio
import json
import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import BaseModel, ConfigDict, Field

from archon.routers._rbac import (
    forbid_viewer_writes as _forbid_viewer_writes,
)
from archon.routers._rbac import require_admin_or_503, require_session_actor

logger = logging.getLogger("archon.routers.operations_approvals")


class ApprovalPolicyUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    policy_key: str = Field(min_length=1, max_length=120)
    new_value: str = ""


class ApprovalRequestCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    domain: str = "finance"
    title: str = Field(min_length=1, max_length=300)
    amount: float = Field(default=0.0, ge=0)
    reference_id: Optional[str] = None
    payload: Optional[Dict[str, Any]] = None


class ApprovalRejectRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    reason: str = Field(min_length=1, max_length=2000)


class DelegationSetRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    is_active: bool = False
    substitute_id: str = "katharina"
    substitute_name: str = "Katharina Völk (QM)"

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])

# D14/MED (Re-Audit): die Auto-Freigabe-Schwelle ist eine Hoheits-Schwelle und
# darf NICHT ueber den Einzel-Admin-Pfad verschoben werden. Fixierter Wert als
# SSOT im Code (Seed der Engine ist 50.00) — Aenderungen nur mit code-seitiger
# Aenderung, nicht per POST /approvals/policies.
FINANCE_AUTO_APPROVAL_MAX_FIXED = "50.00"


@router.get("/approvals/policies")
def api_get_approval_policies(request: Request, domain: Optional[str] = None):
    """Gibt alle aktiven Freigaberegeln (optional gefiltert nach Domain) zurück."""
    require_admin_or_503(request)  # Freigabepolicies sind administrativ
    try:
        from backend.approval_policy_engine import approval_engine
        policies = approval_engine.get_policies(domain=domain)
        return {"status": "success", "policies": policies}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/approvals/policies")
def api_update_approval_policy(request: Request, req: ApprovalPolicyUpdateRequest):
    """Aktualisiert eine Freigaberegel revisionssicher mit SHA-256 Hash-Kette."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    policy_key = req.policy_key.strip()
    new_value = req.new_value.strip()
    user_id = require_session_actor(request)

    if not policy_key or new_value == "":
        raise HTTPException(status_code=400, detail={"code": "approvals_policy_key_value_required", "params": {}})

    # D14/MED: 50 -> 499 EUR durch EINEN Admin war moeglich, weil die Engine
    # fuer finance_auto_approval_max nur die Invariante "< four_eyes_min"
    # prueft. Der Router blockiert den Einzel-Admin-Pfad hart. Ein Ruecksetzen
    # auf den fixierten Wert bleibt als Reparaturpfad erlaubt.
    if policy_key == "finance_auto_approval_max":
        try:
            _is_fixed_value = float(new_value) == float(FINANCE_AUTO_APPROVAL_MAX_FIXED)
        except (TypeError, ValueError):
            _is_fixed_value = False
        if not _is_fixed_value:
            logger.warning(
                "Blocked single-admin change of finance_auto_approval_max to '%s' by '%s'.",
                new_value, user_id,
            )
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "approvals_policy_auto_max_fixed",
                    "message": (
                        "finance_auto_approval_max ist auf 50.00 EUR fixiert und darf nicht "
                        "durch einen einzelnen Admin erhoeht werden."
                    ),
                    "params": {"policy_key": policy_key, "fixed_value": FINANCE_AUTO_APPROVAL_MAX_FIXED},
                },
            )

    try:
        from backend.approval_policy_engine import approval_engine
        res = approval_engine.update_policy(policy_key, new_value, user_id=user_id)
        return {"status": "success", "result": res}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/approvals/policies/proposals")
def api_get_policy_change_proposals(request: Request, status: Optional[str] = None):
    """D14/MED: Vorschlaege zur Aenderung einer Hoheits-Schwelle sichtbar machen."""
    require_admin_or_503(request)
    try:
        from backend.approval_policy_engine import approval_engine
        getter = getattr(approval_engine, "get_policy_change_proposals", None)
        if callable(getter):
            proposals = getter(status=status)
        else:
            # Der Engine gibt es aktuell keinen oeffentlichen Getter; read-only
            # ueber die bestehende Verbindung — kein zweiter DB-Pfad, kein Write.
            with approval_engine._get_conn() as conn:
                sql = "SELECT * FROM approval_policy_change_proposals"
                params: list = []
                if status:
                    sql += " WHERE status = ?"
                    params.append(status)
                sql += " ORDER BY created_at DESC"
                proposals = [dict(r) for r in conn.execute(sql, params).fetchall()]
        return {"status": "success", "proposals": proposals}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/approvals/policies/proposals/{proposal_id}/approve")
def api_approve_policy_change_proposal(request: Request, proposal_id: str):
    """Zweite, unabhaengige Freigabe fuer eine Policy-Aenderung (Vier-Augen).

    D14/MED: ``approve_policy_change_proposal()`` existierte nur im Engine-Modul.
    Der Endpunkt ist der fehlende Konsument; Actor kommt ausschliesslich aus
    der verifizierten Session, nie aus dem Body.
    """
    require_admin_or_503(request)
    approver_id = require_session_actor(request)
    proposal_id = str(proposal_id or "").strip()
    if not proposal_id:
        raise HTTPException(
            status_code=400,
            detail={"code": "approvals_proposal_id_required", "params": {}},
        )
    try:
        from backend.approval_policy_engine import approval_engine
        res = approval_engine.approve_policy_change_proposal(proposal_id, approver_id=approver_id)
        return {"status": "success", "result": res}
    except ValueError as exc:
        message = str(exc)
        if "Vier-Augen" in message or "andere Person" in message:
            logger.warning(
                "Vier-Augen-Verletzung: '%s' wollte Policy-Vorschlag %s freigeben.",
                approver_id, proposal_id,
            )
            raise HTTPException(
                status_code=403,
                detail={
                    "code": "approvals_proposal_four_eyes_violation",
                    "message": message,
                    "params": {"proposal_id": proposal_id},
                },
            )
        raise HTTPException(
            status_code=400,
            detail={
                "code": "approvals_proposal_invalid",
                "message": message,
                "params": {"proposal_id": proposal_id},
            },
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# Alles, was in den Inhalts-Pruefwert einer Zeile aus ``approval_requests`` eingeht.
_ENGINE_ROW_KEYS = frozenset(
    {"id", "domain", "title", "amount", "currency", "reference_id", "requester_id", "payload_json"}
)


def _enrich_approval_items(items: list) -> list:
    from archon.routers._approval_passkey import _is_passkey_domain
    from backend.agent_authenticator import approval_category, approval_needs_passkey
    from backend.approval_content_hash import (
        content_hash_for_approval_request,
        resolve_request_content_hash,
    )
    from backend.for_you import with_zone

    out = []
    # Die Schutzstufe gilt fuer die ganze Liste: einmal lesen statt je Eintrag.
    # Beim Freigeben selbst wird sie frisch geprueft.
    needs_by_category: dict[str, bool] = {}
    for item in items:
        if not isinstance(item, dict):
            continue
        rec = dict(item)
        rid = str(rec.get("id") or "")
        # Vereinte Eintraege (gate-, dec:, kanban:) ordnet der Server beim Freigeben nur nach ID ein.
        unified = rid.startswith(("gate-", "dec:", "kanban:"))
        if not rec.get("content_hash") and rid:
            # Zeilen der Engine sind schon vollstaendig geladen, alles andere wird nachgeschlagen.
            own_row = not unified and _ENGINE_ROW_KEYS <= rec.keys()
            rec["content_hash"] = content_hash_for_approval_request(rec) if own_row else resolve_request_content_hash(rid)
        if "requires_passkey" not in rec:
            source = {"id": rid} if unified else rec
            needed = _is_passkey_domain(source) or _is_rights_gate(rid)
            if not needed:
                category = approval_category(source)
                if category not in needs_by_category:
                    needs_by_category[category] = approval_needs_passkey(category)
                needed = needs_by_category[category]
            rec["requires_passkey"] = needed
        rec["created_at"] = with_zone(rec.get("created_at"))
        out.append(rec)
    return out


# Alles, was noch ein Mensch entscheiden muss. ``escalated_blocked`` gehoert dazu:
# abgelaufen und ohne Stellvertreter, der Admin kann aber weiter entscheiden.
OPEN_REQUEST_STATUSES = ("pending", "first_approved", "escalated", "escalated_blocked")


def list_open_requests(domain: Optional[str] = None) -> list:
    """Alle offenen Freigaben, unabhaengig vom Eskalationsstand (``status=open``)."""
    from backend.approval_policy_engine import approval_engine
    from plugins.arcx.ceo_cadre_governance_bridge import list_unified_requests

    base = [row for state in OPEN_REQUEST_STATUSES for row in approval_engine.get_requests(status=state, domain=domain)]
    return list_unified_requests(base, status="pending", domain=domain)


@router.get("/approvals/requests")
def api_get_approval_requests(request: Request, status: Optional[str] = None, domain: Optional[str] = None):
    """Gibt Freigabeanfragen aus der Warteschlange zurück (inkl. Permission-Gates & Decision-Tasks)."""
    require_admin_or_503(request)
    try:
        if str(status or "").strip().lower() == "open":
            return {"status": "success", "requests": _enrich_approval_items(list_open_requests(domain))}
        from backend.approval_policy_engine import approval_engine
        from plugins.arcx.ceo_cadre_governance_bridge import list_unified_requests
        requests = list_unified_requests(approval_engine.get_requests(status=status, domain=domain), status=status, domain=domain)
        return {"status": "success", "requests": _enrich_approval_items(requests)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/approvals/requests")
def api_create_approval_request(request: Request, req: ApprovalRequestCreate):
    """Erstellt eine neue Freigabeanfrage und evaluiert Auto-Freigabe Schwellenwerte."""
    # Audit 23.11.2026: Freigabeanfragen konnten ohne Rollenzaun angelegt werden.
    require_admin_or_503(request)
    domain = req.domain.strip()
    title = req.title.strip()
    amount = req.amount
    reference_id = req.reference_id
    # Audit D04/D14: der Antragsteller kommt AUSSCHLIESSLICH aus der
    # verifizierten Session und wird mit dem Request persistiert.
    requester_id = require_session_actor(request)
    payload = dict(req.payload or {})
    payload.setdefault("_requester_id", requester_id)

    try:
        from backend.approval_policy_engine import approval_engine
        # D04/D14: kein TypeError-Schlucken mehr — der Engine-Vertrag
        # (`requester_id`) ist verdrahtet. Ein fehlender Antragsteller ist ein
        # Fehler und darf nicht still durch einen Aufruf ohne ihn ersetzt werden.
        res = approval_engine.evaluate_and_enqueue(
            domain=domain,
            title=title,
            amount=amount,
            reference_id=reference_id,
            payload=payload,
            requester_id=requester_id,
        )
        return {"status": "success", "result": res}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# Rechte-Gates, die nur mit Passkey freigegeben werden. Kader-Modellwechsel
# (cadre_model_change) bleiben ein Klick.
_PASSKEY_GATE_KINDS = frozenset({"tools_erweiterung", "profil_loeschen", "paket_installation"})


def _is_rights_gate(request_id: str) -> bool:
    from archon.routers.decisions import _load_permission_gates

    if not str(request_id).startswith("gate-"):
        return False
    gates = (_load_permission_gates() or {}).get("gates") or []
    return any(g.get("id") == request_id and g.get("kind") in _PASSKEY_GATE_KINDS for g in gates)


def _verify_request_content_hash(request: Request, request_id: str, proof_token: str = "") -> None:
    import hmac as _hmac

    client_ch = str(request.headers.get("x-content-hash") or "").strip().lower()
    proof = str(proof_token or request.headers.get("x-passkey-proof") or "").strip()
    try:
        from backend.approval_content_hash import resolve_request_content_hash
        from backend.passkey_hitl import check_hitl_proof_content_hash

        expected_ch = resolve_request_content_hash(request_id)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "content_hash_unavailable",
                "message": "Inhalts-Prüfwert konnte nicht berechnet werden — Freigabe abgebrochen.",
            },
        ) from exc
    if not expected_ch:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "content_hash_unavailable",
                "message": "Kein Inhalts-Prüfwert ermittelbar — Freigabe abgebrochen.",
            },
        )
    if client_ch and not _hmac.compare_digest(client_ch, expected_ch):
        raise HTTPException(
            status_code=409,
            detail={
                "code": "content_changed",
                "message": "Der Inhalt dieser Freigabe hat sich geändert. Bitte neu prüfen und erneut freigeben.",
                "content_hash": expected_ch,
            },
        )
    if proof:
        if not check_hitl_proof_content_hash(proof, expected_ch):
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "content_changed",
                    "message": "Der Passkey-Nachweis passt nicht zum aktuellen Inhalt. Bitte neu prüfen und erneut freigeben.",
                    "content_hash": expected_ch,
                },
            )
    elif not client_ch:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "content_hash_required",
                "message": "Inhalts-Prüfwert der Anzeige fehlt — bitte neu laden und erneut freigeben.",
                "content_hash": expected_ch,
            },
        )


def _approve_rights_gate(request: Request, gate_id: str) -> dict:
    """Derselbe Weg wie im Kanban: Passkey pruefen, dann der zentrale Gate-Executor."""
    from archon.routers._decision_api import _decision_hitl_proof
    from archon.routers._decision_followups import _FOLGE_OK
    from archon.routers.decisions import _followup_permission_gate

    proof, uid = _decision_hitl_proof(request, {}, "permission_gate", gate_id)
    _verify_request_content_hash(request, gate_id, proof)
    ergebnis = asyncio.run(_followup_permission_gate(gate_id, proof, uid))
    if not ergebnis.startswith(_FOLGE_OK):
        raise HTTPException(status_code=502, detail=ergebnis)
    return {"status": "success", "result": {"status": "approved", "gate_id": gate_id, "message": ergebnis}}


@router.post("/approvals/requests/{request_id}/approve")
def api_approve_request(request: Request, request_id: str):
    """Gibt eine anhängige Anfrage frei (unterstützt 1. und 2. Prüfer)."""
    require_admin_or_503(request)
    approver_id = require_session_actor(request)
    try:
        if _is_rights_gate(request_id):
            return _approve_rights_gate(request, request_id)
        from archon.routers._approval_passkey import _needs_passkey, require_passkey
        from backend.approval_policy_engine import approval_engine
        from plugins.arcx.ceo_cadre_governance_bridge import decide_unified_request

        raw_proof = str(request.headers.get("x-passkey-proof") or "").strip()
        req_row = approval_engine.get_request(request_id) or {"id": request_id}
        if _needs_passkey(req_row):
            # Erst gueltigen/nicht-abgelaufenen Passkey pruefen (403), dann Content-Hash (409), dann verbrauchen.
            require_passkey(request, req_row, consume=False)
            _verify_request_content_hash(request, request_id, raw_proof)
            require_passkey(request, req_row, consume=True)
        else:
            _verify_request_content_hash(request, request_id, raw_proof)
        if (unified := decide_unified_request(request_id, "approve", actor=approver_id)) is not None:
            return {"status": "success", "result": unified}
        # Audit D04/D14: Vier-Augen auch hier. Der Engine-Check in
        # approve_request() gehoert einem anderen Agenten (Handoff); dieser
        # Router suedert zusaetzlich gegen identischen Ersteller/Genehmiger.
        requester_id = ""
        try:
            row = next(
                (r for r in approval_engine.get_requests() if str(r.get("id")) == str(request_id)),
                None,
            )
            if row:
                requester_id = str(row.get("requester_id") or row.get("created_by") or "")
                if not requester_id:
                    pl = row.get("payload_json") or row.get("payload") or {}
                    if isinstance(pl, str):
                        try:
                            pl = json.loads(pl)
                        except (TypeError, ValueError):
                            pl = {}
                    requester_id = str((pl or {}).get("_requester_id") or "")
        except Exception as lookup_exc:
            logger.warning("Antragsteller fuer %s nicht lesbar: %s", request_id, lookup_exc)
        if requester_id and requester_id == approver_id:
            logger.warning(
                "Vier-Augen-Verletzung: Antragsteller '%s' will eigenen Antrag %s freigeben.",
                approver_id, request_id,
            )
            raise HTTPException(
                status_code=403,
                detail="Ersteller darf die eigene Freigabeanfrage nicht genehmigen (Vier-Augen-Prinzip).",
            )
        res = approval_engine.approve_request(request_id, approver_id=approver_id)
        try:
            from backend.workflow_scheduler import dispatch_workflow_event
            dispatch_workflow_event(source="approval", event_type="approved", title=f"Freigabe erteilt: {request_id}", summary=f"Freigegeben durch {approver_id}", payload={"request_id": request_id, "approver": approver_id}, correlation_id=f"apr-{request_id}")
        except Exception as exc:
            logger.debug(f"Event-Bus-Event fuer Freigabe {request_id} konnte nicht gesendet werden: {exc}")
        return {"status": "success", "result": res}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/approvals/requests/{request_id}/reject")
def api_reject_request(request: Request, request_id: str, req: ApprovalRejectRequest):
    """Lehnt eine anhängige Freigabeanfrage mit Begründung ab."""
    require_admin_or_503(request)
    rejected_by = require_session_actor(request)
    reason = req.reason.strip()
    try:
        from plugins.arcx.ceo_cadre_governance_bridge import decide_unified_request
        if (unified := decide_unified_request(request_id, "reject", actor=rejected_by, reason=reason)) is not None:
            return {"status": "success", "result": unified}
        from backend.approval_policy_engine import approval_engine
        res = approval_engine.reject_request(request_id, rejected_by=rejected_by, reason=reason)
        try:
            from backend.workflow_scheduler import dispatch_workflow_event
            dispatch_workflow_event(source="approval", event_type="rejected", title=f"Freigabe abgelehnt: {request_id}", summary=reason, payload={"request_id": request_id, "rejected_by": rejected_by}, correlation_id=f"rej-{request_id}")
        except Exception as exc:
            logger.debug(f"Event-Bus-Event fuer Ablehnung {request_id} konnte nicht gesendet werden: {exc}")
        return {"status": "success", "result": res}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/approvals/delegation")
def api_get_delegation(request: Request, user_id: Optional[str] = None):
    """Ruft den Urlaubs- und Vertretungsmodus ab — mit Actor-/Rollenzaun.

    Default ist der verifizierte Session-Actor, nie der Body-Wert 'admin'.
    Fremde User duerfen nur von einer verifizierten Admin-Rolle gelesen werden.
    """
    require_admin_or_503(request)  # Freigabepolicies sind administrativ
    actor = require_session_actor(request)
    target = str(user_id or "").strip() or actor
    if target != actor:
        try:
            from archon.routers.auth import get_current_user_from_request

            session_user = get_current_user_from_request(request) or {}
            role = str(session_user.get("role") or "").strip().lower()
        except Exception as exc:
            logger.error("[Approvals] Actor-Rolle nicht verifizierbar (fail-closed): %s", exc)
            role = ""
        if role != "admin":
            logger.warning(
                "[Approvals] '%s' (role=%s) wollte Vertretung von '%s' lesen.", actor, role, target
            )
            raise HTTPException(
                status_code=403,
                detail={
                    "code": "approvals_delegation_forbidden",
                    "message": "Nur die eigene Vertretung oder als verifizierter Admin fremde Vertretungen lesen.",
                },
            )
    try:
        from backend.approval_policy_engine import approval_engine
        res = approval_engine.get_delegation(user_id=target)
        return {"status": "success", "actor": actor, "delegation": res}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/approvals/delegation")
def api_set_delegation(request: Request, req: DelegationSetRequest):
    """Aktiviert oder deaktiviert den Urlaubsmodus mit Stellvertretung."""
    require_admin_or_503(request)
    user_id = require_session_actor(request)
    is_active = req.is_active
    substitute_id = req.substitute_id.strip()
    substitute_name = req.substitute_name.strip()

    try:
        from backend.approval_policy_engine import approval_engine
        res = approval_engine.set_delegation(
            user_id=user_id,
            is_active=is_active,
            substitute_id=substitute_id,
            substitute_name=substitute_name,
        )
        return {"status": "success", "result": res}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/approvals/audit-chain")
def api_get_approval_audit_chain(request: Request, limit: int = 50):
    """Liefert die kryptografisch verkettete Revisionshistorie (GoBD/ISO 27001)."""
    require_admin_or_503(request)
    try:
        from backend.approval_policy_engine import approval_engine
        chain = approval_engine.get_audit_chain(limit=limit)
        return {"status": "success", "chain": chain}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/approvals/audit-verify")
def api_verify_approval_audit(request: Request):
    """Überprüft die mathematische Gültigkeit der gesamten SHA-256 Hash-Kette."""
    require_admin_or_503(request)
    try:
        from backend.approval_policy_engine import approval_engine
        integrity = approval_engine.verify_audit_integrity()
        return {"status": "success", "integrity": integrity}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
