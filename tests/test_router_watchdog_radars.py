"""Router-Tests: archon/routers/watchdog_radars.py (Watchdog 2.0: YouTube & Markt).

Deckt alle 19 Endpunkte unter /api/v1/watchdog/* ab: Happy-Path mit gefakten
Backend-Funktionen, 400/404/409/422/502-Fehlerpfade und den Rollenzaun
(Viewer-Write-Verbot, Admin-Gate fuer die settings-Routen, Approver-Gate fuer
short-video).

Ergaenzt tests/test_watchdog_radars.py: die bestehende Datei prueft nur die
Backend-Radare (backend.youtube_radar, backend.market_radar), nicht diesen Router.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, Dict, List, Optional, Tuple

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from archon.routers import _rbac, needs_me
from archon.routers import auth as auth_router
from archon.routers import watchdog_radars as wd
from backend.youtube_api import YouTubeApiError
from backend.youtube_ideas import IdeaError

ADMIN: Dict[str, Any] = {
    "id": "usr_test_admin",
    "username": "test-admin",
    "role": "admin",
    "permissions": ["*"],
    "is_service": False,
    "auth_enabled": True,
}
OPERATOR: Dict[str, Any] = {
    "id": "usr_test_operator",
    "username": "test-operator",
    "role": "operator",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}
VIEWER: Dict[str, Any] = {
    "id": "usr_test_viewer",
    "username": "test-viewer",
    "role": "viewer",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}
ANONYMOUS: Dict[str, Any] = {
    "id": "usr_test_anon",
    "username": "",
    "role": "anonymous",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}
ROLELESS: Dict[str, Any] = {
    "id": "usr_test_roleless",
    "username": "ohne-rolle",
    "role": "",
    "permissions": [],
    "is_service": False,
    "auth_enabled": True,
}


class Recorder:
    """Aufruf-Rekorder mit konfigurierbarem Ergebnis oder Fehler."""

    def __init__(self, result: Any = None) -> None:
        self.result = result
        self.error: Optional[Exception] = None
        self.calls: List[Tuple[Tuple[Any, ...], Dict[str, Any]]] = []

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        self.calls.append((args, kwargs))
        if self.error is not None:
            raise self.error
        return self.result


@pytest.fixture
def backend(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    rec = SimpleNamespace(
        list_trends=Recorder({"date": "2026-12-30", "items": [{"video_id": "vid-1"}]}),
        scan_and_save_trends=Recorder({"scanned": 3, "saved": 3}),
        yt_get_settings=Recorder({"auto_scan": True}),
        yt_set_auto_scan=Recorder({"auto_scan": False}),
        search_videos=Recorder([{"video_id": "vid-1", "title": "Video"}]),
        create_ideas=Recorder([{"title": "Idee 1"}]),
        start_short_video=Recorder("run-42"),
        list_watched_channels=Recorder([{"channel_id": "UC12345", "name": "Kanal"}]),
        add_watched_channel=Recorder({"channel_id": "UC12345", "name": "Kanal"}),
        remove_watched_channel=Recorder(True),
        build_content_brief=Recorder({"brief": "Kurzfassung"}),
        market_get_settings=Recorder({"auto_scan": False}),
        market_set_auto_scan=Recorder({"auto_scan": True}),
        list_watchlist=Recorder([{"symbol": "AAPL"}]),
        upsert_watchlist_symbol=Recorder({"symbol": "AAPL", "name": "Apple"}),
        delete_watchlist_symbol=Recorder(True),
        list_snapshots=Recorder([{"symbol": "AAPL", "price": 1.0}]),
        scan_watchlist=Recorder({"scanned": 1, "snapshots": []}),
        build_trading_desk_brief=Recorder({"summary": "ruhig"}),
    )
    monkeypatch.setattr(wd, "list_trends", rec.list_trends)
    monkeypatch.setattr(wd, "scan_and_save_trends", rec.scan_and_save_trends)
    monkeypatch.setattr(wd.youtube_radar, "get_settings", rec.yt_get_settings)
    monkeypatch.setattr(wd.youtube_radar, "set_auto_scan", rec.yt_set_auto_scan)
    monkeypatch.setattr(wd.youtube_radar, "search_videos", rec.search_videos)
    monkeypatch.setattr(wd.youtube_ideas, "create_ideas", rec.create_ideas)
    monkeypatch.setattr(wd.youtube_ideas, "start_short_video", rec.start_short_video)
    monkeypatch.setattr(wd, "list_watched_channels", rec.list_watched_channels)
    monkeypatch.setattr(wd, "add_watched_channel", rec.add_watched_channel)
    monkeypatch.setattr(wd, "remove_watched_channel", rec.remove_watched_channel)
    monkeypatch.setattr(wd, "build_content_brief", rec.build_content_brief)
    monkeypatch.setattr(wd.market_radar, "get_settings", rec.market_get_settings)
    monkeypatch.setattr(wd.market_radar, "set_auto_scan", rec.market_set_auto_scan)
    monkeypatch.setattr(wd, "list_watchlist", rec.list_watchlist)
    monkeypatch.setattr(wd, "upsert_watchlist_symbol", rec.upsert_watchlist_symbol)
    monkeypatch.setattr(wd, "delete_watchlist_symbol", rec.delete_watchlist_symbol)
    monkeypatch.setattr(wd, "list_snapshots", rec.list_snapshots)
    monkeypatch.setattr(wd, "scan_watchlist", rec.scan_watchlist)
    monkeypatch.setattr(wd, "build_trading_desk_brief", rec.build_trading_desk_brief)
    return rec


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    app = FastAPI()
    app.include_router(wd.router)
    monkeypatch.setattr(_rbac, "_checker", auth_router.require_admin)
    return TestClient(app)


@pytest.fixture
def as_user(monkeypatch: pytest.MonkeyPatch):
    def _set(user: Dict[str, Any]) -> None:
        snapshot = dict(user)
        monkeypatch.setattr(
            auth_router,
            "get_current_user_from_request",
            lambda request=None: dict(snapshot),
        )
        monkeypatch.setitem(
            needs_me._DEPS,
            "get_current_user",
            lambda request=None: dict(snapshot),
        )

    return _set


def _video_payload(**overrides: Any) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"video_id": "abcDEF12345", "title": "So baust du Agenten"}
    payload.update(overrides)
    return payload


# ==========================================================================
# YouTube-Trend-Radar
# ==========================================================================

def test_yt_trends_happy_path_and_query_params(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(VIEWER)
    resp = client.get(
        "/api/v1/watchdog/youtube/trends",
        params={"region": "AT", "date": "2026-12-29", "limit": 5},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"date": "2026-12-30", "items": [{"video_id": "vid-1"}]}
    assert backend.list_trends.calls[-1] == (
        (),
        {"region": "AT", "snapshot_date": "2026-12-29", "limit": 5},
    )

    default = client.get("/api/v1/watchdog/youtube/trends")
    assert default.status_code == 200, default.text
    assert backend.list_trends.calls[-1] == (
        (),
        {"region": "DE", "snapshot_date": None, "limit": 40},
    )

    invalid = client.get("/api/v1/watchdog/youtube/trends", params={"limit": "viele"})
    assert invalid.status_code == 422, invalid.text


def test_yt_scan_happy_path_and_defaults(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    default = client.post("/api/v1/watchdog/youtube/scan", json={})
    assert default.status_code == 200, default.text
    assert default.json() == {"scanned": 3, "saved": 3}
    assert backend.scan_and_save_trends.calls[-1] == (
        (),
        {"region": "DE", "include_watched_channels": True},
    )

    custom = client.post(
        "/api/v1/watchdog/youtube/scan",
        json={"region": "AT", "include_watched_channels": False},
    )
    assert custom.status_code == 200, custom.text
    assert backend.scan_and_save_trends.calls[-1] == (
        (),
        {"region": "AT", "include_watched_channels": False},
    )


def test_yt_scan_validation_returns_422(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    for payload in ({"region": "D"}, {"region": "DEUTSCHLAND"}, {"include_watched_channels": "vielleicht"}):
        resp = client.post("/api/v1/watchdog/youtube/scan", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert backend.scan_and_save_trends.calls == []


def test_yt_scan_maps_youtube_api_error_to_502(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    backend.scan_and_save_trends.error = YouTubeApiError("YouTube-Quota aufgebraucht")
    resp = client.post("/api/v1/watchdog/youtube/scan", json={})
    assert resp.status_code == 502, resp.text
    assert resp.json()["detail"] == "YouTube-Quota aufgebraucht"


def test_yt_scan_hides_unexpected_error_details(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    backend.scan_and_save_trends.error = RuntimeError("interner Pfad C:/geheim")
    resp = client.post("/api/v1/watchdog/youtube/scan", json={})
    assert resp.status_code == 502, resp.text
    assert resp.json()["detail"] == "YouTube-Scan fehlgeschlagen: RuntimeError"


def test_yt_settings_get_and_admin_protected_set(
    client: TestClient, backend: SimpleNamespace, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    as_user(VIEWER)
    read = client.get("/api/v1/watchdog/youtube/settings")
    assert read.status_code == 200, read.text
    assert read.json() == {"auto_scan": True}

    as_user(ADMIN)
    saved = client.post("/api/v1/watchdog/youtube/settings", json={"enabled": False})
    assert saved.status_code == 200, saved.text
    assert saved.json() == {"auto_scan": False}
    assert backend.yt_set_auto_scan.calls[-1] == ((False,), {})

    as_user(OPERATOR)
    denied = client.post("/api/v1/watchdog/youtube/settings", json={"enabled": True})
    assert denied.status_code == 403, denied.text

    as_user(ADMIN)
    monkeypatch.setattr(_rbac, "_checker", None)
    unwired = client.post("/api/v1/watchdog/youtube/settings", json={"enabled": True})
    assert unwired.status_code == 503, unwired.text
    assert len(backend.yt_set_auto_scan.calls) == 1


def test_yt_settings_validation_returns_422(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(ADMIN)
    for payload in ({}, {"enabled": "vielleicht"}, {"enabled": None}):
        resp = client.post("/api/v1/watchdog/youtube/settings", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert backend.yt_set_auto_scan.calls == []


def test_yt_search_happy_path_and_error_mapping(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    ok = client.post(
        "/api/v1/watchdog/youtube/search",
        json={"query": "ai agenten", "region": "AT", "days": 7},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json() == {"items": [{"video_id": "vid-1", "title": "Video"}], "count": 1}
    assert backend.search_videos.calls[-1] == (("ai agenten",), {"region": "AT", "days": 7})

    backend.search_videos.error = YouTubeApiError("Quota voll")
    quota = client.post("/api/v1/watchdog/youtube/search", json={"query": "ai"})
    assert quota.status_code == 502, quota.text
    assert quota.json()["detail"] == "Quota voll"

    backend.search_videos.error = ValueError("Zeitraum ungueltig")
    bad = client.post("/api/v1/watchdog/youtube/search", json={"query": "ai"})
    assert bad.status_code == 400, bad.text
    assert bad.json()["detail"] == "Zeitraum ungueltig"


def test_yt_search_validation_returns_422(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    payloads = ({}, {"query": ""}, {"query": "x" * 121}, {"query": "ai", "days": 366}, {"query": "ai", "days": -1})
    for payload in payloads:
        resp = client.post("/api/v1/watchdog/youtube/search", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert backend.search_videos.calls == []


def test_yt_ideas_happy_path_and_conflict(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    ok = client.post(
        "/api/v1/watchdog/youtube/ideas",
        json=_video_payload(fresh=True),
    )
    assert ok.status_code == 200, ok.text
    assert ok.json() == {"ok": True, "ideas": [{"title": "Idee 1"}]}
    args, kwargs = backend.create_ideas.calls[-1]
    assert args[0]["video_id"] == "abcDEF12345"
    assert args[0]["title"] == "So baust du Agenten"
    assert args[0]["fresh"] is True
    assert kwargs == {"fresh": True}

    backend.create_ideas.error = IdeaError("Keine Ideen generierbar")
    conflict = client.post("/api/v1/watchdog/youtube/ideas", json=_video_payload())
    assert conflict.status_code == 409, conflict.text
    assert conflict.json()["detail"] == "Keine Ideen generierbar"


def test_yt_ideas_validation_returns_422(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    payloads = (
        {"title": "Titel ohne Video-ID"},
        _video_payload(video_id="kurz"),
        _video_payload(video_id="abc$defgh"),
        {"video_id": "abcDEF12345"},
        _video_payload(title=""),
        _video_payload(description="x" * 601),
    )
    for payload in payloads:
        resp = client.post("/api/v1/watchdog/youtube/ideas", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert backend.create_ideas.calls == []


def test_yt_short_video_happy_path_and_gates(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    ok = client.post("/api/v1/watchdog/youtube/short-video", json=_video_payload())
    assert ok.status_code == 200, ok.text
    assert ok.json() == {"ok": True, "run_id": "run-42"}
    args, _kwargs = backend.start_short_video.calls[-1]
    assert args[0]["video_id"] == "abcDEF12345"

    as_user(ROLELESS)
    denied = client.post("/api/v1/watchdog/youtube/short-video", json=_video_payload())
    assert denied.status_code == 403, denied.text

    as_user(VIEWER)
    assert client.post("/api/v1/watchdog/youtube/short-video", json=_video_payload()).status_code == 403

    as_user(OPERATOR)
    backend.start_short_video.error = IdeaError("Kanal nicht verbunden")
    conflict = client.post("/api/v1/watchdog/youtube/short-video", json=_video_payload())
    assert conflict.status_code == 409, conflict.text

    bad = client.post("/api/v1/watchdog/youtube/short-video", json={"video_id": "abcDEF12345"})
    assert bad.status_code == 422, bad.text
    assert len(backend.start_short_video.calls) == 2


def test_yt_channels_list_add_delete(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(VIEWER)
    listed = client.get("/api/v1/watchdog/youtube/channels")
    assert listed.status_code == 200, listed.text
    assert listed.json() == {"channels": [{"channel_id": "UC12345", "name": "Kanal"}], "count": 1}

    as_user(OPERATOR)
    added = client.post(
        "/api/v1/watchdog/youtube/channels",
        json={"channel_id": "UC12345", "name": "Kanal"},
    )
    assert added.status_code == 200, added.text
    assert added.json() == {"ok": True, "channel": {"channel_id": "UC12345", "name": "Kanal"}}
    assert backend.add_watched_channel.calls[-1] == (
        ("UC12345", "Kanal"),
        {"category": "AI & Tech"},
    )

    deleted = client.delete("/api/v1/watchdog/youtube/channels/UC12345")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json() == {"ok": True, "deleted": "UC12345"}
    assert backend.remove_watched_channel.calls[-1] == (("UC12345",), {})

    backend.remove_watched_channel.result = False
    missing = client.delete("/api/v1/watchdog/youtube/channels/UC-unbekannt")
    assert missing.status_code == 404, missing.text
    assert missing.json()["detail"] == "Kanal nicht gefunden"

    backend.add_watched_channel.error = ValueError("Kanal-Limit erreicht")
    rejected = client.post(
        "/api/v1/watchdog/youtube/channels",
        json={"channel_id": "UC99999", "name": "Noch ein Kanal"},
    )
    assert rejected.status_code == 400, rejected.text
    assert rejected.json()["detail"] == "Kanal-Limit erreicht"


def test_yt_channels_validation_returns_422(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    for payload in ({}, {"channel_id": "U", "name": "Kanal"}, {"channel_id": "UC12345"}):
        resp = client.post("/api/v1/watchdog/youtube/channels", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert backend.add_watched_channel.calls == []


def test_yt_content_brief_happy_path_and_validation(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    ok = client.post(
        "/api/v1/watchdog/youtube/brief",
        json={"title": "Video-Titel", "views": 1200, "views_delta": 300},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json() == {"ok": True, "brief": {"brief": "Kurzfassung"}}
    args, _kwargs = backend.build_content_brief.calls[-1]
    assert args[0] == {
        "title": "Video-Titel",
        "channel": "",
        "category": "Trending",
        "url": "",
        "views": 1200,
        "views_delta": 300,
    }

    missing = client.post("/api/v1/watchdog/youtube/brief", json={})
    assert missing.status_code == 422, missing.text
    wrong_type = client.post("/api/v1/watchdog/youtube/brief", json={"title": "T", "views": "viele"})
    assert wrong_type.status_code == 422, wrong_type.text


# ==========================================================================
# Markt-Radar (Read-Only)
# ==========================================================================

def test_market_settings_get_and_admin_protected_set(
    client: TestClient, backend: SimpleNamespace, as_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    as_user(VIEWER)
    read = client.get("/api/v1/watchdog/market/settings")
    assert read.status_code == 200, read.text
    assert read.json() == {"auto_scan": False}

    as_user(ADMIN)
    saved = client.post("/api/v1/watchdog/market/settings", json={"enabled": True})
    assert saved.status_code == 200, saved.text
    assert saved.json() == {"auto_scan": True}
    assert backend.market_set_auto_scan.calls[-1] == ((True,), {})

    as_user(OPERATOR)
    assert client.post("/api/v1/watchdog/market/settings", json={"enabled": True}).status_code == 403

    as_user(ADMIN)
    monkeypatch.setattr(_rbac, "_checker", None)
    assert client.post("/api/v1/watchdog/market/settings", json={"enabled": True}).status_code == 503
    assert len(backend.market_set_auto_scan.calls) == 1

    bad = client.post("/api/v1/watchdog/market/settings", json={})
    assert bad.status_code == 422, bad.text


def test_market_watchlist_list_upsert_delete(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(VIEWER)
    listed = client.get("/api/v1/watchdog/market/watchlist")
    assert listed.status_code == 200, listed.text
    assert listed.json() == {"watchlist": [{"symbol": "AAPL"}], "count": 1, "read_only": True}

    as_user(OPERATOR)
    upserted = client.post(
        "/api/v1/watchdog/market/watchlist",
        json={"symbol": "AAPL", "name": "Apple", "alert_above": 200},
    )
    assert upserted.status_code == 200, upserted.text
    assert upserted.json() == {
        "ok": True,
        "entry": {"symbol": "AAPL", "name": "Apple"},
        "read_only": True,
    }
    assert backend.upsert_watchlist_symbol.calls[-1] == (
        (),
        {
            "symbol": "AAPL",
            "name": "Apple",
            "asset_class": "equity",
            "provider": "yahoo",
            "alert_above": 200.0,
            "alert_below": None,
        },
    )

    deleted = client.delete("/api/v1/watchdog/market/watchlist/aapl")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json() == {"ok": True, "deleted": "AAPL"}
    assert backend.delete_watchlist_symbol.calls[-1] == (("aapl",), {})

    backend.delete_watchlist_symbol.result = False
    missing = client.delete("/api/v1/watchdog/market/watchlist/ZZZZ")
    assert missing.status_code == 404, missing.text
    assert missing.json()["detail"] == "Symbol nicht gefunden"

    backend.upsert_watchlist_symbol.error = ValueError("Symbol ungueltig")
    rejected = client.post("/api/v1/watchdog/market/watchlist", json={"symbol": "???"})
    assert rejected.status_code == 400, rejected.text
    assert rejected.json()["detail"] == "Symbol ungueltig"


def test_market_watchlist_validation_returns_422(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    payloads = ({}, {"symbol": "x" * 25}, {"symbol": "AAPL", "alert_above": "teuer"})
    for payload in payloads:
        resp = client.post("/api/v1/watchdog/market/watchlist", json=payload)
        assert resp.status_code == 422, (payload, resp.text)
    assert backend.upsert_watchlist_symbol.calls == []


def test_market_snapshots_and_scan(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(VIEWER)
    snapshots = client.get("/api/v1/watchdog/market/snapshots")
    assert snapshots.status_code == 200, snapshots.text
    assert snapshots.json() == {
        "snapshots": [{"symbol": "AAPL", "price": 1.0}],
        "count": 1,
        "read_only": True,
    }

    as_user(OPERATOR)
    scan = client.post("/api/v1/watchdog/market/scan")
    assert scan.status_code == 200, scan.text
    assert scan.json() == {"scanned": 1, "snapshots": []}
    assert len(backend.scan_watchlist.calls) == 1


def test_market_desk_brief_happy_path_and_validation(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(OPERATOR)
    ok = client.post(
        "/api/v1/watchdog/market/desk-brief",
        json={"snapshot": {"symbol": "AAPL", "price": 1.0}},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json() == {
        "ok": True,
        "brief": {"summary": "ruhig"},
        "data_source": "market_radar_verified",
        "read_only": True,
    }
    assert backend.build_trading_desk_brief.calls[-1] == (({"symbol": "AAPL", "price": 1.0},), {})

    for payload in ({}, {"snapshot": ["kein-dict"]}):
        resp = client.post("/api/v1/watchdog/market/desk-brief", json=payload)
        assert resp.status_code == 422, (payload, resp.text)


# ==========================================================================
# Rollenzaun
# ==========================================================================

def test_viewer_can_read_but_never_write(
    client: TestClient, backend: SimpleNamespace, as_user
) -> None:
    as_user(VIEWER)
    for url in (
        "/api/v1/watchdog/youtube/trends",
        "/api/v1/watchdog/youtube/settings",
        "/api/v1/watchdog/youtube/channels",
        "/api/v1/watchdog/market/settings",
        "/api/v1/watchdog/market/watchlist",
        "/api/v1/watchdog/market/snapshots",
    ):
        assert client.get(url).status_code == 200, url

    attempts = (
        ("post", "/api/v1/watchdog/youtube/scan", {"json": {}}),
        ("post", "/api/v1/watchdog/youtube/settings", {"json": {"enabled": True}}),
        ("post", "/api/v1/watchdog/youtube/search", {"json": {"query": "ai"}}),
        ("post", "/api/v1/watchdog/youtube/ideas", {"json": _video_payload()}),
        ("post", "/api/v1/watchdog/youtube/short-video", {"json": _video_payload()}),
        (
            "post",
            "/api/v1/watchdog/youtube/channels",
            {"json": {"channel_id": "UC12345", "name": "Kanal"}},
        ),
        ("delete", "/api/v1/watchdog/youtube/channels/UC12345", {}),
        ("post", "/api/v1/watchdog/youtube/brief", {"json": {"title": "Titel"}}),
        ("post", "/api/v1/watchdog/market/settings", {"json": {"enabled": True}}),
        ("post", "/api/v1/watchdog/market/watchlist", {"json": {"symbol": "AAPL"}}),
        ("delete", "/api/v1/watchdog/market/watchlist/AAPL", {}),
        ("post", "/api/v1/watchdog/market/scan", {}),
        ("post", "/api/v1/watchdog/market/desk-brief", {"json": {"snapshot": {}}}),
    )
    for method, url, kwargs in attempts:
        resp = getattr(client, method)(url, **kwargs)
        assert resp.status_code == 403, (method, url, resp.text)

    assert backend.scan_and_save_trends.calls == []
    assert backend.yt_set_auto_scan.calls == []
    assert backend.search_videos.calls == []
    assert backend.create_ideas.calls == []
    assert backend.start_short_video.calls == []
    assert backend.add_watched_channel.calls == []
    assert backend.remove_watched_channel.calls == []
    assert backend.build_content_brief.calls == []
    assert backend.market_set_auto_scan.calls == []
    assert backend.upsert_watchlist_symbol.calls == []
    assert backend.delete_watchlist_symbol.calls == []
    assert backend.scan_watchlist.calls == []
    assert backend.build_trading_desk_brief.calls == []


def test_anonymous_cannot_write(client: TestClient, backend: SimpleNamespace, as_user) -> None:
    as_user(ANONYMOUS)
    resp = client.post("/api/v1/watchdog/youtube/scan", json={})
    assert resp.status_code == 403, resp.text
    assert backend.scan_and_save_trends.calls == []
