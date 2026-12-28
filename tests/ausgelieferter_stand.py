"""Liest Dateien im ausgelieferten Stand statt in der Fassung des Betreibers.

``config/permission_gates.json``, ``config/org_hierarchy.json`` und
``agent_profiles.json`` schreibt die laufende App selbst um. Tests, die den
ausgelieferten Inhalt pruefen, waeren sonst je nach Rechner rot.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def ausgeliefert(rel: str) -> str:
    """Inhalt aus dem letzten Commit; ohne Git (z. B. im Image) die Datei selbst."""
    try:
        return subprocess.run(
            ["git", "show", f"HEAD:{rel}"], cwd=ROOT, check=True, capture_output=True,
        ).stdout.decode("utf-8")
    except (OSError, subprocess.CalledProcessError):
        return (ROOT / rel).read_text(encoding="utf-8")
