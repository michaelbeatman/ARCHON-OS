"""Kalender: Wiederholungen, Kalenderdateien, Schnelleintrag und verbundene Kalender."""

import datetime
import json

import pytest

from backend import calendar_ics, calendar_remote
from backend.operations_calendar import OperationsCalendarManager

NOW = datetime.datetime(2026, 12, 29, 10, 5)


@pytest.fixture
def cal(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.calendar_sync.WORKSPACE_DIR", str(tmp_path))
    for module in ("calendar_events", "calendar_intelligence", "calendar_booking"):
        monkeypatch.setattr(f"backend.{module}.local_now", lambda: NOW)
    return OperationsCalendarManager(data_dir=str(tmp_path / "data"))


def days(cal, start, end):
    return [e["date"] for e in cal.list_events(start, end, source="custom")]


def test_recurring_events_keep_day_end_and_deletions(cal):
    ev = cal.create_event({"title": "Miete", "start": "2026-01-31T09:00", "end": "2026-01-31T09:30", "recurrence": "monthly"})
    assert days(cal, "2026-02-01", "2026-03-31") == ["2026-02-28", "2026-03-31"]
    assert cal.list_events("2026-03-01", "2026-03-31", source="custom")[0]["end"] == "2026-03-31T09:30"
    cal.delete_event(ev["id"], occurrence_date="2026-01-31")
    assert days(cal, "2026-01-31", "2026-01-31") == []
    cal.create_event({"title": "Tagebuch", "start": "2025-01-01T20:00", "recurrence": "daily"})
    assert "2026-12-24" in days(cal, "2026-12-24", "2026-12-24")


def test_moved_occurrence_shows_up_in_the_other_week(cal):
    ev = cal.create_event({"title": "Runde", "start": "2026-12-07T09:00", "recurrence": "weekly"})
    cal.update_event(ev["id"], {"occurrence_date": "2026-12-14", "start": "2026-12-22T11:00", "end": "2026-12-22T12:00"})
    assert days(cal, "2026-12-21", "2026-12-27") == ["2026-12-21", "2026-12-22"]
    assert days(cal, "2026-12-14", "2026-12-20") == []


def test_reminder_can_be_switched_off(cal):
    assert cal.create_event({"title": "A", "date": "2026-12-30", "reminder_min": 0})["reminder_min"] == 0


def test_ics_round_trip_keeps_title_place_end_and_series(cal, tmp_path):
    cal.create_event({"title": "Beratung, Teil 1", "start": "2026-12-30T14:00", "end": "2026-12-30T14:45", "location": "Büro", "recurrence": "weekly", "recurrence_days": [2]})
    text = cal.export_ics_text()
    other = OperationsCalendarManager(data_dir=str(tmp_path / "zwei"))
    got = other.import_ics_text(text)[0]
    assert (got["title"], got["end"], got["location"], got["recurrence_days"]) == ("Beratung, Teil 1", "2026-12-30T14:45", "Büro", [2])
    assert other.import_ics_text(text) == []


def test_ics_times_become_local_time_and_all_day_ends_inclusive():
    raw = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Lang\r\n er Titel\r\nDTSTART:20261230T130000Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:2\r\nDTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20270102\r\nEND:VEVENT\r\nEND:VCALENDAR"
    first, second = calendar_ics.parse_ics(raw)
    assert (first["title"], first["start"]) == ("Langer Titel", "2026-12-30T14:00")
    assert (second["all_day"], second["end"]) == (True, "2027-01-01")


@pytest.mark.parametrize("text,start,title", [
    ("Morgen 14 Uhr Anruf 45 Min", "2026-12-30T14:00", "Anruf"),
    ("Am 3.1. um 9:30 Uhr Projekt 7 besprechen", "2027-01-03T09:30", "Am Projekt 7 besprechen"),
    ("30.12. 16 Uhr Zahnarzt", "2026-12-30T16:00", "Zahnarzt"),
])
def test_quick_add_understands_dates(cal, text, start, title):
    got = cal.parse_quick_add(text)
    assert (got["start"], got["title"]) == (start, title)
    assert cal.list_events("2026-12-01", "2027-02-01", source="custom") == []


def test_overlaps_and_free_time_use_the_real_end(cal):
    cal.create_event({"title": "Workshop", "start": "2026-12-30T09:00", "end": "2026-12-30T12:00"})
    assert [e["title"] for e in cal.find_overlaps("2026-12-30T11:30", "2026-12-30T12:30")] == ["Workshop"]
    assert cal.find_overlaps("2026-12-30T12:00", "2026-12-30T13:00") == []
    slots = cal.find_focus_slots(duration_min=60, days_ahead=1)
    assert [s["start"] for s in slots] == ["2026-12-29T10:30", "2026-12-30T12:00"]


def test_booking_offers_no_past_time_and_no_double_booking(cal):
    slot = cal.get_booking_slots_for_slug("mein-termin")[0]
    assert slot["start"] > "2026-12-29T10:05"
    cal.book_public_slot("mein-termin", {"name": "Eva", "start": slot["start"], "end": slot["end"]})
    with pytest.raises(ValueError):
        cal.book_public_slot("mein-termin", {"name": "Udo", "start": slot["start"], "end": slot["end"]})


def test_google_gets_local_time_and_is_updated_instead_of_duplicated(cal, monkeypatch):
    calls = []

    def fake(url, method="GET", data=None, **_):
        calls.append((method, url, json.loads(data) if data else None))
        return 200, {}, b'{"id": "g1"}'

    monkeypatch.setattr("utils.safe_http.safe_http_request", fake)
    monkeypatch.setattr(cal, "_ensure_fresh_oauth_token", lambda src: "t")
    src = cal.upsert_source({"name": "Google", "url": "https://x", "provider": "google_oauth", "two_way_sync": True})
    ev = cal.create_event({"title": "Anruf", "start": "2026-12-30T14:00", "end": "2026-12-30T14:45"})
    cal.update_event(ev["id"], {"title": "Anruf Eva"})
    assert [c[0] for c in calls] == ["POST", "PATCH"]
    assert calls[1][1].endswith("/events/g1")
    assert calls[0][2]["start"] == {"dateTime": "2026-12-30T14:00:00", "timeZone": "Europe/Berlin"}

    item = {"id": "g1", "summary": "Anruf Eva", "start": {"dateTime": "2026-12-30T14:00:00+01:00"}, "end": {"dateTime": "2026-12-30T14:45:00+01:00"}}
    foreign = {**item, "id": "g2", "summary": "Fremd"}
    monkeypatch.setattr(calendar_remote, "_get_json", lambda *a, **k: {"items": [item, foreign]})
    cal.sync_source(src["id"])
    assert [e["title"] for e in cal.list_events("2026-12-30", "2026-12-30", source="external")] == ["[Google] Fremd"]

    cal.upsert_source({**src, "two_way_sync": True, "name": "Google"})
    assert cal.list_sources()[0]["event_count"] == 1
    cal.delete_event(ev["id"])
    assert calls[-1][:2] == ("DELETE", f"{calendar_remote.GOOGLE_EVENTS}/g1")
    cal.delete_source(src["id"])
    assert cal.list_events("2026-12-30", "2026-12-30", source="external") == []
