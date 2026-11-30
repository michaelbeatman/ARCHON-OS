"""Final MED A4 (06-01): n8n-Deploy haertet das Service-Token.

Vorher: ``write_text`` erzeugte die Token-Datei mit umask (0644), ``chmod 0600``
kam erst danach; ``run()`` raeumte das Temp-Verzeichnis bei Fehlern nicht auf.
"""

from __future__ import annotations

import importlib.util
import os
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def _deploy_module():
    spec = importlib.util.spec_from_file_location(
        "deploy_n8n_under_test", ROOT / "scripts" / "deploy_n8n_routines.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_secret_file_is_0600_from_the_first_byte(tmp_path):
    mod = _deploy_module()
    target = tmp_path / "n8n_routine_workflows.json"
    mod._write_secret_file(target, '{"a": 1}')
    assert target.read_text(encoding="utf-8") == '{"a": 1}'
    if os.name != "nt":  # Windows bildet POSIX-Modi nicht ab (CI laeuft auf Linux)
        assert (target.stat().st_mode & 0o777) == 0o600


def test_secret_file_never_appears_world_readable(tmp_path):
    """Die Datei existiert zu keinem Zeitpunkt mit mehr Rechten als 0600."""
    mod = _deploy_module()
    target = tmp_path / "secret.json"
    seen: list[int] = []
    real_open = mod.os.open

    def spy(path, flags, mode=0o777):
        fd = real_open(path, flags, mode)
        if flags & mod.os.O_CREAT:
            seen.append(mode)
        return fd

    mod.os.open = spy
    try:
        mod._write_secret_file(target, "token")
    finally:
        mod.os.open = real_open
    assert seen and set(seen) == {0o600}


def test_temp_dir_is_removed_even_when_docker_fails(tmp_path, monkeypatch):
    mod = _deploy_module()
    fake_dir = tmp_path / "archon_n8n_deploy_xyz"
    fake_dir.mkdir()
    monkeypatch.setattr(mod.tempfile, "mkdtemp", lambda prefix=None: str(fake_dir))
    monkeypatch.setattr(mod, "_load_service_token", lambda: "tkn")
    monkeypatch.setattr(mod, "_prepare_workflows", lambda token: [])
    monkeypatch.setattr(mod, "_prepare_routine_template", lambda: [])

    def _boom(*args, **kwargs):
        raise RuntimeError("docker unavailable")

    monkeypatch.setattr(mod.subprocess, "run", _boom)
    with pytest.raises(RuntimeError):
        mod.run()
    assert not fake_dir.exists(), "Temp-Verzeichnis mit Token blieb auf der Platte"
