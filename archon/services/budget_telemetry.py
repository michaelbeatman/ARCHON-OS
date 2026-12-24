"""Aggregiert Archon-Router- & Kanban-Tokenverbrauch aus agentic_memory.db.

Ergänzt die Hermes-CLI state.db-Auswertung in Token-Guard (/api/guardian/stats)
und Mission Control (/api/mission-control/state), damit direkte OpenRouter-/LLM-
Aufrufe aus Chat und Kanban in KPIs, Trend-Kurve und Sparkline sichtbar sind.
"""

from __future__ import annotations

import datetime
import json
import os
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

# Nur die Sitzungsliste ist begrenzt. Summen und Tageswerte zaehlen alle Zeilen,
# sonst fehlten in Monats- und Jahresansicht stillschweigend die aeltesten Aufrufe.
_MAX_LISTED_RESERVATIONS = 2000


def _parse_iso_ts(raw: Any) -> float:
    if not raw:
        return 0.0
    try:
        return datetime.datetime.fromisoformat(str(raw).replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0.0


def _load_agent_models(memory_dir: str) -> Dict[str, str]:
    mapping: Dict[str, str] = {}
    for candidate in (
        os.path.join(memory_dir, "agent_profiles.json"),
        "/app/agent_profiles.json",
    ):
        if not os.path.isfile(candidate):
            continue
        try:
            with open(candidate, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            items = data.values() if isinstance(data, dict) else data
            for item in items:
                if not isinstance(item, dict):
                    continue
                aid = str(item.get("id") or item.get("profile_id") or "").strip()
                mdl = str(item.get("model") or "").strip()
                if aid and mdl:
                    mapping[aid] = mdl
            if mapping:
                break
        except Exception:
            continue
    return mapping


def filter_active_state_dbs(memory_dir: str, state_dbs: List[str]) -> List[str]:
    """Filtert state.db-Pfade auf aktive Profile (+ globale root state.db), damit inaktive (Zzz) nicht gescannt werden."""
    active: set[str] = {"default", "root"}
    for candidate in (os.path.join(memory_dir, "agent_profiles.json"), "/app/agent_profiles.json"):
        if not os.path.isfile(candidate):
            continue
        try:
            with open(candidate, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            items = data.values() if isinstance(data, dict) else data
            for item in items:
                if isinstance(item, dict) and str(item.get("status") or "").lower() != "inactive":
                    aid = str(item.get("id") or item.get("profile_id") or "").strip()
                    if aid:
                        active.add(aid)
            break
        except Exception:
            continue
    out: List[str] = []
    for db in state_dbs:
        if "/profiles/" not in db.replace("\\", "/"):
            out.append(db)
        else:
            prof = os.path.basename(os.path.dirname(db))
            if prof in active:
                out.append(db)
    return out


def _fetch_settled_reservations(memory_dir: str) -> List[Tuple[str, str, str, str, int, float, float, float]]:
    db_path = os.path.join(memory_dir, "agentic_memory.db")
    if not os.path.isfile(db_path):
        return []
    con: Optional[sqlite3.Connection] = None
    try:
        con = sqlite3.connect(db_path, timeout=5.0)
        con.execute("PRAGMA busy_timeout=5000;")
        rows = con.execute(
            """
            SELECT reservation_id, agent_id, COALESCE(task_id, ''), COALESCE(node_id, ''),
                   COALESCE(tokens_reserved, 0), COALESCE(cost_eur_reserved, 0.0),
                   created_at, settled_at
            FROM budget_reservations
            WHERE status = 'settled'
            ORDER BY COALESCE(settled_at, created_at) DESC
            """
        ).fetchall()
        out: List[Tuple[str, str, str, str, int, float, float, float]] = []
        for r in rows:
            f_ts = _parse_iso_ts(r[6])
            l_ts = _parse_iso_ts(r[7]) or f_ts
            out.append((str(r[0]), str(r[1] or "default"), str(r[2]), str(r[3]), int(r[4] or 0), float(r[5] or 0.0), f_ts, l_ts))
        return out
    except Exception:
        return []
    finally:
        if con:
            con.close()


def merge_archon_guardian_usage(
    memory_dir: str,
    min_ts: float,
    profiles_stats: List[Dict[str, Any]],
    models_stats: Dict[str, Dict[str, Any]],
    daily_trend: Dict[str, Dict[str, Any]],
    all_sessions_list: List[Dict[str, Any]],
) -> Tuple[int, float, int, float]:
    """Mischt abgerechnete Archon-Router-Aufrufe in die Guardian-Aggregation ein."""
    rows = _fetch_settled_reservations(memory_dir)
    if not rows:
        return 0, 0.0, 0, 0.0

    agent_models = _load_agent_models(memory_dir)
    by_profile: Dict[str, Dict[str, Any]] = {p["profile"]: p for p in profiles_stats}
    added_tokens = 0
    added_cost = 0.0
    added_calls = 0
    max_ts = 0.0

    for res_id, agent_id, task_id, node_id, tokens, cost, f_ts, l_ts in rows:
        ts = l_ts or f_ts
        if ts > max_ts:
            max_ts = ts
        if min_ts > 0 and ts < min_ts:
            continue
        if tokens <= 0 and cost <= 0:
            continue

        model_name = agent_models.get(agent_id) or "archon-router"
        added_tokens += tokens
        added_cost += cost
        added_calls += 1

        f_str = datetime.datetime.fromtimestamp(f_ts).strftime("%d.%m.%Y %H:%M") if f_ts else "-"
        l_str = datetime.datetime.fromtimestamp(l_ts).strftime("%d.%m.%Y %H:%M") if l_ts else "-"
        sess_label = task_id or node_id or res_id
        if added_calls <= _MAX_LISTED_RESERVATIONS:
            all_sessions_list.append(
                {
                    "session_id": sess_label,
                    "profile": agent_id,
                    "model": model_name,
                    "calls": 1,
                    "input_tokens": tokens,
                    "output_tokens": 0,
                    "cache_tokens": 0.0,
                    "total_tokens": tokens,
                    "cost": round(cost, 4),
                    "first_seen": f_str,
                    "last_seen": l_str,
                    "last_seen_ts": ts,
                }
            )

        d_str = datetime.datetime.fromtimestamp(ts).strftime("%Y-%m-%d") if ts else "Unbekannt"
        bucket = daily_trend.setdefault(d_str, {"tokens": 0, "cost": 0.0, "calls": 0})
        bucket["tokens"] += tokens
        bucket["cost"] += cost
        bucket["calls"] += 1

        m_entry = models_stats.setdefault(model_name, {"calls": 0, "total_tokens": 0, "cost": 0.0})
        m_entry["calls"] += 1
        m_entry["total_tokens"] += tokens
        m_entry["cost"] += cost

        p_entry = by_profile.get(agent_id)
        if p_entry is None:
            p_entry = {
                "profile": agent_id,
                "total_tokens": 0,
                "cache_read_tokens": 0.0,
                "total_with_cache": 0.0,
                "total_cost": 0.0,
                "total_calls": 0,
                "models": [],
            }
            by_profile[agent_id] = p_entry
            profiles_stats.append(p_entry)
        p_entry["total_tokens"] += tokens
        p_entry["total_with_cache"] += tokens
        p_entry["total_cost"] = round(float(p_entry["total_cost"]) + cost, 4)
        p_entry["total_calls"] += 1

    return added_tokens, added_cost, added_calls, max_ts


def merge_archon_sparkline_usage(
    memory_dir: str,
    now_ts: float,
    today_start_ts: float,
    minute_buckets: List[float],
    model_breakdown: Dict[str, float],
) -> Tuple[int, float, float, str, int, List[float]]:
    """Ergänzt die 15-Minuten-Sparkline (mit 24h-Fallback bei früheren Tages-Calls)."""
    rows = _fetch_settled_reservations(memory_dir)
    if not rows:
        return 0, 0.0, 0.0, "", 0, []

    agent_models = _load_agent_models(memory_dir)
    fifteen_min_ago = now_ts - 900.0
    day_ago = now_ts - 86400.0
    tokens_15m = 0
    today_cost = 0.0
    latest_ts = 0.0
    latest_model = ""
    latest_tokens = 0
    day_buckets = [0.0] * 15

    for _res_id, agent_id, _task_id, _node_id, tokens, cost, f_ts, l_ts in rows:
        ts = l_ts or f_ts
        if ts <= 0:
            continue
        model_name = agent_models.get(agent_id) or "archon-router"
        model_breakdown[model_name] = model_breakdown.get(model_name, 0.0) + cost
        if ts > latest_ts:
            latest_ts = ts
            latest_model = model_name
            latest_tokens = tokens
        if ts >= today_start_ts:
            today_cost += cost
        if ts >= fifteen_min_ago:
            tokens_15m += tokens
            idx = min(14, max(0, int((now_ts - ts) / 60.0)))
            minute_buckets[14 - idx] = round(minute_buckets[14 - idx] + (tokens / 1000.0), 1)
        if ts >= day_ago:
            idx24 = min(14, max(0, int((now_ts - ts) / (86400.0 / 15.0))))
            day_buckets[14 - idx24] = round(day_buckets[14 - idx24] + (tokens / 1000.0), 1)

    fallback = day_buckets if any(v > 0 for v in day_buckets) else []
    return tokens_15m, today_cost, latest_ts, latest_model, latest_tokens, fallback
