"""ARCX-Bausteine "handy-stt" und "meeting-transcribe": Sprache zu Text ueber einen lokalen Whisper-Server.

Passt zu whisper.cpp (``/inference``) und zu Servern mit dem OpenAI-Weg (``/v1/audio/transcriptions``).
"""
from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Any, Dict, Mapping

from backend.arcx_connectors import ConnectorError, Inputs
from backend.arcx_local import guarded, local_url, server, split_path
from backend.media_cut import MediaError, to_speech_wav

_YES = ("ja", "yes", "true", "1")


def _timed(answer: Mapping[str, Any]) -> str:
    """Zeilen mit Uhrzeit. Nennt der Server je Abschnitt einen Sprecher, steht er davor."""
    lines = []
    voices: Dict[str, int] = {}
    for part in answer.get("segments") or []:
        start = int(float(part.get("start") or 0))
        text = str(part.get("text") or "").strip()
        speaker = str(part.get("speaker") or "")
        who = f"Sprecher {voices.setdefault(speaker, len(voices) + 1)}: " if speaker else ""
        if text:
            lines.append(f"[{start // 3600:02d}:{start // 60 % 60:02d}:{start % 60:02d}] {who}{text}")
    return "\n".join(lines)


async def _transcribe(inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    if settings.get("require_consent") and str(inputs.get("consent_confirmed") or "").strip().lower() not in _YES:
        raise ConnectorError(
            "CONSENT_MISSING", "Bitte mit „ja“ bestätigen, dass alle Teilnehmer der Aufnahme zugestimmt haben (§ 201 StGB). Es wurde nichts verarbeitet.")
    source = Inputs({"file_path": inputs.get("file_path")}).file()
    base, path = split_path(local_url(settings.get("server_url") or os.environ.get("LOCAL_STT_URL")))
    if not path:
        raise ConnectorError("ADDRESS_INVALID", "Die Adresse braucht den vollen Weg, zum Beispiel …:8080/inference.")
    wav = Path(folder) / "aufnahme_16k.wav"
    try:
        await asyncio.to_thread(to_speech_wav, str(source), str(wav))
        answer = await server("Der Whisper-Server", base, node).post_file(path, wav, {
            "model": str(settings.get("model") or "whisper-1"), "language": str(settings.get("language") or "de"),
            "response_format": "verbose_json"})
    except MediaError as exc:
        raise ConnectorError("INPUT_INVALID", str(exc)) from exc
    finally:
        wav.unlink(missing_ok=True)
    text = (_timed(answer) if settings.get("timestamps") else "") or str(answer.get("text") or "").strip()
    if not text:
        raise ConnectorError("NOTHING_FOUND", "Der Whisper-Server hat keine Sprache erkannt.")
    target = Path(folder) / "transkript.txt"
    target.write_text(text, encoding="utf-8")
    return {"transcript_path": str(target), "content": text}


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_transcribe(inputs, settings, artifact_dir, node))
