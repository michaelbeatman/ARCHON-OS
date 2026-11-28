"""
calendar_maintenance.py
=======================
Hintergrund-Wartung: RSVP-Poll und Webhook-Verlaengerung.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import os
import threading
from typing import Any, Dict, List

from archon.core.runtime import logger


class CalendarMaintenanceMixin:
    """Domänenmixin des Operations-Kalenders."""

    def run_maintenance_cycle(self) -> Dict[str, Any]:
        imap_res: Dict[str, Any] = {"polled": 0, "updated": []}
        try:
            imap_res = self.poll_imap_rsvp_replies()
        except Exception as exc:
            imap_res = {"error": str(exc)}

        renewed: List[Dict[str, Any]] = []
        now_ts = datetime.datetime.now(datetime.timezone.utc).timestamp()
        for src in self.list_sources():
            if not src.get("enabled") or not src.get("watch_id"):
                continue
            exp_raw = src.get("watch_expires_at")
            exp_ts = 0.0
            try:
                if isinstance(exp_raw, (int, float)) or (isinstance(exp_raw, str) and exp_raw.isdigit()):
                    val = float(exp_raw)
                    exp_ts = val / 1000.0 if val > 1e12 else val
                elif isinstance(exp_raw, str) and exp_raw:
                    exp_ts = datetime.datetime.fromisoformat(exp_raw.replace("Z", "+00:00")).timestamp()
            except Exception:
                exp_ts = 0.0
            if exp_ts and (exp_ts - now_ts) < 12 * 3600:
                try:
                    # F: kanonischer Docker-Host statt localhost. 'localhost'
                    # zeigt im Container auf sich selbst und ist als Webhook-
                    # Ziel unerreichbar (bzw. faellt durch interne-Host-Pruefung
                    # des Egress-Guards). ARCHON_PUBLIC_URL hat weiterhin Vorrang.
                    base_url = os.environ.get("ARCHON_PUBLIC_URL", "http://archon-os:8501").rstrip("/")
                    res = self.register_webhook_watch(src["id"], f"{base_url}/api/v1/calendar/webhooks/push")
                    renewed.append({"source_id": src["id"], **res})
                except Exception as exc:
                    renewed.append({"source_id": src["id"], "error": str(exc)})
        return {"imap": imap_res, "webhooks_renewed": renewed}

    def start_background_maintenance(self, interval_sec: int = 900) -> None:
        import time as _t

        # Fassade bleibt autoritativ für den Prozess-Schalter (exakt wie vor P3-B).
        from backend.operations_calendar import OperationsCalendarManager

        if OperationsCalendarManager._maint_started:
            return
        OperationsCalendarManager._maint_started = True

        def _loop():
            _t.sleep(45)
            while True:
                try:
                    self.run_maintenance_cycle()
                except Exception as exc:
                    logger.warning(f"[Calendar] Wartungszyklus fehlgeschlagen: {exc}")
                _t.sleep(max(60, interval_sec))

        t = threading.Thread(target=_loop, name="calendar-maintenance", daemon=True)
        t.start()
