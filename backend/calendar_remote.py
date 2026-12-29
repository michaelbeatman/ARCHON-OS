"""Verbundene Kalender: Termine holen und eigene Termine dort anlegen, aendern, loeschen."""

from __future__ import annotations

import base64
import datetime
import html
import json
import re
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from backend.calendar_ics import (
    build_ics,
    day_after,
    local_now,
    parse_ics,
    recurrence_rules,
    to_local,
    zone_name,
)

GOOGLE_EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
OUTLOOK = "https://graph.microsoft.com/v1.0/me"
OWN_UID = "@archon.local"
_OUTLOOK_DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


def _window() -> Tuple[str, str]:
    today = local_now().date()
    return f"{today - datetime.timedelta(days=90)}T00:00:00Z", f"{today + datetime.timedelta(days=400)}T00:00:00Z"


def _get_json(url: str, token: str, **headers: str) -> Dict[str, Any]:
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}", **headers}, method="GET")
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_google(token: str) -> List[Dict[str, Any]]:
    start, end = _window()
    query = urllib.parse.urlencode({"maxResults": 2500, "singleEvents": "true", "orderBy": "startTime", "timeMin": start, "timeMax": end, "timeZone": zone_name()})
    out = []
    for it in _get_json(f"{GOOGLE_EVENTS}?{query}", token).get("items") or []:
        first, last = it.get("start") or {}, it.get("end") or {}
        begin = to_local(first["dateTime"]) if first.get("dateTime") else str(first.get("date") or "")
        if not begin:
            continue
        all_day = "T" not in begin
        finish = str(last.get("date") or begin) if all_day else to_local(last.get("dateTime") or begin)
        out.append({
            "uid": it.get("id"), "series": it.get("recurringEventId") or "", "title": it.get("summary") or "", "start": begin,
            "end": _last_day(begin, finish) if all_day else finish, "all_day": all_day, "location": it.get("location") or "",
        })
    return out


def _last_day(start: str, exclusive_end: str) -> str:
    """Google und Microsoft nennen bei ganzen Tagen den Tag danach."""
    if exclusive_end[:10] <= start[:10]:
        return start[:10]
    return (datetime.date.fromisoformat(exclusive_end[:10]) - datetime.timedelta(days=1)).isoformat()


def fetch_outlook(token: str) -> List[Dict[str, Any]]:
    start, end = _window()
    query = urllib.parse.urlencode({"startDateTime": start, "endDateTime": end, "$top": 1000, "$orderby": "start/dateTime"})
    out = []
    for it in _get_json(f"{OUTLOOK}/calendarView?{query}", token, Prefer=f'outlook.timezone="{zone_name()}"').get("value") or []:
        begin = str((it.get("start") or {}).get("dateTime") or "")[:16]
        finish = str((it.get("end") or {}).get("dateTime") or "")[:16]
        if not begin:
            continue
        all_day = bool(it.get("isAllDay"))
        out.append({
            "uid": it.get("id"), "series": it.get("seriesMasterId") or "", "title": it.get("subject") or "", "start": begin[:10] if all_day else begin,
            "end": _last_day(begin, finish) if all_day else finish, "all_day": all_day,
            "location": str((it.get("location") or {}).get("displayName") or ""),
        })
    return out


def _basic_auth(src: Dict[str, Any]) -> Dict[str, str]:
    if not (src.get("username") and src.get("password")):
        return {}
    tok = base64.b64encode(f"{src['username']}:{src['password']}".encode("utf-8")).decode("ascii")
    return {"Authorization": f"Basic {tok}"}


def _caldav_report(src: Dict[str, Any]) -> str:
    """CalDAV liefert Termine auf eine REPORT-Abfrage; leer, wenn der Server das nicht kennt."""
    from utils.safe_http import safe_http_request

    body = (
        '<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">'
        '<d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"/>'
        "</c:comp-filter></c:filter></c:calendar-query>"
    ).encode("utf-8")
    headers = {"Content-Type": "application/xml; charset=utf-8", "Depth": "1", **_basic_auth(src)}
    try:
        status, _, raw = safe_http_request(src["url"], method="REPORT", headers=headers, data=body, timeout=15.0)
    except Exception:
        return ""
    if status not in (200, 207):
        return ""
    found = re.findall(r"<(?:\w+:)?calendar-data[^>]*>(.*?)</(?:\w+:)?calendar-data>", (raw or b"").decode("utf-8", errors="ignore"), re.S)
    return "\n".join(html.unescape(re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", part, flags=re.S)) for part in found)


def fetch_ics(src: Dict[str, Any]) -> Optional[List[Dict[str, Any]]]:
    """``None``, wenn die Adresse keinen Kalender liefert."""
    from utils.safe_http import safe_http_request

    if src.get("provider") == "caldav":
        text = _caldav_report(src)
        if text:
            return parse_ics(text)
    headers = {"User-Agent": "ArchonOS-Calendar/1.0", **_basic_auth(src)}
    _status, _headers, body = safe_http_request(src["url"], method="GET", headers=headers, timeout=15.0, max_bytes=8 * 1024 * 1024)
    text = (body or b"").decode("utf-8", errors="ignore")
    return parse_ics(text) if "BEGIN:VCALENDAR" in text.upper() else None


def _google_body(ev: Dict[str, Any]) -> Dict[str, Any]:
    if ev.get("all_day"):
        start, end = {"date": ev["date"]}, {"date": day_after(ev.get("end") or ev["date"])}
    else:
        start = {"dateTime": f"{ev['start'][:16]}:00", "timeZone": zone_name()}
        end = {"dateTime": f"{(ev.get('end') or ev['start'])[:16]}:00", "timeZone": zone_name()}
    return {
        "summary": ev["title"], "description": ev.get("notes") or "", "location": ev.get("location") or ev.get("meeting_url") or "",
        "start": start, "end": end, "recurrence": recurrence_rules(ev),
    }


def _outlook_recurrence(ev: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    kind = str(ev.get("recurrence") or "none")
    day = datetime.date.fromisoformat(ev["date"])
    patterns: Dict[str, Dict[str, Any]] = {
        "daily": {"type": "daily", "interval": 1},
        "weekly": {"type": "weekly", "interval": 1, "daysOfWeek": [_OUTLOOK_DAYS[int(d)] for d in ev.get("recurrence_days") or [day.weekday()]]},
        "monthly": {"type": "absoluteMonthly", "interval": 1, "dayOfMonth": day.day},
    }
    if kind not in patterns:
        return None
    until = str(ev.get("recurrence_until") or "")
    limit = {"type": "endDate", "startDate": ev["date"], "endDate": until} if until else {"type": "noEnd", "startDate": ev["date"]}
    return {"pattern": patterns[kind], "range": limit}


def _outlook_body(ev: Dict[str, Any]) -> Dict[str, Any]:
    all_day = bool(ev.get("all_day"))
    start = f"{ev['date']}T00:00" if all_day else ev["start"][:16]
    end = f"{day_after(ev.get('end') or ev['date'])}T00:00" if all_day else (ev.get("end") or ev["start"])[:16]
    return {
        "subject": ev["title"],
        "body": {"contentType": "Text", "content": ev.get("notes") or ""},
        "location": {"displayName": ev.get("location") or ev.get("meeting_url") or ""},
        "isAllDay": all_day,
        "start": {"dateTime": f"{start}:00", "timeZone": zone_name()},
        "end": {"dateTime": f"{end}:00", "timeZone": zone_name()},
        "recurrence": _outlook_recurrence(ev),
    }


def push(src: Dict[str, Any], ev: Dict[str, Any], token: str, remote_id: str = "") -> Dict[str, Any]:
    """Legt den Termin dort an oder aendert den schon angelegten."""
    from utils.safe_http import safe_http_request

    prov = str(src.get("provider") or "").lower()
    if prov == "caldav":
        headers = {"Content-Type": "text/calendar; charset=utf-8", **_basic_auth(src)}
        status, _, _ = safe_http_request(f"{src['url'].rstrip('/')}/{ev['id']}.ics", method="PUT", headers=headers, data=build_ics([ev]).encode("utf-8"), timeout=12.0)
        return {"pushed": True, "provider": prov, "status_code": status, "remote_id": ev["id"]}
    if prov not in ("google_oauth", "outlook_oauth"):
        return {"pushed": False, "reason": "read_only_ics_provider"}
    google = prov == "google_oauth"
    base = GOOGLE_EVENTS if google else f"{OUTLOOK}/events"
    status, _, raw = safe_http_request(
        f"{base}/{urllib.parse.quote(remote_id, safe='')}" if remote_id else base,
        method="PATCH" if remote_id else "POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        data=json.dumps(_google_body(ev) if google else _outlook_body(ev)).encode("utf-8"),
        timeout=12.0,
    )
    try:
        new_id = str(json.loads((raw or b"{}").decode("utf-8")).get("id") or "")
    except (ValueError, AttributeError):
        new_id = ""
    return {"pushed": 200 <= int(status) < 300, "provider": prov, "status_code": status, "remote_id": new_id or remote_id}


def remove(src: Dict[str, Any], remote_id: str, token: str) -> None:
    from utils.safe_http import safe_http_request

    prov = str(src.get("provider") or "").lower()
    if prov == "caldav":
        safe_http_request(f"{src['url'].rstrip('/')}/{remote_id}.ics", method="DELETE", headers=_basic_auth(src), timeout=12.0)
        return
    base = GOOGLE_EVENTS if prov == "google_oauth" else f"{OUTLOOK}/events"
    safe_http_request(f"{base}/{urllib.parse.quote(remote_id, safe='')}", method="DELETE", headers={"Authorization": f"Bearer {token}"}, timeout=12.0)
