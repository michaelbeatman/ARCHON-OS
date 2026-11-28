"""
calendar_core.py
================
Persistenz, Mandantschaft und Grundzustand des Kalenders.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import json
import os
import threading
from typing import Any, Dict, List, Optional

from archon.core.runtime import WORKSPACE_DIR, logger


def _audit_webhook_status(**payload: Any) -> None:
    """D12/105: fehlgeschlagene Kalender-Push-Syncs sind auditierbar zu machen.

    Der Schreibfehler selbst wird als ERROR geloggt (nie still verschluckt),
    darf aber den eigentlichen Fehlerstatus nicht überschreiben.
    """
    try:
        from backend.audit_log import chained_audit_log

        chained_audit_log.record_event(
            category="calendar_webhook",
            action="calendar_webhook_sync_status",
            agent_id="system",
            payload=payload,
        )
    except Exception as exc:
        logger.error("[Calendar] Webhook-Audit-Schreibfehler (D12/105): %s", exc)


class CalendarCoreMixin:
    """Domänenmixin des Operations-Kalenders."""

    def __init__(
        self,
        data_dir: Optional[str] = None,
        kanban_db_path: Optional[str] = None,
        erp_db_path: Optional[str] = None,
    ) -> None:
        base_data = data_dir or os.path.join(WORKSPACE_DIR, "data")
        self.data_dir = os.path.realpath(base_data)
        os.makedirs(self.data_dir, exist_ok=True)
        self.custom_file = os.path.join(self.data_dir, "calendar_events.json")
        self.kanban_db_path = kanban_db_path
        self.erp_db_path = erp_db_path
        self._lock = threading.RLock()

    def _load_custom(self) -> List[Dict[str, Any]]:
        if not os.path.exists(self.custom_file):
            return []
        try:
            with open(self.custom_file, "r", encoding="utf-8") as fh:
                return json.load(fh)
        except Exception:
            return []

    def _save_custom(self, events: List[Dict[str, Any]]) -> None:
        tmp = f"{self.custom_file}.tmp.{os.getpid()}"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(events, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, self.custom_file)

    @staticmethod
    def _active_cid(company_id: Optional[str] = None) -> str:
        if company_id:
            try:
                from backend.tenant_context import sanitize_tenant_id
                return sanitize_tenant_id(company_id)
            except Exception:
                return str(company_id).strip() or "default"
        try:
            from backend.tenant_context import sanitize_tenant_id, tenant_context
            return sanitize_tenant_id(tenant_context.get_active_tenant_id() or "default")
        except Exception:
            return "default"
