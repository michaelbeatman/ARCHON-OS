# -*- coding: utf-8 -*-
"""M2: gelockte, atomare Vault-Schreiber (containers, hygiene) und Key-0600."""
import json
import os
import stat

import pytest

import archon.routers.containers as containers
import backend.offline_memory_vault as omv
import backend.tenant_context as tc
import backend.vault_hygiene as vh
from backend.process_lock import try_acquire_loop_lock


def test_m2_container_settings_uses_locked_tenant_vault_writer(tmp_path, monkeypatch):
    monkeypatch.setattr(containers, "CONFIG_FILE", str(tmp_path / "global_agent_configs.json"))
    monkeypatch.setattr(tc.tenant_context, "get_active_tenant_id", lambda: "m2")
    monkeypatch.setattr(
        tc,
        "resolve_vault_dir",
        lambda tenant_id=None, root=None, create=True: str(tmp_path / "vault" / "m2"),
    )
    target = tmp_path / "vault" / "m2" / "agent_configs.json"

    lock = try_acquire_loop_lock("vault_write", timeout=5.0)
    assert lock is not None
    try:
        with pytest.raises(Exception):
            containers.save_agent_config("agent-a", {"web_ui_port": 8082})
    finally:
        lock.release()
    assert not target.exists()

    containers.save_agent_config("agent-a", {"web_ui_port": 8082})
    assert json.loads(target.read_text(encoding="utf-8")) == {
        "agent-a": {"web_ui_port": 8082}
    }


def test_m2_container_settings_propagates_write_failure(monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("vault_write failed")

    monkeypatch.setattr(containers, "save_agent_config", broken)
    monkeypatch.setattr(containers, "require_admin_or_503", lambda request: None)
    with pytest.raises(Exception) as exc:
        containers.save_container_settings(object(), "agent-a", {"web_ui_port": 8082})
    assert getattr(exc.value, "status_code", None) == 500


def test_m2_vault_hygiene_index_is_tenant_scoped_and_locked(tmp_path, monkeypatch):
    monkeypatch.setattr(vh, "get_vault_path", lambda: str(tmp_path / "global_vault"))
    monkeypatch.setattr(tc.tenant_context, "get_active_tenant_id", lambda: "m2")
    monkeypatch.setattr(
        tc,
        "resolve_vault_dir",
        lambda tenant_id=None, root=None, create=True: str(tmp_path / "tenant_vault" / "m2"),
    )
    target = (
        tmp_path / "tenant_vault" / "m2" / "01_PROJEKTE" / "_MOC_Projekt_Index.md"
    )

    lock = try_acquire_loop_lock("vault_write", timeout=5.0)
    assert lock is not None
    try:
        result = vh.generate_vault_index_and_hygiene()
    finally:
        lock.release()
    assert result["status"] == "error"
    assert not target.exists()

    result = vh.generate_vault_index_and_hygiene()
    assert result["status"] == "success"
    assert target.is_file()


def test_m2_existing_vault_key_is_forced_to_0600(tmp_path, monkeypatch):
    monkeypatch.delenv("COMPARTMENT_VAULT_KEY", raising=False)
    key_path = tmp_path / "compartment.key"
    key_path.write_bytes(b"K" * 32)
    os.chmod(key_path, 0o644)
    chmod_calls = []
    real_chmod = os.chmod

    def track_chmod(path, mode):
        chmod_calls.append((str(path), mode))
        return real_chmod(path, mode)

    monkeypatch.setattr(omv.os, "chmod", track_chmod)

    key = omv.load_or_create_vault_key(key_path=str(key_path), tenant_id="m2")

    assert key == b"K" * 32
    assert any(p == str(key_path) and mode == 0o600 for p, mode in chmod_calls)
    if os.name != "nt":  # Windows kennt nur read-only, kein echtes 0600
        assert stat.S_IMODE(os.stat(key_path).st_mode) == 0o600
