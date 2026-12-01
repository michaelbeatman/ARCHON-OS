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


from backend._mixin_protocols import CalendarMixinBase


class CalendarMaintenanceMixin(CalendarMixinBase):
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

    def start_background_maintenance(self, interval_sec: int = 900, initial_delay_sec: int = 45) -> None:
        # Fassade bleibt autoritativ fuer den Prozess-Schalter (exakt wie vor P3-B).
        from backend.operations_calendar import OperationsCalendarManager

        if OperationsCalendarManager._maint_started:
            return
        OperationsCalendarManager._maint_started = True
        OperationsCalendarManager._maint_stop.clear()

        def _loop():
            # C6 (07-04): Event-basiertes Warten — ein Stop setzt sofort frei
            # (auch waehrend der Anlaufverzoegerung), kein ``time.sleep``-Block.
            if OperationsCalendarManager._maint_stop.wait(timeout=max(0, initial_delay_sec)):
                return
            while not OperationsCalendarManager._maint_stop.is_set():
                try:
                    self.run_maintenance_cycle()
                except Exception as exc:
                    logger.warning(f"[Calendar] Wartungszyklus fehlgeschlagen: {exc}")
                if OperationsCalendarManager._maint_stop.wait(timeout=max(60, interval_sec)):
                    break

        t = threading.Thread(target=_loop, name="calendar-maintenance", daemon=True)
        OperationsCalendarManager._maint_thread = t
        t.start()

    def stop_background_maintenance(self, timeout: float = 10.0) -> bool:
        """C6 (07-04): Wartungs-Thread kontrolliert stoppen (Event + Join).

        Setzt das Stop-Event, joint den Thread mit ``timeout`` und setzt
        ``_maint_started`` zurueck, damit ein spaeterer Neustart moeglich ist.
        """
        from backend.operations_calendar import OperationsCalendarManager

        OperationsCalendarManager._maint_stop.set()
        thread = OperationsCalendarManager._maint_thread
        stopped = True
        if thread is not None and thread.is_alive():
            thread.join(timeout=timeout)
            stopped = not thread.is_alive()
            if not stopped:
                logger.error("[Calendar] Wartungs-Thread stoppte nicht innerhalb %ss.", timeout)
        OperationsCalendarManager._maint_thread = None
        OperationsCalendarManager._maint_started = False
        return stopped
