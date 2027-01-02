"""Verzeichnis der Projektordner im Vault (``01_PROJEKTE``).

Karten ohne festen Projektordner suchten bei jedem Oeffnen alle Projektordner ab.
Auf einem Laufwerk, das in den Container eingebunden ist, kostet jeder Zugriff
Millisekunden und die Suche damit Sekunden.
"""

from __future__ import annotations

import os
import threading
import time
from pathlib import Path
from typing import Dict, List, Tuple

_ARTIFACT_DIRS = ("03_Endprodukte", "01_Zwischenberichte")
_TTL_S = 30.0
_LOCK = threading.Lock()
_CACHE: Dict[str, Tuple[float, List[str], Dict[str, List[str]]]] = {}


def project_dir_names(vault: Path) -> List[str]:
    """Namen aller Projektordner, immer frisch: ein einziger Verzeichniszugriff."""
    try:
        with os.scandir(vault / "01_PROJEKTE") as entries:
            return [e.name for e in entries if e.is_dir()]
    except OSError:
        return []


def _file_names(folder: Path) -> List[str]:
    try:
        return os.listdir(folder)
    except OSError:
        return []


def artifact_names(vault: Path, projects: List[str]) -> Dict[str, List[str]]:
    """Dateinamen in Endprodukten und Zwischenberichten je Projekt, hoechstens 30 s alt.

    Ein neuer oder entfernter Projektordner verwirft den Stand sofort.
    """
    root = vault / "01_PROJEKTE"
    key = str(root)
    with _LOCK:
        known = _CACHE.get(key)
        if known and known[1] == projects and time.monotonic() - known[0] < _TTL_S:
            return known[2]
        names = {p: [n for sub in _ARTIFACT_DIRS for n in _file_names(root / p / sub)] for p in projects}
        _CACHE[key] = (time.monotonic(), list(projects), names)
        return names
