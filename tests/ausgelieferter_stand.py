"""Liest Dateien im ausgelieferten Stand statt in der Fassung des Betreibers.

``config/permission_gates.json``, ``config/org_hierarchy.json`` und
``agent_profiles.json`` schreibt die laufende App selbst um. Tests, die den
ausgelieferten Inhalt pruefen, waeren sonst je nach Rechner rot.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

from utils.runtime_files import SEEDED_FILES, example_path

ROOT = Path(__file__).resolve().parents[1]


def ausgeliefert(rel: str) -> str:
    """Inhalt aus dem letzten Commit; ohne Git (z. B. im Image) die Datei selbst."""
    rel = example_path(rel) if rel in SEEDED_FILES else rel
    try:
        return subprocess.run(
            ["git", "show", f"HEAD:{rel}"], cwd=ROOT, check=True, capture_output=True,
        ).stdout.decode("utf-8")
    except (OSError, subprocess.CalledProcessError):
        return (ROOT / rel).read_text(encoding="utf-8")
