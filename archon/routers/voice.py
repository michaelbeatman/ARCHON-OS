from fastapi import Depends as _ArchonDepends
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
"""Router /api/voice — ausgelagerte Routen.

Automatisch aus main.py extrahiert (Critical-Hardening / Modularisierung).
Enthaelt nur Endpunkte ohne Abhaengigkeit zu main.py-Interna; gemeinsame
Helfer kommen aus archon.core.runtime.
"""

import asyncio
import datetime
import json
import os
import re
import sys
import time
from typing import Optional

import httpx
import yaml
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import core_dispatcher  # noqa: F401
from archon.core.runtime import (  # noqa: F401
    WORKSPACE_DIR, MEMORY_DIR, DATA_DIR, SETTINGS_FILE, OBSIDIAN_VAULT_DIR,
    add_ticker, broadcast_event, ticker_entries, _load_json, _save_json,
    atomic_write_json,
)
from archon.routers._rbac import require_admin_or_503
from utils.path_jail import safe_path, PathJailError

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
        from apollo_voice_engine import ApolloVoiceEngine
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
        from apollo_voice_engine import ApolloVoiceEngine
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

