"""Regression tests for the 2026-12-02 5-fix hardening package.

Covers:
1. 04-01 (defense-in-depth): Exact /mcp allowlist in auth_gate + fail-closed 401 on POST /mcp without key.
2. 06-01: SSRF/Egress guard before smtplib.SMTP/SMTP_SSL in post_task_pipeline.send_smtp_email.
3. 15-01: PROFILE_SSOT_LOCK serialization in save_all_agent_profiles and SquadPackManager.import_pack.
4. 08-03/05: Hot-path indexes on tasks in mission_control._ensure_mc_tables and tenant_context._ensure_tenant_db_schema.
5. 13-03: Periodic reap_stale_trajectories wiring in WatchdogDaemon.
"""
from __future__ import annotations

import io
import json
import sqlite3
import zipfile
from pathlib import Path
from typing import Any, List
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient


class _SpyLock:
    def __init__(self) -> None:
        self.entries = 0
        self.exits = 0

    def __enter__(self) -> "_SpyLock":
        self.entries += 1
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.exits += 1


def test_mcp_auth_gate_exact_allowlist_and_router_fail_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    from archon.middleware.auth_gate import AuthGateDeps, run_auth_gate_middleware
    from archon.routers.mcp_gateway import router as mcp_router
    from backend.auth_service import auth_service

    monkeypatch.setattr(auth_service, "is_auth_enabled", lambda: True)
    monkeypatch.setattr(auth_service, "verify_session", lambda _tok: None)

    app = FastAPI()
    deps = AuthGateDeps(
        auth_public_exact={"/health"},
        auth_public_prefixes=("/static/",),
        auth_api_prefixes=("/api/",),
        auth_protected_prefixes=("/app",),
        request_has_service_token=lambda _req, required_scope=None: False,
        auth_unavailable_response=lambda: JSONResponse(status_code=503, content={"error": "down"}),
    )

    @app.middleware("http")
    async def _gate(request: Any, call_next: Any) -> Any:
        return await run_auth_gate_middleware(request, call_next, deps)

    app.include_router(mcp_router)

    @app.get("/mcp/future-subroute")
    def _future() -> dict[str, bool]:
        return {"ok": True}

    client = TestClient(app)

    # Unauthenticated POST /mcp passes session gate into MCP router, which rejects with 401
    r_mcp = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r_mcp.status_code == 401

    # /mcp/info and any non-allowlisted /mcp/* subroute are blocked directly by central auth_gate
    r_info = client.get("/mcp/info", follow_redirects=False)
    r_future = client.get("/mcp/future-subroute", follow_redirects=False)
    assert r_info.status_code in (307, 401)
    assert r_future.status_code in (307, 401)
    assert client.post("/mcp/future-subroute", follow_redirects=False).status_code in (307, 401)


@pytest.mark.parametrize("bad_host", ["169.254.169.254", "127.0.0.1", "10.0.0.5", "localhost"])
def test_smtp_egress_guard_blocks_internal_hosts(
    monkeypatch: pytest.MonkeyPatch, bad_host: str
) -> None:
    import smtplib

    from backend import post_task_pipeline as ptp

    monkeypatch.setattr(
        ptp,
        "get_smtp_config",
        lambda: {
            "enabled": True,
            "host": bad_host,
            "port": 587,
            "username": "bot@example.com",
            "password": "secret",
            "from_email": "bot@example.com",
            "to_email": "ops@example.com",
            "use_tls": True,
        },
    )
    smtp_mock = MagicMock()
    monkeypatch.setattr(smtplib, "SMTP", smtp_mock)
    monkeypatch.setattr(smtplib, "SMTP_SSL", smtp_mock)

    res = ptp.send_smtp_email("Test", "Body")
    assert res["status"] == "error"
    assert "SMTP-Egress blockiert" in res["message"]
    smtp_mock.assert_not_called()


def test_smtp_egress_guard_allows_verified_public_host(monkeypatch: pytest.MonkeyPatch) -> None:
    import smtplib

    from backend import post_task_pipeline as ptp
    from utils import egress_guard

    monkeypatch.setattr(
        ptp,
        "get_smtp_config",
        lambda: {
            "enabled": True,
            "host": "smtp.example.org",
            "port": 587,
            "username": "bot@example.org",
            "password": "pw",
            "from_email": "bot@example.org",
            "to_email": "ops@example.org",
            "use_tls": True,
        },
    )
    checked_urls: List[str] = []

    def _fake_check(url: str, **_kwargs: Any) -> egress_guard.ValidatedURL:
        checked_urls.append(url)
        return egress_guard.ValidatedURL(url, pinned_ip="93.184.216.34")

    monkeypatch.setattr(egress_guard, "check_public_url_with_ip", _fake_check)
    fake_server = MagicMock()
    monkeypatch.setattr(smtplib, "SMTP", MagicMock(return_value=fake_server))

    res = ptp.send_smtp_email("Test", "Body")
    assert res["status"] == "success"
    assert checked_urls == ["https://smtp.example.org:587"]
    fake_server.send_message.assert_called_once()


def test_save_all_agent_profiles_acquires_profile_ssot_lock(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from archon.core import profiles as prof_mod

    spy = _SpyLock()
    monkeypatch.setattr(prof_mod, "PROFILE_SSOT_LOCK", spy)
    monkeypatch.setattr(prof_mod, "APP_ROOT", str(tmp_path))
    monkeypatch.setattr(prof_mod, "MEMORY_DIR", str(tmp_path / "mem"))
    monkeypatch.setattr(prof_mod, "_sync_hermes_profile_files", lambda _p: None)
    monkeypatch.chdir(tmp_path)

    prof_mod.save_all_agent_profiles([{"id": "tester", "name": "Tester"}])
    assert spy.entries == 1
    assert spy.exits == 1
    written = json.loads((tmp_path / "agent_profiles.json").read_text(encoding="utf-8"))
    assert written == [{"id": "tester", "name": "Tester"}]


def test_squad_pack_import_acquires_profile_ssot_lock(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from archon.core import runtime as rt_mod
    from backend.squad_pack_manager import SquadPackManager

    spy = _SpyLock()
    monkeypatch.setattr(rt_mod, "PROFILE_SSOT_LOCK", spy)
    (tmp_path / "agent_profiles.json").write_text("[]", encoding="utf-8")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", json.dumps({"name": "demo", "version": "1.0"}))
        zf.writestr(
            "agents/agent_profiles.json",
            json.dumps([{"id": "imported_agent", "name": "Imported"}]),
        )

    mgr = SquadPackManager(workspace_dir=str(tmp_path))
    ok, res = mgr.import_pack(buf.getvalue(), conflict_mode="overwrite")
    assert ok is True
    assert res["imported"]["profiles"] == 1
    assert spy.entries == 1
    assert spy.exits == 1


def test_tasks_tables_create_hot_path_indexes(tmp_path: Path) -> None:
    from archon.core.mission_control import _MC_TABLES_INITIALIZED, _ensure_mc_tables
    from backend.tenant_context import init_tenant_db_schema

    mc_db = tmp_path / "mc_kanban.db"
    _MC_TABLES_INITIALIZED.discard(str(mc_db))
    conn = sqlite3.connect(str(mc_db))
    try:
        _ensure_mc_tables(conn)
        mc_indexes = {
            r[0]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='tasks'"
            ).fetchall()
        }
    finally:
        conn.close()
    assert {"idx_tasks_status_created", "idx_tasks_assignee_status", "idx_tasks_project_id"} <= mc_indexes

    tenant_db = tmp_path / "tenant_kanban.db"
    init_tenant_db_schema("kanban.db", str(tenant_db))
    conn2 = sqlite3.connect(str(tenant_db))
    try:
        t_indexes = {
            r[0]
            for r in conn2.execute(
                "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='tasks'"
            ).fetchall()
        }
    finally:
        conn2.close()
    assert {
        "idx_tasks_status_created",
        "idx_tasks_assignee_status",
        "idx_tasks_project_id",
        "idx_tasks_tenant_status",
    } <= t_indexes


def test_watchdog_reaps_stale_trajectories_when_due(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.trajectory_budget as tb_mod
    import watchdog_daemon as wd_mod

    calls: List[int] = []

    def _fake_reap() -> List[str]:
        calls.append(1)
        return ["traj-stale-1"]

    monkeypatch.setattr(tb_mod, "reap_stale_trajectories", _fake_reap)

    daemon = wd_mod.WatchdogDaemon()
    reaped_1 = wd_mod._reap_stale_trajectories_if_due(daemon, interval_s=900.0)
    assert reaped_1 == ["traj-stale-1"]
    assert len(calls) == 1

    # Immediate second call must be throttled
    reaped_2 = wd_mod._reap_stale_trajectories_if_due(daemon, interval_s=900.0)
    assert reaped_2 == []
    assert len(calls) == 1
