# -*- coding: utf-8 -*-
"""Kleines Hilfsmodul fuer Workflow-Gate-Pruefungen, aktive Laeufe und Gate-Kontext.

Bewusst eigenstaendig gehalten (Teil D.4: neue Logik in kleinen Modulen ohne
Rueckimporte in Router).
"""
from __future__ import annotations

import os
import sqlite3
from typing import List, Optional, Set, Tuple


def _candidate_workflow_db_paths(extra_db_path: Optional[str] = None) -> List[str]:
    """Liefert deduplizierte Pfade moeglicher Workflow-Datenbanken (ops.db / kanban.db)."""
    candidates: List[str] = []
    if extra_db_path:
        candidates.append(extra_db_path)
        sibling_ops = os.path.join(os.path.dirname(os.path.abspath(extra_db_path)), "ops.db")
        candidates.append(sibling_ops)
    try:
        from backend import dag_persistence as _dp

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
        from backend.dag_persistence import DEFAULT_DB_PATH

        if DEFAULT_DB_PATH:
            candidates.append(str(DEFAULT_DB_PATH))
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
    return sqlite3.connect(uri, uri=True, timeout=3.0)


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
        from backend import dag_persistence as _dp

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
