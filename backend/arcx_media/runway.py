"""ARCX-Baustein "runway": Videos aus Text oder Bild ueber Runways offizielle API. Den Preis nennt Runway selbst."""
from __future__ import annotations

from typing import Any, Dict, List, Mapping, Optional

from backend.arcx_connectors import Api, ConnectorError, Inputs, credential
from backend.arcx_media import Job, JobFailed, Service, download, run_service

_USD_PER_CREDIT = 0.01
_MODELS = ("gen4.5", "gen4_turbo")
_RATIOS = {"16:9": "1280:720", "9:16": "720:1280", "1:1": "960:960", "4:3": "1104:832", "3:4": "832:1104", "21:9": "1584:672"}
_ENDINGS = ("mp4", "png", "jpg", "webp")


def _connect(credentials: Mapping[str, str]) -> Api:
    key = credential(credentials, "RUNWAYML_API_SECRET", "API-Schlüssel von Runway")
    return Api("Runway", "https://api.dev.runwayml.com", {"Authorization": f"Bearer {key}", "X-Runway-Version": "2024-11-06"})


async def _credits_per_second(job: Job, path: str, model: str) -> float:
    query = {"endpoint": f"/{path}", "model": model, "includePrice": "true"}
    catalog = await job.api.get_json("v1/model_catalog", query)
    entries = [e for m in catalog.get("models") or [] for e in m.get("entries") or []] + (catalog.get("ungroupedEntries") or [])
    for entry in entries:
        if entry.get("requestName") != model or entry.get("path") != f"/{path}":
            continue
        if entry.get("state") != "available":
            raise ConnectorError("MODEL_MISSING", f"Runway gibt {model} für dein Konto nicht frei. {entry.get('reason') or ''}".strip())
        price = entry.get("price") or {}
        if price.get("unit") == "credits_per_second" and float(price.get("unitsPerCharge") or 1) == 1:
            return max(float(price.get("credits") or 0), float(price.get("maximumCredits") or 0))
    raise ConnectorError("PRICE_UNKNOWN", f"Runway nennt keinen Preis für {model}. Der Auftrag wurde nicht gesendet.")


async def _wait(job: Job) -> List[str]:
    async def check() -> Optional[List[str]]:
        task = await job.api.get_json(f"v1/tasks/{job.request_id}")
        if task.get("status") == "SUCCEEDED":
            return list(task.get("output") or [])
        if task.get("status") in ("FAILED", "CANCELLED"):
            credits = (task.get("cost") or {}).get("credits")
            cost = job.cost_usd if credits is None else float(credits) * _USD_PER_CREDIT
            raise JobFailed(f"Runway konnte das Video nicht erzeugen: {task.get('failure') or 'abgebrochen'}", cost)
        return None

    return await job.poll(check)


async def _collect(job: Job, urls: List[str]) -> None:
    if not urls:
        raise ConnectorError("DOWNLOAD_FAILED", "Runway hat keine Datei geliefert.")
    for url in urls:
        await job.save(await download(url), _ENDINGS)


async def video(job: Job) -> str:
    image, model = job.image(), job.pick("model", _MODELS)
    if not image and model != "gen4.5":
        raise ConnectorError("INPUT_INVALID", f"{model} braucht ein Startbild (file_path).")
    path = "v1/image_to_video" if image else "v1/text_to_video"
    ratio = job.pick("aspect_ratio", tuple(_RATIOS) if image else ("16:9", "9:16"))
    prompt = job.need("prompt", "Beschreibung")
    if len(prompt.encode("utf-16-le")) > 2000:
        raise ConnectorError("INPUT_INVALID", "Runway nimmt höchstens 1.000 Zeichen Beschreibung.")
    seconds = job.seconds(2, 10, 5)
    body: Dict[str, Any] = {"model": model, "promptText": prompt, "ratio": _RATIOS[ratio], "duration": seconds}
    if image:
        body["promptImage"] = f"data:{image['mime_type']};base64,{image['data']}"
    usd = await _credits_per_second(job, path, model) * seconds * _USD_PER_CREDIT

    async def send() -> Any:
        return await job.api.post_json(path, body)

    async def finish(answer: Any) -> Any:
        job.request_id = Inputs({}).uuid(answer.get("id"))
        return await _wait(job)

    await _collect(job, await job.buy(f"runway/{model}", usd, send, finish))
    return "Video fertig."


async def fetch(job: Job) -> str:
    job.request_id = Inputs({}).uuid(job.need("request_id", "Auftragsnummer"))
    await _collect(job, await _wait(job))
    return "Fertiges Video abgeholt."


SERVICE = Service(_connect, paid={"video": video}, free={"fetch": fetch}, fetch="fetch")


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
