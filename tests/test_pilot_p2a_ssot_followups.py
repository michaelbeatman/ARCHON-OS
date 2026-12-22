"""Arbeitspaket 2, Teil A: Nacharbeiten aus Paket 1 (SSOT-Konsistenz bei schreibgeschuetztem APP_ROOT).

Prueft alle drei Stellen:
1. archon/routers/hermes_profiles.py (api_set_hermes_profile_model) nutzt mutate_agent_profiles_ssot.
2. archon/routers/hermes_config.py (globaler Profil-Sync) nutzt mutate_agent_profiles_ssot,
   synchronisiert das Organigramm und invalidiert den Cache auch bei schreibgeschuetztem APP_ROOT.
3. archon/routers/agent_chat.py (load_profiles_list) nutzt get_agent_profiles_ssot_path und
   liest aktivierte Profile aus der beschreibbaren Datei statt aus der schreibgeschuetzten.
"""
from __future__ import annotations

import errno
import json
import os
import stat
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import yaml


def _setup_ro_app_rw_data(tmp_path: Path, monkeypatch):
    app_dir = tmp_path / "app"
    data_dir = tmp_path / "data"
    profiles_dir = data_dir / "hermes_profiles"
    app_dir.mkdir()
    data_dir.mkdir()
    profiles_dir.mkdir()

    initial_profiles = [
        {
            "id": "research_scout",
            "name": "Research Scout",
            "status": "inactive",
            "provider": "omniroute",
            "model": "auto/best-free",
            "reasoning_level": "medium",
        }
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
    monkeypatch.setattr(runtime_mod, "atomic_write_json", _ro_guarded_atomic_write)
    monkeypatch.setattr(ssot_mod, "APP_ROOT", str(app_dir))
    monkeypatch.setattr(ssot_mod, "MEMORY_DIR", str(data_dir))
    monkeypatch.setattr(ssot_mod, "atomic_write_json", _ro_guarded_atomic_write)
    monkeypatch.setattr(profiles_mod, "APP_ROOT", str(app_dir))
    monkeypatch.setattr(profiles_mod, "MEMORY_DIR", str(data_dir))
    monkeypatch.setattr(profiles_mod, "get_primary_hermes_profiles_dir", lambda: str(profiles_dir))
    monkeypatch.setattr(profiles_mod, "get_hermes_profiles_base_dirs", lambda: [str(profiles_dir)])

    return app_dir, data_dir, profiles_dir


def test_set_profile_model_writes_to_writable_ssot(tmp_path, monkeypatch):
    """hermes_profiles.api_set_hermes_profile_model schreibt via mutate_agent_profiles_ssot in MEMORY_DIR."""
    from archon.routers import _rbac as rbac_module
    from archon.routers import hermes_profiles

    app_dir, data_dir, profiles_dir = _setup_ro_app_rw_data(tmp_path, monkeypatch)
    fake_api_provider = SimpleNamespace(set_profile_model=lambda pid, mod, provider="": {"ok": True})
    monkeypatch.setitem(sys.modules, "api_provider", fake_api_provider)
    monkeypatch.setattr(hermes_profiles, "get_hermes_profiles_base_dirs", lambda: [str(profiles_dir)])

    prev_checker = rbac_module._checker
    rbac_module.configure(require_admin=lambda request: {"role": "admin"})
    try:
        resp = hermes_profiles.api_set_hermes_profile_model(
            SimpleNamespace(headers={}),
            "research_scout",
            hermes_profiles.SetProfileModelRequest(
                provider="openrouter",
                model="openrouter/mistralai/mistral-5-flash",
                reasoning_level="high",
            ),
        )
        assert resp["status"] == "ok"
        data_ssot = data_dir / "agent_profiles.json"
        assert data_ssot.exists(), "agent_profiles.json wurde nicht im beschreibbaren Datenordner geschrieben"
        persisted = json.loads(data_ssot.read_text(encoding="utf-8"))
        rec = next(p for p in persisted if p["id"] == "research_scout")
        assert rec["model"] == "openrouter/mistralai/mistral-5-flash"
        assert rec["provider"] == "openrouter"
        assert rec["reasoning_level"] == "high"
    finally:
        rbac_module._checker = prev_checker
        os.chmod(app_dir / "agent_profiles.json", stat.S_IWRITE | stat.S_IREAD)


def test_hermes_config_profile_sync_uses_writable_ssot_and_syncs_org_and_cache(tmp_path, monkeypatch):
    """hermes_config.api_save_hermes_settings schreibt SSOT in MEMORY_DIR, synct Org-Chart und leert Cache."""
    from archon.routers import _rbac as rbac_module
    from archon.routers import hermes_config

    app_dir, data_dir, profiles_dir = _setup_ro_app_rw_data(tmp_path, monkeypatch)
    prof_dir = profiles_dir / "research_scout"
    prof_dir.mkdir(parents=True)
    cfg_path = prof_dir / "config.yaml"
    prof_yaml = prof_dir / "profile.yaml"
    cfg_path.write_text(yaml.safe_dump({"model": {"default": "old", "provider": "omniroute"}}), encoding="utf-8")
    prof_yaml.write_text(yaml.safe_dump({"id": "research_scout", "model": "old", "provider": "omniroute"}), encoding="utf-8")

    monkeypatch.setattr(hermes_config, "APP_ROOT", str(app_dir))
    monkeypatch.setattr(hermes_config, "_safe_config_target", lambda p: str(cfg_path))
    monkeypatch.setattr(hermes_config, "_get_hermes_config_paths", lambda: (str(cfg_path), [str(cfg_path)]))

    sync_org_mock = mock.MagicMock()
    invalidate_mock = mock.MagicMock()
    monkeypatch.setattr(hermes_config, "invalidate_hermes_profiles_cache", invalidate_mock)
    orig_deps = dict(hermes_config._DEPS)
    hermes_config._DEPS["_sync_org_hierarchy_node"] = sync_org_mock

    prev_checker = rbac_module._checker
    rbac_module.configure(require_admin=lambda request: {"role": "admin"})
    try:
        # Schreibversuch direkt ins read-only app_dir blockieren (wie EROFS im Container)
        real_open = open
        app_dir_abs = os.path.abspath(str(app_dir))

        def _ro_open(file, mode="r", *args, **kwargs):
            if any(m in mode for m in ("w", "a", "x", "+")):
                abs_f = os.path.abspath(str(file))
                if abs_f.startswith(app_dir_abs + os.sep):
                    raise OSError(errno.EROFS, "Read-only file system", str(file))
            return real_open(file, mode, *args, **kwargs)

        monkeypatch.setattr("builtins.open", _ro_open)
        req_payload = {
            "config_path": str(cfg_path),
            "settings": {
                "model_default": "openrouter/mistralai/mistral-5-flash",
                "model_provider": "openrouter",
                "reasoning_effort": "medium",
            },
        }
        resp = hermes_config.api_save_hermes_form_config(SimpleNamespace(headers={}), req_payload)
        assert resp["status"] == "success"

        data_ssot = data_dir / "agent_profiles.json"
        assert data_ssot.exists(), "hermes_config schrieb nicht in den beschreibbaren Datenordner"
        persisted = json.loads(data_ssot.read_text(encoding="utf-8"))
        rec = next(p for p in persisted if p["id"] == "research_scout")
        assert rec["model"] == "openrouter/mistralai/mistral-5-flash"
        assert rec["provider"] == "openrouter"
        sync_org_mock.assert_called_once()
        invalidate_mock.assert_called_once()
    finally:
        rbac_module._checker = prev_checker
        hermes_config._DEPS.clear()
        hermes_config._DEPS.update(orig_deps)
        os.chmod(app_dir / "agent_profiles.json", stat.S_IWRITE | stat.S_IREAD)


def test_agent_chat_load_profiles_list_reads_writable_ssot(tmp_path, monkeypatch):
    """agent_chat.load_profiles_list liest die beschreibbare SSOT statt der schreibgeschuetzten APP_ROOT-Datei."""
    from archon.routers import agent_chat

    app_dir, data_dir, _ = _setup_ro_app_rw_data(tmp_path, monkeypatch)
    # Aktiviertes Profil liegt in MEMORY_DIR/agent_profiles.json, APP_ROOT hat noch inactive
    (data_dir / "agent_profiles.json").write_text(
        json.dumps([{"id": "research_scout", "name": "Research Scout", "status": "active"}]),
        encoding="utf-8",
    )

    fake_main = SimpleNamespace(__file__=str(app_dir / "main.py"))
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: fake_main)
    monkeypatch.setattr(agent_chat, "MEMORY_DIR", str(data_dir))
    monkeypatch.setattr(agent_chat, "WORKSPACE_DIR", str(tmp_path / "workspace"))
    agent_chat._PROFILES_LIST_CACHE["sig"] = None
    agent_chat._PROFILES_LIST_CACHE["data"] = []

    try:
        profiles = agent_chat.load_profiles_list()
        rec = next(p for p in profiles if p["id"] == "research_scout")
        assert rec["status"] == "active", "load_profiles_list las die veraltete schreibgeschuetzte APP_ROOT-Datei"
    finally:
        os.chmod(app_dir / "agent_profiles.json", stat.S_IWRITE | stat.S_IREAD)
