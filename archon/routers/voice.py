"""Router /api/voice — ausgelagerte Routen.

Automatisch aus main.py extrahiert (Critical-Hardening / Modularisierung).
Enthaelt nur Endpunkte ohne Abhaengigkeit zu main.py-Interna; gemeinsame
Helfer kommen aus archon.core.runtime.
"""

import asyncio
import os
from typing import Any, Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi import Depends as _ArchonDepends
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, ConfigDict, Field

import core_dispatcher  # noqa: F401
from archon.core.runtime import (  # noqa: F401
    DATA_DIR,
    MEMORY_DIR,
    OBSIDIAN_VAULT_DIR,
    SETTINGS_FILE,
    WORKSPACE_DIR,
    _load_json,
    _save_json,
    add_ticker,
    atomic_write_json,
    broadcast_event,
    ticker_entries,
)
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503
from utils.path_jail import PathJailError, safe_path

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


class VoiceSynthesizePayload(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(min_length=1, max_length=5000)
    voice: Optional[str] = Field(default="de-DE-ConradNeural", max_length=100)


class VoiceSpeakRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(default="", max_length=5000)
    voice: Optional[str] = Field(default=None, max_length=100)


class VoiceCommandRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    transcript: str = Field(default="", max_length=10000)


@router.post("/api/voice/speak")
async def api_voice_speak(request: Request, payload: VoiceSpeakRequest):
    require_admin_or_503(request)  # RBAC: Admin-Sache (K-1)
    text = payload.text
    voice = payload.voice
    if not text:
        raise HTTPException(status_code=400, detail="Text ist erforderlich")
    try:
        from backend.apollo_voice_engine import ApolloVoiceEngine
        engine = ApolloVoiceEngine()
        audio_bytes = await engine.synthesize_speech(text, voice)
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/voice/command")
async def api_voice_command(request: Request, payload: VoiceCommandRequest):
    require_admin_or_503(request)  # RBAC: Admin-Sache (K-1)
    transcript = payload.transcript
    if not transcript:
        raise HTTPException(status_code=400, detail="Transkript ist erforderlich")
    try:
        from backend.apollo_voice_engine import ApolloVoiceEngine
        engine = ApolloVoiceEngine()
        return await engine.process_voice_command(transcript)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/voice/audio/{filename}")
def api_get_voice_audio(filename: str):
    clean_name = os.path.basename(filename)
    if not clean_name or clean_name != filename:
        raise HTTPException(status_code=403, detail="Ungültiger Dateiname")
    audio_dir = os.path.abspath(os.path.join("data", "audio_cache"))
    try:
        audio_file = safe_path(
            os.path.join(audio_dir, clean_name),
            allow_write=False,
            allow_dirs=False,
            extra_roots=[audio_dir],
        )
    except PathJailError as e:
        raise HTTPException(status_code=403, detail=f"Pfad nicht erlaubt: {e}")
    if os.path.exists(audio_file) and os.path.isfile(audio_file):
        return FileResponse(audio_file, media_type="audio/mpeg")
    raise HTTPException(status_code=404, detail="Audio-Datei nicht gefunden")


@router.post("/api/voice/synthesize")
async def api_voice_synthesize(request: Request, payload: VoiceSynthesizePayload):
    """Generiert eine Audiodatei aus Text via edge-tts."""
    require_admin_or_503(request)  # RBAC: Admin-Sache (K-1)
    from backend.voice_pipeline import synthesize_speech
    try:
        mp3_path = await synthesize_speech(payload.text, voice=payload.voice or "de-DE-ConradNeural")
        return FileResponse(mp3_path, media_type="audio/mpeg", filename="voice_output.mp3")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/voice/transcribe")
async def api_voice_transcribe(
    request: Request,
    file: UploadFile = File(...),
    language: str = Form("de"),
):
    """Serverseitiger Proxy für Audio-Transkription (kein API-Key im Browser erforderlich)."""
    require_admin_or_503(request)  # RBAC: Admin-Sache (K-1)
    from archon.core.runtime import read_upload_capped

    audio_bytes = await read_upload_capped(
        file,
        max_bytes=25 * 1024 * 1024,
        status_code=413,
        detail="Audiodatei überschreitet das 25-MB-Limit",
    )
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Leere Audiodatei übergeben")

    from backend.voice_pipeline import transcribe_audio_bytes
    transcript = await transcribe_audio_bytes(
        audio_bytes,
        filename=os.path.basename(file.filename or "recording.webm"),
        language=(language or "de").strip()[:10] or "de",
    )
    if transcript.startswith("[Sprachnachricht empfangen, aber kein Whisper-"):
        raise HTTPException(status_code=503, detail=transcript)
    return {"status": "ok", "text": transcript, "transcript": transcript}


# =========================================================================
# PERSISTENTES 3-SPUR VOICEOVER-STUDIO (MINI-DAW)
# =========================================================================

class VoiceOverSessionOpenRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    session_id: str = Field(min_length=1, max_length=80)
    task_id: str = Field(default="", max_length=80)
    title: str = Field(default="", max_length=200)
    script: str = Field(default="", max_length=40000)
    project_slug: str = Field(default="", max_length=100)


class VoiceOverSessionUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    title: Optional[str] = Field(default=None, max_length=200)
    project_slug: Optional[str] = Field(default=None, max_length=100)
    mastering: Optional[dict] = None
    takes: Optional[list] = None
    music: Optional[dict] = None
    sfx: Optional[list] = None


class VoiceOverRenderRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    export_to_inbox: bool = False


@router.get("/api/voice/studio/sessions")
def api_voice_studio_list_sessions():
    from backend.voiceover_studio import list_sessions

    return {"status": "ok", "sessions": list_sessions()}


@router.post("/api/voice/studio/sessions/open")
def api_voice_studio_open_session(request: Request, payload: VoiceOverSessionOpenRequest):
    require_admin_or_503(request)
    from backend.voiceover_studio import load_or_create_session

    try:
        session = load_or_create_session(
            payload.session_id,
            task_id=payload.task_id,
            title=payload.title,
            script=payload.script,
            project_slug=payload.project_slug,
        )
        return {"status": "ok", "session": session}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.put("/api/voice/studio/sessions/{session_id}")
def api_voice_studio_update_session(
    session_id: str,
    request: Request,
    payload: VoiceOverSessionUpdateRequest,
):
    require_admin_or_503(request)
    from backend.voiceover_studio import update_session_meta

    try:
        updates = {k: v for k, v in payload.model_dump().items() if v is not None}
        session = update_session_meta(session_id, updates)
        return {"status": "ok", "session": session}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/voice/studio/sessions/{session_id}/takes/{take_id}/audio")
async def api_voice_studio_upload_take(
    session_id: str,
    take_id: str,
    request: Request,
    file: UploadFile = File(...),
):
    require_admin_or_503(request)
    from archon.core.runtime import read_upload_capped
    from backend.voiceover_studio import save_take_audio

    raw = await read_upload_capped(
        file,
        max_bytes=30 * 1024 * 1024,
        status_code=413,
        detail="Take-Audio überschreitet das 30-MB-Limit",
    )
    try:
        session = await asyncio.to_thread(
            save_take_audio,
            session_id,
            take_id,
            raw,
            orig_filename=os.path.basename(file.filename or "take.webm"),
        )
        return {"status": "ok", "session": session}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/voice/studio/sessions/{session_id}/tracks/{track_type}")
async def api_voice_studio_upload_track(
    session_id: str,
    track_type: str,
    request: Request,
    file: UploadFile = File(...),
    at_take_index: int = Form(1),
    volume_db: float = Form(-18.0),
):
    require_admin_or_503(request)
    from archon.core.runtime import read_upload_capped
    from backend.voiceover_studio import save_track_audio

    raw = await read_upload_capped(
        file,
        max_bytes=40 * 1024 * 1024,
        status_code=413,
        detail="Spur-Audio überschreitet das 40-MB-Limit",
    )
    try:
        session = await asyncio.to_thread(
            save_track_audio,
            session_id,
            track_type,
            raw,
            orig_filename=os.path.basename(file.filename or "track.mp3"),
            at_take_index=at_take_index,
            volume_db=volume_db,
        )
        return {"status": "ok", "session": session}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/api/voice/studio/sessions/{session_id}/items/{kind}/{item_id}")
def api_voice_studio_delete_item(
    session_id: str,
    kind: str,
    item_id: str,
    request: Request,
):
    require_admin_or_503(request)
    from backend.voiceover_studio import delete_audio_item

    try:
        session = delete_audio_item(session_id, kind, item_id)
        return {"status": "ok", "session": session}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/voice/studio/sessions/{session_id}/render")
async def api_voice_studio_render(
    session_id: str,
    request: Request,
    payload: VoiceOverRenderRequest,
):
    require_admin_or_503(request)
    from backend.voiceover_studio import render_session_mix

    try:
        session = await asyncio.to_thread(
            render_session_mix,
            session_id,
            export_to_inbox=bool(payload.export_to_inbox),
        )
        return {"status": "ok", "session": session}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/api/voice/studio/sessions/{session_id}/files/{filename}")
def api_voice_studio_get_file(session_id: str, filename: str):
    from backend.voiceover_studio import resolve_session_audio_file

    try:
        path = resolve_session_audio_file(session_id, filename)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Datei nicht gefunden")
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    media_type = "audio/wav" if path.suffix.lower() == ".wav" else (
        "application/json" if path.suffix.lower() == ".json" else "audio/mpeg"
    )
    return FileResponse(str(path), media_type=media_type, filename=path.name)


# =========================================================================
# JARVIS SPRACHASSISTENT (MOBIL-APP PAKET 5 / M132)
# =========================================================================

class JarvisConfigUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="ignore")
    enabled: Optional[bool] = None
    stt_model: Optional[str] = Field(default=None, max_length=120)
    chat_model: Optional[str] = Field(default=None, max_length=120)
    tts_model: Optional[str] = Field(default=None, max_length=120)
    tts_voice: Optional[str] = Field(default=None, max_length=80)
    tts_enabled: Optional[bool] = None
    daily_budget_eur: Optional[float] = Field(default=None, ge=0.0, le=50.0)
    zdr_enabled: Optional[bool] = None


class JarvisTurnJsonPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(default="", max_length=10000)
    session_id: str = Field(default="default", max_length=80)
    language: str = Field(default="de", max_length=12)
    tts_enabled: Optional[bool] = None


class JarvisResetPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")
    session_id: Optional[str] = Field(default=None, max_length=80)


def _jarvis_actor(request: Request) -> str:
    from archon.routers._rbac import get_session_actor

    require_admin_or_503(request)
    return get_session_actor(request)


def _parse_bool_flag(raw: Any) -> Optional[bool]:
    if raw is None or raw == "":
        return None
    if isinstance(raw, bool):
        return raw
    low = str(raw).strip().lower()
    if low in ("1", "true", "yes", "on"):
        return True
    if low in ("0", "false", "no", "off"):
        return False
    return None


@router.get("/api/jarvis/status")
def api_jarvis_status(request: Request):
    _jarvis_actor(request)
    from backend.voice_gateway import get_jarvis_status

    return get_jarvis_status()


@router.put("/api/jarvis/config")
def api_jarvis_update_config(request: Request, payload: JarvisConfigUpdatePayload):
    _jarvis_actor(request)
    from backend.voice_gateway import get_jarvis_status, save_jarvis_config

    save_jarvis_config(payload.model_dump(exclude_none=True))
    return get_jarvis_status()


@router.post("/api/jarvis/reset")
def api_jarvis_reset(request: Request, payload: JarvisResetPayload | None = None):
    actor = _jarvis_actor(request)
    from backend.voice_gateway import clear_session_history

    clear_session_history(actor, payload.session_id if payload else None)
    return {"status": "ok"}


@router.post("/api/jarvis/turn")
async def api_jarvis_turn(request: Request):
    actor = _jarvis_actor(request)
    from archon.core.runtime import read_upload_capped
    from archon.routers import _mcp_actions  # noqa: F401
    from backend.voice_gateway import MAX_AUDIO_BYTES, JarvisError, run_jarvis_turn

    ctype = (request.headers.get("content-type") or "").lower()
    audio_bytes: Optional[bytes] = None
    audio_filename = "recording.webm"
    text = ""
    session_id = "default"
    language = "de"
    tts_enabled: Optional[bool] = None

    if "multipart/form-data" in ctype:
        form = await request.form()
        upload = form.get("audio") or form.get("file")
        if upload is not None and hasattr(upload, "read"):
            audio_bytes = await read_upload_capped(
                upload,
                max_bytes=MAX_AUDIO_BYTES,
                status_code=413,
                detail="Sprachaufnahme überschreitet das 25-MB-Limit",
            )
            audio_filename = os.path.basename(getattr(upload, "filename", None) or "recording.webm")
        text = str(form.get("text") or "")
        session_id = str(form.get("session_id") or "default")
        language = (str(form.get("language") or "de").strip()[:12]) or "de"
        tts_enabled = _parse_bool_flag(form.get("tts_enabled"))
    else:
        try:
            raw_body = await request.json()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Ungültige JSON-Anfrage.") from exc
        parsed = JarvisTurnJsonPayload.model_validate(raw_body)
        text = parsed.text
        session_id = parsed.session_id
        language = (parsed.language.strip()[:12]) or "de"
        tts_enabled = parsed.tts_enabled

    try:
        return await run_jarvis_turn(
            actor=actor,
            text=text,
            audio_bytes=audio_bytes,
            audio_filename=audio_filename,
            language=language,
            session_id=session_id,
            tts_enabled=tts_enabled,
        )
    except JarvisError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc



