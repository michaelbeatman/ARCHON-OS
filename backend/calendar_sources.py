"""
calendar_sources.py
===================
Aggregation externer Fristen und Cron-Quellen.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import os
import sqlite3
from typing import Any, Dict, List, Optional

from archon.core.runtime import logger
from backend._mixin_protocols import CalendarMixinBase
from backend.calendar_ics import local_now, to_local


class CalendarSourcesMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    def _collect_kanban_deadlines(self) -> List[Dict[str, Any]]:
        try:
            from backend.db_paths import resolve_db as _resolve_db
            resolved_kanban = _resolve_db("kanban.db")
        except Exception:
            resolved_kanban = os.path.join(self.data_dir, "kanban.db")
        candidates = [
            self.kanban_db_path,
            resolved_kanban,
        ]
        db_path = next((p for p in candidates if p and os.path.isfile(p)), None)
        if not db_path:
            return []
        out: List[Dict[str, Any]] = []
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=3.0)
            try:
                conn.row_factory = sqlite3.Row
                cols = {r[1] for r in conn.execute("PRAGMA table_info(tasks)").fetchall()}
                date_col = "due_date" if "due_date" in cols else ("deadline" if "deadline" in cols else None)
                if not date_col:
                    return []
                rows = conn.execute(
                    f"SELECT id, title, status, {date_col} AS due FROM tasks WHERE {date_col} IS NOT NULL AND {date_col} != ''"
                ).fetchall()
                for r in rows:
                    out.append({
                        "id": f"kanban_{r['id']}",
                        "title": f"[Kanban] {r['title']}",
                        "date": str(r["due"])[:10],
                        "time": "",
                        "category": "deadline",
                        "source": "kanban",
                        "status": r["status"],
                    })
            finally:
                conn.close()
        except Exception as exc:
            logger.debug(f"[Calendar] Kanban-Fristen konnten nicht geladen werden: {exc}")
        return out

    def _collect_erp_due_dates(self, company_id: Optional[str] = None) -> List[Dict[str, Any]]:
        candidates = [self.erp_db_path] if self.erp_db_path else []
        try:
            from backend.tenant_context import tenant_context
            candidates.append(tenant_context.resolve_tenant_db("erp.db", company_id=company_id))
        except Exception as exc:
            logger.debug(f"[Calendar] Tenant-ERP-Pfad konnte nicht aufgeloest werden: {exc}")
        db_path = next((p for p in candidates if p and os.path.isfile(p)), None)
        if not db_path:
            return []
        out: List[Dict[str, Any]] = []
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=3.0)
            try:
                conn.row_factory = sqlite3.Row
                tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
                if "erp_documents" not in tables:
                    return []
                rows = conn.execute(
                    "SELECT id, doc_number, doc_type, due_date, amount_gross, status FROM erp_documents WHERE due_date IS NOT NULL AND due_date != ''"
                ).fetchall()
                for r in rows:
                    out.append({
                        "id": f"erp_{r['id']}",
                        "title": f"[ERP {r['doc_type']}] {r['doc_number']} ({r['amount_gross']} EUR)",
                        "date": str(r["due_date"])[:10],
                        "time": "",
                        "category": "payment_due",
                        "source": "erp",
                        "status": r["status"],
                    })
            finally:
                conn.close()
        except Exception as exc:
            logger.debug(f"[Calendar] ERP-Faelligkeiten konnten nicht geladen werden: {exc}")
        return out

    def _collect_n8n_routines(self, start_date: Optional[str], end_date: Optional[str]) -> List[Dict[str, Any]]:
        base_d = datetime.date.fromisoformat(start_date[:10]) if start_date else local_now().date()
        last_d = datetime.date.fromisoformat(end_date[:10]) if end_date else base_d + datetime.timedelta(days=6)
        routines = (
            ("n8n_morning_briefing", "[n8n] Morgen-Briefing", "07:30", range(5)),
            ("n8n_weekly_audit", "[n8n] Datenbank-Sicherung", "23:00", (6,)),
        )
        out: List[Dict[str, Any]] = []
        for offset in range(min((last_d - base_d).days, 400) + 1):
            day = base_d + datetime.timedelta(days=offset)
            for rid, title, clock, weekdays in routines:
                if day.weekday() in weekdays:
                    out.append({
                        "id": f"{rid}_{day.isoformat()}",
                        "title": title,
                        "date": day.isoformat(),
                        "time": clock,
                        "category": "cron",
                        "source": "n8n",
                    })
        return out

    def _collect_workflow_schedules(self) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        try:
            from backend.workflow_scheduler import list_schedules
            for s in list_schedules():
                if not s.get("enabled"):
                    continue
                nxt = to_local(str(s.get("next_run_at") or ""))
                if len(nxt) >= 10:
                    out.append({
                        "id": f"wfsched_{s['id']}",
                        "title": f"[Workflow] {s.get('title') or s['template_id']}",
                        "date": nxt[:10],
                        "time": nxt[11:16] if len(nxt) >= 16 else "08:00",
                        "start": nxt[:16],
                        "category": "cron",
                        "source": "workflow",
                        "notes": f"Trigger: {s.get('trigger_type')} | Cron: {s.get('cron_expr') or '-'}",
                    })
        except Exception as exc:
            logger.debug(f"[Calendar] Workflow-Schedules konnten nicht geladen werden: {exc}")
        return out
