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
from backend import calendar_remote
from backend._mixin_protocols import CalendarMixinBase
from backend.calendar_ics import build_ics, parse_ics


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
                for sec_k in ("username", "password", "access_token", "refresh_token", "expires_at", "last_sync", "event_count", "last_status"):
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
            # Kopien der getrennten Quelle liessen sich sonst nie mehr entfernen.
            kept = [e for e in self._load_external_events() if e.get("source_id") != src_id]
            with open(self._external_cache_path(), "w", encoding="utf-8") as f:
                json.dump(kept, f, ensure_ascii=False, indent=2)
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
        sources = self.list_sources()
        src = next((s for s in sources if s.get("id") == src_id), None)
        if not src:
            raise KeyError("source_not_found")
        prov = str(src.get("provider") or "")
        if prov == "google_oauth":
            found: Optional[List[Dict[str, Any]]] = calendar_remote.fetch_google(self._ensure_fresh_oauth_token(src))
        elif prov == "outlook_oauth":
            found = calendar_remote.fetch_outlook(self._ensure_fresh_oauth_token(src))
        else:
            found = calendar_remote.fetch_ics(src)
        if found is None:
            # D12/MED: HTTP 200 ohne ICS-Nutzlast ist KEIN leerer Kalender.
            # Cache und last_sync duerfen nicht mit 0 Terminen ueberschrieben
            # werden — sonst verschwinden Bestandsdaten still.
            logger.error("[Calendar] ICS_EMPTY_OR_INVALID fuer Quelle %s", src_id)
            with self._lock:
                src["last_status"] = "Fehler: ICS_EMPTY_OR_INVALID"
                self.save_sources(sources)
            return {"source_id": src_id, "imported": None, "status": "error", "error": "ICS_EMPTY_OR_INVALID"}
        mapped = self._map_external(src, found)
        with self._lock:
            existing = [e for e in self._load_external_events() if e.get("source_id") != src_id]
            existing.extend(mapped)
            cp = self._external_cache_path()
            os.makedirs(os.path.dirname(cp), exist_ok=True)
            with open(cp, "w", encoding="utf-8") as f:
                json.dump(existing, f, ensure_ascii=False, indent=2)
            src["last_sync"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
            src["event_count"] = len(mapped)
            src["last_status"] = ""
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

    def _map_external(self, src: Dict[str, Any], found: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Fremde Termine im eigenen Format, ohne die, die Archon selbst dort angelegt hat."""
        own = {str((ev.get("remote_ids") or {}).get(src["id"]) or "") for ev in self._load_custom()} - {""}
        mapped: List[Dict[str, Any]] = []
        for idx, it in enumerate(found):
            uid = str(it.get("uid") or "")
            if uid in own or it.get("series") in own or uid.endswith(calendar_remote.OWN_UID):
                continue
            start = str(it["start"])
            mapped.append({
                "id": f"ext_{src['id']}_{uid or idx}",
                "source_id": src["id"],
                "source_name": src["name"],
                "title": f"[{src['name']}] {it.get('title') or 'Termin'}",
                "date": start[:10],
                "time": "" if it.get("all_day") else start[11:16],
                "start": start,
                "end": it.get("end") or "",
                "all_day": bool(it.get("all_day")),
                "category": "external",
                "source": "external",
                "color": src.get("color") or "#0ea5e9",
                "location": it.get("location") or "",
                **{k: it[k] for k in ("recurrence", "recurrence_days", "recurrence_until", "excluded_dates") if it.get(k)},
            })
        return mapped

    def sync_due_sources(self, min_age_sec: int = 600) -> List[Dict[str, Any]]:
        """Gleicht eingeschaltete Kalender ab, deren letzter Stand zu alt ist."""
        now = datetime.datetime.now(datetime.timezone.utc)
        done: List[Dict[str, Any]] = []
        for src in self.list_sources():
            if not src.get("enabled"):
                continue
            try:
                last = datetime.datetime.fromisoformat(str(src.get("last_sync") or "1970-01-01T00:00:00+00:00"))
                if (now - last).total_seconds() < min_age_sec:
                    continue
                done.append(self.sync_source(src["id"]))
            except Exception as exc:
                logger.warning("[Calendar] Abgleich von '%s' fehlgeschlagen: %s", src.get("id"), exc)
                self._note_source_status(src["id"], f"Fehler: {str(exc)[:160]}")
        return done

    def _note_source_status(self, src_id: str, status: str) -> None:
        with self._lock:
            sources = self.list_sources()
            for src in sources:
                if src.get("id") == src_id:
                    src["last_status"] = status
            self.save_sources(sources)

    def import_ics_text(self, ics_text: str, company_id: Optional[str] = None) -> List[Dict[str, Any]]:
        keys = ("start", "end", "all_day", "location", "notes", "recurrence", "recurrence_days", "recurrence_until")
        known = {(e.get("title"), e.get("start")) for e in self._load_custom()}
        created: List[Dict[str, Any]] = []
        for pe in parse_ics(ics_text):
            title = pe.get("title") or "Importierter Termin"
            if (title, pe["start"]) in known:
                continue
            ev = self.create_event({
                "title": title, "date": pe["start"][:10], "time": "" if pe["all_day"] else pe["start"][11:16],
                "category": "appointment", **{k: pe[k] for k in keys if k in pe},
            }, company_id=company_id)
            for day in pe["excluded_dates"]:
                self.delete_event(ev["id"], occurrence_date=day)
            created.append(ev)
        return created

    def export_ics_text(self, company_id: Optional[str] = None) -> str:
        return build_ics(self.list_events(source="custom", company_id=company_id))

    def push_event_to_source(self, src_id: str, ev: Dict[str, Any]) -> Dict[str, Any]:
        src = next((s for s in self.list_sources() if s.get("id") == src_id), None)
        if not src:
            raise KeyError("source_not_found")
        token = self._ensure_fresh_oauth_token(src) if str(src.get("provider") or "").endswith("_oauth") else ""
        res = calendar_remote.push(src, ev, token, str((ev.get("remote_ids") or {}).get(src_id) or ""))
        if res.get("pushed") and res.get("remote_id"):
            with self._lock:
                events = self._load_custom()
                for item in events:
                    if item.get("id") == ev["id"]:
                        item.setdefault("remote_ids", {})[src_id] = res["remote_id"]
                        ev["remote_ids"] = item["remote_ids"]
                self._save_custom(events)
        return res

    def _remove_from_sources(self, ev: Dict[str, Any]) -> None:
        for src in self.list_sources():
            remote_id = (ev.get("remote_ids") or {}).get(src.get("id"))
            if not (remote_id and src.get("enabled") and src.get("two_way_sync")):
                continue
            try:
                token = self._ensure_fresh_oauth_token(src) if str(src.get("provider") or "").endswith("_oauth") else ""
                calendar_remote.remove(src, str(remote_id), token)
            except Exception as exc:
                logger.warning("[Calendar] Loeschen in Quelle '%s' fehlgeschlagen: %s", src.get("id"), exc)
