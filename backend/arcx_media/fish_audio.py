"""ARCX-Baustein "fish-audio": Sprecherstimme mit Fish Audio, auch mit der eigenen dort angelegten Stimme.

Preis: 15 $ je Million UTF-8-Bytes, https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits
"""
from __future__ import annotations

import re
from dataclasses import replace
from typing import Any, Dict, Mapping

from backend.arcx_connectors import Api, ConnectorError, credential
from backend.arcx_media import Job, Service, run_service

# Unbekannte Namen ersetzt Fish Audio still durch ein anderes Modell, deshalb nur diese beiden.
_MODELS = ("s2.1-pro", "s2-pro")
_USD_PER_BYTE = 15 / 1_000_000
_MAX_CHARS = 20_000


def _connect(credentials: Mapping[str, str]) -> Api:
    key = credential(credentials, "FISH_API_KEY", "API-Schlüssel von Fish Audio")
    return Api("Fish Audio", "https://api.fish.audio", {"Authorization": f"Bearer {key}"}, timeout=600, max_bytes=200 * 1024 * 1024)


async def speech(job: Job) -> str:
    text, voice, model = job.need("text", "Sprechertext"), job.text("voice_id"), job.pick("model", _MODELS)
    if len(text) > _MAX_CHARS:
        raise ConnectorError("INPUT_INVALID", f"Der Text hat {len(text)} Zeichen, höchstens {_MAX_CHARS} sind möglich.")
    if voice and not re.fullmatch(r"[a-f0-9]{32}", voice):
        raise ConnectorError("INPUT_INVALID", "voice_id muss die 32-stellige Kennung aus der Adresse der Stimme bei fish.audio sein.")
    body: Dict[str, Any] = {"text": text, "format": "mp3", "prosody": {"speed": job.between("speed", 0.5, 2, 1)}}
    if voice:
        body["reference_id"] = voice
    api = replace(job.api, headers={**job.api.headers, "model": model})

    async def send() -> bytes:
        return await api.post_raw("v1/tts", body)

    async def finish(data: bytes) -> bytes:
        return data

    await job.save(await job.buy(f"fish/{model}", len(text.encode("utf-8")) * _USD_PER_BYTE, send, finish), ("mp3",))
    return "Sprecherstimme erzeugt."


SERVICE = Service(_connect, paid={"speech": speech}, free={})


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
