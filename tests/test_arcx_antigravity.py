"""Antigravity-Baustein: nur mit Erlaubnis auf dem Rechner, nie ohne Sandbox und nie als Shell-Befehl."""
from __future__ import annotations

import asyncio
import subprocess
from pathlib import Path
from typing import Any, List

import pytest

from backend.arcx_local import antigravity
from utils import host_antigravity


def test_host_refuses_without_opt_in(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("ARCHON_HOST_ANTIGRAVITY", raising=False)
    assert host_antigravity.run({"prompt": "x"}, tmp_path)[0] == 403


def test_host_runs_agy_sandboxed_and_without_secrets(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    seen: List[Any] = []

    def fake(argv: List[str], **kwargs: Any) -> "subprocess.CompletedProcess[str]":
        seen.append((argv, kwargs))
        return subprocess.CompletedProcess(argv, 0, "fertig\n", "")

    monkeypatch.delenv("ARCHON_HOST_ANTIGRAVITY", raising=False)
    (tmp_path / ".env").write_text("ARCHON_HOST_ANTIGRAVITY=1\n", encoding="utf-8")
    monkeypatch.setenv("ARCHON_HOST_UPDATER_SECRET", "geheim")
    monkeypatch.setattr(host_antigravity.shutil, "which", lambda _name: "/usr/bin/agy")
    monkeypatch.setattr(host_antigravity.subprocess, "run", fake)
    monkeypatch.setattr(host_antigravity, "_workdir", lambda: tmp_path)
    assert host_antigravity.run({"prompt": "--dangerously-skip-permissions"}, tmp_path) == (200, {"content": "fertig", "notes": ""})
    argv, kwargs = seen[0]
    assert "--sandbox" in argv and "--dangerously-skip-permissions" not in argv
    assert argv[1] == "--prompt=--dangerously-skip-permissions" and "ARCHON_HOST_UPDATER_SECRET" not in kwargs["env"]
    monkeypatch.setattr(host_antigravity.shutil, "which", lambda _name: "C:/x/agy.cmd")
    assert host_antigravity.run({"prompt": "x"}, tmp_path)[0] == 404


def test_block_needs_the_host_updater_and_respects_privacy(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ARCHON_HOST_UPDATER_SECRET", raising=False)
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)
    res = asyncio.run(antigravity.run_aex({"prompt": "x"}, {}, "/tmp", node={}))
    assert res["error_code"] == "SETUP_MISSING"
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: True)
    assert asyncio.run(antigravity.run_aex({"prompt": "x"}, {}, "/tmp", node={}))["error_code"] == "PRIVACY_BLOCKED"
