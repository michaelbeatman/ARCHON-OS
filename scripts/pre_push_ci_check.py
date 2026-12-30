#!/usr/bin/env python3
"""Lokales Pre-Push-CI-Gate fuer Archon OS.

Fuehrt die schnellen Waechter-Checks aus, die auf GitHub Actions am haeufigsten
rot werden (Architektur-Budget, SSOT-Zahlen, Domain-09-Grenzen, Site-i18n-Paritaet,
Grunddesign-Waechter, UI-Tests und Vite-Build).

Nutzung:
    .\\.ci_venv\\Scripts\\python.exe scripts\\pre_push_ci_check.py
    .\\.ci_venv\\Scripts\\python.exe scripts\\pre_push_ci_check.py --skip-build
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

GUARDIAN_TESTS = [
    "tests/test_med2_h_ssot.py",
    "tests/test_open_domain09_boundaries.py",
    "tests/test_m7_silent_failures.py",
    "tests/test_m11_strict_budget.py",
    "tests/test_d2_router_special_blocks.py",
    "tests/test_site_i18n_parity.py",
    "tests/test_site_home.py",
    "tests/test_hermes_updater_state.py",
    "tests/test_grunddesign_fest.py",
]


def _run(label: str, cmd: list[str], cwd: Path = ROOT) -> bool:
    print(f"\n=== [PRE-PUSH] {label} ===", flush=True)
    env = dict(os.environ)
    env.setdefault("ARCHON_TEST_DB_ISOLATION", "1")
    proc = subprocess.run(cmd, cwd=str(cwd), env=env)
    if proc.returncode != 0:
        print(f"FAIL: {label} (exit {proc.returncode})", file=sys.stderr, flush=True)
        return False
    print(f"OK: {label}", flush=True)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Archon OS lokales Pre-Push-CI-Gate")
    parser.add_argument("--skip-build", action="store_true", help="UI npm run build ueberspringen")
    parser.add_argument("--skip-grunddesign", action="store_true", help="test_grunddesign_fest.py ueberspringen")
    args = parser.parse_args()

    py = sys.executable
    tests = [
        t
        for t in GUARDIAN_TESTS
        if (ROOT / t).exists() and not (args.skip_grunddesign and t.endswith("test_grunddesign_fest.py"))
    ]

    ok = True
    ok = _run("Architecture Boundaries Gate", [py, "scripts/check_arch_boundaries.py"]) and ok
    ok = _run("CI Guardian Pytest Suite", [py, "-m", "pytest", "-q", *tests]) and ok
    if not args.skip_build:
        npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
        ok = _run("UI Build (tsc + vite)", [npm_cmd, "run", "build"], cwd=ROOT / "ui") and ok

    if not ok:
        print("\n[PRE-PUSH] BLOCKIERT — bitte obige Fehler beheben, bevor auf origin/main gepusht wird.", file=sys.stderr)
        return 1
    print("\n[PRE-PUSH] ALLE GATES GRUEN — bereit fuer git push.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
