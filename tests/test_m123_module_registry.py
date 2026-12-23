"""M123 Core / Addon / Alpha Modul-Registry: Unit- & API-Tests."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers.plugins import router as plugins_router
from backend.module_registry import (
    MODULE_CATALOG,
    is_module_enabled,
    list_modules,
    set_module_enabled,
)


def test_core_modules_cannot_be_disabled(tmp_path, monkeypatch):
    settings = str(tmp_path / "settings.json")
    monkeypatch.setenv("ARCHON_CORE_ONLY", "1")
    monkeypatch.delenv("ARCHON_ENABLED_MODULES", raising=False)

    for mod_id, meta in MODULE_CATALOG.items():
        if meta["tier"] == "core":
            assert is_module_enabled(mod_id, settings_path=settings) is True
            with pytest.raises(ValueError):
                set_module_enabled(mod_id, False, settings_path=settings)
        else:
            assert is_module_enabled(mod_id, settings_path=settings) is False


def test_addon_and_alpha_modules_toggle_persistently(tmp_path, monkeypatch):
    monkeypatch.delenv("ARCHON_CORE_ONLY", raising=False)
    monkeypatch.delenv("ARCHON_DISABLED_MODULES", raising=False)
    monkeypatch.delenv("ARCHON_ENABLED_MODULES", raising=False)
    settings = str(tmp_path / "settings.json")

    # Der ERP-Bereich ruht ab Werk (M150).
    assert is_module_enabled("erp_alpha", settings_path=settings) is False
    res = set_module_enabled("erp_alpha", True, settings_path=settings)
    assert res["enabled"] is True
    assert is_module_enabled("erp_alpha", settings_path=settings) is True

    res2 = set_module_enabled("erp_alpha", False, settings_path=settings)
    assert res2["enabled"] is False
    assert is_module_enabled("erp_alpha", settings_path=settings) is False


def test_modules_api_list_and_locked_core_guard(tmp_path, monkeypatch):
    import backend.module_registry as mr

    settings = str(tmp_path / "settings.json")
    monkeypatch.setattr(mr, "SETTINGS_PATH", settings)
    monkeypatch.delenv("ARCHON_CORE_ONLY", raising=False)

    app = FastAPI()
    app.include_router(plugins_router)
    app.dependency_overrides[_forbid_viewer_writes] = lambda: None
    client = TestClient(app)

    r_list = client.get("/api/v1/modules")
    assert r_list.status_code == 200
    mods = r_list.json()["modules"]
    ids = {m["id"] for m in mods}
    assert {"orchestration_kernel", "governance_security", "erp_alpha", "ai_boardroom"} <= ids

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr("archon.routers.plugins.require_admin_or_503", lambda req: None)
        r_core = client.post("/api/v1/modules/orchestration_kernel/toggle", json={"enable": False})
        assert r_core.status_code == 400
        assert r_core.json()["detail"]["code"] == "core_module_locked"
        r_ok = client.post("/api/v1/modules/css_live_studio/toggle", json={"enable": False})
        assert r_ok.status_code == 200
        assert r_ok.json()["enabled"] is False
        assert any(m["id"] == "css_live_studio" and not m["enabled"] for m in list_modules(settings_path=settings))
