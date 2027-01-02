"""Router & Engine fuer Permission-Gates und zentralen Entscheidungs-Service."""
from __future__ import annotations

import asyncio
import datetime
import hashlib
import json
import logging
import os
import re
import tempfile
import threading
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from fastapi.responses import JSONResponse
from pydantic import Field

from archon.core.constants import _DECISION_TYPEN
from archon.core.permissions import (
    load_permission_gates as _load_permission_gates,
)
from archon.core.permissions import (
    save_permission_gates as _save_permission_gates,
)
from archon.routers import _decision_api
from archon.routers._decision_api import (
    _DECISION_ACTOR,
    _PK_REG_HINT,
    _consume_sse_trace,
    _decision_kanban_status,
    _issue_gate_actor_proof,
    _require_internal_gate_call,
    _run_coro_on_app_loop,
    _verify_gate_actor_proof,
)
from archon.routers._decision_api import _DECISION_HITL_TYPEN as _DECISION_HITL_TYPEN
from archon.routers._decision_api import _decision_authority_check as _decision_authority_check
from archon.routers._decision_api import _decision_hitl_proof as _decision_hitl_proof
from archon.routers._decision_followups import (
    _FOLGE_OK,
    _decision_followup_ergebnis,
    _folge_nicht,
    _pruefe_gate_antwort,
    _pruefe_move_antwort,
    _pruefe_synthese_beleg,
    _read_dossier_capped,
    _synthese_parent,
)
from archon.routers._decision_followups import _antwort_grund as _antwort_grund
from archon.routers._decision_followups import _pruefe_gate_persistiert as _pruefe_gate_persistiert
from archon.routers._decision_steps import (
    _audit_decision,
    _cas_claim,
    _DecisionTurn,
    _patch_decided_status,
    _raise_claim_error,
    _rollback_decision,
    _send_decision_ping,
    _verify_decided_status,
    _write_decision_receipt,
)
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._validated_body import TypedBody, as_payload
from backend.tool_permission_manager import (
    GATE_KIND_INSTALL,
    ToolPermissionManager,
    start_approved_installation,
)

logger = logging.getLogger("archon.routers.decisions")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["decisions"])


# Vorgabe 4: prozessweiter Lock gegen das Decide-Race (zwei parallele Decides auf denselben Task).
# WICHTIG: Der Lock wird NUR innerhalb eines einzigen sync-to_thread-Blocks gehalten — niemals
# ueber await-Hinweg, sonst wuerde er die Event-Loop blockieren.
_DECIDE_RACE_LOCK = threading.RLock()
# D14/MED: ein einziger Schreiber-Lock für config/org_hierarchy.json.
_ORG_SSOT_LOCK = threading.RLock()


# =========================================================================
# PERMISSION-GATE (Owner-Bestaetigung per Telegram)
# =========================================================================


def _execute_gate(app_main: Any, kind: str, gate_id: str, payload: dict) -> str:
    """Fuehrt ein freigegebenes Gate aus; "" bei unbekannter Gate-Art."""
    if kind == "tools_erweiterung":
        fn_save_profile = getattr(app_main, "save_profile", None)
        if not fn_save_profile:
            from archon.services.profiles_service import save_profile as fn_save_profile
        payload["_approved_gate_id"] = gate_id
        res = fn_save_profile(payload)  # type: ignore[misc]
        return f"Tools gespeichert fuer '{payload.get('id')}': " + str(res)
    if kind == "profil_loeschen":
        fn_delete_profile = getattr(app_main, "delete_profile", None)
        if not fn_delete_profile:
            from archon.services.profiles_service import delete_profile as fn_delete_profile
        res = fn_delete_profile(payload.get("profile_id", ""), approved_gate_id=gate_id)  # type: ignore[misc]
        return f"Profil '{payload.get('profile_id')}' archiviert/geloescht: " + str(res)[:120]
    if kind == GATE_KIND_INSTALL:
        start_approved_installation(str(payload.get("permission_id") or ""))
        return "Installation gestartet, das Ergebnis kommt per Telegram."
    return ""


class PermissionGateDecisionBody(TypedBody):
    """Body fuer POST /api/permission-gates/{gate_id}/decide."""

    decision: str = Field(default="", max_length=32)
    actor_proof: Optional[str] = Field(default=None, max_length=2048)
    passkey_proof_token: Optional[str] = Field(default=None, max_length=512)


class DecisionDecideBody(TypedBody):
    """Body fuer POST /api/decisions/decide."""

    task_id: str = Field(default="", max_length=256)
    decision: str = Field(default="", max_length=32)
    change_request: str = Field(default="", max_length=20_000)
    passkey_proof_token: Optional[str] = Field(default=None, max_length=512)
    actor_proof: Optional[str] = Field(default=None, max_length=2048)
    content_hash: Optional[str] = Field(default=None, max_length=256)


@router.post(
    "/api/permission-gates/{gate_id}/decide",
    dependencies=[_ArchonDepends(_require_internal_gate_call)],
)
def api_decide_permission_gate(request: Request, gate_id: str, body: PermissionGateDecisionBody = Body(...)):
    """Interner Executor für Gate-Freigaben nach der zentralen Entscheidung.

    12.10: bewusst SYNCHRON (fastapi-Threadpool) - als async blockierte
    das sync-Innenleben (Save+Telegram) die Event-Loop der ganzen App."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    fn_admin = getattr(app_main, "require_admin", _decision_api._require_admin)
    fn_admin(request)
    body = as_payload(body)  # type: ignore[assignment]

    decision = str(body.get("decision") or "").lower().strip()  # type: ignore[attr-defined]
    if decision not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="decision muss approve oder reject sein")

    fn_load_gates = getattr(app_main, "_load_permission_gates", _load_permission_gates)
    fn_save_gates = getattr(app_main, "_save_permission_gates", _save_permission_gates)

    with _DECIDE_RACE_LOCK:
        gates = fn_load_gates()
        gate = next((g for g in gates.get("gates", []) if g.get("id") == gate_id), None)
        if not gate:
            raise HTTPException(status_code=404, detail={"code": "decisions_gate_not_found", "params": {"gate_id": gate_id}})
        if gate.get("status") != "pending":
            return {"status": "already_decided", "decision": gate.get("status"), "gate_id": gate_id}

        # C04: HITL-Gate auch bei der Owner-Entscheidung selbst. Die Telegram-
        # Freigabe bleibt bestehen; fuer Hochrisiko-Kategorien ist der Proof
        # jetzt ZWINGEND — is_passkey_required() liefert auch ohne registrierte
        # Credentials True (fail-closed), der Endpoint antwortet 403/503.
        if decision == "approve":
            try:
                from archon.routers._rbac import require_session_actor
                from backend.passkey_hitl import (
                    consume_hitl_proof_token,
                    decision_proof_action,
                    is_passkey_required,
                )

                _has_svc = getattr(app_main, "_request_has_service_token", None)
                try:
                    is_service = bool(
                        callable(_has_svc) and _has_svc(request, required_scope="read_only")
                    )
                except TypeError:
                    is_service = bool(callable(_has_svc) and _has_svc(request))
                if is_service:
                    # R3-04-03/HIGH: die Freigabe-Identitaet kommt ausschließlich
                    # aus dem serverseitig signierten Followup-Proof — niemals
                    # aus `body["user_id"]` oder `request.state.user`.
                    uid = _verify_gate_actor_proof(
                        str(as_payload(body).get("actor_proof") or ""), gate_id
                    )
                else:
                    uid = require_session_actor(request)
                category = (
                    "destructive_actions" if as_payload(gate).get("kind") == "profil_loeschen" else "system"
                )
                if is_passkey_required(uid, category):
                    proof = str(
                        body.get("passkey_proof_token")  # type: ignore[attr-defined]
                        or request.headers.get("x-passkey-proof")
                        or ""
                    ).strip()
                    if not proof or not consume_hitl_proof_token(
                        proof, uid, category,
                        action=decision_proof_action("permission_gate", gate_id), resource=gate_id,
                    ):
                        raise HTTPException(
                            status_code=403,
                            detail="Passkey-Verifizierung erforderlich, um dieses Gate freizugeben." + _PK_REG_HINT,
                        )
            except HTTPException:
                raise
            except Exception as htl_err:
                logger.error(f"[Gate] HITL-Pruefung fehlgeschlagen (fail-closed): {htl_err}")
                raise HTTPException(status_code=503, detail="HITL-Pruefung nicht verfuegbar")

        ergebnis = ""
        ausgefuehrt = False
        ausfuehrungsfehler = None

        if decision == "approve":
            payload = dict(gate.get("payload") or {})
            try:
                ergebnis = _execute_gate(app_main, str(gate.get("kind") or ""), gate_id, payload)
                ausgefuehrt = bool(ergebnis)
                if not ausgefuehrt:
                    # D14/MED: ein unbekanntes Gate-Kind ist KEIN Erfolg. Das
                    # Gate wird blockiert und die Antwort ist ein Fehler —
                    # sonst quittiert der Endpoint "ok", obwohl nichts
                    # ausgeführt wurde.
                    ausfuehrungsfehler = (
                        f"Unbekanntes Gate-Kind '{gate.get('kind')}' — nichts ausgeführt"
                    )
                    ergebnis = ausfuehrungsfehler
                    gate["status"] = "blocked"
                    gate["decided_at"] = datetime.datetime.now().isoformat()
                    fn_save_gates(gates)
            except Exception as dec_err:
                logger.error(f"[Gate] Ausfuehrung nach Freigabe fehlgeschlagen: {dec_err}")
                ergebnis = f"FEHLER bei der Ausfuehrung: {dec_err}"
                ausfuehrungsfehler = str(dec_err)

            if ausgefuehrt:
                gate["status"] = "approved"
                gate["decided_at"] = datetime.datetime.now().isoformat()
                fn_save_gates(gates)
        else:
            gate["status"] = "rejected"
            gate["decided_at"] = datetime.datetime.now().isoformat()
            fn_save_gates(gates)
            if gate.get("kind") == GATE_KIND_INSTALL:
                ToolPermissionManager().resolve_proposal(
                    str((gate.get("payload") or {}).get("permission_id") or ""), action="reject")
            ergebnis = "Abgelehnt - NICHTS wurde geaendert."

    with _consume_sse_trace(body):
        try:
            from telegram_notify import send_telegram_message as _stg

            _stg(f"{'✅' if decision == 'approve' else '❌'} Rechte-Gate {gate_id}\n{ergebnis[:800]}")
        except Exception as tg2:
            logger.warning(f"[Gate] Bestaetigungs-Ping fehlgeschlagen: {tg2}")

    fn_ticker = getattr(app_main, "add_ticker", None)
    if fn_ticker:
        fn_ticker("Rechte-Gate", f"{gate_id}: {'erteilt' if decision == 'approve' else 'abgelehnt'}")
    logger.info(f"[Gate] {gate_id} -> {decision}: {ergebnis[:200]}")

    antwort = {"status": "ok", "decision": decision, "gate_id": gate_id, "ergebnis": ergebnis}
    if ausfuehrungsfehler:
        antwort["status"] = "error"
        antwort["error"] = ausfuehrungsfehler
        if str(ausfuehrungsfehler).startswith("Unbekanntes Gate-Kind"):
            return JSONResponse(status_code=422, content=antwort)
    return antwort


# =========================================================================
# ZENTRALER ENTSCHEIDUNGS-SERVICE
# =========================================================================




def _decision_self_api(method: str, path: str, payload: dict = None, timeout: float = _decision_api._DECISION_SELF_API_TIMEOUT_S):  # type: ignore[assignment]
    """Interner Aufruf: Kanban direkt im Prozess, mission-control & permission-gates per HTTP."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    if hasattr(app_main, "_decision_self_api") and app_main._decision_self_api != _decision_self_api:
        return app_main._decision_self_api(method, path, payload=payload, timeout=timeout)

    m = str(method or "GET").upper().strip()
    p = str(path or "").strip()

    # Direkter In-Process-Pfad fuer alle Kanban-Endpunkte (ohne read_only Service-Token)
    if p.startswith("/api/operations/kanban"):
        import backend.operations_api as ops_api
        from backend.operations_kanban_crud import TaskCreateRequest, TaskStatusUpdateRequest
        from backend.operations_kanban_meta import KanbanMetaSaveRequest

        if m == "POST" and p == "/api/operations/kanban/tasks":
            actor = str(_DECISION_ACTOR.get() or "decision-service").strip() or "decision-service"
            return ops_api._create_kanban_task_impl(TaskCreateRequest(**(payload or {})), actor)
        if m == "GET" and p == "/api/operations/kanban/meta":
            return ops_api.get_kanban_meta()
        if m == "POST" and p == "/api/operations/kanban/meta":
            return ops_api._persist_kanban_meta(KanbanMetaSaveRequest(**(payload or {})))
        m_status = re.fullmatch(r"/api/operations/kanban/tasks/([^/]+)/status", p)
        if m == "PATCH" and m_status:
            tid = m_status.group(1)
            actor = str(_DECISION_ACTOR.get() or "").strip()
            if not actor:
                raise ValueError("Kanban-Statuswechsel erfordert den angemeldeten Sitzungs-Akteur.")
            coro = ops_api._update_task_status_impl(tid, actor, TaskStatusUpdateRequest(**(payload or {})))
            return _run_coro_on_app_loop(coro, timeout=timeout)
        m_detail = re.fullmatch(r"/api/operations/kanban/tasks/([^/]+)", p)
        if m == "GET" and m_detail:
            return ops_api.get_task_details(m_detail.group(1))
        raise ValueError(f"Unbekannter interner Kanban-Pfad: {m} {p}")

    if not (p.startswith("/api/mission-control/") or p.startswith("/api/permission-gates/")):
        raise ValueError(f"Unbekannter interner Decision-Pfad: {m} {p}")

    import urllib.request

    url = f"{os.environ.get('ARCHON_INTERNAL_API_URL', 'http://127.0.0.1:8501')}{p}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"}
    try:
        svc_tok = app_main._get_service_token() if hasattr(app_main, "_get_service_token") else ""
        if svc_tok:
            headers["X-Archon-Service-Token"] = svc_tok
    except Exception as exc:
        # HIGH_SECURITY: Selbstaufrufe laufen ohne Service-Token dann ggf. ohne Auth-Header — sichtbar machen.
        logger.error(f"[Decision] FEHLER (HIGH_SECURITY) _decision_self_api: Service-Token konnte nicht geladen werden: {exc}")
    req = urllib.request.Request(url, data=data, method=m, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read().decode("utf-8") or "{}"
        return json.loads(raw)


def _notify_registered_decision(
    task_id: str,
    typ: str,
    titel: str,
    kurzfassung: str,
    ref_id: str,
    creator: str,
    extra: Dict[str, Any],
) -> None:
    """Leitet neu registrierte Entscheidungen (inkl. Video-Abnahme / Agent-Block) an den NotificationHub."""
    try:
        from backend.notification_hub import get_notification_hub

        push_kind = "approval"
        push_cat = "approval"
        if typ == "workflow_hitl_gate" and ref_id and ":" in str(ref_id):
            try:
                from backend.workflow_gate_context import load_workflow_gate_context
                from backend.workflow_templates import get_workflow_template

                wf_ctx = load_workflow_gate_context(str(ref_id))
                wf_id = str((wf_ctx or {}).get("workflow_id") or "")
                _, _, node_id = str(ref_id).partition(":")
                nodes = (get_workflow_template(wf_id) or {}).get("nodes") or []
                node: Dict[str, Any] = next((n for n in nodes if str(n.get("id") or "") == node_id), {})
                if "abnehmen" in (node.get("user_actions") or []):
                    push_kind = "video"
                    push_cat = "video"
            except Exception:
                pass
        elif extra.get("agent_blocked"):
            push_kind = "agent_blocked"
            push_cat = "agent_blocked"
        get_notification_hub().dispatch_notification(
            title=f"Entscheidung nötig: {str(titel or task_id)[:80]}",
            message=str(kurzfassung or titel or task_id),
            severity="WARNING",
            category=push_cat,
            metadata={
                "push_kind": push_kind,
                "who": str(extra.get("von") or creator or "Archon"),
                "task_id": str(task_id),
                "dedup_key": f"decision:{task_id}",
                "skip_telegram": True,
            },
        )
    except Exception as nh_exc:
        logger.debug(f"[Decision] NotificationHub-Dispatch uebersprungen: {nh_exc}")


def register_decision(
    task_id: str,
    typ: str,
    titel: str,
    kurzfassung: str = "",
    ref_id: str = "",
    dossier: str = None,  # type: ignore[assignment]
    body: str = "",
    extra: dict = None,  # type: ignore[assignment]
    obsidian: str = None,  # type: ignore[assignment]
    created_by: str = "",
) -> dict:
    """Haengt den Entscheidungs-Block an einen BESTEHENDEN Kanban-Task und pingt den Owner mit ✅/❌."""
    # B6 (Fail-Closed): ohne zuordenbaren Ersteller darf gar kein
    # Entscheidungs-Block registriert werden. Sonst landet eine Decision im
    # Sidecar, die am zentralen Endpoint dauerhaft mit 403 abgelehnt wird.
    creator = str(created_by or "").strip()
    if not creator:
        logger.error(
            "[Decision] Registrierung verweigert: fehlender created_by (typ=%s, task=%s).",
            typ, task_id,
        )
        return {}
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    if typ not in _DECISION_TYPEN or not task_id:
        logger.warning(f"[Decision] register_decision ohne gueltigen Typ/Task ({typ}, {task_id})")
        return {}
    try:
        dec = {
            "typ": typ,
            "ref_id": ref_id,
            "titel": titel,
            "kurzfassung": (kurzfassung or "")[:600],
            "dossier": dossier or "",
            "status": "offen",
            "kanal": "telegram+kanban",
        }
        if extra:
            dec.update(extra)
        # D14/MED (A4-Delegation): `dec.update(extra)` flacht die Konfliktbelege
        # auf Top-Level. Der HITL-Followup liest aber `dec.get("extra")` und sah
        # dadurch nur {} — consensus_verdict/veto_by/critique/synthesis gingen
        # im Auflösungs-Eintrag und im Audit-Payload verloren. Das verschachtelte
        # Original wird zusätzlich erhalten (Alt-Consumer bleiben kompatibel).
        if isinstance(extra, dict):
            dec["extra"] = dict(extra)  # type: ignore[assignment]
        # Audit D14: created_by NACH extra setzen, damit ein Produktivaufrufer
        # den Ersteller nicht über `extra` überschreiben/spoofen kann.
        dec["created_by"] = creator
        from backend.operations_kanban_crud import issue_decision_patch_proof

        fn_self_api = getattr(app_main, "_decision_self_api", _decision_self_api)
        # Bestehende Entscheidung niemals zurueck auf 'offen' setzen.
        try:
            existing_meta = fn_self_api(
                "GET", "/api/operations/kanban/meta",
                timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
            ) or {}
            existing_dec = ((existing_meta.get("tasks") or {}).get(task_id) or {}).get("decision")
            if isinstance(existing_dec, dict) and str(existing_dec.get("status") or "").strip():
                logger.warning(
                    "[Decision] Task %s besitzt bereits eine Entscheidung (status=%s) — kein Reset auf 'offen'.",
                    task_id, existing_dec.get("status"),
                )
                return {"task_id": task_id, "decision": existing_dec}
        except Exception as _meta_chk_exc:
            logger.debug("[Decision] Vorab-Meta-Check fuer %s uebersprungen: %s", task_id, _meta_chk_exc)

        dec["cas_proof"] = issue_decision_patch_proof(task_id, "offen")
        _meta_payload = {"kind": "task", "task_id": task_id, "decision": dec}
        if obsidian and str(obsidian).strip():
            _meta_payload["obsidian"] = str(obsidian).strip()

        fn_self_api(
            "POST", "/api/operations/kanban/meta", _meta_payload,
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
        markup = {
            "inline_keyboard": [
                [
                    {"text": "✅ Freigeben", "callback_data": f"app:approve:{task_id}"},
                    {"text": "❌ Ablehnen", "callback_data": f"app:reject:{task_id}"},
                ]
            ]
        }
        _ex = extra or {}
        _zahlen = []
        if _ex.get("teilberichte"):
            _zahlen.append(f"Teilberichte {_ex['teilberichte']}")
        if _ex.get("offene_punkte") is not None:
            _zahlen.append(f"Offene Punkte {_ex['offene_punkte']}")
        _anhang = None
        if dossier and os.path.basename(dossier):
            _bn = os.path.basename(dossier)
            try:
                _kb = max(1, round(os.path.getsize(dossier) / 1024))
            except Exception:
                _kb = 0
            _anhang = _bn + (f" · HTML · {_kb} KB" if _kb else "")
        _projekt = _ex.get("projekt") or (str(obsidian).split("/")[-1] if obsidian else "")
        sent = False
        # D16/Grenze 11: SSE-traceparent aus dem Decision-Payload uebernehmen,
        # damit der Telegram-Child-Span im selben Trace landet.
        with _consume_sse_trace(extra):
            try:
                from telegram_notify import (
                    decision_message,
                    send_telegram_document,
                    send_telegram_message,
                )

                caption = decision_message(
                    typ=typ,
                    titel=titel,
                    projekt=_projekt,
                    von=_ex.get("von", ""),
                    ref=ref_id,
                    kurzfassung=(kurzfassung or "")[:600],
                    zahlen=_zahlen or None,
                    anhang=_anhang,
                    fallback_ref=task_id,
                    zeit=datetime.datetime.now().strftime("%d.%m.%Y %H:%M"),
                )
                if dossier:
                    sent = send_telegram_document(dossier, caption=caption, reply_markup=markup, parse_mode="HTML")
                if not sent:
                    sent = send_telegram_message(caption, reply_markup=markup)
            except Exception as tg_err:
                logger.warning(f"[Decision] Telegram-Ping fehlgeschlagen: {tg_err}")
        _notify_registered_decision(task_id, typ, titel, kurzfassung, ref_id, creator, _ex)
        logger.info(f"[Decision] {typ} registriert: Kanban {task_id} (ref={ref_id}), Ping={sent}")
        return {"task_id": task_id, "decision": dec}
    except Exception as e:
        logger.warning(f"[Decision] Konnte Entscheidung nicht registrieren: {e}")
        return {}


def create_decision(
    typ: str,
    titel: str,
    kurzfassung: str = "",
    ref_id: str = "",
    dossier: str = None,  # type: ignore[assignment]
    body: str = "",
    extra: dict = None,  # type: ignore[assignment]
    obsidian: str = None,  # type: ignore[assignment]
    created_by: str = "",
) -> dict:
    """Legt einen NEUEN Entscheidungs-Task im Kanban an und registriert die Entscheidung darauf."""
    # B6: der Ersteller muss VOR der Task-Anlage feststehen. Ein Task ohne
    # Ersteller ist eine unauflösbare Decision (403 am decide-Endpoint).
    creator = str(created_by or "").strip()
    if not creator:
        logger.error("[Decision] Task-Anlage verweigert: created_by fehlt (typ=%s).", typ)
        return {}
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    if typ not in _DECISION_TYPEN:
        logger.warning(f"[Decision] Unbekannter Typ '{typ}'")
        return {}
    try:
        fn_self_api = getattr(app_main, "_decision_self_api", _decision_self_api)
        _actor_tok = _DECISION_ACTOR.set(creator)
        try:
            res = fn_self_api(
                "POST",
                "/api/operations/kanban/tasks",
                {
                    "title": (titel or "Entscheidung")[:180],
                    "body": body or kurzfassung,
                    "assignee": "executive_decision_architect",
                    "column": "review",
                    "priority": 1,
                },
                timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
            )
        finally:
            _DECISION_ACTOR.reset(_actor_tok)
        task_id = res.get("task_id")
        if not task_id:
            logger.warning(f"[Decision] Task-Anlage lieferte keine ID: {res}")
            return {}
    except Exception as e:
        logger.warning(f"[Decision] Konnte Entscheidungs-Task nicht anlegen: {e}")
        return {}
    fn_reg = getattr(app_main, "register_decision", register_decision)
    return fn_reg(
        task_id, typ, titel, kurzfassung, ref_id, dossier, body, extra, obsidian,
        created_by=creator,
    )


@router.get("/api/decisions/proof-action")
def api_decision_proof_action(typ: str, ref: str, task_id: str = "") -> Dict[str, str]:
    """B5: SSOT-Endpunkt fuer die HITL-Proof-Aktion.

    Das Frontend erzeugt den Aktionsstring NICHT mehr lokal, sondern liest
    ihn hier. Decide-Endpoint und Gate-Executor rufen dieselbe Funktion;
    damit existiert genau eine Quelle fuer die Aktionsbindung.
    """
    from backend.approval_content_hash import (
        resolve_decision_content_hash,
        resolve_request_content_hash,
    )
    from backend.passkey_hitl import decision_proof_action

    content_hash = ""
    if str(task_id or "").strip():
        content_hash = resolve_decision_content_hash(task_id)
    elif str(typ or "").strip() == "permission_gate" and str(ref or "").strip():
        content_hash = resolve_request_content_hash(ref)
    out: Dict[str, str] = {"action": decision_proof_action(typ, ref)}
    if content_hash:
        out["content_hash"] = content_hash
    return out


async def _followup_synthesis(pid: str, dossier: str, dec: dict) -> str:
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    aktion = f"Synthese für {pid}"
    lesbar, vorher = await _synthese_parent(pid)
    if not lesbar:
        return _folge_nicht(aktion, "Mission-Control-Store nicht lesbar — nicht verifizierbar")
    if vorher is not None and vorher.get("synthesis_finalized"):
        return _folge_nicht(aktion, "bereits finalisiert (synthesis_finalized=true)")
    try:
        full_synth = ""
        if dossier:
            # N08-F08: kein blockierender Whole-File-Read im Event-Loop,
            # harte 64k-Kappe mit sichtbarem Kürzungsmarker.
            try:
                full_synth = await asyncio.to_thread(_read_dossier_capped, dossier)
            except Exception as exc:
                logger.warning("[Decision] Dossier %s nicht lesbar: %s", dossier, exc)
                full_synth = ""
        if not full_synth:
            full_synth = dec.get("kurzfassung") or ""

        fn_finalize = getattr(app_main, "_finalize_synthesis_after_approval", None)
        if fn_finalize:
            await fn_finalize(
                pid, dossier, full_synth, "Owner-Freigabe über den Entscheidungs-Service"
            )
        else:
            from archon.core.orchestration import _finalize_synthesis_after_approval as _def_fin

            await _def_fin(pid, dossier, full_synth, "Owner-Freigabe über den Entscheidungs-Service")
    except Exception as e:
        return _folge_nicht(aktion, f"Aufruf fehlgeschlagen: {e}")
    lesbar, nachher = await _synthese_parent(pid)
    if not lesbar:
        return _folge_nicht(aktion, "Mission-Control-Store nicht lesbar — nicht verifizierbar")
    grund = _pruefe_synthese_beleg(nachher)
    if grund:
        return _folge_nicht(aktion, grund)
    return f"{_FOLGE_OK}: Synthese {pid} finalisiert (belegt: synthesis_finalized=true, status=completed)."


async def _followup_mission_start(ref: str) -> str:
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    aktion = f"Ausführung für Mission {ref or '(ohne ref_id)'}"
    if not ref:
        return _folge_nicht(aktion, "Entscheidungs-Block trägt keine ref_id")
    try:
        fn_self_api = getattr(app_main, "_decision_self_api", _decision_self_api)
        antwort = await asyncio.to_thread(
            fn_self_api, "POST", "/api/mission-control/tasks/move", {"task_id": ref, "target_status": "in_progress"},
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
    except Exception as e:
        return _folge_nicht(aktion, f"Aufruf fehlgeschlagen: {e}")
    grund = _pruefe_move_antwort(antwort, ref)
    if grund:
        return _folge_nicht(aktion, grund)
    return (
        f"{_FOLGE_OK}: Mission {ref} auf 'in_progress' verschoben und Ausführung "
        "angestoßen (belegt: move status=ok, task.status=in_progress)."
    )


async def _followup_permission_gate(ref: str, proof_token: str = "", proof_uid: str = "") -> str:
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    aktion = f"Rechte-Gate {ref or '(ohne ref_id)'}"
    if not ref:
        return _folge_nicht(aktion, "Entscheidungs-Block trägt keine ref_id")
    # A (HITL-Bypass): Hochrisiko-Gates duerfen per Service-Token NIE ohne
    # verifizierten Passkey-Proof freigegeben werden. Seit dem Fail-Closed-Fix
    # gilt das auch fuer Identitaeten ohne registrierte Credentials (403/503).
    proof = str(proof_token or "").strip()
    if not proof:
        try:
            from backend.passkey_hitl import is_passkey_required
            _uid = str(proof_uid or "owner").strip() or "owner"
            if is_passkey_required(_uid, "system") or is_passkey_required(_uid, "destructive_actions"):
                logger.error(f"[Gate] Kein HITL-Proof für {ref} — Freigabe NICHT ausgeführt, Decision bleibt pending.")
                return _folge_nicht(aktion, "kein verifizierter Passkey-Proof — Decision bleibt pending")
        except Exception as exc:
            logger.error(f"[Gate] Passkey-Konfiguration nicht lesbar (fail-closed) für {ref}: {exc}")
            return _folge_nicht(aktion, "HITL-Konfiguration nicht verfuegbar — Decision bleibt pending")
    payload = {
        "decision": "approve",
    }
    if proof:
        # Zielfeldname des Gate-Endpoints (decisions.py:91): passkey_proof_token.
        payload["passkey_proof_token"] = proof
    # Der Followup läuft per Service-Token ohne Session: die menschliche
    # Identität wird als serverseitig signierter, an dieses Gate gebundener
    # Proof übergeben — NIEMALS als frei setzbares `user_id` im Body.
    if str(proof_uid or "").strip():
        payload["actor_proof"] = _issue_gate_actor_proof(str(proof_uid).strip(), str(ref))
    try:
        fn_self_api = getattr(app_main, "_decision_self_api", _decision_self_api)
        antwort = await asyncio.to_thread(
            fn_self_api, "POST", f"/api/permission-gates/{ref}/decide", payload,
            timeout=_decision_api._DECISION_SELF_API_TIMEOUT_S,
        )
    except Exception as e:
        return _folge_nicht(aktion, f"Aufruf fehlgeschlagen: {e}")
    grund = _pruefe_gate_antwort(antwort, ref)
    if grund:
        return _folge_nicht(aktion, grund)
    return f"{_FOLGE_OK}: Rechte-Gate {ref} freigegeben (belegt: status=ok, Gate persistiert als 'approved')."


async def _decision_followup(typ: str, dec: dict, decision: str, proof_token: str = "", proof_uid: str = "") -> str:
    """Fuehrt nach der Statusaenderung die typ-spezifische Folgeaktion aus."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    ref = dec.get("ref_id") or ""
    dossier = dec.get("dossier") or ""
    if decision != "approve":
        return "Abgelehnt — keine Folgeaktion ausgeführt."
    if typ == "synthesis_freigabe":
        fn_fs = getattr(app_main, "_followup_synthesis", _followup_synthesis)
        return await fn_fs(ref or "projekt", dossier, dec)
    if typ == "mission_freigabe":
        if str(ref).startswith("evt-"):
            try:
                from backend.workflow_scheduler import approve_and_replay_hitl_event
                res = await asyncio.to_thread(approve_and_replay_hitl_event, ref)
                return f"{_FOLGE_OK}: Event-Bus HITL-Event {ref} freigegeben ({res.get('status')}, {len(res.get('triggered') or [])} Workflow-Runs gestartet)."
            except Exception as exc:
                return _folge_nicht(f"Event-Bus HITL-Freigabe {ref}", str(exc))
        return await getattr(app_main, "_followup_mission_start", _followup_mission_start)(ref)
    if typ == "permission_gate":
        return await getattr(app_main, "_followup_permission_gate", _followup_permission_gate)(ref, proof_token, proof_uid)
    if typ == "cadre_model_change":
        from plugins.arcx.ceo_cadre_governance_bridge import apply_approved_cadre_changes
        return await asyncio.to_thread(apply_approved_cadre_changes, dec, proof_uid or "operator")
    if typ == "boardroom_no_consensus":
        # D14 (Re-Audit): HITL-Auflösung darf kein Theater sein. Die manuelle
        # Auflösung wird als echter Decision-Eintrag archiviert und signiert
        # auditiert — damit gibt es einen nachweislichen Effekt ausserhalb
        # der reinen Kanban-Statusänderung.
        extra = dec.get("extra") or {}
        synthesis = str(extra.get("synthesis") or "")
        verdict = str(extra.get("consensus_verdict") or extra.get("consensus_status") or "NO_CONSENSUS")
        # D08/H1: create_decision macht zwei Selbst-HTTP-Calls (Task-Anlage +
        # Sidecar-Registrierung). Direkt im async Followup blockiert das den
        # Event-Loop bis zu 2 x 2 s — deshalb in den Worker-Thread.
        archived = await asyncio.to_thread(
            create_decision,
            "synthesis_freigabe",
            # D14: `task_id` ist hier NICHT definiert (Parameter ist `dec`);
            # ein leeres ref_id darf keinen NameError ausloesen.
            titel=f"[HITL-Auflösung] Boardroom: {str(ref or dec.get('task_id') or 'hitl-task')[:100]}",
            kurzfassung=f"Manuell aufgelöst trotz {verdict}. Synthese: {synthesis[:400]}",
            ref_id=str(ref or ""),
            body=synthesis,
            extra={
                "boardroom_resolution": "human_override",
                "original_verdict": verdict,
                "veto_by": extra.get("veto_by"),
                "critique": str(extra.get("critique") or "")[:2000],
                "synthesis": synthesis[:2000],
            },
            created_by=proof_uid or "hitl-approver",
        )
        if not archived:
            return _folge_nicht("Archivierung der Boardroom-Auflösung", "kein Decision-Eintrag angelegt")
        try:
            from backend.audit_log import chained_audit_log
            await asyncio.to_thread(
                chained_audit_log.record_event,
                category="boardroom_hitl_resolution",
                action="no_consensus_resolved_by_human",
                agent_id=proof_uid or "hitl-approver",
                payload={
                    "original_verdict": verdict,
                    "consensus_verdict": verdict,
                    "archived_decision_id": archived.get("task_id") or archived.get("id"),
                    "ref_id": str(ref or ""),
                    "veto_by": str(extra.get("veto_by") or "")[:200],
                    "critique": str(extra.get("critique") or "")[:2000],
                    "synthesis": synthesis[:2000],
                    "evidence": str(extra.get("evidence") or extra.get("consensus_status") or "")[:2000],
                },
            )
        except Exception as exc:
            return _folge_nicht("Audit der Boardroom-Auflösung", str(exc))
        return (
            f"{_FOLGE_OK}: Boardroom-{verdict} durch HITL aufgelöst und als "
            f"Decision {archived.get('id')} archiviert."
        )
    return "Keine Folgeaktion nötig (Statusänderung genügt)."


async def _run_decided_followup(turn: _DecisionTurn, app_main: Any) -> str:
    try:
        fn_followup = getattr(app_main, "_decision_followup", _decision_followup)
        return await fn_followup(turn.typ, turn.dec, turn.decision, turn.proof_token, turn.proof_uid)
    except Exception as e:
        logger.error(f"[Decision] Folgeaktion fehlgeschlagen: {e}")
        return f"FEHLER bei der Folgeaktion: {e}"


def _resume_decided_workflow(run_id: str, node_id: str, decision: str) -> str:
    """Freigabe UND Ablehnung setzen den Run fort (False = downstream wird skipped)."""
    if not (run_id and node_id):
        return " | Workflow-Resume übersprungen: ref_id enthält keine run_id:node_id-Kombination."
    try:
        # DEFERRED-Import: Helper wird parallel in Paket B (backend/workflow_dag_runner.py) gebaut.
        # schedule_workflow_resume ist ein sync-Caller (legt nur den Hintergrund-Task an) — direkt rufen.
        from backend.workflow_dag_runner import schedule_workflow_resume

        schedule_workflow_resume(
            run_id=run_id,
            gate_approvals={node_id: decision == "approve"},
        )
        return f" | Workflow-Run `{run_id}` wird am Knoten `{node_id}` fortgesetzt."
    except ImportError:
        # FALLBACK (Helper noch nicht gemerged): direkter Hintergrund-Task — markiert als Uebergang.
        try:
            from archon.core.task_registry import spawn
            from backend.workflow_dag_runner import resume_workflow_run

            spawn(
                resume_workflow_run(
                    run_id=run_id,
                    gate_approvals={node_id: decision == "approve"},
                ),
                name=f"decision_workflow_resume:{run_id}:{node_id}",
            )
            return f" | Workflow-Run `{run_id}` wird am Knoten `{node_id}` fortgesetzt (Fallback-Pfad)."
        except Exception as e:
            logger.error(f"[Decision] Workflow-Resume-Fallback fehlgeschlagen: {e}")
            return f" | Workflow-Resume nicht gestartet: {e}"
    except Exception as e:
        logger.error(f"[Decision] Workflow-Resume-Scheduling fehlgeschlagen: {e}")
        return f" | Workflow-Resume nicht gestartet: {e}"


def _change_wish(body: dict, decision: str) -> str:
    """Liest den Änderungswunsch und prüft ihn, bevor die Entscheidung beansprucht wird."""
    raw = str(body.get("change_request") or "").strip()
    if not raw:
        return ""
    from backend.for_you import GATE_TYP
    from backend.gate_change import GateChangeError, clean_wish, ensure_changeable
    from backend.operations_api import _load_kanban_meta

    if decision != "reject":
        raise HTTPException(status_code=400, detail="Ein Änderungswunsch lässt sich nicht gleichzeitig freigeben.")
    meta = (_load_kanban_meta() or {}).get("tasks") or {}
    dec = (meta.get(str(body.get("task_id") or "")) or {}).get("decision") or {}
    if dec.get("typ") != GATE_TYP:
        raise HTTPException(status_code=409, detail="Änderungswünsche gehen nur bei Schritten eines Ablaufs.")
    run_id, _, node_id = str(dec.get("ref_id") or "").partition(":")
    try:
        ensure_changeable(run_id, node_id)
        return clean_wish(raw)
    except GateChangeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


async def _rerun_with_wish(run_id: str, node_id: str, wish: str) -> str:
    """Setzt den Schritt mit dem Wunsch zurück und lässt den Lauf weiterarbeiten."""
    from backend.gate_change import apply_change
    from backend.workflow_dag_runner import schedule_workflow_resume

    try:
        await asyncio.to_thread(apply_change, run_id, node_id, wish)
        schedule_workflow_resume(run_id=run_id)
    except Exception as exc:
        logger.error("[Decision] Änderungswunsch für %s nicht umgesetzt: %s", run_id, exc)
        return f" | FEHLER beim Änderungswunsch: {exc}"
    return f" | Neue Fassung für `{run_id}` angestoßen, die Freigabe kommt danach noch einmal."


def _finalize_decided_assets(run_id: str, decision: str) -> str:
    """HITL-Sackgasse schliessen: der DAG-Resume allein setzt die Content-Assets
    nicht auf approved/scheduled. Sie blieben auf 'review' und wurden nie
    publiziert. Idempotent: nur review/draft werden umgesetzt.
    """
    try:
        from backend.content_machine import finalize_assets_for_workflow_run

        fin = finalize_assets_for_workflow_run(run_id, approved=(decision == "approve"))
        if fin.get("status") == "ok" and fin.get("updated"):
            return f" | {fin['updated']} Content-Assets → {fin['target_status']}."
    except Exception as fin_exc:
        logger.error(f"[Decision] Content-Asset-Abschluss fehlgeschlagen: {fin_exc}")
    return ""


@router.post("/api/decisions/decide", dependencies=[_ArchonDepends(_decision_api._require_admin)])
async def api_decide_decision(request: Request, body: DecisionDecideBody = Body(...)):
    payload_dict: Dict[str, Any] = as_payload(body)
    body = payload_dict  # type: ignore[assignment]
    """EINZIGER Schreibpfad für Entscheidungen — Telegram UND Kanban rufen ihn."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    task_id = str(body.get("task_id") or "").strip()  # type: ignore[attr-defined]
    decision = str(body.get("decision") or "").lower().strip()  # type: ignore[attr-defined]
    # Audit D14: ApproverIdentity NIE aus dem Body — sonst kann ein Client
    # beliebige "von"-Werte simulieren und Vier-Augen vortäuschen.
    from archon.routers._rbac import require_session_actor

    von = require_session_actor(request)
    if decision not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="decision muss approve oder reject sein")
    if not task_id:
        raise HTTPException(status_code=400, detail="task_id fehlt")
    wish = await asyncio.to_thread(_change_wish, payload_dict, decision)

    global _APP_LOOP
    _decision_api._APP_LOOP = asyncio.get_running_loop()
    _DECISION_ACTOR.set(von)

    fn_self_api = getattr(app_main, "_decision_self_api", _decision_self_api)
    turn = _DecisionTurn(
        request=request, body=body, task_id=task_id, decision=decision, von=von, self_api=fn_self_api, wish=wish
    )

    try:
        claim = await asyncio.to_thread(_cas_claim, turn)
    except Exception as e:
        raise HTTPException(status_code=502, detail={"code": "decisions_sidecar_unreadable", "params": {"error": str(e)}})
    _raise_claim_error(claim, task_id)
    if claim.get("_error") == "already_decided":
        dec = claim.get("dec") or {}
        return {
            "status": "already_decided",
            "task_id": task_id,
            "decision": decision,
            "kanban_status": dec.get("status"),
            "ergebnis": "Bereits entschieden — nicht erneut ausgeführt.",
        }
    dec = turn.dec = claim["dec"]

    fn_stat = getattr(app_main, "_decision_kanban_status", _decision_kanban_status)
    typ = turn.typ = dec.get("typ")
    # Mit Wunsch ist diese Karte erledigt; die neue Fassung bekommt eine eigene.
    ziel = turn.ziel = "done" if wish else fn_stat(typ, decision)

    patch_fehler = await _patch_decided_status(turn)
    ergebnis = await _run_decided_followup(turn, app_main)
    if typ == "workflow_hitl_gate":
        run_id, _, node_id = str(dec.get("ref_id") or "").partition(":")
        if wish:
            ergebnis += await _rerun_with_wish(run_id, node_id, wish)
        else:
            ergebnis += _resume_decided_workflow(run_id, node_id, decision)
        if run_id and not wish:
            ergebnis += _finalize_decided_assets(run_id, decision)

    # Effekt-Verifikation und Quittung: erst nach Folgeprüfung, Kanban-Zielstatus
    # und signiertem Audit-Eintrag darf "freigegeben" in den Sidecar.
    folge = _decision_followup_ergebnis(ergebnis)
    verifikation_grund = await _verify_decided_status(turn)
    fehler_grund = patch_fehler or folge["grund"] or verifikation_grund
    if fehler_grund:
        await _rollback_decision(turn, "blocked" if folge["grund"] else "offen", fehler_grund)
        raise HTTPException(status_code=502, detail={
            "code": "decision_followup_failed",
            "status": "error",
            "params": {"task_id": task_id, "grund": fehler_grund[:500]},
        })

    entscheidungs_hash = hashlib.sha256(
        json.dumps(dec, sort_keys=True, default=str).encode("utf-8")
    ).hexdigest()
    audit_ereignis = await _audit_decision(turn, folge, entscheidungs_hash)
    await _write_decision_receipt(turn, folge, audit_ereignis, entscheidungs_hash)

    if typ != "permission_gate":
        _send_decision_ping(turn, ergebnis)

    fn_ticker = getattr(app_main, "add_ticker", None)
    if fn_ticker:
        fn_ticker("Entscheidung", f"{task_id} ({typ}) -> {decision}")
    logger.info(f"[Decision] {task_id} ({typ}) -> {decision}: {ergebnis[:200]}")
    return {"status": "ok", "task_id": task_id, "decision": decision, "kanban_status": ziel, "ergebnis": ergebnis}


def _sync_org_hierarchy_node(
    p_id: str,
    name: Optional[str] = None,
    person_name: Optional[str] = None,
    avatar: Optional[str] = None,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    reasoning_level: Optional[str] = None,
):
    """Synchronisiert Profilfelder in config/org_hierarchy.json — atomar und validiert.

    D14/MED: die SSOT darf bei laufendem Betrieb nie halb geschrieben werden.
    Validierung VOR dem Lock, ein Prozess-Lock über die gesamte
    Load→Mutate→Write-Sequenz, Temp-Datei im selben Verzeichnis, fsync und
    os.replace. Danach werden ALLE mtime-basierten Konsumenten-Caches
    invalidiert (Operations, Authority-Registry, Delegation).
    """
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    with _ORG_SSOT_LOCK:
        try:
            root_dir = (
                os.path.dirname(os.path.abspath(app_main.__file__))
                if hasattr(app_main, "__file__")
                else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            )
            org_file = os.path.join(root_dir, "config", "org_hierarchy.json")
            if not os.path.exists(org_file):
                return
            with open(org_file, "r", encoding="utf-8") as f:
                org_data = json.load(f)
            # Validierung VOR jeder Schreibaktion.
            if not isinstance(org_data, dict) or not isinstance(org_data.get("nodes"), list):
                raise ValueError("org_hierarchy.json hat keine nodes-Liste")

            changed = False
            for node in org_data["nodes"]:
                if isinstance(node, dict) and node.get("id") == p_id:
                    for feld, wert in (
                        ("name", name), ("role", name), ("person_name", person_name),
                        ("avatar", avatar), ("provider", provider), ("model", model),
                        ("reasoning_level", reasoning_level),
                    ):
                        if wert:
                            node[feld] = wert
                    changed = True
            if not changed:
                return

            # Neue Daten vor dem Ersetzen serialisieren: ein Fehler darf die
            # bestehende Datei nicht antasten.
            serialisiert = json.dumps(org_data, indent=2, ensure_ascii=False)
            json.loads(serialisiert)  # Schema-/Syntax-Gegenprobe
            d = os.path.dirname(os.path.abspath(org_file)) or "."
            fd, tmp = tempfile.mkstemp(dir=d, prefix=".org_hierarchy_", suffix=".tmp")
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    # Bewusst json.dump: Test simuliert hier eine Schreibunterbrechung.
                    json.dump(org_data, f, indent=2, ensure_ascii=False)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(tmp, org_file)
            except BaseException:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
                raise
        except Exception as e:
            logger.warning(f"[SSOT] Could not sync org_hierarchy.json for {p_id}: {e}")
            return

    for modul, cache_name in (
        ("backend.operations_api", "_PROFILES_MAP_CACHE"),
        ("backend.role_budget_engine", "_AUTHORITY_CACHE"),
        ("archon.core.delegation", "_ORG_HIERARCHY_CACHE"),
    ):
        try:
            import importlib

            cache = getattr(importlib.import_module(modul), cache_name, None)
            if isinstance(cache, dict):
                if "mtime" in cache:
                    cache["mtime"] = 0.0
                if "loaded" in cache:
                    cache["loaded"] = False
        except Exception as exc:
            logger.debug(f"[SSOT] Cache-Invalidierung {modul} übersprungen: {exc}")
