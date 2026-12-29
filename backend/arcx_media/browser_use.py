"""ARCX-Baustein "browser-use": ein Agent bedient einen Browser in der Cloud von Browser Use und liefert das Ergebnis als Text.

Jeder Auftrag bekommt eine feste Kostengrenze mit (``maxCostUsd``), ohne sie gelten beim Anbieter 25 $.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Mapping, Optional

from backend.arcx_connectors import Api, ConnectorError, credential, number
from backend.arcx_media import Job, JobFailed, Service, run_service

_ID = re.compile(r"[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")
_DONE = ("completed", "failed", "cancelled")


def _connect(credentials: Mapping[str, str]) -> Api:
    key = credential(credentials, "BROWSER_USE_API_KEY", "API-Schlüssel von Browser Use")
    return Api("Browser Use", "https://api.browser-use.com/api/v4", {"X-Browser-Use-API-Key": key}, timeout=60)


def _cost(run: Mapping[str, Any]) -> float:
    return max(0.0, number(run.get("totalCostUsd") or 0, "totalCostUsd"))


def _text(run: Mapping[str, Any]) -> str:
    text = str(run.get("result") or "").strip()
    if run.get("status") != "completed" or not text:
        raise JobFailed(f"Der Browser-Agent hat kein Ergebnis geliefert (Status {run.get('status')}). {str(run.get('error') or '')[:300]}".strip(), _cost(run))
    return text


async def browse(job: Job) -> str:
    task, limit = job.need("task", "Auftrag"), job.between("limit_usd", 0.02, 5, 0.25)
    body = {"task": task, "maxCostUsd": limit, "agentmail": False, "browserSettings": {"proxyCountryCode": "de", "record": False}}

    async def send() -> Any:
        return await job.api.post_json("runs", body)

    async def finish(run: Any) -> Any:
        job.request_id = _run_id(str(run.get("id") or ""))

        async def ready() -> Optional[bool]:
            return True if (await job.api.get_json(f"runs/{job.request_id}/status")).get("status") in _DONE else None

        await job.poll(ready)
        answer = await job.api.get_json(f"runs/{job.request_id}")
        result = {"text": _text(answer)}
        job.final_usd = _cost(answer)
        return result

    return str((await job.buy("browser-use/run", limit, send, finish))["text"])


def _run_id(raw: str) -> str:
    if not _ID.fullmatch(raw):
        raise ConnectorError("INPUT_INVALID", "Browser Use hat keine gültige Auftragsnummer geliefert oder sie ist falsch eingetragen.")
    return raw


async def fetch(job: Job) -> str:
    job.request_id = _run_id(job.need("request_id", "Auftragsnummer"))
    return _text(await job.api.get_json(f"runs/{job.request_id}"))


SERVICE = Service(_connect, paid={"browse": browse}, free={"fetch": fetch}, fetch="fetch")


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
