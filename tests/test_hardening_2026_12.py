# -*- coding: utf-8 -*-
"""Verifikationstests fuer die Haertungspakete WP-1, WP-2, WP-3, WP-6, D-06 & Free-Tier Dismiss."""

from __future__ import annotations

import asyncio
import inspect
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend import auth_service as auth_mod
from backend import free_tier_radar as ftr

# ---------------------------------------------------------------------------
# WP-2: SSRF in archon/routers/usecase_catalog.py
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "blocked_url",
    [
        "http://127.0.0.1:8090/api/health",
        "http://10.0.0.5/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://localhost:8501/api/settings",
        "http://[::1]:8501/",
        "file:///etc/passwd",
    ],
)
def test_wp2_usecase_catalog_blocks_ssrf_targets(blocked_url: str):
    from archon.routers import usecase_catalog as uc

    with pytest.raises(ValueError):
        uc._assert_public_url(blocked_url)


def test_wp2_usecase_catalog_fetch_delegates_to_safe_http(monkeypatch):
    import utils.safe_http as sh
    from archon.routers import usecase_catalog as uc

    captured = {}

    def _fake_safe_http(url, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return 200, {}, b"<html>ok</html>"

    monkeypatch.setattr(sh, "safe_http_request", _fake_safe_http)
    out = uc._fetch("https://example.com/docs", limit=1024)
    assert out == "<html>ok</html>"
    assert captured["url"] == "https://example.com/docs"
    assert captured["kwargs"]["public_only"] is True
    assert captured["kwargs"]["max_bytes"] == 1024


# ---------------------------------------------------------------------------
# WP-1: Auth-Gate Service-Token Write-Guard & IP-Lockout
# ---------------------------------------------------------------------------


def test_wp1_auth_gate_blocks_readonly_service_token_on_post(monkeypatch):
    from fastapi.responses import JSONResponse
    from starlette.requests import Request

    from archon.middleware.auth_gate import AuthGateDeps, run_auth_gate_middleware

    # Simuliere einen scope-faehigen Checker, bei dem der Token nur read_only hat
    def _scope_checker(request, required_scope=""):
        req_s = str(required_scope or "").strip().lower()
        return req_s in ("", "read_only")

    deps = AuthGateDeps(
        request_has_service_token=_scope_checker,
        auth_unavailable_response=lambda: JSONResponse(status_code=503, content={"error": "unavail"}),
        auth_public_exact=set(),
        auth_public_prefixes=(),
        auth_api_prefixes=("/api/",),
        auth_protected_prefixes=("/api/",),
    )

    monkeypatch.setattr(auth_mod.auth_service, "is_auth_enabled", lambda: True)

    async def _call_next(req):
        return JSONResponse(status_code=200, content={"ok": True})

    def _make_req(method: str, path: str) -> Request:
        return Request({
            "type": "http",
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": path,
            "raw_path": path.encode(),
            "query_string": b"",
            "headers": [(b"x-archon-service-token", b"legacy-ro-token")],
        })

    # GET darf mit read_only durch
    res_get = asyncio.run(run_auth_gate_middleware(_make_req("GET", "/api/settings"), _call_next, deps))
    assert res_get.status_code == 200

    # POST muss am Auth-Gate mit 403 geblockt werden (selbst ohne Router-Dependency)
    res_post = asyncio.run(run_auth_gate_middleware(_make_req("POST", "/api/unprotected-write"), _call_next, deps))
    assert res_post.status_code == 403


def test_wp1_login_ip_lockout_blocks_username_rotation(monkeypatch):
    ip = "203.0.113.77"
    with auth_mod._AUTH_LOCK:
        auth_mod._FAILED_LOGINS.clear()
        auth_mod._FAILED_LOGINS_BY_IP.pop(ip, None)

    monkeypatch.setattr(auth_mod, "_audit_auth_event", lambda *a, **kw: None)
    # _get_db liefert keinen Nutzer -> jeder Login schlaegt fehl
    fake_cur = MagicMock()
    fake_cur.fetchone.return_value = None
    fake_conn = MagicMock()
    fake_conn.cursor.return_value = fake_cur
    fake_conn.__enter__.return_value = fake_conn
    fake_conn.__exit__.return_value = None
    monkeypatch.setattr(auth_mod, "_get_db", lambda: fake_conn)

    svc = auth_mod.AuthService.__new__(auth_mod.AuthService)
    for idx in range(auth_mod._MAX_FAILED_LOGINS_PER_IP):
        assert svc.authenticate(f"rotated_user_{idx}", "wrong", ip_address=ip) is None

    with pytest.raises(PermissionError, match="IP"):
        svc.authenticate("rotated_user_next", "wrong", ip_address=ip)

    with auth_mod._AUTH_LOCK:
        auth_mod._FAILED_LOGINS.clear()
        auth_mod._FAILED_LOGINS_BY_IP.pop(ip, None)


# ---------------------------------------------------------------------------
# WP-6: verify_card_completion via asyncio.to_thread + PROFILE_SSOT_LOCK
# ---------------------------------------------------------------------------


def test_wp6_operations_execution_offloads_verify_card_completion():
    from backend import operations_execution as oe

    src = inspect.getsource(oe._execute_kanban_task_inner)
    assert "await asyncio.to_thread(\n            verify_card_completion" in src or "await asyncio.to_thread(\n                verify_card_completion" in src
    assert "verdict = verify_card_completion(" not in src


def test_wp6_profile_ssot_lock_exists_and_reentrant():
    from archon.core.runtime import PROFILE_SSOT_LOCK

    with PROFILE_SSOT_LOCK:
        with PROFILE_SSOT_LOCK:
            assert True


# ---------------------------------------------------------------------------
# D-06: RBAC-Symmetrie in archon/routers/operations_dunning.py
# ---------------------------------------------------------------------------


def test_d06_dunning_write_routes_enforce_admin_rbac(monkeypatch):
    from archon.routers import _rbac
    from archon.routers import operations_dunning as od

    monkeypatch.setattr(_rbac, "_checker", None)
    monkeypatch.setattr(od, "require_admin_or_503", _rbac.require_admin_or_503)

    app = FastAPI()
    app.include_router(od.router)
    app.dependency_overrides[od._forbid_viewer_writes] = lambda: None
    client = TestClient(app)

    r1 = client.post("/dunning/invoices", json={"customer_name": "ACME", "amount_net": 100.0})
    r2 = client.post("/dunning/draft", json={"invoice_id": "INV-1", "level": 1})
    # Ohne Admin-Session muessen beide fail-closed sperren (401/403/503)
    assert r1.status_code in (401, 403, 503)
    assert r2.status_code in (401, 403, 503)


# ---------------------------------------------------------------------------
# Free-Tier-Radar Dismiss & Restore
# ---------------------------------------------------------------------------


def test_free_tier_dismiss_persists_across_scans_and_can_restore(tmp_path):
    state_file = str(tmp_path / "ft_dismiss.json")
    oc_payload = {
        "data": [
            {
                "id": "big-pickle",
                "name": "Big Pickle",
                "release_date": "2025-10-17",
                "limit": {"context": 200000},
                "cost": {"text": {"input": {"price": 0}, "output": {"price": 0}}},
            },
            {
                "id": "seaglass-alpha-free",
                "name": "Seaglass Alpha Free",
                "release_date": "2026-11-26",
                "limit": {"context": 1048576},
                "cost": {"text": {"input": {"price": 0}, "output": {"price": 0}}},
            },
        ]
    }
    empty_json: dict[str, list] = {"data": []}

    def _fetch(url: str, timeout: float = 15.0):
        return oc_payload if "opencode.ai" in url else empty_json

    def _empty_html(_u: str, _t: float = 15.0) -> str:
        return ""

    s1 = ftr.run_free_tier_scan(force=True, state_file=state_file, fetcher=_fetch, html_fetcher=_empty_html)
    assert {m["model_id"] for m in s1["models"]} == {"big-pickle", "seaglass-alpha-free"}

    # Big Pickle ausblenden -> sofort weg
    s2 = ftr.dismiss_free_tier_item("opencode_zen::big-pickle", state_file=state_file)
    assert {m["model_id"] for m in s2["models"]} == {"seaglass-alpha-free"}
    assert s2["counts"]["dismissed"] == 1

    # Auch nach erneutem Scan bleibt Big Pickle dauerhaft weg
    s3 = ftr.run_free_tier_scan(force=True, state_file=state_file, fetcher=_fetch, html_fetcher=_empty_html)
    assert {m["model_id"] for m in s3["models"]} == {"seaglass-alpha-free"}
    assert s3["counts"]["dismissed"] == 1

    # Wiederherstellen -> erscheint beim naechsten Scan wieder
    ftr.restore_dismissed_free_tier_items(state_file=state_file)
    s4 = ftr.run_free_tier_scan(force=True, state_file=state_file, fetcher=_fetch, html_fetcher=_empty_html)
    assert {m["model_id"] for m in s4["models"]} == {"big-pickle", "seaglass-alpha-free"}
    assert s4["counts"]["dismissed"] == 0


# ---------------------------------------------------------------------------
# B-02: Memory-DoS-Schutz auf Upload-Endpunkten (read_upload_capped)
# ---------------------------------------------------------------------------


def test_b02_read_upload_capped_reads_at_most_limit_plus_one():
    from fastapi import HTTPException

    from archon.core.runtime import read_upload_capped

    class _FakeUpload:
        def __init__(self, total_size: int):
            self.total_size = total_size
            self.requested_sizes: list[int] = []

        async def read(self, size: int = -1) -> bytes:
            self.requested_sizes.append(size)
            n = self.total_size if size < 0 else min(self.total_size, size)
            return b"x" * n

    ok_file = _FakeUpload(100)
    data = asyncio.run(read_upload_capped(ok_file, max_bytes=100))
    assert len(data) == 100
    assert ok_file.requested_sizes == [101]

    huge_file = _FakeUpload(10_000_000)
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(read_upload_capped(huge_file, max_bytes=1024))
    assert exc_info.value.status_code == 413
    # Darf niemals die vollen 10 MB einlesen
    assert huge_file.requested_sizes == [1025]


def test_b02_no_uncapped_upload_read_in_routers():
    from pathlib import Path

    routers_dir = Path(__file__).resolve().parents[1] / "archon" / "routers"
    offenders = []
    for py_file in sorted(routers_dir.glob("*.py")):
        src = py_file.read_text(encoding="utf-8")
        if "await file.read()" in src:
            offenders.append(py_file.name)
    assert offenders == [], f"Ungekappte UploadFile.read()-Aufrufe gefunden: {offenders}"


# ---------------------------------------------------------------------------
# B-03 & B-04: Input-Grenzen auf POST /api/kanban und PassthroughBody
# ---------------------------------------------------------------------------


def test_b03_kanban_rejects_oversized_array_and_non_list(monkeypatch):
    from archon.routers import kanban as kb

    app = FastAPI()
    app.include_router(kb.router)
    app.dependency_overrides[kb._forbid_viewer_writes] = lambda: None
    client = TestClient(app)

    # Nicht-Array -> 422
    r_obj = client.post("/api/kanban", json={"not": "a list"})
    assert r_obj.status_code == 422

    # Zu viele Karten -> 413
    monkeypatch.setattr(kb, "MAX_KANBAN_CARDS", 3)
    r_many = client.post("/api/kanban", json=[{"id": f"t{i}", "title": "ok"} for i in range(4)])
    assert r_many.status_code == 413

    # Ueberlanges Titel-Feld -> 422
    r_title = client.post("/api/kanban", json=[{"id": "t1", "title": "x" * 1500}])
    assert r_title.status_code == 422


def test_b04_passthrough_body_bounds_and_deal_value_validation():
    from pydantic import ValidationError

    from archon.routers._validated_body import PassthroughBody
    from archon.routers.deals import DealSaveBody

    # Tiefe Verschachtelung -> ValidationError (422)
    nested: dict = {}
    cur = nested
    for _ in range(25):
        cur["a"] = {}
        cur = cur["a"]
    with pytest.raises(ValidationError):
        PassthroughBody.model_validate(nested)

    # deal_value='abc' -> ValidationError (422 statt 500)
    with pytest.raises(ValidationError):
        DealSaveBody.model_validate({"title": "Test", "deal_value": "abc"})

    # Gueltiges Deal-Objekt mit zusaetzlichen Feldern bleibt erlaubt
    ok = DealSaveBody.model_validate({"title": "Test", "deal_value": 42000.5, "custom_tag": "vip"})
    assert ok.deal_value == 42000.5


def test_wp7_api_surface_telemetry_persists_and_audits(tmp_path):
    """WP-7: Telemetry persists route hits atomically and gates removal on observation window."""
    from types import SimpleNamespace

    from backend.api_surface_telemetry import ApiSurfaceTelemetry, build_audit_report

    state_file = tmp_path / "api_surface_usage.json"
    tel = ApiSurfaceTelemetry(state_path=state_file)
    tel.record_hit("GET", "/api/v1/watchdog/free-tier", 200)
    tel.record_hit("GET", "/api/v1/watchdog/free-tier", 200)
    tel.record_hit("POST", "/api/v1/watchdog/free-tier/scan", 403)
    tel.record_hit("GET", "/static/app.js", 200)  # ignored (non-/api)
    assert tel.flush_now() is True
    assert state_file.is_file()

    # Reload into fresh instance -> counts survive restarts
    tel2 = ApiSurfaceTelemetry(state_path=state_file)
    snap = tel2.snapshot()
    assert snap["route_count"] == 2
    assert snap["routes"]["GET /api/v1/watchdog/free-tier"]["hits"] == 2
    assert snap["routes"]["POST /api/v1/watchdog/free-tier/scan"]["status_4xx"] == 1

    fake_routes = [
        SimpleNamespace(path="/api/v1/watchdog/free-tier", methods={"GET"}, deprecated=False, tags=[]),
        SimpleNamespace(path="/api/v2/content-machine/overview", methods={"GET"}, deprecated=True, tags=[]),
    ]
    report = build_audit_report(fake_routes, telemetry=tel2, min_observation_days=30)
    assert report["total_api_routes"] == 2
    assert report["live_active_count"] == 1
    assert report["deprecated_count"] == 1
    assert report["zero_usage_candidate_count"] == 1
    assert report["ready_for_removal"] is False


def test_wp7_content_machine_routes_marked_deprecated():
    """WP-7: Unreferenced /api/v2/content-machine/* routes carry OpenAPI deprecated=True."""
    from archon.routers.content_machine import router

    cm_routes = [r for r in router.routes if getattr(r, "path", "").startswith("/api/v2/content-machine/")]
    assert len(cm_routes) >= 25
    assert all(bool(getattr(r, "deprecated", False)) for r in cm_routes)
    db_routes = [r for r in router.routes if getattr(r, "path", "").startswith("/api/v2/system/db-consolidation/")]
    assert len(db_routes) == 2
    assert all(not bool(getattr(r, "deprecated", False)) for r in db_routes)


def test_single_writer_profiles_ssot_thread_safe(tmp_path):
    """Single-Writer SSOT: concurrent mutate_agent_profiles_ssot calls lose zero updates."""
    import json
    import threading

    from archon.core.profiles_ssot import mutate_agent_profiles_ssot

    ssot = tmp_path / "agent_profiles.json"
    initial = [{"id": f"agent_{i}", "status": "standby", "counter": 0} for i in range(10)]
    ssot.write_text(json.dumps(initial), encoding="utf-8")

    errors: list[Exception] = []

    def worker(idx: int) -> None:
        try:
            for _ in range(5):
                def _bump(items):
                    for item in items:
                        if item.get("id") == f"agent_{idx}":
                            item["counter"] = int(item.get("counter", 0)) + 1
                            item["status"] = "active"
                            return True
                    return False

                assert mutate_agent_profiles_ssot(_bump, path=str(ssot)) is True
        except Exception as exc:
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert not errors
    final = json.loads(ssot.read_text(encoding="utf-8"))
    assert len(final) == 10
    assert all(p["counter"] == 5 and p["status"] == "active" for p in final)

    # No-op mutator skips backup and returns False
    backup_calls = 0

    def _fake_backup(*_a, **_kw):
        nonlocal backup_calls
        backup_calls += 1

    assert mutate_agent_profiles_ssot(lambda _items: False, path=str(ssot), backup_fn=_fake_backup) is False
    assert backup_calls == 0

    # Replacement list deletes a profile cleanly with backup
    assert mutate_agent_profiles_ssot(
        lambda items: [p for p in items if p.get("id") != "agent_0"],
        path=str(ssot),
        backup_fn=_fake_backup,
    ) is True
    assert backup_calls == 1
    after_del = json.loads(ssot.read_text(encoding="utf-8"))
    assert len(after_del) == 9
    assert all(p["id"] != "agent_0" for p in after_del)

