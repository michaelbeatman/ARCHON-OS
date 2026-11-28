"""CEO-Posteingang — Einliefern und Lesen von Briefings.

Nur der CEO konsumiert den Posteingang; `telegram_bot` bleibt reines
Sprachorgan und bekommt Inhalte ausschließlich vom CEO übergeben.
Der Router folgt der Konvention: Viewer dürfen nicht schreiben, alle
Endpunkte verlangen eine verifizierte Admin-Session.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Body, Depends as FastDepend, HTTPException, Request

from archon.routers._rbac import forbid_viewer_writes
from archon.routers._validated_body import PassthroughBody, as_payload
from backend.ceo_inbox import count_messages, list_messages, submit_to_ceo

router = APIRouter(dependencies=[FastDepend(forbid_viewer_writes)], tags=["ceo-inbox"])


def _require_admin(request: Request) -> None:
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


@router.post("/api/ceo-inbox/submit", dependencies=[FastDepend(_require_admin)])
def api_submit_to_ceo(body: PassthroughBody = Body(...)) -> dict:
    payload = as_payload(body)  # type: ignore[assignment]
    try:
        quittung = submit_to_ceo(
            source=str(payload.get("source") or ""),
            priority=str(payload.get("priority") or "P2"),
            payload=dict(payload.get("payload") or {}),
            trace_id=str(payload.get("trace_id") or ""),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "ok", "quittung": quittung}


@router.get("/api/ceo-inbox/messages", dependencies=[FastDepend(_require_admin)])
def api_list_ceo_messages(limit: int = 100, priority: Optional[str] = None) -> dict:
    try:
        return {
            "status": "ok",
            "messages": list_messages(limit=limit, priority=priority),
            "counts": count_messages(),
        }
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
