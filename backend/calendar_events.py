"""
calendar_events.py
==================
Terminverwaltung, Wiederholungen, Feiertage und Einladungen.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import re
import uuid
from typing import Any, Dict, Iterator, List, Optional, Tuple

from archon.core.runtime import logger
from backend._mixin_protocols import CalendarMixinBase
from backend.calendar_ics import add_months, build_ics, local_now
from backend.module_registry import is_module_enabled


def _occurrence_days(ev: Dict[str, Any], rec: str, first: datetime.date, last: datetime.date) -> Iterator[datetime.date]:
    weekdays = [int(x) for x in (ev.get("recurrence_days") or []) if 0 <= int(x) <= 6]
    day, step = first, 0
    while day <= last and step < 20000:
        if not (rec == "weekly" and weekdays) or day.weekday() in weekdays:
            yield day
        step += 1
        if rec == "monthly":
            day = add_months(first, step)
        elif rec == "weekly" and not weekdays:
            day = first + datetime.timedelta(days=7 * step)
        elif rec in ("daily", "weekly"):
            day = first + datetime.timedelta(days=step)
        else:
            return


def _span_days(ev: Dict[str, Any]) -> int:
    try:
        return max(0, (datetime.date.fromisoformat(str(ev.get("end") or "")[:10]) - datetime.date.fromisoformat(str(ev.get("date"))[:10])).days)
    except ValueError:
        return 0


def _shifted_end(ev: Dict[str, Any], days: int) -> str:
    end = str(ev.get("end") or "")
    try:
        return (datetime.date.fromisoformat(end[:10]) + datetime.timedelta(days=days)).isoformat() + end[10:]
    except ValueError:
        return end


def busy_minutes(ev: Dict[str, Any]) -> Optional[Tuple[int, int]]:
    """Beginn und Ende in Minuten des Tages; ohne Ende gilt eine Stunde."""
    start = str(ev.get("time") or str(ev.get("start") or "")[11:16])
    if ev.get("all_day") or not re.match(r"^\d{2}:\d{2}$", start):
        return None
    begin = int(start[:2]) * 60 + int(start[3:5])
    end = str(ev.get("end") or "")
    if not re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}", end):
        return begin, begin + 60
    finish = int(end[11:13]) * 60 + int(end[14:16])
    return begin, 24 * 60 if end[:10] > str(ev.get("date") or "")[:10] else (finish if finish > begin else begin + 60)


class CalendarEventsMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    def create_event(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]:
        title = str(payload.get("title") or "").strip()
        start_raw = str(payload.get("start") or "").strip()
        date_str = str(payload.get("date") or (start_raw[:10] if start_raw else "")).strip()
        if not title or not date_str:
            raise ValueError("title und date/start sind erforderlich.")
        time_str = str(payload.get("time") or (start_raw[11:16] if len(start_raw) >= 16 else "")).strip()
        end_raw = str(payload.get("end") or "").strip()
        all_day = bool(payload.get("all_day", not bool(time_str) and "T" not in start_raw))
        if not start_raw:
            start_raw = f"{date_str[:10]}T{time_str}:00" if time_str and not all_day else date_str[:10]
        if not end_raw and not all_day and len(start_raw) >= 16:
            try:
                sdt = datetime.datetime.fromisoformat(start_raw[:19])
                end_raw = (sdt + datetime.timedelta(minutes=60)).isoformat(timespec="minutes")
            except Exception:
                end_raw = ""

        cid = self._active_cid(company_id or payload.get("company_id"))
        res_name = str(payload.get("resource") or "").strip()
        if res_name and not all_day and time_str and not payload.get("allow_conflict"):
            conflicts = self.check_resource_conflict(res_name, date_str[:10], start_raw, end_raw, company_id=cid)
            if conflicts:
                c0 = conflicts[0]
                raise ValueError(f"Ressourcen-Konflikt: '{res_name}' ist bereits belegt ({c0.get('title')} {c0.get('time')}).")
        ev = {
            "id": f"cal_{uuid.uuid4().hex[:8]}",
            "company_id": cid,
            "title": title,
            "date": date_str[:10],
            "time": time_str,
            "start": start_raw,
            "end": end_raw,
            "all_day": all_day,
            "category": str(payload.get("category") or "appointment"),
            "source": "custom",
            "location": str(payload.get("location") or "").strip(),
            "meeting_url": str(payload.get("meeting_url") or "").strip(),
            "attendees": str(payload.get("attendees") or "").strip(),
            "resource": str(payload.get("resource") or "").strip(),
            "reminder_min": 15 if payload.get("reminder_min") is None else int(payload["reminder_min"]),
            "recurrence": str(payload.get("recurrence") or "none").strip(),
            "recurrence_days": [int(x) for x in (payload.get("recurrence_days") or []) if str(x).isdigit()],
            "recurrence_until": str(payload.get("recurrence_until") or "").strip()[:10],
            "color": str(payload.get("color") or "").strip(),
            "trigger_workflow_id": str(payload.get("trigger_workflow_id") or "").strip(),
            "notes": str(payload.get("notes") or ""),
            "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        with self._lock:
            events = self._load_custom()
            events.append(ev)
            self._save_custom(events)
        self._auto_writeback(ev)
        try:
            from backend.workflow_scheduler import dispatch_workflow_event
            dispatch_workflow_event(
                source="calendar",
                event_type="created",
                title=str(ev["title"]),
                summary=f"Datum: {ev['date']} {ev['time']} | Kategorie: {ev['category']}",
                payload={"event_id": ev["id"], "date": ev["date"], "time": ev["time"], "trigger_workflow_id": ev["trigger_workflow_id"]},
                correlation_id=f"cal-create-{ev['id']}",
            )
        except Exception as exc:
            logger.debug(f"[Calendar] Event-Bus-Benachrichtigung (create) uebersprungen: {exc}")
        return ev

    def update_event(self, event_id: str, payload: Dict[str, Any], company_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        cid = self._active_cid(company_id)
        occ_date = str(payload.get("occurrence_date") or "").strip()[:10]
        with self._lock:
            events = self._load_custom()
            updated = None
            for ev in events:
                if ev.get("id") == event_id and (ev.get("company_id") in (None, "", cid) or company_id is None):
                    if occ_date:
                        overrides = ev.setdefault("occurrence_overrides", {})
                        ov = overrides.setdefault(occ_date, {})
                        for field in ("title", "start", "end", "date", "time", "category", "location", "meeting_url", "resource", "notes"):
                            if field in payload and payload[field] is not None:
                                ov[field] = str(payload[field]).strip() if field != "notes" else str(payload[field])
                        if payload.get("start"):
                            ov["date"] = str(payload["start"])[:10]
                            if len(str(payload["start"])) >= 16:
                                ov["time"] = str(payload["start"])[11:16]
                        ev["updated_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
                        updated = ev
                        break

                    for field in ("title", "start", "end", "date", "time", "category", "location", "meeting_url", "attendees", "resource", "recurrence", "recurrence_until", "color", "trigger_workflow_id", "notes"):
                        if field in payload and payload[field] is not None:
                            ev[field] = str(payload[field]).strip() if field != "notes" else str(payload[field])
                    if "recurrence_days" in payload and isinstance(payload["recurrence_days"], list):
                        ev["recurrence_days"] = [int(x) for x in payload["recurrence_days"] if str(x).isdigit()]
                    if "rsvp_status" in payload and isinstance(payload["rsvp_status"], dict):
                        ev["rsvp_status"] = payload["rsvp_status"]
                    if "all_day" in payload:
                        ev["all_day"] = bool(payload["all_day"])
                    if "reminder_min" in payload and payload["reminder_min"] is not None:
                        ev["reminder_min"] = int(payload["reminder_min"])
                    if payload.get("start"):
                        ev["date"] = str(payload["start"])[:10]
                        if len(str(payload["start"])) >= 16 and not ev.get("all_day"):
                            ev["time"] = str(payload["start"])[11:16]
                    res_chk = str(ev.get("resource") or "").strip()
                    if res_chk and not ev.get("all_day") and ev.get("time") and not payload.get("allow_conflict"):
                        conflicts = self.check_resource_conflict(
                            res_chk, ev["date"], ev.get("start") or "", ev.get("end") or "", exclude_id=ev["id"], company_id=cid
                        )
                        if conflicts:
                            c0 = conflicts[0]
                            raise ValueError(f"Ressourcen-Konflikt: '{res_chk}' ist bereits belegt ({c0.get('title')} {c0.get('time')}).")
                    ev["updated_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
                    updated = ev
                    break
            if updated:
                self._save_custom(events)
                try:
                    from backend.workflow_scheduler import dispatch_workflow_event
                    dispatch_workflow_event(
                        source="calendar",
                        event_type="updated",
                        title=updated["title"],
                        summary=f"Aktualisiert: {updated['date']} {updated.get('time', '')}",
                        payload={"event_id": updated["id"], "date": updated["date"], "time": updated.get("time", "")},
                    )
                except Exception as exc:
                    logger.debug(f"[Calendar] Event-Bus-Benachrichtigung (update) uebersprungen: {exc}")
                self._auto_writeback(updated)
            return updated

    def delete_event(self, event_id: str, company_id: Optional[str] = None, occurrence_date: Optional[str] = None) -> bool:
        cid = self._active_cid(company_id)
        occ = str(occurrence_date or "").strip()[:10]
        with self._lock:
            events = self._load_custom()
            if occ:
                for ev in events:
                    if ev.get("id") == event_id and (ev.get("company_id") in (None, "", cid) or company_id is None):
                        ex = ev.setdefault("excluded_dates", [])
                        if occ not in ex:
                            ex.append(occ)
                        self._save_custom(events)
                        return True
                return False
            new_events = [
                e for e in events
                if not (e.get("id") == event_id and (e.get("company_id") in (None, "", cid) or company_id is None))
            ]
            if len(new_events) == len(events):
                return False
            self._save_custom(new_events)
        for gone in events:
            if gone not in new_events:
                self._remove_from_sources(gone)
        return True

    def send_invites(self, event_id: str, company_id: Optional[str] = None) -> Dict[str, Any]:
        with self._lock:
            events = self._load_custom()
            ev = next((e for e in events if e.get("id") == event_id), None)
            if not ev:
                raise KeyError("event_not_found")
            attendees = [a.strip() for a in str(ev.get("attendees") or "").split(",") if "@" in a]
            if not attendees:
                raise ValueError("no_valid_attendees")
            rsvp = ev.setdefault("rsvp_status", {})
            for a in attendees:
                rsvp.setdefault(a, "pending")
            self._save_custom(events)

        ics_body = build_ics([ev], method="REQUEST", attendees=attendees)
        draft_ids = []
        draft_error = None
        try:
            from backend.email_draft_engine import email_draft_engine
            for a in attendees:
                d = email_draft_engine.create_draft(
                    recipient=a,
                    subject=f"Einladung: {ev['title']} ({ev['date']} {ev.get('time', '')})",
                    body_text=(
                        f"Hallo,\n\nhiermit lade ich dich zum Termin '{ev['title']}' ein.\n"
                        f"Datum: {ev['date']} {ev.get('time', '')}\n"
                        f"Ort/Link: {ev.get('meeting_url') or ev.get('location') or '-'}\n\n"
                        f"--- .ics Kalendereinladung ---\n{ics_body}"
                    ),
                    source_task_id=event_id,
                )
                # create_draft() liefert 'draft_id', nicht 'id' (Audit 23.11.2026).
                draft_id = (d or {}).get("draft_id") if isinstance(d, dict) else None
                if draft_id:
                    draft_ids.append(draft_id)
        except Exception as exc:
            draft_error = str(exc)
            logger.warning(f"[Calendar] Einladungs-E-Mail-Entwurf fehlgeschlagen ({event_id}): {exc}")
        return {
            "event_id": event_id,
            "attendees": attendees,
            "rsvp_status": ev["rsvp_status"],
            "draft_ids": draft_ids,
            "draft_error": draft_error,
            "ics": ics_body,
        }

    def update_rsvp(self, event_id: str, email: str, status: str) -> Dict[str, Any]:
        st = status if status in ("pending", "accepted", "declined", "tentative") else "pending"
        with self._lock:
            events = self._load_custom()
            ev = next((e for e in events if e.get("id") == event_id), None)
            if not ev:
                raise KeyError("event_not_found")
            rsvp = ev.setdefault("rsvp_status", {})
            rsvp[email.strip()] = st
            self._save_custom(events)
            return {"event_id": event_id, "rsvp_status": rsvp}

    def _expand_recurring(self, ev: Dict[str, Any], start_date: Optional[str], end_date: Optional[str]) -> List[Dict[str, Any]]:
        rec = str(ev.get("recurrence") or "none").lower()
        if rec in ("", "none") or not start_date or not end_date:
            return [ev]
        try:
            base_d = datetime.date.fromisoformat(str(ev.get("date") or "")[:10])
            win_s = datetime.date.fromisoformat(start_date[:10])
            win_e = datetime.date.fromisoformat(end_date[:10])
            until_raw = str(ev.get("recurrence_until") or "").strip()[:10]
            until = datetime.date.fromisoformat(until_raw) if until_raw else None
        except Exception:
            return [ev]

        ex_dates = set(ev.get("excluded_dates") or [])
        overrides = ev.get("occurrence_overrides") or {}
        # Verschobene Einzeltermine koennen aus dem Nachbarzeitraum hereinrutschen; gefiltert wird danach.
        reach = datetime.timedelta(days=62 if overrides else _span_days(ev))
        out: List[Dict[str, Any]] = []
        for day in _occurrence_days(ev, rec, base_d, min(win_e + reach, until) if until else win_e + reach):
            d_iso = day.isoformat()
            if day < win_s - reach or d_iso in ex_dates:
                continue
            clone = dict(ev)
            clone["date"] = d_iso
            clone["start"] = f"{d_iso}T{clone['time']}" if clone.get("time") else d_iso
            clone["end"] = _shifted_end(ev, (day - base_d).days)
            clone["occurrence_date"] = d_iso
            clone["series_start"] = base_d.isoformat()
            if isinstance(overrides.get(d_iso), dict):
                clone.update(overrides[d_iso])
            if day != base_d:
                clone["id"] = f"{ev['id']}__occ_{d_iso}"
                clone["parent_id"] = ev["id"]
            out.append(clone)
        return out

    def _easter_sunday(self, year: int) -> datetime.date:
        a = year % 19
        b = year // 100
        c = year % 100
        d = b // 4
        e = b % 4
        f = (b + 8) // 25
        g = (b - f + 1) // 3
        h = (19 * a + b - d - g + 15) % 30
        i = c // 4
        k = c % 4
        l = (32 + 2 * e + 2 * i - h - k) % 7  # noqa: E741
        m = (a + 11 * h + 22 * l) // 451
        month = (h + l - 7 * m + 114) // 31
        day = ((h + l - 7 * m + 114) % 31) + 1
        return datetime.date(year, month, day)

    def _collect_german_holidays(self, start_date: Optional[str], end_date: Optional[str], state: str = "BY") -> List[Dict[str, Any]]:
        st = (state or "BY").upper()
        try:
            y_start = int((start_date or datetime.date.today().isoformat())[:4])
            y_end = int((end_date or datetime.date.today().isoformat())[:4])
        except Exception:
            y_start = y_end = datetime.date.today().year

        out: List[Dict[str, Any]] = []
        for year in range(y_start, min(y_end + 1, y_start + 3)):
            easter = self._easter_sunday(year)
            items = [
                (datetime.date(year, 1, 1), "Neujahr"),
                (easter - datetime.timedelta(days=2), "Karfreitag"),
                (easter + datetime.timedelta(days=1), "Ostermontag"),
                (datetime.date(year, 5, 1), "Tag der Arbeit"),
                (easter + datetime.timedelta(days=39), "Christi Himmelfahrt"),
                (easter + datetime.timedelta(days=50), "Pfingstmontag"),
                (datetime.date(year, 10, 3), "Tag der Deutschen Einheit"),
                (datetime.date(year, 12, 25), "1. Weihnachtstag"),
                (datetime.date(year, 12, 26), "2. Weihnachtstag"),
            ]
            if st in ("BW", "BY", "ST"):
                items.append((datetime.date(year, 1, 6), "Heilige Drei Könige"))
            if st in ("BW", "BY", "HE", "NW", "RP", "SL"):
                items.append((easter + datetime.timedelta(days=60), "Fronleichnam"))
            if st in ("BY", "SL"):
                items.append((datetime.date(year, 8, 15), "Mariä Himmelfahrt"))
            if st in ("BB", "HB", "HH", "MV", "NI", "SH", "SN", "ST", "TH"):
                items.append((datetime.date(year, 10, 31), "Reformationstag"))
            if st in ("BW", "BY", "NW", "RP", "SL"):
                items.append((datetime.date(year, 11, 1), "Allerheiligen"))
            if st == "BE":
                items.append((datetime.date(year, 3, 8), "Internationaler Frauentag"))

            for d_obj, label in items:
                d_iso = d_obj.isoformat()
                out.append({
                    "id": f"hol_{st}_{d_iso}",
                    "title": f"{label} ({st})",
                    "date": d_iso,
                    "time": "",
                    "start": d_iso,
                    "all_day": True,
                    "category": "holiday",
                    "source": "holiday",
                    "color": "#64748b",
                })
        return out

    def find_focus_slots(self, duration_min: int = 90, days_ahead: int = 5) -> List[Dict[str, Any]]:
        now = local_now()
        today = now.date()
        end_d = today + datetime.timedelta(days=days_ahead)
        busy = self.list_events(start_date=today.isoformat(), end_date=end_d.isoformat())
        busy_by_day: Dict[str, List[tuple]] = {}
        for ev in busy:
            d = str(ev.get("date") or "")[:10]
            span = busy_minutes(ev)
            if d and span:
                busy_by_day.setdefault(d, []).append(span)
        slots: List[Dict[str, Any]] = []
        for offset in range(days_ahead + 1):
            day = today + datetime.timedelta(days=offset)
            if day.weekday() >= 5:
                continue
            d_str = day.isoformat()
            intervals = busy_by_day.get(d_str, [])
            for start_m in range(9 * 60, 17 * 60 - duration_min + 1, 30):
                end_m = start_m + duration_min
                if offset == 0 and start_m < now.hour * 60 + now.minute:
                    continue
                if not any(not (end_m <= bs or start_m >= be) for bs, be in intervals):
                    slots.append({
                        "date": d_str,
                        "start": f"{d_str}T{start_m // 60:02d}:{start_m % 60:02d}",
                        "end": f"{d_str}T{end_m // 60:02d}:{end_m % 60:02d}",
                        "label": f"{d_str} · {start_m // 60:02d}:{start_m % 60:02d}–{end_m // 60:02d}:{end_m % 60:02d}",
                    })
                    break
        return slots

    def find_overlaps(self, start: str, end: str, exclude_id: str = "", company_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """Eigene und verbundene Termine, die in denselben Zeitraum fallen."""
        wanted = busy_minutes({"start": start, "end": end, "date": start[:10]})
        if not wanted or len(start) < 16:
            return []
        out = []
        for source in ("custom", "external"):
            for ev in self.list_events(start_date=start[:10], end_date=start[:10], source=source, company_id=company_id):
                span = busy_minutes(ev) if str(ev.get("date")) == start[:10] else None
                same = exclude_id and exclude_id in (ev.get("id"), ev.get("parent_id"))
                if span and not same and wanted[0] < span[1] and wanted[1] > span[0]:
                    out.append(ev)
        return out

    def list_events(
        self,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        source: str = "all",
        company_id: Optional[str] = None,
        holiday_state: str = "BY",
    ) -> List[Dict[str, Any]]:
        cid = self._active_cid(company_id)
        events: List[Dict[str, Any]] = []
        if source in ("all", "custom"):
            for ev in self._load_custom():
                if ev.get("company_id") in (None, "", cid) or company_id is None:
                    events.extend(self._expand_recurring(ev, start_date, end_date))
        if source in ("all", "kanban"):
            events.extend(self._collect_kanban_deadlines())
        if source in ("all", "erp") and is_module_enabled("erp_alpha"):
            events.extend(self._collect_erp_due_dates(company_id=cid))
        if source in ("all", "n8n"):
            events.extend(self._collect_n8n_routines(start_date, end_date))
        if source in ("all", "workflow"):
            events.extend(self._collect_workflow_schedules())
        if source in ("all", "external"):
            for ev in self._load_external_events():
                events.extend(self._expand_recurring(ev, start_date, end_date))
        if source in ("all", "holiday"):
            events.extend(self._collect_german_holidays(start_date, end_date, state=holiday_state))
        if source in ("all", "school_holiday"):
            events.extend(self._collect_school_holidays(start_date, end_date, state=holiday_state))

        filtered: List[Dict[str, Any]] = []
        for ev in events:
            d = str(ev.get("date") or "")[:10]
            if start_date and d and max(d, str(ev.get("end") or "")[:10]) < start_date[:10]:
                continue
            if end_date and d and d > end_date[:10]:
                continue
            filtered.append(ev)

        filtered.sort(key=lambda x: (str(x.get("date") or ""), str(x.get("time") or "")))
        return filtered
