"""
calendar_resources.py
=====================
Ressourcen, Ferien und Konfliktpruefung.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import json
import os
from typing import Any, Dict, List, Optional

from archon.core.runtime import logger


from backend._mixin_protocols import CalendarMixinBase


class CalendarResourcesMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    def _resources_path(self) -> str:
        cfg = os.path.join(os.path.dirname(self.data_dir), "config")
        os.makedirs(cfg, exist_ok=True)
        return os.path.join(cfg, "calendar_resources.json")

    def list_resources(self) -> List[str]:
        p = self._resources_path()
        default_res = ["Konferenzraum A", "Konferenzraum B", "Beamer / Fahrzeug", "Team: Micha", "Team: Robert"]
        if not os.path.isfile(p):
            return default_res
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
            return [str(x).strip() for x in data if str(x).strip()] if isinstance(data, list) else default_res
        except Exception:
            return default_res

    def save_resources(self, items: List[str]) -> List[str]:
        cleaned = [str(x).strip() for x in (items or []) if str(x).strip()]
        p = self._resources_path()
        tmp = f"{p}.tmp.{os.getpid()}"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cleaned, f, ensure_ascii=False, indent=2)
        os.replace(tmp, p)
        return cleaned

    def _school_cache_path(self) -> str:
        return os.path.join(self.data_dir, "school_holidays_cache.json")

    def _collect_school_holidays(self, start_date: Optional[str], end_date: Optional[str], state: str = "BY") -> List[Dict[str, Any]]:
        import urllib.request

        if not start_date or not end_date:
            return []
        st_code = (state or "BY").upper()[:2]
        try:
            win_s = datetime.date.fromisoformat(start_date[:10])
            win_e = datetime.date.fromisoformat(end_date[:10])
        except Exception:
            return []

        cache_path = self._school_cache_path()
        cache: Dict[str, Any] = {}
        if os.path.isfile(cache_path):
            try:
                with open(cache_path, "r", encoding="utf-8") as f:
                    cache = json.load(f) or {}
            except Exception:
                cache = {}

        now_ts = datetime.datetime.now(datetime.timezone.utc).timestamp()
        years = sorted({win_s.year, win_e.year})
        cache_dirty = False
        periods: List[Dict[str, Any]] = []
        for yr in years:
            key = f"{st_code}_{yr}"
            entry = cache.get(key)
            if not entry or (now_ts - float(entry.get("fetched_at", 0))) > 30 * 86400:
                try:
                    url = f"https://ferien-api.de/api/v1/holidays/{st_code}/{yr}"
                    req = urllib.request.Request(url, headers={"User-Agent": "ArchonOS-Calendar/1.0"})
                    with urllib.request.urlopen(req, timeout=4) as resp:
                        rows = json.loads(resp.read().decode("utf-8"))
                    if isinstance(rows, list):
                        entry = {"fetched_at": now_ts, "periods": rows}
                        cache[key] = entry
                        cache_dirty = True
                except Exception as exc:
                    logger.debug(f"[Calendar] Feiertags-Abruf fuer {key} fehlgeschlagen: {exc}")
            if entry and isinstance(entry.get("periods"), list):
                periods.extend(entry["periods"])

        if cache_dirty:
            try:
                tmp = f"{cache_path}.tmp.{os.getpid()}"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(cache, f, ensure_ascii=False, indent=2)
                os.replace(tmp, cache_path)
            except OSError as exc:
                logger.warning(f"[Calendar] Feiertags-Cache konnte nicht gespeichert werden: {exc}")

        out: List[Dict[str, Any]] = []
        seen = set()
        for per in periods:
            try:
                ps = datetime.date.fromisoformat(str(per.get("start") or "")[:10])
                pe = datetime.date.fromisoformat(str(per.get("end") or "")[:10])
            except Exception:
                continue
            cur = max(ps, win_s)
            end_d = min(pe, win_e)
            name = str(per.get("name") or "Schulferien").title()
            while cur <= end_d:
                iso = cur.isoformat()
                k = f"{iso}_{name}"
                if k not in seen:
                    seen.add(k)
                    out.append({
                        "id": f"school_{st_code}_{iso}",
                        "title": f"Schulferien: {name} ({st_code})",
                        "date": iso,
                        "time": "",
                        "start": iso,
                        "end": iso,
                        "all_day": True,
                        "category": "school_holiday",
                        "source": "school_holiday",
                        "color": "#14b8a6",
                    })
                cur += datetime.timedelta(days=1)
        return out

    def find_team_availability(
        self,
        resources: List[str],
        date_str: str,
        duration_min: int = 30,
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        target_d = (date_str or datetime.date.today().isoformat())[:10]
        targets = [r.strip() for r in (resources or []) if r and r.strip()]
        if not targets:
            targets = self.list_resources()
        day_events = self.list_events(start_date=target_d, end_date=target_d, company_id=company_id)

        def _to_min(hhmm: str) -> Optional[int]:
            if ":" not in (hhmm or ""):
                return None
            h, m = hhmm[:5].split(":")
            return int(h) * 60 + int(m)

        busy_map: Dict[str, List[Dict[str, str]]] = {t: [] for t in targets}
        for t in targets:
            tl = t.lower()
            for ev in day_events:
                if ev.get("source") in ("holiday", "school_holiday") or ev.get("all_day"):
                    continue
                match = tl in str(ev.get("resource") or "").lower() or tl in str(ev.get("attendees") or "").lower()
                if not match:
                    continue
                st_t = ev.get("time") or (str(ev.get("start") or "")[11:16] if "T" in str(ev.get("start") or "") else "")
                en_t = str(ev.get("end") or "")[11:16] if "T" in str(ev.get("end") or "") else ""
                s_min = _to_min(st_t)
                if s_min is None:
                    continue
                e_min = _to_min(en_t) or (s_min + 60)
                busy_map[t].append({
                    "start": f"{s_min // 60:02d}:{s_min % 60:02d}",
                    "end": f"{e_min // 60:02d}:{e_min % 60:02d}",
                    "title": ev.get("title") or "",
                })

        common_free: List[Dict[str, str]] = []
        for s_min in range(8 * 60, 18 * 60 - duration_min + 1, 30):
            e_min = s_min + duration_min
            conflict = False
            for t in targets:
                for b in busy_map[t]:
                    bs = _to_min(b["start"]) or 0
                    be = _to_min(b["end"]) or 0
                    if not (e_min <= bs or s_min >= be):
                        conflict = True
                        break
                if conflict:
                    break
            if not conflict:
                common_free.append({
                    "start": f"{target_d}T{s_min // 60:02d}:{s_min % 60:02d}",
                    "end": f"{target_d}T{e_min // 60:02d}:{e_min % 60:02d}",
                    "label": f"{s_min // 60:02d}:{s_min % 60:02d} – {e_min // 60:02d}:{e_min % 60:02d}",
                })

        return {"date": target_d, "duration_min": duration_min, "busy": busy_map, "common_free_slots": common_free}

    def check_resource_conflict(
        self,
        resource: str,
        date_str: str,
        start_str: str,
        end_str: str,
        exclude_id: str = "",
        company_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        res_l = str(resource or "").strip().lower()
        d_iso = str(date_str or "")[:10]
        if not res_l or not d_iso:
            return []

        def _parse_min(val: str, fallback: Optional[int] = None) -> Optional[int]:
            t = val[11:16] if "T" in val else val[:5]
            if ":" not in t:
                return fallback
            try:
                hh, mm = t.split(":")
                return int(hh) * 60 + int(mm)
            except Exception:
                return fallback

        s_min = _parse_min(start_str)
        if s_min is None:
            return []
        e_min = _parse_min(end_str, s_min + 60) or (s_min + 60)
        if e_min <= s_min:
            e_min = s_min + 60

        day_evs = self.list_events(start_date=d_iso, end_date=d_iso, source="custom", company_id=company_id)
        conflicts: List[Dict[str, Any]] = []
        for ev in day_evs:
            if ev.get("id") == exclude_id or ev.get("parent_id") == exclude_id:
                continue
            if str(ev.get("resource") or "").strip().lower() != res_l or ev.get("all_day"):
                continue
            es = _parse_min(ev.get("time") or str(ev.get("start") or ""))
            if es is None:
                continue
            ee = _parse_min(str(ev.get("end") or ""), es + 60) or (es + 60)
            if ee <= es:
                ee = es + 60
            if s_min < ee and e_min > es:
                conflicts.append(ev)
        return conflicts
