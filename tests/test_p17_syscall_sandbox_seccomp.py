"""
tests/test_p17_syscall_sandbox_seccomp.py
M115 Stufe 1 - Seccomp-Profil (Default-Deny) und gehaertete Docker-Flags.
"""

import json
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.sandbox_seccomp import (  # noqa: E402
    FORBIDDEN_SYSCALLS,
    SECCOMP_PROFILE_PATH,
    build_hardened_docker_flags,
    load_and_validate_seccomp_profile,
)


def _allow_profile(*names: str) -> dict:
    return {
        "defaultAction": "SCMP_ACT_ERRNO",
        "syscalls": [{"names": list(names), "action": "SCMP_ACT_ALLOW"}],
    }


def _write_profile(tmp_path: Path, profile: dict) -> Path:
    target = tmp_path / "profile.json"
    target.write_text(json.dumps(profile), encoding="utf-8")
    return target


def test_profile_exists_and_is_default_deny():
    assert SECCOMP_PROFILE_PATH.is_file()
    profile = json.loads(SECCOMP_PROFILE_PATH.read_text(encoding="utf-8"))
    assert profile["defaultAction"] == "SCMP_ACT_ERRNO"
    validated = load_and_validate_seccomp_profile(SECCOMP_PROFILE_PATH)
    assert validated["defaultAction"] == "SCMP_ACT_ERRNO"


def test_profile_contains_no_forbidden_syscall():
    profile = load_and_validate_seccomp_profile(SECCOMP_PROFILE_PATH)
    allowed = {name for rule in profile["syscalls"] for name in rule.get("names", [])}
    assert allowed.intersection(FORBIDDEN_SYSCALLS) == set()
    # Kernlaufzeit muss vorhanden sein, sonst startet der Container nicht.
    assert {"read", "write", "openat", "execve", "exit_group"} <= allowed


@pytest.mark.parametrize("bad", ["ptrace", "mount", "bpf", "socket", "unshare"])
def test_manipulated_profile_rejected(tmp_path: Path, bad: str):
    path = _write_profile(tmp_path, _allow_profile("read", bad, "write"))
    with pytest.raises(ValueError):
        load_and_validate_seccomp_profile(path)


def test_non_errno_default_action_rejected(tmp_path: Path):
    profile = {"defaultAction": "SCMP_ACT_LOG", "syscalls": [{"names": ["read"]}]}
    with pytest.raises(ValueError):
        load_and_validate_seccomp_profile(_write_profile(tmp_path, profile))


def test_empty_allow_rule_rejected(tmp_path: Path):
    path = _write_profile(tmp_path, _allow_profile())
    with pytest.raises(ValueError):
        load_and_validate_seccomp_profile(path)


def test_missing_profile_raises(tmp_path: Path):
    with pytest.raises(ValueError):
        load_and_validate_seccomp_profile(tmp_path / "nope.json")


def test_hardened_flags_contain_required_hardening():
    flags = build_hardened_docker_flags()
    for expected in (
        "--network=none",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges:true",
        "--pids-limit=64",
        "--memory=256m",
        "--cpus=0.5",
    ):
        assert expected in flags
    assert any(f.startswith("--security-opt=seccomp=") for f in flags)
    assert any("noexec" in f and "/tmp:" in f for f in flags)


def test_hardened_flags_respect_overrides():
    flags = build_hardened_docker_flags(memory_mb=512, cpus=1.5, pids_limit=32)
    assert "--memory=512m" in flags
    assert "--cpus=1.5" in flags
    assert "--pids-limit=32" in flags


def test_hardened_flags_without_valid_profile_omit_seccomp(tmp_path: Path):
    flags = build_hardened_docker_flags(seccomp_path=tmp_path / "absent.json")
    assert not any("seccomp=" in f for f in flags)
    assert "--network=none" in flags


def test_ephemeral_sandbox_wires_seccomp_flag():
    """Die Verdrahtung in ephemeral_sandbox darf nicht stillschweigend wegfallen."""
    source = (ROOT / "backend" / "ephemeral_sandbox.py").read_text(encoding="utf-8")
    assert "load_and_validate_seccomp_profile" in source
    assert "seccomp=" in source
    assert os.path.basename(str(SECCOMP_PROFILE_PATH)) == "seccomp_agent_sandbox.json"
