"""Gemeinsame Basis der Entscheidungen: Selbst-API, Sperren, Trace, Zugriffsschutz und Akteursbelege."""

from __future__ import annotations

import asyncio
import base64
import contextlib
import contextvars
import hashlib
import hmac
import json
import logging
import re
import secrets
import threading
import time
from typing import Any, Dict, Optional

from fastapi import HTTPException, Request

from archon.core.permissions import load_permission_gates as _load_permission_gates
from backend.agent_authenticator import PASSKEY_DECISION_TYPES

logger = logging.getLogger("archon.routers.decisions")


# Fail-closed 403 muss den Weg zur Erstregistrierung zeigen.
_PK_REG_HINT = " Passkey-Registrierung erforderlich: /api/auth/passkey/register/options"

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

# A (Audit 23.11.2026): Decision-Freigaben dieser Typen duerfen niemals ohne
# verifizierten, an die ref_id gebundenen Passkey-Proof ausgefuehrt werden.
# Workflow-Haltepunkte haengen zusaetzlich an der Schutzstufe (decision_needs_passkey).
_DECISION_HITL_TYPEN = PASSKEY_DECISION_TYPES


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


def _extract_client_content_hash(request: Request, body: Any) -> str:
    raw_body = body.get("content_hash") if isinstance(body, dict) else ""
    hdrs = getattr(request, "headers", None)
    raw_hdr = hdrs.get("x-content-hash") if hdrs else ""
    return str(raw_body or raw_hdr or "").strip().lower()


def _verify_decision_content_hash(
    request: Request,
    body: Any,
    task_id: str,
    dec_local: Dict[str, Any],
    proof_token: str = "",
) -> None:
    """Prueft fail-closed, dass angezeigter Inhalt und Passkey-Nachweis zum aktuellen Stand passen."""
    client_ch = _extract_client_content_hash(request, body)
    proof = str(proof_token or "").strip()
    try:
        from backend.approval_content_hash import resolve_decision_content_hash
        from backend.passkey_hitl import check_hitl_proof_content_hash

        expected_ch = resolve_decision_content_hash(task_id, dec_local)
    except Exception as exc:
        logger.error("[Decision] Inhalts-Pruefwert nicht berechenbar (fail-closed): %s", exc)
        raise HTTPException(
            status_code=503,
            detail={
                "code": "content_hash_unavailable",
                "message": "Inhalts-Prüfwert konnte nicht berechnet werden — Freigabe abgebrochen.",
            },
        )
    if not expected_ch:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "content_hash_unavailable",
                "message": "Kein Inhalts-Prüfwert ermittelbar — Freigabe abgebrochen.",
            },
        )
    if client_ch and not hmac.compare_digest(client_ch, expected_ch):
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
    elif typ in ("boardroom_no_consensus", "synthesis_freigabe", "workflow_hitl_gate"):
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
