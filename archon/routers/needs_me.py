"""M70/M74 — Router für das „Braucht mich“-Panel (neu, nicht in main.py registriert).

Der Integrator registriert::

    from archon.routers import needs_me as needs_me_router
    app.include_router(needs_me_router.router, prefix="/api/needs-me")

Alle Endpunkte verlangen eine verifizierte menschliche Rolle (admin/operator).
Service-Tokens, Viewer, Agenten- und Systemidentitäten werden mit 403 abgewiesen.
Der Router enthält bewusst KEINE Freigabe-/Reject-Route: das Panel bereitet
Entscheidungen vor, es erteilt sie nicht.
"""

from __future__ import annotations

import asyncio
import hmac
import logging
from collections.abc import Callable, Mapping
from typing import Any, Literal

from fastapi import APIRouter, Body, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from backend import (
    arcx_harness_apply,
    for_you,
    harness_pending,
    short_video_cut,
    short_video_upload,
    topic_suggestions,
)
from backend.auto_review import AutoReviewRequest, run_auto_review
from backend.needs_me_panel import (
    NEEDS_ME_SSE_EVENT,
    NeedsMeBundle,
    collect_needs_me,
    is_agent_identity,
    normalize_escalation,
    sse_payload,
)

logger = logging.getLogger("archon.routers.needs_me")

# M95: nur menschliche Freigabeberechtigte. Viewer/Service/Agent nie.
_ALLOWED_ROLES: frozenset[str] = frozenset({"admin", "operator"})

# Injektionspunkt für den Integrator (M68/M69/M95-Verdrahtung).
# `collect`, `review`, `resolve_escalation`, `emit_event`, `get_current_user`.
_DEPS: dict[str, Callable[..., Any]] = {}

router = APIRouter(dependencies=[Depends(_forbid_viewer_writes)])


class EscalationPreviewBody(BaseModel):
    """Parameter für die read-only Vertretungsprüfung (kein Statuswechsel)."""

    model_config = ConfigDict(extra="ignore")

    owner: str = Field(default="admin", min_length=1, max_length=120)
    domain: str = Field(default="finance", max_length=80)
    requester_id: str = ""
    first_approver: str = ""


def configure(**deps: Callable[..., Any]) -> None:
    """Verdrahtet fuehrende Module; unbeannte Abhaengigkeiten bleiben bestehen."""
    allowed = {"collect", "review", "resolve_escalation", "emit_event", "get_current_user", "create_task"}
    for name, fn in deps.items():
        if name not in allowed or not callable(fn):
            raise ValueError(f"Unbekannte needs_me-Abhaengigkeit: {name}")
        _DEPS[name] = fn


def _as_dict(value: Any) -> dict[str, Any]:
    if isinstance(value, Mapping):
        return dict(value)
    dump = getattr(value, "model_dump", None)
    if callable(dump):
        return dict(dump(mode="json"))
    raise TypeError("Unerwartetes Ergebnisobjekt des Panel-Providers.")


def _get_current_user(request: Request) -> Mapping[str, Any]:
    fn = _DEPS.get("get_current_user")
    if fn is None:
        from archon.routers.auth import get_current_user_from_request

        fn = get_current_user_from_request
    try:
        user = fn(request)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("[NeedsMe] Session-Pruefung fehlgeschlagen (fail-closed): %s", exc)
        raise HTTPException(status_code=503, detail="Identitaetspruefung nicht verfuegbar.") from exc
    if not isinstance(user, Mapping):
        raise HTTPException(status_code=401, detail="Keine verifizierte Identitaet.")
    return user


def require_approver(request: Request) -> str:
    """Rollenzaun: nur admin/operator als menschliche Entscheider (403 sonst)."""
    user = _get_current_user(request)
    if bool(user.get("is_service")):
        raise HTTPException(status_code=403, detail="Service-Tokens duerfen keine Gates entscheiden.")
    role = str(user.get("role") or "").strip().lower()
    if role == "anonymous":
        raise HTTPException(status_code=401, detail="Nicht angemeldet.")
    if role not in _ALLOWED_ROLES:
        raise HTTPException(
            status_code=403,
            detail=f"Nur Administratoren oder Operatoren duerfen das Bedienfeld nutzen (Rolle: {role or 'unbekannt'}).",
        )
    actor = str(
        user.get("username") or user.get("user_id") or user.get("sub") or user.get("email") or ""
    ).strip()
    if not actor:
        raise HTTPException(status_code=401, detail="Keine verifizierte Identitaet.")
    if is_agent_identity(actor):
        raise HTTPException(status_code=403, detail="Agenten-/Systemidentitaet ist kein HITL-Entscheider.")
    return actor


def _emit(payload: Mapping[str, Any]) -> dict[str, Any]:
    """SSE-Event mit Zählern/Status — keine Payload-Inhalte, keine Secrets."""
    event = dict(payload)
    emitter = _DEPS.get("emit_event")
    if emitter is None:

        def default_emitter(event_type: str, data: Mapping[str, Any]) -> Any:
            from archon.core.runtime import broadcast_event

            return broadcast_event(event_type, dict(data))

        emitter = default_emitter
    try:
        emitter(str(event.get("type") or NEEDS_ME_SSE_EVENT), event)
    except Exception as exc:
        # Ein fehlgeschlagener SSE-Versand darf die Fachantwort nicht faelschen.
        logger.warning("[NeedsMe] SSE-Event nicht gesendet: %s", exc)
    return event


def _collect(actor: str, tenant: str) -> Any:
    fn = _DEPS.get("collect")
    return fn(actor, tenant) if fn is not None else collect_needs_me(actor, tenant)


@router.get("")
def api_get_needs_me(request: Request, tenant: str = "default") -> dict[str, Any]:
    """Read-only: bündelt alle offenen Gates für den verifizierten Actor."""
    actor = require_approver(request)
    bundle = _collect(actor, tenant)
    return {"status": "success", "bundle": _as_dict(bundle)}


@router.post("/refresh")
def api_refresh_needs_me(request: Request, tenant: str = "default") -> dict[str, Any]:
    """Löst nur ein SSE-Update aus; es wird keine Freigabe verändert."""
    actor = require_approver(request)
    bundle = _collect(actor, tenant)
    event = _emit(sse_payload(_bundle_model(bundle)))
    return {"status": "success", "event": event}


def _bundle_model(value: Any) -> NeedsMeBundle:
    """sse_payload akzeptiert das Bundle-Modell; DI-Provider liefern dieses."""
    if isinstance(value, NeedsMeBundle):
        return value
    # Fremde Provider duerfen ein Dict liefern — dann nur die Zaehler uebernehmen.
    data = _as_dict(value)
    return NeedsMeBundle.model_validate(
        {
            "actor": str(data.get("actor") or ""),
            "tenant": str(data.get("tenant") or "default"),
            "actor_is_human": bool(data.get("actor_is_human", True)),
            "generated_at": str(data.get("generated_at") or ""),
            "items": [],
        }
    )


@router.post("/auto-review")
def api_run_auto_review(request: Request, body: AutoReviewRequest) -> dict[str, Any]:
    """Fuehrt die Pre-Gate-Runde aus; NEVER auto-approve."""
    actor = require_approver(request)
    logger.info("[NeedsMe] Auto-Review angefordert von %s fuer %s", actor, body.request_id)
    fn = _DEPS.get("review")
    result = fn(body) if fn is not None else run_auto_review(body)
    data = _as_dict(result)
    _emit(
        {
            "type": NEEDS_ME_SSE_EVENT,
            "action": "auto_review",
            "request_id": body.request_id,
            "ready": bool(data.get("ready_for_human_gate")),
            "evidence_count": len(data.get("evidence") or []),
        }
    )
    return {"status": "success", "result": data}


@router.post("/{item_id}/escalation-preview")
def api_escalation_preview(
    request: Request, item_id: str, body: EscalationPreviewBody
) -> dict[str, Any]:
    """Zeigt das M95-Eskalationsziel — ohne Vertretung zu aktivieren."""
    require_approver(request)
    fn = _DEPS.get("resolve_escalation")
    if fn is None:
        from backend.approval_policy_engine import approval_engine

        fn = approval_engine.resolve_human_escalation_target
    raw = fn(
        body.owner,
        domain=body.domain,
        requester_id=body.requester_id or None,
        first_approver=body.first_approver or None,
    )
    info = normalize_escalation(
        _as_dict(raw) if isinstance(raw, Mapping) else {},
        owner=body.owner,
        requester_id=body.requester_id,
        first_approver=body.first_approver,
    )
    event = _emit(
        {
            "type": NEEDS_ME_SSE_EVENT,
            "action": "escalation_preview",
            "item_id": item_id,
            "resolved": info.resolved,
            "blocked": info.status == "escalated_blocked",
        }
    )
    return {"status": "success", "item_id": item_id, "escalation": info.model_dump(), "event": event}


# --------------------------------------------------------------------------
# Ansicht „Für dich": Liste, Arbeitsflaeche, Aufnahme-Sitzung und Clips.
# Auch hier gilt: keine Freigabe, nur Vorbereitung.
# --------------------------------------------------------------------------
class ForYouSessionBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

    hook_index: int = Field(default=0, ge=0, le=20)


def _load_gate(task_id: str) -> dict[str, Any]:
    try:
        return for_you.load_gate(task_id)
    except for_you.ForYouError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


def _gate_session(gate: Mapping[str, Any]) -> dict[str, Any]:
    """Aufnahme-Sitzung des Laufs; legt sie beim ersten Zugriff an."""
    item = gate["item"]
    try:
        return for_you.prepare_session(
            item["run_id"], item["topic"], gate["script"], int(gate["hook_index"] or 0)
        )
    except for_you.ForYouError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/for-you")
def api_for_you(request: Request) -> dict[str, Any]:
    from archon.routers.operations_approvals import _enrich_approval_items, list_open_requests

    actor = require_approver(request)
    items = for_you.list_for_you()
    attention: list[dict[str, Any]] | None = None
    approvals: list[dict[str, Any]] = []
    try:
        requests = list_open_requests()
        inbox = for_you.human_inbox(actor, requests)
        attention = inbox["attention"]
        # Dieselbe Freigabe steht oft in zwei Quellen; hier zaehlt sie nur einmal.
        extra = {d["id"] for d in inbox["decisions"] if d["kind"] == "approval"}
        approvals = _enrich_approval_items([r for r in requests if r.get("id") in extra])
    except Exception as exc:
        # Die Freigaben selbst duerfen daran nicht scheitern; None heisst "unbekannt", nicht "leer".
        logger.error("[ForYou] Haengende Aufgaben nicht lesbar: %s", exc)
    return {"status": "success", "items": items, "total": len(items), "attention": attention, "approvals": approvals,
            "decided": for_you.list_decided(), "uploads": short_video_upload.list_uploads(),
            "topics": topic_suggestions.overview()}


@router.post("/for-you/{task_id}/dismiss")
def api_for_you_dismiss(request: Request, task_id: str) -> dict[str, Any]:
    """Raeumt eine Fehlermeldung oder ein nicht gewolltes Programm-Ergebnis weg. Geloescht wird nichts."""
    actor = require_approver(request)
    try:
        if task_id.startswith("changes:"):
            _, run_id, node_id = task_id.split(":", 2)
            harness_pending.dismiss_changes(run_id, node_id, actor)
        else:
            for_you.dismiss_failed_order(task_id)
    except (ValueError, OSError, arcx_harness_apply.ApplyError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "success"}


@router.post("/for-you/{task_id}/retry")
async def api_for_you_retry(request: Request, task_id: str) -> dict[str, Any]:
    """Legt einen fehlgeschlagenen Auftrag neu an. Das Programm startet erst nach der Freigabe."""
    require_approver(request)
    from backend.arcx_harness import HarnessError

    try:
        run_id = harness_pending.retry_failed_order(task_id)
    except (HarnessError, ValueError, arcx_harness_apply.ApplyError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "success", "run_id": run_id}


@router.get("/for-you/{task_id}")
def api_for_you_gate(request: Request, task_id: str) -> dict[str, Any]:
    require_approver(request)
    return {"status": "success", **_load_gate(task_id)}


@router.post("/for-you/{task_id}/session")
def api_for_you_session(request: Request, task_id: str, body: ForYouSessionBody) -> dict[str, Any]:
    """Bereitet die Aufnahme vor: ein Take je Szene, Szene 1 mit dem gewaehlten Einstieg."""
    require_approver(request)
    gate = _load_gate(task_id)
    session = _gate_session({**gate, "hook_index": body.hook_index})
    return {"status": "success", "session_id": session["session_id"]}


@router.post("/for-you/{task_id}/clips/{scene}")
async def api_for_you_upload_clip(
    request: Request, task_id: str, scene: int, file: UploadFile = File(...)
) -> dict[str, Any]:
    """Schreibt den Clip blockweise auf die Platte (nie ganz in den Speicher)."""
    require_approver(request)
    gate = await asyncio.to_thread(_load_gate, task_id)
    session = await asyncio.to_thread(_gate_session, gate)
    try:
        tmp, target = for_you.clip_target(session, scene, len(gate["scenes"]), file.filename or "")
    except for_you.ForYouError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    written = 0
    try:
        with tmp.open("wb") as handle:
            while chunk := await file.read(1024 * 1024):
                if not written and not for_you.clip_header_ok(chunk[:16], target.suffix):
                    raise HTTPException(status_code=400, detail="Die Datei ist kein lesbares Video.")
                written += len(chunk)
                if written > for_you.MAX_CLIP_BYTES:
                    raise HTTPException(status_code=413, detail="Der Clip ist größer als 300 MB.")
                await asyncio.to_thread(handle.write, chunk)
        if not written:
            raise HTTPException(status_code=400, detail="Die Datei ist leer.")
        for_you.store_clip(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)
    return {"status": "success", "file": target.name, "bytes": written}


@router.post("/for-you/{task_id}/cut")
def api_for_you_cut(request: Request, task_id: str) -> dict[str, Any]:
    """Schneidet das Video neu, zum Beispiel nach einer Neuaufnahme in der Endabnahme."""
    require_approver(request)
    gate = _load_gate(task_id)
    try:
        result = short_video_cut.cut_video(gate["item"]["run_id"])
    except (for_you.ForYouError, ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "success", "message": short_video_cut.describe(result), **result}


class ForYouUploadBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(max_length=300)
    description: str = Field(default="", max_length=6000)
    hashtags: str = Field(default="", max_length=1000)
    enabled: bool = True


@router.put("/for-you/{task_id}/upload")
def api_for_you_upload_meta(request: Request, task_id: str, body: ForYouUploadBody) -> dict[str, Any]:
    """Merkt sich Titel, Beschreibung und Hashtags; hochgeladen wird erst nach der Abnahme."""
    require_approver(request)
    gate = _load_gate(task_id)
    if gate["upload"] is None:
        raise HTTPException(status_code=409, detail="Zu diesem Lauf gibt es noch kein fertiges Video.")
    try:
        short_video_upload.save_meta(_gate_session(gate), gate["item"]["run_id"], body.model_dump())
    except short_video_upload.UploadError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "success"}


class ForYouOrderBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt: str = Field(min_length=1, max_length=20_000)
    model: str = Field(default="", max_length=120, pattern=r"^[\w./:@-]*$")
    max_cost_eur: float = Field(gt=0, allow_inf_nan=False)
    minutes: int


@router.put("/for-you/{task_id}/order")
def api_for_you_order(request: Request, task_id: str, body: ForYouOrderBody) -> dict[str, Any]:
    """Aendert Auftrag, Kostengrenze und Zeitlimit vor der Freigabe. Startet nichts."""
    from backend.arcx_chat_runs import change_order
    from backend.arcx_harness import HarnessError

    require_approver(request)
    gate = _load_gate(task_id)
    if gate["order_form"] is None:
        raise HTTPException(status_code=409, detail="Diese Freigabe hat keine änderbaren Bedingungen.")
    try:
        change_order(gate["item"]["run_id"], **body.model_dump())
    except HarnessError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "success", **_load_gate(task_id)}


@router.post("/uploads/{run_id}/retry")
def api_upload_retry(request: Request, run_id: str) -> dict[str, Any]:
    """Zweiter Versuch fuer ein abgenommenes Video, dessen Upload nicht geklappt hat."""
    require_approver(request)
    if run_id not in {u["run_id"] for u in short_video_upload.list_uploads(limit=50)}:
        raise HTTPException(status_code=404, detail="Zu diesem Lauf gibt es keinen Upload.")
    try:
        return {"status": "success", "upload": short_video_upload.upload_video(run_id)}
    except short_video_upload.UploadError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


# --------------------------------------------------------------------------
# Themenvorschlaege: n8n stoesst taeglich an, der Mensch waehlt.
# --------------------------------------------------------------------------
# n8n hat keine Benutzerrolle: ohne den Rollenzaun des Routers, dafuer mit eigenem Schluessel.
_n8n_router = APIRouter()


@_n8n_router.post("/topics/daily")
def api_topics_daily(request: Request) -> dict[str, Any]:
    """Anstoss durch n8n. Eigener Schluessel statt Session, hoechstens eine Liste pro Tag."""
    given = request.headers.get("x-archon-upload-key", "").encode("utf-8")
    if not hmac.compare_digest(given, short_video_upload.upload_key().encode("utf-8")):
        raise HTTPException(status_code=401, detail="Falscher Schlüssel.")
    return {"status": "success", **topic_suggestions.start_generation()}


router.routes.extend(_n8n_router.routes)


@router.post("/topics/refresh")
def api_topics_refresh(request: Request) -> dict[str, Any]:
    require_approver(request)
    return {"status": "success", **topic_suggestions.start_generation(manual=True)}


class TopicIdeaBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

    topic: str = Field(..., min_length=1, max_length=100)
    trend: str = Field(default="", max_length=300)
    url: str = Field(default="", max_length=2000)
    focus: str = Field(default="", max_length=240)
    material: str = Field(default="", max_length=8000)


@router.post("/topics")
def api_topics_add(request: Request, body: TopicIdeaBody) -> dict[str, Any]:
    """Eigene Idee zu den Themen legen (Wartegleis)."""
    require_approver(request)
    return {"status": "success", "id": topic_suggestions.add_idea(body.topic.strip(), body.trend, body.url, body.focus, body.material)}


class TopicActionBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

    action: Literal["start", "park", "discard"]


@router.post("/topics/{topic_id}")
def api_topics_decide(request: Request, topic_id: str, body: TopicActionBody) -> dict[str, Any]:
    """Auswahl des Menschen: Video starten, aufs Wartegleis legen oder verwerfen."""
    require_approver(request)
    run_id = ""
    try:
        if body.action == "start":
            run_id = topic_suggestions.start_video(topic_id)
        elif body.action == "park":
            topic_suggestions.park(topic_id)
        else:
            topic_suggestions.discard(topic_id)
    except topic_suggestions.TopicError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "success", "run_id": run_id}


@router.get("/for-you/{task_id}/clips/{filename}")
def api_for_you_clip(request: Request, task_id: str, filename: str) -> FileResponse:
    require_approver(request)
    gate = _load_gate(task_id)
    try:
        path = for_you.resolve_clip(_gate_session(gate), filename)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Clip nicht gefunden.") from exc
    except for_you.ForYouError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return FileResponse(path)


# --------------------------------------------------------------------------
# Paket 4: Stueckweises Hochladen (8 MB, max. 300 MB) & Material-Eingang.
# Fremde Links/Texte werden als Material abgelegt und loesen allein nichts aus.
# --------------------------------------------------------------------------
class UploadInitBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

    filename: str = Field(min_length=1, max_length=255)
    total_size: int = Field(gt=0)
    chunk_size: int = Field(default=8 * 1024 * 1024, gt=0)
    sha256: str = Field(default="", max_length=64)
    target_type: Literal["eingang", "agent", "projekt"] = "eingang"
    target_id: str = Field(default="", max_length=100)
    content_type: str = Field(default="", max_length=120)


class UploadCompleteBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

    sha256: str = Field(default="", max_length=64)


class MobilSendBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

    kind: Literal["photo", "video", "link", "prompt"] = "prompt"
    upload_id: str = Field(default="", max_length=64)
    shared_url: str = Field(default="", max_length=2048)
    shared_title: str = Field(default="", max_length=300)
    shared_text: str = Field(default="", max_length=20000)
    prompt: str = Field(default="", max_length=20000)
    target_type: Literal["eingang", "agent", "projekt"] = "eingang"
    target_id: str = Field(default="", max_length=100)


def _upload_http_error(exc: Any) -> HTTPException:
    detail: Any = str(exc)
    if getattr(exc, "extra", None):
        detail = {"message": str(exc), "code": exc.code, **exc.extra}
    return HTTPException(status_code=int(getattr(exc, "status_code", 400)), detail=detail)


@router.post("/uploads/init")
def api_mobil_upload_init(request: Request, body: UploadInitBody) -> dict[str, Any]:
    from backend import chunked_upload

    actor = require_approver(request)
    try:
        res = chunked_upload.init_upload(
            actor,
            body.filename,
            body.total_size,
            chunk_size=body.chunk_size,
            sha256=body.sha256,
            target_type=body.target_type,
            target_id=body.target_id,
            content_type=body.content_type,
        )
    except chunked_upload.UploadError as exc:
        raise _upload_http_error(exc) from exc
    return {"status": "success", **res}


@router.get("/uploads/{upload_id}/status")
def api_mobil_upload_status(request: Request, upload_id: str) -> dict[str, Any]:
    from backend import chunked_upload

    actor = require_approver(request)
    try:
        res = chunked_upload.get_upload_status(upload_id, actor)
    except chunked_upload.UploadError as exc:
        raise _upload_http_error(exc) from exc
    return {"status": "success", **res}


@router.put("/uploads/{upload_id}/chunk")
async def api_mobil_upload_chunk(request: Request, upload_id: str, index: int = 0) -> dict[str, Any]:
    from backend import chunked_upload

    actor = require_approver(request)
    idx_header = request.headers.get("x-chunk-index")
    if idx_header is not None and idx_header.strip() != "":
        try:
            index = int(idx_header.strip())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Ungültiger X-Chunk-Index.") from exc

    buf = bytearray()
    cap = chunked_upload.CHUNK_SIZE_BYTES
    async for part in request.stream():
        if not part:
            continue
        if len(buf) + len(part) > cap:
            raise HTTPException(status_code=413, detail="Stück überschreitet 8 MB.")
        buf.extend(part)

    chunk_sha = request.headers.get("x-chunk-sha256", "")
    try:
        res = await asyncio.to_thread(
            chunked_upload.store_chunk,
            upload_id,
            actor,
            index,
            bytes(buf),
            chunk_sha256=chunk_sha,
        )
    except chunked_upload.UploadError as exc:
        raise _upload_http_error(exc) from exc
    return {"status": "success", **res}


@router.post("/uploads/{upload_id}/complete")
async def api_mobil_upload_complete(
    request: Request, upload_id: str, body: UploadCompleteBody | None = None
) -> dict[str, Any]:
    from backend import chunked_upload

    actor = require_approver(request)
    expected = (body.sha256 if body else "") or request.headers.get("x-content-sha256", "")
    try:
        res = await asyncio.to_thread(
            chunked_upload.complete_upload,
            upload_id,
            actor,
            expected_sha256=expected,
        )
    except chunked_upload.UploadError as exc:
        raise _upload_http_error(exc) from exc
    return {"status": "success", **res}


@router.delete("/uploads/{upload_id}")
def api_mobil_upload_abort(request: Request, upload_id: str) -> dict[str, Any]:
    from backend import chunked_upload

    actor = require_approver(request)
    try:
        res = chunked_upload.abort_upload(upload_id, actor)
    except chunked_upload.UploadError as exc:
        raise _upload_http_error(exc) from exc
    return {"status": "success", **res}


def _create_mobil_task(actor: str, title: str, body: str, assignee: str) -> dict[str, Any]:
    fn = _DEPS.get("create_task")
    if fn is not None:
        return fn(actor=actor, title=title, body=body, assignee=assignee)
    from backend import operations_api
    from backend.operations_kanban_crud import TaskCreateRequest

    req = TaskCreateRequest(title=title, body=body, assignee=assignee, column="todo")
    return operations_api._create_kanban_task_impl(req, actor)


@router.post("/mobil/send")
def api_mobil_send(request: Request, body: MobilSendBody) -> dict[str, Any]:
    """Speichert Material; ein Auftrag entsteht nur bei eigenem Prompt von Michael."""
    from backend import chunked_upload

    actor = require_approver(request)
    own_prompt = body.prompt.strip()
    has_material = bool(body.upload_id or body.shared_url.strip() or body.shared_text.strip())
    if not own_prompt and not has_material:
        raise HTTPException(status_code=400, detail="Bitte eine Datei, einen Link oder einen Prompt angeben.")

    material: dict[str, Any] | None = None
    if has_material:
        try:
            material = chunked_upload.store_shared_material(
                actor,
                kind=body.kind,
                target_type=body.target_type,
                target_id=body.target_id,
                upload_id=body.upload_id,
                shared_url=body.shared_url,
                shared_text=body.shared_text,
                shared_title=body.shared_title,
            )
        except chunked_upload.UploadError as exc:
            raise _upload_http_error(exc) from exc

    if not own_prompt:
        return {
            "status": "success",
            "stored_as": "material",
            "action_triggered": False,
            "material": material,
        }

    # Nur Michaels eigener Prompt wird als Titel und Anweisung uebernommen.
    assignee = body.target_id.strip() if body.target_type == "agent" and body.target_id.strip() else "orchestrator"
    material_for_body = None
    if material:
        material_for_body = {
            **material,
            "shared_url": body.shared_url.strip(),
            "shared_title": body.shared_title.strip(),
            "shared_text": body.shared_text.strip(),
        }
    task_body = chunked_upload.build_prompt_task_body(own_prompt, material_for_body)
    if body.target_type == "projekt" and body.target_id.strip():
        task_body = f"[Projekt: {body.target_id.strip()}]\n\n{task_body}"
    title = own_prompt.splitlines()[0][:140]
    created = _create_mobil_task(actor, title, task_body, assignee)
    return {
        "status": "success",
        "stored_as": "task",
        "action_triggered": True,
        "task_id": created.get("task_id") or created.get("id") or "",
        "assignee": assignee,
        "material": material,
    }


# --------------------------------------------------------------------------
# Paket 6 (Variante B): Gelesene Android-Systembenachrichtigungen (nur Daten).
# Stets untrusted_android_notification + triggers_action=False.
# --------------------------------------------------------------------------
@router.post("/mobil/system-notifications")
def api_needs_me_post_system_notifications(
    request: Request,
    payload: Any = Body(...),
) -> dict[str, Any]:
    """Nimmt ein einzelnes Event oder eine Liste entgegen (nur Datenablage)."""
    from pydantic import ValidationError

    from backend import mobile_notifications

    actor = require_approver(request)
    try:
        return mobile_notifications.validate_and_ingest(actor, payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/mobil/system-notifications")
def api_needs_me_get_system_notifications(request: Request, limit: int = 50) -> dict[str, Any]:
    """Liefert gespeicherte Handy-Benachrichtigungen als reine Daten."""
    from backend import mobile_notifications

    actor = require_approver(request)
    return mobile_notifications.list_notifications(actor, limit=limit)


@router.delete("/mobil/system-notifications")
def api_needs_me_delete_system_notifications(request: Request) -> dict[str, Any]:
    """Loescht gespeicherte Handy-Benachrichtigungen sofort."""
    from backend import mobile_notifications

    actor = require_approver(request)
    return mobile_notifications.delete_notifications(actor)

