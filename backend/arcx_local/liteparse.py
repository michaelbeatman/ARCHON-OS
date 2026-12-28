"""ARCX-Baustein "okria-ocr": Texterkennung fuer PDF und Bilder ueber einen lokalen LiteParse-Server."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Mapping

from backend.arcx_connectors import ConnectorError, Inputs
from backend.arcx_local import guarded, local_url, server


async def _read(inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    source = Inputs({"file_path": inputs.get("file_path")}).file()
    api = server("LiteParse", local_url(settings.get("server_url")), node)
    config = json.dumps({"ocrEnabled": True, "ocrLanguage": str(settings.get("ocr_language") or "deu")})
    raw = await api.post_file_raw("parse?markdown=true", source, {"config": config})
    text = raw.decode("utf-8", errors="replace").strip()
    if not text:
        raise ConnectorError("NOTHING_FOUND", "In der Datei wurde kein Text erkannt.")
    target = Path(folder) / "ocr.md"
    target.write_text(text, encoding="utf-8")
    return {"markdown_path": str(target), "content": text}


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_read(inputs, settings, artifact_dir, node))
