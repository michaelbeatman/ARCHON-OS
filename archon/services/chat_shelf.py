"""Chats archivieren und löschen (ohne HTTP-Schicht).

``state.db`` gehört Hermes, daher bekommt sie keine neue Spalte: Archiv- und
Löschvermerke liegen wie die Chat-Quarantäne in einer kleinen Datei. Beim
Löschen verschwinden alle Nachrichten und der Titel; die Sitzungszeile bleibt
ohne Inhalt stehen, weil die Verbrauchs- und Kostenzahlen an ihr hängen.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from typing import Any, Dict, List

from archon.core.runtime import WORKSPACE_DIR
from archon.core.state_db import _get_profile_state_db, _get_state_db

SHELF_FILE = os.path.join(WORKSPACE_DIR, "data", "chat_shelf.json")
_LOCK = threading.Lock()


def _load() -> Dict[str, Dict[str, float]]:
    data: Any = {}
    try:
        with open(SHELF_FILE, "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except FileNotFoundError:
        pass
    except ValueError:
        data = {}
    source = data if isinstance(data, dict) else {}
    shelf: Dict[str, Dict[str, float]] = {}
    for key in ("archived", "deleted"):
        entries = source.get(key)
        shelf[key] = dict(entries) if isinstance(entries, dict) else {}
    return shelf


def _save(shelf: Dict[str, Dict[str, float]]) -> None:
    os.makedirs(os.path.dirname(SHELF_FILE), exist_ok=True)
    tmp = f"{SHELF_FILE}.tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(shelf, handle, indent=2)
    os.replace(tmp, SHELF_FILE)


def apply_shelf(sessions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Gelöschte Chats ausblenden und archivierte kennzeichnen."""
    shelf = _load()
    visible = []
    for session in sessions:
        session_id = str(session.get("id") or "")
        # Feste IDs (z. B. quickchat_<agent>) leben mit der nächsten Nachricht wieder auf.
        if session_id in shelf["deleted"] and not session.get("message_count"):
            continue
        session["archived"] = session_id in shelf["archived"]
        visible.append(session)
    return visible


def set_archived(session_id: str, archived: bool) -> None:
    with _LOCK:
        shelf = _load()
        if archived:
            shelf["archived"][session_id] = time.time()
        else:
            shelf["archived"].pop(session_id, None)
        _save(shelf)


def _clear_messages(conn: sqlite3.Connection, session_id: str) -> int:
    known = conn.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
    if not known:
        return 0
    conn.execute("DELETE FROM messages WHERE session_id = ?", (session_id,))
    conn.execute(
        "UPDATE sessions SET title = NULL, display_name = NULL, message_count = 0 WHERE id = ?",
        (session_id,),
    )
    conn.commit()
    return 1


def delete_session(session_id: str) -> bool:
    """Löscht den Inhalt eines Chats; ``False``, wenn es ihn nicht gibt."""
    with _get_state_db() as conn:
        found = _clear_messages(conn, session_id)
    profile_conn = _get_profile_state_db("telegram_bot")
    if profile_conn:
        with profile_conn as conn:
            found += _clear_messages(conn, session_id)
    if not found:
        return False
    with _LOCK:
        shelf = _load()
        shelf["archived"].pop(session_id, None)
        shelf["deleted"][session_id] = time.time()
        _save(shelf)
    return True
