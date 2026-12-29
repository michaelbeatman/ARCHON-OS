"""ARCX-Baustein "ace-step": Musik mit ACE-Step 1.5 auf dem eigenen Rechner, ohne Kosten je Lied."""
from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path
from typing import Any, Dict, Mapping
from urllib.parse import parse_qs, urlsplit

from backend.arcx_connectors import Api, ConnectorError, number
from backend.arcx_local import guarded, local_url, server
from backend.arcx_media import kind

_POLL_SECONDS = 3.0


async def _wait(api: Api, task: str, deadline: float) -> str:
    """Wartet auf das Lied und liefert den Pfad, unter dem der Server es ausgibt."""
    while time.monotonic() < deadline:
        rows = (await api.post_json("query_result", {"task_id_list": [task]}, reads=True)).get("data") or []
        row: Dict[str, Any] = next((r for r in rows if r.get("task_id") == task), {})
        if row.get("status") == 2:
            raise ConnectorError("ACESTEP_FAILED", f"ACE-Step hat abgebrochen: {str(row.get('result') or '')[:300]}")
        if row.get("status") == 1:
            try:
                songs = json.loads(row.get("result") or "[]")
                return parse_qs(urlsplit(str(songs[0]["file"])).query)["path"][0]
            except (ValueError, LookupError, TypeError) as exc:
                raise ConnectorError("CONNECTOR_BAD_ANSWER", "ACE-Step meldet fertig, nennt aber keine Datei.") from exc
        await asyncio.sleep(_POLL_SECONDS)
    raise ConnectorError("ACESTEP_TIMEOUT", "ACE-Step ist in der Zeitgrenze nicht fertig geworden. Der Auftrag kann dort noch laufen.")


async def _song(inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    seconds = number(inputs.get("duration_sec") or 60, "duration_sec")
    if not 10 <= seconds <= 600:
        raise ConnectorError("INPUT_INVALID", "Die Länge muss zwischen 10 und 600 Sekunden liegen.")
    deadline = time.monotonic() + max(20.0, float(node.get("timeout_sec") or 900) - 10)
    api = server("ACE-Step", local_url(settings.get("server_url")), node)
    lyrics = str(inputs.get("lyrics") or "").strip()
    answer = await api.post_json("release_task", {
        "prompt": str(inputs.get("prompt") or "").strip(), "lyrics": lyrics or "[Instrumental]",
        "vocal_language": str(settings.get("vocal_language") or "de"), "audio_duration": seconds, "batch_size": 1, "audio_format": "mp3"})
    task = str((answer.get("data") or {}).get("task_id") or "")
    if not task:
        raise ConnectorError("CONNECTOR_BAD_ANSWER", f"ACE-Step hat den Auftrag nicht angenommen. {answer.get('error') or 'Stimmt die Adresse?'}")
    data = await api.get("v1/audio", {"path": await _wait(api, task, deadline)}, accept="*/*")
    if kind(data) != "mp3":
        raise ConnectorError("DOWNLOAD_FAILED", "ACE-Step hat keine MP3-Datei geliefert.")
    target = Path(folder) / "ace-step.mp3"
    target.write_bytes(data)
    return {"audio_path": str(target), "content": f"Musik erzeugt: {target}"}


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_song(inputs, settings, artifact_dir, node))
