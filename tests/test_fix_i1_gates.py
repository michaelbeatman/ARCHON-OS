"""I1 — Architektur-Gate-Brüche nach den parallelen Wellen (rot → grün).

Der Actor im P1-Injection-Event darf NICHT aus ``archon.routers`` kommen
(D09/H-09-2, Importlinter). Die Ratchets werden gegen den echten Markerstand
gemessen; die Negativproben bleiben nach der Neumessung rot.
"""
from __future__ import annotations

import ast
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

PY = Path(sys.executable)
LINT = Path(shutil.which("lint-imports") or str(ROOT / ".venv" / "Scripts" / "lint-imports.exe"))


def _run(*argv: str | Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [str(argv[0]), *(str(a) for a in argv[1:])], cwd=ROOT,
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )


def test_i1_verified_actor_uses_neutral_guard(admin_rbac_bypass, monkeypatch):
    """Der Actor kommt aus der neutralen Guard-Registry, nicht aus dem Router."""
    from archon.routers import _rbac
    from backend import rbac_guards
    from backend.dual_llm_sanitizer import _resolve_verified_actor

    sentinel = "i1-session-verified"
    monkeypatch.setitem(rbac_guards._GUARDS, "require_session_actor", lambda req: sentinel)
    monkeypatch.setattr(rbac_guards, "require_session_actor", lambda req: sentinel)
    monkeypatch.setattr(_rbac, "require_session_actor", lambda req: "i1-router-fake")

    actor, ip = _resolve_verified_actor(actor="", request=object(), client_ip="")
    assert actor == sentinel, "Actor wurde nicht über backend.rbac_guards verifiziert"
    assert ip == ""


def test_i1_actor_verification_is_fail_closed(monkeypatch):
    """Ohne verdrahteten Guard darf kein Actor durchgelassen werden."""
    from backend import rbac_guards
    from backend.dual_llm_sanitizer import _resolve_verified_actor

    real_guard = rbac_guards.require_session_actor
    monkeypatch.setitem(rbac_guards._GUARDS, "require_session_actor", None)
    monkeypatch.setattr(rbac_guards, "require_session_actor", real_guard)
    with pytest.raises(Exception):
        _resolve_verified_actor(actor="", request=object(), client_ip="")


def test_i1_sanitizer_has_no_router_dependency():
    """Statisch und funktionslokal: backend darf archon.routers nicht importieren."""
    tree = ast.parse((ROOT / "backend" / "dual_llm_sanitizer.py").read_text(encoding="utf-8"))
    bad = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            targets = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            targets = [node.module]
        else:
            continue
        bad += [t for t in targets if t == "archon.routers" or t.startswith("archon.routers.")]
    assert not bad, f"Router-Import im Sanitizer: {bad}"


def test_i1_import_linter_has_zero_broken_contracts():
    if not LINT.is_file():
        pytest.skip("lint-imports nicht installiert")
    proc = _run(LINT, "--no-logo", ".importlinter")
    assert proc.returncode == 0, (proc.stdout[-1500:], proc.stderr[-1500:])
    assert "0 broken" in proc.stdout


def test_i1_arch_boundary_gate_is_green():
    proc = _run(PY, "scripts/check_arch_boundaries.py", "--root", ".",
                "--budget", "config/architecture_budget.json")
    assert proc.returncode == 0, (proc.stdout[-2500:], proc.stderr[-1500:])


def test_i1_type_ignore_ratchets_are_real_marker_counts():
    sys.path.insert(0, str(ROOT))
    from scripts.check_arch_boundaries import load_budget, scan_repository

    scan = scan_repository(ROOT)
    allow = load_budget(ROOT / "config" / "architecture_budget.json")["allowlists"]["type_ignores"]
    for path, actual in sorted(scan["type_ignores"].items()):
        assert allow.get(path) == actual, f"{path}: {allow.get(path)} != {actual}"


def test_i1_gates_still_deny_new_violations():
    """Neumessung darf die Negativproben nicht entschärfen."""
    from scripts.check_arch_boundaries import evaluate_cycles, evaluate_type_ignores

    budget = json.loads((ROOT / "config" / "architecture_budget.json").read_text(encoding="utf-8"))
    poisoned = json.loads(json.dumps(budget))
    assert any(
        "new import cycle" in item
        for item in evaluate_cycles([("backend.beta", "backend.alpha")], poisoned)
    )
    assert any(
        "type: ignore" in item
        for item in evaluate_type_ignores({"research_engine.py": 999}, budget)
    )
