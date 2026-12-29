"""Aenderungswunsch an einem Haltepunkt: neue Fassung statt nur Ja oder Nein.

Der Wunsch landet im Auftrag des Schritts, dessen Ergebnis gerade geprueft wird.
Sein altes Ergebnis und der Haltepunkt werden zurueckgesetzt; beim Fortsetzen
laeuft genau dieser Schritt neu und der Haltepunkt legt eine neue Freigabe an.
Alles andere im Lauf bleibt, wie es ist.
"""
from __future__ import annotations

import json
import logging
import time
from typing import Any, Dict, List, Optional, Set

logger = logging.getLogger("archon.gate_change")

MAX_WISH_CHARS = 1000
_MAX_PREVIOUS_CHARS = 8000
_AGENT_TYPES = {"agent", "research"}


class GateChangeError(ValueError):
    """Der Wunsch laesst sich an diesem Haltepunkt nicht umsetzen (Text fuer Menschen)."""


def _dependencies(dag: Dict[str, Any]) -> Dict[str, Set[str]]:
    deps = {
        str(n["id"]): {str(d) for d in (n.get("depends_on") or [])}
        for n in dag.get("nodes") or [] if isinstance(n, dict) and n.get("id")
    }
    for edge in dag.get("edges") or []:
        if isinstance(edge, dict) and str(edge.get("to") or "") in deps and edge.get("from"):
            deps[str(edge["to"])].add(str(edge["from"]))
    return deps


def _reachable(start: Set[str], links: Dict[str, Set[str]]) -> Set[str]:
    seen: Set[str] = set()
    todo = list(start)
    while todo:
        nid = todo.pop()
        if nid not in seen:
            seen.add(nid)
            todo.extend(links.get(nid, ()))
    return seen


def nodes_to_change(dag: Dict[str, Any], gate_id: str) -> tuple[List[str], bool]:
    """Schritte, die den Wunsch bekommen, und ob sie dafuer neu laufen muessen.

    Regelfall: der letzte Agenten-Schritt vor dem Haltepunkt. Ein Plan-Haltepunkt
    steht ganz am Anfang; dort gilt der Wunsch fuer alle Agenten-Schritte, die noch kommen.
    """
    deps = _dependencies(dag)
    agents = {
        str(n.get("id")) for n in dag.get("nodes") or []
        if isinstance(n, dict) and str(n.get("type") or "agent").lower() in _AGENT_TYPES
    }
    ancestors = _reachable(deps.get(gate_id, set()), deps)
    gates = {
        str(n.get("id")) for n in dag.get("nodes") or []
        if isinstance(n, dict) and str(n.get("type") or "").lower() == "gate"
    }
    # Was an einem frueheren Haltepunkt schon freigegeben ist, wird nicht mehr veraendert.
    approved = _reachable({d for g in gates & ancestors for d in deps[g]}, deps)
    before = (deps.get(gate_id, set()) & agents) - approved
    older = {a for nid in before for a in _reachable(deps.get(nid, set()), deps)}
    if before:
        return sorted(before - older), True
    if deps.get(gate_id):
        return [], False
    return sorted(a for a in agents if gate_id in _reachable(deps[a], deps)), False


def _new_prompt(node: Dict[str, Any], wishes: List[str], previous: str) -> str:
    base = str(node.get("prompt_original") or node.get("prompt") or "")
    lines = [base, "", "Änderungswünsche des Menschen, der Reihe nach, unbedingt umsetzen:"]
    lines += [f"{nr}. {wish}" for nr, wish in enumerate(wishes, start=1)]
    if previous:
        lines += [
            "", "Deine vorige Fassung steht unten. Ändere nur, was die Wünsche verlangen, "
            "und liefere das ganze Ergebnis im selben Format noch einmal.", "", previous,
        ]
    return "\n".join(lines)


def _previous_text(raw: Any) -> str:
    try:
        out = json.loads(raw or "{}")
    except (TypeError, ValueError):
        return ""
    return str(out.get("content") or "")[:_MAX_PREVIOUS_CHARS] if isinstance(out, dict) else ""


def clean_wish(wish: Any) -> str:
    # Doppelte Klammern sind Platzhalter der Vorlagen und haben im Wunsch nichts verloren.
    text = " ".join(str(wish or "").replace("{{", "(").replace("}}", ")").split())
    if not text:
        raise GateChangeError("Bitte schreibe, was geändert werden soll.")
    return text[:MAX_WISH_CHARS]


def _load_dag(conn: Any, tenant: str, run_id: str) -> Dict[str, Any]:
    row = conn.execute(
        "SELECT dag_json FROM workflow_runs WHERE tenant_id = ? AND run_id = ?", (tenant, run_id)
    ).fetchone()
    try:
        dag = json.loads(row["dag_json"] or "{}") if row else {}
    except ValueError:
        dag = {}
    if not isinstance(dag, dict) or not dag.get("nodes"):
        raise GateChangeError("Der Ablauf zu dieser Freigabe ist nicht mehr lesbar.")
    return dag


def ensure_changeable(run_id: str, gate_id: str, db_path: Optional[str] = None) -> None:
    """Prueft vor der Entscheidung, ob der Haltepunkt einen Wunsch annehmen kann."""
    from backend.dag_persistence import _connect, _ledger_tenant
    from backend.workflow_gate_context import check_workflow_gate_waiting

    waiting, reason = check_workflow_gate_waiting(run_id, gate_id, db_path)
    if not waiting:
        raise GateChangeError(reason)
    with _connect(db_path) as conn:
        dag = _load_dag(conn, _ledger_tenant(), run_id)
    if not nodes_to_change(dag, gate_id)[0]:
        raise GateChangeError("Vor diesem Haltepunkt arbeitet kein Agent, der etwas ändern könnte.")


def apply_change(run_id: str, gate_id: str, wish: str, db_path: Optional[str] = None) -> List[str]:
    """Schreibt den Wunsch in den Lauf und setzt die betroffenen Schritte zurueck."""
    from backend.dag_persistence import _connect, _ledger_tenant

    wish = clean_wish(wish)
    with _connect(db_path) as conn:
        tenant = _ledger_tenant()
        dag = _load_dag(conn, tenant, run_id)
        targets, rerun = nodes_to_change(dag, gate_id)
        if not targets:
            raise GateChangeError("Vor diesem Haltepunkt arbeitet kein Agent, der etwas ändern könnte.")
        outputs = {
            r["node_id"]: r["output_json"] for r in conn.execute(
                "SELECT node_id, output_json FROM workflow_node_states WHERE tenant_id = ? AND run_id = ?",
                (tenant, run_id),
            ).fetchall()
        }
        for node in dag["nodes"]:
            if str(node.get("id")) not in targets:
                continue
            wishes = [*(node.get("change_requests") or []), wish]
            prompt = _new_prompt(node, wishes, _previous_text(outputs.get(node["id"])) if rerun else "")
            node["prompt_original"] = node.get("prompt_original") or node.get("prompt") or ""
            node["change_requests"] = wishes
            node["prompt"] = prompt
        dag["inputs"] = [*(dag.get("inputs") or []), {"label": "Dein Änderungswunsch", "value": wish}]
        reset = [gate_id, *(targets if rerun else [])]
        conn.executemany(
            "DELETE FROM workflow_node_states WHERE tenant_id = ? AND run_id = ? AND node_id = ?",
            [(tenant, run_id, nid) for nid in reset],
        )
        conn.execute(
            "UPDATE workflow_runs SET dag_json = ?, updated_at = ? WHERE tenant_id = ? AND run_id = ?",
            (json.dumps(dag, ensure_ascii=False), time.time(), tenant, run_id),
        )
        conn.commit()
    if rerun:
        _forget_upload_draft(run_id)
    logger.info("[GateChange] Lauf '%s': Wunsch an %s, Haltepunkt %s neu.", run_id, targets, gate_id)
    return targets


def _forget_upload_draft(run_id: str) -> None:
    """Gespeicherter Videotitel und -text weichen der neuen Fassung; der Schalter bleibt."""
    from backend import for_you, short_video_upload

    session = for_you._read_session(run_id)
    if session:
        short_video_upload.forget_texts(session)
