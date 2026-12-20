# -*- coding: utf-8 -*-
"""
backend/warrant_registry.py
===========================
Server-seitiges Warrant-Registry + strikter Lookup (04-02).

Herausgeloest aus ``backend/tool_warrants.py`` (LOC-Ratchet 345). Die Signatur-
und Constraint-Pruefung bleibt in ``tool_warrants`` — dieses Modul haelt nur
Zustand (Register, Widerrufe) und loest Warrants fail-closed pro
(Session, Tool) auf.
"""

from __future__ import annotations

import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

_WORKSPACE_DIR = Path(__file__).resolve().parents[1]
try:
    from backend.db_paths import resolve_db as _resolve_db
    _REVOCATION_DB_PATH = Path(_resolve_db("ops.db"))
except Exception:
    _REVOCATION_DB_PATH = _WORKSPACE_DIR / "data" / "ops.db"


def _revocation_conn(db_path: Optional[Path] = None) -> sqlite3.Connection:
    target = Path(db_path or _REVOCATION_DB_PATH)
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), timeout=5.0)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS revoked_tool_warrants (
            warrant_id TEXT PRIMARY KEY,
            revoked_at REAL NOT NULL
        )
        """
    )
    return conn

# Serverseitiges Warrant-Registry: der Client soll sein Warrant NICHT self-
# an den Tool-Endpunkt liefern können. Ausgestellte Warrants werden hier
# vorgehalten und vom Chokepoint gegen die Session aufgelöst.
_WARRANT_REGISTRY: Dict[str, list] = {}
_REGISTRY_LOCK = threading.RLock()
# 04-02: Widerrufene warrant_ids. Ein Widerruf ist nicht signiert, sondern
# serverseitiger Zustand — er muss VOR jedem Registry-Treffer greifen.
_REVOKED_WARRANT_IDS: set = set()
_WARRANT_VERIFIER: Optional[Callable[..., Dict[str, Any]]] = None


def set_warrant_verifier(fn: Callable[..., Dict[str, Any]]) -> None:
    """Registriert die Signatur-/Constraint-Prueffunktion aus tool_warrants (zyklenfrei)."""
    global _WARRANT_VERIFIER
    _WARRANT_VERIFIER = fn


def register_warrant(warrant: Dict[str, Any]) -> None:
    payload = warrant.get("payload") if isinstance(warrant, dict) else None
    if not isinstance(payload, dict):
        return
    sid = str(payload.get("session_id") or "").strip()
    if not sid:
        return
    with _REGISTRY_LOCK:
        _WARRANT_REGISTRY.setdefault(sid, []).append(warrant)
        # Alte/abgelaufene Einträge begrenzen (Memory-Hygiene)
        _WARRANT_REGISTRY[sid] = _WARRANT_REGISTRY[sid][-25:]


def session_entries(session_id: str) -> List[Dict[str, Any]]:
    """Registry-Eintraege einer Session, neueste zuerst (Kopie)."""
    with _REGISTRY_LOCK:
        return list(reversed(_WARRANT_REGISTRY.get(str(session_id or "").strip(), [])))


def revoke_warrant(warrant_id: str) -> bool:
    """Widerruft ein Warrant dauerhaft (RAM + SQLite WAL, ueberlebt Neustarts)."""
    wid = str(warrant_id or "").strip()
    if not wid:
        return False
    with _REGISTRY_LOCK:
        _REVOKED_WARRANT_IDS.add(wid)
        for sid, entries in list(_WARRANT_REGISTRY.items()):
            _WARRANT_REGISTRY[sid] = [
                w for w in entries
                if str((w.get("payload") or {}).get("warrant_id") or "") != wid
            ]
        try:
            with _revocation_conn() as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO revoked_tool_warrants (warrant_id, revoked_at) VALUES (?, ?)",
                    (wid, time.time()),
                )
                conn.commit()
        except Exception:
            pass
    return True


def is_warrant_revoked(warrant_id: str) -> bool:
    wid = str(warrant_id or "").strip()
    if not wid:
        return False
    with _REGISTRY_LOCK:
        if wid in _REVOKED_WARRANT_IDS:
            return True
        try:
            with _revocation_conn() as conn:
                row = conn.execute(
                    "SELECT 1 FROM revoked_tool_warrants WHERE warrant_id = ? LIMIT 1",
                    (wid,),
                ).fetchone()
                if row:
                    _REVOKED_WARRANT_IDS.add(wid)
                    return True
        except Exception:
            pass
        return False


def _deny(reason: str, code: str) -> Dict[str, Any]:
    return {"allowed": False, "reason": reason, "reason_code": code}


def lookup_warrant_strict(
    session_id: str,
    tool_name: str,
    warrant_id: str = "",
    now_ts: Optional[float] = None,
    verify_fn: Optional[Callable[..., Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """04-02: fail-closed Lookup pro (session, tool) — einzige Aufloesungsregel.

    - explizite ``warrant_id`` → ausschliesslich dieser exakte Warrant, kein
      Fallback auf den "neuesten Treffer";
    - sonst → ausschliesslich aktive, ungenutzte, nicht abgelaufene Warrants
      mit passender ``session_id`` + ``tool``; mehrere Kandidaten ⇒ Ablehnung.
    """
    verifier = verify_fn or _WARRANT_VERIFIER
    if verifier is None:
        return _deny("Warrant-Verifier nicht registriert (fail-closed).", "warrant_verifier_missing")

    sid, tool = str(session_id or "").strip(), str(tool_name or "").strip()
    now = now_ts if now_ts is not None else time.time()
    if not sid or not tool:
        return _deny("Warrant-Lookup ohne Session/Tool abgelehnt (fail-closed).", "warrant_lookup_invalid")
    wid = str(warrant_id or "").strip()
    if wid and is_warrant_revoked(wid):
        return _deny(f"Warrant '{wid}' wurde widerrufen.", "warrant_revoked")
    matches: List[Dict[str, Any]] = []
    for w in session_entries(sid):
        payload = w.get("payload") if isinstance(w, dict) else None
        if not isinstance(payload, dict) or str(payload.get("session_id") or "") != sid:
            continue
        cid = str(payload.get("warrant_id") or "")
        if wid:
            if cid != wid:
                continue
        elif is_warrant_revoked(cid) or payload.get("used_at"):
            continue
        if tool not in set(payload.get("allowed_tools") or []):
            continue
        if float(payload.get("expires_at") or 0) <= now:
            continue
        try:
            if not verifier(w, sid, tool, now_ts=now).get("allowed"):
                continue
        except Exception:
            continue
        matches.append(w)
        if wid:
            break
    if not matches:
        return _deny("Kein gueltiges Warrant fuer (session, tool).", "warrant_not_found")
    if len(matches) > 1:
        return _deny(f"Mehrdeutiger Warrant-Lookup ({len(matches)} aktive Kandidaten) abgelehnt.", "warrant_lookup_ambiguous")
    payload = matches[0].get("payload") or {}
    return {
        "allowed": True,
        "warrant": matches[0],
        "tool": tool,
        "warrant_id": str(payload.get("warrant_id") or ""),
    }
