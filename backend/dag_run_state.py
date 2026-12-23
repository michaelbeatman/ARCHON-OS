"""Zustand eines DAG-Laufs: Zulassung, Neuplanung und Endstatus."""

from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Set

from backend.dag_persistence import ExecutorFn, _LeaseGuard, _persist_run_status_sync
from backend.dag_validation import MAX_REPLAN_COUNT, _all_dependencies_for_node, validate_dag_def
from backend.daily_budget import cost_stop_message

logger = logging.getLogger("archon.workflow_dag")



def _dag_server_trajectory_id(
    dag_def: Dict[str, Any], rid: str, *, allow_stored: bool = False
) -> str:
    """Einzige zulaessige Trajectory-Ableitung fuer DAG-Runs (serverseitig).

    Clientwerte aus `dag_def["trajectory_id"]` duerfen beim INITIALLAUF hier
    NIE einfliessen: eine frische `traj-*` ID wuerde Hop-/Replan-/Token-Caps
    zuruecksetzen. Bei einem RESUME (`allow_stored=True`) ist derselbe Wert
    jedoch die vom ersten Lauf persistierte Server-SSOT — ihn zu verwerfen
    wuerde die Trajectory wechseln und den Wiedereinstieg blockieren (D13).
    """
    if allow_stored:
        stored = str(dag_def.get("trajectory_id") or "").strip()
        if stored.startswith("traj-"):
            return stored
    from backend.trajectory_budget import server_trajectory_id

    root = str(dag_def.get("root_ticket_id") or dag_def.get("id") or "")
    return server_trajectory_id(root_ticket_id=root, task_id=rid)


@dataclass
class _DagRun:
    """Zustand eines DAG-Laufs, den Zulassung, Scheduler und Abschluss teilen."""

    rid: str
    wf_id: str
    dag_def: Dict[str, Any]
    executor: ExecutorFn
    db_path: Optional[str]
    tenant_id: str
    now: float
    node_map: Dict[str, Dict[str, Any]]
    edge_map: Dict[str, List[Dict[str, Any]]]
    cancel_token: Optional[Any] = None
    fencing_token: str = ""
    lease_guard: Optional[_LeaseGuard] = None
    kernel: Optional[Any] = None
    trajectory_id: str = ""
    root_ticket: str = ""
    trace_id: Optional[str] = None
    approvals: Dict[str, bool] = field(default_factory=dict)
    cached: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    outputs: Dict[str, Any] = field(default_factory=dict)
    statuses: Dict[str, str] = field(default_factory=dict)
    pending: Set[str] = field(default_factory=set)
    running: Dict[str, "asyncio.Task[None]"] = field(default_factory=dict)
    budget_blocked: bool = False
    budget_message: str = ""
    lease_lost: bool = False


@dataclass
class _DagNodeCall:
    """Ein einzelner Node-Aufruf samt aufgelöstem Kontext."""

    nid: str
    node: Dict[str, Any]
    ntype: str
    upstream: Dict[str, Any]
    fingerprint: str
    requires_gate: bool
    unapproved_gates: Optional[List[str]]
    ctx: Dict[str, Any]


async def _persist_refused_run(run: _DagRun, status: str, dag_json: Optional[str] = None) -> None:
    """Schreibt den Endstatus eines Laufs, der nicht starten darf."""
    await asyncio.to_thread(
        _persist_run_status_sync, run.db_path, run.rid, run.wf_id, status,
        json.dumps(run.dag_def, ensure_ascii=False) if dag_json is None else dag_json,
        run.now, tenant_id=run.tenant_id,
    )


def _requested_max_hops(dag_def: Dict[str, Any]) -> int:
    """D13/F032: max_hops aus den Metadaten; darf die SSOT nur verschärfen.

    ``min(50, ...)`` ist ausschließlich ein Parser-Guard gegen unsinnige
    Eingaben und wird unmittelbar auf die SSOT heruntergezogen.
    """
    from backend.trajectory_budget import MAX_DELEGATION_DEPTH

    _max_hops_cfg = dag_def.get("max_hops") or dag_def.get("trajectory_max_hops") or 0
    try:
        _parsed_hops = max(1, min(50, int(_max_hops_cfg))) if _max_hops_cfg else 0
    except (TypeError, ValueError):
        _parsed_hops = 0
    return min(MAX_DELEGATION_DEPTH, _parsed_hops) if _parsed_hops else 0


async def _bind_run_trajectory(run: _DagRun, nodes: List[Any]) -> Optional[Dict[str, Any]]:
    """D13: Trajectory über run_id hinweg vererben; liefert die Absage bei Sperre.

    Der Replan-Zähler lebt am Root-Ticket, nicht am (bei jedem Resume neuen) run_id.
    """
    from backend.trajectory_budget import ensure_trajectory, record_trajectory_actor

    dag_def, rid, wf_id = run.dag_def, run.rid, run.wf_id
    _root_ticket = run.root_ticket = str(dag_def.get("root_ticket_id") or dag_def.get("id") or wf_id)
    # N13-F02: Trajectory ist serverseitig aus Root-Ticket + run_id abzuleiten.
    # Ein clientgelieferter traj-* Wert darf keine frische Trajectory minten.
    # Ein Resume bringt die vom ersten Lauf persistierte Server-Trajectory mit;
    # nur dann ist der gespeicherte Wert vertrauenswuerdig (fencing_token gesetzt).
    _tid = run.trajectory_id = _dag_server_trajectory_id(
        dag_def, rid, allow_stored=bool(dag_def.get("_server_resume"))
    )
    _client_tid = str(dag_def.get("trajectory_id") or "").strip()
    if _client_tid and _client_tid != _tid:
        logger.error(
            "[WorkflowDAG] Run '%s': abweichende Client-Trajectory '%s' (Server '%s') — blockiert.",
            rid, _client_tid[:80], _tid,
        )
        await _persist_refused_run(run, "failed")
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "failed",
            "failure_reason": "TRAJECTORY_MISMATCH", "needs_human": True,
            "error": "Client-Trajectory weicht von der serverseitigen SSOT ab.",
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
        }
    dag_def["trajectory_id"] = _tid
    dag_def["root_ticket_id"] = _root_ticket
    _node_token_cap = sum(
        int(float(n.get("token_budget") or 0)) for n in nodes if isinstance(n, dict)
    )
    # `ensure_trajectory` ist die einzige Schreibstelle und verschärft nur
    # (min(SSOT, angefragter Wert)).
    _traj_row = ensure_trajectory(
        _tid, _root_ticket,
        max_tokens=(int(_node_token_cap) if _node_token_cap > 0 else None),
        max_hops=(_requested_max_hops(dag_def) or None),
    )
    record_trajectory_actor(_tid, str(run.tenant_id or ""))
    # M6/D13: Validierung VOR der Uebernahme des geerbten Zaehlers. Ein
    # ungueltiger Plan (z. B. _replan_count=999) darf keine CHECK-Verletzung
    # in trajectory_budgets ausloesen (vorher sqlite3.IntegrityError/HTTP 500).
    if str(_traj_row.get("state") or "") == "blocked":
        logger.error("[WorkflowDAG] Run '%s' blockiert: Trajectory %s state=blocked",
                     rid, _tid)
        await _persist_refused_run(run, "blocked")
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "blocked",
            "needs_human": True, "failure_reason": "TRAJECTORY_BLOCKED",
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
            "error": "Trajectory-Cap erreicht — Replan/Resume blockiert.",
        }
    return None


async def _validate_run_plan(run: _DagRun) -> Optional[Dict[str, Any]]:
    """M110 Pre-Execution Validator: kein halber Start.

    Zyklen, Schema, Mapping, Budget, Deadline, RBAC, HITL und Replan-Count
    werden VOR jedem Node geprüft.
    """
    rid = run.rid
    validation = validate_dag_def(run.dag_def, now=run.now)
    if not validation["valid"]:
        err_msg = "Plan-Validator: " + "; ".join(validation["errors"][:8])
        logger.error(f"[WorkflowDAG] Run '{rid}' von Plan-Validator abgelehnt: {err_msg}")
        await _persist_refused_run(run, "failed")
        return {
            "run_id": rid,
            "workflow_id": run.wf_id,
            "status": "failed",
            "node_statuses": {},
            "outputs": {},
            "error": err_msg,
            "validation_errors": validation["errors"],
        }
    return None


async def _inherit_run_replans(run: _DagRun) -> Optional[Dict[str, Any]]:
    """M6/D13: geerbten Zähler erst NACH der Validierung übernehmen.

    Ein Cap-Überschuss wird als sichtbare Blockade quittiert, nicht als 500.
    """
    from backend.trajectory_budget import inherit_replan_count

    dag_def, rid, wf_id, _tid = run.dag_def, run.rid, run.wf_id, run.trajectory_id
    _inherited = inherit_replan_count(_tid, rid, dag_def, db_path=run.db_path)
    if not _inherited.get("allowed", True):
        logger.error("[WorkflowDAG] Run '%s' blockiert: %s", rid, _inherited.get("reason"))
        await _persist_refused_run(run, "blocked")
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "blocked",
            "needs_human": True, "failure_reason": "TRAJECTORY_BLOCKED",
            "error": str(_inherited.get("reason") or "replan_cap_reached"),
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
        }
    dag_def["_replan_count"] = max(
        int(dag_def.get("_replan_count") or 0), int(_inherited.get("replan_count") or 0)
    )
    if dag_def["_replan_count"] > MAX_REPLAN_COUNT:
        return {
            "run_id": rid, "workflow_id": wf_id, "status": "blocked",
            "needs_human": True, "failure_reason": "REPLAN_CAP_REACHED",
            "node_statuses": {}, "outputs": {}, "trajectory_id": _tid,
        }
    return None


async def _refuse_unknown_dependency(run: _DagRun) -> Optional[Dict[str, Any]]:
    """Unbekannte depends_on-IDs / Kanten-Quellen: sofort failed mit klarer Diagnose."""
    rid = run.rid
    for _nid, _node in run.node_map.items():
        for _dep in _all_dependencies_for_node(_node, run.edge_map.get(_nid, [])):
            if _dep not in run.node_map:
                _err_msg = f"Unknown dependency: {_dep}"
                logger.error(f"[WorkflowDAG] Run '{rid}': {_err_msg}")
                await _persist_refused_run(run, "failed", "{}")
                return {
                    "run_id": rid,
                    "workflow_id": run.wf_id,
                    "status": "failed",
                    "node_statuses": {},
                    "outputs": {},
                    "error": _err_msg,
                }
    return None


def _has_unrecovered_failure(run: _DagRun) -> bool:
    """Ein fehlgeschlagener Node gilt als aufgefangen, wenn ein nachgelagerter
    on_failure-Knoten erfolgreich abgeschlossen wurde."""
    statuses = run.statuses
    recovered_failures = set()
    for target_nid, inc_edges in run.edge_map.items():
        if statuses.get(target_nid) in ("completed", "skipped_cached"):
            for e in inc_edges:
                if e.get("condition") == "on_failure" and statuses.get(e.get("from")) == "failed":  # type: ignore[arg-type]
                    recovered_failures.add(e["from"])
    return any(
        (st == "rejected") or (st == "failed" and nid not in recovered_failures)
        for nid, st in statuses.items()
    )


def _resolve_run_status(run: _DagRun) -> tuple[str, Optional[str]]:
    """Leitet Endstatus und Fehlertext des Laufs aus den Node-Status ab."""
    statuses = run.statuses
    if any(st == "cancelled" for st in statuses.values()):
        # Cancel muss als terminaler Zustand persistiert werden, sonst bleibt
        # der Run dauerhaft 'running' und blockiert Resume/UI.
        return "cancelled", "Run cancelled"
    if run.lease_lost:
        error = "Lease lost during execution — run aborted (fenced)"
        logger.error(f"[WorkflowDAG] Run '{run.rid}': {error}")
        return "failed", error
    if _has_unrecovered_failure(run):
        return "failed", next(
            (msg for nid, out in run.outputs.items() if statuses.get(nid) == "failed"
             and (msg := cost_stop_message(out))), None,
        )
    if any(s == "awaiting_gate" for s in statuses.values()):
        return "paused", None
    if run.budget_blocked:
        return "blocked", f"BUDGET_EXHAUSTED — {run.budget_message}"
    if run.pending:
        # Kein Fortschritt moeglich und kein wartendes Gate: Zyklus / unresolvable dependency
        error = "Cycle or unresolvable dependency detected"
        logger.error(f"[WorkflowDAG] Run '{run.rid}': {error}")
        return "failed", error
    return "completed", None
