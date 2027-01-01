"""Arbeitspaket 2b: End-to-End-Test fuer den Freigabeweg und Kanban-Karten.

Prueft OHNE Monkeypatch auf ``_decision_self_api``:
1. Eingeschaltete Anmeldung + Service-Token ohne Schreibrecht (read_only).
2. Vorlage ``kurzvideo_pilot`` starten, alle 4 Haltepunkte ueber ``POST /api/decisions/decide``
   freigeben (jeder HTTP 200), Lauf ``completed``, jeder Arbeitsschritt genau 1x ausgefuehrt.
3. Zwei weitere vollstaendige Laeufe derselben Vorlage (kein ``TRAJECTORY_COMPLETED``).
4. Ein Lauf mit Ablehnung an ``kv_script_gate``: ``kv_package`` laeuft nicht, abgelehnte
   Freigabekarte ist ``blocked`` mit ``block_kind='hitl_rejected'``, DeadlockSupervisor
   reaktiviert sie nicht.
5. Direkter ``POST /api/operations/kanban/meta`` kann keine Entscheidung faelschen oder
   zuruecksetzen (HTTP 422).
6. ``kv_research``-Karte steht nach Abschluss auf ``done``, ``[Workflow]``-Sammelkarte
   steht nach Abschluss auf ``done`` und wird bei pausiertem Lauf vom Supervisor nicht
   zurueckgesetzt.
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import time
from collections import Counter
from types import SimpleNamespace

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient


def _shown_hash(client, task_id, headers=None):
    """Pruefwert aus der Kanban-Anzeige, wie ihn die Oberflaeche beim Freigeben mitschickt."""
    detail = client.get(f"/api/operations/kanban/tasks/{task_id}", headers=headers)
    assert detail.status_code == 200, detail.text
    shown = detail.json()["task"]["decision"]["content_hash"]
    board = client.get("/api/operations/kanban/tasks", headers=headers)
    assert board.status_code == 200, board.text
    cards = [t for bucket in board.json()["columns"].values() for t in bucket if t["id"] == task_id]
    assert [c["decision"]["content_hash"] for c in cards] == [shown]
    return shown

def _build_isolated_env(tmp_path, monkeypatch):
    """Isoliert alle DBs/Sidecars in tmp_path, laesst _decision_self_api aber UNVERAENDERT."""
    import archon.core.permissions as perm_mod
    import archon.routers._rbac as rbac_mod
    import archon.routers.decisions as dec_mod
    import backend.audit_log as audit_mod
    import backend.dag_execution as dexec
    import backend.dag_persistence as dp
    import backend.dag_resume as dres
    import backend.dag_run as dr
    import backend.durable_execution_kernel as dek
    import backend.flightlog_backtester as fb
    import backend.kanban_sidecar as ks_mod
    import backend.operations_api as ops_api
    import backend.operations_kanban_crud as ops_crud
    import backend.trajectory_budget as tb
    import backend.workflow_templates as wt_mod

    kanban_db = str(tmp_path / "kanban.db")
    meta_file = str(tmp_path / "kanban_meta.json")
    wf_db = str(tmp_path / "workflows.db")
    fl_db = str(tmp_path / "flightlog.db")
    tb_db = str(tmp_path / "trajectory.db")
    dk_db = str(tmp_path / "durable.db")
    audit_db = str(tmp_path / "audit.db")

    # Minimales Kanban-Schema in tmp_path anlegen
    with sqlite3.connect(kanban_db) as kconn:
        kconn.execute(
            """
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                title TEXT,
                body TEXT,
                assignee TEXT,
                status TEXT,
                priority INTEGER DEFAULT 0,
                created_by TEXT,
                created_at TEXT,
                started_at TEXT,
                completed_at TEXT,
                result TEXT,
                project_id TEXT,
                model_override TEXT,
                provider_override TEXT,
                block_kind TEXT
            )
            """
        )
        kconn.execute(
            """
            CREATE TABLE IF NOT EXISTS task_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id TEXT,
                kind TEXT,
                payload TEXT,
                created_at TEXT
            )
            """
        )
        kconn.execute(
            """
            CREATE TABLE IF NOT EXISTS task_links (
                parent_id TEXT,
                child_id TEXT,
                kind TEXT DEFAULT 'subtask',
                created_at TEXT,
                PRIMARY KEY (parent_id, child_id)
            )
            """
        )
        kconn.execute(
            """
            CREATE TABLE IF NOT EXISTS task_comments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id TEXT,
                author TEXT,
                body TEXT,
                created_at INTEGER
            )
            """
        )
        kconn.commit()

    # Sidecar + Kanban DB
    monkeypatch.setattr(ks_mod, "KANBAN_META_FILE", meta_file)
    monkeypatch.setattr(ops_api, "_get_active_kanban_db_path", lambda *a, **kw: kanban_db)
    monkeypatch.setattr(ops_api, "KANBAN_DB_PATH", kanban_db)

    # DAG / Flightlog / Trajectory / Durable Kernel / Audit
    monkeypatch.setattr(dp, "DEFAULT_DB_PATH", wf_db)
    monkeypatch.setattr(fb, "DEFAULT_DB_PATH", fl_db)
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db_path or tb_db)
    monkeypatch.setattr(dp, "_kernel_for_run", lambda db_path=None: dek.DurableExecutionKernel(db_path=dk_db))
    monkeypatch.setattr(dres, "_kernel_for_run", lambda db_path=None: dek.DurableExecutionKernel(db_path=dk_db))

    iso_audit = audit_mod.ChainedAuditLog(db_path=audit_db)
    monkeypatch.setattr(audit_mod, "chained_audit_log", iso_audit)

    # Echte Decision-Factory verdrahten (kein Mock auf _decision_self_api!)
    monkeypatch.setattr(perm_mod, "get_decision_factory", lambda: dec_mod.create_decision)

    # Telegram-Pings im Test neutralisieren (kein externer Netzverkehr)
    monkeypatch.setattr("archon.routers._decision_api._DECISION_SELF_API_TIMEOUT_S", 10.0)

    # Eingeschaltete Anmeldung + read_only Service-Token simulieren:
    # Nur gueltige Session-Header ("X-Test-User") duerfen admin-Routen aufrufen.
    def _auth_checker(request: Request):
        user = request.headers.get("x-test-user", "").strip()
        if user:
            return {"role": "admin", "username": user, "user": user}
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="Service-Token besitzt keinen Schreib-Scope (nur read_only).")

    # Hinweis (Teil D Isolation): rbac_mod._checker NICHT vor dem Laden von main.py
    # monkeypatchen (sonst setzt monkeypatch-Teardown _checker wieder auf None und
    # nachfolgende Tests wie test_audit_fixes_batch.py scheitern mit 503).
    # Die FastAPI-Routen werden unten isoliert ueber app.dependency_overrides geschuetzt.
    monkeypatch.setattr(rbac_mod, "require_session_actor", lambda req: _auth_checker(req)["username"])
    monkeypatch.setattr(ops_api, "require_admin_or_503", _auth_checker)
    monkeypatch.setattr(ops_api, "require_session_actor", lambda req: _auth_checker(req)["username"])
    monkeypatch.setattr("archon.routers._decision_api._require_admin", _auth_checker)
    # Passkey-Gate im lokalen Unit-Test nicht blockieren (kein YubiKey)
    monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof", lambda *a, **kw: ("", "", ""))

    # App-Provider mit minimalem read_only Service-Token (wird bei In-Process nicht fuer Kanban gebraucht)
    fake_main = SimpleNamespace(
        _get_service_token=lambda: "ro-service-token",
        broadcast_event=lambda *a, **kw: None,
        add_ticker=lambda *a, **kw: None,
    )
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: fake_main)
    monkeypatch.setattr(dec_mod, "get_provider", lambda name: fake_main) if hasattr(dec_mod, "get_provider") else None

    # Simulierter Executor fuer Agent- und Research-Knoten (zaehlt Aufrufe pro Run & Node)
    call_counts: Counter[tuple[str, str]] = Counter()

    async def _sim_research(node, upstream):
        rid = str(node.get("_run_id") or node.get("run_id") or "")
        nid = str(node.get("id") or "")
        call_counts[(rid, nid)] += 1
        return {
            "status": "success",
            "content": f"Kulinarische Recherche fuer {nid}",
            "cost_usd": 0.002,
            "input_tokens": 40,
            "output_tokens": 60,
        }

    async def _sim_agent(node, upstream, **kw):
        rid = str(node.get("_run_id") or node.get("run_id") or "")
        nid = str(node.get("id") or "")
        if str(node.get("type") or "").lower().startswith(("research", "aex:")):
            # Ueber echten default_agent_node_executor laufen lassen, damit Kanban-Sync mitgetestet wird!
            return await dexec.default_agent_node_executor(node, upstream)
        call_counts[(rid, nid)] += 1
        if node.get("kanban_task_id"):
            dexec._update_kanban_task_status(node.get("kanban_task_id"), "in_progress")
            dexec._update_kanban_task_status(node.get("kanban_task_id"), "done", result=f"Ausgabe {nid}")
        return {
            "status": "success",
            "content": f"Ausgabe fuer {nid}",
            "cost_usd": 0.003,
            "input_tokens": 50,
            "output_tokens": 80,
        }

    monkeypatch.setattr(dexec, "_execute_research_dag_node", _sim_research)
    monkeypatch.setattr(dr, "default_agent_node_executor", _sim_agent)

    # schedule_workflow_resume so binden, dass Resume auf dem laufenden Loop laeuft
    orig_resume = dres.resume_workflow_run

    def _sync_or_loop_resume(run_id, gate_approvals=None, **kw):
        loop = asyncio.get_running_loop()
        return loop.create_task(
            orig_resume(run_id, gate_approvals=gate_approvals, executor_fn=_sim_agent, db_path=wf_db)
        )

    monkeypatch.setattr("backend.workflow_dag_runner.schedule_workflow_resume", _sync_or_loop_resume)

    app = FastAPI()
    app.include_router(dec_mod.router)
    app.include_router(ops_api.router)
    for dep in list(ops_api.router.dependencies) + list(dec_mod.router.dependencies):
        if dep.dependency is not None:
            app.dependency_overrides[dep.dependency] = _auth_checker
    for route in list(dec_mod.router.routes) + list(ops_api.router.routes):
        for dep in getattr(route, "dependencies", None) or []:
            if dep.dependency is not None:
                app.dependency_overrides[dep.dependency] = _auth_checker

    return {
        "app": app,
        "kanban_db": kanban_db,
        "wf_db": wf_db,
        "call_counts": call_counts,
        "wt_mod": wt_mod,
        "dres": dres,
        "dr": dr,
        "sim_agent": _sim_agent,
    }


def _wait_for_gate(dres, run_id: str, node_id: str, wf_db: str, timeout: float = 8.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        run = dres.get_workflow_run(run_id, db_path=wf_db)
        if run:
            node = (run.get("nodes") or {}).get(node_id) or {}
            # Erst freigeben, wenn auch der Lauf selbst als pausiert gespeichert ist.
            if node.get("status") == "awaiting_gate" and run.get("status") == "paused":
                return run, str((node.get("output") or {}).get("decision_id") or "")
        time.sleep(0.05)
    raise AssertionError(f"Timeout waiting for gate {node_id} on {run_id}: {dres.get_workflow_run(run_id, db_path=wf_db)}")


def _wait_for_status(dres, run_id: str, wanted: set[str], wf_db: str, timeout: float = 8.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        run = dres.get_workflow_run(run_id, db_path=wf_db)
        if run and run.get("status") in wanted:
            return run
        time.sleep(0.05)
    raise AssertionError(f"Timeout waiting for status {wanted} on {run_id}: {dres.get_workflow_run(run_id, db_path=wf_db)}")


def _wait_for_card(kanban_db: str, task_id: str, wanted: str, timeout: float = 8.0) -> str:
    """Der Lauf gilt kurz vor seiner Sammelkarte als fertig, daher auf den Endstand warten."""
    deadline = time.time() + timeout
    while True:
        conn = sqlite3.connect(kanban_db)
        try:
            row = conn.execute("SELECT status FROM tasks WHERE id = ?", (task_id,)).fetchone()
        finally:
            conn.close()
        status = str(row[0]) if row else "fehlt"
        if status == wanted or time.time() >= deadline:
            return status
        time.sleep(0.05)


def test_p2b_full_decision_flow_three_runs_and_rejection_and_meta_guard(tmp_path, monkeypatch):
    """Gesamter Freigabeweg mit Auth + read_only Service-Token ohne Mock auf _decision_self_api."""
    from backend.deadlock_supervisor import DeadlockSupervisor

    env = _build_isolated_env(tmp_path, monkeypatch)
    wt_mod = env["wt_mod"]
    dres = env["dres"]
    wf_db = env["wf_db"]
    kanban_db = env["kanban_db"]
    call_counts = env["call_counts"]

    with TestClient(env["app"]) as client:
        auth_headers = {"X-Test-User": "admin"}

        # --- 3 vollstaendige Laeufe hintereinander ---
        run_ids = []
        for idx in range(3):
            res = wt_mod.launch_workflow_run(
                "kurzvideo_pilot",
                inputs={"topic": f"Wintergewuerze Teil {idx + 1}", "audience": "Geniesser"},
                execute=True,
            )
            run_id = res["run_id"]
            run_ids.append(run_id)
            task_by_node = {t["node_id"]: t["task_id"] for t in res["created_tasks"]}

            for gate_id in ("kv_plan_gate", "kv_script_gate", "kv_material_gate", "kv_final_gate"):
                run, dec_id = _wait_for_gate(dres, run_id, gate_id, wf_db)
                assert dec_id, f"Leere decision_id fuer {gate_id} im Lauf {run_id}: {run['nodes'][gate_id]}"

                # Direkter POST auf /api/operations/kanban/meta darf Entscheidung nicht faelschen/zuruecksetzen
                if idx == 0 and gate_id == "kv_plan_gate":
                    forge_resp = client.post(
                        "/api/operations/kanban/meta",
                        json={"kind": "task", "task_id": dec_id, "decision": {"status": "freigegeben"}},
                        headers=auth_headers,
                    )
                    assert forge_resp.status_code == 422, forge_resp.text

                    reset_resp = client.post(
                        "/api/operations/kanban/meta",
                        json={"kind": "task", "task_id": dec_id, "decision": {"status": "offen"}},
                        headers=auth_headers,
                    )
                    assert reset_resp.status_code == 422, reset_resp.text

                # Supervisor darf waehrend pausiertem Lauf weder Gate- noch [Workflow]-Karte zuruecksetzen
                if idx == 0 and gate_id == "kv_script_gate":
                    conn = sqlite3.connect(kanban_db)
                    conn.execute("UPDATE tasks SET created_at = ?", (time.time() - 3600,))
                    conn.commit()
                    conn.close()
                    sup = DeadlockSupervisor(db_path=kanban_db)
                    sup_res = sup.detect_and_resolve_deadlocks(stagnation_threshold_seconds=120)
                    assert sup_res["resolved_count"] == 0, sup_res

                resp = client.post(
                    "/api/decisions/decide",
                    json={"task_id": dec_id, "decision": "approve", "content_hash": _shown_hash(client, dec_id, auth_headers)},
                    headers=auth_headers,
                )
                assert resp.status_code == 200, f"Freigabe {gate_id} fehlgeschlagen ({resp.status_code}): {resp.text}"

            final_run = _wait_for_status(dres, run_id, {"completed"}, wf_db)
            assert final_run["status"] == "completed", final_run

            # Kanban-Karten pruefen: kv_research == done und [Workflow]-Sammelkarte == done
            conn = sqlite3.connect(kanban_db)
            conn.row_factory = sqlite3.Row
            research_row = conn.execute("SELECT status FROM tasks WHERE id = ?", (task_by_node["kv_research"],)).fetchone()
            conn.close()
            assert research_row["status"] == "done", f"kv_research blieb auf {research_row['status']}"
            parent_status = _wait_for_card(kanban_db, run_id, "done")
            assert parent_status == "done", f"[Workflow]-Sammelkarte blieb auf {parent_status}"

        # Jeder Arbeitsschritt ueber alle 3 Laeufe genau 1x pro Lauf (also 3x gesamt)
        total_by_node = Counter()
        for (_rid, nid), cnt in call_counts.items():
            total_by_node[nid] += cnt
        assert total_by_node["kv_research"] == 3, total_by_node
        assert total_by_node["kv_script"] == 3, total_by_node
        assert total_by_node["kv_package"] == 3, total_by_node

        # --- 4. Lauf mit Ablehnung an kv_script_gate ---
        res_rej = wt_mod.launch_workflow_run(
            "kurzvideo_pilot",
            inputs={"topic": "Abgelehnter Winter-Clip", "audience": "Geniesser"},
            execute=True,
        )
        rej_run_id = res_rej["run_id"]
        _, dec1 = _wait_for_gate(dres, rej_run_id, "kv_plan_gate", wf_db)
        assert client.post("/api/decisions/decide", json={"task_id": dec1, "decision": "approve", "content_hash": _shown_hash(client, dec1, auth_headers)}, headers=auth_headers).status_code == 200

        _, dec2 = _wait_for_gate(dres, rej_run_id, "kv_script_gate", wf_db)
        rej_resp = client.post("/api/decisions/decide", json={"task_id": dec2, "decision": "reject"}, headers=auth_headers)
        assert rej_resp.status_code == 200, rej_resp.text

        rej_final = _wait_for_status(dres, rej_run_id, {"failed", "blocked", "completed"}, wf_db)
        assert rej_final["status"] != "completed", rej_final
        assert "kv_package" not in (rej_final.get("nodes") or {}) or rej_final["nodes"]["kv_package"]["status"] != "completed"

        # Abgelehnte Freigabekarte ist blocked mit block_kind='hitl_rejected' und bleibt vom Supervisor unangetastet
        conn = sqlite3.connect(kanban_db)
        conn.row_factory = sqlite3.Row
        dec2_row = conn.execute("SELECT status, block_kind FROM tasks WHERE id = ?", (dec2,)).fetchone()
        conn.execute("UPDATE tasks SET created_at = ? WHERE id = ?", (time.time() - 3600, dec2))
        conn.commit()
        conn.close()
        assert dec2_row["status"] == "blocked"
        assert dec2_row["block_kind"] == "hitl_rejected"

        sup = DeadlockSupervisor(db_path=kanban_db)
        sup_res = sup.detect_and_resolve_deadlocks(stagnation_threshold_seconds=120)
        assert not any(r["task_id"] == dec2 for r in sup_res.get("resolved_tasks", [])), sup_res
