"""ARCX-Baustein "elevenlabs": Sprecherstimme, Geraeusche und Musik ueber die offizielle API von ElevenLabs.

Die Preise stehen auf https://elevenlabs.io/pricing/api (Stand 28.12.2026). Die API nennt vorab keinen Preis.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Mapping

from backend.arcx_connectors import Api, ConnectorError, credential
from backend.arcx_media import Job, Service, run_service

# Modell: (USD je 1.000 Zeichen, hoechstens Zeichen je Auftrag)
_VOICES = {
    "eleven_v4": (0.08, 100_000), "eleven_v4_turbo": (0.04, 5_000), "eleven_v3": (0.08, 5_000),
    "eleven_multilingual_v2": (0.08, 10_000), "eleven_flash_v2_5": (0.04, 40_000),
}
_SOUND_USD_PER_MINUTE = 0.12
_MUSIC_USD_PER_MINUTE = 0.15


def _connect(credentials: Mapping[str, str]) -> Api:
    key = credential(credentials, "ELEVENLABS_API_KEY", "API-Schlüssel von ElevenLabs")
    return Api("ElevenLabs", "https://api.elevenlabs.io", {"xi-api-key": key}, timeout=600, max_bytes=200 * 1024 * 1024)


async def _audio(job: Job, model: str, usd: float, path: str, body: Dict[str, Any], done: str) -> str:
    async def send() -> bytes:
        return await job.api.post_raw(path, body)

    async def finish(data: bytes) -> bytes:
        return data

    await job.save(await job.buy(f"elevenlabs/{model}", usd, send, finish), ("mp3",))
    return done


async def speech(job: Job) -> str:
    text, model = job.need("text", "Sprechertext"), job.pick("model", tuple(_VOICES))
    voice = job.need("voice_id", "ID der Stimme, die Aktion „list_voices“ zeigt deine Stimmen")
    if not re.fullmatch(r"[A-Za-z0-9]{10,40}", voice):
        raise ConnectorError("INPUT_INVALID", "voice_id ist keine gültige Stimmen-ID. Die Aktion „list_voices“ zeigt deine Stimmen.")
    price, longest = _VOICES[model]
    if len(text) > longest:
        raise ConnectorError("INPUT_INVALID", f"Der Text hat {len(text)} Zeichen, {model} nimmt höchstens {longest}.")
    body = {"text": text, "model_id": model}
    return await _audio(job, model, len(text) / 1000 * price, f"v1/text-to-speech/{voice}", body, "Sprecherstimme erzeugt.")


async def sound(job: Job) -> str:
    seconds = job.between("duration_sec", 0.5, 30, 5)
    body = {"text": job.need("text", "Beschreibung des Geräuschs"), "duration_seconds": seconds, "model_id": "eleven_text_to_sound_v3"}
    return await _audio(job, "sound", seconds / 60 * _SOUND_USD_PER_MINUTE, "v1/sound-generation", body, "Geräusch erzeugt.")


async def music(job: Job) -> str:
    seconds = job.between("duration_sec", 3, 600, 30)
    body = {"prompt": job.need("text", "Beschreibung der Musik"), "music_length_ms": int(seconds * 1000), "model_id": "music_v2_5",
            "force_instrumental": job.pick("instrumental", ("ja", "nein")) == "ja"}
    return await _audio(job, "music", seconds / 60 * _MUSIC_USD_PER_MINUTE, "v1/music", body, "Musik erzeugt.")


async def list_voices(job: Job) -> str:
    voices = (await job.api.get_json("v2/voices", {"page_size": 100, "search": job.text("text")})).get("voices") or []
    return "\n".join([f"{len(voices)} Stimmen:", *(f"- {v.get('name')}: {v.get('voice_id')}" for v in voices)])


SERVICE = Service(_connect, paid={"speech": speech, "sound": sound, "music": music}, free={"list_voices": list_voices})


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
