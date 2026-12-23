"""Arbeitspaket 1 (Kurzvideo-Pilot): Team aktivieren im schreibgeschuetzten Container.

Stellt nach:
- Programmordner (APP_ROOT) ist schreibgeschuetzt (wie /app im read_only-Container).
- Datenordner (MEMORY_DIR) ist beschreibbar (wie /opt/data im Container).
- Ein Profil ist initial ``inactive``.

Prueft:
1. ``_set_agent_profile_status`` schreibt ueber ``profiles_ssot.py`` in die
   beschreibbare Datei im Datenordner statt an ``APP_ROOT/agent_profiles.json``
   zu scheitern; ``api_get_hermes_profiles`` liest denselben neuen Status.
2. ``gateway._update_profile_status`` nutzt denselben SSOT-Pfad statt des
   fehlenden ``agent_workspace/agent_profiles.json``.
3. Scheitert die Persistierung, steht der Grund in der HTTP-Antwort statt nur
   im Log.
4. ``delegation._execute_delegation`` meldet ``INACTIVE_TARGET`` fuer inaktive
   Profile und behaelt ``DEPRECATED_TARGET`` fuer wirklich veraltete Profile.
"""
from __future__ import annotations

import asyncio
import errno
import json
import os
import stat
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import pytest
from fastapi import HTTPException
from fastapi.responses import JSONResponse


def _make_ro_app_and_rw_data(tmp_path: Path, monkeypatch):
    """Legt schreibgeschuetzten APP_ROOT und beschreibbares MEMORY_DIR an."""
    app_dir = tmp_path / "app"
    data_dir = tmp_path / "data"
    workspace_dir = tmp_path / "agent_workspace"
    profiles_dir = data_dir / "hermes_profiles"
    app_dir.mkdir()
    data_dir.mkdir()
    workspace_dir.mkdir()
    profiles_dir.mkdir()

    initial_profiles = [
        {"id": "default", "name": "Hermes Default", "status": "active", "tools": ["web_search"]},
        {"id": "video_editor", "name": "Video Editor", "person_name": "Klara Schnitt", "status": "inactive", "tools": ["web_search"]},
        {"id": "legacy_bot", "name": "Legacy Bot", "status": "deprecated", "tools": []},
    ]
    app_ssot = app_dir / "agent_profiles.json"
    app_ssot.write_text(json.dumps(initial_profiles, indent=2), encoding="utf-8")
    os.chmod(app_ssot, stat.S_IREAD)

    real_access = os.access
    app_dir_abs = os.path.abspath(str(app_dir))
    app_ssot_abs = os.path.abspath(str(app_ssot))

    def _fake_access(path, mode, *args, **kwargs):
        abs_p = os.path.abspath(str(path))
        if (mode & os.W_OK) and (abs_p == app_dir_abs or abs_p == app_ssot_abs or abs_p.startswith(app_dir_abs + os.sep)):
            return False
        return real_access(path, mode, *args, **kwargs)

    import archon.core.orchestration as orch
    import archon.core.profiles as profiles_mod
    import archon.core.profiles_ssot as ssot_mod
    import archon.core.runtime as runtime_mod

    real_atomic_write = runtime_mod.atomic_write_json

    def _ro_guarded_atomic_write(path, data, *args, **kwargs):
        abs_p = os.path.abspath(str(path))
        if abs_p == app_ssot_abs or abs_p.startswith(app_dir_abs + os.sep):
            raise OSError(errno.EROFS, "Read-only file system", str(path))
        return real_atomic_write(path, data, *args, **kwargs)

    monkeypatch.setattr(os, "access", _fake_access)
    monkeypatch.setattr(runtime_mod, "APP_ROOT", str(app_dir))
    monkeypatch.setattr(runtime_mod, "MEMORY_DIR", str(data_dir))
    monkeypatch.setattr(ssot_mod, "APP_ROOT", str(app_dir))
    monkeypatch.setattr(ssot_mod, "MEMORY_DIR", str(data_dir))
    monkeypatch.setattr(ssot_mod, "atomic_write_json", _ro_guarded_atomic_write)
    monkeypatch.setattr(orch, "APP_ROOT", str(app_dir))
    monkeypatch.setattr(profiles_mod, "APP_ROOT", str(app_dir))
    monkeypatch.setattr(profiles_mod, "MEMORY_DIR", str(data_dir))
    monkeypatch.setattr(profiles_mod, "get_primary_hermes_profiles_dir", lambda: str(profiles_dir))
    monkeypatch.setattr(profiles_mod, "get_hermes_profiles_base_dirs", lambda: [str(profiles_dir)])
    profiles_mod.invalidate_hermes_profiles_cache()

    return app_dir, data_dir, workspace_dir


def test_activate_inactive_profile_with_readonly_app_dir(tmp_path, monkeypatch):
    """_set_agent_profile_status aktiviert ein inaktives Profil im beschreibbaren Datenordner."""
    import archon.core.orchestration as orch
    import archon.core.profiles as profiles_mod

    app_dir, data_dir, _ = _make_ro_app_and_rw_data(tmp_path, monkeypatch)

    try:
        ok = orch._set_agent_profile_status("video_editor", "active", "task-pilot-1")
        assert ok is True, "Aktivierung scheiterte bei schreibgeschuetztem APP_ROOT"

        data_ssot = data_dir / "agent_profiles.json"
        assert data_ssot.exists(), "Beschreibbare agent_profiles.json im Datenordner wurde nicht angelegt"
        persisted = json.loads(data_ssot.read_text(encoding="utf-8"))
        rec = next(p for p in persisted if p["id"] == "video_editor")
        assert rec["status"] == "active"
        assert rec["current_task_id"] == "task-pilot-1"

        # Lesen muss exakt dieselbe beschreibbare Datei treffen
        profiles_mod.invalidate_hermes_profiles_cache()
        loaded = profiles_mod.api_get_hermes_profiles()
        loaded_rec = next(p for p in loaded if p["id"] == "video_editor")
        assert loaded_rec["status"] == "active"
    finally:
        os.chmod(app_dir / "agent_profiles.json", stat.S_IWRITE | stat.S_IREAD)


def test_gateway_update_profile_status_uses_canonical_ssot(tmp_path, monkeypatch):
    """gateway._update_profile_status schreibt in die kanonische SSOT statt ins fehlende agent_workspace."""
    from archon.routers import gateway

    app_dir, data_dir, workspace_dir = _make_ro_app_and_rw_data(tmp_path, monkeypatch)
    fake_main = SimpleNamespace(WORKSPACE_DIR=str(workspace_dir))
    monkeypatch.setattr(gateway, "get_provider", lambda name: fake_main)

    try:
        updated = gateway._update_profile_status("video_editor", "active")
        assert updated is True

        data_ssot = data_dir / "agent_profiles.json"
        assert data_ssot.exists()
        persisted = json.loads(data_ssot.read_text(encoding="utf-8"))
        rec = next(p for p in persisted if p["id"] == "video_editor")
        assert rec["status"] == "active"
    finally:
        os.chmod(app_dir / "agent_profiles.json", stat.S_IWRITE | stat.S_IREAD)


def test_activation_failure_surfaces_reason_in_response(tmp_path, monkeypatch):
    """Scheitert das Speichern der Aktivierung, steht der Grund in der HTTP-Antwort."""
    from archon.routers import gateway, hermes_profiles
    from archon.routers import _rbac as rbac_module

    # 1. Gateway /start meldet Fehler als HTTPException mit Grund
    fake_main = SimpleNamespace(
        _run_docker_exec=lambda cmd: (0, "started", ""),
        _load_gateway_config=lambda: {"active_gateways": {}, "last_used": {}},
        _save_gateway_config=lambda cfg: None,
        _update_profile_status=mock.Mock(side_effect=OSError(errno.EROFS, "Read-only file system")),
    )
    monkeypatch.setattr(gateway, "get_provider", lambda name: fake_main)
    monkeypatch.setattr(gateway, "_require_admin", lambda req: None)

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(gateway.api_gateway_start(SimpleNamespace(headers={}), gateway.GatewayStartRequest(profile_id="video_editor")))
    assert exc_info.value.status_code == 500
    assert "Read-only file system" in str(exc_info.value.detail)

    # 2. /api/hermes/profiles/{id}/status meldet Speicherfehler in der JSONResponse
    prev_checker = rbac_module._checker
    rbac_module.configure(require_admin=lambda request: {"role": "admin"})
    orig_get_profiles = hermes_profiles.api_get_hermes_profiles
    orig_deps = dict(hermes_profiles._DEPS)
    try:
        hermes_profiles.api_get_hermes_profiles = lambda: [
            {"id": "video_editor", "name": "Video Editor", "status": "inactive"}
        ]
        hermes_profiles.configure(
            save_all_agent_profiles=mock.Mock(side_effect=OSError(errno.EROFS, "Read-only file system")),
            _sync_org_hierarchy_node=mock.MagicMock(),
            invalidate_paperclip_agents_cache=mock.MagicMock(),
        )
        resp = hermes_profiles.api_update_hermes_profile_status(
            SimpleNamespace(headers={}),
            "video_editor",
            hermes_profiles.ProfileStatusUpdate(status="active"),
        )
        assert isinstance(resp, JSONResponse)
        assert resp.status_code == 500
        body = json.loads(resp.body.decode("utf-8"))
        assert body["status"] == "error"
        assert "Read-only file system" in body["message"]
    finally:
        rbac_module._checker = prev_checker
        hermes_profiles.api_get_hermes_profiles = orig_get_profiles
        hermes_profiles._DEPS.clear()
        hermes_profiles._DEPS.update(orig_deps)


def test_delegation_distinguishes_inactive_vs_deprecated_target(tmp_path, monkeypatch):
    """Inaktive Ziele liefern INACTIVE_TARGET, veraltete weiterhin DEPRECATED_TARGET."""
    import backend.trajectory_budget as tb
    from archon.core import delegation

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "t.db"))
    profiles = [
        {"id": "default", "status": "active"},
        {"id": "video_editor", "status": "inactive", "tools": ["web_search"]},
        {"id": "aggregation_lisa", "status": "deprecated", "tools": []},
    ]
    monkeypatch.setattr(delegation, "api_get_hermes_profiles", lambda: profiles)
    monkeypatch.setattr(delegation, "_resolve_target_agent_id", lambda target, profs: (target, ""))
    monkeypatch.setattr(delegation, "_check_delegation_permission", lambda a, b: (True, "APEX"))

    # Stufe-1-Profile wecken inaktive Ziele selbst (tests/test_stufe1_kader.py), alle anderen nicht.
    out_inactive = delegation._execute_delegation(
        "team_lead",
        {"ziel_agent": "video_editor", "auftrag": "Schneide das Kurzvideo"},
        "provider",
        {},
        "parent-session-inactive",
    )
    assert "DELEGATION BLOCKIERT" in str(out_inactive)
    assert "INACTIVE_TARGET" in str(out_inactive)
    assert "DEPRECATED_TARGET" not in str(out_inactive)
    assert str(getattr(out_inactive, "block_kind", "")) == "inactive_target"

    out_deprecated = delegation._execute_delegation(
        "default",
        {"ziel_agent": "aggregation_lisa", "auftrag": "Fasse zusammen"},
        "provider",
        {},
        "parent-session-deprecated",
    )
    assert "DELEGATION BLOCKIERT" in str(out_deprecated)
    assert "DEPRECATED_TARGET" in str(out_deprecated)
    assert str(getattr(out_deprecated, "block_kind", "")) == "deprecated_target"
