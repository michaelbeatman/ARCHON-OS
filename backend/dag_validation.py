"""P4-B: Plan-Validierung, Replan-Cap und Edge-/Output-Helfer.

Exakt aus workflow_dag_runner.py extrahiert; keine Verhaltensaenderung.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import logging
import re
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional

logger = logging.getLogger("archon.workflow_dag")

from backend.dag_observability import _recovery_audit  # noqa: E402
from backend.dag_persistence import _connect, _ledger_tenant  # noqa: E402

# M110: harter Deckel für Replans — ein Agent darf nicht unbegrenzt neu
# planen und damit Budget/Deadline endlos umgehen.
MAX_REPLAN_COUNT = 2

_PRIVILEGED_NODE_TOOLS = frozenset({
    "pay", "terminal", "execute_code", "filesystem", "computer_use", "mcp", "pay-cli",
})


def is_hitl_gate_node(node: Dict[str, Any]) -> bool:
    """Ein Knoten ist genau dann ein HITL-Gate, wenn er selbst freigabepflichtig ist."""
    if not isinstance(node, dict):
        return False
    ntype = str(node.get("type") or "").strip().lower()
    return ntype in ("gate", "require_hitl") or bool(node.get("require_hitl"))


def gate_ancestors_for_node(dag_def: Dict[str, Any], node_id: str) -> List[str]:
    """Transitive Gate-Vorfahren eines Knotens (depends_on + eingehende Kanten).

    N02-F03: ein Gate „irgendwo“ im Plan schuetzt keinen privilegierten Knoten.
    Entscheidend ist allein, ob ein HITL-Gate auf dem Pfad VOR dem Knoten liegt
    und dessen Freigabe im Run geprueft wird. Zyklen werden hier bereits
    ueber `seen` abgeschnitten, bevor die Validator-Kahn-Pruefung greift.
    """
    nid = str(node_id)
    node_map: Dict[str, Dict[str, Any]] = {
        str(n["id"]): n for n in (dag_def.get("nodes") or [])
        if isinstance(n, dict) and n.get("id")
    }
    if nid not in node_map:
        return []
    edge_map = _extract_edge_map(dag_def)
    seen: set = set()
    queue = list(_all_dependencies_for_node(node_map[nid], edge_map.get(nid, [])))
    while queue:
        cur = str(queue.pop())
        if cur in seen:
            continue
        seen.add(cur)
        for dep in _all_dependencies_for_node(node_map.get(cur, {}), edge_map.get(cur, [])):
            if str(dep) not in seen:
                queue.append(str(dep))
    return sorted(
        ancestor for ancestor in seen
        if ancestor in node_map and is_hitl_gate_node(node_map[ancestor])
    )


def validate_dag_def(
    dag_def: Dict[str, Any],
    *,
    now: Optional[float] = None,
    max_nodes: int = 100,
    require_cap: bool = True,
) -> Dict[str, Any]:
    """M110 Pre-Execution Plan Validator.

    Prüft Schema, Zyklen, Input-Mapping, Budget, Deadline, RBAC/HITL und
    Replan-Count, BEVOR irgendein Node ausgeführt wird. Fehler sind immer
    `valid=False` mit klarer Diagnose (nie stilles Weiterlaufen).
    """
    errors: List[str] = []
    nodes = dag_def.get("nodes") or []
    if not isinstance(nodes, list) or not nodes:
        return {"valid": False, "errors": ["DAG enthält keine Nodes."]}
    if len(nodes) > max_nodes:
        errors.append(f"Zu viele Nodes: {len(nodes)} > {max_nodes}")

    node_map: Dict[str, Dict[str, Any]] = {}
    for n in nodes:
        if not isinstance(n, dict) or not n.get("id"):
            errors.append("Node ohne id oder falscher Typ.")
            continue
        nid = str(n["id"])
        if nid in node_map:
            errors.append(f"Doppelte Node-ID: {nid}")
        node_map[nid] = n

    # M6/D02: `fanout` ist ein Quorum-Knoten. Ohne echte Branches gibt es
    # kein Fan-out; ein einzelner „Erfolg“ darf nicht als completed gelten.
    for nid, node in node_map.items():
        if str(node.get("type") or "").strip().lower() != "fanout":
            continue
        branches = node.get("branches")
        if not isinstance(branches, (list, tuple)) or not branches:
            errors.append(
                f"fanout-Node '{nid}' hat keine nichtleere branches-Liste "
                "(type=fanout erfordert echte Parallel-Branches)."
            )
            continue
        try:
            quorum = int(node.get("quorum_min") or len(branches))
        except (TypeError, ValueError):
            errors.append(f"fanout-Node '{nid}' hat ungueltiges quorum_min.")
            continue
        if quorum < 1 or quorum > len(branches):
            errors.append(
                f"fanout-Node '{nid}': quorum_min {quorum} ausserhalb 1..{len(branches)}."
            )

    # A4/DAG-Edge-Map: `_extract_edge_map()` keyt nach ZIEL-Knoten (dst),
    # nicht nach Quelle. Die alte Schleife `for src, targets in edge_map.items()`
    # pruefte daher das Ziel als „Quelle" und liess echte unbekannte Quellen
    # unentdeckt. Direkt ueber die rohen Kanten from/to gegen node_map pruefen.
    for edge in (dag_def.get("edges") or []):
        if not isinstance(edge, dict):
            continue
        src = str(edge.get("from") or edge.get("source") or "").strip()
        dst = str(edge.get("to") or edge.get("target") or "").strip()
        if src and src not in node_map:
            errors.append(f"Kante von unbekannter Quelle: {src}")
        if dst and dst not in node_map:
            errors.append(f"Kante zu unbekanntem Ziel: {dst}")
    edge_map = _extract_edge_map(dag_def)

    # Zyklus-Erkennung via Kahn — vor dem Start, nicht als Restgröße.
    deps: Dict[str, set] = {}
    for nid, node in node_map.items():
        deps[nid] = {
            str(d) for d in _all_dependencies_for_node(node, edge_map.get(nid, []))
        }
        for d in deps[nid]:
            if d not in node_map:
                errors.append(f"Unbekannte Abhängigkeit '{d}' bei Node '{nid}'")
    remaining = set(node_map)
    progress = True
    while remaining and progress:
        progress = False
        for nid in sorted(remaining):
            if not (deps.get(nid, set()) & remaining):
                remaining.discard(nid)
                progress = True
    if remaining:
        errors.append(f"Zyklus in DAG erkannt: {', '.join(sorted(remaining))}")

    # Input-Mapping: {{upstream.<node>.<field>}} nur aus deklarierten Deps.
    ref_re = re.compile(r"\{\{\s*upstream\.([A-Za-z0-9_-]+)\.")
    for nid, node in node_map.items():
        blob = json.dumps(node, ensure_ascii=False)
        for ref in set(ref_re.findall(blob)):
            if ref not in deps.get(nid, set()):
                errors.append(f"Node '{nid}' referenziert '{ref}', das keine deklarierte Abhängigkeit ist.")

    # D13/HIGH: harte Cash-Obergrenze, keine 15 % Toleranz. Fehlender Run-Cap
    # ist `valid=False` (kein stilles Ueberspringen der Budgetpruefung).
    cap = dag_def.get("max_budget_eur")
    if cap is None:
        if require_cap:
            errors.append("max_budget_eur fehlt — Run-Cap ist Pflicht (fail-closed).")
    else:
        try:
            run_cap = float(cap)
            if run_cap <= 0.0:
                errors.append("max_budget_eur muss > 0 sein.")
            total = sum(
                float(n.get("max_budget_eur") or 0.0)
                for n in node_map.values()
            )
            if total > run_cap + 1e-6:
                errors.append(
                    f"Node-Budgets ({total:.2f} EUR) überschreiten Run-Cap ({run_cap:.2f} EUR)."
                )
        except (TypeError, ValueError):
            errors.append("Ungültiger max_budget_eur-Wert.")

    # Deadline
    deadline = dag_def.get("deadline")
    if deadline:
        try:
            dl = datetime.datetime.fromisoformat(str(deadline).replace("Z", "+00:00"))
            if dl.timestamp() <= (now if now is not None else time.time()):
                errors.append("Deadline liegt in der Vergangenheit.")
        except (TypeError, ValueError):
            errors.append("Ungültige Deadline.")

    # RBAC/HITL: privilegierte Tools brauchen ein Gate AUF IHREM PFAD, nicht
    # bloss irgendeinen Gate-Knoten im Plan (N02-F03). Ein Knoten mit eigenem
    # require_hitl steuert seine Freigabe selbst und bleibt zulaessig.
    for nid, node in node_map.items():
        tool = str(node.get("tool") or node.get("plugin_id") or "")
        if any(tool.lower().startswith(p) for p in _PRIVILEGED_NODE_TOOLS):
            if is_hitl_gate_node(node):
                continue
            if not gate_ancestors_for_node(dag_def, nid):
                errors.append(
                    f"Node '{nid}' nutzt privilegiertes Tool '{tool}' ohne vorgeschaltetes HITL-Gate."
                )

    # Replan-Cap
    replan_count = int(dag_def.get("_replan_count") or 0)
    if replan_count > MAX_REPLAN_COUNT:
        errors.append(f"replan_count {replan_count} überschreitet den Deckel ({MAX_REPLAN_COUNT}).")

    # D13/F032: max_hops darf die SSOT nie erweitern (alter Expand-Pfad auf 50
    # ist entfernt). Ein zu hoher Wert ist ein harter Planfehler, kein stilles
    # Klemmen mit anschliessendem Weiterlauf.
    from backend.trajectory_budget import MAX_DELEGATION_DEPTH

    cfg_hops = dag_def.get("max_hops") if dag_def.get("max_hops") else dag_def.get("trajectory_max_hops")
    try:
        cfg_hops_int = int(cfg_hops or 0)
    except (TypeError, ValueError):
        cfg_hops_int = 0
        errors.append("Ungültiger max_hops-Wert in der DAG-Definition.")
    if cfg_hops_int > MAX_DELEGATION_DEPTH:
        errors.append(
            f"max_hops {cfg_hops_int} überschreitet die SSOT-Schranke ({MAX_DELEGATION_DEPTH})."
        )

    return {"valid": not errors, "errors": errors, "node_count": len(node_map)}


def request_dag_replan(
    run_id: str,
    new_dag_def: Dict[str, Any],
    reason: str,
    db_path: Optional[str] = None,
    trajectory_id: Optional[str] = None,
    tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Kontrollierter Replan-Pfad — Cap pro TRAJECTORY, nicht pro run_id.

    D13/HIGH: jeder Replan geht durch `trajectory_budget.reserve_replan()`;
    ein neuer run_id erbt den Zaehler ueber-root_ticket_id. Replan #3 liefert
    `replan_cap_reached` + `blocked` + Audit-Event.
    """
    from backend.runtime_hooks import resolve_hook
    existing = resolve_hook("backend.dag_resume", "get_workflow_run")(run_id, db_path=db_path, tenant_id=tenant_id)
    if not existing:
        return {"allowed": False, "reason": "run_not_found"}
    old_dag = existing.get("dag") or {}
    # H03: die Client-ID wird bewusst ignoriert. Cap pro Ticket, nicht pro
    # run_id und nicht ueberschreibbar durch den Body des Replan-Endpoints.
    from backend.trajectory_budget import reserve_replan, server_trajectory_id
    root = str(old_dag.get("root_ticket_id") or "")
    if root.startswith("traj-"):
        root = ""  # kein signiertes Ticket
    tid = server_trajectory_id(root_ticket_id=root, task_id=run_id)
    reservation = reserve_replan(
        tid, run_id=run_id, dag_def=old_dag, reason=reason, db_path=db_path,
    )
    # D13/MED: `replan_count` im Task-Meta ist jetzt eine echte Spiegelung des
    # SSOT-Zählers (trajectory_budgets.replans_used), kein toter Alias.
    try:
        from backend.trajectory_budget import sync_task_budget_meta
        sync_task_budget_meta(
            tid, str(old_dag.get("root_ticket_id") or ""), db_path=db_path
        )
    except Exception as _meta_exc:
        logger.debug("[WorkflowDAG] Replan-Task-Meta nicht gespiegelt: %s", _meta_exc)
    if not reservation.get("allowed", False):
        with _connect(db_path, tenant_id=tenant_id) as conn:
            conn.execute(
                "UPDATE workflow_runs SET status = 'blocked', updated_at = ? "
                "WHERE tenant_id = ? AND run_id = ?",
                (time.time(), _ledger_tenant(), run_id),
            )
            conn.commit()
        try:
            from backend.trajectory_budget import _audit
            _audit(tid, f"replan_cap_reached via {run_id}: {reason[:120]}", run_id)
        except Exception:
            logger.error("[WorkflowDAG] replan_cap_reached Audit fehlgeschlagen für %s", run_id)
        return {
            "allowed": False, "reason": "replan_cap_reached",
            "replan_count": int(reservation.get("replan_count") or MAX_REPLAN_COUNT),
            "status": "blocked", "needs_human": True, "trajectory_id": tid,
        }
    candidate = dict(new_dag_def or old_dag or {})
    candidate["_replan_count"] = int(reservation["replan_count"])
    candidate["_replan_reason"] = str(reason or "")[:500]
    candidate["trajectory_id"] = tid
    candidate.setdefault("root_ticket_id", old_dag.get("root_ticket_id") or run_id)
    validation = validate_dag_def(candidate)
    if not validation["valid"]:
        # M02: ein INVALIDER Replan verbraucht keinen Slot (sonst sind nach
        # zwei Fehlversuchen nur noch 0 von 2 echten Replans moeglich).
        try:
            from backend.trajectory_budget import refund_replan
            refund_replan(tid, run_id=run_id, db_path=db_path)
        except Exception as _refund_exc:
            logger.error("[WorkflowDAG] Replan-Refund fehlgeschlagen für %s: %s", run_id, _refund_exc)
            _recovery_audit("replan_refund_failed", {
                "run_id": run_id, "trajectory_id": tid,
                "detail": f"{type(_refund_exc).__name__}: {_refund_exc}"[:500],
            })
        return {"allowed": False, "reason": "invalid_plan",
                "errors": validation["errors"], "trajectory_id": tid}
    with _connect(db_path, tenant_id=tenant_id) as conn:
        conn.execute(
            "UPDATE workflow_runs SET dag_json = ?, updated_at = ? "
            "WHERE tenant_id = ? AND run_id = ?",
            (json.dumps(candidate, ensure_ascii=False), time.time(),
             _ledger_tenant(), run_id),
        )
        conn.commit()
    return {"allowed": True, "replan_count": int(reservation["replan_count"]),
            "dag_def": candidate, "trajectory_id": tid}

ExecutorFn = Callable[[Dict[str, Any], Dict[str, Any]], Awaitable[Dict[str, Any]]]

TERMINAL_NODE_STATES = {"completed", "skipped_cached", "skipped_condition", "failed", "rejected"}
SUCCESS_NODE_STATES = {"completed", "skipped_cached"}
FAILURE_NODE_STATES = {"failed", "rejected"}

def compute_node_fingerprint(node: Dict[str, Any], upstream_outputs: Dict[str, Any]) -> str:
    # Transiente Laufzeit-Metadaten fuer stabilen Cache-Fingerprint ignorieren
    stable_node = {
        k: v for k, v in (node or {}).items()
        if k not in ("kanban_task_id", "_edge_inputs")
    }
    payload = json.dumps({"node": stable_node, "upstream": upstream_outputs}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _extract_edge_map(dag_def: Dict[str, Any]) -> Dict[str, List[Dict[str, Any]]]:
    """Ordnet jedem Ziel-Knoten seine eingehenden Kanten zu."""
    incoming: Dict[str, List[Dict[str, Any]]] = {}
    for edge in (dag_def.get("edges") or []):
        if not isinstance(edge, dict):
            continue
        src = str(edge.get("from") or edge.get("source") or "").strip()
        dst = str(edge.get("to") or edge.get("target") or "").strip()
        if not src or not dst:
            continue
        incoming.setdefault(dst, []).append({
            "from": src,
            "to": dst,
            "condition": str(edge.get("condition") or "always").strip().lower(),
            "data_mode": str(edge.get("data_mode") or "full").strip().lower(),
            "label": str(edge.get("label") or "").strip(),
        })
    return incoming


def _all_dependencies_for_node(node: Dict[str, Any], incoming_edges: List[Dict[str, Any]]) -> List[str]:
    deps: List[str] = []
    for d in (node.get("depends_on") or []):
        ds = str(d).strip()
        if ds and ds not in deps:
            deps.append(ds)
    for e in incoming_edges:
        src = e["from"]
        if src and src not in deps:
            deps.append(src)
    return deps


def _edge_condition_matches(condition: str, parent_status: str) -> bool:
    cond = (condition or "always").strip().lower()
    if cond in ("on_failure", "failed", "error"):
        return parent_status in FAILURE_NODE_STATES
    if cond in ("on_success", "success"):
        return parent_status in SUCCESS_NODE_STATES
    # Default "always": bereit sobald der Upstream IRGENDEINEN Terminal-Status
    # erreicht hat (completed, skipped_cached, failed, rejected, skipped_condition)
    return parent_status in TERMINAL_NODE_STATES


def _raw_output_status(raw_out: Any) -> str:
    """F-045: Status aus einem Nicht-Dict-Raw-Output ableiten (fail-closed).

    ``None`` und leere/whitespace Strings sind keine Erfolgsergebnisse: ein
    Executor, der nichts liefert, darf nicht still zu ``success`` werden.
    """
    if raw_out is None:
        return "error"
    if isinstance(raw_out, str) and not raw_out.strip():
        return "error"
    return "success"


def _shape_upstream_output(raw_out: Any, data_mode: str) -> Any:
    mode = (data_mode or "full").strip().lower()
    if mode == "none":
        if isinstance(raw_out, dict):
            return {"status": raw_out.get("status", "success")}
        return {"status": _raw_output_status(raw_out)}
    if mode == "artifact_only":
        if isinstance(raw_out, dict):
            return {
                "status": raw_out.get("status", "success"),
                "artifacts": raw_out.get("artifacts") or raw_out.get("files") or [],
                "obsidian_path": raw_out.get("obsidian_path") or "",
            }
        return {"status": _raw_output_status(raw_out), "artifacts": []}
    if mode == "summary":
        if isinstance(raw_out, dict):
            txt = str(raw_out.get("content") or raw_out.get("result") or json.dumps(raw_out, ensure_ascii=False))
            return {
                "status": raw_out.get("status", "success"),
                "summary": txt[:1200],
            }
        return {
            "status": _raw_output_status(raw_out),
            "summary": str(raw_out or "")[:1200],
        }
    return raw_out

