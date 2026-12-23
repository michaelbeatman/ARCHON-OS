"""P22 / M115 Stufe 2: gVisor- und Kata-Runtime-Auswahl fuer Agenten-Sandboxen.

Rein implementierende Regressionstests: kein Docker-Daemon, kein Linux-Host,
keine echten Container. Der Docker-Aufruf wird ueber einen injizierten Runner
ersetzt - damit sind alle drei Policen deterministisch pruefbar.
"""

from __future__ import annotations

import ast
import json
import subprocess
import sys
from pathlib import Path
from typing import Any, List

import pytest

ROOT = Path(__file__).resolve().parents[1]

SANDBOX_RUNTIME = ROOT / "backend" / "sandbox_runtime.py"


def _load() -> Any:
    """Importiert das Modul frisch - unabhaengig von der Test-Reihenfolge."""
    from backend import sandbox_runtime

    return sandbox_runtime


class _FakeProc:
    """Minimales ``subprocess.CompletedProcess``-Double."""

    def __init__(self, stdout: Any) -> None:
        self.stdout = stdout


class _RecordingRunner:
    """Docker-Double: liefert festen Output und merkt sich den Aufruf."""

    def __init__(self, payload: Any) -> None:
        self.payload = payload
        self.calls: List[List[str]] = []

    def __call__(self, argv: List[str]) -> _FakeProc:
        self.calls.append(list(argv))
        return _FakeProc(self.payload)


def _runner_returning(payload: Any) -> _RecordingRunner:
    return _RecordingRunner(payload)


# ------------------------------------------------------------ Policy: strict


def test_strict_microvm_without_any_microvm_fails_closed() -> None:
    """strict_microvm ohne runsc/kata-runtime muss hart abbrechen, nicht raten."""
    sr = _load()

    with pytest.raises(sr.SandboxRuntimeUnavailableError) as excinfo:
        sr.select_sandbox_runtime(policy="strict_microvm", available_runtimes=("runc",))

    assert "strict_microvm" in str(excinfo.value)
    # Der Fehler ist ein RuntimeError - Aufrufer im Sandbox-Pfad fangen genau das.
    assert isinstance(excinfo.value, RuntimeError)


def test_strict_microvm_with_runsc_selects_runsc() -> None:
    """runsc gewinnt: selected_runtime, is_microvm und Flag muessen stimmen."""
    sr = _load()
    result = sr.select_sandbox_runtime(
        policy="strict_microvm", available_runtimes=("runc", "runsc", "kata-runtime")
    )

    assert result.selected_runtime == "runsc"
    assert result.is_microvm is True
    assert result.policy == "strict_microvm"
    assert sr.build_runtime_docker_flags(result) == ["--runtime=runsc"]


def test_strict_microvm_with_only_kata_selects_kata() -> None:
    """Ohne runsc bleibt Kata Containers die gueltige MicroVM-Wahl."""
    sr = _load()
    result = sr.select_sandbox_runtime(
        policy="strict_microvm", available_runtimes=("runc", "kata-runtime")
    )

    assert result.selected_runtime == "kata-runtime"
    assert result.is_microvm is True
    assert sr.build_runtime_docker_flags(result) == ["--runtime=kata-runtime"]


# ------------------------------------------------------------ Policy: prefer


def test_prefer_microvm_without_microvm_falls_back_to_runc() -> None:
    """Fallback ist erlaubt, aber er muss ehrlich als Nicht-MicroVM gemeldet werden."""
    sr = _load()
    result = sr.select_sandbox_runtime(
        policy="prefer_microvm", available_runtimes=("runc",)
    )

    assert result.selected_runtime == "runc"
    assert result.is_microvm is False
    assert result.policy == "prefer_microvm"
    assert sr.build_runtime_docker_flags(result) == []
    assert "Fallback" in result.reason


def test_prefer_microvm_takes_microvm_when_present() -> None:
    """prefer_microvm nutzt die MicroVM, sobald der Host sie anbietet."""
    sr = _load()
    result = sr.select_sandbox_runtime(
        policy="prefer_microvm", available_runtimes=("runc", "runsc")
    )

    assert result.selected_runtime == "runsc"
    assert result.is_microvm is True
    assert sr.build_runtime_docker_flags(result) == ["--runtime=runsc"]


def test_prefer_microvm_is_the_default_policy(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne explizite Policy und ohne Env-Variable gilt prefer_microvm."""
    sr = _load()
    monkeypatch.delenv("ARCHON_SANDBOX_RUNTIME_POLICY", raising=False)

    result = sr.select_sandbox_runtime(available_runtimes=("runc",))

    assert result.policy == "prefer_microvm"


def test_policy_can_come_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """ARCHON_SANDBOX_RUNTIME_POLICY ueberschreibt den Default."""
    sr = _load()
    monkeypatch.setenv("ARCHON_SANDBOX_RUNTIME_POLICY", "hardened_runc")

    result = sr.select_sandbox_runtime(available_runtimes=("runsc",))

    assert result.policy == "hardened_runc"
    assert result.selected_runtime == "runc"


# ---------------------------------------------------------- Policy: hardened


def test_hardened_runc_ignores_available_runsc() -> None:
    """Selbst mit installiertem runsc bleibt hardened_runc bei runc - kein Upgrade."""
    sr = _load()
    result = sr.select_sandbox_runtime(
        policy="hardened_runc", available_runtimes=("runc", "runsc", "kata-runtime")
    )

    assert result.selected_runtime == "runc"
    assert result.is_microvm is False
    assert sr.build_runtime_docker_flags(result) == []


def test_unknown_policy_raises_value_error() -> None:
    """Tippfehler in der Policy duerfen nicht still zu runc werden."""
    sr = _load()

    with pytest.raises(ValueError):
        sr.select_sandbox_runtime(policy="strict_micro", available_runtimes=("runsc",))


# --------------------------------------------------------- detect_available


def test_detect_parses_docker_runtimes_json() -> None:
    """Docker liefert ein Objekt; nur die Keys sind die Runtime-Namen."""
    sr = _load()
    runner = _runner_returning(json.dumps({"runc": {}, "runsc": {"path": "/usr/bin/runsc"}}))

    assert sr.detect_available_runtimes(docker_info_runner=runner) == ("runc", "runsc")
    # Der Runner bekommt genau den dokumentierten docker-info-Aufruf.
    assert runner.calls[0][:3] == ["docker", "info", "--format"]


def test_detect_tolerates_broken_json() -> None:
    """Kaputtes JSON bedeutet 'keine MicroVM erkannt', nicht 'Absturz'."""
    sr = _load()
    runner = _runner_returning("{ das ist kein json ")

    assert sr.detect_available_runtimes(docker_info_runner=runner) == ()


def test_detect_tolerates_subprocess_error() -> None:
    """Fehlendes Docker-Binary / toter Daemon fuehrt zu einer leeren Menge."""
    sr = _load()

    def _boom(argv: List[str]) -> _FakeProc:
        raise FileNotFoundError("docker nicht installiert")

    assert sr.detect_available_runtimes(docker_info_runner=_boom) == ()


def test_detect_tolerates_timeout() -> None:
    """Ein haengender Daemon darf den Sandbox-Pfad nicht blockieren."""
    sr = _load()

    def _timeout(argv: List[str]) -> _FakeProc:
        raise subprocess.TimeoutExpired(cmd=argv, timeout=10.0)

    assert sr.detect_available_runtimes(docker_info_runner=_timeout) == ()


def test_detect_handles_bytes_and_empty_stdout() -> None:
    """CompletedProcess kann bytes liefern; leerer Output ist kein Fehler."""
    sr = _load()

    assert sr.detect_available_runtimes(
        docker_info_runner=_runner_returning(b'{"runc": {}, "runsc": {}}')
    ) == ("runc", "runsc")
    assert sr.detect_available_runtimes(docker_info_runner=_runner_returning("")) == ()


# ----------------------------------------------------------- Schwarzbox: AST


def test_sandbox_runtime_is_pure_stdlib() -> None:
    """Layer-0-Blatt: das Modul darf backend.*/archon.* nie importieren."""
    tree = ast.parse(SANDBOX_RUNTIME.read_text(encoding="utf-8"))
    hits: List[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module:
            if node.module.split(".")[0] in {"backend", "archon"}:
                hits.append(f"{node.lineno}: from {node.module}")
        elif isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name.split(".")[0] in {"backend", "archon"}:
                    hits.append(f"{node.lineno}: import {alias.name}")

    assert hits == [], f"sandbox_runtime.py ist nicht stdlib-only: {hits}"


def test_module_imports_without_backend_package() -> None:
    """Beweis im Subprozess: blockierte backend.*-Importe duerfen nicht knallen."""
    code = (
        "import importlib.util, sys\n"
        "class _Block:\n"
        "    def find_spec(self, name, path=None, target=None):\n"
        "        if name.split('.')[0] in ('backend', 'archon'):\n"
        "            raise AssertionError('stdlib-Modul importierte ' + name)\n"
        "sys.meta_path.insert(0, _Block())\n"
        # Direkt aus der Datei laden: der Paketname selbst waere sonst gesperrt.
        "spec = importlib.util.spec_from_file_location('sr', 'backend/sandbox_runtime.py')\n"
        "sr = importlib.util.module_from_spec(spec)\n"
        "sys.modules['sr'] = sr\n"
        "spec.loader.exec_module(sr)\n"
        "print(sr.select_sandbox_runtime(available_runtimes=('runc',)).selected_runtime)\n"
    )
    proc = subprocess.run(
        [sys.executable, "-c", code], cwd=str(ROOT), capture_output=True, text=True
    )

    assert "runc" in proc.stdout, proc.stderr
