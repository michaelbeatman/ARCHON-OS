"""
backend/operations_calendar.py
==============================
M25 — Operativer Operations-Kalender (ERP, Kanban, n8n-Crons & Termine/Geburtstage).

P3-B Strangler-Fassade: Die Domain-Logik liegt in backend/calendar_*.py;
alle bisherigen öffentlichen Namen bleiben unter exakt denselben Aufrufen erreichbar.
"""

from __future__ import annotations

import datetime
import hmac
import json
import os
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

from archon.core.runtime import WORKSPACE_DIR, logger
from backend.calendar_booking import CalendarBookingMixin
from backend.calendar_core import CalendarCoreMixin, _audit_webhook_status
from backend.calendar_events import CalendarEventsMixin
from backend.calendar_intelligence import CalendarIntelligenceMixin
from backend.calendar_maintenance import CalendarMaintenanceMixin
from backend.calendar_oauth import CalendarOAuthMixin
from backend.calendar_resources import CalendarResourcesMixin
from backend.calendar_sources import CalendarSourcesMixin
from backend.calendar_sync import CalendarSyncMixin
from backend.calendar_webhook import CalendarWebhookMixin

__all__ = [
    "Any",
    "Dict",
    "List",
    "Optional",
    "WORKSPACE_DIR",
    "_audit_webhook_status",
    "CalendarBookingMixin",
    "CalendarCoreMixin",
    "CalendarEventsMixin",
    "CalendarIntelligenceMixin",
    "CalendarMaintenanceMixin",
    "CalendarOAuthMixin",
    "CalendarResourcesMixin",
    "CalendarSyncMixin",
    "CalendarSourcesMixin",
    "CalendarWebhookMixin",
    "OperationsCalendarManager",
    "operations_calendar",
    "datetime",
    "hmac",
    "json",
    "os",
    "sqlite3",
    "threading",
    "uuid",
    "logger",
]


class OperationsCalendarManager(
    CalendarCoreMixin,
    CalendarEventsMixin,
    CalendarSourcesMixin,
    CalendarSyncMixin,
    CalendarBookingMixin,
    CalendarResourcesMixin,
    CalendarOAuthMixin,
    CalendarWebhookMixin,
    CalendarIntelligenceMixin,
    CalendarMaintenanceMixin,
):
    """Aggregiert Fristen, Zahlungsziele, Cronjobs und eigene Termine in einer Timeline."""

    _maint_started: bool = False
    # C6 (07-04): stoppbarer Wartungs-Thread statt eines unsterblichen
    # ``while True``-Threads ohne Stop-Event.
    _maint_stop: threading.Event = threading.Event()
    _maint_thread: Optional[threading.Thread] = None


operations_calendar = OperationsCalendarManager()
