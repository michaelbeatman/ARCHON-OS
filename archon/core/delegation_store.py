"""Delegation: Sitzung, Nachrichten, Hintergrundaufgaben und Freigabekarten."""

from __future__ import annotations

import asyncio
import sqlite3
import sys
import time
from typing import Any, Dict, Optional

from archon.core.runtime import logger
from archon.core.state_db import _get_state_db

_DEPS: Dict[str, Any] = {}


def configure(**deps: Any) -> None:
    """Registriert Abhaengigkeiten aus main.py (einmalig beim Import)."""
    _DEPS.update(deps)


def _get_obsidian_vault_dir() -> str:
    # Pfad-SSOT: kein main.py-Fallback mehr, sondern der gemeinsame Resolver.
    from archon.core.runtime import resolve_obsidian_vault_path
    return resolve_obsidian_vault_path()


def _spawn_background(coro, name: str = ""):
    fn = _DEPS.get("_spawn_background")
    if fn:
        return fn(coro, name=name)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_spawn_background"):
        return main_mod._spawn_background(coro, name=name)
    return asyncio.create_task(coro, name=name)


def _ensure_session_exists(conn: sqlite3.Connection, session_id: str, profile_id: str, model: str, title: str):
    fn = _DEPS.get("_ensure_session_exists")
    if fn:
        return fn(conn, session_id, profile_id, model, title)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_ensure_session_exists"):
        return main_mod._ensure_session_exists(conn, session_id, profile_id, model, title)
    now = time.time()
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
    fn = _DEPS.get("_save_message_to_db")
    if fn:
        return fn(session_id, role, content, token_count=token_count)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_save_message_to_db"):
        return main_mod._save_message_to_db(session_id, role, content, token_count=token_count)
    try:
        with _get_state_db() as conn:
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
        logger.error(f"[Delegation] Fehler beim Speichern der Nachricht: {e}")


def _register_decision(
    *args: Any,
    trace_id: str = "",
    span_id: str = "",
    traceparent: str = "",
    **kwargs: Any,
) -> Any:
    """Entscheidungs-Registrierung + D16/M5: Trace am Artefakt persistieren.

    Die Signatur des konsumierenden ``main.register_decision`` bleibt unverändert
    (nicht in diesem Dateibesitz); der Trace-Kontext geht über den eigenen
    Kanban-Sidecar an dieselbe task_id. Damit ist das Vault-/Entscheidungs-
    Artefakt ohne SQLite-Join einem Span zuordenbar.
    """
    fn = _DEPS.get("register_decision")
    if not fn:
        main_mod = sys.modules.get("main")
        if main_mod and hasattr(main_mod, "register_decision"):
            fn = main_mod.register_decision
    # B6: fail-closed Vier-Augen — Entscheidungen aus dem Hintergrund haben
    # keinen HTTP-Session-Actor, daher einen benannten Service-Principal setzen.
    # Ein verifizierter Session-Actor hat Vorrang; ein leerer/whitespace-Wert
    # darf dagegen nie durchgereicht werden (setdefault greift nur bei fehlendem
    # Key, nicht bei '' — sonst 403 four_eyes_violation am decide-Endpoint).
    creator = str(kwargs.get("created_by") or "").strip()
    kwargs["created_by"] = creator or "service:delegation-review"
    result = fn(*args, **kwargs) if fn else None
    if fn is None:
        logger.warning("[Delegation] register_decision nicht verfuegbar.")
    if trace_id or span_id or traceparent:
        try:
            from backend.kanban_sidecar import set_task_trace_context

            ref_task = str(args[0] if args else kwargs.get("task_id") or "")
            set_task_trace_context(
                ref_task,
                trace_id=trace_id,
                span_id=span_id,
                traceparent=traceparent,
                source="delegation_review",
            )
        except Exception as exc:
            logger.warning("[Delegation] Trace-Kontext im Sidecar nicht gespeichert: %s", exc)
    return result


def _inherit_parent_taint(parent_session_id: str, child_session_id: str, taint_status: str) -> Optional[str]:
    """M6/D02: Taint der Parent-Session in die Kind-Session übernehmen.

    Der signierte Feldwert allein wirkt nicht: der zentrale Tool-Gate fragt
    ``session_taint_guard`` nach der *Kind*-Session. Ein Markierungsfehler
    (fail-closed) wird als Grundzeugnis zurückgegeben, damit der Dispatcher
    den Task blockieren kann.
    """
    normalized = str(taint_status or "").strip().lower()
    if normalized not in ("tainted", "unknown", ""):
        return None
    # R4/Fail-Closed: "unknown" (Lesefehler/fehlende Taint-Zeile) ist wie
    # kontaminiert zu behandeln — sonst laesst der Tool-Gate der Kind-Session
    # pay/git_push/telegram_send ohne Freigabe zu.
    unknown = normalized != "tainted"
    from backend.session_taint_guard import mark_session_tainted

    reason = (
        f"Delegations-Taint von Session {str(parent_session_id or '')[:120]} "
        + (
            "(unbekannter/nicht lesbarer Taint-Status -> fail-closed)"
            if unknown else "(signierter Kontext der Parent-Kante)"
        )
    )
    mark_session_tainted(
        str(child_session_id),
        source="taint_unknown_fail_closed" if unknown else "delegation",
        reason=reason,
    )
    return reason
