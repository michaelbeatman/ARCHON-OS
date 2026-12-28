# -*- coding: utf-8 -*-
"""Arbeitspaket 2d: Tests fuer sauberes Lauf-Ende, Quellen/Skript, Freigabekarte & Rechte.

Vor den 2d-Aenderungen muessen diese Tests scheitern (rote Baseline).
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import patch

import pytest


# ---------------------------------------------------------------------------
# 1. Kompletter Lauf mit 4 Freigaben und realistischen Tokenzahlen -> completed
# ---------------------------------------------------------------------------
def test_p2d_full_run_four_gates_realistic_tokens_completes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Ein kompletter Lauf mit 4 HITL-Haltepunkten und realistischen Tokenzahlen
    darf NICHT durch doppelt gezaehlte dag_run_complete-Summen auf 'blocked' landen."""
    from backend import flightlog_backtester as fl
    from backend import dag_persistence as dp
    from backend import trajectory_budget as tb
    from backend import workflow_dag_runner as wdr

    ops_db = str(tmp_path / "ops.db")
    fl_db = str(tmp_path / "flightlog.db")
    tb_db = str(tmp_path / "traj.db")

    monkeypatch.setattr(fl, "DEFAULT_DB_PATH", fl_db)
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda *a, **kw: tb_db)
    monkeypatch.setattr(wdr, "_update_kanban_task_status", lambda *a, **kw: None)

    # 4 Gates + 3 Arbeitsschritte mit realistischen Tokenzahlen (wie wf-kurzvideo_pi-5a13d0:
    # ~6124 + ~7334 + ~2717 = 16175 Tokens; mit altem Summenfehler > 30000 -> token_spike!)
    dag_def: Dict[str, Any] = {
        "id": "kurzvideo_pilot",
        "title": "Kurzvideo-Pilot (9:16)",
        "max_budget_eur": 2.0,
        "root_ticket_id": "wf-p2d-full-01",
        "nodes": [
            {"id": "kv_plan_gate", "type": "gate", "title": "Plan", "require_hitl": True, "depends_on": []},
            {"id": "kv_research", "type": "agent", "title": "Research", "depends_on": ["kv_plan_gate"]},
            {"id": "kv_script", "type": "agent", "title": "Script", "depends_on": ["kv_research"]},
            {"id": "kv_script_gate", "type": "gate", "title": "Skript Gate", "require_hitl": True, "depends_on": ["kv_script", "kv_research"]},
            {"id": "kv_material_gate", "type": "gate", "title": "Material Gate", "require_hitl": True, "depends_on": ["kv_script_gate", "kv_script"]},
            {"id": "kv_package", "type": "agent", "title": "Package", "depends_on": ["kv_material_gate", "kv_script"]},
            {"id": "kv_final_gate", "type": "gate", "title": "Final Gate", "require_hitl": True, "depends_on": ["kv_package", "kv_script"]},
        ],
    }

    async def fake_exec(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
        nid = node["id"]
        if nid == "kv_research":
            return {"status": "success", "content": "Recherche-Ergebnis mit Quellen.", "input_tokens": 3096, "output_tokens": 3028, "cost_usd": 0.000987}
        if nid == "kv_script":
            return {"status": "success", "content": "Skript-Ergebnis fuer das Video.", "input_tokens": 3385, "output_tokens": 3949, "cost_usd": 0.001232}
        if nid == "kv_package":
            return {"status": "success", "content": "Titel, Beschreibung, Hashtags.", "input_tokens": 2235, "output_tokens": 482, "cost_usd": 0.000303}
        return {"status": "success", "content": "ok"}

    run_id = "wf-p2d-full-01"
    r0 = asyncio.run(wdr.run_workflow_dag(dag_def, run_id=run_id, executor_fn=fake_exec, db_path=ops_db))
    assert r0["status"] == "paused"

    r1 = asyncio.run(wdr.run_workflow_dag(dag_def, run_id=run_id, executor_fn=fake_exec, gate_approvals={"kv_plan_gate": True}, db_path=ops_db))
    assert r1["status"] == "paused"

    r2 = asyncio.run(wdr.run_workflow_dag(dag_def, run_id=run_id, executor_fn=fake_exec, gate_approvals={"kv_script_gate": True}, db_path=ops_db))
    assert r2["status"] == "paused"

    r3 = asyncio.run(wdr.run_workflow_dag(dag_def, run_id=run_id, executor_fn=fake_exec, gate_approvals={"kv_material_gate": True}, db_path=ops_db))
    assert r3["status"] == "paused"

    r4 = asyncio.run(wdr.run_workflow_dag(dag_def, run_id=run_id, executor_fn=fake_exec, gate_approvals={"kv_final_gate": True}, db_path=ops_db))
    assert r4["status"] == "completed", f"Erwartet completed, bekam {r4}"

    # Token-Zaehlung im Flightlog darf den Verbrauch des Laufs nur einmal zaehlen (16175, nicht 43091)
    det = fl.detect_silent_failures(run_id, final_status="completed", final_output="Titel, Beschreibung, Hashtags.", db_path=fl_db)
    assert det["total_tokens"] == 16175, f"Erwartet 16175, bekam {det['total_tokens']}"
    assert not any(f.startswith("token_spike:") for f in det["flags"])


# ---------------------------------------------------------------------------
# 2. Auffaelligkeit erzeugt Warnung, ueberschrittene Kostengrenze stoppt
# ---------------------------------------------------------------------------
def test_p2d_silent_failure_warns_but_cost_cap_stops(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """detect_silent_failures-Flags stoppen den Workflow nicht mehr (nur Warnung),
    waehrend eine ueberschrittene Kostengrenze den Lauf weiterhin hart stoppt."""
    from backend import flightlog_backtester as fl
    from backend import trajectory_budget as tb
    from backend import workflow_dag_runner as wdr

    ops_db = str(tmp_path / "ops_warn.db")
    fl_db = str(tmp_path / "fl_warn.db")
    tb_db = str(tmp_path / "tb_warn.db")
    monkeypatch.setattr(fl, "DEFAULT_DB_PATH", fl_db)
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda *a, **kw: tb_db)

    kanban_updates: List[Dict[str, Any]] = []
    monkeypatch.setattr(
        wdr,
        "_update_kanban_task_status",
        lambda task_id, status, **kw: kanban_updates.append({"task_id": task_id, "status": status, **kw}),
    )

    # Fall 1: Silent-Failure-Flag (z.B. effort_collapse oder token_spike) -> Lauf bleibt completed + Warnung
    fl.record_flight_event("wf-p2d-warn-01", "agent_a", "web_search", {"q": "x"}, tool_ok=True, tokens_used=45000, db_path=fl_db)

    dag_warn = {
        "id": "warn_wf",
        "title": "Warn WF",
        "max_budget_eur": 2.0,
        "root_ticket_id": "wf-p2d-warn-01",
        "nodes": [{"id": "s1", "type": "agent", "title": "Step 1", "depends_on": []}],
    }

    async def ok_exec(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
        return {"status": "success", "content": "Fertige Antwort mit genug Text fuer den Lauf.", "input_tokens": 500, "output_tokens": 200, "cost_usd": 0.001}

    res_warn = asyncio.run(wdr.run_workflow_dag(dag_warn, run_id="wf-p2d-warn-01", executor_fn=ok_exec, db_path=ops_db))
    assert res_warn["status"] == "completed", f"Flightlog-Flag darf Workflow nicht blockieren: {res_warn}"
    assert res_warn.get("warnings") or res_warn.get("flightlog_flags"), "Warnung muss im Lauf stehen"
    summary_updates = [u for u in kanban_updates if u["task_id"] == "wf-p2d-warn-01"]
    assert summary_updates and any("Warnung" in str(u.get("result") or "") or "token_spike" in str(u.get("result") or "") for u in summary_updates)

    # Fall 2: Ueberschrittene Kostengrenze -> Lauf wird hart gestoppt (blocked)
    dag_cap = {
        "id": "cap_wf",
        "title": "Cap WF",
        "max_budget_eur": 0.01,
        "root_ticket_id": "wf-p2d-cap-01",
        "nodes": [
            {"id": "c1", "type": "agent", "title": "Expensive", "depends_on": []},
            {"id": "c2", "type": "agent", "title": "After", "depends_on": ["c1"]},
        ],
    }

    async def expensive_exec(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
        return {"status": "success", "content": "Teurer Schritt.", "input_tokens": 1000, "output_tokens": 1000, "cost_usd": 0.50}

    res_cap = asyncio.run(wdr.run_workflow_dag(dag_cap, run_id="wf-p2d-cap-01", executor_fn=expensive_exec, db_path=ops_db))
    assert res_cap["status"] == "blocked", f"Kostengrenze muss hart stoppen: {res_cap}"


# ---------------------------------------------------------------------------
# 3. Freigabe an einem gesperrten Lauf liefert einen Fehler und laesst Entscheidung offen
# ---------------------------------------------------------------------------
def test_p2d_decide_on_blocked_run_returns_error_and_keeps_open(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Wenn der Workflow-Lauf gesperrt (blocked) ist oder nicht an diesem Gate wartet,
    muss POST /api/decisions/decide mit einem Fehler samt Grund antworten und die Entscheidung offen lassen."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from archon.routers import decisions as dec_mod
    from backend import dag_persistence as dp
    from backend.operations_kanban_crud import issue_decision_patch_proof

    ops_db = str(tmp_path / "ops_blocked.db")
    run_id = "wf-p2d-blocked-01"
    node_id = "kv_final_gate"
    # Gesperrten Lauf in ops.db anlegen
    dp._persist_run_status_sync(ops_db, run_id, "kurzvideo_pilot", "blocked", "{}", time.time())
    dp._persist_node_state_sync(
        ops_db, run_id, node_id, "fp1", "awaiting_gate",
        json.dumps({"awaiting_gate": True, "decision_id": "t-blk1"}), time.time(),
    )

    state_meta: Dict[str, Any] = {
        "tasks": {
            "t-blk1": {
                "decision": {
                    "typ": "workflow_hitl_gate",
                    "status": "offen",
                    "titel": "Endabnahme",
                    "ref_id": f"{run_id}:{node_id}",
                    "created_by": "workflow-dag-service",
                }
            }
        }
    }

    def fake_self_api(method: str, path: str, payload: Any = None, timeout: float = 5.0) -> Dict[str, Any]:
        if method == "GET" and path == "/api/operations/kanban/meta":
            return state_meta
        if method == "POST" and path == "/api/operations/kanban/meta":
            dec = (payload or {}).get("decision") or {}
            state_meta["tasks"]["t-blk1"]["decision"].update(dec)
            return {"status": "ok"}
        if method == "PATCH":
            return {"status": "success"}
        if method == "GET" and "/tasks/" in path:
            return {"status": "success", "task": {"id": "t-blk1", "status": "review"}}
        return {"status": "ok"}

    import main as _app_main  # noqa: F401 - verdrahtet _rbac._checker ohne Monkeypatch
    monkeypatch.setattr(_app_main, "_decision_self_api", fake_self_api)
    monkeypatch.setattr(dec_mod, "_decision_self_api", fake_self_api)
    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda actor: (True, "ok"))
    monkeypatch.setattr(dp, "DEFAULT_DB_PATH", ops_db)

    from archon.routers import _rbac, auth as auth_mod
    monkeypatch.setattr(_rbac, "require_session_actor", lambda req: "admin")
    monkeypatch.setattr(auth_mod, "get_current_user_from_request", lambda req: {"username": "admin", "role": "admin"})

    app = FastAPI()
    app.include_router(dec_mod.router)
    client = TestClient(app)

    from backend.approval_content_hash import resolve_decision_content_hash

    shown = resolve_decision_content_hash("t-blk1", state_meta["tasks"]["t-blk1"]["decision"])
    resp = client.post(
        "/api/decisions/decide", json={"task_id": "t-blk1", "decision": "approve", "content_hash": shown}
    )
    assert resp.status_code in (409, 422, 400), f"Erwartet Fehlerstatus bei gesperrtem Lauf, bekam {resp.status_code}: {resp.text}"
    assert "blocked" in resp.text.lower() or "gesperrt" in resp.text.lower() or "wartet" in resp.text.lower()
    # Entscheidung muss offen bleiben
    assert state_meta["tasks"]["t-blk1"]["decision"]["status"] == "offen"


# ---------------------------------------------------------------------------
# 4. DeadlockSupervisor laesst Karten eines laufenden/pausierten Laufs in Ruhe
# ---------------------------------------------------------------------------
def test_p2d_deadlock_supervisor_skips_cards_of_running_workflow_across_dbs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Liegt workflow_runs in ops.db (getrennt von kanban.db), darf DeadlockSupervisor
    weder die Sammelkarte noch Schrittkarten eines laufenden/pausierten Laufs zuruecksetzen."""
    from backend.deadlock_supervisor import DeadlockSupervisor
    from backend import dag_persistence as dp

    kanban_db = str(tmp_path / "kanban.db")
    ops_db = str(tmp_path / "ops.db")

    # workflow_runs in ops.db anlegen (status = running)
    dp._persist_run_status_sync(ops_db, "wf-live-123", "kurzvideo_pilot", "running", "{}", time.time())

    # kanban.db OHNE workflow_runs-Tabelle, aber mit Sammelkarte + laufender Schrittkarte (aelter als 120s)
    old_ts = time.time() - 600
    conn = sqlite3.connect(kanban_db)
    conn.execute(
        "CREATE TABLE tasks ("
        "id TEXT PRIMARY KEY, title TEXT, body TEXT, assignee TEXT, status TEXT, "
        "created_at REAL, last_heartbeat_at REAL, claim_lock TEXT, claim_expires REAL, "
        "worker_pid INTEGER, block_kind TEXT, project_id TEXT)"
    )
    conn.execute(
        "INSERT INTO tasks (id, title, body, assignee, status, created_at, project_id) "
        "VALUES (?, ?, ?, ?, 'in_progress', ?, ?)",
        ("wf-live-123", "[Workflow] Kurzvideo-Pilot (9:16)", "Run body", "default", old_ts, "wf-live-123"),
    )
    conn.execute(
        "INSERT INTO tasks (id, title, body, assignee, status, created_at, project_id) "
        "VALUES (?, ?, ?, ?, 'in_progress', ?, ?)",
        ("t-step-1", "Recherche zum Thema", "Step body", "research_scout", old_ts, "wf-live-123"),
    )
    conn.commit()
    conn.close()

    from backend import db_paths
    orig_resolve = db_paths.resolve_db
    monkeypatch.setattr(db_paths, "resolve_db", lambda name, *a, **kw: ops_db if "ops" in str(name) else orig_resolve(name, *a, **kw))

    sup = DeadlockSupervisor(db_path=kanban_db)
    res = sup.detect_and_resolve_deadlocks(stagnation_threshold_seconds=120)
    assert res["resolved_count"] == 0, f"Supervisor durfte laufende Workflow-Karten nicht zuruecksetzen: {res}"

    conn = sqlite3.connect(kanban_db)
    st_summary = conn.execute("SELECT status FROM tasks WHERE id = 'wf-live-123'").fetchone()[0]
    st_step = conn.execute("SELECT status FROM tasks WHERE id = 't-step-1'").fetchone()[0]
    conn.close()
    assert st_summary == "in_progress"
    assert st_step == "in_progress"


# ---------------------------------------------------------------------------
# 5. Treffer ohne vollstaendige http(s)-Adresse werden verworfen
# ---------------------------------------------------------------------------
def test_p2d_research_engine_discards_non_http_urls(monkeypatch: pytest.MonkeyPatch):
    """search_duckduckgo muss Treffer mit relativen Pfaden wie /go/v1/... verwerfen
    und nur vollstaendige http:// oder https:// Adressen behalten."""
    import research_engine as re_mod

    class FakeDDGS:
        def text(self, query: str, max_results: int = 5, backend: str = ""):
            assert "brave" not in backend.lower(), f"Brave darf nicht mehr genutzt werden: {backend}"
            return [
                {"title": "Relative Redirect", "body": "Kurztext", "href": "/go/v1/abc123"},
                {"title": "Javascript Link", "body": "Boesartig", "href": "javascript:alert(1)"},
                {"title": "Gueltige Quelle", "body": "Echter Treffer", "href": "https://example.org/bratapfel"},
            ]

    import sys, types
    fake_mod = types.SimpleNamespace(DDGS=FakeDDGS)
    monkeypatch.setitem(sys.modules, "ddgs", fake_mod)

    hits = re_mod.search_duckduckgo("Bratapfel mit Marzipan", max_results=5)
    assert len(hits) == 1, f"Nur gueltige http(s)-Treffer erlaubt: {hits}"
    assert hits[0]["url"] == "https://example.org/bratapfel"


# ---------------------------------------------------------------------------
# 6. Skript > 6000 Zeichen kommt vollstaendig in Kartendetails UND bei kv_package an
# ---------------------------------------------------------------------------
def test_p2d_long_script_over_6000_chars_reaches_package_and_task_details(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Ein Skript mit > 6000 Zeichen darf weder im Prompt fuer kv_package noch in den
    Kartendetails einer workflow_hitl_gate-Entscheidung abgeschnitten werden."""
    from backend.workflow_templates import get_workflow_template, _build_dag_def_from_template
    from backend.workflow_nodes.prompt import build_agent_prompt
    from backend import dag_persistence as dp
    from backend import operations_kanban_meta as okm

    # Template pruefen: kv_package hat kv_script als Abhaengigkeit und erhoehtes Upstream-Limit (12000)
    tpl = get_workflow_template("kurzvideo_pilot")
    assert tpl is not None
    dag = _build_dag_def_from_template(tpl, {"topic": "Bratapfel mit Marzipan", "audience": "Genuss"}, {})
    nodes = {n["id"]: n for n in dag["nodes"]}
    assert "kv_script" in nodes["kv_package"]["depends_on"]
    assert "kv_script" in nodes["kv_material_gate"]["depends_on"]
    assert "kv_script" in nodes["kv_final_gate"]["depends_on"]
    assert "kv_research" in nodes["kv_script_gate"]["depends_on"]

    long_script = ("Szene fuer Bratapfel mit Marzipan. " * 200) + "ENDE_MARKER_7000"
    assert len(long_script) > 6500

    pctx = build_agent_prompt(
        nodes["kv_package"],
        {"kv_script": {"content": long_script}},
        {"name": "Content Repurposing"},
        "content_repurposing_specialist",
    )
    assert "ENDE_MARKER_7000" in pctx.full_prompt, "Langes Skript (>6000 Zeichen) wurde fuer kv_package abgeschnitten!"

    # Kartendetails: workflow_hitl_gate liefert vollstaendige Ergebnisse der direkten Vorgaenger
    ops_db = str(tmp_path / "ops_details.db")
    kanban_db = str(tmp_path / "kanban_details.db")
    run_id = "wf-p2d-detail-01"
    dp._persist_run_status_sync(ops_db, run_id, "kurzvideo_pilot", "paused", json.dumps(dag, ensure_ascii=False), time.time())
    dp._persist_node_state_sync(
        ops_db, run_id, "kv_script", "fp_s", "completed",
        json.dumps({"status": "success", "content": long_script}, ensure_ascii=False), time.time(),
    )
    dp._persist_node_state_sync(
        ops_db, run_id, "kv_research", "fp_r", "completed",
        json.dumps({"status": "success", "content": "Quellen", "sources": [{"title": "Wiki", "url": "https://de.wikipedia.org/wiki/Bratapfel", "domain": "de.wikipedia.org"}]}, ensure_ascii=False),
        time.time(),
    )

    kconn = sqlite3.connect(kanban_db)
    kconn.execute("CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, body TEXT, assignee TEXT, status TEXT, created_at TEXT)")
    kconn.execute("CREATE TABLE task_comments (id INTEGER PRIMARY KEY, task_id TEXT, author TEXT, body TEXT, created_at INTEGER)")
    kconn.execute("CREATE TABLE task_events (id INTEGER PRIMARY KEY, task_id TEXT, kind TEXT, payload TEXT, created_at TEXT)")
    kconn.execute("CREATE TABLE task_links (parent_id TEXT, child_id TEXT, kind TEXT, created_at TEXT)")
    kconn.execute("INSERT INTO tasks VALUES ('t-dec-1', 'Workflow-Freigabe: Skript freigeben', 'Kurztext', 'executive_decision_architect', 'review', '2026-12-22T12:00:00Z')")
    kconn.commit()
    kconn.close()

    from backend import db_paths
    orig_resolve = db_paths.resolve_db
    monkeypatch.setattr(db_paths, "resolve_db", lambda name, *a, **kw: ops_db if "ops" in str(name) else orig_resolve(name, *a, **kw))

    def _conn():
        c = sqlite3.connect(kanban_db)
        c.row_factory = sqlite3.Row
        return c

    deps = okm.KanbanMetaDeps(
        get_kanban_connection=_conn,
        load_profiles_map=lambda: {},
        load_kanban_meta=lambda: {
            "tasks": {
                "t-dec-1": {
                    "decision": {
                        "typ": "workflow_hitl_gate",
                        "status": "offen",
                        "ref_id": f"{run_id}:kv_script_gate",
                    }
                }
            }
        },
        resolve_task_obsidian_rel=lambda *a: None,
        get_fallback_avatar=lambda *a: "",
        parse_kanban_ts=lambda *a: None,
        palette_file=str(tmp_path / "palette.json"),
        palette_defaults={},
    )
    details = okm.fetch_task_details("t-dec-1", deps)
    wf_ctx = details.get("workflow_gate_context") or details.get("task", {}).get("workflow_gate_context")
    assert wf_ctx is not None, f"workflow_gate_context fehlt in Kartendetails: {details.keys()}"
    upstream_map = wf_ctx.get("upstream") or {}
    assert "kv_script" in upstream_map
    assert "ENDE_MARKER_7000" in str(upstream_map["kv_script"].get("content") or "")


# ---------------------------------------------------------------------------
# 7. Ohne Rechte an der Karte gibt es kein Skript
# ---------------------------------------------------------------------------
def test_p2d_task_details_without_auth_returns_401_or_403_no_script():
    """Ein unauthentifizierter Abruf von GET /api/operations/kanban/tasks/{id}
    darf weder die Karte noch das Skript ausliefern."""
    import main as app_main
    from fastapi.testclient import TestClient

    client = TestClient(app_main.app)
    resp = client.get("/api/operations/kanban/tasks/t-dec-1")
    # Wenn Auth aktiv oder Rollenzaun scharf -> 401/403 (oder 404 falls lokal auth_enabled=false, dann kein Skript)
    if resp.status_code == 200:
        pytest.fail("Unauthentifizierter Abruf von Kartendetails darf kein 200 mit Skript liefern!")
    assert resp.status_code in (401, 403, 404)
    assert "ENDE_MARKER_7000" not in resp.text
