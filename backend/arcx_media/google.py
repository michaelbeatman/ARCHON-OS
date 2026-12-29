"""ARCX-Baustein "google-media": Videos mit Gemini Omni, Bilder mit Nano Banana und Musik mit Lyria ueber die Gemini API.

Google Flow selbst hat keine offizielle Schnittstelle. Preise: https://ai.google.dev/gemini-api/docs/pricing (Stand 28.12.2026).
"""
from __future__ import annotations

import base64
import binascii
import re
from typing import Any, Dict, List, Mapping, Optional

from backend.arcx_connectors import Api, ConnectorError, credential
from backend.arcx_media import Job, Service, run_service

_VIDEO, _IMAGE = "gemini-omni-1.2-flash", "gemini-nano-banana-3"
_VIDEO_USD_PER_SECOND = {"720p": 0.07, "360p": 0.023, "1080p": 0.104}
_IMAGE_USD = {"1K": 0.0336, "2K": 0.0504, "4K": 0.113}
# Titel bis etwa drei Minuten oder ein Ausschnitt von 30 Sekunden, Preis je Stueck.
_MUSIC = {"clip": ("lyria-3-clip-preview", 0.04), "song": ("lyria-3.5", 0.08)}
_IMAGE_FORMATS = ("16:9", "9:16", "1:1", "4:5", "5:4", "3:4", "4:3", "2:3", "3:2", "21:9")
_BASE = "https://generativelanguage.googleapis.com"
_FILE_URI = re.compile(re.escape(_BASE) + r"/v1beta/files/([A-Za-z0-9_-]+)(?::download)?(?:\?.*)?")


def _connect(credentials: Mapping[str, str]) -> Api:
    key = credential(credentials, "GEMINI_API_KEY", "API-Schlüssel aus Google AI Studio")
    return Api("Google", _BASE, {"x-goog-api-key": key}, timeout=600, max_bytes=300 * 1024 * 1024)


def _media(answer: Mapping[str, Any], wanted: str) -> Dict[str, Any]:
    """Fertige Datei aus der Antwort. Ohne Datei sagt der Fehler, was Google stattdessen schreibt."""
    said: List[str] = []
    for step in answer.get("steps") or []:
        for part in (step.get("content") or []) if step.get("type") == "model_output" else []:
            if part.get("type") == wanted:
                return dict(part)
            said.append(str(part.get("text") or ""))
    detail = " ".join(said).strip()[:300]
    raise ConnectorError(
        "MEDIA_FAILED", f"Google hat nichts erzeugt (Status {answer.get('status') or 'unbekannt'}). {detail}".strip())


async def _bytes(job: Job, part: Mapping[str, Any]) -> bytes:
    if part.get("data"):
        try:
            return base64.b64decode(part["data"], validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ConnectorError("DOWNLOAD_FAILED", "Google hat eine beschädigte Datei geliefert.") from exc
    found = _FILE_URI.fullmatch(str(part.get("uri") or ""))
    if not found:
        raise ConnectorError("DOWNLOAD_FAILED", "Google hat keine bekannte Adresse für die Datei geliefert.")

    async def ready() -> Optional[bool]:
        state = (await job.api.get_json(f"v1beta/files/{found[1]}")).get("state")
        if state == "FAILED":
            raise ConnectorError("MEDIA_FAILED", "Google konnte die Datei nicht fertigstellen.")
        return True if state == "ACTIVE" else None

    await job.poll(ready)
    return await job.api.get(f"v1beta/files/{found[1]}:download", {"alt": "media"}, accept="*/*")


async def _create(job: Job, wanted: str, model: str, usd: float, output: Optional[Dict[str, Any]], hint: str = "") -> bytes:
    prompt, image = job.need("prompt", "Beschreibung") + hint, job.image()
    content = [{"type": "image", **image}, {"type": "text", "text": prompt}] if image else prompt
    body: Dict[str, Any] = {"model": model, "input": content}
    if output is not None:
        body["response_format"] = {"type": wanted, **output}

    async def send() -> Any:
        return await job.api.post_json("v1beta/interactions", body)

    async def finish(answer: Any) -> Any:
        job.request_id = str(answer.get("id") or "")
        return _media(answer, wanted)

    return await _bytes(job, await job.buy(f"google/{model}", usd, send, finish))


async def video(job: Job) -> str:
    seconds, size = job.seconds(3, 15, 8), job.pick("resolution", tuple(_VIDEO_USD_PER_SECOND))
    output = {"duration": f"{seconds}s", "resolution": size, "aspect_ratio": job.pick("aspect_ratio", ("16:9", "9:16")), "delivery": "uri"}
    await job.save(await _create(job, "video", _VIDEO, seconds * _VIDEO_USD_PER_SECOND[size], output), ("mp4",))
    return "Video fertig."


async def image(job: Job) -> str:
    size = job.pick("image_size", tuple(_IMAGE_USD))
    output = {"image_size": size, "aspect_ratio": job.pick("aspect_ratio", _IMAGE_FORMATS)}
    await job.save(await _create(job, "image", _IMAGE, _IMAGE_USD[size], output), ("png", "jpg", "webp"))
    return "Bild fertig."


async def music(job: Job) -> str:
    model, usd = _MUSIC[job.pick("music_length", tuple(_MUSIC))]
    # Lyria kennt keine eigenen Felder fuer Gesang und liefert ohne Formatangabe MP3.
    hint = "\nInstrumental only, no vocals." if job.pick("instrumental", ("ja", "nein")) == "ja" else ""
    await job.save(await _create(job, "audio", model, usd, None, hint), ("mp3",))
    return "Musik fertig."


async def fetch(job: Job) -> str:
    job.request_id = job.need("request_id", "Auftragsnummer")
    if not re.fullmatch(r"[A-Za-z0-9_-]{6,400}", job.request_id):
        raise ConnectorError("INPUT_INVALID", "Die Auftragsnummer von Google ist ungültig.")
    answer = await job.api.get_json(f"v1beta/interactions/{job.request_id}")
    await job.save(await _bytes(job, _media(answer, job.pick("kind", ("video", "image", "audio")))), ("mp4", "mp3", "png", "jpg", "webp"))
    return "Fertige Datei abgeholt."


SERVICE = Service(_connect, paid={"video": video, "image": image, "music": music}, free={"fetch": fetch}, fetch="fetch")


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
