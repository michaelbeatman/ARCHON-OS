"""ARCX-Baustein "figma": listet Rahmen einer Figma-Datei und exportiert sie als Bild, SVG oder PDF. Liest nur."""
from __future__ import annotations

import re
from typing import Any, Dict, Mapping

from backend.arcx_connectors import Api, ConnectorError, credential
from backend.arcx_media import Job, Service, download, run_service

_KEY = re.compile(r"(?:https://(?:www\.)?figma\.com/(?:file|design|proto|board|slides)/)?([A-Za-z0-9]{10,64})(?:[/?].*)?")
_NODES = re.compile(r"I?\d+:\d+(?:;\d+:\d+)*(?:,I?\d+:\d+(?:;\d+:\d+)*){0,19}")


def _connect(credentials: Mapping[str, str]) -> Api:
    token = credential(credentials, "FIGMA_ACCESS_TOKEN", "persönliches Zugriffstoken von Figma")
    return Api("Figma", "https://api.figma.com", {"X-Figma-Token": token}, timeout=90, max_bytes=100 * 1024 * 1024)


def _file_key(job: Job) -> str:
    found = _KEY.fullmatch(job.need("figma_link", "Link zur Figma-Datei"))
    if not found:
        raise ConnectorError("INPUT_INVALID", "Das ist kein Link zu einer Figma-Datei.")
    return found[1]


async def list_frames(job: Job) -> str:
    data = await job.api.get_json(f"v1/files/{_file_key(job)}", {"depth": 2})
    lines = [f"- {page.get('name')} / {frame.get('name')}: {frame.get('id')}"
             for page in (data.get("document") or {}).get("children") or [] for frame in page.get("children") or []]
    return "\n".join([f"{data.get('name')}: {len(lines)} Rahmen", *lines[:200]])


async def export(job: Job) -> str:
    key, ending = _file_key(job), job.pick("format", ("png", "jpg", "svg", "pdf"))
    nodes = job.need("node_ids", "IDs der Rahmen, die Aktion „list_frames“ zeigt sie").replace(" ", "").replace("-", ":")
    if not _NODES.fullmatch(nodes):
        raise ConnectorError("INPUT_INVALID", "node_ids muss aus höchstens 20 IDs wie 12:34 bestehen, getrennt durch Komma.")
    query = {"ids": nodes, "format": ending, "scale": job.between("scale", 0.01, 4, 2) if ending in ("png", "jpg") else ""}
    answer = await job.api.get_json(f"v1/images/{key}", query)
    images = answer.get("images") or {}
    missing = [node for node in nodes.split(",") if not images.get(node)]
    if answer.get("err") or missing:
        raise ConnectorError("MEDIA_FAILED", f"Figma konnte nicht alles exportieren: {answer.get('err') or ', '.join(missing)}")
    for node in nodes.split(","):
        await job.save(await download(images[node]), (ending,))
    return f"{len(job.files)} Rahmen exportiert."


SERVICE = Service(_connect, paid={}, free={"list_frames": list_frames, "export": export})


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
