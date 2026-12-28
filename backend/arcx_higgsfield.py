"""ARCX-Baustein "higgsfield": erzeugt Kurzvideos ueber Higgsfields offizielle API (Kling 4.5 Preview).

Ablauf: Preis erfragen, mit Grenze und Budget vergleichen, Auftrag senden, warten, Video ablegen.
Die Freigabe haelt der Workflow-Runner vor dem Start. API: https://docs.higgsfield.ai
"""
from __future__ import annotations

import asyncio
import json
import re
import time
import urllib.error
import uuid
from pathlib import Path
from typing import Any, Dict, Mapping, Optional

from backend.budget_guard import BudgetStop, paid_call
from backend.daily_budget import USD_TO_EUR_RATE

API = "https://api.higgsfield.ai"
MODEL_PATH = "kling-video/v4.5-preview/text-to-video"
FORMATS = ("9:16", "16:9", "1:1", "3:4", "4:3", "21:9")
RESOLUTIONS = ("480p", "1080p")
_FAILED = {
    "failed": "Higgsfield konnte das Video nicht erzeugen.",
    "nsfw": "Higgsfield hat den Auftrag wegen seiner Inhaltsregeln abgelehnt.",
    "canceled": "Der Auftrag wurde bei Higgsfield abgebrochen.",
}
_HTTP_HINTS = {
    401: "Der Higgsfield-Schlüssel ist ungültig.",
    403: "Das Guthaben bei Higgsfield reicht nicht aus.",
    429: "Higgsfield nimmt gerade keine weiteren Aufträge an. Bitte später erneut starten.",
}
_REQUEST_ID_RE = re.compile(r"[A-Za-z0-9_-]{6,80}")
_MAX_VIDEO_BYTES = 400 * 1024 * 1024
_TRIES = 3


class HiggsfieldError(Exception):
    def __init__(self, code: str, message: str, status: int = 0) -> None:
        super().__init__(message)
        self.code, self.status = code, status


def _strict_privacy() -> bool:
    from backend.privacy_router import get_privacy_config

    return bool(get_privacy_config().get("zero_egress_strict"))


def _http(url: str, **options: Any) -> bytes:
    from utils.safe_http import safe_http_request

    return safe_http_request(url, public_only=True, **options)[2]


class _Client:
    def __init__(self, credentials: Mapping[str, str]) -> None:
        key_id, secret = credentials.get("HIGGSFIELD_API_KEY_ID"), credentials.get("HIGGSFIELD_API_KEY_SECRET")
        if not key_id or not secret:
            raise HiggsfieldError("CREDENTIALS_MISSING", "Bitte zuerst Key-ID und Secret von Higgsfield beim Baustein eintragen.")
        self._headers = {"Authorization": f"Key {key_id}:{secret}", "Content-Type": "application/json"}

    async def call(self, path: str, body: Optional[Dict[str, Any]] = None, *, key: str = "") -> Dict[str, Any]:
        """Eine Anfrage. Wiederholt nur bei Netz- und Serverfehlern, Auftraege immer mit demselben Schluessel."""
        headers = {**self._headers, **({"Idempotency-Key": key} if key else {})}
        data = json.dumps(body).encode("utf-8") if body is not None else None
        for attempt in range(1, _TRIES + 1):
            try:
                raw = await asyncio.to_thread(
                    _http, f"{API}/{path}", method="POST" if body is not None else "GET", headers=headers, data=data, timeout=30)
                answer = json.loads(raw)
                if not isinstance(answer, dict):
                    raise ValueError("keine JSON-Antwort")
                return answer
            except urllib.error.HTTPError as exc:
                if exc.code < 500:
                    raise HiggsfieldError(
                        "HIGGSFIELD_REJECTED", _HTTP_HINTS.get(exc.code, f"Higgsfield lehnt die Anfrage ab (HTTP {exc.code})."),
                        exc.code) from exc
                problem: Exception = exc
            except (OSError, ValueError) as exc:
                problem = exc
            if attempt < _TRIES:
                await asyncio.sleep(2 * attempt)
        raise HiggsfieldError("HIGGSFIELD_UNREACHABLE", f"Higgsfield antwortet nicht richtig: {problem}") from problem


def _order(inputs: Mapping[str, Any]) -> Dict[str, Any]:
    prompt = str(inputs.get("prompt") or "").strip()
    aspect, resolution = str(inputs.get("aspect_ratio") or "9:16"), str(inputs.get("resolution") or "480p")
    try:
        duration = int(str(inputs.get("duration_sec") or 5))
    except ValueError:
        duration = 0
    if not prompt:
        raise HiggsfieldError("INPUT_INVALID", "Bitte beschreiben, was das Video zeigen soll.")
    if not 3 <= duration <= 45:
        raise HiggsfieldError("INPUT_INVALID", "Die Länge muss zwischen 3 und 45 Sekunden liegen.")
    if aspect not in FORMATS:
        raise HiggsfieldError("INPUT_INVALID", f"Unbekanntes Format. Möglich sind {', '.join(FORMATS)}.")
    if resolution not in RESOLUTIONS:
        raise HiggsfieldError("INPUT_INVALID", f"Unbekannte Auflösung. Möglich sind {' und '.join(RESOLUTIONS)}.")
    return {"prompt": prompt, "duration": duration, "aspect_ratio": aspect, "resolution": resolution}


def _checked_id(raw: Any) -> str:
    value = str(raw or "").strip()
    if not _REQUEST_ID_RE.fullmatch(value):
        raise HiggsfieldError("INPUT_INVALID", "Die Auftragsnummer von Higgsfield ist ungültig.")
    return value


async def _price_usd(client: _Client, order: Dict[str, Any], cap_eur: float) -> float:
    try:
        usd = float((await client.call(f"estimate/{MODEL_PATH}", order))["usd"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HiggsfieldError("PRICE_UNKNOWN", "Higgsfield nennt keinen Preis. Der Auftrag wurde nicht gesendet.") from exc
    # Auch NaN faellt hier durch: ohne klaren Preis kein Auftrag.
    if not 0 < usd < 10_000:
        raise HiggsfieldError("PRICE_UNKNOWN", "Higgsfield nennt keinen brauchbaren Preis. Der Auftrag wurde nicht gesendet.")
    if usd * USD_TO_EUR_RATE > cap_eur:
        raise HiggsfieldError(
            "TASK_EUR_BUDGET_EXCEEDED",
            f"Das Video würde {usd * USD_TO_EUR_RATE:.2f} € kosten, erlaubt sind {cap_eur:.2f} €. Der Auftrag wurde nicht gesendet.")
    return usd


async def _wait(client: _Client, request_id: str, deadline: float) -> Dict[str, Any]:
    pause = 2.0
    while True:
        answer = await client.call(f"requests/{request_id}/status")
        status = str(answer.get("status") or "").lower()
        if status == "completed":
            return answer
        if status in _FAILED:
            raise HiggsfieldError(f"HIGGSFIELD_{status.upper()}", _FAILED[status])
        if time.monotonic() + pause >= deadline:
            raise HiggsfieldError("HIGGSFIELD_TIMEOUT", "Das Video ist noch nicht fertig.")
        await asyncio.sleep(pause)
        pause = min(10.0, pause * 1.5)


async def _order_video(
    client: _Client, order: Dict[str, Any], usd: float, node: Mapping[str, Any], deadline: float, state: Dict[str, Any],
) -> Dict[str, Any]:
    with paid_call(
        str(node.get("agent_id") or "default"), model="higgsfield/kling-4.5-preview", cost_usd=usd,
        max_output_tokens=0, task_id=str(node.get("kanban_task_id") or ""), source="arcx:higgsfield",
    ) as call:
        # Bis zur klaren Absage gilt der Preis als ausgegeben, auch bei Abbruch oder Netzfehler.
        call.book(0, usd)
        state["cost_usd"] = usd
        try:
            sent = await client.call(MODEL_PATH, order, key=uuid.uuid4().hex)
            state["request_id"] = _checked_id(sent.get("request_id"))
            return await _wait(client, state["request_id"], deadline)
        except HiggsfieldError as exc:
            refused = "request_id" not in state and exc.status
            if refused or exc.code in {f"HIGGSFIELD_{status.upper()}" for status in _FAILED}:
                call.book(0, 0.0)
                state["cost_usd"] = 0.0
            raise


async def _save(answer: Mapping[str, Any], request_id: str, artifact_dir: str) -> str:
    url = str((answer.get("video") or {}).get("url") or "")
    if not url.startswith("https://"):
        raise HiggsfieldError("DOWNLOAD_FAILED", "Higgsfield hat keine Videoadresse geliefert.")
    try:
        # Ohne Schluessel: Die Datei liegt auf einem fremden Speicher.
        data = await asyncio.to_thread(_http, url, timeout=120, max_bytes=_MAX_VIDEO_BYTES)
    except (OSError, ValueError) as exc:
        raise HiggsfieldError("DOWNLOAD_FAILED", f"Das Video konnte nicht geladen werden: {exc}") from exc
    if data[4:8] != b"ftyp":
        raise HiggsfieldError("DOWNLOAD_FAILED", "Die geladene Datei ist kein MP4-Video.")
    target = Path(artifact_dir) / f"higgsfield_{request_id}.mp4"
    await asyncio.to_thread(target.write_bytes, data)
    return str(target)


async def _run(
    inputs: Mapping[str, Any], artifact_dir: str, node: Mapping[str, Any], credentials: Mapping[str, str], state: Dict[str, Any],
) -> str:
    from backend.arcx_harness import cost_cap_eur

    if _strict_privacy():
        raise HiggsfieldError("ZERO_EGRESS_BLOCKED", "Der strenge Datenschutz-Modus ist an. Der Baustein darf nicht ins Internet.")
    client = _Client(credentials)
    # Vor dem Workflow-Runner aufhoeren, damit die Auftragsnummer noch ankommt.
    deadline = time.monotonic() + max(5.0, float(node.get("timeout_sec") or 900) - 150)
    if inputs.get("request_id"):
        request_id = _checked_id(inputs["request_id"])
        state["request_id"] = request_id
        answer = await _wait(client, request_id, deadline)
    else:
        order = _order(inputs)
        usd = await _price_usd(client, order, cost_cap_eur(inputs, node))
        answer = await _order_video(client, order, usd, node, deadline, state)
    return await _save(answer, state["request_id"], artifact_dir)


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str,
    *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    state: Dict[str, Any] = {"cost_usd": 0.0}
    try:
        path = await _run(inputs, artifact_dir, node, credentials, state)
        price = f"{state['cost_usd'] * USD_TO_EUR_RATE:.2f} €"
        return {**state, "content": f"Video fertig, Kosten {price}: {path}", "video_path": path}
    except BudgetStop as exc:
        code, message = exc.error_code, exc.message
    except HiggsfieldError as exc:
        code, message = exc.code, str(exc)
        if state.get("request_id") and code in ("HIGGSFIELD_TIMEOUT", "HIGGSFIELD_UNREACHABLE", "DOWNLOAD_FAILED"):
            message += (f" Auftragsnummer {state['request_id']}: Trage sie im Feld request_id ein, "
                        "dann holt der Baustein das Video ohne neue Kosten. Higgsfield bewahrt es 7 Tage auf.")
    # needs_human: kein automatischer zweiter Versuch, der wieder Geld kostet.
    return {**state, "status": "error", "error_code": code, "error": message, "content": "", "needs_human": True}
