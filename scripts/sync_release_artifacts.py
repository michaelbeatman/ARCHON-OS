#!/usr/bin/env python3
"""Synchronisiert Doku, Compose-Tags, pyproject.toml, Site-Pages und Gate-Pins bei einem Release."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PIN_FILES = (
    "config/architecture_budget.json",
    "docs/system/ARCHITECTURE_BUDGET_2026.md",
    "tests/test_fix_all_m9_ci.py",
    "tests/test_m10_docs_fixes.py",
    "tests/test_open_domain09_boundaries.py",
)


def _replace_if_changed(path: Path, transform) -> bool:
    if not path.is_file():
        return False
    old = path.read_text(encoding="utf-8")
    new = transform(old)
    if new != old:
        path.write_text(new, encoding="utf-8")
        return True
    return False


def sync_version_artifacts(old_ver: str, new_ver: str) -> list[str]:
    """Aktualisiert Doku, pyproject.toml, Compose-Image-Tags und generierte Site-Seiten."""
    updated: list[str] = []
    if not new_ver:
        return updated
    v_new = new_ver if new_ver.startswith("v") else f"v{new_ver}"
    v_old = old_ver if old_ver.startswith("v") else f"v{old_ver}"
    bare_new = v_new.lstrip("v")

    if v_old and v_old != v_new:
        for rel in ("README.md", "README.de.md", "docs/SYSTEM_HANDBUCH.md"):
            p = ROOT / rel
            if _replace_if_changed(p, lambda txt: txt.replace(v_old, v_new)):
                updated.append(rel)

    pyproject = ROOT / "pyproject.toml"
    if _replace_if_changed(
        pyproject,
        lambda txt: re.sub(r'(?m)^version\s*=\s*"[^"]+"', f'version = "{bare_new}"', txt, count=1),
    ):
        updated.append("pyproject.toml")

    for rel in ("docker-compose.yml", "CRM/docker-compose.yml", "pocketbase/docker-compose.yml"):
        p = ROOT / rel
        if _replace_if_changed(
            p,
            lambda txt: re.sub(
                r"(image:\s*(?:agent-os-container|crm-frontend)):v[0-9]+\.[0-9]+\.[0-9]+(?:\.[0-9]+)?",
                rf"\1:{v_new}",
                txt,
            ),
        ):
            updated.append(rel)

    for script in ("scripts/build_site_i18n.py", "scripts/build_site_subpages.py"):
        script_path = ROOT / script
        if script_path.is_file():
            subprocess.run([sys.executable, str(script_path)], cwd=str(ROOT), check=False)

    return updated


def sync_pins_to_head() -> list[str]:
    """Setzt die Gate-Pins in allen 5 Traegerdateien auf den aktuellen HEAD."""
    head_full = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=str(ROOT), text=True).strip()
    head_short = head_full[:8]
    budget = json.loads((ROOT / "config" / "architecture_budget.json").read_text(encoding="utf-8"))
    old_full = str(budget.get("head") or "").strip()
    old_short = old_full[:8]
    if not old_full or old_full == head_full:
        return []

    updated: list[str] = []
    for rel in PIN_FILES:
        p = ROOT / rel
        if _replace_if_changed(
            p,
            lambda txt: txt.replace(old_full, head_full).replace(old_short, head_short),
        ):
            updated.append(rel)
    return updated


def main() -> int:
    parser = argparse.ArgumentParser(description="Release-Artefakte und Gate-Pins synchronisieren")
    parser.add_argument("old_ver", nargs="?", default="")
    parser.add_argument("new_ver", nargs="?", default="")
    parser.add_argument("--pins", action="store_true", help="Gate-Pins auf aktuellen HEAD aktualisieren")
    args = parser.parse_args()

    if args.pins:
        changed = sync_pins_to_head()
        print("pins_updated:", changed)
        return 0
    if args.new_ver:
        changed = sync_version_artifacts(args.old_ver, args.new_ver)
        print("artifacts_updated:", changed)
        return 0
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
