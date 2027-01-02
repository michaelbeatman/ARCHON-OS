# -*- coding: utf-8 -*-
"""Kleines Hilfsmodul fuer Workflow-Gate-Pruefungen, aktive Laeufe und Gate-Kontext.

Bewusst eigenstaendig gehalten (Teil D.4: neue Logik in kleinen Modulen ohne
Rueckimporte in Router).
"""
from __future__ import annotations

import importlib
import json
import os
import sqlite3
from typing import Any, Dict, List, Optional, Set, Tuple

from backend.runtime_hooks import resolve_hook


def _dag_persistence_mod() -> Any:
    """Lazy-Import ohne statische Kante workflow_gate_context -> dag_persistence."""
    return importlib.import_module("backend.dag_persistence")


def _candidate_workflow_db_paths(extra_db_path: Optional[str] = None) -> List[str]:
    """Liefert deduplizierte Pfade moeglicher Workflow-Datenbanken (ops.db / kanban.db)."""
    candidates: List[str] = []
    if extra_db_path:
        candidates.append(extra_db_path)
        sibling_ops = os.path.join(os.path.dirname(os.path.abspath(extra_db_path)), "ops.db")
        candidates.append(sibling_ops)
    try:
        _dp = _dag_persistence_mod()

        if getattr(_dp, "DEFAULT_DB_PATH", None) != getattr(_dp, "_INITIAL_DEFAULT_DB_PATH", None):
            candidates.append(str(_dp.DEFAULT_DB_PATH))
        if hasattr(_dp, "_resolve_db_path"):
            resolved_dp = _dp._resolve_db_path(extra_db_path)
            if resolved_dp:
                candidates.append(str(resolved_dp))
    except Exception:
        pass
    try:
        from backend.db_paths import resolve_db

        resolved = resolve_db("ops.db")
        if resolved:
            candidates.append(str(resolved))
    except Exception:
        pass
    try:
        _dp_default = getattr(_dag_persistence_mod(), "DEFAULT_DB_PATH", None)
        if _dp_default:
            candidates.append(str(_dp_default))
    except Exception:
        pass

    seen: Set[str] = set()
    existing: List[str] = []
    for p in candidates:
        if not p:
            continue
        ap = os.path.abspath(p)
        if ap not in seen and os.path.isfile(ap):
            seen.add(ap)
            existing.append(ap)
    return existing


def _open_ro_sqlite(db_file: str) -> sqlite3.Connection:
    """Oeffnet eine SQLite-Datei plattformsicher im Read-Only-Modus (inkl. Windows-Pfade)."""
    from pathlib import Path

    uri = Path(os.path.abspath(db_file)).as_uri() + "?mode=ro"
    return sqlite3.connect(uri, uri=True, timeout=5.0)


def active_workflow_run_ids(kanban_db_path: Optional[str] = None) -> Set[str]:
    """Ermittelt alle run_ids, die laut Workflow-Speicher laufen oder pausieren."""
    active: Set[str] = set()
    for db_file in _candidate_workflow_db_paths(kanban_db_path):
        conn = None
        try:
            conn = _open_ro_sqlite(db_file)
            has_tbl = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='workflow_runs'"
            ).fetchone()
            if not has_tbl:
                continue
            rows = conn.execute(
                "SELECT run_id FROM workflow_runs WHERE LOWER(COALESCE(status, '')) IN ('running', 'paused')"
            ).fetchall()
            for row in rows:
                rid = str(row[0] or "").strip()
                if rid:
                    active.add(rid)
        except Exception:
            continue
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
    return active


def check_workflow_gate_waiting(
    run_id: str,
    node_id: str,
    db_path: Optional[str] = None,
) -> Tuple[bool, str]:
    """Prueft, ob `run_id` tatsaechlich pausiert ist und am Knoten `node_id` wartet."""
    rid = str(run_id or "").strip()
    nid = str(node_id or "").strip()
    if not rid or not nid:
        return False, "Ungueltige Workflow-Referenz (run_id oder node_id fehlt)."

    try:
        _dp = _dag_persistence_mod()

        tenant_id = _dp._dag_tenant_id(None) if hasattr(_dp, "_dag_tenant_id") else _dp._ledger_tenant()
    except Exception:
        _dp = None
        tenant_id = "default"

    found_run_status: Optional[str] = None
    found_node_status: Optional[str] = None
    # Primaer ueber denselben Pfad wie dag_persistence._connect() pruefen
    if _dp is not None:
        try:
            with _dp._connect(db_path) as conn:
                tid = _dp._ledger_tenant()
                rrow = conn.execute(
                    "SELECT status FROM workflow_runs WHERE tenant_id = ? AND run_id = ? LIMIT 1",
                    (tid, rid),
                ).fetchone()
                if rrow is not None:
                    found_run_status = str(rrow["status"] or "").strip().lower()
                    nrow = conn.execute(
                        "SELECT status FROM workflow_node_states WHERE tenant_id = ? AND run_id = ? AND node_id = ? LIMIT 1",
                        (tid, rid, nid),
                    ).fetchone()
                    found_node_status = str(nrow["status"] or "").strip().lower() if nrow is not None else None
        except Exception:
            pass

    if found_run_status is None:
        for db_file in _candidate_workflow_db_paths(db_path):
            conn = None
            try:
                conn = _open_ro_sqlite(db_file)
                conn.row_factory = sqlite3.Row
                has_tbl = conn.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='workflow_runs'"
                ).fetchone()
                if not has_tbl:
                    continue
                rrow = conn.execute(
                    "SELECT status FROM workflow_runs WHERE tenant_id = ? AND run_id = ? LIMIT 1",
                    (tenant_id, rid),
                ).fetchone()
                if rrow is None:
                    continue
                found_run_status = str(rrow["status"] or "").strip().lower()
                nrow = conn.execute(
                    "SELECT status FROM workflow_node_states WHERE tenant_id = ? AND run_id = ? AND node_id = ? LIMIT 1",
                    (tenant_id, rid, nid),
                ).fetchone()
                found_node_status = str(nrow["status"] or "").strip().lower() if nrow is not None else None
                break
            except Exception:
                continue
            finally:
                if conn is not None:
                    try:
                        conn.close()
                    except Exception:
                        pass

    if found_run_status is None:
        return False, f"Workflow-Lauf '{rid}' wurde im Workflow-Speicher nicht gefunden."
    if found_run_status == "running" and found_node_status == "awaiting_gate":
        return (
            False,
            f"Workflow-Lauf '{rid}' speichert den Haltepunkt gerade noch. Bitte in ein paar Sekunden erneut freigeben.",
        )
    if found_run_status != "paused":
        return (
            False,
            f"Workflow-Lauf '{rid}' wartet nicht auf Freigabe (aktueller Status: {found_run_status}).",
        )
    if found_node_status != "awaiting_gate":
        return (
            False,
            f"Haltepunkt '{nid}' in Lauf '{rid}' wartet nicht auf Freigabe (Knotenstatus: {found_node_status or 'unbekannt'}).",
        )
    return True, ""


def is_price_gate(ref_id: str) -> bool:
    """Ob an diesem Haltepunkt eine Preisabweichung freigegeben wird."""
    return any(f.get("label") == "Preisvergleich" for f in load_workflow_gate_context(ref_id)["facts"])


def _add_custom_block(base: Dict[str, Any], dag: Dict[str, Any], upstream: Dict[str, Any]) -> None:
    """Eigener Baustein: Ziel und Werte, damit die Freigabe zeigt, was gleich passiert."""
    node = next((n for n in dag.get("nodes") or [] if isinstance(n, dict) and str(n.get("id")) == base["node_id"]), None)
    ntype = str((node or {}).get("type") or "")
    if node and resolve_hook("backend.workflow_node_plugins", "custom_node_plugin_requires_hitl")(ntype):
        base["custom_block"] = resolve_hook("backend.workflow_node_plugins", "describe_custom_node_plugin_run")(node, upstream)


def _add_harness_order(base: Dict[str, Any], dag: Dict[str, Any], upstream: Dict[str, Any]) -> None:
    """Startet der Schritt ein Agenten-Programm, steht hier vollstaendig, was freigegeben wird."""
    from backend.node_plugin_params import harness_order, order_facts

    node = next((n for n in dag.get("nodes") or [] if isinstance(n, dict) and str(n.get("id") or "") == base["node_id"]), {})
    order = harness_order(node, upstream) if str(node.get("type") or "").startswith("aex:") else None
    if order is None:
        return
    own = order_facts(order)
    labels = {f["label"] for f in own}
    base["facts"] = own + [f for f in base["facts"] if f.get("label") not in labels]
    base["order"] = {**order, "title": str(node.get("title") or order["program"])}


def load_workflow_gate_context(
    ref_id: str,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Laedt die vollstaendigen Ergebnisse direkter Vorgaenger eines HITL-Gates.

    Nutzt denselben Mandanten-Kontext wie der Workflow-Speicher. Fehlt ein
    Vorgaengerergebnis, wird es explizit unter `missing_upstream` und
    `missing_notice` ausgewiesen.
    """
    rid, _, nid = str(ref_id or "").partition(":")
    rid = rid.strip()
    nid = nid.strip()
    base: Dict[str, Any] = {
        "run_id": rid,
        "node_id": nid,
        "workflow_id": "",
        "workflow_title": "",
        "run_status": "",
        "node_status": "",
        "depends_on": [],
        "upstream": {},
        "missing_upstream": [],
        "missing_notice": "",
        "warnings": [],
        "facts": [],
    }
    if not rid or not nid:
        base["missing_notice"] = "Ungueltige Gate-Referenz (run_id:node_id fehlt)."
        return base

    try:
        _dp = _dag_persistence_mod()

        tenant_id = _dp._dag_tenant_id(None) if hasattr(_dp, "_dag_tenant_id") else _dp._ledger_tenant()
    except Exception:
        _dp = None
        tenant_id = "default"

    run_row: Optional[Dict[str, Any]] = None
    node_rows: Dict[str, Dict[str, Any]] = {}

    def _read_from_conn(conn: sqlite3.Connection, tid: str) -> bool:
        nonlocal run_row
        rrow = conn.execute(
            "SELECT workflow_id, status, dag_json FROM workflow_runs "
            "WHERE tenant_id = ? AND run_id = ? LIMIT 1",
            (tid, rid),
        ).fetchone()
        if rrow is None:
            return False
        run_row = dict(rrow)
        for nr in conn.execute(
            "SELECT node_id, status, output_json, updated_at FROM workflow_node_states "
            "WHERE tenant_id = ? AND run_id = ?",
            (tid, rid),
        ).fetchall():
            node_rows[str(nr["node_id"])] = dict(nr)
        return True

    found = False
    if _dp is not None:
        try:
            with _dp._connect(db_path) as conn:
                found = _read_from_conn(conn, _dp._ledger_tenant())
        except Exception:
            found = False

    if not found:
        for db_file in _candidate_workflow_db_paths(db_path):
            conn = None
            try:
                conn = _open_ro_sqlite(db_file)
                conn.row_factory = sqlite3.Row
                has_tbl = conn.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='workflow_runs'"
                ).fetchone()
                if not has_tbl:
                    continue
                if _read_from_conn(conn, tenant_id):
                    found = True
                    break
            except Exception:
                continue
            finally:
                if conn is not None:
                    try:
                        conn.close()
                    except Exception:
                        pass

    if not found or run_row is None:
        base["missing_notice"] = f"Workflow-Lauf '{rid}' wurde im Workflow-Speicher nicht gefunden."
        return base

    base["workflow_id"] = str(run_row.get("workflow_id") or "")
    base["run_status"] = str(run_row.get("status") or "")
    if nid in node_rows:
        base["node_status"] = str(node_rows[nid].get("status") or "")

    dag: Dict[str, Any] = {}
    try:
        parsed_dag = json.loads(run_row.get("dag_json") or "{}")
        if isinstance(parsed_dag, dict):
            dag = parsed_dag
    except Exception:
        dag = {}

    base["facts"] = [f for f in (dag.get("inputs") or []) if isinstance(f, dict) and f.get("value")]
    if dag.get("max_budget_eur"):
        cap = f"{float(dag['max_budget_eur']):.2f}".replace(".", ",")
        base["facts"].append({"label": "Kostengrenze", "value": f"{cap} EUR"})
    base["workflow_title"] = str(dag.get("title") or base["workflow_id"])
    # Ein Preisvergleich haelt nur bei Bedarf an. Seine Zahlen gehoeren zu dem, was freigegeben wird.
    try:
        verdict = json.loads((node_rows.get(nid) or {}).get("output_json") or "{}").get("price_check")
    except (ValueError, AttributeError):
        verdict = None
    if isinstance(verdict, dict):
        base["facts"].append({"label": "Preisvergleich", "value": str(verdict.get("text") or "")})
        warnings_own = [str(verdict.get("text") or "")]
    else:
        warnings_own = []
    deps: List[str] = []
    for node_def in (dag.get("nodes") or []):
        if isinstance(node_def, dict) and str(node_def.get("id") or "") == nid:
            deps = [str(d).strip() for d in (node_def.get("depends_on") or []) if str(d).strip()]
            break
    for edge in (dag.get("edges") or []):
        if isinstance(edge, dict) and str(edge.get("to") or "") == nid:
            src = str(edge.get("from") or "").strip()
            if src and src not in deps:
                deps.append(src)

    base["depends_on"] = deps
    upstream_out: Dict[str, Any] = {}
    missing: List[str] = []
    warnings: List[str] = warnings_own

    for dep_id in deps:
        nrow = node_rows.get(dep_id)
        if not nrow or not nrow.get("output_json"):
            missing.append(dep_id)
            continue
        try:
            parsed_out = json.loads(nrow["output_json"])
        except Exception:
            parsed_out = {"content": str(nrow["output_json"])}
        if isinstance(parsed_out, dict):
            upstream_out[dep_id] = parsed_out
            for w in (parsed_out.get("warnings") or []):
                ws = str(w or "").strip()
                if ws and ws not in warnings:
                    warnings.append(ws)
            # Falls ein Research-Schritt < 2 Domains hat und noch keine Warnung enthielt
            if dep_id == "kv_research" or isinstance(parsed_out.get("sources"), list):
                srcs = parsed_out.get("sources") or []
                doms = {
                    str(s.get("domain") or "").strip().lower()
                    for s in srcs
                    if isinstance(s, dict) and str(s.get("domain") or "").strip() and not s.get("ai_generated")
                }
                if srcs and len(doms) < 2:
                    msg = "Hinweis: Alle Quellen stammen von weniger als zwei unabhaengigen Domains."
                    if msg not in warnings:
                        warnings.append(msg)
        else:
            upstream_out[dep_id] = {"content": str(parsed_out)}

    _add_harness_order(base, dag, upstream_out)
    _add_custom_block(base, dag, upstream_out)
    base["upstream"] = upstream_out
    base["missing_upstream"] = missing
    if missing:
        base["missing_notice"] = (
            f"Ergebnis fuer Vorgaenger-Schritt(e) fehlt im Workflow-Speicher: {', '.join(missing)}."
        )
    base["warnings"] = warnings
    return base
