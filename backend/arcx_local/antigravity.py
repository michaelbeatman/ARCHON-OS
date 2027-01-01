"""ARCX-Baustein Antigravity: gibt den Auftrag ueber den Host-Updater an ``agy`` auf dem Rechner des Menschen."""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import time
import urllib.error
import urllib.request
from typing import Any, Dict, Mapping

from backend.arcx_connectors import ConnectorError
from backend.arcx_local import guarded


def _post(payload: Mapping[str, Any], timeout: float) -> Dict[str, Any]:
    from backend.host_updater_client import _updater_secret, _updater_url

    secret = _updater_secret()
    if not secret:
        raise ConnectorError("SETUP_MISSING", "Der Host-Updater ist nicht eingerichtet (ARCHON_HOST_UPDATER_SECRET).")
    body = json.dumps(payload).encode("utf-8")
    stamp = str(int(time.time()))
    signature = hmac.new(secret.encode("utf-8"), f"{stamp}.".encode("utf-8") + body, hashlib.sha256).hexdigest()
    request = urllib.request.Request(f"{_updater_url()}/antigravity", data=body, method="POST", headers={
        "Content-Type": "application/json", "X-Archon-Timestamp": stamp, "X-Archon-Signature": signature})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310 - Adresse aus der Installation
            return dict(json.load(response))
    except urllib.error.HTTPError as exc:
        try:
            message = str(json.load(exc).get("error"))
        except ValueError:
            message = f"HTTP {exc.code}"
        if message == "not_found":
            message = "Der Host-Updater ist noch alt. Bitte einmal neu starten."
        raise ConnectorError("CONNECTOR_FAILED", f"Antigravity: {message}") from exc
    except OSError as exc:
        raise ConnectorError("SETUP_MISSING", f"Der Host-Updater auf dem Rechner ist nicht erreichbar: {exc}") from exc


async def _run(inputs: Mapping[str, Any], settings: Mapping[str, Any], node: Mapping[str, Any]) -> Dict[str, Any]:
    from backend.arcx_feed_reader import strict_privacy

    if strict_privacy():
        raise ConnectorError("PRIVACY_BLOCKED", "Strenger Datenschutz ist aktiv. Antigravity sendet den Auftrag an Google.")
    prompt = str(inputs.get("prompt") or "").strip()
    if not prompt:
        raise ConnectorError("INPUT_INVALID", "prompt fehlt.")
    model = str(inputs.get("model") or settings.get("default_model") or "").strip()
    return await asyncio.to_thread(_post, {"prompt": prompt, "model": model}, max(30.0, float(node.get("timeout_sec") or 600) - 5))


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_run(inputs, settings, node))
