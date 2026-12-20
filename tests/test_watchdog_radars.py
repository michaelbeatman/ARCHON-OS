"""Tests fuer Watchdog 2.0: YouTube-Trend-Radar & M143 Read-Only Markt-Radar."""

from __future__ import annotations

from backend.market_radar import (
    build_trading_desk_brief,
    compute_indicators,
    delete_watchlist_symbol,
    list_snapshots,
    scan_watchlist,
    upsert_watchlist_symbol,
)
from backend.youtube_radar import (
    add_watched_channel,
    build_content_brief,
    list_trends,
    list_watched_channels,
    parse_yt_initial_data,
    remove_watched_channel,
    scan_and_save_trends,
)


def test_youtube_radar_parse_velocity_and_channels(tmp_path):
    db = tmp_path / "yt.db"
    sample_html = (
        '<script>var ytInitialData = {"contents":{"videoRenderer":'
        '{"videoId":"abc12345678","title":{"runs":[{"text":"KI Agenten 2026"}]},'
        '"longBylineText":{"runs":[{"text":"TechChannel"}]},'
        '"viewCountText":{"simpleText":"12.500 Aufrufe"}}}};</script>'
    )
    parsed = parse_yt_initial_data(sample_html)
    assert len(parsed) == 1
    assert parsed[0]["video_id"] == "abc12345678"
    assert parsed[0]["views"] == 12500

    # Tag 1 Snapshot
    scan_and_save_trends(region="DE", videos=parsed, snapshot_date="2026-12-19", db_path=db)
    # Tag 2 Snapshot mit mehr Views -> Velocity-Delta = +7500, is_new = False
    day2 = [dict(parsed[0], views=20000)]
    scan_and_save_trends(region="DE", videos=day2, snapshot_date="2026-12-20", db_path=db)

    res = list_trends(region="DE", snapshot_date="2026-12-20", db_path=db)
    assert res["count"] == 1
    assert res["items"][0]["views_delta"] == 7500
    assert res["items"][0]["is_new"] is False

    brief = build_content_brief(res["items"][0])
    assert "KI Agenten 2026" in brief and "Shorts/Reels-Hooks" in brief

    add_watched_channel("UC12345", "AI Daily", db_path=db)
    assert len(list_watched_channels(db_path=db)) == 1
    assert remove_watched_channel("UC12345", db_path=db) is True


def test_m143_market_radar_indicators_snapshots_and_desk_brief(tmp_path):
    db = tmp_path / "market.db"
    # Steigende Schlusskurse -> bullish / hoher RSI
    closes = [100.0 + i * 1.2 for i in range(30)]
    ind = compute_indicators(closes)
    assert ind["sma20"] is not None
    assert ind["rsi14"] is not None and ind["rsi14"] >= 70
    assert ind["signal"] == "overbought"

    upsert_watchlist_symbol(symbol="NVDA", name="NVIDIA Corp", asset_class="equity", provider="yahoo", alert_above=150.0, db_path=db)
    scan_watchlist(
        injected_snapshots=[
            {
                "symbol": "NVDA",
                "price": 155.5,
                "currency": "USD",
                "change_pct": 2.4,
                "sma20": 148.0,
                "sma50": 140.0,
                "rsi14": 62.5,
                "signal": "bullish",
                "source": "Yahoo Finance (Read-Only)",
                "source_url": "https://query1.finance.yahoo.com/v8/finance/chart/NVDA",
                "fetched_at": "2026-12-20T22:00:00+00:00",
            }
        ],
        db_path=db,
    )
    snaps = list_snapshots(db_path=db)
    assert len(snaps) == 1
    assert snaps[0]["alert_hit"] == "above"
    assert snaps[0]["signal"] == "bullish"

    brief = build_trading_desk_brief(snaps[0])
    assert "MARKET_RADAR_VERIFIED" in brief
    assert "Yahoo Finance (Read-Only)" in brief
    assert "Paper-Only" in brief

    assert delete_watchlist_symbol("NVDA", db_path=db) is True
    assert list_snapshots(db_path=db) == []
