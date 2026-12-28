# -*- coding: utf-8 -*-
"""Tagesbudget fuer alle bezahlten Aufrufe und verstaendliche Kosten-Meldungen.

Der im Guardian eingestellte Betrag ("daily_budget" in cost-budget.json, USD pro
Kalendertag) gilt fuer Chat, Workflows und Websuche gemeinsam. Gemessen wird am
eigenen Buchungsbeleg der BudgetBank (role_daily_budget_ledger).
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import sqlite3
from typing import Any, Callable, Dict, Optional

logger = logging.getLogger("archon.daily_budget")

DEFAULT_DAILY_BUDGET_USD = 2.0
USD_TO_EUR_RATE = 0.92

# Fuer beide Buchungswege: der Chat bucht nur EUR, Workflows buchen EUR und USD.
_SPEND_SQL = (
    "SELECT COALESCE(SUM(MAX(COALESCE(cost_usd, 0.0), COALESCE(cost_eur, 0.0) / 0.92)), 0.0) "
    "FROM role_daily_budget_ledger WHERE usage_date = ?"
)

_STOP_REASONS = (
    ("GLOBAL_DAILY_EUR_BUDGET_EXCEEDED", "Das Tagesbudget für alle Agenten ist verbraucht."),
    ("PROJECT_DAILY_EUR_BUDGET_EXCEEDED", "Das Tagesbudget dieses Projekts ist verbraucht."),
    ("PROJECT_MONTHLY_EUR_BUDGET_EXCEEDED", "Das Monatsbudget dieses Projekts ist verbraucht."),
    ("PROJECT_BUDGET_UNAVAILABLE", "Das Projektbudget kann gerade nicht geprüft werden."),
    ("ROLE_MONTHLY_EUR_BUDGET_EXCEEDED", "Das Monatsbudget dieses Agenten ist verbraucht."),
    ("ROLE_EUR_BUDGET_EXCEEDED", "Das Tagesbudget dieses Agenten ist verbraucht."),
    ("ROLE_TOKEN_BUDGET_EXCEEDED", "Das Tages-Tokenbudget dieses Agenten ist verbraucht."),
    ("ROLE_PAUSED_BUDGET", "Dieser Agent ist wegen seines Budgets pausiert."),
    ("TASK_EUR_BUDGET_EXCEEDED", "Die Kostengrenze dieser Aufgabe ist erreicht."),
    ("TASK_TOKEN_BUDGET_EXCEEDED", "Die Token-Grenze dieser Aufgabe ist erreicht."),
    ("NODE_TOKEN_BUDGET_EXCEEDED", "Die Kosten- oder Token-Grenze dieses Schritts ist erreicht."),
    ("TRAJECTORY_TOKEN_CAP", "Die Token-Grenze dieses Laufs ist erreicht."),
    ("TOKEN_CAP_REACHED", "Die Token-Grenze dieses Laufs ist erreicht."),
)


def _budget_config() -> Dict[str, Any]:
    path = os.path.expanduser("~/.hermes/cost-budget.json")
    if not os.path.exists(path):
        path = os.path.join(os.environ.get("HERMES_HOME") or "/opt/data", "cost-budget.json")
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else {}
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        logger.warning("[Tagesbudget] cost-budget.json nicht lesbar, Standard %.2f USD gilt: %s",
                       DEFAULT_DAILY_BUDGET_USD, exc)
        return {}


def override_active(config: Optional[Dict[str, Any]] = None) -> bool:
    """Notschalter: Umgebungsvariable oder "override": true in cost-budget.json."""
    if os.environ.get("ARCHON_BUDGET_OVERRIDE", "").strip().lower() in ("1", "true", "yes", "on"):
        return True
    return bool((_budget_config() if config is None else config).get("override", False))


def daily_limit_usd() -> float:
    """Geltendes Tagesbudget in USD; 0.0 bedeutet: keine Grenze."""
    config = _budget_config()
    if override_active(config):
        return 0.0
    try:
        return max(0.0, float(config.get("daily_budget", DEFAULT_DAILY_BUDGET_USD)))
    except (TypeError, ValueError):
        return DEFAULT_DAILY_BUDGET_USD


def spent_today_usd(conn: sqlite3.Connection) -> float:
    today = datetime.datetime.now().strftime("%Y-%m-%d")
    row = conn.execute(_SPEND_SQL, (today,)).fetchone()
    return float(row[0] or 0.0) if row else 0.0


def ledger_spend_usd(db_path: Optional[str] = None) -> Optional[float]:
    """Heutiger Verbrauch laut Buchungsbeleg oder None, wenn er nicht lesbar ist."""
    try:
        if db_path is None:
            from backend.db_paths import resolve_db

            db_path = resolve_db("agentic_memory.db")
        if not os.path.exists(db_path):
            return None
        conn = sqlite3.connect(db_path, timeout=5.0)
        try:
            return spent_today_usd(conn)
        finally:
            conn.close()
    except Exception as exc:
        logger.error("[Tagesbudget] Buchungsbeleg nicht lesbar: %s", exc)
        return None


def limit_message(spent_usd: float, limit_usd: float) -> str:
    return (
        f"Tagesbudget erreicht: heute {spent_usd:.2f} $ von {limit_usd:.2f} $ verbraucht oder reserviert. "
        "Du kannst den Betrag unter „Token Guard“ ändern oder morgen weitermachen."
    )


def daily_block(conn: sqlite3.Connection, now_iso: str, estimated_eur: float) -> str:
    """Meldung, falls der naechste Aufruf das Tagesbudget sprengt, sonst ''."""
    limit = daily_limit_usd()
    if limit <= 0.0 or estimated_eur <= 0.0:
        return ""
    reserved = conn.execute(
        "SELECT COALESCE(SUM(cost_eur_reserved), 0.0) FROM budget_reservations "
        "WHERE status = 'reserved' AND expires_at > ?",
        (now_iso,),
    ).fetchone()
    used = spent_today_usd(conn) + float(reserved[0] or 0.0) / USD_TO_EUR_RATE
    if used + estimated_eur / USD_TO_EUR_RATE <= limit:
        return ""
    return limit_message(used, limit)


def exhausted_message() -> str:
    """Meldung, falls das Tagesbudget schon verbraucht ist, sonst ''."""
    limit = daily_limit_usd()
    spent = ledger_spend_usd() if limit > 0.0 else None
    return limit_message(spent, limit) if spent is not None and spent >= limit else ""


def cost_stop_message(output: Any) -> str:
    """Uebersetzt einen Kosten-Code aus einem Schritt-Ergebnis in Klartext."""
    if not isinstance(output, dict):
        return ""
    if str(output.get("status") or "").lower() not in ("error", "failed", "blocked"):
        return ""
    content = str(output.get("content") or "")
    text = f"{output.get('error_code') or ''} {output.get('error') or ''} {content}"
    start = text.find("Tagesbudget erreicht:")
    if start >= 0:
        return text[start:].split("\n")[0].strip().rstrip(")")
    return next((message for code, message in _STOP_REASONS if code in text), "")


def book_external_cost(record: Callable[..., Dict[str, Any]], agent_id: str, cost_usd: float,
                       task_id: str = "") -> str:
    """Bucht Kosten ohne Modellaufruf (z. B. Websuche) ueber `record`. Liefert '' oder eine Warnung."""
    if cost_usd <= 0.0:
        return ""
    try:
        booked = record(agent_id, 0, cost_usd=cost_usd, project_task_id=task_id or None)
        if booked.get("status") == "settled":
            return ""
        reason = str(booked.get("reason") or booked.get("status"))
    except Exception as exc:
        reason = str(exc)
    logger.error("[Tagesbudget] Kosten %.4f USD nicht gebucht: %s", cost_usd, reason)
    return f"Kosten der Websuche ({cost_usd:.4f} $) konnten nicht ins Tagesbudget gebucht werden."
