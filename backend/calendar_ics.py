"""Kalenderdateien (ICS) lesen und schreiben, Uhrzeiten immer in der Zeit des Nutzers."""

from __future__ import annotations

import calendar
import datetime
import os
import re
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from archon.core.runtime import logger

_DAYS = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")
_FREQ = {"DAILY": "daily", "WEEKLY": "weekly", "MONTHLY": "monthly"}


def local_zone() -> datetime.tzinfo:
    """Der Container laeuft auf UTC, Termine meinen die Uhrzeit des Nutzers."""
    name = os.environ.get("ARCHON_LOCAL_TZ", "").strip() or "Europe/Berlin"
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        logger.error("[Calendar] Zeitzone '%s' unbekannt, es gilt UTC.", name)
        return datetime.timezone.utc


def zone_name() -> str:
    return getattr(local_zone(), "key", "UTC")


def local_now() -> datetime.datetime:
    return datetime.datetime.now(local_zone()).replace(tzinfo=None)


def to_local(value: str) -> str:
    """ISO-Zeit mit Zone wird Ortszeit ``JJJJ-MM-TTTHH:MM``; ohne Zone bleibt sie stehen."""
    text = str(value or "").strip()
    try:
        moment = datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return text[:16]
    if moment.tzinfo is not None:
        moment = moment.astimezone(local_zone())
    return moment.strftime("%Y-%m-%dT%H:%M")


def _unescape(value: str) -> str:
    return re.sub(r"\\([nN,;\\])", lambda m: "\n" if m.group(1) in "nN" else m.group(1), value)


def _escape(value: Any) -> str:
    return re.sub(r"([\\,;])", r"\\\1", str(value or "")).replace("\r\n", "\n").replace("\n", "\\n")


def _moment(value: str, params: str) -> Tuple[str, bool]:
    """(Ortszeit oder Datum, ganztaegig)."""
    m = re.match(r"^(\d{4})-?(\d{2})-?(\d{2})(?:T(\d{2}):?(\d{2}))?", value.strip())
    if not m:
        return "", False
    day = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    if m.group(4) is None:
        return day, True
    text = f"{day}T{m.group(4)}:{m.group(5)}"
    if value.strip().endswith("Z"):
        return to_local(f"{text}:00+00:00"), False
    zone = re.search(r"TZID=\"?([^;:\"]+)", params)
    if zone:
        try:
            aware = datetime.datetime.fromisoformat(text).replace(tzinfo=ZoneInfo(zone.group(1)))
            return to_local(aware.isoformat()), False
        except (ZoneInfoNotFoundError, ValueError):
            logger.debug("[Calendar] Zeitzone %s unbekannt, Uhrzeit bleibt.", zone.group(1))
    return text, False


def _rule(value: str) -> Dict[str, Any]:
    parts = dict(p.split("=", 1) for p in value.split(";") if "=" in p)
    kind = _FREQ.get(parts.get("FREQ", "").upper())
    if not kind or parts.get("INTERVAL", "1") != "1":
        return {}
    out: Dict[str, Any] = {"recurrence": kind}
    days = [d for d in parts.get("BYDAY", "").upper().split(",") if d in _DAYS]
    if kind == "weekly" and days:
        out["recurrence_days"] = [_DAYS.index(d) for d in days]
    until = re.match(r"^(\d{4})(\d{2})(\d{2})", parts.get("UNTIL", ""))
    if until:
        out["recurrence_until"] = "-".join(until.groups())
    if parts.get("COUNT", "").isdigit():
        out["count"] = int(parts["COUNT"])
    return out


def _until_from_count(ev: Dict[str, Any]) -> None:
    count = ev.pop("count", 0)
    if not count:
        return
    day = datetime.date.fromisoformat(ev["start"][:10])
    if ev["recurrence"] == "monthly":
        ev["recurrence_until"] = add_months(day, count - 1).isoformat()
        return
    days = ev.get("recurrence_days") or ([day.weekday()] if ev["recurrence"] == "weekly" else list(range(7)))
    while count > 1:
        day += datetime.timedelta(days=1)
        count -= 1 if day.weekday() in days else 0
    ev["recurrence_until"] = day.isoformat()


def add_months(day: datetime.date, months: int) -> datetime.date:
    """Der 31. bleibt der 31., in kurzen Monaten gilt der letzte Tag."""
    index = day.year * 12 + day.month - 1 + months
    year, month = divmod(index, 12)
    return datetime.date(year, month + 1, min(day.day, calendar.monthrange(year, month + 1)[1]))


def _finish(ev: Dict[str, Any]) -> Dict[str, Any]:
    if ev["all_day"] and len(ev.get("end") or "") == 10 and ev["end"] > ev["start"]:
        # In ICS zaehlt der letzte Tag nicht mehr mit.
        ev["end"] = (datetime.date.fromisoformat(ev["end"]) - datetime.timedelta(days=1)).isoformat()
    if ev.get("recurrence"):
        _until_from_count(ev)
    return ev


def parse_ics(text: str) -> List[Dict[str, Any]]:
    """Termine einer Kalenderdatei mit Titel, Ort, Notiz, Ende und einfacher Wiederholung."""
    lines = re.sub(r"\r?\n[ \t]", "", text or "").splitlines()
    events: List[Dict[str, Any]] = []
    cur: Optional[Dict[str, Any]] = None
    nested = 0
    for line in lines:
        upper = line.strip().upper()
        if upper == "BEGIN:VEVENT":
            cur, nested = {"title": "", "excluded_dates": []}, 0
        elif upper == "END:VEVENT" and cur is not None:
            if cur.get("start"):
                events.append(_finish(cur))
            cur = None
        elif cur is None:
            continue
        elif upper.startswith("BEGIN:"):
            nested += 1
        elif upper.startswith("END:"):
            nested -= 1
        elif nested == 0:
            _read_property(cur, line)
    return events


def _read_property(cur: Dict[str, Any], line: str) -> None:
    m = re.match(r'^([A-Za-z-]+)((?:;[^:;="]+=(?:"[^"]*"|[^:;"]*))*):(.*)$', line)
    if not m:
        return
    key, params, value = m.group(1).upper(), m.group(2), m.group(3)
    if key == "DTSTART":
        cur["start"], cur["all_day"] = _moment(value, params)
    elif key == "DTEND":
        cur["end"] = _moment(value, params)[0]
    elif key == "RRULE":
        cur.update(_rule(value))
    elif key == "EXDATE":
        cur["excluded_dates"].extend(_moment(v, params)[0][:10] for v in value.split(","))
    else:
        name = {"UID": "uid", "SUMMARY": "title", "LOCATION": "location", "DESCRIPTION": "notes"}.get(key)
        if name:
            cur[name] = _unescape(value).strip()


def _stamp(value: str) -> str:
    return re.sub(r"[-:]", "", value[:16]) + "00"


def recurrence_rules(ev: Dict[str, Any]) -> List[str]:
    kind = str(ev.get("recurrence") or "none").upper()
    if kind.lower() not in _FREQ.values():
        return []
    rule = f"RRULE:FREQ={kind}"
    if kind == "WEEKLY" and ev.get("recurrence_days"):
        rule += ";BYDAY=" + ",".join(_DAYS[int(d)] for d in ev["recurrence_days"])
    if ev.get("recurrence_until"):
        rule += f";UNTIL={str(ev['recurrence_until']).replace('-', '')}T235959Z"
    rules = [rule]
    clock = f"T{ev['time'].replace(':', '')}00" if ev.get("time") else ""
    for day in ev.get("excluded_dates") or []:
        rules.append(f"EXDATE;TZID={zone_name()}:{day.replace('-', '')}{clock}" if clock else f"EXDATE;VALUE=DATE:{day.replace('-', '')}")
    return rules


def day_after(value: str) -> str:
    return (datetime.date.fromisoformat(value[:10]) + datetime.timedelta(days=1)).isoformat()


def build_ics(events: List[Dict[str, Any]], method: str = "", attendees: Optional[List[str]] = None) -> str:
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Archon OS//Calendar//DE"]
    if method:
        lines.append(f"METHOD:{method}")
    for ev in events:
        start = str(ev.get("start") or ev.get("date") or "")
        end = str(ev.get("end") or start)
        lines += ["BEGIN:VEVENT", f"UID:{ev.get('id')}@archon.local", f"DTSTAMP:{now}", f"SUMMARY:{_escape(ev.get('title'))}"]
        if ev.get("all_day") or len(start) < 16:
            lines += [f"DTSTART;VALUE=DATE:{start[:10].replace('-', '')}", f"DTEND;VALUE=DATE:{day_after(end or start).replace('-', '')}"]
        else:
            zone = zone_name()
            lines += [f"DTSTART;TZID={zone}:{_stamp(start)}", f"DTEND;TZID={zone}:{_stamp(end if len(end) >= 16 else start)}"]
        lines += recurrence_rules(ev)
        place = ev.get("location") or ev.get("meeting_url")
        lines += [f"LOCATION:{_escape(place)}"] if place else []
        lines += [f"DESCRIPTION:{_escape(ev['notes'])}"] if ev.get("notes") else []
        lines += [f"ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:{a}" for a in attendees or []]
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"
