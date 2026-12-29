"""
calendar_booking.py
===================
Buchungstypen, Slots und oeffentliche Buchungen.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import json
import os
from typing import Any, Dict, List, Optional

from archon.core.runtime import logger
from backend._mixin_protocols import CalendarMixinBase
from backend.calendar_ics import local_now


class CalendarBookingMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    def _booking_types_path(self) -> str:
        cfg = os.path.join(os.path.dirname(self.data_dir), "config")
        os.makedirs(cfg, exist_ok=True)
        return os.path.join(cfg, "calendar_booking_types.json")

    def list_booking_types(self) -> List[Dict[str, Any]]:
        defaults = [
            {
                "slug": "intro-15",
                "title": "15-Min Intro Call",
                "duration_min": 15,
                "buffer_before_min": 5,
                "buffer_after_min": 5,
                "max_per_day": 6,
                "brand_name": "Archon OS",
                "brand_color": "#0ea5e9",
                "welcome_text": "Kurzes 15-Minuten-Kennenlernen.",
            },
            {
                "slug": "mein-termin",
                "title": "30-Min Beratung",
                "duration_min": 30,
                "buffer_before_min": 10,
                "buffer_after_min": 10,
                "max_per_day": 4,
                "brand_name": "Archon OS",
                "brand_color": "#6366f1",
                "welcome_text": "Wähle einen passenden 30-Minuten-Termin.",
            },
            {
                "slug": "workshop-60",
                "title": "60-Min Deep-Dive Workshop",
                "duration_min": 60,
                "buffer_before_min": 15,
                "buffer_after_min": 15,
                "max_per_day": 2,
                "brand_name": "Archon OS",
                "brand_color": "#10b981",
                "welcome_text": "Ausführliche Strategie- & Architektur-Session.",
            },
        ]
        p = self._booking_types_path()
        if not os.path.isfile(p):
            return defaults
        try:
            with open(p, "r", encoding="utf-8") as f:
                rows = json.load(f)
            return rows if isinstance(rows, list) and rows else defaults
        except Exception:
            return defaults

    def get_booking_type(self, slug: str) -> Dict[str, Any]:
        items = self.list_booking_types()
        found = next((x for x in items if x.get("slug") == slug), None)
        if found:
            return found
        return {
            "slug": slug or "mein-termin",
            "title": f"Termin ({slug})",
            "duration_min": 30,
            "buffer_before_min": 0,
            "buffer_after_min": 0,
            "max_per_day": 8,
            "brand_name": "Archon OS",
            "brand_color": "#6366f1",
            "welcome_text": "Wähle einen freien Zeitslot.",
        }

    def upsert_booking_type(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        slug = str(payload.get("slug") or "").strip().lower().replace(" ", "-")
        if not slug:
            raise ValueError("slug erforderlich")
        raw_tm = payload.get("team_members")
        if isinstance(raw_tm, str):
            team_members = [x.strip() for x in raw_tm.split(",") if x.strip()]
        elif isinstance(raw_tm, list):
            team_members = [str(x).strip() for x in raw_tm if str(x).strip()]
        else:
            team_members = []
        raw_q = payload.get("questions")
        if isinstance(raw_q, str):
            questions = [x.strip() for x in raw_q.split(",") if x.strip()]
        elif isinstance(raw_q, list):
            questions = [str(x).strip() for x in raw_q if str(x).strip()]
        else:
            questions = []
        item = {
            "slug": slug,
            "title": str(payload.get("title") or slug).strip(),
            "duration_min": max(15, min(240, int(payload.get("duration_min") or 30))),
            "buffer_before_min": max(0, min(60, int(payload.get("buffer_before_min") or 0))),
            "buffer_after_min": max(0, min(60, int(payload.get("buffer_after_min") or 0))),
            "max_per_day": max(1, min(24, int(payload.get("max_per_day") or 4))),
            "brand_name": str(payload.get("brand_name") or "Archon OS").strip(),
            "brand_color": str(payload.get("brand_color") or "#6366f1").strip(),
            "welcome_text": str(payload.get("welcome_text") or "").strip(),
            "team_members": team_members,
            "price_eur": max(0.0, float(payload.get("price_eur") or 0)),
            "questions": questions,
        }
        with self._lock:
            items = self.list_booking_types()
            idx = next((i for i, x in enumerate(items) if x.get("slug") == slug), -1)
            if idx >= 0:
                items[idx] = item
            else:
                items.append(item)
            p = self._booking_types_path()
            tmp = f"{p}.tmp.{os.getpid()}"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(items, f, ensure_ascii=False, indent=2)
            os.replace(tmp, p)
        return item

    def delete_booking_type(self, slug: str) -> bool:
        with self._lock:
            items = self.list_booking_types()
            filtered = [x for x in items if x.get("slug") != slug]
            if len(filtered) == len(items):
                return False
            p = self._booking_types_path()
            tmp = f"{p}.tmp.{os.getpid()}"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(filtered, f, ensure_ascii=False, indent=2)
            os.replace(tmp, p)
            return True

    def get_booking_slots_for_slug(self, slug: str, duration_min: Optional[int] = None) -> List[Dict[str, Any]]:
        bt = self.get_booking_type(slug)
        dur = int(duration_min or bt.get("duration_min") or 30)
        buf_b = int(bt.get("buffer_before_min") or 0)
        buf_a = int(bt.get("buffer_after_min") or 0)
        max_per_day = int(bt.get("max_per_day") or 8)

        now = local_now()
        today = now.date()
        end_d = today + datetime.timedelta(days=7)
        evs = self.list_events(start_date=today.isoformat(), end_date=end_d.isoformat())

        def _parse_hhmm(val: str) -> Optional[int]:
            t = val[11:16] if "T" in val else val[:5]
            if ":" not in t:
                return None
            try:
                h, m = t.split(":")
                return int(h) * 60 + int(m)
            except Exception:
                return None

        slots: List[Dict[str, Any]] = []
        for offset in range(0, 8):
            cur_d = today + datetime.timedelta(days=offset)
            if cur_d.weekday() >= 5:
                continue
            d_iso = cur_d.isoformat()
            day_evs = [e for e in evs if e.get("date") == d_iso and e.get("source") not in ("holiday", "school_holiday")]
            booked_count = sum(1 for e in day_evs if f"Buchung ({slug})" in str(e.get("title") or ""))
            if booked_count >= max_per_day:
                continue

            busy_ranges: List[tuple] = []
            for e in day_evs:
                if e.get("all_day"):
                    continue
                s_m = _parse_hhmm(e.get("time") or str(e.get("start") or ""))
                if s_m is None:
                    continue
                e_m = _parse_hhmm(str(e.get("end") or "")) or (s_m + 60)
                if e_m <= s_m:
                    e_m = s_m + 60
                busy_ranges.append((s_m, e_m))

            for cand_s in range(9 * 60, 17 * 60 - dur + 1, 30):
                cand_e = cand_s + dur
                if offset == 0 and cand_s <= now.hour * 60 + now.minute:
                    continue
                chk_s = cand_s - buf_b
                chk_e = cand_e + buf_a
                if any(not (chk_e <= bs or chk_s >= be) for bs, be in busy_ranges):
                    continue
                slots.append({
                    "date": d_iso,
                    "start": f"{d_iso}T{cand_s // 60:02d}:{cand_s % 60:02d}",
                    "end": f"{d_iso}T{cand_e // 60:02d}:{cand_e % 60:02d}",
                    "duration_min": dur,
                })
        return slots[:32]

    def _next_round_robin_member(self, slug: str, members: List[str], date_str: str, start_str: str, end_str: str) -> str:
        if not members:
            return ""
        rr_path = os.path.join(self.data_dir, "booking_rr_cursor.json")
        state: Dict[str, int] = {}
        if os.path.isfile(rr_path):
            try:
                with open(rr_path, "r", encoding="utf-8") as f:
                    state = json.load(f) or {}
            except Exception:
                state = {}
        idx = int(state.get(slug, 0)) % len(members)
        chosen = ""
        for step in range(len(members)):
            cand = members[(idx + step) % len(members)]
            if not self.check_resource_conflict(cand, date_str, start_str, end_str):
                chosen = cand
                state[slug] = (idx + step + 1) % len(members)
                break
        if not chosen:
            chosen = members[idx]
            state[slug] = (idx + 1) % len(members)
        try:
            tmp = f"{rr_path}.tmp.{os.getpid()}"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(state, f)
            os.replace(tmp, rr_path)
        except OSError as exc:
            logger.warning(f"[Calendar] Round-Robin-Zustand konnte nicht gespeichert werden: {exc}")
        return chosen

    def book_public_slot(self, slug: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        name = str(payload.get("name") or "").strip()
        email = str(payload.get("email") or "").strip()
        start = str(payload.get("start") or "").strip()
        end = str(payload.get("end") or "").strip()
        if not name or not start:
            raise ValueError("name und start erforderlich")
        bt = self.get_booking_type(slug)
        price = float(bt.get("price_eur") or 0)
        pay_ref = str(payload.get("payment_reference") or "").strip()
        if price > 0 and not pay_ref:
            raise ValueError(f"Bezahlung erforderlich ({price:.2f} EUR). Bitte Payment-Referenz bestaetigen.")
        d_iso = start[:10]
        day_evs = self.list_events(start_date=d_iso, end_date=d_iso, source="custom")
        booked_count = sum(1 for e in day_evs if f"Buchung ({slug})" in str(e.get("title") or ""))
        if booked_count >= int(bt.get("max_per_day") or 8):
            raise ValueError(f"Tageslimit ({bt.get('max_per_day')}) fuer '{slug}' am {d_iso} erreicht.")
        if not bt.get("team_members") and self.find_overlaps(start, end):
            raise ValueError("Dieser Termin ist inzwischen vergeben. Bitte waehle einen anderen.")
        members = [str(m).strip() for m in (bt.get("team_members") or []) if str(m).strip()]
        assigned = self._next_round_robin_member(slug, members, d_iso, start, end) if members else ""
        answers_raw = payload.get("answers")
        answers: Dict[str, Any] = answers_raw if isinstance(answers_raw, dict) else {}
        ans_text = " | ".join(f"{k}: {v}" for k, v in answers.items() if str(v).strip())
        extra = []
        if assigned:
            extra.append(f"Zuweisung (Round-Robin): {assigned}")
        if price > 0:
            extra.append(f"Bezahlt: {price:.2f} EUR (Ref: {pay_ref})")
        if ans_text:
            extra.append(f"Fragebogen: {ans_text}")
        ev = self.create_event({
            "title": f"Buchung ({slug}): {name}",
            "start": start,
            "end": end,
            "date": d_iso,
            "time": start[11:16] if len(start) >= 16 else "09:00",
            "attendees": email,
            "resource": assigned,
            "allow_conflict": True,
            "category": "appointment",
            "notes": f"Oeffentliche Terminbuchung ueber Link '{slug}' von {name} ({email}). {payload.get('notes') or ''} {' | '.join(extra)}".strip(),
        })
        try:
            from backend.workflow_scheduler import dispatch_workflow_event
            dispatch_workflow_event(
                source="calendar",
                event_type="booking_created",
                title=ev["title"],
                summary=f"Gebucht von {name} ({email}) am {ev['date']} {ev['time']}",
                payload={"event_id": ev["id"], "slug": slug, "email": email},
                correlation_id=f"book-{ev['id']}",
            )
        except Exception as exc:
            logger.debug(f"[Calendar] Buchungs-Event-Dispatch uebersprungen: {exc}")
        return ev
