"""Final MED C4 (07-02): ``git_safe_commit`` haengt nicht am ``index.lock`` fest.

Befund: ``core_skills_engine.py`` rief in ``git_safe_commit`` drei
``subprocess.run`` OHNE ``timeout=`` auf — ein haengender git-Hook bzw. ein
stale ``.git/index.lock`` blockierte den Request-Thread unbegrenzt.

Kriterium: ``index.lock``-Simulation (TimeOutExpired) ergibt
``status=error`` / ``message=git_timeout`` — strukturiert, nicht roh — und
JEDER git-Aufruf traegt ein ``timeout=``.
"""

from __future__ import annotations

import subprocess
from types import SimpleNamespace

from core_skills_engine import GitTestingSkill

GIT_TIMEOUT_SEC = 30


def _skill(monkeypatch, run_impl) -> GitTestingSkill:
    skill = GitTestingSkill()
    # Lokale Testsuite darf nicht wirklich laufen — nur der Commit-Pfad ist Ziel.
    monkeypatch.setattr(skill, "run_pytest", lambda *a, **k: {"status": "success"})
    monkeypatch.setattr("core_skills_engine.subprocess.run", run_impl)
    return skill


def test_every_git_call_carries_a_timeout(monkeypatch):
    seen: list[tuple[list[str], object]] = []

    def fake_run(cmd, *args, **kwargs):
        seen.append((list(cmd), kwargs.get("timeout")))
        return SimpleNamespace(returncode=0, stdout="ok", stderr="")

    skill = _skill(monkeypatch, fake_run)
    res = skill.git_safe_commit("msg")

    assert res["status"] == "success"
    assert seen, "kein git-Aufruf protokolliert"
    assert all(t is not None for _, t in seen), "jeder git-Aufruf braucht ein timeout="
    assert all(t <= GIT_TIMEOUT_SEC for _, t in seen)


def test_index_lock_hang_returns_structured_git_timeout(monkeypatch):
    def hanging_run(cmd, *args, **kwargs):
        raise subprocess.TimeoutExpired(cmd=cmd, timeout=GIT_TIMEOUT_SEC)

    skill = _skill(monkeypatch, hanging_run)
    res = skill.git_safe_commit("msg")

    assert res["status"] == "error"
    assert res["message"] == "git_timeout", "Timeout muss strukturiert gemeldet werden"
