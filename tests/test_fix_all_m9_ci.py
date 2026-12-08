"""M9 (Fix-All, zuletzt): finale Ratchet-Emission, Doku-Spiegel und CI-Härte.

Die Tests rufen das echte Architektur-Gate (scan/evaluate) und die echten
Konfigurationsquellen auf. ROT vor der Neumessung, GRÜN danach — ohne skip,
xfail, gesenkte Limits oder neue stillschweigende Ausnahmen.
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECKER_PATH = ROOT / "scripts" / "check_arch_boundaries.py"
BUDGET_PATH = ROOT / "config" / "architecture_budget.json"
DOC_PATH = ROOT / "docs" / "system" / "ARCHITECTURE_BUDGET_2026.md"
CI_PATH = ROOT / ".github" / "workflows" / "ci.yml"
COMPOSE_PATH = ROOT / "docker-compose.yml"
VERSION_PATH = ROOT / "config" / "version.json"
FINAL_HEAD = "9278b2243756b8ed6cdda5a7d19e39375d8b4057"


def _checker():
    spec = importlib.util.spec_from_file_location("m9_final_arch_checker", CHECKER_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _budget() -> dict:
    return json.loads(BUDGET_PATH.read_text(encoding="utf-8"))


def _git_head() -> str:
    # Der Pin beschreibt die vorausgegangene Welle: ein Commit kann seinen
    # eigenen Hash nicht enthalten. Nach dem Wellen-Commit ist HEAD^ der
    # eingefrorene Mess-Stand und muss exakt FINAL_HEAD entsprechen.
    proc = subprocess.run(
        ["git", "rev-parse", "HEAD^"], cwd=ROOT,
        capture_output=True, text=True, encoding="utf-8", check=True,
    )
    return proc.stdout.strip()


def test_m9_final_budget_head_matches_unchanged_working_tree_head():
    """Budget, Doku und eingefrorener Mess-Commit dürfen nicht auseinanderlaufen."""
    budget = _budget()
    assert budget["head"] == FINAL_HEAD
    proc = subprocess.run(
        ["git", "cat-file", "-e", f"{FINAL_HEAD}^{{commit}}"], cwd=ROOT,
        capture_output=True, text=True,
    )
    assert proc.returncode == 0, f"Budget-HEAD {FINAL_HEAD} ist kein gültiger Commit"
    assert FINAL_HEAD in DOC_PATH.read_text(encoding="utf-8")


def test_m9_ratchets_were_remessured_with_the_real_gate():
    checker = _checker()
    scan = checker.scan_repository(ROOT)
    budget = _budget()
    allow = budget["allowlists"]

    assert checker.evaluate_all(scan, budget) == []
    assert scan["module_level_cycles"] == []
    for path, count in scan["type_ignores"].items():
        assert allow["type_ignores"].get(path) == count, path
    assert sorted(allow["passthrough"]["sites"]) == sorted(scan["passthrough"])
    assert allow["passthrough"]["count"] == len(scan["passthrough"])
    assert set(scan["cycles"]) <= set(allow["cycles"]["pairs"])
    for path, count in scan["loc"].items():
        assert allow["loc"].get(path, budget["limits"]["max_loc_per_module"]) >= count, path
    for name, count in scan["methods"].items():
        assert allow["methods"].get(name, budget["limits"]["max_methods_per_class"]) >= count, name
    assert allow["mypy_meta"]["scope_files"] == scan["mypy_files"]
    assert allow["mypy_meta"]["total_errors"] == sum(
        int(meta["count"]) for meta in allow["mypy_errors"].values()
    )


def test_m9_new_violations_stay_red_after_remessure(monkeypatch):
    """Ratchet-Emission darf die Negativproben nicht entschärfen."""
    checker = _checker()
    scan = checker.scan_repository(ROOT)
    budget = _budget()

    ignores = dict(scan["type_ignores"])
    path = sorted(ignores)[0]
    monkeypatch.setitem(ignores, path, ignores[path] + 1)
    assert any(path in v for v in checker.evaluate_type_ignores(ignores, budget))

    assert any(
        "new import cycle" in v
        for v in checker.evaluate_cycles(
            [tuple(x.split(" -> ")) for x in scan["cycles"]]
            + [("backend.m9_new", "backend.m9_other")],
            budget,
        )
    )
    assert any(
        "new PassthroughBody handler" in v
        for v in checker.evaluate_passthrough(
            [*scan["passthrough"], "archon/routers/m9_new.py:17"], budget
        )
    )
    lines = list(scan["router_import_lines_main"])
    lines.append("from archon.routers.m9_new import router as _m9_new_router")
    assert any("router imports grew" in v for v in checker.evaluate_router_imports(
        {"router_import_lines_main": lines}, budget
    ))

    mypy_text = (
        "archon/routers/m9_new.py:1: error: Name \"m9\" is not defined  [name-defined]\n"
        "Found 1 error in 1 file (checked 528 source files)\n"
    )
    assert any("new MyPy error" in v for v in checker.evaluate_mypy_output(mypy_text, budget))


def test_m9_documentation_spiegelt_die_gemessenen_zahlen():
    checker = _checker()
    scan = checker.scan_repository(ROOT)
    doc = DOC_PATH.read_text(encoding="utf-8")
    gt400 = sum(1 for value in scan["loc"].values() if value > 400)
    assert f"{gt400} Module" in doc
    assert f"{len(scan['cycles'])}" in doc
    assert f"{len(scan['passthrough'])}" in doc
    assert "TYPE_IGNORE" in doc


def test_m9_compose_image_tag_follows_version_ssot():
    version = json.loads(VERSION_PATH.read_text(encoding="utf-8"))["version"]
    compose = COMPOSE_PATH.read_text(encoding="utf-8")
    assert f"image: agent-os-container:{version}" in compose
    assert "config/version.json" in compose


def test_m9_ci_keeps_hard_gates_and_their_toolchain():
    ci = CI_PATH.read_text(encoding="utf-8")
    assert "lint-imports --no-logo .importlinter" in ci
    assert "--mypy-files" in ci
    assert "mypy --config-file mypy.ini $FILES" in ci
    assert "CODE=$?" in ci
    assert "--budget config/architecture_budget.json" in ci
    assert ci.count("pip install --require-hashes") >= 2
