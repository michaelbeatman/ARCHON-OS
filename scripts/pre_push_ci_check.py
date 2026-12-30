#!/usr/bin/env python3
"""Lokales Pre-Push-CI-Gate fuer Archon OS — abgeleitet aus .github/workflows/ci.yml.

Liest `.github/workflows/ci.yml` dynamisch ein, leitet die lokal ausfuehrbaren
Pruefungen ab (Config/SSOT/Secrets/Architektur-Budget, Ruff, Frontend Typecheck &
Build + Hygiene/Barrel-Gates sowie die in ci.yml benannten Pytest-Suiten) und
meldet ausdruecklich, welche CI-Schritte nur auf GitHub/Linux laufen koennen.

Nutzung:
    .\\.ci_venv\\Scripts\\python.exe scripts\\pre_push_ci_check.py
    .\\.ci_venv\\Scripts\\python.exe scripts\\pre_push_ci_check.py --full
"""

from __future__ import annotations

import argparse
import os
import re
import shlex
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parents[1]
CI_WORKFLOW = ROOT / ".github" / "workflows" / "ci.yml"

# CI-Schritte, die nur im Linux-Runner / mit CI-Lock-Tools laufen koennen
LINUX_OR_CI_ONLY_PATTERNS: list[tuple[str, str]] = [
    ("pip install", "CI-Runner installiert Abhaengigkeiten aus Hash-Lock"),
    ("npm ci", "lokales node_modules vorhanden; npm ci nur im sauberen Runner"),
    ("Restore-Test-Gate", "benoetigt Linux-Litestream-Docker-Fixture im CI-Runner"),
    ("Chaos-SLA-Gate", "benoetigt Linux-Compose-Harness im CI-Runner"),
    ("Import-Layer-Contracts", "erfordert lint-imports (nur in requirements-ci.lock.txt)"),
    ("SBOM", "erfordert cyclonedx-bom (nur in requirements-ci.lock.txt)"),
    ("pip-audit", "erfordert pip-audit (nur in requirements-ci.lock.txt)"),
    ("bandit", "erfordert bandit (nur in requirements-ci.lock.txt)"),
    ("Docker Compose Syntaxpruefung", "laeuft im CI-Linux-Runner ueber alle Compose-Varianten"),
    ("Playwright", "opt-in via ARCHON_CI_UI_SMOKE"),
    ("Route-Smoke-Suite", "opt-in via ARCHON_CI_UI_SMOKE"),
    ("E2E Lifecycle", "separater langer E2E-Job auf GitHub CI"),
    ("Audit-HMAC-Key", "prueft CI-Umgebungsvariablen statt lokaler .env"),
    ("MyPy-Full-Run", "760-Dateien-MyPy-Full-Run laeuft im CI-Runner (mypy==2.4.1)"),
    ("Coverage", "voller 25-Minuten-Coverage-Lauf auf GitHub CI (--full lokal moeglich)"),
]


def _load_ci_steps() -> list[tuple[str, str, str, str | None]]:
    """Liest alle Run-Steps als (job_id, step_name, run_script, working_dir) aus ci.yml."""
    wf: dict[str, Any] = yaml.safe_load(CI_WORKFLOW.read_text(encoding="utf-8"))
    steps: list[tuple[str, str, str, str | None]] = []
    for job_id, job in (wf.get("jobs") or {}).items():
        for st in job.get("steps") or []:
            if "run" in st:
                steps.append((job_id, str(st.get("name") or job_id), str(st["run"]), st.get("working-directory")))
    return steps


def _extract_python_script_cmds(steps: list[tuple[str, str, str, str | None]]) -> list[tuple[str, list[str]]]:
    """Extrahiert direkte `python scripts/<name>.py ...`-Aufrufe aus ci.yml."""
    found: list[tuple[str, list[str]]] = []
    seen: set[str] = set()
    skip_scripts = {"restore_test", "chaos", "verify_backup_restore", "ensure_audit_hmac_key", "--mypy-output"}
    for _job, step_name, run_txt, _wd in steps:
        # Bash-Zeilenfortsetzungen (\) zusammenziehen
        joined = re.sub(r"\\\s*\n\s*", " ", run_txt)
        for line in joined.splitlines():
            clean = line.strip()
            if not clean or clean.startswith("#"):
                continue
            m = re.match(r"^python3?\s+(scripts/[A-Za-z0-9_./-]+\.py(?:\s+[^\n|&;>]*)?)$", clean)
            if not m:
                continue
            raw_args = m.group(1).strip().rstrip("\\").strip()
            if any(s in raw_args for s in skip_scripts) or "$" in raw_args:
                continue
            if raw_args in seen:
                continue
            try:
                tokens = shlex.split(raw_args, posix=True)
            except ValueError:
                continue
            seen.add(raw_args)
            if (ROOT / tokens[0]).is_file():
                found.append((step_name, tokens))
    return found


def _extract_pytest_targets(steps: list[tuple[str, str, str, str | None]]) -> list[str]:
    """Extrahiert explizit genannte `tests/test_*.py`-Dateien aus ci.yml + zentrale CI-Waechter."""
    targets: list[str] = []
    seen: set[str] = set()
    for _job, _name, run_txt, _wd in steps:
        for match in re.findall(r"tests/test_[A-Za-z0-9_]+\.py", run_txt):
            if match not in seen and (ROOT / match).is_file():
                seen.add(match)
                targets.append(match)
    # Schnelle Snapshot-/Vertrags-Waechter aus dem Gesamtlauf `pytest tests/` in ci.yml
    for guardian in (
        "tests/test_grunddesign_fest.py",
        "tests/test_med2_h_ssot.py",
        "tests/test_open_domain09_boundaries.py",
        "tests/test_m7_silent_failures.py",
        "tests/test_m11_strict_budget.py",
        "tests/test_d2_router_special_blocks.py",
        "tests/test_site_i18n_parity.py",
        "tests/test_site_home.py",
        "tests/test_hermes_updater_state.py",
    ):
        if guardian not in seen and (ROOT / guardian).is_file():
            seen.add(guardian)
            targets.append(guardian)
    return targets


def _extract_ui_npm_cmds(steps: list[tuple[str, str, str, str | None]]) -> list[tuple[str, list[str]]]:
    """Extrahiert `npm run ...`-Schritte aus dem `frontend-build`-Job in ci.yml."""
    cmds: list[tuple[str, list[str]]] = []
    for job, name, run_txt, wd in steps:
        if job != "frontend-build" or wd != "ui":
            continue
        clean = run_txt.strip()
        if clean.startswith("npm run "):
            cmds.append((name, clean.split()))
    return cmds


def _check_ui_hygiene_and_barrel() -> bool:
    """Spiegelt Hygiene-, Barrel- und Submodul-Gate aus ci.yml (frontend-build)."""
    # 1. 0x dangerouslySetInnerHTML
    for p in (ROOT / "ui" / "src").rglob("*.ts*"):
        for ln, line in enumerate(p.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            if "dangerouslySetInnerHTML" in line and not re.match(r"^\s*(//|\*|/\*)", line):
                print(f"FAIL UI-Hygiene: dangerouslySetInnerHTML in {p.relative_to(ROOT)}:{ln}", file=sys.stderr)
                return False
    # 2. ui/src/lib/api.ts <= 60 LOC & nur Re-Exports
    api_ts = ROOT / "ui" / "src" / "lib" / "api.ts"
    if api_ts.is_file():
        lines = api_ts.read_text(encoding="utf-8", errors="replace").splitlines()
        if len(lines) > 60:
            print(f"FAIL Barrel-Gate: ui/src/lib/api.ts hat {len(lines)} Zeilen (> 60)", file=sys.stderr)
            return False
    # 3. ui/src/lib/api/*.ts <= 400 LOC
    api_dir = ROOT / "ui" / "src" / "lib" / "api"
    if api_dir.is_dir():
        for p in sorted(api_dir.glob("*.ts")):
            n = len(p.read_text(encoding="utf-8", errors="replace").splitlines())
            if n > 400:
                print(f"FAIL Submodul-Gate: {p.relative_to(ROOT)} hat {n} Zeilen (> 400)", file=sys.stderr)
                return False
    print("OK: React Next-UI Hygiene-, Barrel- & Submodul-Gate (aus ci.yml)")
    return True


def _run(label: str, cmd: list[str], cwd: Path = ROOT) -> bool:
    t0 = time.monotonic()
    print(f"\n=== [PRE-PUSH] {label} ===", flush=True)
    env = dict(os.environ)
    env.setdefault("ARCHON_TEST_DB_ISOLATION", "1")
    proc = subprocess.run(cmd, cwd=str(cwd), env=env)
    dt = time.monotonic() - t0
    if proc.returncode != 0:
        print(f"FAIL: {label} (exit {proc.returncode}, {dt:.1f}s)", file=sys.stderr, flush=True)
        return False
    print(f"OK: {label} ({dt:.1f}s)", flush=True)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Archon OS Pre-Push-CI-Gate (aus .github/workflows/ci.yml)")
    parser.add_argument("--full", action="store_true", help="Zusaetzlich volle Pytest-Suite (tests/) ausfuehren")
    args = parser.parse_args()

    t_start = time.monotonic()
    steps = _load_ci_steps()
    py = sys.executable
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"

    ok = True

    # 1. Alle aus ci.yml abgeleiteten Python-Skript-Gates
    script_cmds = _extract_python_script_cmds(steps)
    for step_name, tokens in script_cmds:
        ok = _run(step_name, [py, *tokens]) and ok

    # 2. Architektur-Budget-Gate (aus quality-gates)
    if not any("check_arch_boundaries.py" in " ".join(t) for _, t in script_cmds):
        ok = _run("D09/F69+F73 — Architektur-Budget-Gate", [py, "scripts/check_arch_boundaries.py"]) and ok

    # 3. Ruff kritische Fehlerklassen (aus quality-gates)
    ruff_bin = shutil.which("ruff")
    if ruff_bin:
        ok = _run("Ruff – kritische Fehlerklassen (E9,F63,F7,F82)", [ruff_bin, "check", "--select", "E9,F63,F7,F82", "archon/", "backend/", "scripts/"]) and ok
    else:
        print("HINWEIS: ruff nicht im PATH — Ruff-Check laeuft auf GitHub CI.")

    # 4. Pytest-Suiten aus ci.yml
    if args.full:
        ok = _run("Gesamte Pytest-Suite (tests/)", [py, "-m", "pytest", "tests/", "-q"]) and ok
    else:
        targets = _extract_pytest_targets(steps)
        ok = _run(f"CI-Pytest-Waechter ({len(targets)} Dateien aus ci.yml)", [py, "-m", "pytest", "-q", *targets]) and ok

    # 5. Frontend Typecheck, Build & Hygiene (aus frontend-build in ci.yml)
    for step_name, tokens in _extract_ui_npm_cmds(steps):
        ok = _run(f"UI: {step_name}", [npm_cmd, *tokens[1:]], cwd=ROOT / "ui") and ok
    ok = _check_ui_hygiene_and_barrel() and ok

    # 6. Explizite Liste der nur auf GitHub CI / Linux laufenden Schritte
    print("\n--- Nicht lokal ausgefuehrt (laufen auf GitHub CI / Linux) ---")
    reported: set[str] = set()
    for _job, step_name, _run_txt, _wd in steps:
        for pat, reason in LINUX_OR_CI_ONLY_PATTERNS:
            if pat.lower() in step_name.lower() and step_name not in reported:
                reported.add(step_name)
                print(f"  - {step_name}: {reason}")
    if not args.full:
        print("  - Gesamte Pytest-Suite (~6800 Tests, ~25 Min): lokal per `--full` moeglich, sonst auf GitHub CI")

    total_s = time.monotonic() - t_start
    if not ok:
        print(f"\n[PRE-PUSH] BLOCKIERT nach {total_s:.1f}s — Push abgebrochen.", file=sys.stderr)
        return 1
    print(f"\n[PRE-PUSH] ALLE LOKALEN CI-GATES GRUEN ({total_s:.1f}s) — Push freigegeben.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
