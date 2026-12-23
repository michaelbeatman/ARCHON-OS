"""Router & Engine fuer Permission-Gates und zentralen Entscheidungs-Service."""
from __future__ import annotations

import asyncio
import base64
import contextlib
import datetime
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import tempfile
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from fastapi.responses import JSONResponse

from archon.core.constants import _DECISION_TYPEN
from archon.core.permissions import (
    load_permission_gates as _load_permission_gates,
)
from archon.core.permissions import (
    save_permission_gates as _save_permission_gates,
)
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._validated_body import PassthroughBody, as_payload

logger = logging.getLogger("archon.routers.decisions")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["decisions"])

_FOLGE_OK = "Folgeaktion ausgeführt"
# Fail-closed 403 muss den Weg zur Erstregistrierung zeigen.
_PK_REG_HINT = " Passkey-Registrierung erforderlich: /api/auth/passkey/register/options"

# Vorgabe 4: prozessweiter Lock gegen das Decide-Race (zwei parallele Decides auf denselben Task).
# WICHTIG: Der Lock wird NUR innerhalb eines einzigen sync-to_thread-Blocks gehalten — niemals
# ueber await-Hinweg, sonst wuerde er die Event-Loop blockieren.
_DECIDE_RACE_LOCK = threading.RLock()
# D14/MED: ein einziger Schreiber-Lock für config/org_hierarchy.json.
_ORG_SSOT_LOCK = threading.RLock()
# D08/H1: Selbst-HTTP ist auf 2 s begrenzt und der globale Lock wird NIE ueber
# einen Netzwerkaufruf gehalten. Die CAS-Serialisierung läuft ueber einen Lock
# PRO task_id: gleiche Task bleibt atomar, verschiedene Tasks blockieren sich
# nicht gegenseitig (frueher: bis 30 s Serialisierung aller Freigaben).
_DECISION_SELF_API_TIMEOUT_S = 2.0
_DECISION_TASK_LOCKS: Dict[str, Any] = {}
_DECISION_TASK_LOCKS_GUARD = threading.Lock()


def _decision_task_lock(task_id: str) -> Any:
    """Lock genau fuer diesen Task — nur der CAS-Streck darf serializeeren."""
    with _DECISION_TASK_LOCKS_GUARD:
        lock = _DECISION_TASK_LOCKS.get(task_id)
        if lock is None:
            lock = threading.RLock()
            _DECISION_TASK_LOCKS[task_id] = lock
        return lock


# R3-04-03/HIGH: Der interne Gate-Followup läuft mit Service-Token und darf
# die menschliche Identität NICHT als rohen Body-Wert setzen. Produzent und
# Konsument liegen in diesem Modul; der HMAC-Key verlässt den Prozess nie.
_DECISION_ACTOR_PROOF_KEY = secrets.token_bytes(32)
_DECISION_ACTOR_PROOF_TTL_S = 300


def _issue_gate_actor_proof(uid: str, gate_id: str) -> str:
    """Signiert den verifizierten Session-Actor an ein konkretes Gate."""
    payload = {
        "uid": str(uid or "").strip(),
        "gate": str(gate_id or "").strip(),
        "iat": int(time.time()),
    }
    if not payload["uid"] or not payload["gate"]:
        raise ValueError("Gate-Actor-Proof ohne Identität oder Ziel.")
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    signature = hmac.new(_DECISION_ACTOR_PROOF_KEY, raw, hashlib.sha256).hexdigest()
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=") + "." + signature


def _verify_gate_actor_proof(proof: str, gate_id: str) -> str:
    """Nur ein signierter, gate-gebundener und frischer Actor-Proof zählt."""
    try:
        raw_b64, signature = str(proof or "").strip().rsplit(".", 1)
        raw = base64.urlsafe_b64decode(raw_b64 + "=" * (-len(raw_b64) % 4))
        payload = json.loads(raw.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=403, detail="Kein verifizierter Gate-Actor-Proof.") from exc
    if not isinstance(payload, dict):
        raise HTTPException(status_code=403, detail="Ungueltiger Gate-Actor-Proof.")
    expected = hmac.new(_DECISION_ACTOR_PROOF_KEY, raw, hashlib.sha256).hexdigest()
    if (
        not hmac.compare_digest(signature, expected)
        or str(payload.get("gate") or "") != str(gate_id or "")
        or int(payload.get("iat") or 0) < int(time.time()) - _DECISION_ACTOR_PROOF_TTL_S
        or not str(payload.get("uid") or "").strip()
    ):
        raise HTTPException(status_code=403, detail="Gate-Actor-Proof ungueltig oder abgelaufen.")
    return str(payload["uid"]).strip()


def _sse_trace_values(source: Any) -> tuple:
    """traceparent/tracestate aus einer SSE-Payload lesen (flach oder verschachtelt)."""
    if not isinstance(source, dict):
        return "", ""
    candidates = [source]
    for key in ("data", "sse", "event", "trace", "trace_context", "meta"):
        nested = source.get(key)
        if isinstance(nested, dict):
            candidates.append(nested)
    tp, ts = "", ""
    for candidate in candidates:
        lowered = {str(k).lower(): v for k, v in candidate.items()}
        if not tp:
            raw_tp = lowered.get("traceparent") or lowered.get("trace_parent") or ""
            tp = str(raw_tp) if raw_tp else ""
        if not ts:
            raw_ts = lowered.get("tracestate") or ""
            ts = str(raw_ts) if raw_ts else ""
        if tp:
            break
    return tp, ts


@contextlib.contextmanager
def _consume_sse_trace(source: Any) -> Any:
    """D16/Grenze 11: SSE-traceparent validieren und als aktiven Kontext setzen.

    Der Telegram-Adapter oeffnet in ``_telegram_trace_headers()`` bereits einen
    Child-Span; er braucht dazu nur einen gueltigen Elternkontext. Ungueltige
    oder fehlende Header fuehren bewusst zu keinem Kontextwechsel.
    """
    tp, ts = _sse_trace_values(source)
    cm = None
    if tp:
        try:
            from backend.trace_context import parse_traceparent, use_trace_context
            if parse_traceparent(tp):
                cm = use_trace_context(traceparent=tp, tracestate=ts or None)
            else:
                logger.debug("[Decision] Ungueltiger SSE-traceparent verworfen: %s", tp[:80])
        except Exception as exc:
            logger.warning("[Decision] SSE-Trace-Kontext nicht uebernommen: %s", exc)
            try:
                from backend.trace_context import note_local_trace_error as _note
                _note("decision-sse-trace", exc)
            except Exception:
                pass
    if cm is None:
        yield
        return
    with cm:
        yield


def _require_admin(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


# =========================================================================
# PERMISSION-GATE (Owner-Bestaetigung per Telegram)
# =========================================================================


def _require_internal_gate_call(request: Request) -> None:
    """4a: der Gate-Executor ist HTTP-seitig nur für den Decision-Service da.

    Als Router-Dependency (nicht im Handler-Body) greift sie für jeden
    echten HTTP-Call — auch für Admins mit Passkey. Der Decision-Service
    ruft den Endpunkt per Service-Token auf; direkte Python-Calls aus
    internen Modulen/Tests umgehen bewusst nur den HTTP-Zaun, nicht die
    HITL-/Vier-Augen-Logik im Handler.
    """
    from archon.core.provider_registry import get_provider

    app_main = get_provider("app_main")
    hat_svc = getattr(app_main, "_request_has_service_token", None)
    if callable(hat_svc) and hat_svc(request):
        return
    raise HTTPException(
        status_code=403,
        detail="Gate-Entscheidungen nur intern (Decision-Service). "
               "Externe Freigaben: POST /api/decisions/decide.",
    )


@router.post(
    "/api/permission-gates/{gate_id}/decide",
    dependencies=[_ArchonDepends(_require_internal_gate_call)],
)
def api_decide_permission_gate(request: Request, gate_id: str, body: PassthroughBody = Body(...)):
    """Interner Executor für Gate-Freigaben nach der zentralen Entscheidung.

    12.10: bewusst SYNCHRON (fastapi-Threadpool) - als async blockierte
    das sync-Innenleben (Save+Telegram) die Event-Loop der ganzen App."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    fn_admin = getattr(app_main, "require_admin", _require_admin)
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
                fn_save_profile = getattr(app_main, "save_profile", None)
                if not fn_save_profile:
                    from archon.services.profiles_service import save_profile as fn_save_profile
                fn_delete_profile = getattr(app_main, "delete_profile", None)
                if not fn_delete_profile:
                    from archon.services.profiles_service import delete_profile as fn_delete_profile

                if gate.get("kind") == "tools_erweiterung":
                    payload["_approved_gate_id"] = gate_id
                    res = fn_save_profile(payload)  # type: ignore[misc]
                    ergebnis = f"Tools gespeichert fuer '{payload.get('id')}': " + str(res)
                    ausgefuehrt = True
                elif gate.get("kind") == "profil_loeschen":
                    res = fn_delete_profile(payload.get("profile_id", ""), approved_gate_id=gate_id)  # type: ignore[misc]
                    ergebnis = f"Profil '{payload.get('profile_id')}' archiviert/geloescht: " + str(res)[:120]
                    ausgefuehrt = True
                else:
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


def _decision_kanban_status(typ: str, decision: str) -> str:
    """Semantik der Entscheidung -> Kanban-Zielstatus (review = offen)."""
    approve = decision == "approve"
    return {
        "delegation_review": "todo" if approve else "archived",
        "synthesis_freigabe": "done" if approve else "archived",
        "mission_freigabe": "in_progress" if approve else "archived",
        "permission_gate": "done" if approve else "archived", "cadre_model_change": "done" if approve else "archived",
        "workflow_hitl_gate": "done" if approve else "blocked",
    }.get(typ, "todo" if approve else "archived")


import contextvars

_DECISION_ACTOR: contextvars.ContextVar[str] = contextvars.ContextVar("_DECISION_ACTOR", default="")
_APP_LOOP: Optional[asyncio.AbstractEventLoop] = None


def _run_coro_on_app_loop(coro: Any, timeout: float) -> Any:
    """Fuehrt eine Coroutine auf dem laufenden App-Event-Loop aus (kein asyncio.run im Thread)."""
    loop = _APP_LOOP
    if loop is None or not loop.is_running():
        try:
            running = asyncio.get_running_loop()
            if running.is_running():
                loop = running
        except RuntimeError:
            loop = None
    if loop is None or not loop.is_running():
        coro.close()
        raise RuntimeError("Kein laufender App-Event-Loop fuer internen Kanban-Statuswechsel verfuegbar.")
    fut = asyncio.run_coroutine_threadsafe(coro, loop)
    return fut.result(timeout=timeout)


def _decision_self_api(method: str, path: str, payload: dict = None, timeout: float = _DECISION_SELF_API_TIMEOUT_S):  # type: ignore[assignment]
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
                timeout=_DECISION_SELF_API_TIMEOUT_S,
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
            timeout=_DECISION_SELF_API_TIMEOUT_S,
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
                timeout=_DECISION_SELF_API_TIMEOUT_S,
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


def _folge_nicht(aktion: str, grund: str) -> str:
    """Ehrliche Meldung: nichts ausgefuehrt, Grund aus der Antwort."""
    return f"Folgeaktion nicht ausgeführt: {aktion} — {grund}"


def _antwort_grund(antwort: Any) -> str:
    """Kurzgrund aus einer Fehlerantwort, ohne den Body zu verschlucken."""
    if not isinstance(antwort, dict):
        return f"Antwort ist kein JSON-Objekt ({type(antwort).__name__})"
    detail = antwort.get("error") or antwort.get("detail") or antwort.get("ergebnis")
    return str(detail or antwort.get("status") or "ohne Begründung")[:300]


def _pruefe_move_antwort(antwort: Any, ref: str) -> str:
    """Vertrag von POST /api/mission-control/tasks/move: {"status": "ok", "task": {...}}"""
    if not isinstance(antwort, dict) or antwort.get("status") != "ok":
        return _antwort_grund(antwort)
    task = antwort.get("task")
    if not isinstance(task, dict):
        return "Antwort ohne Task-Objekt"
    if str(task.get("id") or "") != str(ref):
        return f"Antwort betrifft Task '{task.get('id')}' statt '{ref}'"
    if task.get("status") != "in_progress":
        return f"Task-Status '{task.get('status')}' statt 'in_progress'"
    return ""


def _pruefe_gate_persistiert(ref: str) -> str:
    """Persistierter Gate-Status: nur ein 'approved'-Gate gilt als ausgefuehrt."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    fn_load_gates = getattr(app_main, "_load_permission_gates", _load_permission_gates)
    try:
        gates = fn_load_gates() or {}
    except Exception as e:
        return f"Gate-Status nicht lesbar ({e})"
    gate = next((g for g in gates.get("gates", []) if str(g.get("id")) == str(ref)), None)
    if gate is None:
        return f"Gate '{ref}' nicht im Gate-Store gefunden"
    if gate.get("status") != "approved":
        return f"Gate-Status '{gate.get('status')}' statt 'approved'"
    return ""


def _pruefe_gate_antwort(antwort: Any, ref: str) -> str:
    """Vertrag von POST /api/permission-gates/{id}/decide: status ok|error|already_decided."""
    if not isinstance(antwort, dict) or antwort.get("status") != "ok":
        return _antwort_grund(antwort)
    if str(antwort.get("gate_id") or "") != str(ref):
        return f"Antwort betrifft Gate '{antwort.get('gate_id')}' statt '{ref}'"
    if str(antwort.get("decision") or "").lower() != "approve":
        return f"Antwort meldet Entscheidung '{antwort.get('decision')}' statt 'approve'"
    return _pruefe_gate_persistiert(ref)


# A (Audit 23.11.2026): Decision-Freigaben dieser Typen duerfen niemals ohne
# verifizierten, an die ref_id gebundenen Passkey-Proof ausgefuehrt werden.
_DECISION_HITL_TYPEN = {
    "permission_gate", "mission_freigabe", "boardroom_no_consensus", "synthesis_freigabe",
}


def _decision_authority_check(actor: str) -> tuple[bool, str]:
    """M5/D14: Organigramm-SSOT + menschlicher Stellvertreter als einzige Instanz.

    RBAC-admin allein ist KEINE Freigabeautoritaet. Ein Stellvertreter zaehlt
    nur mit aktiver, in der Policy-Engine persistierter Delegation einer
    zuständigen Instanz und einem verifizierten menschlichen Principal.
    """
    from archon.core.profiles import get_approval_authority_ids

    autoritaeten = {str(x).strip() for x in (get_approval_authority_ids() or ()) if str(x).strip()}
    if not autoritaeten:
        logger.error("[Decision] Keine Freigabeinstanz im Organigramm — fail-closed.")
        return False, "no_authority_configured"
    principal = str(actor or "").strip()
    if principal in autoritaeten:
        return True, "org_authority"

    def _tokens(value: str) -> frozenset:
        return frozenset(t for t in re.split(r"[^a-z0-9]+", str(value or "").lower()) if t)

    token = _tokens(principal)
    try:
        from backend.approval_policy_engine import approval_engine

        for authority_id in sorted(autoritaeten):
            delegation = approval_engine.get_delegation(user_id=authority_id) or {}
            if not bool(delegation.get("is_active")):
                continue
            substitute = str(delegation.get("substitute_id") or "").strip()
            if not substitute or not (_tokens(substitute) & token) or not (token & _tokens(substitute)):
                continue
            verified = approval_engine.validate_human_deputy(
                substitute, delegating_user_id=authority_id, domain="governance"
            )
            if verified:
                return True, "verified_deputy_of:" + authority_id
    except Exception as exc:
        logger.error("[Decision] Stellvertreter-Pruefung fehlgeschlagen (fail-closed): %s", exc)
        return False, "deputy_check_failed"
    return False, "not_approval_authority"


def _decision_session_actor_uid(request: Request) -> str:
    """Einzige Autoritaet fuer die Proof-Identitaet: der Session-Actor.

    WICHTIG (User-Entscheidung 24.11.2026): Der externe Decision-Endpoint
    akzeptiert NIEMALS eine Client-UID aus dem Body (``user_id``, ``username``
    o. a.) als Proof-Identitaet. Body-``user_id`` wird ausschliesslich vom
    internen Service-Token-Followup an den Gate-Endpoint weitergegeben
    (siehe ``_followup_permission_gate``). Diese Funktion liest bewusst nur
    den Request (Session/Cookie/Header) — nie den Body.
    """
    try:
        from archon.routers.auth import get_current_user_from_request
        actor = get_current_user_from_request(request)
    except Exception as exc:
        logger.error(f"[Decision] HITL-Actor nicht ermittelbar (fail-closed): {exc}")
        raise HTTPException(status_code=503, detail="HITL-Actor nicht verfuegbar")
    uid = str(actor.get("id") or actor.get("username") or "").strip()
    if not uid or str(actor.get("role") or "") == "anonymous":
        raise HTTPException(status_code=403, detail="Kein authentifizierter Session-Actor fuer den Passkey-Proof.")
    return uid


def _decision_hitl_proof(request: Request, body: dict, typ: str, ref: str) -> tuple:
    """Prueft den HITL-Proof einer Decision-Freigabe (fail-closed).

    Liefert ``(proof_token, uid)`` zurueck. Für Gate-Freigaben wird der Proof
    bewusst NICHT konsumiert (``consume=False``): derselbe Token wird vom
    Followup an den Gate-Endpoint weitergeleitet und dort genau einmal
    verbraucht. Governance-Typen haben keinen solchen Followup-Konsumenten
    und werden hier genau einmal verbraucht (kein Replay).

    Die Bindung an ``resource=ref`` stellt sicher, dass ein Proof fuer Gate A
    keine Mission B oder Gate B freigeben kann.

    Identitaet: ausschliesslich ``_decision_session_actor_uid(request)``. Der
    ``body``-Parameter existiert nur fuer den Proof-Token; eine dort mitgelieferte
    UID wird ignoriert (siehe ``_decision_session_actor_uid``).
    """
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    from backend.passkey_hitl import (
        consume_hitl_proof_token,
        decision_proof_action,
        is_passkey_required,
    )

    # Ohne ref_id gibt es keine Zielbindung fuer den Proof -> fail-closed.
    if not str(ref or "").strip():
        raise HTTPException(status_code=403, detail="Entscheidung ohne ref_id — kein HITL-Proof moeglich.")

    uid = _decision_session_actor_uid(request)

    consume_proof = False
    if typ == "permission_gate":
        fn_load_gates = getattr(app_main, "_load_permission_gates", _load_permission_gates)
        try:
            gates = fn_load_gates() or {}
        except Exception:
            gates = {}  # Kategorie bleibt 'system' (Hochrisiko) -> fail-closed
        gate = next((g for g in gates.get("gates", []) if str(g.get("id")) == str(ref)), None)
        category = "destructive_actions" if gate and gate.get("kind") == "profil_loeschen" else "system"
    elif typ in ("boardroom_no_consensus", "synthesis_freigabe"):
        # M2/N14-F01: "governance" ist in der passkey-SSOT (M1-Datei, tabu)
        # weder HIGH-RISK noch DEFAULT — is_passkey_required() lieferte False
        # und der Decide-Endpoint finalisierte ohne HITL-Nachweis. Lokal auf
        # "system" eskalieren (UV-Pflicht, auch ohne Credentials 403) und den
        # Proof hier verbrauchen: der Governance-Followup leitet ihn nicht
        # weiter, sonst bliebe er 120 s replaybar.
        category = "system"
        consume_proof = True
    else:
        category = "system"
    # B5: EIN Aktionsstring aus der SSOT — identisch mit Gate-Executor und
    # Frontend. `typ` allein war die Divergenzursache (jede Freigabe 403).
    action = decision_proof_action(typ, ref)

    # Fail-closed (D04): is_passkey_required() ist fuer system /
    # destructive_actions auch OHNE Credentials True. Der fruehere
    # Kurzschluss `if not required: return "", uid` ist damit wirkungslos
    # bzw. wird entfernt: ohne Proof gibt es 403, nie ein stilles Ueberspringen.
    try:
        if not is_passkey_required(uid, category):
            return "", uid
    except Exception as exc:
        logger.error(f"[Decision] Passkey-Konfiguration nicht lesbar (fail-closed): {exc}")
        raise HTTPException(status_code=503, detail="HITL-Konfiguration nicht verfuegbar")

    proof = str(body.get("passkey_proof_token") or "").strip()
    if not proof:
        proof = str(request.headers.get("x-passkey-proof") or "").strip()
    if not proof:
        raise HTTPException(
            status_code=403,
            detail="Passkey-Verifizierung erforderlich, um diese Entscheidung freizugeben." + _PK_REG_HINT,
        )

    try:
        ok = consume_hitl_proof_token(
            proof, uid, category, action=action, resource=ref, consume=consume_proof
        )
    except Exception as exc:
        logger.error(f"[Decision] HITL-Pruefung fehlgeschlagen (fail-closed): {exc}")
        raise HTTPException(status_code=503, detail="HITL-Pruefung nicht verfuegbar")
    if not ok:
        logger.warning(f"[Decision] Ungueltiger/abweichend gebundener HITL-Proof fuer {typ} {ref} (uid={uid}).")
        raise HTTPException(
            status_code=403,
            detail="Ungueltiger oder nicht an diese Entscheidung gebundener Passkey-Proof." + _PK_REG_HINT,
        )
    return proof, uid


@router.get("/api/decisions/proof-action")
def api_decision_proof_action(typ: str, ref: str) -> Dict[str, str]:
    """B5: SSOT-Endpunkt fuer die HITL-Proof-Aktion.

    Das Frontend erzeugt den Aktionsstring NICHT mehr lokal, sondern liest
    ihn hier. Decide-Endpoint und Gate-Executor rufen dieselbe Funktion;
    damit existiert genau eine Quelle fuer die Aktionsbindung.
    """
    from backend.passkey_hitl import decision_proof_action

    return {"action": decision_proof_action(typ, ref)}


def _pruefe_synthese_beleg(task: Any) -> str:
    """Persistierter Parent-Task der Synthese: finalized UND completed."""
    if task is None:
        return "Parent-Task nicht in Mission Control gefunden"
    if not task.get("synthesis_finalized"):
        return "synthesis_finalized nicht gesetzt"
    if task.get("status") != "completed":
        return f"Parent-Status '{task.get('status')}' statt 'completed'"
    return ""


async def _synthese_parent(pid: str):
    """(lesbar, task) aus dem persistierten Mission-Control-Store."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    fn_load_mc = getattr(app_main, "_load_mission_control_data", None)
    try:
        if fn_load_mc:
            data = await asyncio.to_thread(fn_load_mc) or {}
        else:
            from archon.core.mission_control import _load_mission_control_data as _def_load_mc

            data = await asyncio.to_thread(_def_load_mc) or {}
    except Exception as e:
        logger.warning(f"[Decision] Mission-Control-Store nicht lesbar: {e}")
        return False, None
    task = next((t for t in data.get("tasks", []) if str(t.get("id")) == str(pid)), None)
    return True, task


DOSSIER_READ_CAP_CHARS = 64_000


def _read_dossier_capped(path: str, max_chars: int = DOSSIER_READ_CAP_CHARS) -> str:
    """N08-F08: Sync-Helfer, NUR via asyncio.to_thread aufrufen, hart gekappt."""
    limit = max(1, min(int(max_chars or DOSSIER_READ_CAP_CHARS), DOSSIER_READ_CAP_CHARS))
    if not path or not os.path.isfile(path):
        return ""
    try:
        total_bytes = os.path.getsize(path)
    except OSError:
        total_bytes = 0
    with open(path, "r", encoding="utf-8", errors="replace") as df:
        text = df.read(limit + 1)
    if len(text) > limit:
        return (
            text[:limit]
            + f"\n\n[… gekürzt: Dossier {os.path.basename(path)}, "
            f"mindestens {max(total_bytes, len(text))} Byte …]"
        )
    return text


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
            timeout=_DECISION_SELF_API_TIMEOUT_S,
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
            timeout=_DECISION_SELF_API_TIMEOUT_S,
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
            chained_audit_log.record_event(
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


# D14/HIGH: "Erfolg ohne Effekt" darf keine Quittung erzeugen. Die
# Folgeaktionen bleiben als String-Vertrag (alte Tests/Consumer), aber der
# Endpoint bewertet das Ergebnis strukturiert. Jeder Fehler-Marker ⇒ ok=False.
_FOLGE_FEHLER_MARKER = (
    "Folgeaktion nicht ausgeführt:",
    "FEHLER",
    "nicht gestartet",
    "übersprungen",
    "nicht verifizierbar",
)


def _folge_fehler_grund(text: Any) -> str:
    """Gibt den Grund zurück, wenn der Folgetext keinen Effekt belegt."""
    wert = str(text or "")
    for marker in _FOLGE_FEHLER_MARKER:
        if marker in wert:
            return wert[:500]
    return ""


def _decision_followup_ergebnis(ergebnis_text: Any) -> Dict[str, Any]:
    """Strukturierte Bewertung einer Folgeaktion (ok/effekt/grund)."""
    text = str(ergebnis_text or "")
    grund = _folge_fehler_grund(text)
    return {
        "ok": not grund,
        "ergebnis": text,
        "effekt": "" if grund else text[:300],
        "grund": grund,
    }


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
    autorisiert, grund = _decision_authority_check(von)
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
        turn.proof_token, turn.proof_uid = _decision_hitl_proof(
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
            timeout=_DECISION_SELF_API_TIMEOUT_S,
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
            timeout=_DECISION_SELF_API_TIMEOUT_S,
        )
        dec_local = (meta.get("tasks", {}).get(task_id, {}) or {}).get("decision")
        if not dec_local:
            return {"_error": "no_decision"}
        if (dec_local.get("status") or "offen") != "offen":
            return {"_error": "already_decided", "dec": dec_local}
        error = _four_eyes_claim_error(turn, dec_local)
        if not error and approve:
            error = _authority_claim_error(turn, dec_local)
        if not error and approve and str(dec_local.get("typ") or "") in _DECISION_HITL_TYPEN:
            error = _hitl_proof_claim_error(turn, dec_local)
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
            timeout=_DECISION_SELF_API_TIMEOUT_S,
        )
    except Exception as e:
        logger.error(f"[Decision] Kanban-Statusupdate fehlgeschlagen (keine Quittung): {e}")
        return str(e)
    return ""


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


async def _verify_decided_status(turn: _DecisionTurn) -> str:
    """Prueft, ob der Kanban-Zielstatus wirklich steht; liefert den Grund oder ''."""
    task_id, ziel = turn.task_id, turn.ziel
    try:
        task_nachher = await asyncio.to_thread(
            turn.self_api, "GET", f"/api/operations/kanban/tasks/{task_id}",
            timeout=_DECISION_SELF_API_TIMEOUT_S,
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
                timeout=_DECISION_SELF_API_TIMEOUT_S,
            )
        except Exception as exc:
            logger.error(f"[Decision] CAS-Rollback fehlgeschlagen: {exc}")
    try:
        rollback_beleg = issue_decision_patch_proof(task_id, "review")
        turn.self_api(
            "PATCH", f"/api/operations/kanban/tasks/{task_id}/status",
            {"status": "review", "source": "decision", "decision_patch_proof": rollback_beleg},
            timeout=_DECISION_SELF_API_TIMEOUT_S,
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
                },
            },
            timeout=_DECISION_SELF_API_TIMEOUT_S,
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


@router.post("/api/decisions/decide", dependencies=[_ArchonDepends(_require_admin)])
async def api_decide_decision(request: Request, body: PassthroughBody = Body(...)):
    body = as_payload(body)  # type: ignore[assignment]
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

    global _APP_LOOP
    _APP_LOOP = asyncio.get_running_loop()
    _DECISION_ACTOR.set(von)

    fn_self_api = getattr(app_main, "_decision_self_api", _decision_self_api)
    turn = _DecisionTurn(
        request=request, body=body, task_id=task_id, decision=decision, von=von, self_api=fn_self_api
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
    ziel = turn.ziel = fn_stat(typ, decision)

    patch_fehler = await _patch_decided_status(turn)
    ergebnis = await _run_decided_followup(turn, app_main)
    if typ == "workflow_hitl_gate":
        run_id, _, node_id = str(dec.get("ref_id") or "").partition(":")
        ergebnis += _resume_decided_workflow(run_id, node_id, decision)
        if run_id:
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
