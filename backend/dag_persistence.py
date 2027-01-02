"""P4-B: SQLite-Ledger, Tenant-Isolation, Leases und Persistenz-Helfer.

Exakt aus workflow_dag_runner.py extrahiert; keine Verhaltensaenderung.
"""

from __future__ import annotations

import asyncio
import contextvars
import json
import logging
import os
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from typing import Any, Awaitable, Callable, Dict, Iterator, List, Optional, Tuple

from backend.db_paths import DB_BUSY_TIMEOUT_MS, DB_BUSY_TIMEOUT_S

logger = logging.getLogger("archon.workflow_dag")

from backend.dag_observability import _recovery_audit  # noqa: E402

# D02/MED (Re-Audit): der Lease-Heartbeat lief alle 60 s, die Spezifikation
# fordert 30 s. TTL bleibt 300 s (>= 3x Intervall).
HEARTBEAT_INTERVAL_SEC = 30
LEASE_TTL_SEC = 300

# ---------------------------------------------------------------------------
# D08/F035-DAG: alle SQLite-Schreibzugriffe des DAG-Hotpaths liegen in
# SYNCHRONEN Hilfsfunktionen und werden ausschliesslich ueber asyncio.to_thread
# aufgerufen. Damit bleibt /livez bei busy_timeout=5000 responsiv.
# ---------------------------------------------------------------------------


def _persist_run_cancelled_sync(
    db_path: Optional[str], rid: str, tenant_id: Optional[str] = None
) -> Dict[str, Any]:
    """Cancelled-Pfad: Status 'cancelled' atomar persistieren (sync, to_thread)."""
    updated = False
    try:
        with _connect(db_path, tenant_id=tenant_id) as conn:
            cur = conn.execute(
                "UPDATE workflow_runs SET status = 'cancelled', updated_at = ? "
                "WHERE tenant_id = ? AND run_id = ?",
                (time.time(), _ledger_tenant(), rid),
            )
            updated = int(cur.rowcount or 0) > 0
            conn.commit()
    except RuntimeError:
        # D03/H2: Tenant-/Pfad-Auflösung ist fail-closed — kein Error-Dict,
        # kein stilles Weitermachen mit fremdem Kontext.
        raise
    except Exception as exc:
        return {"updated": False, "error": f"{type(exc).__name__}: {exc}"}
    return {"updated": updated, "error": "" if updated else "run_row_not_found"}


def _persist_node_states_cancelled_sync(
    db_path: Optional[str], rid: str, tenant_id: Optional[str] = None
) -> Dict[str, Any]:
    """V04: Cancel auch in `workflow_node_states` persistieren (CAS gegen running).

    Der Run-Status allein liess Nodes auf `running` — Resume/UI sahen einen
    laufenden Knoten in einem bereits abgebrochenen Run.
    """
    updated = 0
    try:
        with _connect(db_path, tenant_id=tenant_id) as conn:
            cur = conn.execute(
                "UPDATE workflow_node_states SET status = 'cancelled', output_json = ?, updated_at = ? "
                "WHERE tenant_id = ? AND run_id = ? AND status = 'running'",
                (json.dumps({"status": "cancelled"}, ensure_ascii=False), time.time(),
                 _ledger_tenant(), rid),
            )
            updated = int(cur.rowcount or 0)
            conn.commit()
    except RuntimeError:
        raise
    except Exception as exc:
        return {"updated": 0, "error": f"{type(exc).__name__}: {exc}"}
    return {"updated": updated, "error": ""}


def _persist_run_status_sync(
    db_path: Optional[str], rid: str, wf_id: str, status: str,
    dag_json_text: str, now: float, tenant_id: Optional[str] = None,
) -> None:
    """Einheitlicher Terminal-/Zwischenstatus-Schreibblock (sync, to_thread)."""
    with _connect(db_path, tenant_id=tenant_id) as conn:
        conn.execute(
            "INSERT INTO workflow_runs "
            "(tenant_id, run_id, workflow_id, status, dag_json, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT(tenant_id, run_id) DO UPDATE SET "
            "status = excluded.status, updated_at = excluded.updated_at",
            (_ledger_tenant(), rid, wf_id, status, dag_json_text, now, now),
        )
        conn.commit()


def _load_run_gate_state_sync(
    db_path: Optional[str], rid: str, wf_id: str,
    gate_approvals: Optional[Dict[str, bool]],
    now: float, dag_json_text: str, tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Gate-Freigaben lesen + Run auf 'running' setzen + Node-Cache lesen.

    Ein Parsefehler der Freigaben darf NIE zum Ueberschreiben mit einem leeren
    Dict fuehren — deshalb der CASE-Guard beim UPDATE (unveraendert).
    D03/H2: alle drei Zugriffe auf tenant_id eingeschraenkt — fremde
    Gate-Freigaben und fremde Node-Caches duerfen nie gelesen werden.
    """
    approvals: Dict[str, bool] = {}
    parse_failed = False
    with _connect(db_path, tenant_id=tenant_id) as conn:
        tid = _ledger_tenant()
        prev = conn.execute(
            "SELECT gate_approvals_json FROM workflow_runs "
            "WHERE tenant_id = ? AND run_id = ?", (tid, rid)
        ).fetchone()
        if prev and prev["gate_approvals_json"]:
            try:
                stored = json.loads(prev["gate_approvals_json"])
                if isinstance(stored, dict):
                    approvals.update({str(k): bool(v) for k, v in stored.items()})
            except Exception as exc:
                parse_failed = True
                logger.error(
                    "[WorkflowDAG] Run '%s': gate_approvals_json nicht lesbar (%s); alter Wert bewahrt.",
                    rid, exc,
                )
        if gate_approvals:
            approvals.update({str(k): bool(v) for k, v in gate_approvals.items()})
        conn.execute(
            """
            INSERT INTO workflow_runs
            (tenant_id, run_id, workflow_id, status, dag_json, gate_approvals_json, created_at, updated_at)
            VALUES (?, ?, ?, 'running', ?, ?, ?, ?)
            ON CONFLICT(tenant_id, run_id) DO UPDATE SET
                status='running',
                dag_json=CASE WHEN excluded.dag_json != '{}' THEN excluded.dag_json ELSE workflow_runs.dag_json END,
                gate_approvals_json=CASE WHEN ? THEN workflow_runs.gate_approvals_json ELSE excluded.gate_approvals_json END,
                updated_at=excluded.updated_at
            """,
            (tid, rid, wf_id, dag_json_text, json.dumps(approvals, ensure_ascii=False),
             now, now, int(parse_failed)),
        )
        conn.commit()
        cached_rows = conn.execute(
            "SELECT node_id, fingerprint, status, output_json FROM workflow_node_states "
            "WHERE tenant_id = ? AND run_id = ?",
            (tid, rid),
        ).fetchall()
        cached = {r["node_id"]: dict(r) for r in cached_rows}
    return {"approvals": approvals, "parse_failed": parse_failed, "cached": cached}


def _persist_node_state_sync(
    db_path: Optional[str], rid: str, nid: str, fingerprint: str,
    status: str, output_json: str, now: float, *,
    preserve_fingerprint: bool = False, tenant_id: Optional[str] = None,
) -> None:
    """Node-State (running/terminal/skipped) atomar schreiben (sync, to_thread)."""
    with _connect(db_path, tenant_id=tenant_id) as conn:
        tid = _ledger_tenant()
        if preserve_fingerprint:
            conn.execute(
                """
                INSERT INTO workflow_node_states
                (tenant_id, run_id, node_id, fingerprint, status, output_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(tenant_id, run_id, node_id) DO UPDATE SET
                    status=excluded.status, output_json=excluded.output_json,
                    updated_at=excluded.updated_at
                """,
                (tid, rid, nid, fingerprint, status, output_json, now),
            )
        else:
            conn.execute(
                """
                INSERT INTO workflow_node_states
                (tenant_id, run_id, node_id, fingerprint, status, output_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(tenant_id, run_id, node_id) DO UPDATE SET
                    fingerprint=excluded.fingerprint, status=excluded.status,
                    output_json=excluded.output_json, updated_at=excluded.updated_at
                """,
                (tid, rid, nid, fingerprint, status, output_json, now),
            )
        conn.commit()


def _finalize_run_sync(
    db_path: Optional[str], rid: str, wf_id: str,
    final_status: str, cycle_error: Optional[str], tid: str,
    outputs: Dict[str, Any], tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Kosten/Tokens, Flightlog, Trajectory-Abschluss und Run-Finalstatus.

    D07: der Flightlog-Audit-Fehler wird auf ERROR + chained_audit_log
    eskaliert (frueher nacktes `pass`); `ARCHON_AUDIT_STRICT=1` bricht hart ab.
    """
    flags: List[str] = []
    total_cost = 0.0
    total_tokens = 0
    strict_abort: Optional[BaseException] = None
    with _connect(db_path, tenant_id=tenant_id) as conn:
        ledger_tenant = _ledger_tenant()
        try:
            for row in conn.execute(
                "SELECT output_json FROM workflow_node_states "
                "WHERE tenant_id = ? AND run_id = ?", (ledger_tenant, rid)
            ).fetchall():
                try:
                    total_cost += float((json.loads(row[0] or "{}").get("cost_usd") or 0.0))
                except Exception:
                    pass
        except sqlite3.OperationalError:
            pass
        for row in conn.execute(
            "SELECT output_json FROM workflow_node_states "
            "WHERE tenant_id = ? AND run_id = ?", (ledger_tenant, rid)
        ).fetchall():
            try:
                parsed = json.loads(row[0] or "{}")
                total_tokens += int(parsed.get("input_tokens") or 0) + int(parsed.get("output_tokens") or 0)
            except Exception:
                pass
        try:
            from backend.flightlog_backtester import (
                detect_silent_failures,
                mirror_flight_event_to_trace,
                record_flight_event,
            )
            record_flight_event(
                run_id=rid, agent_id=str(wf_id or "workflow_engine"),
                tool_name="dag_run_complete",
                args={"workflow_id": wf_id, "trajectory_id": tid, "status": final_status},
                tool_ok=final_status in ("completed", "paused"),
                tokens_used=total_tokens,
            )
            mirror_flight_event_to_trace(
                run_id=rid, agent_id=str(wf_id or "workflow_engine"),
                tool_name="dag_run_complete",
                args={"workflow_id": wf_id, "trajectory_id": tid, "status": final_status},
                tool_ok=final_status in ("completed", "paused"),
                tokens_used=total_tokens,
            )
            detected = detect_silent_failures(
                rid, final_status=final_status,
                final_output="\n".join(
                    str((v or {}).get("content") or "")[:400]
                    for v in outputs.values() if isinstance(v, dict)
                ),
            )
            flags = list(detected.get("flags") or [])
            if flags and final_status in ("completed", "paused"):
                logger.warning("[WorkflowDAG] '%s' Flightlog-Warnung (kein harter Stopp): %s", rid, flags)
                try:
                    from backend.trajectory_budget import _audit
                    _audit(tid, f"flightlog_flags:{flags}", rid)
                except Exception as audit_exc:
                    logger.error(
                        "[WorkflowDAG] Trajectory-Audit flightlog_flags fehlgeschlagen für %s: %s",
                        rid, audit_exc, exc_info=audit_exc,
                    )
                    _recovery_audit("audit_write_failed", {
                        "run_id": rid, "trajectory_id": tid, "flags": flags,
                        "detail": f"{type(audit_exc).__name__}: {audit_exc}"[:500],
                    })
                    if os.environ.get("ARCHON_AUDIT_STRICT", "").strip() == "1":
                        strict_abort = RuntimeError(
                            f"flightlog_flags audit failed for {rid} (ARCHON_AUDIT_STRICT=1)"
                        )
        except Exception as flight_exc:
            logger.debug("[WorkflowDAG] Flightlog-Abschluss nicht verfuegbar: %s", flight_exc)
        if strict_abort is not None:
            raise strict_abort
        try:
            from backend.trajectory_budget import close_trajectory, record_tokens
            if total_tokens > 0:
                token_res = record_tokens(
                    tid, total_tokens, reason=f"dag_run:{rid}", set_total=True
                )
                if isinstance(token_res, dict) and not token_res.get("allowed", True):
                    final_status = "blocked"
                    cycle_error = cycle_error or f"TRAJECTORY_TOKEN_CAP: {token_res.get('reason')}"
                    logger.error("[WorkflowDAG] '%s' blockiert durch Trajectory-Token-Cap", rid)
            # N13-F01: cancelled ist ein eigener Terminalzustand, paused
            # bleibt `active` (resume-faehig) und wird bewusst NICHT geschlossen.
            _traj_state = {
                "blocked": "blocked",
                "completed": "completed",
                "cancelled": "cancelled",
                "failed": "failed",
                "error": "failed",
            }.get(final_status)
            if _traj_state is not None:
                close_trajectory(tid, _traj_state)
        except Exception as traj_exc:
            logger.error("[WorkflowDAG] Trajectory-Abschluss nicht persistiert: %s", traj_exc)
        conn.execute(
            "UPDATE workflow_runs SET status = ?, updated_at = ?, total_cost_usd = ? "
            "WHERE tenant_id = ? AND run_id = ?",
            (final_status, time.time(), round(total_cost, 6), ledger_tenant, rid),
        )
        conn.commit()
    warnings = [f"Flightlog-Warnung: {', '.join(flags)}"] if flags else []
    return {"final_status": final_status, "cycle_error": cycle_error,
            "flight_flags": flags, "warnings": warnings, "total_tokens": total_tokens}


def _recover_one_orphan(kernel: Any, run_id: str, db_path: Optional[str],
                        reason: str = "lease_lost", tenant_id: Optional[str] = None) -> Dict[str, Any]:
    """Einzelner Orphan-Recovery: frischer Claim + harte FAILED-Transition."""
    from backend.durable_execution_kernel import FAILED

    fresh = f"recovery:{os.getpid()}:{secrets.token_hex(6)}"
    try:
        claim = kernel.claim(
            run_id, ttl_seconds=max(30, LEASE_TTL_SEC),
            dag_fingerprint="", fencing_token=fresh,
        )
    except Exception as exc:
        return {"run_id": run_id, "terminated": False,
                "reason": f"claim_error: {type(exc).__name__}: {exc}"}
    if not claim.get("claimed"):
        # Ein anderer Worker haelt eine gueltige Lease — Hoheit liegt dort,
        # aber NEVER still: das Result wird auditiert und zurueckgegeben.
        return {"run_id": run_id, "terminated": False,
                "reason": str(claim.get("reason") or "claim_denied")}
    token = str(claim["fencing_token"])
    try:
        kernel.transition(run_id, FAILED, token, reason=reason)
    except Exception as exc:
        _recovery_audit("orphan_transition_failed", {
            "run_id": run_id, "detail": f"{type(exc).__name__}: {exc}"[:500],
        })
        return {"run_id": run_id, "terminated": False,
                "reason": f"transition_failed: {type(exc).__name__}: {exc}"}
    _persist_run_status_sync(db_path, run_id, "", "failed", "{}", time.time(),
                             tenant_id=tenant_id)
    return {"run_id": run_id, "terminated": True, "fencing_token": token}


def recover_orphaned_runs(
    db_path: Optional[str] = None,
    kernel: Any = None,
    limit: int = 100,
    only_run_id: str = "",
) -> Dict[str, Any]:
    """D07/F3: Drainer fuer RUNNING-Runs mit abgelaufener Lease.

    Wird bei `guard.lost` fuer den betroffenen Run ausgefuehrt (only_run_id)
    und kann zusaetzlich beim Startup/einem Recovery-Cycle fuer alle Orphans
    aufgerufen werden. Kein Coroutine-Replay — nur Status-Transition + Checkpoint.
    """
    kernel = kernel or _kernel_for_run(db_path)
    db_file = str(getattr(kernel, "db_path", "") or "")
    if not db_file:
        return {"scanned": 0, "recovered": [], "skipped": [],
                "reason": "kernel_db_path_unavailable"}
    conn = sqlite3.connect(db_file, timeout=5.0)
    try:
        rows = conn.execute(
            "SELECT run_id FROM durable_executions WHERE state = 'RUNNING' "
            "AND claim_expires <= ? AND (? = '' OR run_id = ?) LIMIT ?",
            (time.time(), only_run_id or "", only_run_id or "", max(1, min(1000, int(limit)))),
        ).fetchall()
    except Exception as exc:
        conn.close()
        return {"scanned": 0, "recovered": [], "skipped": [],
                "reason": f"scan_failed: {type(exc).__name__}: {exc}"}
    conn.close()
    results = [_recover_one_orphan(kernel, str(row[0]), db_path) for row in rows]
    return {
        "scanned": len(rows),
        "recovered": [r for r in results if r.get("terminated")],
        "skipped": [r for r in results if not r.get("terminated")],
    }


class _LeaseGuard:
    """Geteilter Zustand zwischen Lease-Heartbeat und DAG-Hauptausfuehrung.

    `lost` bedeutet: ein anderer Worker hat den Claim uebernommen -> die
    Hauptausfuehrung muss sofort abbrechen (fail-closed).
    `suspended` bedeutet: das Run wurde bewusst an einem HITL-Gate
    suspendiert -> der Heartbeat darf das nicht als Lease-Verlust melden.
    """

    def __init__(self) -> None:
        self.lost = asyncio.Event()
        self.suspended = asyncio.Event()


async def _lease_heartbeat(run_id: str, kernel: Any, token: str, guard: _LeaseGuard) -> None:
    """Ein Heartbeat fuer Initiallauf UND Resume (30 s statt 60 s, D02/MED).

    Bei verweigerter Verlaengerung wird `guard.lost` gesetzt; die DAG-
    Hauptausfuehrung bricht then fail-closed ab. Bewusste HITL-Suspends
    beenden den Heartbeat, ohne einen Lease-Verlust zu melden.
    """
    while True:
        await asyncio.sleep(HEARTBEAT_INTERVAL_SEC)
        if guard.suspended.is_set():
            return
        try:
            # D08/M10: SQLite-Schreibzugriff NIE im Event-Loop. Der Modul-
            # Kommentar verpflichtet den DAG-Hotpath auf asyncio.to_thread;
            # sonst blockiert busy_timeout=5000 den Heartbeat und /livez.
            renewed = await asyncio.to_thread(
                kernel.renew, run_id, token, ttl_seconds=LEASE_TTL_SEC
            )
            if not renewed:
                logger.warning("[WorkflowDAG] Lease '%s' nicht mehr gueltig — Run abbrechen.", run_id)
                guard.lost.set()
                return
        except Exception as exc:
            logger.debug("[WorkflowDAG] Lease-Renew Hinweis: %s", exc)
            guard.lost.set()
            return

def _kernel_for_run(db_path: Optional[str] = None) -> Any:
    """D02/MED: Claim an die Run-DB binden statt globalen Singleton zu nutzen.

    Ohne explizites `db_path` (Produktivpfad) bleibt der globale Kernel erhalten;
    mit `db_path` (Tests, mandantenfaehige Laeufe) liegt der Claim in derselben
    Datenbank wie der Run — kein fremder, ggf. beschaedigter Global-Store.
    """
    if not db_path:
        from backend.durable_execution_kernel import durable_kernel
        return durable_kernel
    from backend.durable_execution_kernel import DurableExecutionKernel
    return DurableExecutionKernel(db_path=db_path)


def _claim_kernel_run(
    kernel: Any,
    run_id: str,
    dag_fingerprint: str,
    fencing_token: Optional[str] = None,
) -> Dict[str, Any]:
    """CAS-Claim mit erlaubtem Retry nach FAILED (sonst fail-closed).

    FAILED ist im Kernel terminal, aber ein expliziter Resume eines
    fehlgeschlagenen Runs ist zulaessig (Transition FAILED -> PENDING ->
    RUNNING). COMPLETED/CANCELLED bleiben strikt terminal.
    """
    from backend.durable_execution_kernel import FAILED, PENDING

    claim = kernel.claim(
        run_id, ttl_seconds=300,
        dag_fingerprint=dag_fingerprint[:2000],
        fencing_token=fencing_token or None,
    )
    if claim.get("claimed") or str(claim.get("state") or "") != FAILED:
        return claim
    current = kernel.get_state(run_id)
    current_token = str((current or {}).get("fencing_token") or "")
    if not current_token:
        return claim
    try:
        kernel.transition(run_id, PENDING, current_token, reason="retry_after_failure")
        return kernel.claim(
            run_id, ttl_seconds=300,
            dag_fingerprint=dag_fingerprint[:2000],
            fencing_token=current_token,
        )
    except Exception as exc:
        logger.debug("[WorkflowDAG] Retry-Transition %s nicht moeglich: %s", run_id, exc)
        return claim


def _suspend_run_at_gate(
    run_id: str,
    wf_id: str,
    node_id: str,
    statuses: Dict[str, str],
    outputs: Dict[str, Any],
    fencing_token: str = "",
    lease_guard: Optional[_LeaseGuard] = None,
    kernel: Optional[Any] = None,
) -> Dict[str, Any]:
    """Produktivaufrufer von ``durable_kernel.suspend()``.

    Ein HITL-Gate ist kein "wir warten mal kurz": der Run wird mit Checkpoint
    in den Zustand SUSPENDED ueberfuehrt und die Lease freigegeben, damit ein
    anderer Worker nach der Entscheidung sauber resume darf.
    """
    try:
        from backend.durable_execution_kernel import SUSPENDED

        kernel = kernel or _kernel_for_run()
        existing = kernel.get_state(run_id)
        if existing and str(existing.get("state")) == SUSPENDED:
            if lease_guard is not None and fencing_token:
                lease_guard.suspended.set()
            return {"suspended": True, "already": True, "run_id": run_id, "gate_node_id": node_id}

        token = fencing_token or str((existing or {}).get("fencing_token") or "")
        claim = _claim_kernel_run(kernel, run_id, wf_id, token or None)
        if not claim.get("claimed"):
            return {"suspended": False, "reason": claim.get("reason", "claim_failed"), "gate_node_id": node_id}
        token = str(claim["fencing_token"])

        checkpoint_step = sum(
            1 for st in statuses.values() if st in ("completed", "skipped_cached")
        )
        try:
            state_json = json.loads(json.dumps({
                "workflow_id": wf_id,
                "gate_node_id": node_id,
                "node_statuses": statuses,
                "outputs": outputs,
            }, ensure_ascii=False, default=str))
        except Exception:
            state_json = {"workflow_id": wf_id, "gate_node_id": node_id}

        kernel.suspend(
            run_id, token, checkpoint_step, state_json,
            reason=f"hitl_gate:{node_id}",
        )
        # Keine aktive Lease, waehrend ein Mensch entscheidet.
        kernel.release(run_id, token)
        if lease_guard is not None and fencing_token:
            lease_guard.suspended.set()
        return {
            "suspended": True,
            "run_id": run_id,
            "gate_node_id": node_id,
            "checkpoint_step": checkpoint_step,
        }
    except Exception as exc:
        logger.debug("[WorkflowDAG] Durable-Suspend am Gate '%s' fehlgeschlagen: %s", node_id, exc)
        return {"suspended": False, "error": str(exc)[:300], "gate_node_id": node_id}

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB_PATH = os.path.join(WORKSPACE_DIR, "data", "workflow_dags.db")
_INITIAL_DEFAULT_DB_PATH = DEFAULT_DB_PATH

ExecutorFn = Callable[[Dict[str, Any], Dict[str, Any]], Awaitable[Dict[str, Any]]]

TERMINAL_NODE_STATES = {"completed", "skipped_cached", "skipped_condition", "failed", "rejected"}
SUCCESS_NODE_STATES = {"completed", "skipped_cached"}
FAILURE_NODE_STATES = {"failed", "rejected"}

# Per-run_id-Locks: verhindert doppelte/parallele Ausfuehrung desselben Runs.
# Erzeugung neuer Locks geschuetzt ueber threading.Lock (Sync-Kontext, async-sicher).
_RUN_LOCKS: Dict[str, asyncio.Lock] = {}
_locks_guard = threading.Lock()
_MAX_RUN_LOCKS = 512


# ---------------------------------------------------------------------------
# D03/H2 — Mandantenisoliertes DAG-Ledger
# ---------------------------------------------------------------------------
# Das Ledger frueher lief in der globalen ops.db: workflow_runs/workflow_node_states
# hatten keine tenant_id, gate_approvals_json/output_json waren mandantenuebergreifend
# lesbar und identische run_ids ueberschrieben sich. Jetzt:
#   * Pfad ueber tenant_context.resolve_active_db("ops.db") (kein Fallback bei Fehler)
#   * tenant_id NOT NULL in BEIDEN Tabellen, PK (tenant_id, run_id[, node_id])
#   * Bestandszeilen werden additiv dem Primärmandanten zugeordnet
#   * JEDER Zugriff filtert nach tenant_id (siehe _ledger_tenant())
_LEGACY_TENANT_ID = "default"  # Primärmandant für Bestandszeilen ohne tenant_id

_RUN_COLUMNS: Tuple[str, ...] = (
    "tenant_id", "run_id", "workflow_id", "status", "dag_json",
    "gate_approvals_json", "total_cost_usd", "created_at", "updated_at",
)
_NODE_COLUMNS: Tuple[str, ...] = (
    "tenant_id", "run_id", "node_id", "fingerprint", "status", "output_json", "updated_at",
)

# __DAG_TENANT__ wird beim Schema-Aufbau durch den AKTIVEN PRIMÄRMANDANTEN
# ersetzt. Damit bleiben Bestandszeilen und Legacy-Inserts (ohne tenant_id)
# für genau den Mandanten sichtbar, in dessen DB sie liegen — nicht in einem
# fremden "default"-Mandanten.
_DAG_TENANT_PLACEHOLDER = "__DAG_TENANT__"

_WORKFLOW_RUNS_DDL = """
CREATE TABLE workflow_runs (
    tenant_id TEXT NOT NULL DEFAULT '__DAG_TENANT__',
    run_id TEXT NOT NULL,
    workflow_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    dag_json TEXT DEFAULT '{}',
    gate_approvals_json TEXT DEFAULT '{}',
    total_cost_usd REAL DEFAULT 0.0,
    created_at REAL NOT NULL DEFAULT 0.0,
    updated_at REAL NOT NULL DEFAULT 0.0,
    PRIMARY KEY (tenant_id, run_id)
)
"""

_WORKFLOW_NODE_STATES_DDL = """
CREATE TABLE workflow_node_states (
    tenant_id TEXT NOT NULL DEFAULT '__DAG_TENANT__',
    run_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    output_json TEXT DEFAULT '{}',
    updated_at REAL NOT NULL DEFAULT 0.0,
    PRIMARY KEY (tenant_id, run_id, node_id)
)
"""

# WB-1: Sekundaerindizes fuer mandantenscharfe Run-Listen und Node-Abfragen.
_DAG_INDEX_NAMES: Tuple[str, ...] = (
    "idx_workflow_runs_tenant_updated",
    "idx_workflow_node_states_tenant_run",
)
_DAG_INDEX_DDL: Tuple[str, ...] = (
    "CREATE INDEX IF NOT EXISTS idx_workflow_runs_tenant_updated "
    "ON workflow_runs(tenant_id, updated_at)",
    "CREATE INDEX IF NOT EXISTS idx_workflow_node_states_tenant_run "
    "ON workflow_node_states(tenant_id, run_id)",
)

# ALTER TABLE ADD COLUMN verlangt bei NOT NULL-Spalten einen DEFAULT. Die
# finalen DDLs oben behalten die ursprünglichen NOT NULL-Garantien.
_ADD_COLUMN_DEFS: Dict[str, Dict[str, str]] = {
    "workflow_runs": {
        "tenant_id": "TEXT NOT NULL DEFAULT '__DAG_TENANT__'",
        "run_id": "TEXT NOT NULL DEFAULT ''",
        "workflow_id": "TEXT NOT NULL DEFAULT ''",
        "status": "TEXT NOT NULL DEFAULT ''",
        "dag_json": "TEXT DEFAULT '{}'",
        "gate_approvals_json": "TEXT DEFAULT '{}'",
        "total_cost_usd": "REAL DEFAULT 0.0",
        "created_at": "REAL NOT NULL DEFAULT 0.0",
        "updated_at": "REAL NOT NULL DEFAULT 0.0",
    },
    "workflow_node_states": {
        "tenant_id": "TEXT NOT NULL DEFAULT '__DAG_TENANT__'",
        "run_id": "TEXT NOT NULL DEFAULT ''",
        "node_id": "TEXT NOT NULL DEFAULT ''",
        "fingerprint": "TEXT NOT NULL DEFAULT ''",
        "status": "TEXT NOT NULL DEFAULT ''",
        "output_json": "TEXT DEFAULT '{}'",
        "updated_at": "REAL NOT NULL DEFAULT 0.0",
    },
}

_DAG_SCHEMA_LOCK = threading.Lock()
_DAG_TENANT_VAR: contextvars.ContextVar[str] = contextvars.ContextVar(
    "archon_dag_ledger_tenant", default=_LEGACY_TENANT_ID
)


def _ledger_tenant() -> str:
    """tenant_id der aktuellen Ledger-Verbindung (von _connect gesetzt)."""
    return _DAG_TENANT_VAR.get()


def _dag_tenant_id(tenant_id: Optional[str] = None) -> str:
    """Aktive Mandanten-ID — strikt fail-closed (D03/H2).

    Ein Resolverfehler oder eine leere ID bricht hart ab. Es gibt bewusst
    KEINEN stillen Fallback auf einen globalen/gemeinsamen Mandanten: sonst
    landen Gate-Freigaben und Node-Outputs wieder in fremden Ledgern.
    """
    try:
        from backend.tenant_context import sanitize_tenant_id, tenant_context
        if tenant_id:
            tid = sanitize_tenant_id(tenant_id)
        else:
            tid = sanitize_tenant_id(tenant_context.get_active_tenant_id())
    except Exception as exc:
        raise RuntimeError(
            f"[WorkflowDAG] Kein gueltiger Tenant-Kontext — DAG-Ledger-Zugriff abgebrochen: {exc}"
        ) from exc
    tid = str(tid or "").strip()
    if not tid:
        raise RuntimeError("[WorkflowDAG] Tenant-Kontext leer — DAG-Ledger-Zugriff abgebrochen.")
    return tid


def _dag_primary_tenant_id() -> str:
    """Aktiver Primärmandant für Spalten-Default und Bestandszeilen.

    `_dag_tenant_id()` ist vor diesem Aufruf bereits fail-closed gelaufen,
    daher darf hier der aktive Mandant (z. B. 'archon-systems') als
    Primärmandant für Legacy-Zeilen dienen. `_LEGACY_TENANT_ID` ist nur der
    letzte Reservewert, falls der Resolver ausnahmslos nicht erreichbar ist.
    """
    try:
        from backend.tenant_context import tenant_context
        tid = tenant_context.get_active_tenant_id()
        tid = str(tid or "").strip()
        if tid:
            from backend.tenant_context import sanitize_tenant_id
            return sanitize_tenant_id(tid)
    except Exception as exc:
        logger.warning("[WorkflowDAG] Primärmandant nicht auflösbar (%s); nutze Kontext-Tenant",
                       exc)
    return _ledger_tenant() or _LEGACY_TENANT_ID


def _ddl_for_tenant(template: str, tenant_id: str) -> str:
    """Ersetzt den Tenant-Platzhalter in DDL/ADD-COLUMN (SQL-quoted)."""
    safe = str(tenant_id).replace("'", "''")
    return template.replace(_DAG_TENANT_PLACEHOLDER, safe)


def _schema_has_tenant_pk(info: List[Any], pk_cols: Tuple[str, ...]) -> bool:
    positions = {str(row[1]): int(row[5] or 0) for row in info}
    return all(positions.get(col, 0) > 0 for col in pk_cols)


def _rebuild_tenant_table(
    conn: sqlite3.Connection, table: str, ddl: str, columns: Tuple[str, ...]
) -> None:
    """SQLite-PK-Wechsel via Table-Rebuild (ALTER TABLE kennt kein PK-UPDATE)."""
    legacy = f"{table}__tenant_legacy"
    if conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (legacy,)
    ).fetchone():
        raise RuntimeError(
            f"[WorkflowDAG] Rueckstand aus fehlgeschlagener Migration: {legacy} — "
            "DAG-Ledger-Zugriff abgebrochen (Datenverlust verhindert)."
        )
    conn.execute(f"ALTER TABLE {table} RENAME TO {legacy}")
    conn.execute(ddl)
    present = {str(r[1]) for r in conn.execute(f"PRAGMA table_info({legacy})").fetchall()}
    keep = [c for c in columns if c in present]
    cols_sql = ", ".join(f'"{c}"' for c in keep)
    conn.execute(f"INSERT INTO {table} ({cols_sql}) SELECT {cols_sql} FROM {legacy}")
    conn.execute(f"DROP TABLE {legacy}")


def _migrate_dag_schema(conn: sqlite3.Connection, primary_tenant_id: str) -> None:
    """Additive Migration + PK auf (tenant_id, run_id[, node_id]) — bestandskompatibel."""
    for table, ddl_template, columns, pk_cols in (
        ("workflow_runs", _WORKFLOW_RUNS_DDL, _RUN_COLUMNS, ("tenant_id", "run_id")),
        ("workflow_node_states", _WORKFLOW_NODE_STATES_DDL, _NODE_COLUMNS,
         ("tenant_id", "run_id", "node_id")),
    ):
        ddl = _ddl_for_tenant(ddl_template, primary_tenant_id)
        info = conn.execute(f"PRAGMA table_info({table})").fetchall()
        if not info:
            conn.execute(ddl)
            continue
        existing = {str(r[1]) for r in info}
        for col, definition in _ADD_COLUMN_DEFS[table].items():
            if col not in existing:
                conn.execute(
                    f"ALTER TABLE {table} ADD COLUMN {col} "
                    f"{_ddl_for_tenant(definition, primary_tenant_id)}"
                )
        now_info = conn.execute(f"PRAGMA table_info({table})").fetchall()
        if not _schema_has_tenant_pk(now_info, pk_cols):
            _rebuild_tenant_table(conn, table, ddl, columns)
    for index_ddl in _DAG_INDEX_DDL:
        conn.execute(index_ddl)


def _ensure_dag_schema(conn: sqlite3.Connection, primary_tenant_provider: Callable[[], str]) -> None:
    """Fastpath ohne Schreiblock; Migration atomar unter BEGIN IMMEDIATE.

    Der Primärmandant wird nur bei echter Migration aufgelöst (kein
    wiederholtes Laden der Firma im DAG-Hotpath).
    """
    runs = conn.execute("PRAGMA table_info(workflow_runs)").fetchall()
    nodes = conn.execute("PRAGMA table_info(workflow_node_states)").fetchall()
    index_names = {
        str(r[0])
        for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='index' AND name IN (?, ?)",
            _DAG_INDEX_NAMES,
        ).fetchall()
    }
    if (runs and _schema_has_tenant_pk(runs, ("tenant_id", "run_id"))
            and nodes and _schema_has_tenant_pk(nodes, ("tenant_id", "run_id", "node_id"))
            and index_names.issuperset(_DAG_INDEX_NAMES)):
        return
    with _DAG_SCHEMA_LOCK:
        conn.execute("BEGIN IMMEDIATE")
        try:
            _migrate_dag_schema(conn, primary_tenant_provider())
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def _resolve_dag_db_path(db_path: Optional[str] = None) -> str:
    """D03/H2: DAG-Ledger liegt in der mandantenisolierten ops.db.

    Vorher: ``resolve_db("workflow_dags.db")`` → globale ``data/ops.db`` ohne
    Tenant-Dimension. Jetzt: ``tenant_context.resolve_active_db("ops.db")`` →
    ``data/tenants/<tid>/ops.db``. Bei Auflösungsfehler HART abbrechen —
    kein Fallback auf die globale ``DEFAULT_DB_PATH``.
    """
    if db_path:
        return db_path
    if DEFAULT_DB_PATH != _INITIAL_DEFAULT_DB_PATH:
        # Bewusster Test-/Operator-Override, KEIN Fehler-Fallback.
        return DEFAULT_DB_PATH
    try:
        from backend.tenant_context import tenant_context
        return tenant_context.resolve_active_db("ops.db")
    except Exception as exc:
        raise RuntimeError(
            f"[WorkflowDAG] Tenant-DB-Auflösung für ops.db fehlgeschlagen — "
            f"DAG-Ledger nicht verfügbar (kein Fallback auf globale DB): {exc}"
        ) from exc


@contextmanager
def _connect(
    db_path: Optional[str] = None, *, tenant_id: Optional[str] = None
) -> Iterator[sqlite3.Connection]:
    path = _resolve_dag_db_path(db_path)
    tid = _dag_tenant_id(tenant_id)
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    conn = sqlite3.connect(path, timeout=DB_BUSY_TIMEOUT_S)
    token = None
    try:
        token = _DAG_TENANT_VAR.set(tid)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(f"PRAGMA busy_timeout={DB_BUSY_TIMEOUT_MS};")
        _ensure_dag_schema(conn, _dag_primary_tenant_id)
        yield conn
    finally:
        if token is not None:
            _DAG_TENANT_VAR.reset(token)
        conn.close()

def _idem_claim_sync(
    scope: str, params: Dict[str, Any], explicit_key: str
) -> Dict[str, Any]:
    """Sync Idempotency-Claim — ausschliesslich ueber _idem_io aufrufen."""
    from backend.idempotency_guard import idempotency_guard

    return idempotency_guard.check_or_register(
        scope, params, explicit_key=explicit_key
    )


def _idem_record_sync(key: str, result: Dict[str, Any]) -> bool:
    """Sync Idempotency-Record — ausschliesslich ueber _idem_io aufrufen."""
    from backend.idempotency_guard import idempotency_guard

    return idempotency_guard.record_execution_result(key, result)


_IDEM_CANCEL_TIMEOUT = 10.0


def _audit_cancel_persist_failed(detail: str) -> None:
    """N07-F04: hängender Cancel-Pfad ist ein sichtbarer Fehler, kein DEBUG."""
    logger.error("[WorkflowDAG] cancel_persist_failed: %s", detail)
    try:
        _recovery_audit("cancel_persist_failed", {"detail": str(detail)[:400]})
    except Exception:
        pass


async def _idem_io(func: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
    """Blocking Idempotency-IO im Worker-Thread, Cancel-sicher abgeschlossen.

    N07-F04: die fruehere ``while not task.done()``-Schleife verschluckte
    wiederholte CancelledErrors und lief bei einem blockierenden SQLite-Write
    unbegrenzt weiter. Jetzt gilt eine harte Restfrist; bei Ueberschreitung
    wird ``cancel_persist_failed`` auditiert und der Cancel-Pfad beendet.
    """
    task = asyncio.ensure_future(asyncio.to_thread(func, *args, **kwargs))
    try:
        return await asyncio.shield(task)
    finally:
        if not task.done():
            try:
                await asyncio.wait_for(
                    asyncio.shield(task), timeout=float(_IDEM_CANCEL_TIMEOUT)
                )
            except asyncio.TimeoutError as exc:
                _audit_cancel_persist_failed(
                    f"cancel_persist_failed: timeout={_IDEM_CANCEL_TIMEOUT}s ({exc})"
                )
                task.cancel()
            except asyncio.CancelledError:
                _audit_cancel_persist_failed("cancel_persist_failed: cancelled")
                task.cancel()
            else:
                if not task.cancelled():
                    task.exception()
