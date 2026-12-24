"""YouTube-Radar ueber die offizielle Schnittstelle, Ideen, Schalter und Zeitplan."""
from __future__ import annotations

import io
import json
import urllib.error
import urllib.parse
from datetime import datetime, timedelta, timezone

import pytest

from backend import (
    market_radar,
    radar_autoscan,
    topic_sources,
    youtube_api,
    youtube_ideas,
    youtube_radar,
)
from scripts import uebernehme_youtube_schluessel as key_script

CET = timezone(timedelta(hours=1))
KEY = "test-schluessel-nur-fuer-tests"


def _item(vid, title, category="25", views=1000, language="de", channel="UC1"):
    return {
        "id": vid,
        "snippet": {"title": title, "channelTitle": "Kanal", "channelId": channel, "categoryId": category,
                    "publishedAt": "2026-12-23T10:00:00Z", "description": "", "defaultAudioLanguage": language},
        "statistics": {"viewCount": str(views), "likeCount": "40", "commentCount": "10"},
        "contentDetails": {"duration": "PT1H2M3S"},
    }


VIDEOS = {
    "politik00001": _item("politik00001", "Bundestag streitet", views=5000),
    "englisch0001": _item("englisch0001", "World news", views=9000, language="en-US"),
    "ohnesprache1": _item("ohnesprache1", "Das ist neu für alle", category="28", views=3000, language=""),
}


@pytest.fixture
def api(monkeypatch, tmp_path):
    """Nachgestellte YouTube-Antworten; merkt sich alle Aufrufe."""
    calls = []

    def fake(url, headers=None, **_kwargs):
        parts = urllib.parse.urlsplit(url)
        params = dict(urllib.parse.parse_qsl(parts.query))
        method = parts.path.rsplit("/", 1)[-1]
        calls.append((method, params, headers, url))
        if method == "search":
            ids = {"25": ["politik00001", "englisch0001"], "28": ["ohnesprache1"]}.get(params.get("videoCategoryId", "25"), [])
            data = {"items": [{"id": {"videoId": i}} for i in ids]}
        elif method == "channels":
            data = {"items": [{"id": "UC1", "statistics": {"subscriberCount": "1000"}}]}
        elif params.get("chart"):
            data = {"items": [_item("hitliste0001", "Song", category="10", views=8000)]}
        else:
            data = {"items": [VIDEOS[i] for i in params["id"].split(",")]}
        return 200, {}, json.dumps(data).encode()

    monkeypatch.setenv("YOUTUBE_API_KEY", KEY)
    monkeypatch.setenv("ARCHON_YOUTUBE_RADAR_DB_PATH", str(tmp_path / "yt.db"))
    monkeypatch.setenv("ARCHON_MARKET_RADAR_DB_PATH", str(tmp_path / "markt.db"))
    monkeypatch.setattr("utils.safe_http.safe_http_request", fake)
    return calls


def test_scan_covers_every_category_and_keeps_the_key_out_of_addresses(api):
    result = youtube_radar.scan_and_save_trends(region="DE")
    assert result["ok"] and result["saved"] == 3
    searched = [p["videoCategoryId"] for m, p, _h, _u in api if m == "search" and "q" not in p]
    assert searched == list(youtube_api.CATEGORIES) and "25" in searched
    assert all(KEY not in url and headers["X-Goog-Api-Key"] == KEY for _m, _p, headers, url in api)

    items = {i["video_id"]: i for i in youtube_radar.list_trends(limit=600)["items"]}
    assert set(items) == {"politik00001", "ohnesprache1", "hitliste0001"}  # englisches Video aussortiert
    politics = items["politik00001"]
    assert politics["category"] == "Nachrichten & Politik" and politics["duration_sec"] == 3723
    assert politics["reach"] == 5.0 and politics["engagement"] == 1.0 and politics["views_per_hour"] > 0


def test_thin_categories_get_a_second_german_search(api, monkeypatch):
    monkeypatch.setitem(VIDEOS, "sport0000001", _item("sport0000001", "Bundesliga: alle Tore", category="17"))
    monkeypatch.setitem(VIDEOS, "sportenglish", _item("sportenglish", "All goals", category="17", language="en"))
    monkeypatch.setattr(youtube_api, "ENOUGH", 1)
    real = youtube_api.search_ids

    def search(region, *, query="", category="", days=3):
        found = real(region, query=query, category=category, days=days)
        if category == "17":
            return ["sportenglish", "sport0000001"] if "Bundesliga" in query else ["sportenglish"]
        return found

    monkeypatch.setattr(youtube_api, "search_ids", search)
    notes = youtube_radar.scan_and_save_trends()["warnings"]
    items = {i["video_id"]: i for i in youtube_radar.list_trends(limit=600)["items"]}
    assert items["sport0000001"]["category"] == "Sport" and "sportenglish" not in items
    second = [p["videoCategoryId"] for m, p, _h, _u in api if m == "search" and "q" in p]
    assert "17" in second and "25" not in second and len(second) <= 13  # Politik hatte schon genug
    assert any(n.startswith("Ohne passende Videos:") and "Tiere" in n and "Sport" not in n for n in notes)


def test_every_category_has_german_words_and_three_scans_fit_the_daily_quota():
    assert set(youtube_api.GERMAN_WORDS) == set(youtube_api.CATEGORIES)
    assert 3 * 2 * len(youtube_api.CATEGORIES) <= youtube_radar.SEARCHES_PER_DAY


def test_automatic_scan_keeps_its_hints(api):
    assert youtube_radar.run_auto_scan(datetime(2026, 12, 24, 7, tzinfo=CET)) is True
    settings = youtube_radar.get_settings()
    assert settings["last_error"] == "" and "Ohne passende Videos" in settings["last_note"]


def test_missing_key_is_said_plainly(api, monkeypatch):
    monkeypatch.delenv("YOUTUBE_API_KEY")
    with pytest.raises(youtube_api.YouTubeApiError, match="kein YouTube-Schlüssel"):
        youtube_radar.scan_and_save_trends()
    assert api == [] and youtube_radar.get_settings()["has_key"] is False


def test_partial_scan_is_reported_and_quota_stops_before_youtube_does(api, monkeypatch):
    monkeypatch.setattr(youtube_radar, "SEARCHES_PER_DAY", 5)
    result = youtube_radar.scan_and_save_trends()
    assert len([c for c in api if c[0] == "search"]) == 5
    assert any("Nicht alle Kategorien" in w for w in result["warnings"])
    with pytest.raises(youtube_api.YouTubeApiError, match="verbraucht"):
        youtube_radar.search_videos("Politik")


@pytest.mark.parametrize("code,reason,text", [
    (403, "quotaExceeded", "Kontingent"), (400, "keyInvalid", "nicht an"), (403, "accessNotConfigured", "nicht eingeschaltet"),
])
def test_youtube_errors_become_german_sentences(api, monkeypatch, code, reason, text):
    def broken(url, **_kwargs):
        body = json.dumps({"error": {"errors": [{"reason": reason}]}}).encode()
        raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(body))

    monkeypatch.setattr("utils.safe_http.safe_http_request", broken)
    with pytest.raises(youtube_api.YouTubeApiError, match=text) as caught:
        youtube_api.call("videos", {})
    assert KEY not in str(caught.value)


def test_old_database_gets_the_new_columns(tmp_path):
    import sqlite3

    db = tmp_path / "alt.db"
    with sqlite3.connect(db) as conn:
        conn.execute("""CREATE TABLE yt_trend_snapshots (snapshot_date TEXT, region TEXT, video_id TEXT, rank INTEGER, title TEXT,
            channel TEXT, category TEXT, views INTEGER, views_delta INTEGER, is_new INTEGER, url TEXT, thumbnail TEXT,
            published_text TEXT, fetched_at TEXT, PRIMARY KEY (snapshot_date, region, video_id))""")
        conn.execute("INSERT INTO yt_trend_snapshots VALUES ('2026-12-20','DE','alt00000001',1,'Alt','K','Trending',5,5,1,'u','','','2026-12-20T00:00:00+00:00')")
    item = youtube_radar.list_trends(db_path=db)["items"][0]
    assert item["title"] == "Alt" and item["reach"] is None and item["views_per_hour"] is None


def test_morning_scan_runs_once_and_respects_the_switch(api):
    early, morning = datetime(2026, 12, 24, 5, tzinfo=CET), datetime(2026, 12, 24, 6, 10, tzinfo=CET)
    assert youtube_radar.run_auto_scan(early) is False
    assert youtube_radar.set_auto_scan(False)["auto_scan"] is False
    assert youtube_radar.run_auto_scan(morning) is False and api == []
    youtube_radar.set_auto_scan(True)
    assert youtube_radar.run_auto_scan(morning) is True
    assert youtube_radar.run_auto_scan(morning + timedelta(hours=5)) is False
    assert youtube_radar.run_auto_scan(morning + timedelta(days=1)) is True


def test_morning_scan_gives_up_after_three_tries(api, monkeypatch):
    def down(*_args, **_kwargs):
        raise OSError("weg")

    monkeypatch.setattr("utils.safe_http.safe_http_request", down)
    start = datetime(2026, 12, 24, 6, tzinfo=CET)
    ran = [youtube_radar.run_auto_scan(start + timedelta(minutes=5 * n)) for n in range(120)]
    assert ran.count(True) == 3
    assert "nicht erreichbar" in youtube_radar.get_settings()["last_error"]


def test_market_scan_is_off_until_switched_on_and_then_hourly(api, monkeypatch):
    scans = []
    monkeypatch.setattr(market_radar, "scan_watchlist", lambda **_kw: scans.append(1))
    now = datetime(2026, 12, 24, 9, tzinfo=timezone.utc)
    assert market_radar.run_auto_scan(now) is False
    market_radar.set_auto_scan(True)
    assert [market_radar.run_auto_scan(now + timedelta(minutes=m)) for m in (0, 30, 61)] == [True, False, True]
    assert len(scans) == 2


def test_one_broken_radar_does_not_stop_the_others(monkeypatch):
    ran = []

    def broken():
        raise RuntimeError("kaputt")

    monkeypatch.setattr(radar_autoscan, "_free_tier", broken)
    monkeypatch.setattr(radar_autoscan, "_youtube", lambda: ran.append("yt"))
    monkeypatch.setattr(radar_autoscan, "_market", lambda: ran.append("markt"))
    radar_autoscan.run_due_scans()
    assert ran == ["yt", "markt"]


def test_radar_feeds_the_daily_topics(api, monkeypatch):
    monkeypatch.setattr(topic_sources, "clean_text", lambda text, limit=140: str(text)[:limit])
    youtube_radar.scan_and_save_trends()
    hits = topic_sources.radar_hits([])
    assert [h["title"] for h in hits] == ["Bundestag streitet", "Das ist neu für alle"]  # ohne Musik


ANSWER = json.dumps({"worum": "w", "warum": "x", "einstiege": ["a", "b", "c"], "titel": "Eigener Titel",
                     "zielgruppe": "alle", "blickwinkel": "neu", "gliederung": ["1"], "beitrag": "p", "nischen": []})
VIDEO = {"video_id": "politik00001", "title": "Bundestag streitet", "channel": "K", "category": "Politik", "description": ""}


def test_ideas_are_asked_once_and_starting_the_video_is_a_separate_step(api, monkeypatch):
    asked, runs = [], []
    monkeypatch.setattr(topic_sources, "clean_text", lambda text, limit=140: str(text or "")[:limit])
    monkeypatch.setattr("backend.daily_budget.exhausted_message", lambda: "")
    monkeypatch.setattr(youtube_ideas, "_ask_model", lambda prompt: asked.append(prompt) or f"```json\n{ANSWER}\n```")
    monkeypatch.setattr("backend.workflow_templates.launch_workflow_run",
                        lambda template, inputs: runs.append((template, inputs)) or {"run_id": "lauf-1"})
    first = youtube_ideas.create_ideas(VIDEO)
    assert first["title"] == "Eigener Titel" and youtube_ideas.create_ideas(VIDEO) == first
    assert len(asked) == 1 and runs == []
    assert youtube_ideas.start_short_video(VIDEO) == "lauf-1"
    assert runs[0][0] == "kurzvideo_pilot" and runs[0][1]["topic"] == "Eigener Titel"


def test_ideas_stop_at_the_daily_budget_and_on_broken_answers(api, monkeypatch):
    monkeypatch.setattr(topic_sources, "clean_text", lambda text, limit=140: str(text or "")[:limit])
    monkeypatch.setattr("backend.daily_budget.exhausted_message", lambda: "Budget leer.")
    with pytest.raises(youtube_ideas.IdeaError, match="Budget leer"):
        youtube_ideas.create_ideas(VIDEO)
    monkeypatch.setattr("backend.daily_budget.exhausted_message", lambda: "")
    monkeypatch.setattr(youtube_ideas, "_ask_model", lambda prompt: "kein json")
    with pytest.raises(youtube_ideas.IdeaError, match="noch einmal"):
        youtube_ideas.create_ideas(VIDEO)


def test_key_script_copies_once_and_never_shows_the_key(tmp_path):
    old, new = tmp_path / "alt.env", tmp_path / ".env"
    secret = "x" * 39
    old.write_text(f"PORT=1\nYOUTUBE_API_KEY={secret}\n", encoding="utf-8")
    new.write_bytes(b"A=1\r\nYOUTUBE_API_KEY=\r\nB=2")
    message = key_script.main(old, new)
    assert secret not in message
    assert new.read_bytes() == f"A=1\r\nB=2\r\nYOUTUBE_API_KEY={secret}\r\n".encode()
    assert "nichts geaendert" in key_script.main(old, new)
