"""
Autonomer Morgen-Standup & Weckdienst für Archon OS (Pillar 1 & 7 / Proaktives Agentensystem)
Sammelt täglich (Standard 08:00 Uhr, konfigurierbar in settings.json) fällige Tasks,
Server-Zustände, Inbox-Nachrichten und Token-Kosten und generiert ein Führungs-Briefing.
"""

import asyncio
import datetime
import logging
import os
import sqlite3
import sys
from typing import Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import resolve_db as _resolve_db
    KANBAN_DB = _resolve_db("kanban.db")
    STATE_DB = _resolve_db("state.db")
except Exception:
    KANBAN_DB = os.path.join(WORKSPACE_DIR, "data", "kanban.db")
    STATE_DB = os.path.join(WORKSPACE_DIR, "data", "state.db")

UNKNOWN = "nicht bekannt"
_CLOSED_STATUSES = ("done", "archived", "cancelled")


def _load_tasks() -> Optional[Dict[str, List[str]]]:
    """Nicht erledigte Aufgaben je Status oder None, wenn das Board nicht lesbar ist."""
    if not os.path.exists(KANBAN_DB):
        return None
    try:
        conn = sqlite3.connect(KANBAN_DB, timeout=5.0)
        try:
            rows = conn.execute("SELECT title, assignee, status FROM tasks").fetchall()
        finally:
            conn.close()
    except sqlite3.Error as exc:
        logger.warning("Standup: Task-Abfrage fehlgeschlagen: %s", exc)
        return None
    groups: Dict[str, List[str]] = {"in_progress": [], "review": [], "blocked": [], "failed": [], "open": []}
    for title, assignee, status in rows:
        key = str(status or "todo").lower()
        if key not in _CLOSED_STATUSES:
            groups[key if key in groups else "open"].append(f"{title} ({assignee or 'Nicht zugewiesen'})")
    return groups


def _load_cost_today() -> Optional[float]:
    """Heutiger Verbrauch in USD (höherer Wert aus Hermes und Buchungsbeleg) oder None."""
    from backend.daily_budget import ledger_spend_usd

    values = [ledger_spend_usd()]
    if os.path.exists(STATE_DB):
        try:
            conn = sqlite3.connect(STATE_DB, timeout=5.0)
            try:
                midnight = datetime.datetime.combine(datetime.date.today(), datetime.time.min).timestamp()
                row = conn.execute(
                    "SELECT COALESCE(SUM(estimated_cost_usd), 0.0) FROM session_model_usage WHERE last_seen >= ?",
                    (int(midnight),),
                ).fetchone()
                values.append(float(row[0]))
            finally:
                conn.close()
        except sqlite3.Error as exc:
            logger.warning("Standup: Kosten-Abfrage fehlgeschlagen: %s", exc)
    known = [value for value in values if value is not None]
    return max(known) if known else None


def _load_standup_db_stats() -> Tuple[Optional[Dict[str, List[str]]], Optional[float], float]:
    from backend.daily_budget import daily_limit_usd

    return _load_tasks(), _load_cost_today(), daily_limit_usd()


async def _load_services() -> Optional[List[Tuple[str, bool]]]:
    """Dienste mit gemessenem Port oder None. Ohne Port wird nichts gemessen, also nicht mitgezählt."""
    try:
        from archon.core.provider_registry import get_provider

        telemetry = await get_provider("get_hud_telemetry")()
        measured = [
            (str(item.get("name") or item.get("id") or "?"), bool(item.get("active")))
            for item in telemetry.get("fleet", []) if item.get("port")
        ]
    except Exception as exc:
        logger.warning("Standup: Dienste-Abfrage fehlgeschlagen: %s", exc)
        return None
    return measured or None


def _services_line(online: Optional[List[str]], offline: Optional[List[str]]) -> str:
    if online is None or offline is None:
        return f"- Flotte: **{UNKNOWN}**"
    line = f"- Flotte: **{len(online)}/{len(online) + len(offline)} geprüfte Dienste erreichbar**"
    return line + (f" (nicht erreichbar: {', '.join(offline)})" if offline else "")


def _cost_line(cost: Optional[float], limit: float) -> str:
    if cost is None:
        return f"- Token-Verbrauch heute: **{UNKNOWN}**"
    line = f"- Token-Verbrauch heute: **${cost:.3f}**"
    if limit <= 0.0:
        return line + " (keine Tagesgrenze aktiv)"
    state = "Tagesbudget erreicht" if cost >= limit else "noch innerhalb des Tagesbudgets"
    return line + f" von ${limit:.2f} ({cost / limit * 100:.0f} %, {state})"


def _task_lines(tasks: Optional[Dict[str, List[str]]]) -> List[str]:
    if tasks is None:
        return [f"- Aufgaben: **{UNKNOWN}**"]
    labels = (("in_progress", "In Arbeit"), ("review", "Wartet auf Prüfung"), ("open", "Offen im Backlog"),
              ("blocked", "Blockiert"), ("failed", "Fehlgeschlagen"))
    lines = []
    for key, label in labels:
        names = tasks[key]
        detail = f" ({', '.join(names[:3])})" if names and key != "open" else ""
        lines.append(f"- {label}: **{len(names)} Tasks**{detail}")
    return lines


def _focus_lines(tasks: Optional[Dict[str, List[str]]], cost: Optional[float], limit: float,
                 offline: Optional[List[str]]) -> List[str]:
    """Nur Punkte, die sich aus gemessenen Werten ergeben."""
    points = []
    if cost is not None and 0.0 < limit <= cost:
        points.append("Tagesbudget ist erreicht: Betrag prüfen oder morgen weitermachen.")
    if tasks:
        for key, text in (("review", "Aufgaben warten auf Prüfung"), ("blocked", "Aufgaben sind blockiert"),
                          ("failed", "Aufgaben sind fehlgeschlagen")):
            if tasks[key]:
                points.append(f"{text}: {len(tasks[key])}.")
    if offline:
        points.append(f"Nicht erreichbare Dienste prüfen: {', '.join(offline)}.")
    if not points:
        return ["Aus den vorhandenen Werten ergibt sich kein dringender Punkt."]
    return [f"{number}. {point}" for number, point in enumerate(points, 1)]


async def generate_morning_standup(force: bool = True) -> dict:
    standup_time = "08:00"
    try:
        from backend.autonomy_settings import get_module_config
        cfg = get_module_config("inbox_watcher")
        standup_time = cfg.get("standup_time", "08:00")
        if not force and not cfg.get("standup_enabled", True):
            return {"status": "disabled", "message": "Proaktiver Morgen-Standup ist in den Einstellungen deaktiviert."}
    except Exception as exc:
        logger.debug("Standup: Modul-Konfiguration unlesbar: %s", exc)

    today_str = datetime.date.today().strftime("%Y-%m-%d")
    out_file = None
    now_str = datetime.datetime.now().strftime("%H:%M")

    tasks, today_cost, limit_usd = await asyncio.to_thread(_load_standup_db_stats)
    services = await _load_services()
    online = [name for name, is_up in services if is_up] if services is not None else None
    offline = [name for name, is_up in services if not is_up] if services is not None else None

    lines = [
        f"# 🌅 Archon OS Morgen-Briefing — {today_str} ({now_str} Uhr, Planzeit: {standup_time})",
        "",
        "### ⚡ System- & Flottenstatus",
        _services_line(online, offline),
        _cost_line(today_cost, limit_usd),
        "",
        "### 📋 Aufgaben & Pipeline-Prioritäten",
        *_task_lines(tasks),
        "",
        "### 🎯 Empfohlene Tages-Fokuspunkte",
        *_focus_lines(tasks, today_cost, limit_usd, offline),
        "",
        "---",
        f"*Automatisch aus den Daten in Archon erstellt um {now_str} Uhr.*"
    ]

    briefing_md = "\n".join(lines)

    # 5. In Obsidian Vault & Memory ablegen
    try:
        from local_memory_bridge import LocalMemoryBridge
        bridge = LocalMemoryBridge()
        vault_path = bridge.vault_path
        out_dir = os.path.join(vault_path, "01_PROJEKTE", "Daily_Briefings")
        os.makedirs(out_dir, exist_ok=True)
        out_file = os.path.join(out_dir, f"Briefing_{today_str}.md")
        with open(out_file, "w", encoding="utf-8") as f:
            f.write(briefing_md)
        bridge.record_learning("orchestrator", "Daily-Standup", f"Morgen-Briefing für {today_str} erstellt", briefing_md[:300])
    except Exception as e:
        print(f"[Standup] Vault save notice: {e}", file=sys.stderr)

    return {
        "status": "success",
        "date": today_str,
        "time": now_str,
        "standup_schedule_time": standup_time,
        "active_services": len(online) if online is not None else None,
        "total_services": len(services) if services is not None else None,
        "tasks_in_progress": len(tasks["in_progress"]) if tasks is not None else None,
        "tasks_open": len(tasks["open"]) if tasks is not None else None,
        "obsidian_file": out_file,
        "briefing_markdown": briefing_md
    }
