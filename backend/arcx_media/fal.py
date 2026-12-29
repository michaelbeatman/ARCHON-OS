"""ARCX-Baustein "fal": jedes Bild-, Video- oder Tonmodell auf fal.ai. fal nennt vor dem Auftrag den Preis."""
from __future__ import annotations

import json
import re
from typing import Any, Dict, Iterator, List, Mapping, Optional

from backend.arcx_connectors import Api, ConnectorError, Inputs, credential
from backend.arcx_media import Job, JobFailed, Service, download, run_service

_MODEL = re.compile(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9._-]+){1,6}")
_REQUEST = re.compile(r"[A-Za-z0-9-]{8,80}")
_ENDINGS = ("mp4", "mp3", "wav", "png", "jpg", "webp", "svg")
_MAX_FILES = 10


def _api(base: str, credentials: Mapping[str, str]) -> Api:
    return Api("fal", base, {"Authorization": f"Key {credential(credentials, 'FAL_KEY', 'API-Schlüssel von fal.ai')}"})


def _connect(credentials: Mapping[str, str]) -> Api:
    return _api("https://queue.fal.run", credentials)


def _model(job: Job) -> str:
    model = job.need("model", "Name des Modells, wie er oben auf der Modellseite bei fal.ai steht").strip("/")
    if not _MODEL.fullmatch(model) or ".." in model:
        raise ConnectorError("INPUT_INVALID", "Der Name des Modells ist ungültig. Beispiel: fal-ai/flux/dev")
    return model


def _request_path(model: str, request_id: str) -> str:
    """Status und Ergebnis liegen bei fal unter Besitzer und Modell, ohne den Rest des Namens."""
    parts = model.split("/")
    return f"{'/'.join(parts[:3 if parts[0] in ('workflows', 'comfy') else 2])}/requests/{request_id}"


async def _price(job: Job, model: str, body: Dict[str, Any]) -> float:
    pricing = Api("fal", "https://api.fal.ai", job.api.headers)
    answer = await pricing.post_json("v1/models/pricing/estimate", {"items": [{"endpoint_id": model, "input": body}]}, reads=True)
    try:
        if answer["status"] != "complete" or answer["currency"] != "USD":
            raise ValueError("unvollständig")
        # Listenpreis ohne Rabatt: Die Kostengrenze soll nie zu niedrig rechnen.
        return float(answer["cost_subtotal"])
    except (KeyError, TypeError, ValueError) as exc:
        raise ConnectorError("PRICE_UNKNOWN", f"fal nennt für {model} vorab keinen Preis. Der Auftrag wurde nicht gesendet.") from exc


def _links(value: Any) -> Iterator[str]:
    if isinstance(value, dict):
        if isinstance(value.get("url"), str):
            yield value["url"]
        for part in value.values():
            yield from _links(part)
    elif isinstance(value, list):
        for part in value:
            yield from _links(part)


async def _wait(job: Job, path: str) -> Any:
    async def check() -> Optional[bool]:
        state = await job.api.get_json(f"{path}/status")
        if state.get("status") == "COMPLETED":
            if state.get("error"):
                raise JobFailed(f"fal meldet einen Fehler: {str(state['error'])[:300]}", 0.0)
            return True
        return None

    await job.poll(check)
    try:
        return await job.api.get_json(path)
    except ConnectorError as exc:
        # Fehlgeschlagene Auftraege liefert fal hier als Fehler. Sie kosten nichts.
        if exc.status in (400, 422):
            raise JobFailed(str(exc), 0.0) from exc
        raise


async def _collect(job: Job, answer: Any) -> None:
    urls: List[str] = list(dict.fromkeys(u for u in _links(answer) if u.startswith("https://")))[:_MAX_FILES]
    if not urls:
        raise ConnectorError("MEDIA_FAILED", f"Das Modell hat keine Datei geliefert. Antwort: {json.dumps(answer, ensure_ascii=False)[:300]}")
    for url in urls:
        await job.save(await download(url), _ENDINGS)


async def generate(job: Job) -> str:
    model = _model(job)
    body = dict(Inputs({"payload": job.inputs.get("payload")}).payload)
    if job.text("prompt"):
        body["prompt"] = job.text("prompt")
    image = job.image()
    if image:
        body["image_url"] = f"data:{image['mime_type']};base64,{image['data']}"
    if not body:
        raise ConnectorError("INPUT_INVALID", "Bitte eine Beschreibung (prompt) oder Eingaben für das Modell (payload) angeben.")
    usd = await _price(job, model, body)

    async def send() -> Any:
        return await job.api.post_json(model, body)

    async def finish(answer: Any) -> Any:
        request_id = str(answer.get("request_id") or "")
        if not _REQUEST.fullmatch(request_id):
            raise ConnectorError("CONNECTOR_BAD_ANSWER", "fal hat keine Auftragsnummer geliefert. Bitte dort nachsehen.")
        job.request_id = request_id
        return await _wait(job, _request_path(model, request_id))

    await _collect(job, await job.buy(f"fal/{model}", usd, send, finish))
    return f"{model} ist fertig."


async def fetch(job: Job) -> str:
    model, job.request_id = _model(job), job.need("request_id", "Auftragsnummer")
    if not _REQUEST.fullmatch(job.request_id):
        raise ConnectorError("INPUT_INVALID", "Die Auftragsnummer von fal ist ungültig.")
    await _collect(job, await _wait(job, _request_path(model, job.request_id)))
    return "Fertige Dateien abgeholt."


SERVICE = Service(_connect, paid={"generate": generate}, free={"fetch": fetch}, fetch="fetch")


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
