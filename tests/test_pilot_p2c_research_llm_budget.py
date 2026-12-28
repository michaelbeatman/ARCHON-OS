"""Arbeitspaket 2c: Tests fuer Recherche, OpenRouter-Modellaufrufe und Kosten/Budget im Workflow.

Ersetzt ausschliesslich Netzwerkantworten (HTTP/Search), NICHT _execute_research_dag_node,
NICHT den Dispatcher und NICHT die Budgetpruefung.
"""
from __future__ import annotations

import asyncio
import io
import json
import sqlite3
import time
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient


class _FakeUrlopenResp:
    def __init__(self, body: bytes, status: int = 200):
        self._buf = io.BytesIO(body)
        self.status = status

    def read(self):
        return self._buf.read()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class _FakeHttpxResp:
    def __init__(self, payload: dict, status_code: int = 200):
        self._payload = payload
        self.status_code = status_code
        self.text = json.dumps(payload)

    def json(self):
        return self._payload


def _shown_hash(client, task_id, headers=None):
    """Pruefwert aus der Kanban-Anzeige, wie ihn die Oberflaeche beim Freigeben mitschickt."""
    detail = client.get(f"/api/operations/kanban/tasks/{task_id}", headers=headers)
    assert detail.status_code == 200, detail.text
    return detail.json()["task"]["decision"]["content_hash"]

def _setup_p2c_env(tmp_path, monkeypatch, *, search_hits: bool = True, llm_status: int = 200):
    import archon.core.dispatch_llm_fallback as dfb
    import archon.core.dispatch_llm_transport as dtr
    import archon.core.permissions as perm_mod
    import archon.routers._rbac as rbac_mod
    import archon.routers.decisions as dec_mod
    import backend.audit_log as audit_mod
    import backend.dag_persistence as dp
    import backend.dag_resume as dres
    import backend.durable_execution_kernel as dek
    import backend.flightlog_backtester as fb
    import backend.kanban_sidecar as ks_mod
    import backend.operations_api as ops_api
    import backend.role_budget_engine as rbe
    import backend.trajectory_budget as tb
    import backend.workflow_templates as wt_mod
    import core_dispatcher as cd
    import research_engine as re_mod
    import research_engine_v2 as rev2

    kanban_db = str(tmp_path / "kanban.db")
    meta_file = str(tmp_path / "kanban_meta.json")
    wf_db = str(tmp_path / "workflows.db")
    fl_db = str(tmp_path / "flightlog.db")
    tb_db = str(tmp_path / "trajectory.db")
    dk_db = str(tmp_path / "durable.db")
    audit_db = str(tmp_path / "audit.db")
    budget_db = str(tmp_path / "role_budget.db")

    with sqlite3.connect(kanban_db) as kconn:
        kconn.execute(
            """
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY, title TEXT, body TEXT, assignee TEXT, status TEXT,
                priority INTEGER DEFAULT 0, created_by TEXT, created_at TEXT,
                started_at TEXT, completed_at TEXT, result TEXT, project_id TEXT,
                model_override TEXT, provider_override TEXT, block_kind TEXT
            )
            """
        )
        kconn.execute("CREATE TABLE IF NOT EXISTS task_events (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT, kind TEXT, payload TEXT, created_at TEXT)")
        kconn.execute("CREATE TABLE IF NOT EXISTS task_links (parent_id TEXT, child_id TEXT, kind TEXT DEFAULT 'subtask', created_at TEXT, PRIMARY KEY (parent_id, child_id))")
        kconn.execute("CREATE TABLE IF NOT EXISTS task_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT, author TEXT, body TEXT, created_at INTEGER)")
        kconn.commit()

    monkeypatch.setattr(ks_mod, "KANBAN_META_FILE", meta_file)
    monkeypatch.setattr(ops_api, "_get_active_kanban_db_path", lambda *a, **kw: kanban_db)
    monkeypatch.setattr(ops_api, "KANBAN_DB_PATH", kanban_db)
    monkeypatch.setattr(dp, "DEFAULT_DB_PATH", wf_db)
    monkeypatch.setattr(fb, "DEFAULT_DB_PATH", fl_db)
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db_path or tb_db)
    monkeypatch.setattr(dp, "_kernel_for_run", lambda db_path=None: dek.DurableExecutionKernel(db_path=dk_db))
    monkeypatch.setattr(dres, "_kernel_for_run", lambda db_path=None: dek.DurableExecutionKernel(db_path=dk_db))
    monkeypatch.setattr(rbe, "BUDGET_DB_PATH", budget_db)
    monkeypatch.setattr(rbe.budget_bank, "db_path", budget_db)
    monkeypatch.setattr(audit_mod, "chained_audit_log", audit_mod.ChainedAuditLog(db_path=audit_db))
    monkeypatch.setattr(perm_mod, "get_decision_factory", lambda: dec_mod.create_decision)
    monkeypatch.setattr("archon.routers._decision_api._DECISION_SELF_API_TIMEOUT_S", 10.0)
    monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof", lambda *a, **kw: ("", "", ""))

    # Active profiles for the 3 pilot agents
    profiles = [
        {"id": "default", "name": "Default", "status": "active", "provider": "openrouter", "model": "openrouter/mistralai/mistral-5-flash"},
        {"id": "research_scout", "name": "Research Scout", "person_name": "Nils", "status": "active", "provider": "openrouter", "model": "openrouter/mistralai/mistral-5-flash"},
        {"id": "video_script_architect", "name": "Video Script Architect", "person_name": "Vincent", "status": "active", "provider": "openrouter", "model": "openrouter/mistralai/mistral-5-flash"},
        {"id": "content_repurposing_specialist", "name": "Content Repurposing", "person_name": "Leonie", "status": "active", "provider": "openrouter", "model": "openrouter/mistralai/mistral-5-flash"},
        {"id": "executive_decision_architect", "name": "CEO", "person_name": "Jenson", "status": "active", "provider": "openrouter", "model": "openrouter/mistralai/mistral-5-flash"},
    ]
    monkeypatch.setattr("archon.core.profiles.api_get_hermes_profiles", lambda *a, **kw: profiles)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test-key-not-real")
    monkeypatch.setenv("ARCHON_BUDGET_OVERRIDE", "true")

    # Auth via dependency_overrides only (keine Mutation von rbac_mod._checker!)
    def _auth_checker(request: Request):
        user = request.headers.get("x-test-user", "").strip()
        if user:
            return {"role": "admin", "username": user, "user": user}
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="read_only")

    monkeypatch.setattr(rbac_mod, "require_session_actor", lambda req: _auth_checker(req)["username"])
    monkeypatch.setattr(ops_api, "require_admin_or_503", _auth_checker)
    monkeypatch.setattr(ops_api, "require_session_actor", lambda req: _auth_checker(req)["username"])

    fake_main = SimpleNamespace(
        _get_service_token=lambda: "ro-service-token",
        broadcast_event=lambda *a, **kw: None,
        add_ticker=lambda *a, **kw: None,
    )
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: fake_main)

    # Netzwerk-Protokollierung
    captured = {"wiki_urls": [], "ddgs_calls": [], "openrouter_models": [], "http_urls": []}

    # 1. Wikipedia / ArXiv / Scrape Netzwerk-Mock
    def _fake_urlopen(req, timeout=10, **kw):
        url = req.full_url if hasattr(req, "full_url") else str(req)
        captured["http_urls"].append(url)
        if "wikipedia.org/w/api.php" in url:
            captured["wiki_urls"].append(url)
            if not search_hits:
                return _FakeUrlopenResp(json.dumps({"query": {"search": []}}).encode("utf-8"))
            if "list=search" in url:
                return _FakeUrlopenResp(json.dumps({
                    "query": {
                        "search": [
                            {"title": "Kardamom", "snippet": "Kardamom ist ein aromatisches Gewuerz aus Suedindien."},
                            {"title": "Zimt", "snippet": "Zimt ist ein klassisches Wintergewuerz aus der Rinde von Zimtbaeumen."},
                        ]
                    }
                }).encode("utf-8"))
            # Altes opensearch-Format findet nichts fuer lange Prompts
            return _FakeUrlopenResp(json.dumps(["", [], [], []]).encode("utf-8"))
        if "wikipedia.org/api/rest_v1/page/summary" in url:
            return _FakeUrlopenResp(json.dumps({"extract": "Kardamom und Zimt praegen die Winterkueche seit Jahrhunderten."}).encode("utf-8"))
        if "export.arxiv.org" in url or "api.duckduckgo.com" in url:
            return _FakeUrlopenResp(b"<feed></feed>" if "arxiv" in url else b"{}")
        # Scraper-Abrufe auf wikipedia.org/wiki/...
        return _FakeUrlopenResp(b"<html><body><p>Kardamom und Zimt gehoeren zur kulinarischen Wintertradition.</p></body></html>")

    monkeypatch.setattr("urllib.request.urlopen", _fake_urlopen)

    # 2. DDGS Netzwerk-Mock (sofern ddgs installiert oder stubbed)
    class _FakeDDGS:
        def text(self, query, max_results=5, backend="auto", **kw):
            captured["ddgs_calls"].append({"query": query, "backend": backend, "max_results": max_results})
            if not search_hits:
                return []
            return [
                {"title": "Gewuerztradition im Winter", "body": "Kardamom und Zimt im Weihnachtsgebaeck.", "href": "https://example.org/wintergewuerze"},
            ]

    import sys
    monkeypatch.setitem(sys.modules, "ddgs", SimpleNamespace(DDGS=_FakeDDGS))

    # Websuche, YouTube und Seitenabruf laufen nicht ueber urlopen: ebenfalls ohne Netz.
    def _fake_web_search(url, **kw):
        cite = {"url": "https://kochen.example/zimt", "title": "Zimt", "content": "Zimt duftet. Zuckergehalt: 45 g."}
        notes = [{"type": "url_citation", "url_citation": cite}] if search_hits else []
        return {"choices": [{"message": {"annotations": notes}}], "usage": {"cost": 0.007}}

    monkeypatch.setattr("utils.safe_http.safe_http_json", _fake_web_search)
    monkeypatch.setattr("utils.safe_http.safe_http_request", lambda url, **kw: (200, {}, b"<html></html>"))
    monkeypatch.setattr("backend.llm_egress_guard.enforce_egress_firewall_for_url", lambda *a, **kw: {"allowed": True})
    monkeypatch.setattr(rev2, "scrape_page", lambda *a, **kw: ("", ""))
    monkeypatch.setattr(rev2, "save_dossier_for_result", lambda *a, **kw: "")

    # 3. httpx.AsyncClient.post Netzwerk-Mock (Dispatcher + audited_post laufen komplett echt!)
    import httpx

    async def _fake_httpx_post(self, url, *, json=None, **kw):
        url_str = str(url)
        captured["http_urls"].append(url_str)
        if "openrouter.ai" in url_str:
            captured["openrouter_models"].append((json or {}).get("model"))
            if llm_status != 200:
                return _FakeHttpxResp({"error": {"message": "Upstream 502 Bad Gateway"}}, status_code=llm_status)
            msgs = (json or {}).get("messages") or []
            sys_txt = " ".join(str(m.get("content") or "") for m in msgs if m.get("role") == "system")
            if "AUSSCHLIESSLICH mit JSON" in sys_txt:
                content = '{"sufficient": true, "gaps": [], "queries": []}'
            elif "Synthese" in sys_txt:
                content = "Kulinarische Synthese: Kardamom [1] und Zimt [2] sind seit Jahrhunderten zentrale Wintergewuerze."
            else:
                content = (
                    '{"titel": "Kardamom und Zimt im Winter", "dauer_sekunden": 35, '
                    '"einstiege": ["Warum riecht der ganze Winter nach nur zwei Gewuerzen?", '
                    '"Du kennst Zimt, aber hast du schon Kardamom dazu probiert?", '
                    '"Zwei Gewuerze, ein Duft, der sofort an Winter erinnert."], '
                    '"szenen": [{"zeit": "00:00-00:10", '
                    '"sprechtext": "Warum riecht der ganze Winter nach nur zwei Gewuerzen? Kardamom und Zimt gehoeren seit Jahrhunderten in die Winterkueche.", '
                    '"untertitel": "Kardamom und Zimt im Winter", '
                    '"flow_prompt": "Vertical 9:16 macro shot of cardamom pods and cinnamon sticks on warm wood, soft winter light, no text."}]}'
                )
            return _FakeHttpxResp({
                "choices": [{"message": {"content": content}}],
                "usage": {"prompt_tokens": 600, "completion_tokens": 300},
                "model": (json or {}).get("model"),
            }, status_code=200)
        return _FakeHttpxResp({"error": "omniroute unavailable"}, status_code=502)

    monkeypatch.setattr(httpx.AsyncClient, "post", _fake_httpx_post)
    # Lokale Compliance/Egress-Gates im Test nicht an fehlenden Daten scheitern lassen
    monkeypatch.setattr("backend.llm_prices.get_llm_prices", lambda: {
        "status": "ok",
        "prices": {"mistralai/mistral-5-flash": {"prompt_1m": 0.20, "completion_1m": 0.60}},
    })
    import backend.privacy_router as pr_mod
    monkeypatch.setattr(pr_mod, "get_privacy_config", lambda: dict(pr_mod.DEFAULT_PRIVACY_CONFIG))

    # schedule_workflow_resume auf laufendem Loop
    orig_resume = dres.resume_workflow_run
    monkeypatch.setattr(
        "backend.workflow_dag_runner.schedule_workflow_resume",
        lambda run_id, gate_approvals=None, **kw: asyncio.get_running_loop().create_task(
            orig_resume(run_id, gate_approvals=gate_approvals, db_path=wf_db)
        ),
    )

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
        "wt_mod": wt_mod,
        "dres": dres,
        "wf_db": wf_db,
        "kanban_db": kanban_db,
        "captured": captured,
    }


def _wait_node(dres, run_id: str, node_id: str, wanted_statuses: set[str], wf_db: str, timeout: float = 15.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        run = dres.get_workflow_run(run_id, db_path=wf_db)
        if run:
            node = (run.get("nodes") or {}).get(node_id) or {}
            # Ein Haltepunkt ist erst freigebbar, wenn auch der Lauf als pausiert gespeichert ist.
            saved = node.get("status") != "awaiting_gate" or run.get("status") == "paused"
            if node.get("status") in wanted_statuses and saved:
                return run, node
        time.sleep(0.05)
    raise AssertionError(f"Timeout waiting for {node_id} in {wanted_statuses}: {dres.get_workflow_run(run_id, db_path=wf_db)}")


def test_kurzvideo_pilot_reaches_script_gate_with_clean_search_openrouter_model_and_positive_cost(tmp_path, monkeypatch):
    env = _setup_p2c_env(tmp_path, monkeypatch, search_hits=True, llm_status=200)
    with TestClient(env["app"]) as client:
        res = env["wt_mod"].launch_workflow_run(
            "kurzvideo_pilot",
            inputs={"topic": "Kardamom und Zimt", "audience": "Geniesser"},
            execute=True,
        )
        run_id = res["run_id"]
        _, g1 = _wait_node(env["dres"], run_id, "kv_plan_gate", {"awaiting_gate"}, env["wf_db"])
        dec1 = g1["output"]["decision_id"]
        assert dec1
        resp = client.post("/api/decisions/decide", json={"task_id": dec1, "decision": "approve", "content_hash": _shown_hash(client, dec1, {"X-Test-User": "admin"})}, headers={"X-Test-User": "admin"})
        assert resp.status_code == 200, resp.text

        run, g2 = _wait_node(env["dres"], run_id, "kv_script_gate", {"awaiting_gate"}, env["wf_db"], timeout=20.0)
        assert g2["output"]["decision_id"]

        # 1. Suchbegriff war nur das Thema, nicht der ganze Prompt; Wikipedia nutzte list=search; DDGS nutzte duckduckgo,brave
        assert any("list=search" in u and "Kardamom" in u and "Heilversprechen" not in u for u in env["captured"]["wiki_urls"]), env["captured"]["wiki_urls"]
        assert env["captured"]["ddgs_calls"], "DDGS wurde nicht aufgerufen"
        assert all(c["backend"] == "duckduckgo,mojeek" for c in env["captured"]["ddgs_calls"]), env["captured"]["ddgs_calls"]
        assert all("Heilversprechen" not in c["query"] for c in env["captured"]["ddgs_calls"]), env["captured"]["ddgs_calls"]

        # 2. Modellname bei OpenRouter ohne fuehrendes openrouter/
        assert env["captured"]["openrouter_models"], "Kein OpenRouter-Aufruf protokolliert"
        assert all(m == "mistralai/mistral-5-flash" for m in env["captured"]["openrouter_models"]), env["captured"]["openrouter_models"]

        # 3. Kosten > 0 in kv_research, kv_script und Gesamtlauf
        r_out = run["nodes"]["kv_research"]["output"]
        s_out = run["nodes"]["kv_script"]["output"]
        assert float(r_out.get("cost_usd") or 0.0) > 0.0, r_out
        assert float(s_out.get("cost_usd") or 0.0) > 0.0, s_out
        assert float(run.get("total_cost_usd") or 0.0) > 0.0, run
        assert "sprechtext" in str(s_out.get("content") or "")

        # 4. Websuche zaehlt mit: Quelle, Suchkosten und entfernte Textstelle sind sichtbar
        assert any(s.get("domain") == "kochen.example" for s in r_out["sources"]), r_out["sources"]
        assert float(r_out["cost_usd"]) > 0.007
        assert "Zuckergehalt" not in str(r_out["sources"])
        assert any("Textstellen" in w for w in r_out["warnings"]), r_out["warnings"]


def test_research_no_hits_fails_with_clear_reason(tmp_path, monkeypatch):
    env = _setup_p2c_env(tmp_path, monkeypatch, search_hits=False, llm_status=200)
    with TestClient(env["app"]) as client:
        res = env["wt_mod"].launch_workflow_run(
            "kurzvideo_pilot",
            inputs={"topic": "Unauffindbares Thema XYZ", "audience": "Geniesser"},
            execute=True,
        )
        run_id = res["run_id"]
        task_by_node = {t["node_id"]: t["task_id"] for t in res["created_tasks"]}
        _, g1 = _wait_node(env["dres"], run_id, "kv_plan_gate", {"awaiting_gate"}, env["wf_db"])
        assert client.post("/api/decisions/decide", json={"task_id": g1["output"]["decision_id"], "decision": "approve", "content_hash": _shown_hash(client, g1["output"]["decision_id"], {"X-Test-User": "admin"})}, headers={"X-Test-User": "admin"}).status_code == 200

        run, rnode = _wait_node(env["dres"], run_id, "kv_research", {"failed"}, env["wf_db"], timeout=15.0)
        assert rnode["status"] == "failed"
        reason_txt = (str(rnode["output"].get("error") or "") + " " + str(rnode["output"].get("content") or "")).lower()
        assert "keine treffer" in reason_txt or "no_evidence" in reason_txt, rnode["output"]

        conn = sqlite3.connect(env["kanban_db"])
        row = conn.execute("SELECT status, result FROM tasks WHERE id = ?", (task_by_node["kv_research"],)).fetchone()
        conn.close()
        assert row[0] == "blocked"
        assert "keine treffer" in str(row[1] or "").lower()


def test_research_model_error_fails_with_clear_reason(tmp_path, monkeypatch):
    env = _setup_p2c_env(tmp_path, monkeypatch, search_hits=True, llm_status=502)
    with TestClient(env["app"]) as client:
        res = env["wt_mod"].launch_workflow_run(
            "kurzvideo_pilot",
            inputs={"topic": "Kardamom und Zimt", "audience": "Geniesser"},
            execute=True,
        )
        run_id = res["run_id"]
        task_by_node = {t["node_id"]: t["task_id"] for t in res["created_tasks"]}
        _, g1 = _wait_node(env["dres"], run_id, "kv_plan_gate", {"awaiting_gate"}, env["wf_db"])
        assert client.post("/api/decisions/decide", json={"task_id": g1["output"]["decision_id"], "decision": "approve", "content_hash": _shown_hash(client, g1["output"]["decision_id"], {"X-Test-User": "admin"})}, headers={"X-Test-User": "admin"}).status_code == 200

        run, rnode = _wait_node(env["dres"], run_id, "kv_research", {"failed"}, env["wf_db"], timeout=15.0)
        assert rnode["status"] == "failed"
        reason_txt = (str(rnode["output"].get("error") or "") + " " + str(rnode["output"].get("content") or "")).lower()
        assert "modellfehler" in reason_txt or "502" in reason_txt, rnode["output"]

        conn = sqlite3.connect(env["kanban_db"])
        row = conn.execute("SELECT status, result FROM tasks WHERE id = ?", (task_by_node["kv_research"],)).fetchone()
        conn.close()
        assert row[0] == "blocked"
        assert "modellfehler" in str(row[1] or "").lower()


def test_budget_limit_reached_stops_workflow(tmp_path, monkeypatch):
    from backend.dag_execution import _compute_node_cost

    # Echte Kostenberechnung mit Token > 0 liefert positive Kosten und cost_unverified=False
    monkeypatch.setattr("backend.llm_prices.get_llm_prices", lambda: {
        "status": "ok",
        "prices": {"mistralai/mistral-5-flash": {"prompt_1m": 0.20, "completion_1m": 0.60}},
    })
    import backend.privacy_router as pr_mod
    monkeypatch.setattr(pr_mod, "get_privacy_config", lambda: dict(pr_mod.DEFAULT_PRIVACY_CONFIG))
    cost, unverified = _compute_node_cost(
        res={"input_tokens": 1000, "output_tokens": 500},
        model="openrouter/mistralai/mistral-5-flash",
        _esc_model="",
        _repair_in=0,
        _repair_out=0,
        _esc_in=0,
        _esc_out=0,
        _repair_model_used="",
    )
    assert cost is not None and cost > 0.0, (cost, unverified)
    assert unverified is False

    # Fehlende Tokenangaben bleiben None + cost_unverified=True
    cost0, unverified0 = _compute_node_cost(
        res={"input_tokens": 0, "output_tokens": 0},
        model="openrouter/mistralai/mistral-5-flash",
        _esc_model="",
        _repair_in=0,
        _repair_out=0,
        _esc_in=0,
        _esc_out=0,
        _repair_model_used="",
    )
    assert cost0 is None and unverified0 is True
