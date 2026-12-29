"""ARCX-Baustein "blood-browser": liest oeffentliche Webseiten mit dem lokalen Blood Browser, auch wenn sie erst durch JavaScript entstehen.

Nur Lesen: Der Baustein klickt nicht, meldet sich nirgends an und nimmt weder Skripte noch Cookies an.
"""
from __future__ import annotations

import base64
import binascii
import json
import uuid
from pathlib import Path
from typing import Any, Dict, Mapping
from urllib.parse import urlsplit

from backend.arcx_connectors import ConnectorError, number
from backend.arcx_local import guarded, local_url, server

# Ausgabe -> (Weg, Dateiendung, Anfang der Datei bei Bild und PDF)
_OUTPUTS: Dict[str, tuple[str, str, bytes]] = {
    "text": ("markdown", "md", b""),
    "links": ("links", "json", b""),
    "bild": ("screenshot", "png", b"\x89PNG"),
    "pdf": ("pdf", "pdf", b"%PDF"),
}
_MAX_BYTES = 50 * 1024 * 1024


def _public(raw: Any) -> str:
    from backend.arcx_feed_reader import strict_privacy
    from utils.egress_guard import EgressBlocked, check_public_url

    url = str(raw or "").strip()
    if strict_privacy():
        raise ConnectorError("PRIVACY_BLOCKED", "Strenger Datenschutz ist aktiv. Es wurde nichts abgerufen.")
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.username or parts.password:
        raise ConnectorError("INPUT_INVALID", "Bitte eine öffentliche Adresse angeben, die mit https:// beginnt.")
    try:
        check_public_url(url)
    except EgressBlocked as exc:
        raise ConnectorError("ADDRESS_INVALID", f"Die Adresse ist nicht erlaubt oder nicht erreichbar: {exc}") from exc
    return url


async def _read(
    inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    kind = str(inputs.get("output") or "text").strip().lower()
    if kind not in _OUTPUTS:
        raise ConnectorError("INPUT_INVALID", f"output kann nur {', '.join(_OUTPUTS)} sein.")
    path, suffix, magic = _OUTPUTS[kind]
    url = _public(inputs.get("url"))
    wait = str(inputs.get("wait_for") or "").strip()
    api = server("Blood Browser", local_url(settings.get("server_url")), node,
                 {"Authorization": f"Bearer {credentials.get('BLOOD_BROWSER_TOKEN', '')}"}, max_bytes=_MAX_BYTES)
    order: Dict[str, Any] = {"url": url, "json": True, "timeout_ms": 30_000}
    if wait:
        order["wait_for"] = wait
    if kind == "bild":
        order["full_page"] = True
    answer = await api.post_json(f"v1/{path}", order, reads=True)
    status = answer.get("status") if isinstance(answer, dict) else None
    if not isinstance(status, int):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "Blood Browser antwortet nicht wie erwartet. Läuft er mit dem Zusatz „api“?")
    if not 200 <= status < 300:
        raise ConnectorError("PAGE_FAILED", f"Die Seite antwortet mit HTTP {status}.")
    target = Path(folder) / f"seite_{uuid.uuid4().hex[:8]}.{suffix}"
    title = str(answer.get("title") or "").strip()[:200]
    if magic:
        try:
            data = base64.b64decode(str(answer.get("base64") or ""), validate=True)
        except binascii.Error:
            data = b""
        if not data.startswith(magic):
            raise ConnectorError("DOWNLOAD_FAILED", "Blood Browser hat keine brauchbare Datei geliefert.")
        target.write_bytes(data)
        return {"file_path": str(target), "title": title, "content": f"{'Bildschirmfoto' if kind == 'bild' else 'PDF'} von {url} gespeichert.\n{target}"}
    found = answer.get("data") if kind == "links" else answer.get("content")
    text = json.dumps(found, ensure_ascii=False, indent=1) if kind == "links" and found else str(found or "").strip()
    if not text or text == "[]":
        raise ConnectorError("NOTHING_FOUND", "Auf der Seite wurde nichts gefunden. Vielleicht sperrt sie Programme aus.")
    target.write_text(text, encoding="utf-8")
    return {"file_path": str(target), "title": title, "content": text[: int(number(settings.get("max_chars") or 50_000, "max_chars"))]}


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await guarded(_read(inputs, settings, artifact_dir, node, credentials))
