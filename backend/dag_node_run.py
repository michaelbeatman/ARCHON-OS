"""Einen einzelnen DAG-Knoten ausfuehren: Budget, Gate, Map, Fan-out, Trace."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import time
from typing import Any, Dict, List, Optional

from backend.dag_observability import _otel_root_span_id, _otel_span
from backend.dag_persistence import SUCCESS_NODE_STATES
from backend.dag_run_state import _DagNodeCall, _DagRun
from backend.dag_validation import (
    _PRIVILEGED_NODE_TOOLS,
    _all_dependencies_for_node,
    _shape_upstream_output,
    gate_ancestors_for_node,
)
from backend.node_plugin_params import node_plugin_requires_hitl
from backend.runtime_hooks import resolve_hook

logger = logging.getLogger("archon.workflow_dag")



def _broadcast_node_state(run: _DagRun, nid: str, status: str, phase: str, **extra: Any) -> None:
    try:
        from archon.core.runtime import broadcast_event
        broadcast_event("workflow_node_state", {
            "run_id": run.rid, "workflow_id": run.wf_id, "node_id": nid, "status": status, **extra,
        })
    except Exception as _bexc:
        logger.debug("[WorkflowDAG] SSE %s-Event uebersprungen: %s", phase, _bexc)


def _reuse_cached_node(run: _DagRun, nid: str, fp: str) -> bool:
    """Übernimmt ein bereits fertiges Ergebnis mit gleichem Fingerprint."""
    prev = run.cached.get(nid)
    if prev and prev["fingerprint"] == fp and prev["status"] in ("completed", "skipped_cached"):
        run.outputs[nid] = json.loads(prev["output_json"] or "{}")
        run.statuses[nid] = "skipped_cached"
        return True
    return False


def _node_upstream(run: _DagRun, nid: str, node: Dict[str, Any]) -> Dict[str, Any]:
    inc_edges = run.edge_map.get(nid, [])
    edge_by_src = {e["from"]: e for e in inc_edges}
    return {
        d: _shape_upstream_output(run.outputs.get(d), (edge_by_src.get(d) or {}).get("data_mode", "full"))
        for d in _all_dependencies_for_node(node, inc_edges)
    }


def _build_node_call(
    run: _DagRun, nid: str, node: Dict[str, Any], upstream: Dict[str, Any],
    fp: str, remaining_cap: Optional[float],
) -> _DagNodeCall:
    """Löst Freigabepflicht und Ausführungskontext eines Nodes auf."""
    ntype = str(node.get("type") or "agent").lower()
    requires_gate = ntype == "gate" or bool(node.get("require_hitl")) or node_plugin_requires_hitl(ntype, node)
    requires_gate = requires_gate or resolve_hook("backend.workflow_node_plugins", "custom_node_plugin_requires_hitl")(ntype)
    # N02-F03: ein privilegiertes Tool braucht die Freigabe EINES
    # Gate-Vorfahren. Ein Gate bloss „irgendwo“ im Plan reicht nicht.
    tool_name = str(node.get("tool") or node.get("plugin_id") or "")
    _privileged = any(tool_name.lower().startswith(p) for p in _PRIVILEGED_NODE_TOOLS)
    _gate_ids = (
        gate_ancestors_for_node(run.dag_def, nid)
        if _privileged and not requires_gate else []
    )
    _gate_unapproved = bool(
        _privileged and not requires_gate
        and (not _gate_ids or not any(run.approvals.get(g) is True for g in _gate_ids))
    )
    node_ctx = {
        **node, "workflow_id": run.wf_id, "_dag_run_id": run.rid, "_dag_db_path": run.db_path,
        # D03/H2: Mandant an Node-Executoren durchreichen (inkl. Tool-
        # Checkpoints), damit auch Folge-Schreiber tenant-scoped arbeiten.
        "_dag_tenant_id": run.tenant_id,
        "_trajectory_id": run.trajectory_id, "_dag_max_budget_eur": run.dag_def.get("max_budget_eur"),
        # D02/M1: effektiver Node-Cap = restliches Run-Budget (fail-closed).
        "_dag_run_cap_remaining_eur": remaining_cap,
        "_root_ticket_id": run.root_ticket,
        # Einzige Quelle der Freigabe fuer Bausteine; ueberschreibt Werte aus der DAG-Definition.
        "hitl_approved": run.approvals.get(nid) is True,
        "passkey_verified": False,
    }
    return _DagNodeCall(
        nid=nid, node=node, ntype=ntype, upstream=upstream, fingerprint=fp,
        requires_gate=requires_gate,
        unapproved_gates=_gate_ids if _gate_unapproved else None,
        ctx=node_ctx,
    )


def _items_from_upstream(upstream: Dict[str, Any], items_key: str) -> List[Any]:
    """Erste Liste, die ein Vorgänger liefert (strukturiert oder als JSON-Text)."""
    for up_val in upstream.values():
        if isinstance(up_val, list):
            return up_val
        if not isinstance(up_val, dict):
            continue
        po = up_val.get("parsed_output")
        if isinstance(po, list):
            return po
        if isinstance(po, dict) and isinstance(po.get(items_key), list):
            return po[items_key]
        for key in ("items", "results"):
            if isinstance(up_val.get(key), list):
                return up_val[key]
        raw_c = str(up_val.get("content") or up_val.get("result") or "").strip()
        if raw_c.startswith("[") and raw_c.endswith("]"):
            try:
                loaded = json.loads(raw_c)
                if isinstance(loaded, list):
                    return loaded
            except Exception:
                pass
    return []


def _idempotency_db_scope(db_path: Optional[str]) -> str:
    """Verhindert Ledger-Kollisionen zwischen isolierten Test-/Mandanten-DBs."""
    return hashlib.sha256(os.path.abspath(db_path).encode("utf-8")).hexdigest()[:10] if db_path else "default"


async def _trace_node(run: _DagRun, call: _DagNodeCall, out: Any, st: str, node_started: float) -> None:
    """D16/MED: HITL-Gates sind eigene Span-Typen, keine agent-Spans.

    Ohne diese Unterscheidung fehlten Gate-Schritte in Replay-Fixtures und
    kausale Fehlerketten (wartet/abgelehnt/freigegeben) waren im OTel-Baum
    nicht erkennbar.
    """
    rid, nid, node, ntype, trace_id = run.rid, call.nid, call.node, call.ntype, str(run.trace_id)
    _is_gate = call.requires_gate or ntype == "quality_gate"
    await _otel_span(
        trace_id,
        # D16/H4: explizite Parent-Kante — die to_thread-Kopie des
        # Trace-Starts laesst current_span_id() im Runner leer.
        parent_span_id=_otel_root_span_id(trace_id) or None,
        name=f"dag.node.{nid}",
        span_type="gate" if _is_gate else "agent",
        agent_id=str(node.get("agent_id") or "workflow_engine"),
        model=str(node.get("model") or ""),
        output_data=out if isinstance(out, dict) else {"result": out},
        status="OK" if st in SUCCESS_NODE_STATES else "ERROR",
        cost_usd=float(out.get("cost_usd") or 0.0) if isinstance(out, dict) else 0.0,
        duration_ms=round((time.perf_counter() - node_started) * 1000.0, 2),
        attributes={
            "run_id": rid, "node_id": nid, "node_type": ntype, "status": st,
            "gate.required": bool(_is_gate),
            "gate.decision": str(
                out.get("status") if isinstance(out, dict) else st
            ),
        },
    )
