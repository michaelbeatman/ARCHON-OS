"""Gemeinsamer Rahmen fuer ARCX-Bausteine zu Kreativ-Diensten (ElevenLabs, Google, Runway, fal, Figma, Pexels).

Bezahlte Auftraege laufen immer gleich ab: Preis bestimmen, mit Kostengrenze und Budget vergleichen, genau einmal
senden, warten, Datei pruefen und ablegen. Bis zu einer klaren Absage gilt der Preis als ausgegeben.
"""
from __future__ import annotations

import asyncio
import base64
import time
import urllib.error
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Mapping, Optional, Sequence, TypeVar

from backend.arcx_connectors import Api, ConnectorError, Inputs, _strict_privacy, number
from backend.budget_guard import BudgetStop, paid_call
from backend.daily_budget import USD_TO_EUR_RATE

T = TypeVar("T")
_MAX_FILE = 400 * 1024 * 1024
_MAX_IMAGE = 5 * 1024 * 1024
_IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}
_KEYS = {"mp4": "video_path", "mp3": "audio_path", "wav": "audio_path"}
_LATER = ("MEDIA_TIMEOUT", "CONNECTOR_UNREACHABLE", "DOWNLOAD_FAILED")


class JobFailed(ConnectorError):
    """Der Anbieter hat den Auftrag beendet. ``cost_usd`` ist, was er dafuer berechnet."""

    def __init__(self, message: str, cost_usd: float) -> None:
        super().__init__("MEDIA_FAILED", message)
        self.cost_usd = cost_usd


def kind(data: bytes) -> str:
    """Dateiendung nach dem Inhalt. Eine Fehlerseite wird so nie als Bild oder Video abgelegt."""
    if data[4:8] == b"ftyp":
        return "mp4"
    if data[:4] == b"RIFF" and data[8:12] in (b"WAVE", b"WEBP"):
        return "wav" if data[8:12] == b"WAVE" else "webp"
    if data[:3] == b"ID3" or (len(data) > 1 and data[0] == 0xFF and data[1] & 0xE6 == 0xE2):
        return "mp3"
    for start, name in ((b"\x89PNG", "png"), (b"\xff\xd8\xff", "jpg"), (b"%PDF", "pdf")):
        if data.startswith(start):
            return name
    return "svg" if b"<svg" in data[:1000] else ""


def _http(url: str, **options: Any) -> bytes:
    from utils.safe_http import safe_http_request

    return safe_http_request(url, public_only=True, **options)[2]


async def download(url: Any) -> bytes:
    """Laedt eine fertige Datei, immer ohne Zugangsschluessel: Sie liegt auf einem fremden Speicher."""
    if not isinstance(url, str) or not url.startswith("https://"):
        raise ConnectorError("DOWNLOAD_FAILED", "Der Anbieter hat keine Adresse für die Datei geliefert.")
    try:
        return await asyncio.to_thread(_http, url, timeout=120, max_bytes=_MAX_FILE)
    except urllib.error.HTTPError as exc:
        raise ConnectorError("DOWNLOAD_FAILED", f"Die Datei konnte nicht geladen werden (HTTP {exc.code}).") from exc
    except (OSError, ValueError) as exc:
        raise ConnectorError("DOWNLOAD_FAILED", f"Die Datei konnte nicht geladen werden: {exc}") from exc


@dataclass
class Job:
    """Ein Lauf eines Bausteins mit Eingaben, Ablageordner und Kosten."""

    api: Api
    inputs: Mapping[str, Any]
    folder: Path
    node: Mapping[str, Any]
    deadline: float
    cost_usd: float = 0.0
    # Setzt ein Baustein, wenn der Anbieter nach dem Auftrag den genauen Preis nennt.
    final_usd: Optional[float] = None
    request_id: str = ""
    files: List[str] = field(default_factory=list)

    def text(self, key: str, default: str = "") -> str:
        return str(self.inputs.get(key) or "").strip() or default

    def need(self, key: str, what: str) -> str:
        value = self.text(key)
        if not value:
            raise ConnectorError("INPUT_INVALID", f"Bitte angeben: {what} ({key}).")
        return value

    def pick(self, key: str, options: Sequence[str]) -> str:
        """Auswahl. Die erste Moeglichkeit gilt ohne Angabe."""
        value = self.text(key, options[0])
        if value not in options:
            raise ConnectorError("INPUT_INVALID", f"„{value}“ ist bei {key} nicht möglich. Erlaubt sind {', '.join(options)}.")
        return value

    def between(self, key: str, low: float, high: float, default: float) -> float:
        value = number(self.text(key, str(default)), key)
        if not low <= value <= high:
            raise ConnectorError("INPUT_INVALID", f"{key} muss zwischen {low:g} und {high:g} liegen.")
        return value

    def seconds(self, low: int, high: int, default: int) -> int:
        value = self.between("duration_sec", low, high, default)
        if value != int(value):
            raise ConnectorError("INPUT_INVALID", "duration_sec muss eine ganze Zahl sein.")
        return int(value)

    def image(self) -> Optional[Dict[str, str]]:
        """Startbild aus dem Arbeitsordner als Typ und Base64-Text."""
        if not self.text("file_path"):
            return None
        path = Inputs({"file_path": self.text("file_path")}).file()
        data = path.read_bytes() if path.stat().st_size <= _MAX_IMAGE else b""
        if kind(data) not in _IMAGE_TYPES:
            raise ConnectorError("INPUT_INVALID", "Das Bild muss PNG, JPG oder WebP sein und darf höchstens 5 MB haben.")
        return {"mime_type": _IMAGE_TYPES[kind(data)], "data": base64.b64encode(data).decode("ascii")}

    async def buy(self, model: str, usd: float, send: Callable[[], Awaitable[T]], finish: Callable[[T], Awaitable[T]]) -> T:
        """Bezahlter Auftrag. ``send`` geht genau einmal raus, ``finish`` wartet auf das Ergebnis."""
        from backend.arcx_harness import cost_cap_eur

        # Auch NaN faellt hier durch: ohne klaren Preis kein Auftrag.
        if not 0 < usd < 10_000:
            raise ConnectorError("PRICE_UNKNOWN", f"{self.api.name} nennt keinen brauchbaren Preis. Der Auftrag wurde nicht gesendet.")
        cap = cost_cap_eur(self.inputs, self.node)
        if usd * USD_TO_EUR_RATE > cap:
            raise ConnectorError(
                "TASK_EUR_BUDGET_EXCEEDED",
                f"Das würde etwa {usd * USD_TO_EUR_RATE:.2f} € kosten, erlaubt sind {cap:.2f} €. Der Auftrag wurde nicht gesendet.")
        with paid_call(
            str(self.node.get("agent_id") or "default"), model=model, cost_usd=usd, max_output_tokens=0,
            task_id=str(self.node.get("kanban_task_id") or ""), source=f"arcx:{model.split('/')[0]}",
        ) as call:
            def book(cost: float) -> None:
                call.book(0, cost)
                self.cost_usd = cost

            book(usd)
            try:
                sent = await send()
            except ConnectorError as exc:
                if 400 <= exc.status < 500:
                    book(0.0)
                raise
            try:
                done = await finish(sent)
                if self.final_usd is not None:
                    book(self.final_usd)
                return done
            except JobFailed as exc:
                book(exc.cost_usd)
                raise

    async def poll(self, check: Callable[[], Awaitable[Optional[T]]]) -> T:
        """Fragt nach, bis ``check`` ein Ergebnis liefert oder die Zeitgrenze des Schritts naht."""
        pause = 3.0
        while True:
            done = await check()
            if done is not None:
                return done
            if time.monotonic() + pause >= self.deadline:
                raise ConnectorError("MEDIA_TIMEOUT", f"{self.api.name} ist noch nicht fertig.")
            await asyncio.sleep(pause)
            pause = min(10.0, pause * 1.5)

    async def save(self, data: bytes, allowed: Sequence[str]) -> str:
        ending = kind(data)
        if ending not in allowed:
            raise ConnectorError("DOWNLOAD_FAILED", f"{self.api.name} hat keine brauchbare Datei geliefert (erwartet: {', '.join(allowed)}).")
        target = self.folder / f"{uuid.uuid4().hex[:12]}.{ending}"
        await asyncio.to_thread(target.write_bytes, data)
        self.files.append(str(target))
        return str(target)

    def result(self) -> Dict[str, Any]:
        found: Dict[str, Any] = {"cost_usd": self.cost_usd, "request_id": self.request_id}
        for path in self.files:
            found.setdefault("file_path", path)
            found.setdefault(_KEYS.get(path.rsplit(".", 1)[-1], "image_path"), path)
        return {**found, "files": list(self.files)}


Action = Callable[[Job], Awaitable[str]]


@dataclass(frozen=True)
class Service:
    """Ein Dienst. ``paid`` braucht die Freigabe des Menschen, ``free`` liest oder holt nur ab."""

    connect: Callable[[Mapping[str, str]], Api]
    paid: Mapping[str, Action]
    free: Mapping[str, Action]
    # Aktion, die ein schon bezahltes Ergebnis ueber request_id abholt.
    fetch: str = ""


async def _start(service: Service, job: Job) -> str:
    actions = {**service.paid, **service.free}
    name = job.text("action")
    if name not in actions:
        raise ConnectorError("INPUT_INVALID", f"Unbekannte Aktion „{name}“. Möglich sind: {', '.join(actions)}.")
    if _strict_privacy():
        raise ConnectorError("ZERO_EGRESS_BLOCKED", "Der strenge Datenschutz-Modus ist an. Der Baustein darf nicht ins Internet.")
    if name in service.paid and job.node.get("hitl_approved") is not True:
        raise ConnectorError("HITL_APPROVAL_REQUIRED", f"„{name}“ kostet Geld bei {job.api.name} und braucht deine Freigabe.")
    if job.text("dry_run").lower() in ("true", "1", "ja"):
        return f"Probelauf: Es wurde nichts an {job.api.name} gesendet. Zugangsdaten sind eingetragen."
    summary = await actions[name](job)
    price = f" Kosten etwa {job.cost_usd * USD_TO_EUR_RATE:.2f} €." if job.cost_usd else ""
    return "\n".join([summary + price, *job.files])


async def run_service(
    service: Service, inputs: Mapping[str, Any], artifact_dir: str, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    job: Optional[Job] = None
    try:
        # Vor dem Workflow-Runner aufhoeren, damit die Auftragsnummer noch ankommt.
        deadline = time.monotonic() + max(5.0, float(node.get("timeout_sec") or 900) - 150)
        job = Job(service.connect(credentials), inputs, Path(artifact_dir), node, deadline)
        return {"status": "ok", "content": await _start(service, job), **job.result()}
    except BudgetStop as exc:
        code, message = exc.error_code, exc.message
    except ConnectorError as exc:
        code, message = exc.code, str(exc)
        if service.fetch and job and job.request_id and code in _LATER:
            message += (f" Auftragsnummer {job.request_id}: Trage sie bei request_id ein und wähle die Aktion „{service.fetch}“, "
                        "dann holt der Baustein das Ergebnis ohne neue Kosten.")
    # needs_human: kein automatischer zweiter Versuch, der wieder Geld kostet.
    return {**(job.result() if job else {}), "status": "error", "error_code": code, "error": message, "content": "", "needs_human": True}
