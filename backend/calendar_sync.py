"""
calendar_sync.py
================
Kalenderquellen, ICS-Import/Export und bidirektionaler Sync.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import json
import os
import uuid
from typing import Any, Dict, List, Optional

from archon.core.runtime import WORKSPACE_DIR, logger


from backend._mixin_protocols import CalendarMixinBase


class CalendarSyncMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    def _sources_path(self) -> str:
        return os.path.join(WORKSPACE_DIR, "config", "calendar_sources.json")

    def _external_cache_path(self) -> str:
        return os.path.join(self.data_dir, "calendar_external_events.json")

    def list_sources(self) -> List[Dict[str, Any]]:
        p = self._sources_path()
        if not os.path.isfile(p):
            return []
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def save_sources(self, sources: List[Dict[str, Any]]) -> None:
        p = self._sources_path()
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(sources, f, ensure_ascii=False, indent=2)

    def upsert_source(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        name = str(payload.get("name") or "").strip()
        url = str(payload.get("url") or "").strip()
        if not name or not url:
            raise ValueError("name und url erforderlich")
        sid = str(payload.get("id") or f"calsrc_{uuid.uuid4().hex[:8]}").strip()
        src = {
            "id": sid,
            "name": name,
            "provider": str(payload.get("provider") or "ics_feed").strip(),
            "url": url,
            "username": str(payload.get("username") or "").strip(),
            "password": str(payload.get("password") or "").strip(),
            "access_token": str(payload.get("access_token") or "").strip(),
            "refresh_token": str(payload.get("refresh_token") or "").strip(),
            "expires_at": payload.get("expires_at") or "",
            "two_way_sync": bool(payload.get("two_way_sync", False)),
            "color": str(payload.get("color") or "#0ea5e9").strip(),
            "enabled": bool(payload.get("enabled", True)),
            "last_sync": "",
            "event_count": 0,
        }
        with self._lock:
            existing = next((s for s in self.list_sources() if s.get("id") == sid), None)
            if existing:
                for sec_k in ("password", "access_token", "refresh_token", "expires_at"):
                    if not src.get(sec_k) and existing.get(sec_k):
                        src[sec_k] = existing[sec_k]
            sources = [s for s in self.list_sources() if s.get("id") != sid]
            sources.append(src)
            self.save_sources(sources)
        return {k: v for k, v in src.items() if k not in ("password", "access_token", "refresh_token")}

    def delete_source(self, src_id: str) -> bool:
        with self._lock:
            sources = self.list_sources()
            filtered = [s for s in sources if s.get("id") != src_id]
            if len(filtered) == len(sources):
                return False
            self.save_sources(filtered)
        return True

    def _load_external_events(self) -> List[Dict[str, Any]]:
        p = self._external_cache_path()
        if not os.path.isfile(p):
            return []
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def sync_source(self, src_id: str) -> Dict[str, Any]:
        import base64
        import urllib.request

        from backend.calendar_sync_blocker import parse_ics_events

        sources = self.list_sources()
        src = next((s for s in sources if s.get("id") == src_id), None)
        if not src:
            raise KeyError("source_not_found")
        prov = str(src.get("provider") or "")
        mapped: List[Dict[str, Any]] = []

        if prov == "google_oauth":
            token = self._ensure_fresh_oauth_token(src)
            req = urllib.request.Request(
                "https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=100&singleEvents=true",
                headers={"Authorization": f"Bearer {token}"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                items = json.loads(resp.read().decode("utf-8")).get("items") or []
            for it in items:
                st = str((it.get("start") or {}).get("dateTime") or (it.get("start") or {}).get("date") or "")
                en = str((it.get("end") or {}).get("dateTime") or (it.get("end") or {}).get("date") or "")
                if not st:
                    continue
                mapped.append({
                    "id": f"ext_{src_id}_{it.get('id', len(mapped))}",
                    "source_id": src_id,
                    "title": f"[{src['name']}] {it.get('summary') or 'Termin'}",
                    "date": st[:10],
                    "time": st[11:16] if "T" in st else "",
                    "start": st[:16],
                    "end": en[:16],
                    "all_day": "T" not in st,
                    "category": "external",
                    "source": "external",
                    "color": src.get("color") or "#0ea5e9",
                    "location": it.get("location") or "",
                })
        elif prov == "outlook_oauth":
            token = self._ensure_fresh_oauth_token(src)
            req = urllib.request.Request(
                "https://graph.microsoft.com/v1.0/me/events?$top=100",
                headers={"Authorization": f"Bearer {token}"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                items = json.loads(resp.read().decode("utf-8")).get("value") or []
            for it in items:
                st = str((it.get("start") or {}).get("dateTime") or "")
                en = str((it.get("end") or {}).get("dateTime") or "")
                if not st:
                    continue
                is_all = bool(it.get("isAllDay"))
                mapped.append({
                    "id": f"ext_{src_id}_{it.get('id', len(mapped))}",
                    "source_id": src_id,
                    "title": f"[{src['name']}] {it.get('subject') or 'Termin'}",
                    "date": st[:10],
                    "time": "" if is_all else st[11:16],
                    "start": st[:10] if is_all else st[:16],
                    "end": en[:16],
                    "all_day": is_all,
                    "category": "external",
                    "source": "external",
                    "color": src.get("color") or "#0ea5e9",
                    "location": str(((it.get("location") or {}).get("displayName")) or ""),
                })
        else:
            from utils.safe_http import safe_http_request
            headers = {"User-Agent": "ArchonOS-Calendar/1.0"}
            if src.get("username") and src.get("password"):
                tok = base64.b64encode(f"{src['username']}:{src['password']}".encode("utf-8")).decode("ascii")
                headers["Authorization"] = f"Basic {tok}"
            _status_ics, _headers_ics, body_ics = safe_http_request(src["url"], method="GET", headers=headers, timeout=15.0, max_bytes=8 * 1024 * 1024)
            ics_text = (body_ics or b"").decode("utf-8", errors="ignore")
            # D12/MED: HTTP 200 ohne ICS-Nutzlast ist KEIN leerer Kalender.
            # Cache und last_sync duerfen nicht mit 0 Terminen ueberschrieben
            # werden — sonst verschwinden Bestandsdaten still.
            if "BEGIN:VCALENDAR" not in ics_text.upper():
                logger.error("[Calendar] ICS_EMPTY_OR_INVALID fuer Quelle %s", src_id)
                with self._lock:
                    src["last_status"] = "Fehler: ICS_EMPTY_OR_INVALID"
                    self.save_sources(sources)
                return {
                    "source_id": src_id,
                    "imported": None,
                    "status": "error",
                    "error": "ICS_EMPTY_OR_INVALID",
                }
            parsed = parse_ics_events(ics_text)
            for idx, pe in enumerate(parsed):
                st = str(pe.get("start") or "")
                en = str(pe.get("end") or "")
                d = f"{st[:4]}-{st[4:6]}-{st[6:8]}" if len(st) >= 8 and "-" not in st else st[:10]
                t = f"{st[9:11]}:{st[11:13]}" if len(st) >= 13 and "T" in st and ":" not in st else (st[11:16] if len(st) >= 16 else "")
                end_iso = f"{en[:4]}-{en[4:6]}-{en[6:8]}T{en[9:11]}:{en[11:13]}" if len(en) >= 13 and "T" in en and "-" not in en else en
                if not d:
                    continue
                mapped.append({
                    "id": f"ext_{src_id}_{idx}",
                    "source_id": src_id,
                    "title": f"[{src['name']}] {pe.get('summary') or 'Termin'}",
                    "date": d,
                    "time": t,
                    "start": f"{d}T{t}" if t else d,
                    "end": end_iso,
                    "all_day": not bool(t),
                    "category": "external",
                    "source": "external",
                    "color": src.get("color") or "#0ea5e9",
                    "location": pe.get("location") or "",
                })
        with self._lock:
            existing = [e for e in self._load_external_events() if e.get("source_id") != src_id]
            existing.extend(mapped)
            cp = self._external_cache_path()
            os.makedirs(os.path.dirname(cp), exist_ok=True)
            with open(cp, "w", encoding="utf-8") as f:
                json.dump(existing, f, ensure_ascii=False, indent=2)
            src["last_sync"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
            src["event_count"] = len(mapped)
            self.save_sources(sources)
        try:
            from backend.workflow_scheduler import dispatch_workflow_event
            dispatch_workflow_event(
                source="calendar",
                event_type="synced",
                title=f"Kalender-Sync: {src['name']}",
                summary=f"{len(mapped)} Termine synchronisiert ({src.get('provider')})",
                payload={"source_id": src_id, "imported": len(mapped)},
            )
        except Exception as exc:
            logger.debug(f"[Calendar] Event-Bus-Benachrichtigung (sync) uebersprungen: {exc}")
        return {"source_id": src_id, "imported": len(mapped)}

    def import_ics_text(self, ics_text: str, company_id: Optional[str] = None) -> List[Dict[str, Any]]:
        from backend.calendar_sync_blocker import parse_ics_events
        parsed = parse_ics_events(ics_text)
        created: List[Dict[str, Any]] = []
        for pe in parsed:
            st = str(pe.get("start") or "")
            d = f"{st[:4]}-{st[4:6]}-{st[6:8]}" if len(st) >= 8 and "-" not in st else st[:10]
            t = f"{st[9:11]}:{st[11:13]}" if len(st) >= 13 and "T" in st and ":" not in st else (st[11:16] if len(st) >= 16 else "")
            if not d:
                continue
            created.append(self.create_event({
                "title": pe.get("summary") or "Importierter Termin",
                "date": d,
                "time": t,
                "location": pe.get("location") or "",
                "category": "appointment",
            }, company_id=company_id))
        return created

    def export_ics_text(self, company_id: Optional[str] = None) -> str:
        from backend.calendar_sync_blocker import export_ics_events
        evs = self.list_events(source="custom", company_id=company_id)
        mapped = [
            {
                "uid": e.get("id"),
                "summary": e.get("title"),
                "start": str(e.get("start") or e.get("date") or "").replace("-", "").replace(":", ""),
                "end": str(e.get("end") or e.get("date") or "").replace("-", "").replace(":", ""),
                "location": e.get("location") or "",
            }
            for e in evs
        ]
        return export_ics_events(mapped)

    def push_event_to_source(self, src_id: str, ev: Dict[str, Any]) -> Dict[str, Any]:
        import base64
        import urllib.request  # noqa: F401

        src = next((s for s in self.list_sources() if s.get("id") == src_id), None)
        if not src:
            raise KeyError("source_not_found")
        prov = str(src.get("provider") or "").lower()

        from utils.safe_http import safe_http_request
        if prov == "caldav":
            target_url = f"{src['url'].rstrip('/')}/{ev['id']}.ics"
            ics = (
                "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Archon OS//CalDAV//DE\r\nBEGIN:VEVENT\r\n"
                f"UID:{ev['id']}@archon.local\r\nSUMMARY:{ev['title']}\r\n"
                f"DTSTART:{str(ev.get('start') or ev['date']).replace('-', '').replace(':', '')}\r\n"
                f"DTEND:{str(ev.get('end') or ev['date']).replace('-', '').replace(':', '')}\r\n"
                "END:VEVENT\r\nEND:VCALENDAR\r\n"
            ).encode("utf-8")
            headers = {"Content-Type": "text/calendar; charset=utf-8"}
            if src.get("username") and src.get("password"):
                tok = base64.b64encode(f"{src['username']}:{src['password']}".encode("utf-8")).decode("ascii")
                headers["Authorization"] = f"Basic {tok}"
            status_code, _, _ = safe_http_request(target_url, method="PUT", headers=headers, data=ics, timeout=12.0)
            return {"pushed": True, "provider": prov, "status_code": status_code}

        if prov == "google_oauth":
            token = self._ensure_fresh_oauth_token(src)
            body = json.dumps({
                "summary": ev["title"],
                "description": ev.get("notes") or "",
                "location": ev.get("location") or ev.get("meeting_url") or "",
                "start": {"date": ev["date"]} if ev.get("all_day") else {"dateTime": f"{ev['start'][:16]}:00Z"},
                "end": {"date": ev["date"]} if ev.get("all_day") else {"dateTime": f"{(ev.get('end') or ev['start'])[:16]}:00Z"},
            }).encode("utf-8")
            status_code, _, _ = safe_http_request(
                "https://www.googleapis.com/calendar/v3/calendars/primary/events",
                method="POST",
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                data=body,
                timeout=12.0,
            )
            return {"pushed": True, "provider": prov, "status_code": status_code}

        if prov == "outlook_oauth":
            token = self._ensure_fresh_oauth_token(src)
            body = json.dumps({
                "subject": ev["title"],
                "body": {"contentType": "Text", "content": ev.get("notes") or ""},
                "start": {"dateTime": f"{ev['start'][:16]}:00", "timeZone": "Europe/Berlin"},
                "end": {"dateTime": f"{(ev.get('end') or ev['start'])[:16]}:00", "timeZone": "Europe/Berlin"},
            }).encode("utf-8")
            status_code, _, _ = safe_http_request(
                "https://graph.microsoft.com/v1.0/me/events",
                method="POST",
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                data=body,
                timeout=12.0,
            )
            return {"pushed": True, "provider": prov, "status_code": status_code}

        return {"pushed": False, "reason": "read_only_ics_provider"}
