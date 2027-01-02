"""Chatverlauf in state.db: Sitzungen, Nachrichten, Verbrauch, Quarantaene."""

from __future__ import annotations

import json
import os
import sqlite3
import sys
import time
from typing import Any, Dict, List, Optional

from archon.core.mission_control import _MC_STATE_CACHE
from archon.core.runtime import WORKSPACE_DIR, logger
from archon.core.state_db import _get_profile_state_db, _get_state_db

# Quarantäne-Status pro Agent (Chat-Pill). Bewusst kleine Datei statt neuer
# DB-Tabelle: die Info ist rein operativ und muss von UI + Stream gelesen werden.
_CHAT_QUARANTINE_FILE = os.path.join(WORKSPACE_DIR, "data", "chat_quarantine.json")


def _load_chat_quarantine() -> Dict[str, bool]:
    try:
        with open(_CHAT_QUARANTINE_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            return {str(k): bool(v) for k, v in data.items()}
    except (OSError, ValueError):
        pass
    return {}


def _save_chat_quarantine(state: Dict[str, bool]) -> None:
    os.makedirs(os.path.dirname(_CHAT_QUARANTINE_FILE), exist_ok=True)
    tmp = f"{_CHAT_QUARANTINE_FILE}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=2, ensure_ascii=False)
    os.replace(tmp, _CHAT_QUARANTINE_FILE)


def _quickchat_state_session_id(profile_id: str) -> str:
    """QuickChat teilt sich den Verlauf mit Master-/Agentenchat (state.db)."""
    return f"quickchat_{profile_id}"


def _ensure_state_session(session_id: str, source: str = "quickchat", profile_name: str = "", title: str = "", model: str = ""):
    """Legt die Sitzung in state.db an, falls sie noch nicht existiert."""
    try:
        with _get_state_db() as conn:
            _ensure_chat_schema(conn)
            row = conn.execute("SELECT id FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if row:
                return
            now = time.time()
            conn.execute(
                "INSERT INTO sessions (id, source, started_at, message_count, last_activity_at, profile_name, title, model) "
                "VALUES (?, ?, ?, 0, ?, ?, ?, ?)",
                (session_id, source, now, now, profile_name, title[:120] if title else None, model or None),
            )
            conn.commit()
    except Exception as e:
        logger.warning(f"[QuickChat] Session-Anlage fehlgeschlagen: {e}")

_COMPACTION_SUMMARY_PREFIXES = (
    "[compaction_marker",
    "[hierarchical_memory_state",
    "[kontext gekürzt",
    "[chat-history gekürzt",
    "… [gekürzt:",
)


def is_compaction_summary_turn(msg: Any) -> bool:
    """N11-F03/F04: einzige SSOT für verdichtete System-Turns.

    Nur explizit markierte System-Nachrichten aus der hauseigenen
    Kompressionskette dürfen als Kontext weiterlaufen. Freitext-System-Turns
    bleiben deny (Prompt-Injection).
    """
    if not isinstance(msg, dict):
        return False
    if str(msg.get("role") or "").strip().lower() != "system":
        return False
    content = str(msg.get("content") or "").strip()
    if not content:
        return False
    lowered = content.lower()
    return any(lowered.startswith(prefix) for prefix in _COMPACTION_SUMMARY_PREFIXES)


def history_with_dropped_marker(
    history: List[Dict[str, str]], limit: int, *,
    artifact: str = "state.db.messages", dropped: Optional[int] = None,
) -> List[Dict[str, str]]:
    """D07/D11: jede History-Kürzung trägt einen `dropped`-Marker.

    Für `core_dispatcher.py` / `archon/routers/agent_chat.py` (W3-B/D)
    bereitgestellt: dort wird `history[-8:]` still gekürzt. Aufrufer können
    diese Funktion vor dem Dispatch nutzen; der Marker ist kein erfundenes
    Ergebnis, sondern verweist auf die vollständige Fassung im Session-Store.
    """
    cap = max(1, int(limit))
    # N11-F03: verdichtete Summaries zählen NICHT als wegwerfbare Turns. Sie
    # bleiben vor dem Fenster erhalten, sonst geht die Kompression im
    # Dispatcher-/Stream-Pfad verloren.
    summaries = [m for m in (history or []) if is_compaction_summary_turn(m)]
    regular = [m for m in (history or []) if not is_compaction_summary_turn(m)]
    dropped = max(0, len(regular) - cap) if dropped is None else max(0, int(dropped))
    kept = regular[-cap:]
    if not dropped:
        return ([summaries[-1]] if summaries else []) + kept
    from backend.handoff_desk import mark_truncated
    marker = (
        f"[CHAT-HISTORY GEKÜRZT: {dropped} ältere Turns entfernt — "
        f"Vollversion im Session-Store ({artifact})]"
    )
    return ([summaries[-1]] if summaries else []) + [{"role": "system", "content": marker}] + [
        {"role": str(m.get("role") or ""), "content": mark_truncated(
            m.get("content", ""), 8000, artifact=artifact
        )} for m in kept
    ]


def load_recent_chat_history_with_marker(
    session_id: str, limit: int = 50
) -> List[Dict[str, str]]:
    """D11/S-11.6: Streame-History-Kürzung wird sichtbar ( statt stiller 50er-Cap ).

    Die Gesamtzahl aktiver Nachrichten wird gezaehlt; die Differenz zur
    geladenen Fenstergröße ist der echte `dropped`-Wert. Der Volltextort
    (state.db.messages) steht im Marker. Kein erfundenes Ergebnis.
    """
    cap = max(1, int(limit))
    with _get_state_db() as conn:
        _ensure_chat_schema(conn)
        total = int(conn.execute(
            "SELECT COUNT(*) FROM messages WHERE session_id = ? AND active = 1",
            (session_id,),
        ).fetchone()[0])
        rows = conn.execute(
            "SELECT role, content FROM messages WHERE session_id = ? AND active = 1 "
            "ORDER BY id DESC LIMIT ?",
            (session_id, cap),
        ).fetchall()
        # N11-F03: die letzte Kompressionssummary kann aelter als das 50er-
        # Fenster sein. Sie wird gezielt nachgeladen statt still zu verschwinden.
        summary_rows = conn.execute(
            "SELECT role, content FROM messages WHERE session_id = ? AND active = 1 "
            "AND role='system' ORDER BY id DESC LIMIT 20",
            (session_id,),
        ).fetchall()
    recent = [dict(r) for r in reversed(rows)]
    dropped = max(0, total - len(rows))
    latest_summary = next(
        (dict(r) for r in reversed(summary_rows) if is_compaction_summary_turn(dict(r))),
        None,
    )
    if latest_summary is not None and not any(
        str(m.get("content") or "") == str(latest_summary.get("content") or "")
        for m in recent
    ):
        recent.insert(0, latest_summary)
    if not dropped:
        return recent
    return history_with_dropped_marker(
        recent, cap,
        artifact=f"state.db.messages:{session_id}",
        dropped=dropped,
    )


def _load_state_history(session_id: str, limit: int = 12) -> List[Dict[str, str]]:
    """Liest die letzten Nachrichten einer Sitzung aus state.db als Chat-Historie."""
    try:
        with _get_state_db() as conn:
            total = conn.execute(
                "SELECT COUNT(*) FROM messages WHERE session_id = ? AND active = 1",
                (session_id,),
            ).fetchone()[0]
            rows = conn.execute(
                "SELECT role, content FROM messages WHERE session_id = ? AND active = 1 "
                "ORDER BY timestamp DESC LIMIT ?",
                (session_id, limit),
            ).fetchall()
        history = [{"role": r[0], "content": r[1]} for r in reversed(rows)]
        dropped = max(0, int(total or 0) - len(rows))
        if dropped:
            history = history_with_dropped_marker(history, len(history), dropped=dropped)
        return history
    except Exception:
        return []

# Bruchstelle-Reparatur: die State-DB enthielt kein sessions/messages-Schema
# (normal legt es der Hermes-Gateway an). Archon-Chats persistierten still in
# Nichts -> leerer Sessions-Pulldown, "no such table". Idempotente DDL mit dem
# Original-Schema (inkl. UNIQUE(title), das die IntegrityError-Fallbacks unten
# voraussetzen).
_CHAT_SCHEMA_DDL: tuple[str, ...] = (
    """CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        source TEXT,
        display_name TEXT,
        title TEXT UNIQUE,
        model TEXT,
        profile_name TEXT,
        started_at REAL,
        message_count INTEGER DEFAULT 0,
        last_activity_at REAL,
        input_tokens INTEGER DEFAULT 0,
        output_tokens INTEGER DEFAULT 0,
        estimated_cost_usd REAL DEFAULT 0.0,
        actual_cost_usd REAL DEFAULT 0.0
    )""",
    """CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT,
        timestamp REAL,
        token_count INTEGER,
        active INTEGER DEFAULT 1,
        compacted INTEGER DEFAULT 0
    )""",
    "CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id, id)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_last_activity ON sessions(last_activity_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_profile ON sessions(profile_name)",
)


def _ensure_chat_schema(conn: sqlite3.Connection) -> None:
    for ddl in _CHAT_SCHEMA_DDL:
        try:
            conn.execute(ddl)
        except Exception as e:
            logger.debug(f"[Chat Schema] DDL ignoriert: {e}")


def _ensure_session_exists(conn: sqlite3.Connection, session_id: str, profile_id: str, model: str, title: str):
    now = time.time()
    _ensure_chat_schema(conn)
    cur = conn.cursor()
    cur.execute("SELECT id FROM sessions WHERE id = ?", (session_id,))
    if not cur.fetchone():
        try:
            cur.execute("""
                INSERT INTO sessions (
                    id, source, display_name, title, model, profile_name, started_at, message_count,
                    input_tokens, output_tokens, estimated_cost_usd, actual_cost_usd
                ) VALUES (?, 'master_chat', ?, ?, ?, ?, ?, 0, 0, 0, 0.0, 0.0)
            """, (session_id, title[:50], title[:50], model, profile_id, now))
            conn.commit()
        except sqlite3.IntegrityError:
            # 12.10.2026: UNIQUE(title) - zwei Delegationen mit gleichem Auftragstext
            # (50-Zeichen-Schnitt) crashten. Idempotent: Zeitstempel der Session-ID
            # als Suffix (eindeutig pro Sekunde), bei Restkollision Nanotime.
            unique_title = f"{title[:36]} [{session_id[3:19]}]"
            try:
                cur.execute("""
                    INSERT INTO sessions (
                        id, source, display_name, title, model, profile_name, started_at, message_count,
                        input_tokens, output_tokens, estimated_cost_usd, actual_cost_usd
                    ) VALUES (?, 'master_chat', ?, ?, ?, ?, ?, 0, 0, 0, 0.0, 0.0)
                """, (session_id, unique_title, unique_title, model, profile_id, now))
                conn.commit()
            except sqlite3.IntegrityError:
                unique_title = f"{title[:30]} [{time.time_ns() % 1000000000}]"
                cur.execute("""
                    INSERT INTO sessions (
                        id, source, display_name, title, model, profile_name, started_at, message_count,
                        input_tokens, output_tokens, estimated_cost_usd, actual_cost_usd
                    ) VALUES (?, 'master_chat', ?, ?, ?, ?, ?, 0, 0, 0, 0.0, 0.0)
                """, (session_id, unique_title, unique_title, model, profile_id, now))
                conn.commit()


def _save_message_to_db(session_id: str, role: str, content: str, token_count: Optional[int] = None):
    try:
        with _get_state_db() as conn:
            _ensure_chat_schema(conn)
            now = time.time()
            conn.execute("""
                INSERT INTO messages (
                    session_id, role, content, timestamp, token_count, active, compacted
                ) VALUES (?, ?, ?, ?, ?, 1, 0)
            """, (session_id, role, content, now, token_count))
            conn.execute("""
                UPDATE sessions 
                SET message_count = message_count + 1, last_activity_at = ?
                WHERE id = ?
            """, (now, session_id))
            conn.commit()
    except Exception as e:
        logger.error(f"[Chat Persistence] Error saving message: {e}")


def _record_session_model_usage(session_id: str, model: str, in_tok: int, out_tok: int, cost_usd: float = 0.0, task: str = ""):
    try:
        with _get_state_db() as conn:
            now = time.time()
            _ensure_session_exists(conn, session_id, "default", model, f"Session {session_id}")
            task_val = task or ""
            conn.execute("""
                INSERT INTO session_model_usage (
                    session_id, model, billing_provider, billing_base_url, billing_mode, task,
                    api_call_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
                    reasoning_tokens, estimated_cost_usd, actual_cost_usd, first_seen, last_seen
                ) VALUES (?, ?, 'omniroute', 'http://omniroute:20128/v1', 'proxy', ?, 1, ?, ?, 0, 0, 0, ?, ?, ?, ?)
                ON CONFLICT(session_id, model, billing_provider, billing_base_url, billing_mode, task) DO UPDATE SET
                    api_call_count = api_call_count + 1,
                    input_tokens = input_tokens + excluded.input_tokens,
                    output_tokens = output_tokens + excluded.output_tokens,
                    estimated_cost_usd = estimated_cost_usd + excluded.estimated_cost_usd,
                    last_seen = excluded.last_seen
            """, (session_id, model, task_val, in_tok, out_tok, cost_usd, cost_usd, now, now))
            conn.execute("""
                UPDATE sessions 
                SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ?,
                    estimated_cost_usd = estimated_cost_usd + ?
                WHERE id = ?
            """, (in_tok, out_tok, cost_usd, session_id))
    except Exception as e:
        logger.error(f"[Chat Persistence] Error recording model usage: {e}")

    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_LIVE_TELEMETRY_CACHE"):
        live_cache = getattr(main_mod, "_LIVE_TELEMETRY_CACHE")
        if isinstance(live_cache, dict):
            live_cache["data"] = None
    if _MC_STATE_CACHE is not None and isinstance(_MC_STATE_CACHE, dict):
        _MC_STATE_CACHE["data"] = None
        _MC_STATE_CACHE["ts"] = 0.0


def record_task_tokens(task_id: str, agent_id: str, model: str, in_tok: int, out_tok: int, cost_usd: float = 0.0):
    """Zeichnet Token-Nutzung fuer Aufgaben und Hintergrund-Inferenz auf."""
    s_id = f"task_{task_id}" if not task_id.startswith("task_") else task_id
    t_key = f"{task_id}_{int(time.time())}"
    _record_session_model_usage(session_id=s_id, model=model, in_tok=in_tok, out_tok=out_tok, cost_usd=cost_usd, task=t_key)


def _db_get_sessions(profile_id: Optional[str] = None) -> List[Dict[str, Any]]:
    sessions_map: Dict[str, Dict[str, Any]] = {}

    # 1. Profil-Datenbanken prüfen (insb. telegram_bot)
    if not profile_id or profile_id.strip() in ("telegram_bot", "all"):
        try:
            prof_conn = _get_profile_state_db("telegram_bot")
            if prof_conn:
                with prof_conn as pconn:
                    pconn.row_factory = sqlite3.Row
                    prows = pconn.execute("""
                        SELECT id, title, profile_name, model, started_at, last_activity_at, message_count, estimated_cost_usd, source
                        FROM sessions 
                        ORDER BY COALESCE(last_activity_at, started_at) DESC
                        LIMIT 150
                    """).fetchall()
                    for r in prows:
                        d = dict(r)
                        d["profile_name"] = d.get("profile_name") or "telegram_bot"
                        d["source"] = d.get("source") or "telegram"
                        sessions_map[d["id"]] = d
        except Exception as e_p:
            logger.warning(f"[Chat Sessions] Fehler beim Lesen der Profil-DB (telegram_bot): {e_p}")

    # 2. Haupt-Datenbank (Root state.db)
    with _get_state_db() as conn:
        _ensure_chat_schema(conn)
        conn.row_factory = sqlite3.Row
        if profile_id and profile_id.strip():
            pid = profile_id.strip()
            if pid == "default":
                rows = conn.execute("""
                    SELECT id, title, profile_name, model, started_at, last_activity_at, message_count, estimated_cost_usd, source
                    FROM sessions 
                    WHERE profile_name = 'default' 
                       OR profile_name IS NULL 
                       OR profile_name = '' 
                       OR id LIKE '%_default' 
                       OR id LIKE '%_default_%'
                    ORDER BY COALESCE(last_activity_at, started_at) DESC
                    LIMIT 300
                """).fetchall()
            elif pid != "telegram_bot":
                rows = conn.execute("""
                    SELECT id, title, profile_name, model, started_at, last_activity_at, message_count, estimated_cost_usd, source
                    FROM sessions 
                    WHERE profile_name = ? OR id LIKE ? OR id LIKE ?
                    ORDER BY COALESCE(last_activity_at, started_at) DESC
                    LIMIT 300
                """, (pid, f"%_{pid}", f"%_{pid}_%")).fetchall()
            else:
                rows = conn.execute("""
                    SELECT id, title, profile_name, model, started_at, last_activity_at, message_count, estimated_cost_usd, source
                    FROM sessions 
                    WHERE profile_name = 'telegram_bot' OR id LIKE '%_telegram_bot%'
                    ORDER BY COALESCE(last_activity_at, started_at) DESC
                    LIMIT 100
                """).fetchall()
        else:
            rows = conn.execute("""
                SELECT id, title, profile_name, model, started_at, last_activity_at, message_count, estimated_cost_usd, source
                FROM sessions 
                ORDER BY COALESCE(last_activity_at, started_at) DESC
                LIMIT 300
            """).fetchall()
        for r in rows:
            d = dict(r)
            if d["id"] not in sessions_map:
                sessions_map[d["id"]] = d

    return list(sessions_map.values())


def _db_get_session_messages(session_id: str) -> List[Dict[str, Any]]:
    # 1. Zuerst Root-DB prüfen
    with _get_state_db() as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("""
            SELECT id, role, content, timestamp, token_count, compacted
            FROM messages
            WHERE session_id = ? AND active = 1
            ORDER BY id ASC
        """, (session_id,)).fetchall()
        if rows:
            return [dict(r) for r in rows]

    # 2. Falls nicht in Root-DB: Profil-DB prüfen (telegram_bot)
    prof_conn = _get_profile_state_db("telegram_bot")
    if prof_conn:
        with prof_conn as pconn:
            pconn.row_factory = sqlite3.Row
            prows = pconn.execute("""
                SELECT id, role, content, timestamp, token_count
                FROM messages
                WHERE session_id = ? AND active = 1
                ORDER BY id ASC
            """, (session_id,)).fetchall()
            if prows:
                return [dict(r) for r in prows]

    return []


def _db_rename_session(session_id: str, new_title: str) -> None:
    with _get_state_db() as conn:
        _ensure_chat_schema(conn)
        cur = conn.cursor()
        cur.execute("UPDATE sessions SET title = ?, display_name = ? WHERE id = ?", (new_title, new_title, session_id))
        conn.commit()
        if cur.rowcount == 0:
            # Fallback: Versuche case-insensitive oder partial ID
            cur.execute("UPDATE sessions SET title = ?, display_name = ? WHERE id LIKE ?", (new_title, new_title, f"{session_id}%"))
            conn.commit()
        if cur.rowcount == 0:
            # Session existiert noch nicht in der DB (z.B. neu initialisierter Chat ohne Vorab-Nachrichten)
            now = time.time()
            cur.execute("""
                INSERT OR REPLACE INTO sessions (
                    id, source, display_name, title, model, profile_name, started_at, message_count,
                    input_tokens, output_tokens, estimated_cost_usd, actual_cost_usd
                ) VALUES (?, 'master_chat', ?, ?, '', 'default', ?, 0, 0, 0, 0.0, 0.0)
            """, (session_id, new_title, new_title, now))
            conn.commit()


def _db_init_session_and_message(session_id: str, agent_id: str, model: str, title: str, user_msg: str) -> None:
    with _get_state_db() as conn:
        _ensure_session_exists(conn, session_id, agent_id, model, title)
    _save_message_to_db(session_id, "user", user_msg)


def _db_load_recent_chat_messages(session_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    with _get_state_db() as conn:
        _ensure_chat_schema(conn)
        conn.row_factory = sqlite3.Row
        rows = conn.execute("""
            SELECT role, content FROM messages
            WHERE session_id = ? AND active = 1
            ORDER BY id DESC LIMIT ?
        """, (session_id, limit)).fetchall()
        return [dict(r) for r in rows]
