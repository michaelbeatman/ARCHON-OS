"""M136 — Sichere Bereinigung von Legacy-DB-Altlasten und verwaisten .loop_lock_*.db Dateien.

Standardmaessig laeuft das Skript im ``--dry-run``-Modus und loescht nichts.
Mit ``--apply`` werden leere ``.loop_lock_*.db``-Dateien entfernt und nicht-kanonische
Legacy-DBs in ``data/_legacy_archive/`` verschoben (nie blind geloescht).
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List

CANONICAL_DBS = frozenset({
    "ops.db",
    "business.db",
    "memory.db",
    "agentic_memory.db",
})


def scan_data_dir(data_dir: Path) -> Dict[str, List[str]]:
    loop_locks: List[str] = []
    legacy_dbs: List[str] = []
    canonical_found: List[str] = []

    if not data_dir.is_dir():
        return {"canonical": [], "loop_locks": [], "legacy_dbs": []}

    for p in sorted(data_dir.iterdir()):
        if not p.is_file() or p.suffix != ".db":
            continue
        name = p.name
        if name.startswith(".loop_lock_"):
            if p.stat().st_size == 0:
                loop_locks.append(name)
        elif name in CANONICAL_DBS or name.startswith("tenant_"):
            canonical_found.append(name)
        else:
            legacy_dbs.append(name)

    return {
        "canonical": canonical_found,
        "loop_locks": loop_locks,
        "legacy_dbs": legacy_dbs,
    }


def apply_cleanup(data_dir: Path, *, apply: bool = False) -> Dict[str, Any]:
    plan = scan_data_dir(data_dir)
    removed_locks = 0
    archived_dbs = 0

    if apply:
        for name in plan["loop_locks"]:
            target = data_dir / name
            if target.is_file() and target.stat().st_size == 0:
                target.unlink()
                removed_locks += 1

        if plan["legacy_dbs"]:
            archive_dir = data_dir / "_legacy_archive"
            archive_dir.mkdir(parents=True, exist_ok=True)
            for name in plan["legacy_dbs"]:
                src = data_dir / name
                if src.is_file():
                    shutil.move(str(src), str(archive_dir / name))
                    archived_dbs += 1

    return {
        "mode": "apply" if apply else "dry_run",
        "data_dir": str(data_dir),
        "plan": plan,
        "removed_loop_locks": removed_locks,
        "archived_legacy_dbs": archived_dbs,
    }


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Archon OS Legacy-DB & Lockfile Cleanup (M136)")
    parser.add_argument("--data-dir", default="data", help="Pfad zum data/-Verzeichnis")
    parser.add_argument("--apply", action="store_true", help="Aenderungen tatsaechlich ausfuehren")
    args = parser.parse_args(argv)
    report = apply_cleanup(Path(args.data_dir), apply=args.apply)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
