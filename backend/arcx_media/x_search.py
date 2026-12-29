"""ARCX-Baustein "x-search": Beitraege der letzten sieben Tage auf X suchen, ueber die offizielle Schnittstelle.

Preis: 0,005 $ je gelesenem Beitrag, https://docs.x.com/x-api/getting-started/pricing (Stand 29.12.2026).
Der Name des Verfassers wird nicht abgefragt, weil X dafuer extra 0,01 $ je Person berechnet.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Mapping

from backend.arcx_connectors import Api, ConnectorError, credential
from backend.arcx_media import Job, JobFailed, Service, run_service

_USD_PER_POST = 0.005


def _connect(credentials: Mapping[str, str]) -> Api:
    return Api("X", "https://api.x.com", {"Authorization": f"Bearer {credential(credentials, 'X_BEARER_TOKEN', 'Bearer Token von X')}"})


async def search(job: Job) -> str:
    query, count = job.need("query", "Suchbegriff"), int(job.between("count", 10, 100, 10))
    order = job.pick("sort", ("relevancy", "recency"))
    if len(query) > 512:
        raise ConnectorError("INPUT_INVALID", "Der Suchbegriff darf höchstens 512 Zeichen haben.")

    async def send() -> Any:
        return await job.api.get_json("2/tweets/search/recent", {
            "query": query, "max_results": count, "sort_order": order, "tweet.fields": "created_at,public_metrics"}, once=True)

    async def finish(answer: Any) -> Any:
        if not answer.get("data"):
            raise JobFailed("Auf X gab es dazu in den letzten sieben Tagen nichts.", 0.0)
        job.final_usd = len(answer["data"]) * _USD_PER_POST
        return answer["data"]

    posts = await job.buy("x/recent-search", count * _USD_PER_POST, send, finish)
    lines = []
    for post in posts:
        text = re.sub(r"\s+", " ", str(post.get("text") or "")).strip()
        likes = (post.get("public_metrics") or {}).get("like_count", 0)
        lines.append(f"- {str(post.get('created_at') or '')[:10]}, {likes} Likes: {text} https://x.com/i/status/{post.get('id')}")
    return "\n".join([f"{len(lines)} Beiträge gefunden.", *lines])


SERVICE = Service(_connect, paid={"search": search}, free={})


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_service(SERVICE, inputs, artifact_dir, node, credentials)
