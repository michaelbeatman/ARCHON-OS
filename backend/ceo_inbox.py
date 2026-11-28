"""Zentraler CEO-Posteingang (Vertrag 28.11.2026, TELEGRAM_ORG_CONTRACT.md §2).

Alle Ausgangsmeldungen anderer Module (Watchdog, Notification-Hub, Kanban,
Permissions, Agent-Router, …) landen hier. Der Posteingang ist ausdrücklich
KEIN Telegram-Kanal: `telegram_bot` ist nur Sprachorgan und sendet ausschließlich,
was `executive_decision_architect` ihm übergibt.

Speicher: ``config/ceo_inbox.json`` — atomar (Temp im selben Verzeichnis,
fsync, os.replace), prozessweiter Lock über die komplette Read-Modify-Write-
Sequenz. Ein fehlgeschlagener Schreibzug gibt keine Quittung zurück.
"""

from __future__ import annotations

import datetime
import json
import os
import secrets
import tempfile
import threading
from typing import Any, Dict, List, Optional

_APP_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INBOX_FILE = os.path.join(_APP_ROOT, "config", "ceo_inbox.json")

_LOCK = threading.RLock()
_PRIORITÄTEN = ("P0", "P1", "P2")
_MAX_NACHRICHTEN = 5000

__all__ = ["INBOX_FILE", "submit_to_ceo", "list_messages", "count_messages"]


def _leer() -> Dict[str, Any]:
    return {"messages": []}


def _laden() -> Dict[str, Any]:
    try:
        if os.path.exists(INBOX_FILE):
            with open(INBOX_FILE, "r", encoding="utf-8") as f:
                daten = json.load(f)
            if isinstance(daten, dict) and isinstance(daten.get("messages"), list):
                return daten
    except Exception as exc:
        # Kein stiller Verlust: eine unlesbare Inbox darf nicht durch eine
        # frische leere Datei überschrieben werden.
        raise RuntimeError(f"CEO-Posteingang nicht lesbar: {exc}") from exc
    return _leer()


def _speichern(daten: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(INBOX_FILE)) or ".", exist_ok=True)
    fd, tmp = tempfile.mkstemp(
        dir=os.path.dirname(os.path.abspath(INBOX_FILE)) or ".",
        prefix=".ceo_inbox_", suffix=".tmp",
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(daten, f, indent=2, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, INBOX_FILE)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def submit_to_ceo(
    source: str,
    priority: str,
    payload: Dict[str, Any],
    trace_id: str = "",
) -> Dict[str, Any]:
    """Nimmt eine Meldung für den CEO an und quittiert nur nach Persistenz.

    `priority` ist P0 (Notfall, zuerst an den CEO), P1 oder P2. Es wird
    ausschließlich der CEO-Posteingang geschrieben — kein Direktversand an
    Telegram. Die Priorisierung/Routine gehört dem CEO, nicht dem Sender.
    """
    quelle = str(source or "").strip()
    prio = str(priority or "").strip().upper()
    if not quelle:
        raise ValueError("source darf nicht leer sein")
    if prio not in _PRIORITÄTEN:
        raise ValueError(f"priority muss eine von {', '.join(_PRIORITÄTEN)} sein")
    if not isinstance(payload, dict):
        raise ValueError("payload muss ein Objekt sein")
    trace = str(trace_id or "").strip()

    quittung: Dict[str, Any] = {
        "id": f"ceo-{datetime.datetime.now().strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(3)}",
        "source": quelle,
        "priority": prio,
        "payload": payload,
        "trace_id": trace,
        "received_at": datetime.datetime.now().isoformat(),
        "zustaendig": "executive_decision_architect",
        "status": "eingegangen",
    }
    with _LOCK:
        daten = _laden()
        nachrichten = daten.setdefault("messages", [])
        nachrichten.append(quittung)
        if len(nachrichten) > _MAX_NACHRICHTEN:
            del nachrichten[:-_MAX_NACHRICHTEN]
        _speichern(daten)
    return quittung


def list_messages(limit: int = 100, priority: Optional[str] = None) -> List[Dict[str, Any]]:
    """Neueste zuerst; optional auf eine Priorität filtern."""
    prio = str(priority or "").strip().upper() or None
    with _LOCK:
        nachrichten = list(_laden().get("messages") or [])
    if prio:
        nachrichten = [m for m in nachrichten if str(m.get("priority") or "").upper() == prio]
    return list(reversed(nachrichten))[:max(1, min(int(limit or 100), 500))]


def count_messages() -> Dict[str, int]:
    with _LOCK:
        nachrichten = list(_laden().get("messages") or [])
    zaehler: Dict[str, int] = {p: 0 for p in _PRIORITÄTEN}
    for nachricht in nachrichten:
        prio = str(nachricht.get("priority") or "").upper()
        if prio in zaehler:
            zaehler[prio] += 1
    zaehler["total"] = len(nachrichten)
    return zaehler
