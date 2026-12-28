"""ARCX-Baustein "comfyui": laesst ein lokales ComfyUI rechnen und holt die fertigen Dateien ab."""
from __future__ import annotations

import asyncio
import json
import random
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Mapping

from backend.arcx_connectors import Api, ConnectorError
from backend.arcx_local import guarded, local_url, server

Graph = Dict[str, Any]
_NAME = "ComfyUI"
_POLL_SECONDS = 2.0


def seed() -> int:
    return random.randrange(2**32)  # nosec B311 - nur Bildvielfalt


def _fill(value: Any, prompt: str) -> Any:
    if isinstance(value, str):
        return value.replace("%prompt%", prompt)
    if isinstance(value, dict):
        return {k: _fill(v, prompt) for k, v in value.items()}
    return [_fill(v, prompt) for v in value] if isinstance(value, list) else value


def _own_graph(raw: Any, prompt: str) -> Graph:
    """Eigener Ablauf im API-Format. ``%prompt%`` darin wird durch den Prompt ersetzt."""
    try:
        graph = json.loads(raw) if isinstance(raw, str) else raw
    except ValueError as exc:
        raise ConnectorError("INPUT_INVALID", f"workflow_json ist kein gültiges JSON: {exc}") from exc
    if not isinstance(graph, dict) or not all(isinstance(n, dict) and "class_type" in n for n in graph.values()):
        raise ConnectorError("INPUT_INVALID", "workflow_json muss aus ComfyUI mit „Export (API)“ gespeichert sein.")
    return _fill(graph, prompt)


def _image_graph(prompt: str, settings: Mapping[str, Any]) -> Graph:
    """Der Standardablauf von ComfyUI fuer FLUX.1 schnell."""
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": str(settings.get("checkpoint") or "")}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": prompt}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": ""}},
        "4": {"class_type": "EmptySD3LatentImage", "inputs": {
            "width": int(settings.get("width") or 1024), "height": int(settings.get("height") or 1024), "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0], "seed": seed(),
            "steps": int(settings.get("steps") or 4), "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"images": ["6", 0], "filename_prefix": "archon"}},
    }


async def _check_models(api: Api, graph: Graph) -> None:
    wanted = {n["inputs"].get("ckpt_name") for n in graph.values() if n["class_type"] == "CheckpointLoaderSimple"}
    if not wanted:
        return
    info = await api.get_json("object_info/CheckpointLoaderSimple")
    choice = info.get("CheckpointLoaderSimple", {}).get("input", {}).get("required", {}).get("ckpt_name") or [[]]
    known = choice[0] if isinstance(choice[0], list) else (choice[1] if len(choice) > 1 else {}).get("options") or []
    missing = sorted(str(w) for w in wanted if w not in known)
    if missing:
        raise ConnectorError(
            "MODEL_MISSING", f"In ComfyUI fehlt das Modell {', '.join(missing)}. Vorhanden: {', '.join(known[:15]) or 'keines'}.")


async def _wait(api: Api, job: str, deadline: float) -> Dict[str, Any]:
    while time.monotonic() < deadline:
        entry = (await api.get_json(f"history/{job}")).get(job)
        if entry:
            status = entry.get("status") or {}
            if status.get("status_str") == "error":
                detail = next((m[1].get("exception_message") for m in status.get("messages") or [] if m[0] == "execution_error"), "")
                raise ConnectorError("COMFYUI_FAILED", f"ComfyUI hat abgebrochen: {str(detail).strip()[:400]}")
            return entry
        await asyncio.sleep(_POLL_SECONDS)
    raise ConnectorError("COMFYUI_TIMEOUT", "ComfyUI ist in der Zeitgrenze nicht fertig geworden. Der Auftrag kann dort noch laufen.")


async def _download(api: Api, entry: Mapping[str, Any], folder: str) -> List[str]:
    paths = []
    for output in (entry.get("outputs") or {}).values():
        found = [f for files in output.values() if isinstance(files, list) for f in files if isinstance(f, dict)]
        for item in found:
            if item.get("type") != "output" or not item.get("filename"):
                continue
            data = await api.get("view", {k: item.get(k) for k in ("filename", "subfolder", "type")}, accept="*/*")
            target = Path(folder) / f"{uuid.uuid4().hex[:8]}_{Path(str(item['filename'])).name}"
            await asyncio.to_thread(target.write_bytes, data)
            paths.append(str(target))
    if not paths:
        raise ConnectorError("COMFYUI_EMPTY", "ComfyUI hat nichts gespeichert. Der Ablauf braucht einen Speicher-Knoten, zum Beispiel SaveImage.")
    return paths


async def render(graph: Graph, settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> List[str]:
    deadline = time.monotonic() + max(20.0, float(node.get("timeout_sec") or 600) - 10)
    api = server(_NAME, local_url(settings.get("server_url")), node)
    await _check_models(api, graph)
    job = str((await api.post_json("prompt", {"prompt": graph})).get("prompt_id") or "")
    if not job:
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "ComfyUI hat den Auftrag nicht angenommen. Stimmt die Adresse?")
    return await _download(api, await _wait(api, job, deadline), folder)


async def _image(inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    prompt, own = str(inputs.get("prompt") or "").strip(), inputs.get("workflow_json")
    graph = _own_graph(own, prompt) if own not in (None, "", {}, "{}") else _image_graph(prompt, settings)
    paths = await render(graph, settings, folder, node)
    return {"file_path": paths[0], "files": paths, "content": "ComfyUI ist fertig:\n" + "\n".join(paths)}


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_image(inputs, settings, artifact_dir, node))
