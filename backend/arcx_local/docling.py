"""ARCX-Baustein "docling": PDF, Word, PowerPoint, Excel und HTML in Markdown umwandeln, ueber einen lokalen docling-serve."""
from __future__ import annotations

import asyncio
import re
import time
from pathlib import Path
from typing import Any, Dict, Mapping

from backend.arcx_connectors import Api, ConnectorError, Inputs
from backend.arcx_local import guarded, local_url, server


async def _wait(api: Api, task: str, node: Mapping[str, Any]) -> None:
    """Fragt nach, bis der Auftrag fertig ist. Der direkte Weg bricht bei langen Dokumenten nach zwei Minuten ab."""
    until = time.monotonic() + max(30.0, float(node.get("timeout_sec") or 0) - 30)
    while time.monotonic() < until:
        state = str((await api.get_json(f"v1/status/poll/{task}")).get("task_status") or "")
        if state == "success":
            return
        if state not in ("pending", "started"):
            raise ConnectorError("CONNECTOR_FAILED", f"Docling konnte die Datei nicht umwandeln (Status {state or 'unbekannt'}).")
        await asyncio.sleep(2)
    raise ConnectorError("CONNECTOR_TIMEOUT", "Docling ist in der erlaubten Zeit nicht fertig geworden.")


async def _convert(
    inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    source = Inputs({"file_path": inputs.get("file_path")}).file()
    key = credentials.get("DOCLING_SERVE_API_KEY")
    api = server("Docling", local_url(settings.get("server_url")), node, {"X-Api-Key": key} if key else None)
    options = {"to_formats": "md", "image_export_mode": "placeholder", "do_ocr": "true" if settings.get("ocr", True) else "false"}
    task = str((await api.post_file("v1/convert/file/async", source, options, field_name="files")).get("task_id") or "")
    if not re.fullmatch(r"[A-Za-z0-9-]{8,64}", task):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "Docling hat keine Auftragsnummer geliefert. Stimmt die Adresse?")
    await _wait(api, task, node)
    answer = await api.get_json(f"v1/result/{task}")
    text = str((answer.get("document") or {}).get("md_content") or "").strip()
    if not text:
        problems = "; ".join(str(e.get("error_message") or "") for e in answer.get("errors") or [] if isinstance(e, dict))
        raise ConnectorError("NOTHING_FOUND", f"Docling hat keinen Text gefunden. {problems[:300]}".strip())
    target = Path(folder) / f"{source.stem[:80]}.md"
    target.write_text(text, encoding="utf-8")
    note = "\n\n(Docling meldet: Ein Teil der Datei ließ sich nicht umwandeln.)" if answer.get("status") == "partial_success" else ""
    return {"markdown_path": str(target), "content": text + note}


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await guarded(_convert(inputs, settings, artifact_dir, node, credentials))
