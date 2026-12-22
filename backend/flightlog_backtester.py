# -*- coding: utf-8 -*-
"""
backend/flightlog_backtester.py
===============================
Meilenstein 83: Agenten-Flugschreiber & Guardrail-Backtester
(flightlog & policy-backtester-Pattern).

1. Flugschreiber: Erkennt "gruen fehlgeschlagene" Runs (versteckte Tool-Fehler,
   Endlosschleifen, Token-Spikes, Effort-Collapse).
2. Backtester: Spielt neue Policy-Regeln vor Aktivierung gegen historische
   Tool-Calls ab und zeigt, welche Jobs sie blockiert oder verpasst haette.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Dict, Iterator, List, Optional, Tuple

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    # D12/BLOCKER: kein getrenntes flightlog.db mehr — der konsolidierte
    # ops.db-Pfad ist die einzige Autoritaet (db_paths.resolve_db mapped
    # flightlog.db -> ops.db, sobald Konsolidierung aktiv ist).
    from backend.db_paths import resolve_db as _resolve_db

    DEFAULT_DB_PATH = _resolve_db("flightlog.db")
except Exception:
    DEFAULT_DB_PATH = os.path.join(WORKSPACE_DIR, "data", "flightlog.db")


@contextmanager
def _connect(db_path: Optional[str] = None) -> Iterator[sqlite3.Connection]:
    path = db_path or DEFAULT_DB_PATH
    os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path, timeout=10.0)
    try:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("""
            CREATE TABLE IF NOT EXISTS flight_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id TEXT NOT NULL,
                agent_id TEXT NOT NULL,
                tool_name TEXT NOT NULL,
                args_json TEXT DEFAULT '{}',
                args_hash TEXT NOT NULL,
                tool_ok INTEGER NOT NULL DEFAULT 1,
                tokens_used INTEGER NOT NULL DEFAULT 0,
                created_at REAL NOT NULL
            )
        """)
        # D12/H-12-2: additiver Fehlercode (kein Replay, keine DB-Migration —
        # nur eine optionale Spalte in der bestehenden SQLite-Tabelle).
        columns = {str(row["name"]) for row in conn.execute("PRAGMA table_info(flight_events)").fetchall()}
        if "error_code" not in columns:
            conn.execute("ALTER TABLE flight_events ADD COLUMN error_code TEXT DEFAULT ''")
        # D13-M2: Trajektorien-Korrelation für zyklische Wiederholungen
        # ueber Agentgrenzen hinweg (A -> tool_x -> B -> tool_y -> A).
        if "trajectory_id" not in columns:
            conn.execute("ALTER TABLE flight_events ADD COLUMN trajectory_id TEXT DEFAULT ''")
        if "hop_index" not in columns:
            conn.execute("ALTER TABLE flight_events ADD COLUMN hop_index INTEGER NOT NULL DEFAULT -1")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_flight_run ON flight_events(run_id)")
        conn.commit()
        yield conn
    finally:
        conn.close()


def _flight_trajectory_context(run_id: str) -> Tuple[str, int]:  # noqa: F821  # type: ignore[name-definedname-definedname-defined]
    """Ermittelt Trajectory-ID/Hop-Index, falls der Produzent sie nicht reicht.

    Kein Schema-Replay: beide Werte sind additive Spalten und werden nur
    gefuellt, wenn der Chokepoint sie nicht explizit mitgibt.
    """
    tid = str(run_id or "").strip()
    hop = -1
    try:
        from backend.trajectory_budget import get_trajectory, normalize_trajectory_id
        if not tid.startswith("traj-"):
            tid = normalize_trajectory_id(None, root_ticket_id=tid)
        row = get_trajectory(tid)
        if row:
            hop = int(row.get("hops_used") or 0)
    except Exception:
        pass
    return tid, hop


def record_flight_event(
    run_id: str,
    agent_id: str,
    tool_name: str,
    args: Optional[Dict[str, Any]] = None,
    tool_ok: bool = True,
    tokens_used: int = 0,
    db_path: Optional[str] = None,
    error_code: str = "",
    trajectory_id: str = "",
    hop_index: int = -1,
) -> None:
    args_str = json.dumps(args or {}, sort_keys=True, ensure_ascii=False)
    args_hash = hashlib.sha256(f"{tool_name}:{args_str}".encode("utf-8")).hexdigest()[:16]
    if not str(trajectory_id or "").strip() or int(hop_index or -1) < 0:
        derived_tid, derived_hop = _flight_trajectory_context(run_id)
        trajectory_id = str(trajectory_id or "").strip() or derived_tid
        hop_index = int(hop_index) if int(hop_index or -1) >= 0 else derived_hop
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO flight_events (
                run_id, agent_id, tool_name, args_json, args_hash, tool_ok, tokens_used,
                created_at, error_code, trajectory_id, hop_index
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (run_id, agent_id, tool_name, args_str, args_hash, 1 if tool_ok else 0,
             int(tokens_used), time.time(), str(error_code or ""),
             str(trajectory_id or ""), int(hop_index)),
        )
        conn.commit()


def mirrored_run_ids(run_id: str, session_id: str = "") -> List[str]:
    """D13/HIGH: alle Namensräume, unter denen ein Flight-Event auffindbar sein muss.

    Der Tool-Chokepoint schreibt unter ``flightlog_run_id`` (trajectory/task ID),
    der Dispatcher frägt historisch ``current_trace_id()`` ab. Solange beide
    Keys auseinanderfallen, findet der Konsument keine Events. Diese Funktion
    liefert primäre ID + Session-ID + Trace-ID in stabiler Reihenfolge — ohne
    DB-Migration und ohne Event-Replay.
    """
    ids: List[str] = []
    for candidate in (run_id, session_id):
        value = str(candidate or "").strip()
        if value and value not in ids:
            ids.append(value)
    try:
        from backend.trace_context import current_trace_id
        trace = str(current_trace_id() or "").strip()
        if trace and trace not in ids:
            ids.append(trace)
    except Exception as exc:
        # Kein Trace-Kontext (z. B. Hintergrundjob) -> nur primärer Namensraum.
        import logging
        logging.getLogger("archon.flightlog").debug(
            "[Flightlog] Trace-ID für Mirror nicht verfügbar: %s", exc
        )
    return ids or ["no-trace"]


def mirror_flight_event_to_trace(
    run_id: str,
    agent_id: str,
    tool_name: str,
    args: Optional[Dict[str, Any]] = None,
    tool_ok: bool = True,
    tokens_used: int = 0,
    session_id: str = "",
    db_path: Optional[str] = None,
    error_code: str = "",
    trajectory_id: str = "",
    hop_index: int = -1,
) -> List[str]:
    """Spiegelt ein bereits geschriebenes Flight-Event unter der Trace-ID.

    Der Produzent (`tool_runtime._record_tool_flight_event`) schreibt nur unter
    dem primären `flightlog_run_id`. Diese Funktion schreibt ZUSÄTZLICH unter
    `current_trace_id()`, damit `_guard_silent_failures()` (core_dispatcher.py,
    A4) auch ohne Parameterweiterreichung die Events sieht. Es wird nie ein
    Event gelöscht oder überschrieben; die Spiegelung ist idempotent pro Call.
    """
    primary = str(run_id or "").strip() or "no-trace"
    written: List[str] = []
    for rid in mirrored_run_ids(primary, session_id):
        if rid == primary:
            continue  # primärer Event wurde bereits vom Chokepoint geschrieben
        record_flight_event(
            run_id=rid, agent_id=agent_id, tool_name=tool_name, args=args,
            tool_ok=tool_ok, tokens_used=tokens_used, db_path=db_path,
            error_code=error_code, trajectory_id=trajectory_id, hop_index=hop_index,
        )
        written.append(rid)
    return written


LOOP_WINDOW = 8
LOOP_MIN_REPEAT = 3


def _loop_evidence(event: Dict[str, Any]) -> str:
    """Trajectory-ID/Hop-Index als nachvollziehbaren Befund im Flag."""
    suffix = ""
    tid = str(event.get("trajectory_id") or "").strip()
    hop = int(event.get("hop_index") or -1)
    if tid:
        suffix += f"@{tid}"
    if hop >= 0:
        suffix += f":hop-{hop}"
    return suffix


# Lifecycle-Ereignisse des DAG-Runners sind keine Agent-Tool-Aufrufe und
# duerfen bei mehrstufigen HITL-Pausen nicht als Werkzeugschleife zaehlen.
_NON_TOOL_LOOP_EVENTS = frozenset({"dag_run_complete"})


def _detect_tool_loops(events: List[Dict[str, Any]]) -> Tuple[List[str], List[Dict[str, Any]]]:  # noqa: F821  # type: ignore[name-definedname-definedname-defined]
    """D13-M2: Loop-Erkennung unabhaengig von identischen args_hash.

    Regeln (ein Flag pro Tool, Prefix `tool_loop` bleibt kompatibel zum
    Dispatcher-Guard):
      1. args_hash-Streak >= 3 (altes Signal, behalten),
      2. tool_name >= 3 im gleitenden Fenster von ``LOOP_WINDOW`` Events,
      3. zyklische Wiederholung eines `(agent_id, tool_name)`-Musters der
         Laenge 2..4 — auch ueber Agentgrenzen hinweg (A->x->B->y->A).
    """
    tool_events = [
        e for e in events
        if str(e.get("tool_name") or "") not in _NON_TOOL_LOOP_EVENTS
    ]
    found: Dict[str, Dict[str, Any]] = {}
    n = len(tool_events)

    def _add(key: str, event: Dict[str, Any], rule: str) -> None:
        if key not in found:
            found[key] = {
                "flag": f"{key}{_loop_evidence(event)}",
                "rule": rule,
                "trajectory_id": str(event.get("trajectory_id") or ""),
                "hop_index": int(event.get("hop_index") or -1),
                "tool_name": str(event.get("tool_name") or ""),
            }

    streak = 1
    for i in range(1, n):
        same = (
            tool_events[i]["args_hash"] == tool_events[i - 1]["args_hash"]
            and tool_events[i]["tool_name"] == tool_events[i - 1]["tool_name"]
        )
        streak = streak + 1 if same else 1
        if streak >= LOOP_MIN_REPEAT:
            _add(f"tool_loop:{tool_events[i]['tool_name']}", tool_events[i], "args_hash_streak")

    for i, event in enumerate(tool_events):
        window = tool_events[max(0, i - LOOP_WINDOW + 1): i + 1]
        count = sum(1 for e in window if e.get("tool_name") == event.get("tool_name"))
        if count >= LOOP_MIN_REPEAT:
            _add(f"tool_loop:{event['tool_name']}", event, "tool_name_frequency")

    pairs = [
        (str(e.get("agent_id") or ""), str(e.get("tool_name") or ""))
        for e in tool_events
    ]
    for length in range(2, min(4, n // 2) + 1):
        for end in range(2 * length, n + 1):
            pattern = pairs[end - length:end]
            previous = pairs[end - 2 * length:end - length]
            if pattern == previous and len(set(pattern)) >= 2:
                idx = end - 1
                key = "tool_loop:cycle:" + "/".join(tool for _, tool in pattern)
                _add(key, tool_events[idx], "cyclic_agent_tool_pattern")
                break
        if any(d["rule"] == "cyclic_agent_tool_pattern" for d in found.values()):
            break

    details = list(found.values())
    return [str(d["flag"]) for d in details], details


def detect_silent_failures(
    run_id: str,
    final_status: str = "success",
    final_output: str = "",
    baseline_tokens: int = 10000,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Analysiert einen Run auf versteckte Fehler trotz 'success'-Status."""
    with _connect(db_path) as conn:
        rows = conn.execute(
            "SELECT tool_name, agent_id, args_hash, tool_ok, tokens_used, error_code, "
            "trajectory_id, hop_index FROM flight_events WHERE run_id = ? ORDER BY id ASC",
            (run_id,),
        ).fetchall()

    events = [dict(r) for r in rows]
    flags: List[str] = []

    hidden_errors = sum(1 for e in events if e["tool_ok"] == 0 and e.get("tool_name") not in ("delegation_run_complete", "dag_run_complete"))
    if hidden_errors > 0 and final_status == "success":
        # D12/H-12-2: bewusst UNABHAENGIG von der Laenge des Finaltextes —
        # ein langer, halluzinierter Finaltext darf einen leeren Tool-Output
        # nicht maskieren.
        flags.append(f"hidden_tool_errors:{hidden_errors}")

    # D12/H-12-2: EMPTY_TOOL_RESULT als eigenes, nachweisbares Flag. Das
    # deckt auch Legacy-Events ab, bei denen tool_ok noch 1 war.
    empty_results = sum(
        1 for e in events
        if str(e.get("error_code") or "") == "EMPTY_TOOL_RESULT"
    )
    if empty_results > 0 and final_status == "success":
        flags.append(f"empty_tool_result:{empty_results}")

    # D13-M2: Loop-Erkennung mit tool_name-Frequenz und zyklischem Muster —
    # identische args_hash bleiben nur eines von drei Signalen.
    loop_flags, loop_details = _detect_tool_loops(events)
    flags.extend(loop_flags)

    dag_complete_tokens = [
        int(e["tokens_used"] or 0)
        for e in events
        if str(e.get("tool_name") or "") == "dag_run_complete"
    ]
    non_dag_tokens = sum(
        int(e["tokens_used"] or 0)
        for e in events
        if str(e.get("tool_name") or "") != "dag_run_complete"
    )
    total_tokens = (
        max(max(dag_complete_tokens), non_dag_tokens)
        if dag_complete_tokens
        else non_dag_tokens
    )
    if baseline_tokens > 0 and total_tokens > baseline_tokens * 3:
        flags.append(f"token_spike:{total_tokens}")

    # D13/HIGH: `llm_dispatch`-Mirror-Events sind Korrelationsmarker, keine
    # echten Tool-Calls. Ein kurzer LLM-Text darf dadurch nicht falsch als
    # "effort_collapse" gelten (G-03: Effekt muss zum Produzenten passen).
    real_tool_events = [
        e for e in events
        if str(e.get("tool_name") or "") != "llm_dispatch"
    ]
    if final_status == "success" and len((final_output or "").strip()) < 20 and len(real_tool_events) > 0:
        flags.append("effort_collapse")

    return {
        "run_id": run_id,
        "silent_failure": len(flags) > 0,
        "flags": flags,
        "event_count": len(events),
        "empty_tool_results": empty_results,
        "total_tokens": total_tokens,
        "loop_details": loop_details,
    }


def backtest_policy(
    policy: Dict[str, Any],
    limit: int = 500,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Spielt historische Tool-Calls aus flight_events gegen eine neue Policy ab.
    `policy`: {"blocked_tools": [...], "blocked_arg_patterns": [...], "max_tokens_per_call": int}
    """
    blocked_tools = {str(t).lower() for t in (policy.get("blocked_tools") or [])}
    patterns = [re.compile(p, re.I) for p in (policy.get("blocked_arg_patterns") or [])]
    max_tok = int(policy.get("max_tokens_per_call") or 0)

    with _connect(db_path) as conn:
        rows = conn.execute(
            "SELECT id, run_id, agent_id, tool_name, args_json, tool_ok, tokens_used FROM flight_events ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()

    would_block: List[Dict[str, Any]] = []
    would_miss_failed: List[Dict[str, Any]] = []

    for r in rows:
        d = dict(r)
        hit_reason = None
        if d["tool_name"].lower() in blocked_tools:
            hit_reason = f"blocked_tool:{d['tool_name']}"
        elif any(pat.search(d["args_json"] or "") for pat in patterns):
            hit_reason = "blocked_arg_pattern"
        elif max_tok > 0 and int(d["tokens_used"] or 0) > max_tok:
            hit_reason = f"max_tokens:{d['tokens_used']}"

        if hit_reason:
            would_block.append({"event_id": d["id"], "run_id": d["run_id"], "tool": d["tool_name"], "reason": hit_reason})
        elif d["tool_ok"] == 0:
            would_miss_failed.append({"event_id": d["id"], "run_id": d["run_id"], "tool": d["tool_name"]})

    return {
        "evaluated_events": len(rows),
        "would_block_count": len(would_block),
        "would_block": would_block[:50],
        "would_miss_failed_count": len(would_miss_failed),
        "would_miss_failed": would_miss_failed[:50],
    }
