"""P4-A / lifecycle: Kanban-Poll, Timeout-/Fehler-Persistenz und Watcher-Resume.

Aus archon/core/delegation.py extrahiert; Verhalten unverändert.
"""
from __future__ import annotations

import datetime
import json
import time
from typing import Any, Dict, Optional


def _core():
    """Fassade zur Laufzeit: Re-Exporte und Monkeypatch-Ziele bleiben wirksam."""
    import importlib
    import sys
    mod = sys.modules.get("archon.core.delegation")
    if mod is None:
        mod = importlib.import_module("archon.core.delegation")
    return mod


def _poll_kanban_row(task_id: str):
    """Einzelner Kanban-DB-Read fuer den Watcher.

    Modul-Ebene statt Closure, damit der Safety-Poll in Tests ersetzt werden
    kann und nicht auf echte DB/Netzwerk zugreifen muss.
    """
    from backend.operations_api import _get_kanban_connection as _kgc
    kc = _kgc()
    try:
        return kc.execute("SELECT status, result, title FROM tasks WHERE id = ?", (task_id,)).fetchone()
    finally:
        kc.close()


def _write_cancelled_event_sync(task_id: str, result: Optional[str], mc_status: str) -> None:
    """D08-M2: cancelled-Event idempotent und ausserhalb des Event-Loops schreiben.

    Zwei parallele Watcher duerfen nur EIN Event erzeugen. Die Connection wird
    auch bei DB-Fehlern geschlossen (``finally``), damit kein FD-Leak entsteht.
    """
    from backend.operations_api import _get_kanban_connection as _kgc3

    kc = _kgc3()
    try:
        # BEGIN IMMEDIATE serialisiert parallele Watcher: der zweite liest das
        # bereits committete Event und erzeugt keinen zweiten INSERT.
        kc.execute("BEGIN IMMEDIATE")
        _exists = kc.execute(
            "SELECT 1 FROM task_events WHERE task_id = ? AND kind = 'cancelled' LIMIT 1",
            (task_id,),
        ).fetchone()
        if not _exists:
            kc.execute(
                "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?,?,?,?)",
                (task_id, "cancelled", json.dumps({
                    "reason": (result or "Delegation abgebrochen")[:400],
                    "via": "delegation_watcher",
                    "mc_status": mc_status,
                }), time.time()),
            )
        kc.commit()
    finally:
        kc.close()


def _mark_delegation_blocked(task_id: str, reason: str) -> None:
    """F-039: Task nach fehlgeschlagenem Worker-Spawn terminal blockieren."""
    try:
        from backend.operations_api import _get_kanban_connection
        kconn = _get_kanban_connection()
        try:
            cols = {r[1] for r in kconn.execute("PRAGMA table_info(tasks)").fetchall()}
            if "block_kind" in cols:
                kconn.execute(
                    "UPDATE tasks SET status='blocked', block_kind='worker_spawn_failed' WHERE id=?",
                    (task_id,),
                )
            else:
                kconn.execute("UPDATE tasks SET status='blocked' WHERE id=?", (task_id,))
            kconn.commit()
        finally:
            kconn.close()
    except Exception as exc:
        _core().logger.error("[Delegation] Block-Markierung fuer '%s' fehlgeschlagen: %s", task_id, exc)


def _enqueue_delegation_failure(task_id: str, prof_id: str, status: str, result: str) -> Dict[str, Any]:
    """Fehlgeschlagene Delegation in die Shared Queue stellen (idempotent).

    Die Queue übernimmt damit attempt/dead_letter/priority für Aufträge, die
    bisher als Kanban-Ad-hoc-Eintrag endeten. Ein Fehler hier darf die
    Statusmeldung an den Delegator nicht verhindern.
    """
    try:
        from backend.dead_letter_queue import dead_letter_queue_manager
        return dead_letter_queue_manager.enqueue_task(
            job_type="delegation_result",
            source_module="archon.core.delegation",
            payload={
                "task_id": str(task_id),
                "agent_id": str(prof_id or ""),
                "status": str(status),
                "result": _core().mark_truncated(result, 2000, artifact="original result"),
            },
            priority=2,
            idempotency_key=f"delegation-result:{task_id}:{status}",
        )
    except Exception as exc:
        _core().logger.debug(f"[Delegation] Shared-Queue-Enqueue fehlgeschlagen: {exc}")
        return {"queued": False, "error": str(exc)}


def _mark_delegation_task_timed_out(task_id: str, reason: str) -> bool:
    """D (Härtungsaudit): Delegations-Timeout terminal im Kanban persistieren.

    Vorher blieb der Task trotz ``worker.cancel()`` auf ``in_progress``; der
    Deadlock-Supervisor setzte ihn nach 120 s auf ``todo`` und ein zweiter
    Worker lief mit doppelten Seiteneffekten. Fail-Closed: bereits terminale
    Status werden nie ueberschrieben. Nutzt exakt denselben
    ``_get_kanban_connection(maintenance=True)``-Mechanismus wie
    ``operations_api.py`` (inkl. ``task_events``- und Broadcast-Event).
    """
    now_iso = datetime.datetime.now().isoformat()
    from backend.operations_api import _get_kanban_connection as _kgc
    conn = _kgc(maintenance=True)
    changed = False
    try:
        cur = conn.execute(
            "UPDATE tasks SET status = 'cancelled', result = ?, completed_at = ? "
            "WHERE id = ? AND status NOT IN ('done', 'blocked', 'review', 'failed', 'cancelled')",
            (f"DELEGATION-TIMEOUT: {reason}"[:2000], now_iso, str(task_id)),
        )
        changed = bool(getattr(cur, "rowcount", 0))
        if changed:
            conn.execute(
                "INSERT INTO task_events (task_id, kind, payload, created_at) VALUES (?, 'cancelled', ?, ?)",
                (str(task_id), json.dumps({
                    "status": "cancelled",
                    "block_kind": "worker_timeout",
                    "reason": "delegation_timeout",
                    "summary": reason[:200],
                }), now_iso),
            )
        conn.commit()
    finally:
        conn.close()
    if changed:
        try:
            _core().broadcast_event("kanban_updated", {
                "action": "status_changed",
                "task_id": str(task_id),
                "from": "in_progress",
                "to": "cancelled",
            })
        except Exception as exc:
            _core().logger.debug(f"[Delegation] Timeout-Broadcast fehlgeschlagen: {exc}")
    return changed

async def resume_pending_delegation_watchers() -> int:
    """Reaktiviert nach einem Neustart offene Delegations-Watcher aus kanban.db."""
    restarted = 0
    try:
        from backend.operations_api import _get_kanban_connection as _kgc
        kc = _kgc()
        try:
            rows = kc.execute(
                "SELECT t.id, t.assignee, t.project_id, te.payload "
                "FROM tasks t JOIN task_events te ON te.task_id = t.id "
                "WHERE te.kind = 'created' AND te.payload LIKE '%delegation_engine_v2%' "
                "AND t.status IN ('in_progress', 'todo')"
            ).fetchall()
        finally:
            kc.close()
        for tid, assignee, project_id, ev_payload in rows:
            if not tid or tid in _core()._ACTIVE_WATCHERS:
                continue
            try:
                meta = json.loads(ev_payload or "{}")
            except Exception:
                meta = {}
            delegator = meta.get("delegator") or "executive_decision_architect"
            tgt_sess = meta.get("tgt_session_id") or f"sub_{delegator}_{assignee}_{tid}"
            origin_sess = meta.get("origin_session_id") or None
            # D13/BLOCKER: Kette unter demselben stabilen trajectory_id lesen,
            # schreiben und wiederherstellen — nicht unter tgt_sess.
            from backend.trajectory_budget import (
                ensure_trajectory,
                get_trajectory,
                normalize_trajectory_id,
            )
            _tid = normalize_trajectory_id(
                meta.get("trajectory_id"), meta.get("root_ticket_id") or origin_sess or tid,
                tgt_sess,
            )
            _core()._SESSION_TRAJECTORY[tgt_sess] = _tid
            if origin_sess:
                _core()._SESSION_TRAJECTORY[str(origin_sess)] = _tid
            ensure_trajectory(_tid, meta.get("root_ticket_id") or origin_sess or tid)
            # I: Kette aus dem persistierten created-Event wiederherstellen —
            # das RAM-Dict ueberlebt keinen Neustart.
            _restored_chain = meta.get("delegation_chain")
            if isinstance(_restored_chain, list) and _restored_chain:
                _core()._put_chain(
                    _tid,
                    tuple(str(x) for x in _restored_chain if x)[:_core()._MAX_DELEGATION_DEPTH + 1],
                    task_id=tid,
                )
            else:
                _core().logger.warning(
                    "[Delegation] Keine persistierte Delegationskette fuer %s — "
                    "Zyklus-/Tiefenschranke wird aus trajectory_budgets wiederhergestellt.", tid
                )
                _row = get_trajectory(_tid)
                _visited = []
                try:
                    _visited = json.loads((_row or {}).get("visited_agents") or "[]")
                except Exception:
                    _visited = []
                _core()._put_chain(_tid, tuple(str(x) for x in (_visited or [assignee]) if x), task_id=tid)
            # D16/M2: Der created-Event ist die einzige Quelle für den Trace
            # nach einem Neustart. Der Kontext muss VOR dem Spawn stehen,
            # damit asyncio.create_task() ihn in den Watcher kopiert.
            with _core()._resume_trace_context(meta):
                _core()._spawn_background(
                    _core()._watch_delegated_task(
                        tid, tgt_sess, assignee or "default", origin_sess, delegator, project_id or None,
                        acceptance_criteria=meta.get("acceptance_criteria"),
                        reply_to=meta.get("reply_to"),
                    ),
                    name=f"bg_watch_{tid}",
                )
            restarted += 1
        if restarted:
            _core().logger.info(f"[Delegation] {restarted} offene(r) Delegations-Watcher nach Neustart fortgesetzt.")
    except Exception as e:
        _core().logger.debug(f"[Delegation] Watcher-Recovery Hinweis: {e}")
    return restarted
