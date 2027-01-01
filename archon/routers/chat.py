"""
Native Master Chat & Missions Logic (SSE Stream, Persistence, Uploads)
für Archon OS. Ausgelagert aus main.py zur modularen Entschlackung.
"""

from __future__ import annotations

import asyncio
import datetime
import os
import re
import time
from typing import Any, Dict, Optional

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi import Depends as _ArchonDepends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import api_provider
from archon.core.delegation import (
    _get_delegation_prompt_for,
)
from archon.core.profiles import api_get_hermes_profiles
from archon.core.runtime import (
    OBSIDIAN_VAULT_DIR,
    WORKSPACE_DIR,
    add_ticker,
    logger,
)
from archon.routers import _chat_prompt, _chat_store
from archon.routers._chat_mission import ChatStreamRequest, _start_mission
from archon.routers._chat_mission import configure as configure
from archon.routers._chat_prompt import (
    _auto_compact_history,
    _load_prompt_history,
    _resolve_chat_skills,
)
from archon.routers._chat_prompt import _message_with_attachments as _message_with_attachments
from archon.routers._chat_prompt import _read_attachment_capped as _read_attachment_capped
from archon.routers._chat_prompt import (
    resolve_effective_prompt_messages as resolve_effective_prompt_messages,
)
from archon.routers._chat_sse import _guard_chat_input, _quarantine_response, _sse_response
from archon.routers._chat_sse import _sse_event_payload as _sse_event_payload
from archon.routers._chat_store import (
    _db_get_session_messages,
    _db_get_sessions,
    _db_rename_session,
    _load_chat_quarantine,
    _save_chat_quarantine,
)
from archon.routers._chat_store import _ensure_session_exists as _ensure_session_exists
from archon.routers._chat_store import _ensure_state_session as _ensure_state_session
from archon.routers._chat_store import _load_state_history as _load_state_history
from archon.routers._chat_store import _quickchat_state_session_id as _quickchat_state_session_id
from archon.routers._chat_store import _record_session_model_usage as _record_session_model_usage
from archon.routers._chat_store import _save_message_to_db as _save_message_to_db
from archon.routers._chat_store import history_with_dropped_marker as history_with_dropped_marker
from archon.routers._chat_store import is_compaction_summary_turn as is_compaction_summary_turn
from archon.routers._chat_store import (
    load_recent_chat_history_with_marker as load_recent_chat_history_with_marker,
)
from archon.routers._chat_store import record_task_tokens as record_task_tokens
from archon.routers._chat_turn import _chat_event_stream, _ChatTurn, _m67_tenant_id
from archon.routers._chat_turn import _cost_display_for_tokens as _cost_display_for_tokens
from archon.routers._chat_turn import _run_delegations as _run_delegations
from archon.routers._chat_turn import _stream_provider_answer as _stream_provider_answer
from archon.routers._chat_turn import _warn_price_lookup_once as _warn_price_lookup_once
from archon.routers._profile_lock import ensure_unlocked
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503
from archon.services.chat_agents import add_last_agents
from archon.services.chat_shelf import apply_shelf, delete_session, set_archived

# F2: explizite Re-Exports (as-Selbstalias gegen F401). isort haelt
# as-Importe in getrennten Statements (combine-as-imports=false).
from backend.agent_router import solo_route
from backend.image_generate import (
    ImageGenerateToolRequest as ImageGenerateToolRequest,
)
from backend.image_generate import (
    api_tool_image_generate as api_tool_image_generate,
)
from backend.platform_paths import OBSIDIAN_VAULT, PERSONALAKTEN_DIR

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["chat"])


class ChatQuarantineRequest(BaseModel):
    agent_id: str
    quarantined: bool


# ============================================================================
# STATE-DB HELFER (Kapselung zur Einhaltung von tests/test_a7_router_db_open.py)
# ============================================================================


class SetProfileModelRequest(BaseModel):
    provider: str
    model: str
    reasoning_level: Optional[str] = None


@router.get("/api/chat/sessions")
def api_get_chat_sessions(profile_id: Optional[str] = None):
    """Liefert die Liste aller aktiven/gespeicherten Master-Chat-Sessions mit formatierten Zeitstempeln und Kategorie-Klassifizierung.
    Unterstützt strikte Filterung nach profile_id und bindet profil-spezifische Datenbanken (wie telegram_bot) nahtlos ein.
    """
    try:
        raw_sessions = add_last_agents(apply_shelf(_db_get_sessions(profile_id)))

        # Sortiere nach Aktualität
        sorted_sessions = sorted(
            raw_sessions,
            key=lambda x: x.get("last_activity_at") or x.get("started_at") or 0,
            reverse=True
        )

        sessions = []
        for d in sorted_sessions:
            st = d.get("started_at")
            if isinstance(st, (int, float)) and st > 0:
                try:
                    d["started_at_formatted"] = datetime.datetime.fromtimestamp(st).strftime("%d.%m.%Y, %H:%M")
                except Exception:
                    d["started_at_formatted"] = str(st)
            else:
                d["started_at_formatted"] = str(st) if st else ""

            lat = d.get("last_activity_at")
            if isinstance(lat, (int, float)) and lat > 0:
                try:
                    d["last_activity_at_formatted"] = datetime.datetime.fromtimestamp(lat).strftime("%d.%m.%Y, %H:%M")
                except Exception:
                    d["last_activity_at_formatted"] = str(lat)
            else:
                d["last_activity_at_formatted"] = d.get("started_at_formatted") or ""

            source_val = (d.get("source") or "").lower()
            id_val = (d.get("id") or "").lower()
            prof_val = (d.get("profile_name") or "").lower()

            if "quickchat" in source_val or "quickchat" in id_val:
                d["chat_type"] = "quickchat"
            elif "telegram" in source_val or "telegram" in prof_val or "telegram" in id_val:
                d["chat_type"] = "telegram"
            elif "master_chat" in source_val or id_val.startswith("mc_") or id_val.startswith("session_"):
                d["chat_type"] = "master"
            elif "boardroom" in source_val or "boardroom" in id_val:
                d["chat_type"] = "boardroom"
            elif id_val.startswith("task_") or "task" in source_val:
                d["chat_type"] = "task"
            else:
                d["chat_type"] = "agent"
            sessions.append(d)
        return {"sessions": sessions}
    except Exception as e:
        logger.error(f"[Chat Sessions] Error fetching sessions: {e}")
        return {"sessions": []}


@router.get("/api/chat/sessions/{session_id}/messages")
def api_get_chat_session_messages(session_id: str):
    """Liefert den Nachrichtenverlauf einer bestimmten Session aus Root- oder Profil-DB."""
    try:
        messages = _db_get_session_messages(session_id)
        return {"session_id": session_id, "messages": messages}
    except Exception as e:
        logger.error(f"[Chat Messages] Error fetching messages for {session_id}: {e}")
        return {"session_id": session_id, "messages": []}


# ============================================================================
# M67 (additiv): Host-Zustand, deterministische Antwortprüfung, Step-Prompt.
# Die M99-Compaction-SSE und die Marker-Karte bleiben unverändert.
# ============================================================================

class HostStateSaveRequest(BaseModel):
    job_id: str = Field(..., min_length=1, max_length=200)
    goal: str = Field(default="", max_length=4000)
    status: str = Field(default="pending", max_length=64)
    version: int = Field(default=1, ge=0, le=2_000_000_000)


class HostStateAdvanceRequest(BaseModel):
    # Wire-Name bleibt 'schema'; das Python-Feld heisst response_schema, damit
    # BaseModel.schema nicht ueberschattet wird (Pydantic-Warnung eliminert).
    model_config = ConfigDict(populate_by_name=True)
    expected_version: int = Field(..., ge=0, le=2_000_000_000)
    response: Any
    response_schema: Dict[str, Any] = Field(..., alias="schema")


@router.get("/api/chat/host-state/{session_id}")
def api_get_host_state(session_id: str, request: Request):
    """Liest den versionierten Host-Zustand einer Sitzung (RBAC-geschützt)."""
    require_admin_or_503(request)
    from backend.host_state_store import HostStateError, HostStateStore
    from backend.prompt_compressor import format_host_state_marker

    try:
        state = HostStateStore().load(session_id, _m67_tenant_id())
    except HostStateError as exc:
        raise HTTPException(
            status_code=400, detail={"code": "host_state_invalid", "params": {"reason": type(exc).__name__}}
        ) from exc
    if state is None:
        raise HTTPException(status_code=404, detail={"code": "host_state_not_found", "params": {}})
    return {
        "status": "success",
        "state": state.to_dict(),
        "marker": format_host_state_marker(state),
    }


@router.post("/api/chat/host-state/{session_id}")
def api_save_host_state(session_id: str, req: HostStateSaveRequest, request: Request):
    """Legt den initialen Host-Zustand an (einmalig, versionsmonoton)."""
    require_admin_or_503(request)
    from backend.host_state_store import (
        HostState,
        HostStateConflict,
        HostStateError,
        HostStateStore,
    )

    tid = _m67_tenant_id()
    state = HostState(
        session_id=session_id,
        job_id=req.job_id,
        version=req.version,
        status=req.status,
        goal=req.goal,
        tenant_id=tid,
        updated_at=time.time(),
    )
    try:
        saved = HostStateStore().save(state)
    except HostStateConflict as exc:
        raise HTTPException(
            status_code=409, detail={"code": "host_state_version_conflict", "params": {}}
        ) from exc
    except HostStateError as exc:
        raise HTTPException(
            status_code=400, detail={"code": "host_state_invalid", "params": {"reason": type(exc).__name__}}
        ) from exc
    return {"status": "success", "state": saved.to_dict()}


@router.post("/api/chat/host-state/{session_id}/advance")
def api_advance_host_state(session_id: str, req: HostStateAdvanceRequest, request: Request):
    """Prüft eine Modellantwort und übernimmt sie NUR bei Erfolg atomar."""
    require_admin_or_503(request)
    from backend.host_state_store import HostStateError, HostStateStore
    from backend.prompt_compressor import advance_from_response

    try:
        outcome = advance_from_response(
            HostStateStore(),
            session_id=session_id,
            tenant_id=_m67_tenant_id(),
            response=req.response,
            schema=req.response_schema,
            expected_version=req.expected_version,
        )
    except HostStateError as exc:
        raise HTTPException(
            status_code=400, detail={"code": "host_state_invalid", "params": {"reason": type(exc).__name__}}
        ) from exc
    except RuntimeError as exc:
        if str(exc) == "audit_write_failed":
            raise HTTPException(status_code=503, detail="audit_write_failed") from exc
        raise
    if not outcome["accepted"]:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "host_state_response_rejected",
                "params": {"errors": outcome["errors"][:12], "audit": outcome["audit"]},
            },
        )
    return {"status": "success", "state": outcome["state"], "audit": outcome["audit"]}


@router.get("/api/chat/host-state/{session_id}/step-prompt")
def api_get_host_step_prompt(
    session_id: str,
    request: Request,
    model: Optional[str] = None,
    token_budget: Optional[int] = None,
):
    """Erzeugt einen frischen Step-Prompt aus dem Host-Zustand statt aus Chat-Historie."""
    require_admin_or_503(request)
    from backend.host_state_store import HostStateError, HostStateStore
    from backend.prompt_compressor import build_step_prompt

    try:
        state = HostStateStore().load(session_id, _m67_tenant_id())
    except HostStateError as exc:
        raise HTTPException(
            status_code=400, detail={"code": "host_state_invalid", "params": {"reason": type(exc).__name__}}
        ) from exc
    if state is None:
        raise HTTPException(status_code=404, detail={"code": "host_state_not_found", "params": {}})
    return {
        "status": "success",
        **build_step_prompt(
            state,
            (model or "").strip() or None,
            token_budget=token_budget,
        ),
    }


class RenameSessionRequest(BaseModel):
    title: str


@router.post("/api/chat/sessions/{session_id}/rename")
@router.patch("/api/chat/sessions/{session_id}")
def api_rename_chat_session(request: Request, session_id: str, req: RenameSessionRequest):
    """Ermöglicht das freie Umbenennen jeder Chat-Session."""
    require_admin_or_503(request)
    new_title = req.title.strip()
    if not new_title:
        raise HTTPException(status_code=400, detail={"code": "chat_title_empty", "params": {}})
    try:
        _db_rename_session(session_id, new_title)
        logger.info(f"[Chat Rename] Session {session_id} umbenannt zu '{new_title}'")
        return {"status": "success", "session_id": session_id, "title": new_title}
    except Exception as e:
        logger.error(f"[Chat Rename] Fehler beim Umbenennen von {session_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class ArchiveSessionRequest(BaseModel):
    archived: bool


@router.post("/api/chat/sessions/{session_id}/archive")
def api_archive_chat_session(request: Request, session_id: str, req: ArchiveSessionRequest):
    """Legt einen Chat ins Archiv oder holt ihn zurück."""
    require_admin_or_503(request)
    set_archived(session_id, req.archived)
    return {"status": "success", "session_id": session_id, "archived": req.archived}


@router.delete("/api/chat/sessions/{session_id}")
def api_delete_chat_session(request: Request, session_id: str):
    """Löscht Nachrichten und Titel eines Chats; die Verbrauchszahlen bleiben."""
    require_admin_or_503(request)
    if not delete_session(session_id):
        raise HTTPException(status_code=404, detail={"code": "chat_session_not_found", "params": {}})
    logger.info(f"[Chat Delete] Session {session_id} geleert")
    return {"status": "success", "session_id": session_id}


@router.get("/api/chat/quarantine")
def api_chat_quarantine_status(request: Request):
    """Liest den Quarantäne-Status aller Agenten (Chat-Pill)."""
    return {"status": "success", "quarantine": _load_chat_quarantine()}


@router.post("/api/chat/quarantine")
def api_chat_quarantine_set(request: Request, body: ChatQuarantineRequest):
    require_admin_or_503(request)
    agent_id = re.sub(r"[^a-zA-Z0-9_\-]", "_", (body.agent_id or "").strip())
    if not agent_id:
        raise HTTPException(status_code=400, detail="agent_id fehlt.")
    state = _load_chat_quarantine()
    state[agent_id] = bool(body.quarantined)
    _save_chat_quarantine(state)
    add_ticker("Chat Quarantäne", f"Agent '{agent_id}': {'in Quarantäne' if body.quarantined else 'zurückgeholt'}.")
    return {"status": "success", "agent_id": agent_id, "quarantined": bool(body.quarantined)}


@router.post("/api/chat/upload")
def api_chat_upload(request: Request, file: UploadFile = File(...)):
    """Empfängt Datei-Uploads und legt sie im Agent-Workspace (/projects/ bzw. ./agent_workspace) ab."""
    require_admin_or_503(request)
    max_upload_bytes = int(os.environ.get("ARCHON_MAX_CHAT_UPLOAD_BYTES", str(25 * 1024 * 1024)))
    dest_path = None
    try:
        # /projects ist im Container read-only (nur /projects/builds ist gemountet).
        # WORKSPACE_DIR/uploads ist beschreibbar UND bereits erlaubte Anhangswurzel.
        target_dir = os.path.join(WORKSPACE_DIR, "uploads")
        os.makedirs(target_dir, exist_ok=True)
        
        safe_filename = re.sub(r'[^a-zA-Z0-9_\.\-]', '_', file.filename or "upload.bin")
        timestamp_prefix = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        final_filename = f"{timestamp_prefix}_{safe_filename}"
        dest_path = os.path.join(target_dir, final_filename)
        
        file_size = 0
        with open(dest_path, "wb") as buffer:
            while True:
                chunk = file.file.read(65536)
                if not chunk:
                    break
                file_size += len(chunk)
                if file_size > max_upload_bytes:
                    raise HTTPException(status_code=413, detail=f"Datei ueberschreitet das Upload-Limit ({max_upload_bytes // (1024 * 1024)} MB).")
                buffer.write(chunk)
            
        logger.info(f"[Chat Upload] Datei gespeichert: {dest_path} ({file_size} Bytes)")
        add_ticker("Chat Upload", f"Datei '{file.filename}' im Workspace abgelegt.")
        
        return {
            "status": "success",
            "filename": final_filename,
            "original_name": file.filename,
            "path": dest_path,
            "size": file_size
        }
    except HTTPException:
        if dest_path and os.path.exists(dest_path):
            try:
                os.remove(dest_path)
            except OSError as rm_exc:
                logger.debug(f"[Chat Upload] Uebergrosse Temp-Datei {dest_path} nicht entfernt: {rm_exc}")
        raise
    except Exception as e:
        logger.error(f"[Chat Upload] Upload fehlgeschlagen: {e}")
        raise HTTPException(status_code=500, detail={"code": "chat_upload_failed", "params": {"error": str(e)}})


def _prepare_chat_stream_context(
    agent_id: str,
    user_msg: str,
    req_provider: Optional[str],
    req_model: Optional[str],
    req_reasoning_level: Optional[str],
    req_task_type: Optional[str],
) -> Dict[str, Any]:
    """Synchrone Profil-, Personalakten-, Key- und Routing-Auflösung für ``asyncio.to_thread``."""
    profiles = api_get_hermes_profiles()
    prof = next((p for p in profiles if p["id"] == agent_id), None)
    if not prof:
        # M-5: ein Tippfehler in agent_id liess bisher den ERSTEN Profilagenten
        # antworten — still und schwer erkennbar. Now: harter Fehler.
        raise ValueError(f"Unbekannte agent_id: {agent_id!r}")
    ensure_unlocked(prof)

    from archon.core.profiles import append_negative_scope

    agent_name = prof.get("person_name") or prof.get("name") or "Hermes Agent"
    system_prompt = prof.get("prompt") or prof.get("system_prompt") or "You are Hermes Agent, an intelligent AI assistant created by Nous Research."
    system_prompt = append_negative_scope(system_prompt, prof)
    delegation_prompt_addon = _get_delegation_prompt_for(agent_id)
    if delegation_prompt_addon:
        system_prompt += delegation_prompt_addon

    try:
        safe_agent_id = os.path.basename(agent_id.replace("\\", "/"))
        if not safe_agent_id or safe_agent_id != agent_id or ".." in agent_id:
            raise ValueError(f"Ungültige agent_id: {agent_id!r}")
        akte_candidates = [
            os.path.join(OBSIDIAN_VAULT_DIR, "00_HR_Agenten", "Personalakten", f"{safe_agent_id}.md"),
            os.path.join(PERSONALAKTEN_DIR, f"{safe_agent_id}.md"),
            os.path.join(OBSIDIAN_VAULT, "00_HR_Agenten", "Personalakten", f"{safe_agent_id}.md"),
        ]
        akte_content = None
        for cand in akte_candidates:
            if os.path.exists(cand) and os.path.isfile(cand):
                with open(cand, "r", encoding="utf-8", errors="ignore") as f_akte:
                    akte_content = f_akte.read().strip()
                break
        from plugins.arcx.ceo_cadre_governance_bridge import enrich_chat_system_prompt
        system_prompt = enrich_chat_system_prompt(system_prompt, safe_agent_id, akte_content, user_msg)
    except Exception as akte_err:
        logger.warning(f"[Chat Stream] Konnte Personalakte für {agent_id} nicht laden: {akte_err}")
    try:
        from backend.arcx_chat_runs import prompt_for
        system_prompt += prompt_for()
    except Exception as run_err:
        logger.warning(f"[Chat Stream] Programmier-Agenten nicht angeboten: {run_err}")

    all_keys = api_provider.collect_keys()
    provider = (req_provider or "").strip().lower()
    if not provider and prof:
        provider = (prof.get("provider") or "").strip().lower()
    if not provider and req_model:
        provider = api_provider.infer_provider_from_model(req_model) or ""
    if not provider:
        active_cfg = api_provider.read_active_config()
        provider = (active_cfg.get("provider") or "").strip().lower()
    if not provider:
        provider = "openrouter" if all_keys.get("OPENROUTER_API_KEY") else "omniroute"

    reasoning_level = (req_reasoning_level or (prof.get("reasoning_level") if prof else None) or "medium").strip().lower()
    model = (req_model or (prof.get("model") if prof else None) or "").strip()
    if not model or model == "free-forever":
        if provider == "google":
            model = "gemini-2.5-flash"
        elif provider == "openrouter":
            model = "meta-llama/llama-3.3-70b-instruct"
        elif provider == "groq":
            model = "llama-3.3-70b-versatile"
        elif provider == "omniroute":
            # D-12: Validierte Alias-ID für OmniRoute statt historischem Plugin-Key
            model = "auto/best-coding"
        else:
            model = "auto/best-coding"

    try:
        from backend.model_routing import classify_task as _mr_classify
        from backend.model_routing import is_enabled as _mr_enabled
        from backend.model_routing import resolve as _mr_resolve
        if _mr_enabled():
            _task_type = (req_task_type or "").strip()
            if not _task_type:
                _task_type = _mr_classify(user_msg)
            _route = _mr_resolve(_task_type)
            if _route:
                provider, model = _route["provider"], _route["model"]
                logger.info(f"[ModelRouting] Chat '{_task_type}' -> {provider}/{model}")
    except Exception as _mr_err:
        logger.warning(f"[ModelRouting] Chat-Fallback: {_mr_err}")

    return {
        "prof": prof or {},
        "agent_name": agent_name,
        "system_prompt": system_prompt,
        "all_keys": all_keys,
        "provider": provider,
        "reasoning_level": reasoning_level,
        "model": model,
    }


@router.post("/api/chat/stream")
async def api_chat_stream(req: ChatStreamRequest, request: Request = None):  # type: ignore[assignment]
    """
    Natives Chat-Streaming via Server-Sent Events (SSE).
    Unterstützt Direkt-Dialog und Missions-Modus mit Paperclip-Kopplung.
    """
    agent_id = req.agent_id or "default"
    user_msg = req.message.strip()
    session_id = req.session_id or f"mc_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}_{agent_id}"
    mode = (req.mode or "direct").lower()

    quarantined = _quarantine_response(agent_id)
    if quarantined is not None:
        return quarantined

    if not user_msg:
        raise HTTPException(status_code=400, detail={"code": "chat_message_empty", "params": {}})

    blocked = await _guard_chat_input(user_msg, session_id, agent_id, request)
    if blocked is not None:
        return blocked

    if user_msg.lower().startswith("/termin ") or user_msg.lower().startswith("/kalender "):
        from backend.operations_calendar import operations_calendar
        query_txt = user_msg.split(" ", 1)[1].strip() if " " in user_msg else ""
        msg = operations_calendar.handle_calendar_nl_query(query_txt)
        return _sse_response({'type': 'chunk', 'content': msg}, {'type': 'done'})

    ctx = await asyncio.to_thread(
        _prepare_chat_stream_context,
        agent_id,
        user_msg,
        req.provider,
        req.model,
        req.reasoning_level,
        getattr(req, "task_type", None),
    )
    prof = ctx["prof"]
    system_prompt = ctx["system_prompt"]
    provider, model = solo_route(ctx["provider"], ctx["model"])

    # 1. MISSIONS-MODUS: Task erzeugen & HITL Approval-Gate aktivieren
    if mode == "mission":
        return await _start_mission(req, request, ctx, agent_id, user_msg, session_id)

    # 2. DIREKT-DIALOG: Streaming via ausgewählten Provider (Google, OpenRouter, Groq, OmniRoute etc.)
    try:
        await asyncio.to_thread(_chat_store._db_init_session_and_message, session_id, agent_id, model, user_msg[:50], user_msg)
    except Exception as db_err:
        logger.warning(f"[Chat Stream] Session/Message DB init warning: {db_err}")

    auto_compaction = await _auto_compact_history(session_id, model)
    recent_messages = await _load_prompt_history(session_id, user_msg)
    skills_prompt_block, loaded_skills, skill_notice = _resolve_chat_skills(session_id, user_msg, prof)

    if skills_prompt_block:
        payload_messages = [{"role": "system", "content": system_prompt}, {"role": "system", "content": skills_prompt_block}] + recent_messages
    else:
        payload_messages = [{"role": "system", "content": system_prompt}] + recent_messages

    # D11/S-11.2 (HIGH): der Canary aus der Prompt-Registry bestimmt den
    # tatsaechlich an den Router gelieferten System-Prompt. Ohne diesen
    # Chokepoint waren Version/Hash nur Audit-Theater.
    payload_messages = _chat_prompt.resolve_effective_prompt_messages(payload_messages, agent_id, session_id)

    turn = _ChatTurn(
        session_id=session_id,
        agent_id=agent_id,
        user_msg=user_msg,
        prof=prof,
        provider=provider,
        model=model,
        reasoning_level=ctx["reasoning_level"],
        all_keys=ctx["all_keys"],
        payload_messages=payload_messages,
        auto_compaction=auto_compaction,
        loaded_skills=loaded_skills,
        skill_notice=skill_notice,
        prompt_tokens=len(user_msg.split()) * 2,
    )
    return StreamingResponse(_chat_event_stream(turn), media_type="text/event-stream")
router.post("/api/v1/tools/image_generate")(api_tool_image_generate)
