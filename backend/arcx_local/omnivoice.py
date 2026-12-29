"""ARCX-Baustein "omnivoice": Sprachausgabe ueber einen lokalen ``omnivoice-server`` oder VoiceStudio.

Beide sprechen denselben Weg ``/v1/audio/speech``. Eine Stimmprobe nimmt nur ``omnivoice-server`` direkt an, in VoiceStudio
legt man die Stimme in der Oberflaeche an und nennt hier ihren Namen.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Mapping

from backend.arcx_connectors import ConnectorError, Inputs
from backend.arcx_local import guarded, local_url, server

_MAX_CHARS = 10_000


async def _speak(inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any], credentials: Mapping[str, str]) -> Dict[str, Any]:
    text, sample = str(inputs.get("text") or "").strip(), str(inputs.get("file_path") or "").strip()
    if len(text) > _MAX_CHARS:
        raise ConnectorError("INPUT_INVALID", f"Der Text hat {len(text)} Zeichen, höchstens {_MAX_CHARS} sind möglich.")
    key = credentials.get("OMNIVOICE_API_KEY")
    api = server("OmniVoice", local_url(settings.get("server_url")), node, {"Authorization": f"Bearer {key}"} if key else None)
    language = str(settings.get("language") or "de")
    if sample:
        if str(inputs.get("voice_consent") or "").strip().lower() not in ("ja", "yes", "true", "1"):
            raise ConnectorError("CONSENT_MISSING", "Bitte mit „ja“ bestätigen, dass die Person der Stimmprobe zugestimmt hat. Es wurde nichts erzeugt.")
        audio = await api.post_file_raw(
            "v1/audio/speech/clone", Inputs({"file_path": sample}).file(),
            {"text": text, "language": language, "response_format": "wav"}, field_name="ref_audio")
    else:
        audio = await api.post_raw("v1/audio/speech", {
            "model": "omnivoice", "input": text, "voice": str(settings.get("voice") or "auto"),
            "language": language, "response_format": "wav"})
    if audio[:4] != b"RIFF":
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "OmniVoice hat keine WAV-Datei geliefert. Stimmt die Adresse?")
    target = Path(folder) / "omnivoice.wav"
    target.write_bytes(audio)
    return {"audio_path": str(target), "content": f"Sprachausgabe erzeugt: {target}"}


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str]) -> Dict[str, Any]:
    return await guarded(_speak(inputs, settings, artifact_dir, node, credentials))
