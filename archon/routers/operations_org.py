"""Sub-Router fuer Org-Chart, Teams, Comm-Feed, Hierarchie und Concurrency Governance.

Ausgelagert aus backend/operations_api.py.
"""

import asyncio
import datetime
import json
import logging
import os
import sys
import uuid
import weakref
from typing import Any, Dict, List, NamedTuple, Optional

from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi import Depends as _ArchonDepends
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from archon.core.runtime import broadcast_event, subscribe_events, unsubscribe_events
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503
from archon.services.org_layout import keep_foreign_keys, read_org_file, standard_layout
from backend.operations_constants import TEAMS_DEFINITION, _get_org_hierarchy_file
from backend.role_budget_engine import (
    TASK_BUDGET_COST_CEILING_EUR,
    TASK_BUDGET_TOKEN_CEILING,
)

_archon_exc_logger = logging.getLogger("operations_org")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


# =========================================================================
# F-061: EIN zentraler Comm-Feed-Poller pro Event-Loop.
# =========================================================================
# Vorher oeffnete operations_kanban.js eine ZWEITE EventSource auf
# /comm-feed/stream; der Generator pollte SQLite alle 1,5 s PRO CLIENT.
# Jetzt liest genau eine Hintergrundaufgabe pro Loop die task_events und
# verteilt sie ueber broadcast_event("comm_message", ...) an den gemeinsamen
# archon:sse-Bus (eine Verbindung pro Seite, eine Poll-Frequenz total).
_COMM_BRIDGE_TASKS = weakref.WeakKeyDictionary()  # type: ignore[var-annotated]# loop -> asyncio.Task


async def _comm_feed_bridge_loop():
    deps = _get_ops_deps()
    last_seen_time = datetime.datetime.now().isoformat()
    while True:
        try:
            last_seen_time, items = await asyncio.to_thread(
                _poll_comm_feed_sync,
                last_seen_time,
                deps.get_kanban_connection,
                deps.load_profiles_map,
                deps.get_fallback_avatar,
            )
            for item in items:
                broadcast_event("comm_message", item)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            _archon_exc_logger.warning("[CommBridge] Poll-Fehler: %s", exc)
        await asyncio.sleep(1.5)


async def _ensure_comm_bridge() -> None:
    """Startet den zentralen Comm-Bridge genau einmal pro Event-Loop."""
    loop = asyncio.get_running_loop()
    task = _COMM_BRIDGE_TASKS.get(loop)
    if task is not None and not task.done():
        return
    task = asyncio.create_task(_comm_feed_bridge_loop(), name="archon-comm-feed-bridge")
    _COMM_BRIDGE_TASKS[loop] = task


class OpsDeps(NamedTuple):
    """Benannte Operations-Abhaengigkeiten (abwaertskompatibles 6-Tupel).

    Ersetzt das anonyme positionale 6-Tupel, ohne bestehende positionale
    Entpacker oder Index-Zugriffe ([0]..[5]) zu brechen. Die Aufloesung
    bleibt bewusst zur Aufrufzeit, damit Monkeypatches auf
    ``backend.operations_api.*`` (z. B. ``_get_kanban_connection``) greifen.
    """

    load_profiles_map: Any
    get_fallback_avatar: Any
    get_kanban_connection: Any
    profiles_file: Any
    workspace_dir: Any
    profiles_map_cache: Any


def _get_ops_deps() -> OpsDeps:
    from backend.operations_api import (
        _PROFILES_MAP_CACHE,
        PROFILES_FILE,
        WORKSPACE_DIR,
        _get_fallback_avatar,
        _get_kanban_connection,
        _load_profiles_map,
    )
    return OpsDeps(
        load_profiles_map=_load_profiles_map,
        get_fallback_avatar=_get_fallback_avatar,
        get_kanban_connection=_get_kanban_connection,
        profiles_file=PROFILES_FILE,
        workspace_dir=WORKSPACE_DIR,
        profiles_map_cache=_PROFILES_MAP_CACHE,
    )


# =========================================================================
# 2. ORG-CHART & TEAMS ENDPOINT
# =========================================================================
_ORG_CHART_CACHE: dict = {"ts": 0.0, "data": None}
@router.get("/org-chart")
def get_org_chart():
    """Gibt das vollständige hierarchische Organigramm mit den 3 Ebenen zurück."""
    import time as _time
    now = _time.monotonic()
    if _ORG_CHART_CACHE["data"] is not None and now - _ORG_CHART_CACHE["ts"] < 5.0:
        return _ORG_CHART_CACHE["data"]
    deps = _get_ops_deps()
    profiles = deps.load_profiles_map()

    task_counts = {}
    try:
        conn = deps.get_kanban_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT assignee, count(*) as cnt FROM tasks WHERE status != 'done' GROUP BY assignee")
        for row in cursor.fetchall():
            if row["assignee"]:
                task_counts[row["assignee"]] = row["cnt"]
        conn.close()
    except Exception as exc:
        print(f"[OperationsAPI] Task-Counts konnten nicht geladen werden (Kanban-DB): {exc}", file=sys.stderr)

    budget_conn = None
    try:
        from backend.role_budget_engine import budget_read_conn
        budget_conn = budget_read_conn()
    except Exception as exc:
        _archon_exc_logger.debug("[operations_org] Gemeinsame Budget-Verbindung nicht verfuegbar: %s", exc)

    def _enrich(agent_id: str, is_lead: bool = False):
        p = profiles.get(agent_id, {})
        budget_info = {}
        try:
            from backend.role_budget_engine import get_role_usage_today
            u = get_role_usage_today(agent_id, conn=budget_conn)
            budget_info = {
                "daily_token_budget": u["daily_token_budget"],
                "daily_cost_limit_eur": u["daily_cost_limit_eur"],
                "tokens_used_today": u["tokens_used_today"],
                "cost_eur_today": u["cost_eur_today"],
                "token_utilization_pct": u["token_utilization_pct"],
                "budget_status": u["budget_status"],
            }
        except Exception as _exc:
            _archon_exc_logger.debug("[operations_org] Ignorierte Ausnahme (Z.202): %s", _exc)
        return {
            "id": agent_id,
            "name": p.get("name") or agent_id,
            "category": p.get("category") or "Spezialist",
            "role": p.get("role") or p.get("category") or "Experte",
            "avatar": p.get("avatar") or deps.get_fallback_avatar(agent_id),
            "model": p.get("model") or "deepseek/deepseek-chat",
            "provider": p.get("provider") or "omniroute",
            "is_lead": is_lead,
            "active_tasks": task_counts.get(agent_id, 0),
            "status": "paused" if budget_info.get("budget_status") == "paused_budget" else "active",
            **budget_info,
        }

    try:
        chairman = _enrich("executive_decision_architect", is_lead=True)
        orchestrator = _enrich("system_architect_orchestrator", is_lead=True)

        teams = []
        for t in TEAMS_DEFINITION:
            lead = _enrich(t["lead_id"], is_lead=True)  # type: ignore[arg-type]
            members = [_enrich(m_id) for m_id in t["members"] if m_id != t["lead_id"] and m_id in profiles]
            teams.append({"id": t["id"], "name": t["name"], "color": t["color"], "lead": lead, "member_count": len(members) + 1, "members": members})
    finally:
        if budget_conn is not None:
            budget_conn.close()

    result = {
        "status": "success",
        "tier1_executive": {"chairman": chairman, "orchestrator": orchestrator, "title": "Unternehmensführung & System-Architektur"},
        "teams": teams,
        "total_agents": len(profiles),
    }
    _ORG_CHART_CACHE.update({"ts": _time.monotonic(), "data": result})
    return result


# =========================================================================
# 3. INTER-AGENT COMMUNICATION FEED
# =========================================================================

class CommBroadcastRequest(BaseModel):
    author: str = "commander"
    message: str
    task_id: Optional[str] = None
    target: Optional[str] = None


@router.post("/comm-feed/broadcast")
def broadcast_comm_message(req: CommBroadcastRequest):
    """Sendet eine Funkmeldung oder Agenten-Kommunikation in den Feed."""
    deps = _get_ops_deps()
    conn = deps.get_kanban_connection()
    try:
        now_iso = datetime.datetime.now().isoformat()
        cur = conn.cursor()
        payload = json.dumps({
            "author": req.author,
            "message": req.message,
            "target": req.target or "all",
            "broadcast": True,
        }, ensure_ascii=False)
        task_id = req.task_id or "system_broadcast"
        cur.execute("""
            INSERT INTO task_events (task_id, kind, payload, created_at)
            VALUES (?, 'broadcast', ?, ?)
        """, (task_id, payload, now_iso))
        conn.commit()
        return {"status": "success", "created_at": now_iso}
    finally:
        conn.close()


class AgentInstructionRequest(BaseModel):
    """D01-H2: echte Aufgabe statt reines Funkverkehr-Event.

    Der JS-Konsument (Partition C) muss den Erfolg ausschliesslich am
    zurueckgegebenen ``task_id`` erkennen — nicht an ``status``.
    """

    author: str = "commander"
    message: str
    agent_id: str
    parent_project_id: Optional[str] = None
    title: Optional[str] = None
    priority: int = 2


@router.post("/tasks")
def create_agent_instruction_task(req: AgentInstructionRequest):
    """Erzeugt einen ECHTEN Agenten-Task und liefert ``task_id`` zurueck.

    D01-H2: Die fruehere UI-Schaltflaeche rief ``POST /comm-feed/broadcast``
    auf; dort wurde nur eine ``task_events``-Zeile geschrieben und Erfolg
    gemeldet, ohne dass ein Task existierte. Dieser Endpunkt legt jetzt eine
    echte Zeile in ``tasks`` an (Konsument: regulärer Kanban-/Dispatch-Loop),
    schreibt zusaetzlich den Feed-Eintrag mit der echten Task-ID und
    verifiziert den Task vor der Antwort. Bei jedem Fehler: HTTPException,
    kein Erfolg, keine ``task_id``.
    """
    message = str(req.message or "").strip()
    agent_id = str(req.agent_id or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Nachricht darf nicht leer sein.")
    if not agent_id:
        raise HTTPException(status_code=400, detail="agent_id darf nicht leer sein.")

    title = str(req.title or message).strip()[:200] or message[:200]
    task_id = f"task-{uuid.uuid4().hex[:12]}"
    now_iso = datetime.datetime.now().isoformat()
    priority = max(0, min(5, int(req.priority or 0)))
    author = str(req.author or "commander")

    deps = _get_ops_deps()
    conn = deps.get_kanban_connection()
    try:
        cur = conn.cursor()
        # Echter Seiteneffekt: Task-Zeile in der Kanban-DB. Status "review"
        # entspricht dem MC-Gate "approval" (_mc_status_to_db in
        # archon/core/mission_control.py) — kein Auto-Start ohne Freigabe.
        cur.execute(
            """
            INSERT INTO tasks (id, title, body, assignee, status, priority, created_by, created_at, project_id)
            VALUES (?, ?, ?, ?, 'review', ?, ?, ?, ?)
            """,
            (task_id, title, message, agent_id, priority, author, now_iso, req.parent_project_id),
        )
        # Feed-Eintrag bleibt erhalten, zeigt jetzt aber auf den echten Task.
        payload = json.dumps({
            "author": author,
            "message": message,
            "target": agent_id,
            "broadcast": False,
            "instruction_task_id": task_id,
        }, ensure_ascii=False)
        cur.execute(
            """
            INSERT INTO task_events (task_id, kind, payload, created_at)
            VALUES (?, 'broadcast', ?, ?)
            """,
            (task_id, payload, now_iso),
        )
        conn.commit()

        # Verifikation im Produktivpfad: der Task muss lesbar und dem
        # angegebenen Agenten zugewiesen sein, sonst fail-closed.
        proof = cur.execute(
            "SELECT 1 FROM tasks WHERE id = ? AND assignee = ?",
            (task_id, agent_id),
        ).fetchone()
        if proof is None:
            raise HTTPException(status_code=500, detail="Task-Verifikation fehlgeschlagen.")
    except HTTPException:
        raise
    except Exception as exc:
        try:
            conn.rollback()
        except Exception:
            pass
        _archon_exc_logger.error("[D01-H2] Task-Erzeugung fehlgeschlagen: %s", exc)
        raise HTTPException(status_code=500, detail="Agenten-Task konnte nicht angelegt werden.") from exc
    finally:
        conn.close()

    # Best-Effort UI-Refresh; darf den bereits verifizierten Task nicht
    # nachtraeglich als Fehler markieren.
    try:
        broadcast_event("task_captured", {
            "action": "agent_instruction",
            "task_id": task_id,
            "agent_id": agent_id,
            "status": "review",
        })
    except Exception as exc:
        _archon_exc_logger.debug("[D01-H2] task_captured Event nicht zugestellt: %s", exc)

    # Vertrag fuer Partition C: Erfolg NUR bei nicht leerem ``task_id``.
    return {"status": "success", "task_id": task_id, "agent_id": agent_id, "created_at": now_iso}


@router.get("/comm-feed")
async def get_communication_feed(limit: int = Query(50), agent_filter: Optional[str] = Query(None)):
    """Liefert den chronologischen internen Kommunikationsfluss aller Agenten.

    F-061: der Initial-Snapshot startet zugleich den EINEN zentralen
    Bridge-Poller. Danach kommen neue Meldungen ueber den gemeinsamen
    archon:sse-Bus — die Seite braucht keine zweite EventSource mehr.
    """
    if hasattr(limit, "default"):
        limit = limit.default
    try:
        limit = int(limit)
    except Exception:
        limit = 50
    if hasattr(agent_filter, "default"):
        agent_filter = agent_filter.default  # type: ignore[union-attr]

    await _ensure_comm_bridge()

    def _load_feed_sync():
        deps = _get_ops_deps()
        conn = deps.get_kanban_connection()
        cursor = conn.cursor()

        cursor.execute("""
            SELECT e.id, e.task_id, e.kind, e.payload, e.created_at, t.title as task_title, t.assignee
            FROM task_events e
            LEFT JOIN tasks t ON e.task_id = t.id
            WHERE e.kind IN ('task_comment', 'broadcast', 'status_change', 'agent_started', 'agent_completed', 'human_takeover_requested', 'human_takeover_resolved', 'emergency_abort')
            ORDER BY e.created_at DESC
            LIMIT ?
        """, (limit * 2,))

        events = cursor.fetchall()
        conn.close()

        profiles = deps.load_profiles_map()
        feed_items = []

        for r in events:
            row = dict(r)
            payload_data = {}
            try:
                payload_data = json.loads(row["payload"])
            except Exception as exc:
                print(f"[OperationsAPI] Ungueltiges Event-Payload uebersprungen: {exc}", file=sys.stderr)

            kind = row.get("kind") or "comment"
            author_id = payload_data.get("author") or payload_data.get("agent") or "system"
            target_id = payload_data.get("target") or row.get("assignee")

            prof = profiles.get(author_id, {})
            author_name = prof.get("name") or author_id
            author_avatar = prof.get("avatar") or deps.get_fallback_avatar(author_id)

            target_prof = profiles.get(target_id, {}) if target_id else {}
            target_name = target_prof.get("name") or target_id

            msg_text = payload_data.get("message") or payload_data.get("comment") or ""
            if not msg_text and kind == "status_change":
                msg_text = f"Status geändert auf '{payload_data.get('to_status', 'unbekannt')}'"
            elif not msg_text and kind == "agent_started":
                msg_text = f"Agent {author_name} hat die Bearbeitung begonnen."
            elif not msg_text and kind == "agent_completed":
                msg_text = f"Agent {author_name} hat den Auftrag abgeschlossen."

            is_broadcast = payload_data.get("broadcast", False) or kind == "broadcast"

            item = {
                "id": f"event_{row['id']}",
                "timestamp": row["created_at"],
                "author_id": author_id,
                "author_name": author_name,
                "author_avatar": author_avatar,
                "target_id": target_id,
                "target_name": target_name,
                "task_id": row["task_id"],
                "task_title": row.get("task_title") or "System",
                "kind": kind,
                "message": msg_text,
                "is_broadcast": is_broadcast,
                "takeover_requested": kind == "human_takeover_requested",
                "takeover_resolved": kind == "human_takeover_resolved",
                "emergency_abort": kind == "emergency_abort",
            }

            if kind == "human_takeover_requested":
                item["author_name"] = "Hermes Bot Desktop"
                item["author_avatar"] = "/static/avatars/avatar_002.jpg"
                item["target_name"] = "Commander (Leitstand)"
            elif kind == "human_takeover_resolved":
                item["author_name"] = "Commander (Leitstand)"
                item["author_avatar"] = "/static/avatars/avatar_001.jpg"
                item["target_name"] = "Alle Agenten"
            elif kind == "emergency_abort":
                item["author_name"] = "Commander (Not-Aus)"
                item["author_avatar"] = "/static/avatars/avatar_001.jpg"
                item["target_name"] = "System-Sicherheit"

            feed_items.append(item)

        def _parse_ts(val):
            if not val:
                return 0.0
            if isinstance(val, (int, float)):
                return float(val) if val < 1e11 else float(val) / 1000.0
            if isinstance(val, str):
                try:
                    if val.isdigit():
                        v = float(val)
                        return v if v < 1e11 else v / 1000.0
                    dt = datetime.datetime.fromisoformat(val.replace("Z", "+00:00"))
                    return dt.timestamp()
                except Exception:
                    return 0.0
            return 0.0

        for item in feed_items:
            ts = item.get("timestamp")
            if isinstance(ts, (int, float)):
                try:
                    sec = ts if ts < 1e11 else ts / 1000.0
                    item["timestamp"] = datetime.datetime.fromtimestamp(sec).isoformat()
                except Exception:
                    item["timestamp"] = str(ts)

        feed_items.sort(key=lambda x: _parse_ts(x.get("timestamp")), reverse=True)

        if agent_filter:
            feed_items = [item for item in feed_items if item.get("author_id") == agent_filter or item.get("target_id") == agent_filter]

        return {
            "status": "success",
            "feed": feed_items[:limit],
            "total": len(feed_items),
        }

    return await asyncio.to_thread(_load_feed_sync)


def _poll_comm_feed_sync(
    last_seen_time: str,
    _get_kanban_connection,
    _load_profiles_map,
    _get_fallback_avatar,
) -> tuple[str, list]:
    conn = _get_kanban_connection()
    items = []  # type: ignore[var-annotated]
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT e.id, e.task_id, e.kind, e.payload, e.created_at, t.title as task_title, t.assignee
            FROM task_events e
            LEFT JOIN tasks t ON e.task_id = t.id
            WHERE e.created_at > ?
            ORDER BY e.created_at ASC
            LIMIT 20
        """, (last_seen_time,))
        new_events = cursor.fetchall()
        if not new_events:
            return last_seen_time, items
        profiles = _load_profiles_map()
        for r in new_events:
            row = dict(r)
            last_seen_time = max(last_seen_time, row["created_at"])
            payload_data = {}
            try:
                payload_data = json.loads(row["payload"])
            except Exception as exc:
                print(f"[OperationsAPI] Ungueltiges Event-Payload uebersprungen: {exc}", file=sys.stderr)
            kind = row.get("kind") or "event"
            author_id = payload_data.get("author") or "commander"
            prof = profiles.get(author_id, {})
            author_name = prof.get("name") or ("Commander (Leitstand)" if author_id == "commander" else author_id)
            author_avatar = prof.get("avatar") or ("/static/avatars/avatar_001.jpg" if author_id == "commander" else _get_fallback_avatar(author_id))
            items.append({
                "type": "new_message",
                "id": f"event_{row['id']}",
                "timestamp": row["created_at"],
                "author_id": author_id,
                "author_name": author_name,
                "author_avatar": author_avatar,
                "target_id": payload_data.get("target") or row.get("assignee"),
                "task_id": row["task_id"],
                "task_title": row.get("task_title") or "System",
                "kind": kind,
                "message": payload_data.get("message") or str(payload_data),
                "takeover_requested": kind == "human_takeover_requested",
            })
    finally:
        conn.close()
    return last_seen_time, items


@router.get("/comm-feed/stream")
async def stream_comm_feed(request: Request):
    """Kompatibilitaets-Endpoint — Meldungen laufen ueber den gemeinsamen Bus.

    F-061: frueher oeffnete die Seite hier eine ZWEITE EventSource und der
    Generator pollte SQLite alle 1,5 s PRO CLIENT. Jetzt startet der Aufruf
    nur den EINEN zentralen Bridge-Poller und leitet dessen 'comm_message'-
    Events aus dem archon:sse-Bus an Legacy-SSE-Clients weiter. Es findet kein
    eigenes SQLite-Polling mehr statt; die Poll-Frequenz skaliert nicht mehr
    mit der Clientzahl.
    """
    await _ensure_comm_bridge()

    async def sse_event_generator():
        queue = subscribe_events()
        try:
            yield f"data: {json.dumps({'type': 'init', 'timestamp': datetime.datetime.now().isoformat(), 'message': 'Comm-Feed ueber archon:sse verbunden', 'shared_bus': True})}\n\n"
            while not await request.is_disconnected():
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=20.0)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                try:
                    msg = json.loads(payload)
                except Exception:
                    continue
                if msg.get("type") != "comm_message":
                    continue
                yield f"data: {json.dumps(msg.get('data') or {}, ensure_ascii=False)}\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            unsubscribe_events(queue)

    return StreamingResponse(
        sse_event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# =========================================================================
# 4. INTERACTIVE ORG-CHART / FLOWCHART HIERARCHY PERSISTENCE
# =========================================================================



def _ssot_hierarchy_tier(agent_id: str, fallback: int = 3) -> int:
    """V02: EINE Hierarchie-SSOT — Tier aus config/org_hierarchy.json.

    Der fruehere Fallback-Generator setzte beide Chief-Rollen hart auf tier=1
    und widersprach damit der JSON-SSOT (UI vs. Berechtigung). Fail-closed:
    ohne lesbares Organigramm gilt das konservative `fallback`.
    """
    try:
        with open(_get_org_hierarchy_file(), "r", encoding="utf-8") as f:
            data = json.load(f)
        for node in data.get("nodes") or []:
            if str(node.get("id") or "") == str(agent_id):
                return max(1, min(3, int(node.get("tier") or fallback)))
    except Exception as exc:
        _archon_exc_logger.warning("[operations_org] Tier-SSOT nicht lesbar: %s", exc)
    return fallback


def _generate_default_hierarchy():
    deps = _get_ops_deps()
    profiles = deps.load_profiles_map()
    nodes = []
    links = []

    task_counts = {}
    try:
        conn = deps.get_kanban_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT assignee, count(*) as cnt FROM tasks WHERE status != 'done' GROUP BY assignee")
        for row in cursor.fetchall():
            if row["assignee"]:
                task_counts[row["assignee"]] = row["cnt"]
        conn.close()
    except Exception as exc:
        print(f"[OperationsAPI] Task-Counts konnten nicht geladen werden (Kanban-DB): {exc}", file=sys.stderr)

    def _make_node(agent_id: str, x: int, y: int, tier: int = 3, team_id: str = "team_strategy"):
        p = profiles.get(agent_id, {})
        return {
            "id": agent_id,
            "x": x,
            "y": y,
            "tier": tier,
            "team_id": team_id,
            "name": p.get("name") or agent_id,
            "role": p.get("role") or p.get("category") or "Experte",
            "category": p.get("category") or "Spezialist",
            "avatar": p.get("avatar") or deps.get_fallback_avatar(agent_id),
            "model": p.get("model") or "deepseek/deepseek-chat",
            "active_tasks": task_counts.get(agent_id, 0),
            "status": "active",
        }

    nodes.append(_make_node(
        "executive_decision_architect", 1320, 40,
        tier=_ssot_hierarchy_tier("executive_decision_architect", 1), team_id="team_strategy",
    ))
    nodes.append(_make_node(
        "system_architect_orchestrator", 1320, 200,
        tier=_ssot_hierarchy_tier("system_architect_orchestrator", 2), team_id="team_tech",
    ))
    links.append({"from": "executive_decision_architect", "to": "system_architect_orchestrator"})

    team_x_coords = {
        "team_strategy": 60,
        "team_tech": 520,
        "team_legal": 980,
        "team_realestate": 1440,
        "team_growth": 1900,
        "team_operations": 2360,
    }

    for t in TEAMS_DEFINITION:
        tid = t["id"]
        tx = team_x_coords.get(tid, 500)  # type: ignore[call-overload]
        lead_id = t["lead_id"]

        if lead_id not in ["executive_decision_architect", "system_architect_orchestrator"]:
            nodes.append(_make_node(lead_id, tx + 100, 380, tier=_ssot_hierarchy_tier(str(lead_id), 2), team_id=tid))  # type: ignore[arg-type, arg-type]

        if lead_id not in ["executive_decision_architect", "system_architect_orchestrator"]:
            parent_id = "system_architect_orchestrator" if tid in ["team_tech", "team_operations"] else "executive_decision_architect"
            links.append({"from": parent_id, "to": lead_id})  # type: ignore[dict-item]

        specialists = [m for m in t["members"] if m != lead_id and m in profiles]
        for s_idx, s_id in enumerate(specialists):
            col = s_idx % 2
            row = s_idx // 2
            sx = tx + (col * 200)
            sy = 560 + (row * 180)
            nodes.append(_make_node(s_id, sx, sy, tier=_ssot_hierarchy_tier(str(s_id), 3), team_id=tid))  # type: ignore[arg-type]
            links.append({"from": lead_id, "to": s_id})  # type: ignore[dict-item]

    links = [link for link in links if link.get("from") and link.get("to") and link["from"] != link["to"]]

    return {
        "nodes": nodes,
        "links": links,
        "canvas_width": 2800,
        "canvas_height": 1800,
    }


class OrgHierarchySaveRequest(BaseModel):
    nodes: List[Dict[str, Any]]
    links: List[Dict[str, Any]]
    canvas_width: Optional[int] = 3200
    canvas_height: Optional[int] = 3600


@router.get("/org-hierarchy")
def get_org_hierarchy():
    """Gibt das interaktive Organigramm (Nodes & Links) zurück."""
    org_file = _get_org_hierarchy_file()
    if os.path.exists(org_file):
        try:
            with open(org_file, "r", encoding="utf-8") as f:
                data = json.load(f)
                deps = _get_ops_deps()
                profiles = deps.load_profiles_map()
                for node in data.get("nodes", []):
                    nid = node.get("id")
                    if nid in profiles:
                        p = profiles[nid]
                        if p.get("avatar"):
                            node["avatar"] = p["avatar"]
                        if p.get("person_name"):
                            node["person_name"] = p["person_name"]
                        if p.get("name"):
                            node["name"] = p["name"]
                        if p.get("role"):
                            node["role"] = p["role"]
                        if p.get("model"):
                            node["model"] = p["model"]
                        if p.get("provider"):
                            node["provider"] = p["provider"]

                data["links"] = [
                    link for link in data.get("links", [])
                    if link.get("from") and link.get("to") and link["from"] != link["to"]
                ]
                data["canvas_width"] = max(data.get("canvas_width", 3200), 3200)
                data["canvas_height"] = max(data.get("canvas_height", 3600), 3600)
                return {"status": "success", "custom": not data.get("standard"), "data": data}
        except Exception as e:
            print(f"[OperationsAPI] Error loading org_hierarchy: {e}", file=sys.stderr)

    return {"status": "success", "custom": False, "data": _generate_default_hierarchy()}


@router.post("/org-hierarchy")
def save_org_hierarchy(request: Request, req: OrgHierarchySaveRequest):
    """Speichert die vom Nutzer interaktiv erstellten Verbindungen und Positionen."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    org_file = _get_org_hierarchy_file()
    deps = _get_ops_deps()
    try:
        os.makedirs(os.path.dirname(org_file), exist_ok=True)
        payload = keep_foreign_keys(read_org_file(org_file), {
            "updated_at": datetime.datetime.now().isoformat(),
            "nodes": req.nodes,
            "links": req.links,
            "canvas_width": max(req.canvas_width or 3200, 3200),
            "canvas_height": max(req.canvas_height or 3600, 3600),
        })
        from archon.core.profiles_ssot import mutate_agent_profiles_ssot
        from archon.core.runtime import atomic_write_json

        atomic_write_json(org_file, payload)

        try:
            nodes_by_id = {n.get("id"): n for n in (req.nodes or []) if isinstance(n, dict) and n.get("id")}

            def _sync_org_fields(plist: list[dict[str, Any]]) -> bool:
                changed_any = False
                for p in plist:
                    pid = p.get("id")
                    if pid in nodes_by_id:
                        nd = nodes_by_id[pid]
                        for k in ("name", "person_name", "model", "provider", "avatar", "reasoning_level"):
                            if nd.get(k) and nd.get(k) != p.get(k):
                                p[k] = nd[k]
                                changed_any = True
                return changed_any

            if mutate_agent_profiles_ssot(_sync_org_fields, path=deps.profiles_file):
                deps.profiles_map_cache["mtime"] = 0.0
        except Exception as sync_e:
            print(f"[OperationsAPI] Profile sync notice: {sync_e}", file=sys.stderr)
        return {"status": "success", "message": "Organigramm-Hierarchie gespeichert."}
    except Exception as e:
        raise HTTPException(status_code=500, detail={"code": "org_save_failed", "params": {"error": str(e)}})


@router.delete("/org-hierarchy")
def reset_org_hierarchy(request: Request):
    """Setzt die Hierarchie auf die 6 Standard-Teams zurück."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    from archon.core.runtime import atomic_write_json

    org_file = _get_org_hierarchy_file()
    try:
        data = standard_layout(read_org_file(org_file), _generate_default_hierarchy())
        data["updated_at"] = datetime.datetime.now().isoformat()
        os.makedirs(os.path.dirname(org_file), exist_ok=True)
        atomic_write_json(org_file, data)
    except Exception as exc:
        raise HTTPException(status_code=500, detail={"code": "org_reset_failed", "params": {"error": str(exc)}})
    return {"status": "success", "message": "Auf Standard-Teams zurückgesetzt.", "data": data}


# =========================================================================
# 5. GOVERNANCE & CONCURRENCY THROTTLE ENDPOINTS (Pillars 1, 2, 6)
# =========================================================================

class ConcurrencyUpdateRequest(BaseModel):
    max_tasks: int


def _retune_semaphore(sem: asyncio.Semaphore, new_value: int) -> bool:
    """Passt die Kapazität einer bestehenden Semaphore an, ohne sie zu leeren.

    F-060: ``sems.clear()`` beraubt laufende Dispatches ihres Throttles.
    asyncio.Semaphore hat keine öffentliche Resize-API; ``_value`` ist der
    zaehlende Slot-Wert. Eine Erhoehung weckt wartende Tasks, eine Reduktion
    wird erst beim naechsten acquire wirksam (aktive Holder behalten ihren
    Slot). Gibt False zurueck, wenn die Semaphore keine interne Value hat.
    """
    current = getattr(sem, "_value", None)
    if not isinstance(current, int):
        return False
    target = max(0, int(new_value))
    delta = target - current
    if delta == 0:
        return True
    sem._value = target
    if delta > 0:
        wakeup = getattr(sem, "_wakeup_next", None)
        if callable(wakeup):
            for _ in range(min(delta, 1000)):
                wakeup()
    return True


@router.get("/governance/concurrency")
def get_concurrency_settings():
    """Liefert aktuellen Concurrency Throttle Status und Task-Semaphore."""
    import core_dispatcher
    sems = getattr(core_dispatcher, "_TASK_SEMAPHORES", {}) or {}
    active_sem = next(iter(sems.values()), None)
    max_t = int(getattr(core_dispatcher, "MAX_CONCURRENT_AGENT_TASKS", 5))
    avail = int(getattr(active_sem, "_value", max_t)) if active_sem is not None else max_t
    return {
        "status": "success",
        "max_tasks": max_t,
        "active_semaphore_slots": max(0, max_t - avail),
        "available_slots": avail,
    }


@router.post("/governance/concurrency")
async def update_concurrency_settings(request: Request, req: ConcurrencyUpdateRequest):
    """Passt das Limit für gleichzeitige LLM-Tasks dynamisch im laufenden System an."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    import core_dispatcher
    val = max(1, min(20, req.max_tasks))
    core_dispatcher.MAX_CONCURRENT_AGENT_TASKS = val
    # F-060: _TASK_SEMAPHORES ist eine weakref.WeakKeyDictionary, KEIN dict —
    # die alte isinstance(sems, dict)-Pruefung war deshalb immer False und der
    # dynamische Limit nie wirksam. Key ist das Loop-Objekt selbst, nicht
    # id(loop) (id wird nach GC eines Loops recycled). Bestehende Semaphoren
    # werden nicht geleert, sondern in ihrer Kapazitaet angepasst.
    loop = asyncio.get_running_loop()
    sems = getattr(core_dispatcher, "_TASK_SEMAPHORES", None)
    if isinstance(sems, weakref.WeakKeyDictionary):
        sem = sems.get(loop)
        if sem is None:
            sems[loop] = asyncio.Semaphore(val)
        elif not _retune_semaphore(sem, val):
            _archon_exc_logger.error(
                "[Governance] Semaphore konnte nicht auf %d angepasst werden.", val
            )
    return {
        "status": "success",
        "message": f"Concurrency-Limit erfolgreich auf {val} Tasks gesetzt.",
        "max_tasks": val,
    }


@router.get("/governance/audit-log")
def get_audit_log_entries(
    request: Request,
    category: Optional[str] = None,
    search: Optional[str] = None,
    provider: Optional[str] = None,
    target_host: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
):
    """Liefert die Einträge des revisionssicheren SHA-256 GoBD/ISO 27001 Audit-Logs mit Filterung (inkl. Provider & Ziel-Host)."""
    require_admin_or_503(request)
    from backend.audit_log import chained_audit_log
    from backend.tenant_context import tenant_context
    tid = tenant_context.get_active_tenant_id()
    res = chained_audit_log.list_events(
        category=category,
        search=search,
        provider=provider,
        target_host=target_host,
        limit=limit,
        offset=offset,
        company_id=tid,
    )
    return {
        "status": "success",
        "total": res["total"],
        "limit": res["limit"],
        "offset": res["offset"],
        "entries": res["entries"],
    }


@router.get("/governance/audit-log/llm-dispatches")
def get_audit_llm_dispatches(
    request: Request,
    provider: Optional[str] = None,
    target_host: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
):
    """Liefert alle kryptografisch verketteten LLM-Dispatch-Nachweise (Provider, Modell, Ziel-Host, realer Ziel-Endpunkt)."""
    require_admin_or_503(request)
    from backend.audit_log import chained_audit_log
    from backend.tenant_context import tenant_context
    tid = tenant_context.get_active_tenant_id()
    dispatches = chained_audit_log.list_llm_dispatches(
        limit=limit,
        offset=offset,
        provider=provider,
        target_host=target_host,
        company_id=tid,
    )
    return {
        "status": "success",
        "count": len(dispatches),
        "dispatches": dispatches,
    }


@router.get("/governance/zero-egress-audit")
def get_zero_egress_posture_audit(request: Request):
    """Live-Prüfbericht für Zero-Egress-Konfiguration, Privacy-Router Hard-Block, Docker-Worker-Netzwerk (Internal=true) und SHA-256-Hashkette.

    M3/HIGH: Admin-RBAC und aktiver Mandant als Filter — sonst gab dieser
    Endpunkt mandantenübergreifende Dispatch-Beweise an jeden Session-User.
    """
    require_admin_or_503(request)
    from backend.llm_egress_guard import audit_zero_egress_posture
    from backend.tenant_context import tenant_context

    tid = tenant_context.get_active_tenant_id()
    return {
        "status": "success",
        "posture": audit_zero_egress_posture(company_id=tid),
    }


@router.post("/governance/audit-log/verify")
def verify_audit_log_chain(request: Request):
    """Führt eine vollständige kryptografische Prüfung aller Verkettungen im Audit-Log durch.

    D05/M: ``valid=false`` ist kein Erfolg — nicht-2xx und ``reason`` /
    ``corrupted_id`` direkt an der Antwortwurzel, damit Status-only-Consumer
    nicht in die Irre geführt werden.
    """
    require_admin_or_503(request)
    from backend.audit_log import chained_audit_log
    result = chained_audit_log.verify_integrity()
    valid = result.get("valid") is True
    body: Dict[str, Any] = {
        "status": "success" if valid else "error",
        "valid": valid,
        "verification": result,
    }
    for key in ("reason", "corrupted_id"):
        if key in result:
            body[key] = result[key]
    if not valid:
        return JSONResponse(
            status_code=409,
            content=body,
            headers={"X-Archon-Audit-Status": "error"},
        )
    return body


@router.get("/governance/audit-log/export")
def export_audit_log(request: Request, format: str = Query(default="json")):
    """Generiert einen revisionssicheren Prüfbericht für GoBD / ISO 27001 Auditoren als JSON oder CSV."""
    require_admin_or_503(request)
    from backend.audit_log import chained_audit_log
    from backend.tenant_context import tenant_context
    tid = tenant_context.get_active_tenant_id()
    res = chained_audit_log.generate_compliance_export(format_type=format, company_id=tid)
    return Response(
        content=res["content"],
        media_type=res["content_type"],
        headers={"Content-Disposition": f'attachment; filename="{res["filename"]}"'},
    )


# =========================================================================
# 6. PAPERCLIP ROLE BUDGETS, TASK BUDGET SPLITTING & N8N/AGENT ROUTING
# =========================================================================

class RoleBudgetPolicyUpdateRequest(BaseModel):
    agent_id: str
    daily_token_budget: Optional[int] = None
    daily_cost_limit_eur: Optional[float] = None
    monthly_cost_limit_eur: Optional[float] = None
    hard_cap_enabled: Optional[bool] = True
    auto_pause_on_exceed: Optional[bool] = True


class TaskBudgetAllocateRequest(BaseModel):
    title: Optional[str] = ""
    body: Optional[str] = ""
    # D13-M1: kein Default, keine unbegrenzten Werte. Ohne Angabe MUSS
    # `_resolve_parent_budget()` konsultiert werden (kein Budget-Minting).
    total_token_budget: Optional[int] = Field(
        default=None, ge=1, le=TASK_BUDGET_TOKEN_CEILING
    )
    total_cost_limit_eur: Optional[float] = Field(
        default=None, ge=0.01, le=TASK_BUDGET_COST_CEILING_EUR
    )
    allow_autonomous_hiring: Optional[bool] = False
    subtasks: Optional[List[Dict[str, Any]]] = None


class RoutingClassifyRequest(BaseModel):
    title: str
    body: Optional[str] = ""


@router.get("/org/budgets")
def api_get_all_role_budgets():
    """Liefert Tages- und Monats-Token-/Euro-Budgets sowie den Live-Verbrauch aller Rollen im Organigramm."""
    from backend.role_budget_engine import list_all_role_budgets
    deps = _get_ops_deps()
    profiles = list(deps.load_profiles_map().values())
    return {"status": "success", **list_all_role_budgets(profiles=profiles)}


@router.post("/org/budgets")
def api_update_role_budget_policy(request: Request, req: RoleBudgetPolicyUpdateRequest):
    """Setzt oder aktualisiert das harte Tages-/Monats-Token- und Euro-Limit einer Rolle."""
    require_admin_or_503(request)
    # M05: Cap-Abschalten ist NUR in dokumentierten Testpfaden mit explizitem
    # ENV-Flag zulaessig (analog ARCHON_ALLOW_LOOP_DETECTION_OFF). Ohne Flag
    # bleibt der Hart-Cap auch bei Clients aktiv, die `false` senden.
    if req.hard_cap_enabled is False and os.environ.get("ARCHON_ALLOW_HARD_CAP_OFF", "").strip() != "1":
        raise HTTPException(status_code=409, detail={
            "code": "HARD_CAP_OPT_OUT_REQUIRES_TEST_FLAG",
            "reason": "hard_cap_enabled=false benötigt ARCHON_ALLOW_HARD_CAP_OFF=1 (Test-ENV).",
        })
    from backend.role_budget_engine import get_role_usage_today, set_role_budget_policy
    policy = set_role_budget_policy(
        agent_id=req.agent_id,
        daily_token_budget=req.daily_token_budget,
        daily_cost_limit_eur=req.daily_cost_limit_eur,
        monthly_cost_limit_eur=req.monthly_cost_limit_eur,
        hard_cap_enabled=req.hard_cap_enabled,
        auto_pause_on_exceed=req.auto_pause_on_exceed,
    )
    usage = get_role_usage_today(req.agent_id)
    return {"status": "success", "policy": policy, "usage": usage}


@router.post("/tasks/{task_id}/allocate-budget")
def api_allocate_task_budget(request: Request, task_id: str, req: TaskBudgetAllocateRequest):
    """Teilt das Aufgaben-Token-/Euro-Budget gewichtet nach Aufgabenkomplexität auf die Sub-Agenten auf (inkl. optionalem CEO-Hiring)."""
    require_admin_or_503(request)
    from backend.role_budget_engine import (
        allocate_task_budget_to_subagents,
        plan_and_decompose_task_with_budgets,
    )
    from backend.trajectory_budget import normalize_trajectory_id

    # D13-H1/M1: stabile Trajectory-Korrelation aus dem Root-Ticket, damit
    # Allokation und spaetere Dispatches dieselbe Budget-Invariante sehen.
    traj_id = normalize_trajectory_id(None, root_ticket_id=task_id)
    if req.subtasks:
        plan = allocate_task_budget_to_subagents(
            parent_task_id=task_id,
            total_token_budget=req.total_token_budget,  # type: ignore[arg-type]
            subtasks=req.subtasks,
            total_cost_limit_eur=req.total_cost_limit_eur,
            trajectory_id=traj_id,
        )
        if str(plan.get("status") or "") == "blocked":
            raise HTTPException(status_code=409, detail={
                "status": "blocked",
                "code": plan.get("failure_reason") or "NO_PARENT_BUDGET",
                "budget_plan": plan,
            })
        return {"status": "success", "budget_plan": plan}
    res = plan_and_decompose_task_with_budgets(
        parent_task_id=task_id,
        title=req.title or f"Task {task_id}",
        body=req.body or "",
        total_token_budget=req.total_token_budget,
        total_cost_limit_eur=req.total_cost_limit_eur,
        allow_autonomous_hiring=bool(req.allow_autonomous_hiring),
        trajectory_id=traj_id,
    )
    _status = str(res.get("status") or "")
    # D15-H7: `not_configured` ist kein Erfolg — sonst wuerde die API einen
    # nicht ausfuehrbaren Hiring-Plan als gebucht quittieren.
    if _status in ("blocked", "not_configured") or str(res.get("error_code") or "") == "COMPLIANCE_BLOCKED":
        raise HTTPException(status_code=409, detail={
            "status": _status or "blocked",
            "code": res.get("failure_reason") or res.get("error_code") or "NO_PARENT_BUDGET",
            "budget_plan": res.get("budget_plan"),
        })
    return {"status": "success", **res}


@router.get("/routing/matrix")
def api_get_routing_matrix():
    """Liefert die verbindliche 4-Schichten-Trennungsmatrix (Deterministisch n8n/Skript vs. Probabilistischer Archon-Agent)."""
    from backend.execution_routing_guard import get_routing_architecture_matrix
    return {"status": "success", **get_routing_architecture_matrix()}


@router.post("/routing/classify")
def api_classify_task_routing(req: RoutingClassifyRequest):
    """Prüft für eine Aufgabe, ob sie deterministisch (tokenfrei in n8n/Skript) oder probabilistisch (Archon-Agent) ausgeführt wird."""
    from backend.execution_routing_guard import classify_execution_layer
    return {"status": "success", **classify_execution_layer(req.title, req.body or "")}

