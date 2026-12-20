"""archon/routers/channels.py — M133 Multi-Kanal-Adapter-API (Slack, Discord, Matrix, Signal, Webhook)."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from archon.routers._rbac import forbid_viewer_writes
from backend.channel_adapters import (
    SUPPORTED_ADAPTERS,
    delete_channel,
    list_channel_messages,
    list_channels,
    receive_channel_message,
    send_channel_message,
    upsert_channel,
)

router = APIRouter(dependencies=[Depends(forbid_viewer_writes)], tags=["channels"])


class UpsertChannelBody(BaseModel):
    channel_id: str = Field(..., min_length=1, max_length=64)
    adapter_type: str = Field(..., min_length=1, max_length=32)
    name: str = Field(..., min_length=1, max_length=120)
    endpoint_url: str = Field("", max_length=500)
    enabled: bool = True
    require_hitl: bool = False
    extra: Dict[str, Any] = Field(default_factory=dict)


class SendChannelMessageBody(BaseModel):
    text: str = Field(..., min_length=1, max_length=8000)
    sender: str = Field("Archon OS", max_length=120)
    metadata: Dict[str, Any] = Field(default_factory=dict)
    dry_run: bool = False


class InboundChannelMessageBody(BaseModel):
    sender: str = Field("external", max_length=120)
    text: str = Field(..., min_length=1, max_length=8000)
    metadata: Dict[str, Any] = Field(default_factory=dict)


@router.get("/api/channels")
def api_list_channels():
    items = list_channels()
    return {"channels": items, "supported_adapters": SUPPORTED_ADAPTERS, "count": len(items)}


@router.post("/api/channels")
def api_upsert_channel(body: UpsertChannelBody):
    try:
        ch = upsert_channel(
            channel_id=body.channel_id,
            adapter_type=body.adapter_type,
            name=body.name,
            endpoint_url=body.endpoint_url,
            enabled=body.enabled,
            require_hitl=body.require_hitl,
            extra=body.extra,
        )
        return {"ok": True, "channel": ch}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/api/channels/{channel_id}")
def api_delete_channel(channel_id: str):
    if not delete_channel(channel_id):
        raise HTTPException(status_code=404, detail="Kanal nicht gefunden")
    return {"ok": True, "deleted": channel_id}


@router.post("/api/channels/{channel_id}/send")
def api_send_channel(channel_id: str, body: SendChannelMessageBody):
    try:
        res = send_channel_message(
            channel_id,
            text=body.text,
            sender=body.sender,
            metadata=body.metadata,
            dry_run=body.dry_run,
        )
        return {"ok": True, "delivery": res}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/channels/{channel_id}/inbound")
def api_inbound_channel(channel_id: str, body: InboundChannelMessageBody):
    try:
        msg = receive_channel_message(channel_id, sender=body.sender, text=body.text, metadata=body.metadata)
        return {"ok": True, "message": msg}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/api/channels/messages")
def api_list_channel_messages(channel_id: Optional[str] = None, limit: int = 50):
    items = list_channel_messages(channel_id=channel_id, limit=limit)
    return {"messages": items, "count": len(items)}
