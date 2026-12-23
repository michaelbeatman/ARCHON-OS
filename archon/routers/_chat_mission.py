"""Aus einer Chatnachricht eine Mission starten: Budget, Freigabe, Karte."""

from __future__ import annotations

import asyncio
import datetime
import json
import sys
import time
import uuid
from typing import Any, Callable, Dict, Optional

from fastapi import HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

import core_dispatcher
from archon.core.mission_control import _MC_STATE_CACHE, mc_capture_task_sqlite
from archon.core.runtime import logger
from archon.routers import _chat_store
from archon.routers._chat_sse import _sse_response

_DEPS: Dict[str, Any] = {}


def configure(
    create_decision: Optional[Callable[..., Any]] = None,
    **deps: Any,
) -> None:
    """Registriert dynamische Abhängigkeiten aus main.py."""
    if create_decision:
        _DEPS["create_decision"] = create_decision
    _DEPS.update(deps)


def _get_create_decision() -> Optional[Callable[..., Any]]:
    if "create_decision" in _DEPS:
        return _DEPS["create_decision"]
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "create_decision"):
        return getattr(main_mod, "create_decision")
    return None


class ChatStreamRequest(BaseModel):
    agent_id: str
    message: str
    session_id: Optional[str] = None
    mode: Optional[str] = "direct"  # "direct" vs "mission"
    model: Optional[str] = None
    provider: Optional[str] = None
    reasoning_level: Optional[str] = None
    task_type: Optional[str] = None
    # D13/HIGH: hartes Ticket-Budget. Ohne expliziten Wert werden die
    # konservativen Schätzwerte des Missions-Modus verwendet.
    token_budget: Optional[int] = Field(default=None, ge=1, le=2_000_000)
    cost_limit_eur: Optional[float] = Field(default=None, ge=0.01, le=10_000.0)


def _capture_mission_task_with_budget(
    new_task: Dict[str, Any],
    audit_entry: Optional[Dict[str, Any]],
    token_budget: int,
    cost_limit_eur: float,
) -> Dict[str, Any]:
    """D13/HIGH: Task + Budget-Allocation in EINER Transaktion anlegen.

    `budget_bank.reserve()` prüft Task-Caps nur, wenn eine
    `task_budget_allocations`-Zeile existiert. Ohne atomare Zeile entsteht ein
    Task ohne hartes Cap. Beide Tabellen liegen in verschiedenen SQLite-DBs,
    daher ATTACH innerhalb desselben BEGIN IMMEDIATE (kein Event-Replay, keine
    Migration).
    """
    import sqlite3 as _sqlite3

    from archon.core import mission_control as _mc
    from backend import role_budget_engine as _rbe

    tid = str(new_task.get("id") or "")
    agent_id = str(new_task.get("agent_id") or "default")
    cap_tokens = max(1, int(token_budget or 0))
    cap_eur = max(0.0, float(cost_limit_eur or 0.0))
    now = datetime.datetime.now().isoformat()
    _ALLOC_SQL = (
        "INSERT INTO task_budget_allocations "
        "(task_id, parent_task_id, agent_id, token_budget, tokens_used, "
        " cost_limit_eur, cost_used_eur, complexity_weight, budget_share_pct, "
        " allow_autonomous_hiring, status, created_at, updated_at) "
        "VALUES (?, NULL, ?, ?, 0, ?, 0, 1.0, 100.0, 0, 'active', ?, ?) "
        "ON CONFLICT(task_id) DO UPDATE SET "
        "agent_id=excluded.agent_id, token_budget=excluded.token_budget, "
        "cost_limit_eur=excluded.cost_limit_eur, status='active', "
        "updated_at=excluded.updated_at"
    )
    _ALLOC_PARAMS = (tid, agent_id, cap_tokens, cap_eur, now, now)

    if _mc._is_file_override():
        # Test-/Dev-Modus: die Mission-Control-Datei hat keine Transaktion.
        mc_capture_task_sqlite(new_task, audit_entry)
        _rbe.init_budget_tables()
        with _sqlite3.connect(_rbe.BUDGET_DB_PATH, timeout=15.0) as conn:
            conn.execute(_ALLOC_SQL, _ALLOC_PARAMS)
            conn.commit()
        return new_task

    _rbe.init_budget_tables()
    with _mc._MC_DATA_LOCK:
        conn = _mc._connect_kanban()
        try:
            conn.execute("ATTACH DATABASE ? AS budget", (_rbe.BUDGET_DB_PATH,))
            conn.execute("BEGIN IMMEDIATE")
            _mc._ensure_mc_tables(conn)
            _mc._upsert_task_in_conn(conn, new_task, overwrite=True)
            if audit_entry:
                conn.execute(
                    "INSERT INTO task_events (task_id, run_id, kind, payload, created_at) "
                    "VALUES (?, NULL, 'mc_audit', ?, ?)",
                    (tid, json.dumps(audit_entry, ensure_ascii=False), int(time.time())),
                )
            conn.execute(
                _ALLOC_SQL.replace("task_budget_allocations", "budget.task_budget_allocations"),
                _ALLOC_PARAMS,
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
    _MC_STATE_CACHE["ts"] = 0.0
    return new_task


def _open_mission_trajectory(req: ChatStreamRequest, task_id: str, token_budget: int) -> tuple[str, int]:
    """Legt die Trajectory mit hartem Ticket-Cap an; ohne sie kein Dispatch."""
    try:
        from backend.trajectory_budget import (
            DEFAULT_MAX_REPLANS,
            ensure_trajectory,
            normalize_trajectory_id,
            record_trajectory_actor,
        )
        _mission_tid = normalize_trajectory_id(None, root_ticket_id=task_id)
        ensure_trajectory(
            _mission_tid, root_ticket_id=task_id, max_tokens=token_budget,
            max_replans=DEFAULT_MAX_REPLANS,
        )
        record_trajectory_actor(
            _mission_tid,
            str(req.session_id or "") if hasattr(req, "session_id") else "",
        )
        return _mission_tid, DEFAULT_MAX_REPLANS
    except Exception as _traj_exc:
        # Fail-closed: ohne Trajectory kein hartes Ticket-Cap -> kein Dispatch.
        logger.error("[Chat] Mission-Trajectory nicht anlegbar: %s", _traj_exc)
        raise HTTPException(status_code=503, detail="trajectory_budget_unavailable")


async def _request_mission_approval(
    request: Optional[Request], task_id: str, title: str,
    agent_name: str, agent_id: str, est_cost: float,
) -> None:
    """2c: Mission liegt im HITL-Approval-Gate und läuft über den zentralen
    Entscheidungs-Service (echter Kanban-Task, EIN Schreibpfad)."""
    try:
        _create_dec = _get_create_decision()
        if _create_dec:
            # D04/D14 (Vier-Augen): der Ersteller MUSS gesetzt sein, sonst
            # verweigert /api/decisions/decide die Freigabe fail-closed.
            # Identitaet ausschliesslich aus der verifizierten Session —
            # nie aus req/Body. Ohne Request bleibt ein dokumentierter
            # Service-Principal, damit Hintergrund-Trigger freigebbar sind.
            from archon.routers._rbac import get_session_actor
            _mission_creator = (
                get_session_actor(request, fallback="chat-service")
                if request is not None else "chat-service"
            )
            _mdec = await asyncio.to_thread(
                _create_dec, "mission_freigabe",
                f"Mission-Freigabe: {str(title)[:80]}",
                f"Agent: {agent_name} ({agent_id})\nGeschätzte Kosten: ~{est_cost:.2f} €",
                task_id, None, "", None, None, _mission_creator)
            if not _mdec:
                logger.warning(f"[Mission] Entscheidungs-Task für {task_id} nicht angelegt.")
    except Exception as tg_err:
        logger.warning(f"[Telegram] Missions-Freigabe-Ping für {task_id} fehlgeschlagen: {tg_err}")


async def _start_mission(
    req: ChatStreamRequest, request: Optional[Request], ctx: Dict[str, Any],
    agent_id: str, user_msg: str, session_id: str,
) -> StreamingResponse:
    """MISSIONS-MODUS: Task erzeugen und HITL-Approval-Gate aktivieren."""
    agent_name = ctx["agent_name"]
    model = ctx["model"]
    task_id = f"task-{int(time.time())}-{uuid.uuid4().hex[:6]}"
    title = user_msg[:80] + ("..." if len(user_msg) > 80 else "")

    # Task in Archon OS erfassen mit status: approval
    est_tokens = 95000 if len(user_msg) > 200 else 45000
    est_cost = 0.18 if len(user_msg) > 200 else 0.05
    # D13/HIGH: hartes, validiertes Ticket-Budget (Pydantic ge/le).
    token_budget = int(req.token_budget or est_tokens)
    cost_limit_eur = float(req.cost_limit_eur or est_cost)
    _mission_tid, max_replans = _open_mission_trajectory(req, task_id, token_budget)

    # Operative Zielaktion erkennen (z.B. ACTION: POST_LINKEDIN)
    detected_action = core_dispatcher.detect_target_action(user_msg)

    # Phase bestimmen: Falls Robert (executive_decision_architect), startet Kaskade mit strategy
    initial_phase = "strategy" if agent_id in ("executive_decision_architect", "robert") else "execution"

    new_task = {
        "id": task_id,
        "title": title,
        "capture_input": user_msg,
        "plan": [
            f"Missions-Start: '{title}' über Hermes Core Task Engine",
            f"Ressourcen- und Werkzeugallokation für {agent_name} ({agent_id})",
            "Ausführung & atomarer Obsidian-Sync"
        ],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "model": model,
        "estimated_tokens": est_tokens,
        "estimated_cost_eur": est_cost,
        "token_budget": token_budget,
        "cost_limit_eur": cost_limit_eur,
        # D13/MED: echter Produzent für den Task-Meta-Budget-Alias.
        "trajectory_id": _mission_tid,
        "root_ticket_id": task_id,
        "max_tokens": token_budget,
        "tokens_used": 0,
        "max_replans": max_replans,
        "replans_used": 0,
        "replan_count": 0,
        "subagents_count": 0,  # F-007: ehrlich — noch keine Subtasks erzeugt
        "subagents_count_source": "none_yet",  # D01: nach Fan-Out durch echte Zahl ersetzt
        "subagents_count_estimated": False,
        "status": "approval",  # HITL Gate sperrt Ausführung zwingend
        "created_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "result_summary": "",
        "artifact_path": "",
        "paperclip_issue": None,
        "parent_project_id": None,
        "subtask_ids": [],
        "target_action": detected_action,
        "phase": initial_phase
    }

    # Audit Log + atomare Persistenz direkt in kanban.db
    now_t = datetime.datetime.now().strftime("%H:%M:%S")
    audit_entry = {
        "time": now_t,
        "source": "Approval Gate",
        "msg": f"Missions-Modus: Task #{task_id} erfordert Freigabe vor Ausführung!"
    }
    await asyncio.to_thread(
        _capture_mission_task_with_budget,
        new_task, audit_entry, token_budget, cost_limit_eur,
    )
    try:
        from backend.trajectory_budget import sync_task_budget_meta
        await asyncio.to_thread(sync_task_budget_meta, _mission_tid, task_id)
    except Exception as _sync_exc:
        logger.debug("[Chat] Mission-Budget-Meta nicht gespiegelt: %s", _sync_exc)

    await _request_mission_approval(request, task_id, title, agent_name, agent_id, est_cost)

    # In DB persistieren
    await asyncio.to_thread(_chat_store._db_init_session_and_message, session_id, agent_id, model, title, user_msg)

    approval_confirmation = (
        f"🛡️ **Mission erfasst & HITL-Freigabe erforderlich!**\n\n"
        f"- **Task-ID:** `{task_id}`\n"
        f"- **Operations Identifier:** `TASK-{task_id}`\n"
        f"- **Zugewiesener Agent:** {agent_name} (`{agent_id}`)\n"
        f"- **Geschätzte Kosten:** ~{est_cost:.2f} € ({est_tokens:,} Tokens)\n"
        f"- **Status:** `🛑 STOP / Freigabe erforderlich` (Im Mission Control Approval Gate gesperrt)"
    )
    await asyncio.to_thread(_chat_store._save_message_to_db, session_id, "assistant", approval_confirmation)

    return _sse_response(
        {'type': 'mission_created', 'task_id': task_id, 'task': new_task, 'content': approval_confirmation},
        {'type': 'done', 'session_id': session_id},
        ensure_ascii=False,
    )
