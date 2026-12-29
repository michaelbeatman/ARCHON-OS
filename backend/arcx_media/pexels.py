"""ARCX-Baustein "pexels": kostenlose Fotos und Videos suchen und laden, mit Quellenangabe."""
from __future__ import annotations

from typing import Any, Dict, List, Mapping

from backend.arcx_connectors import Api, ConnectorError, credential
from backend.arcx_media import Job, Service, download, run_service

_MAX_WIDTH = 1920


def _connect(credentials: Mapping[str, str]) -> Api:
    return Api("Pexels", "https://api.pexels.com", {"Authorization": credential(credentials, "PEXELS_API_KEY", "API-Schlüssel von Pexels")})


async def _search(job: Job, path: str, field: str) -> List[Dict[str, Any]]:
    query = {"query": job.need("query", "Suchbegriff"), "per_page": int(job.between("count", 1, 10, 3)), "locale": "de-DE",
             "orientation": job.pick("orientation", ("", "landscape", "portrait", "square"))}
    found = (await job.api.get_json(path, query)).get(field) or []
    if not found:
        raise ConnectorError("NOTHING_FOUND", "Pexels hat dazu nichts gefunden.")
    return list(found)


def _clip(video: Mapping[str, Any]) -> str:
    """Groesste MP4-Fassung bis Full HD, sonst die kleinste."""
    files = [f for f in video.get("video_files") or [] if f.get("file_type") == "video/mp4" and f.get("link")]
    if not files:
        raise ConnectorError("DOWNLOAD_FAILED", "Pexels bietet für ein Video keine MP4-Datei an.")
    files.sort(key=lambda f: min(int(f.get("width") or 0), int(f.get("height") or 0)))
    fitting = [f for f in files if max(int(f.get("width") or 0), int(f.get("height") or 0)) <= _MAX_WIDTH]
    return str((fitting[-1] if fitting else files[0])["link"])


async def photos(job: Job) -> str:
    credits = []
    for photo in await _search(job, "v1/search", "photos"):
        await job.save(await download((photo.get("src") or {}).get("large2x")), ("jpg", "png", "webp"))
        credits.append(f"Foto von {photo.get('photographer')} auf Pexels: {photo.get('url')}")
    return "\n".join([f"{len(credits)} Fotos geladen. Bitte so angeben:", *credits])


async def videos(job: Job) -> str:
    credits = []
    for video in await _search(job, "v1/videos/search", "videos"):
        await job.save(await download(_clip(video)), ("mp4",))
        credits.append(f"Video von {(video.get('user') or {}).get('name')} auf Pexels: {video.get('url')}")
    return "\n".join([f"{len(credits)} Videos geladen. Bitte so angeben:", *credits])


SERVICE = Service(_connect, paid={}, free={"photos": photos, "videos": videos})


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
