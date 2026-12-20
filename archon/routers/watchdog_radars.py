"""archon/routers/watchdog_radars.py — Watchdog 2.0 API (YouTube-Radar & M143 Read-Only Markt-Radar)."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from archon.routers._rbac import forbid_viewer_writes
from backend.market_radar import (
    build_trading_desk_brief,
    delete_watchlist_symbol,
    list_snapshots,
    list_watchlist,
    scan_watchlist,
    upsert_watchlist_symbol,
)
from backend.youtube_radar import (
    add_watched_channel,
    build_content_brief,
    list_trends,
    list_watched_channels,
    remove_watched_channel,
    scan_and_save_trends,
)

router = APIRouter(dependencies=[Depends(forbid_viewer_writes)], tags=["watchdog-radars"])


# ---------------------------------------------------------------------------
# Phase 1: YouTube-Trend-Radar
# ---------------------------------------------------------------------------


class YouTubeScanBody(BaseModel):
    region: str = Field("DE", min_length=2, max_length=4)
    include_watched_channels: bool = True


class WatchedChannelBody(BaseModel):
    channel_id: str = Field(..., min_length=2, max_length=80)
    name: str = Field(..., min_length=1, max_length=120)
    category: str = Field("AI & Tech", max_length=60)


class YouTubeBriefBody(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    channel: str = Field("", max_length=120)
    category: str = Field("Trending", max_length=60)
    url: str = Field("", max_length=300)
    views: int = 0
    views_delta: int = 0


@router.get("/api/v1/watchdog/youtube/trends")
def api_yt_list_trends(region: str = "DE", date: Optional[str] = None, limit: int = 40):
    return list_trends(region=region, snapshot_date=date, limit=limit)


@router.post("/api/v1/watchdog/youtube/scan")
def api_yt_scan(body: YouTubeScanBody):
    try:
        res = scan_and_save_trends(
            region=body.region,
            include_watched_channels=body.include_watched_channels,
        )
        return res
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"YouTube-Scan fehlgeschlagen: {type(exc).__name__}")


@router.get("/api/v1/watchdog/youtube/channels")
def api_yt_list_channels():
    items = list_watched_channels()
    return {"channels": items, "count": len(items)}


@router.post("/api/v1/watchdog/youtube/channels")
def api_yt_add_channel(body: WatchedChannelBody):
    try:
        ch = add_watched_channel(body.channel_id, body.name, category=body.category)
        return {"ok": True, "channel": ch}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/api/v1/watchdog/youtube/channels/{channel_id}")
def api_yt_delete_channel(channel_id: str):
    if not remove_watched_channel(channel_id):
        raise HTTPException(status_code=404, detail="Kanal nicht gefunden")
    return {"ok": True, "deleted": channel_id}


@router.post("/api/v1/watchdog/youtube/brief")
def api_yt_content_brief(body: YouTubeBriefBody):
    brief = build_content_brief(body.model_dump())
    return {"ok": True, "brief": brief}


# ---------------------------------------------------------------------------
# Phase 2: M143 Markt-Radar (strikt Read-Only, 0 Order-Endpunkte)
# ---------------------------------------------------------------------------


class WatchlistSymbolBody(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    name: str = Field("", max_length=120)
    asset_class: str = Field("equity", max_length=24)
    provider: str = Field("yahoo", max_length=24)
    alert_above: Optional[float] = None
    alert_below: Optional[float] = None


class MarketDeskBriefBody(BaseModel):
    snapshot: Dict[str, Any]


@router.get("/api/v1/watchdog/market/watchlist")
def api_market_watchlist():
    items = list_watchlist()
    return {"watchlist": items, "count": len(items), "read_only": True}


@router.post("/api/v1/watchdog/market/watchlist")
def api_market_upsert(body: WatchlistSymbolBody):
    try:
        entry = upsert_watchlist_symbol(
            symbol=body.symbol,
            name=body.name,
            asset_class=body.asset_class,
            provider=body.provider,
            alert_above=body.alert_above,
            alert_below=body.alert_below,
        )
        return {"ok": True, "entry": entry, "read_only": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/api/v1/watchdog/market/watchlist/{symbol}")
def api_market_delete(symbol: str):
    if not delete_watchlist_symbol(symbol):
        raise HTTPException(status_code=404, detail="Symbol nicht gefunden")
    return {"ok": True, "deleted": symbol.upper()}


@router.get("/api/v1/watchdog/market/snapshots")
def api_market_snapshots():
    items = list_snapshots()
    return {"snapshots": items, "count": len(items), "read_only": True}


@router.post("/api/v1/watchdog/market/scan")
def api_market_scan():
    return scan_watchlist()


@router.post("/api/v1/watchdog/market/desk-brief")
def api_market_desk_brief(body: MarketDeskBriefBody):
    brief = build_trading_desk_brief(body.snapshot)
    return {"ok": True, "brief": brief, "data_source": "market_radar_verified", "read_only": True}
