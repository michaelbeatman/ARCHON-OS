"""
calendar_intelligence.py
========================
Natuerlichsprachliche Kalenderbefehle und Writeback.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, Optional

from archon.core.runtime import logger


from backend._mixin_protocols import CalendarMixinBase


class CalendarIntelligenceMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    def parse_and_create_quick_add(self, text: str, company_id: Optional[str] = None) -> Dict[str, Any]:
        import re

        raw = str(text or "").strip()
        if not raw:
            raise ValueError("Text fuer Quick-Add fehlt.")
        low = raw.lower()
        today = datetime.date.today()
        target_date = today

        if re.search(r"\b(uebermorgen|übermorgen)\b", low):
            target_date = today + datetime.timedelta(days=2)
        elif re.search(r"\b(morgen|tomorrow)\b", low):
            target_date = today + datetime.timedelta(days=1)
        elif re.search(r"\b(heute|today)\b", low):
            target_date = today
        else:
            wd_map = {"montag": 0, "dienstag": 1, "mittwoch": 2, "donnerstag": 3, "freitag": 4, "samstag": 5, "sonntag": 6}
            for wname, widx in wd_map.items():
                if re.search(rf"\b{wname}\b", low):
                    delta = (widx - today.weekday()) % 7
                    if delta == 0 or "naechst" in low or "nächst" in low:
                        delta = delta or 7
                    target_date = today + datetime.timedelta(days=delta)
                    break
            m_iso = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", raw)
            m_de = re.search(r"\b(\d{1,2})\.(\d{1,2})\.(20\d{2})?\b", raw)
            if m_iso:
                target_date = datetime.date.fromisoformat(m_iso.group(1))
            elif m_de:
                dd, mm = int(m_de.group(1)), int(m_de.group(2))
                yy = int(m_de.group(3)) if m_de.group(3) else today.year
                target_date = datetime.date(yy, mm, dd)

        hour, minute = 9, 0
        has_time = False
        m_time = re.search(r"\b(?:um\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr|h)?\b", low)
        if m_time and (m_time.group(2) is not None or "uhr" in m_time.group(0) or re.search(r"\bum\s+\d", low)):
            hh = int(m_time.group(1))
            mm = int(m_time.group(2) or 0)
            if 0 <= hh <= 23 and 0 <= mm <= 59:
                hour, minute, has_time = hh, mm, True

        duration_min = 60
        m_dur_m = re.search(r"\b(\d{1,3})\s*(?:min|minuten|m)\b", low)
        m_dur_h = re.search(r"\b(\d{1,2})\s*(?:std|stunden|h)\b", low)
        if m_dur_m:
            duration_min = max(15, min(480, int(m_dur_m.group(1))))
        elif m_dur_h:
            duration_min = max(15, min(480, int(m_dur_h.group(1)) * 60))

        cat = "appointment"
        if any(k in low for k in ("fokus", "deep work", "deep-work", "focus")):
            cat = "focus"
        elif any(k in low for k in ("frist", "deadline", "abgabe")):
            cat = "deadline"

        cleaned = re.sub(
            r"\b(heute|morgen|uebermorgen|übermorgen|tomorrow|today|nächsten|naechsten|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|um)\b",
            "",
            raw,
            flags=re.IGNORECASE,
        )
        cleaned = re.sub(r"\b20\d{2}-\d{2}-\d{2}\b|\b\d{1,2}\.\d{1,2}\.(?:20\d{2})?\b", "", cleaned)
        cleaned = re.sub(r"\b\d{1,2}(?:[:.]\d{2})?\s*(?:uhr|h)?\b", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\b\d{1,3}\s*(?:min|minuten|m|std|stunden|h)\b", "", cleaned, flags=re.IGNORECASE)
        title = re.sub(r"\s{2,}", " ", cleaned).strip(" ,.-:") or raw

        d_iso = target_date.isoformat()
        t_str = f"{hour:02d}:{minute:02d}"
        start_dt = datetime.datetime.combine(target_date, datetime.time(hour, minute))
        end_dt = start_dt + datetime.timedelta(minutes=duration_min)
        return self.create_event({
            "title": title,
            "date": d_iso,
            "time": t_str if has_time else "09:00",
            "start": start_dt.isoformat(timespec="minutes"),
            "end": end_dt.isoformat(timespec="minutes"),
            "all_day": False,
            "category": cat,
        }, company_id=company_id)

    def handle_calendar_nl_query(self, text: str, company_id: Optional[str] = None) -> str:
        import re

        raw = str(text or "").strip()
        low = raw.lower()
        today = datetime.date.today()

        # 1. Freie Slots abfragen ("wann ... frei", "freie zeit")
        if ("wann" in low and "frei" in low) or "freie zeit" in low or "freier slot" in low:
            dur = 60
            m_h = re.search(r"(\d{1,2})\s*(?:std|stunde|stunden|h)\b", low)
            m_m = re.search(r"(\d{1,3})\s*(?:min|minuten)\b", low)
            if m_h:
                dur = max(15, min(240, int(m_h.group(1)) * 60))
            elif m_m:
                dur = max(15, min(240, int(m_m.group(1))))
            days = 10 if ("naechste" in low or "nächste" in low or "woche" in low) else 5
            slots = self.find_focus_slots(duration_min=dur, days_ahead=days)[:6]
            if not slots:
                return f"Keine freien {dur}-Minuten-Slots in den naechsten {days} Tagen gefunden."
            lines = "\n".join(f"- **{s['date']}**: {s['start'][11:16]} – {s['end'][11:16]} Uhr" for s in slots)
            return f"Hier sind freie **{dur}-Minuten-Zeitfenster**:\n{lines}"

        # 2. Termine auflisten ("welche termine", "was steht an", "agenda")
        if any(k in low for k in ("welche termine", "was steht an", "meine termine", "agenda", "terminplan")):
            s_d = today + datetime.timedelta(days=1) if "morgen" in low else today
            e_d = s_d + datetime.timedelta(days=7 if "woche" in low else 0)
            evs = self.list_events(start_date=s_d.isoformat(), end_date=e_d.isoformat(), company_id=company_id)
            evs = [e for e in evs if e.get("source") not in ("holiday", "school_holiday")]
            if not evs:
                return f"Keine Termine zwischen {s_d.isoformat()} und {e_d.isoformat()}."
            lines = "\n".join(f"- **{e['date']} {e.get('time') or 'Ganztaegig'}**: {e['title']}" for e in evs[:15])
            return f"Deine Termine ({s_d.isoformat()} bis {e_d.isoformat()}):\n{lines}"

        # 3. Termin verschieben ("verschiebe ... auf ...")
        if low.startswith("verschieb") or " verschieben" in low:
            m_new_t = re.search(r"auf\s+(?:(heute|morgen|uebermorgen|übermorgen)\s+)?(?:um\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?", low)
            if not m_new_t:
                return "Bitte Zielzeit angeben, z. B.: `Verschiebe Call mit Max auf morgen 16:30`."
            new_d = today
            if m_new_t.group(1) == "morgen":
                new_d = today + datetime.timedelta(days=1)
            elif m_new_t.group(1) in ("uebermorgen", "übermorgen"):
                new_d = today + datetime.timedelta(days=2)
            new_t = f"{int(m_new_t.group(2)):02d}:{int(m_new_t.group(3) or 0):02d}"

            all_custom = self.list_events(
                start_date=today.isoformat(),
                end_date=(today + datetime.timedelta(days=30)).isoformat(),
                source="custom",
                company_id=company_id,
            )
            search_part = re.sub(r"^verschiebe\s+(?:meinen\s+|den\s+)?", "", low.split(" auf ")[0]).strip()
            search_tokens = [w for w in re.split(r"[\s\-]+", search_part) if len(w) >= 2 and w not in ("uhr", "termin", "den", "das")]
            match_ev = next(
                (
                    e for e in all_custom
                    if any(tok in f"{e.get('title', '')} {e.get('time', '')}".lower() for tok in search_tokens)
                ),
                None,
            )
            if not match_ev:
                return f"Keinen passenden Termin fuer '{search_part}' gefunden."
            if not m_new_t.group(1):
                new_d = datetime.date.fromisoformat(match_ev["date"][:10])
            start_dt = datetime.datetime.combine(new_d, datetime.time(int(new_t[:2]), int(new_t[3:5])))
            end_dt = start_dt + datetime.timedelta(minutes=60)
            target_id = match_ev.get("parent_id") or match_ev["id"]
            updated = self.update_event(
                target_id,
                {
                    "date": new_d.isoformat(),
                    "time": new_t,
                    "start": start_dt.isoformat(timespec="minutes"),
                    "end": end_dt.isoformat(timespec="minutes"),
                    **({"occurrence_date": match_ev["date"]} if match_ev.get("parent_id") else {}),
                },
                company_id=company_id,
            )
            if not updated:
                return "Termin konnte nicht verschoben werden."
            return f"Termin verschoben: **{updated['title']}** neu am **{new_d.isoformat()}** um **{new_t} Uhr**."

        # 4. Standard: Neuen Termin per Quick-Add anlegen
        ev = self.parse_and_create_quick_add(raw, company_id=company_id)
        return f"Termin im Operations-Kalender angelegt: **{ev['title']}** am **{ev['date']}** um **{ev.get('time') or '09:00'} Uhr**."

    def _auto_writeback(self, ev: Dict[str, Any]) -> None:
        for s in self.list_sources():
            if s.get("enabled") and s.get("two_way_sync"):
                try:
                    self.push_event_to_source(s["id"], ev)
                except Exception as exc:
                    logger.warning(f"[Calendar] Two-Way-Writeback fuer Quelle '{s.get('id')}' fehlgeschlagen: {exc}")
