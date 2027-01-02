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
from typing import Dict, List, Set, Tuple

_ARTIFACT_DIRS = ("03_Endprodukte", "01_Zwischenberichte")
_TTL_S = 30.0
_LOCK = threading.Lock()
_CACHE: Dict[str, Tuple[float, Dict[str, List[str]]]] = {}
_REFRESHING: Set[str] = set()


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


def _project_files(project: Path) -> List[str]:
    return [name for sub in _ARTIFACT_DIRS for name in _file_names(project / sub)]


def _refresh(root: Path, projects: List[str]) -> None:
    key = str(root)
    try:
        names = {p: _project_files(root / p) for p in projects}
        with _LOCK:
            _CACHE[key] = (time.monotonic(), names)
    finally:
        with _LOCK:
            _REFRESHING.discard(key)


def artifact_names(vault: Path, projects: List[str]) -> Dict[str, List[str]]:
    """Dateinamen in Endprodukten und Zwischenberichten je Projekt.

    Der gemerkte Stand kommt sofort; ist er aelter als 30 s, wird er im Hintergrund
    erneuert. Neue Projektordner werden gleich gelesen, entfernte entfallen.
    """
    root = vault / "01_PROJEKTE"
    key = str(root)
    with _LOCK:
        at, known = _CACHE.get(key, (time.monotonic(), {}))
    names = {p: known[p] if p in known else _project_files(root / p) for p in projects}
    with _LOCK:
        if names.keys() != known.keys():
            _CACHE[key] = (at, names)
        refresh = time.monotonic() - at >= _TTL_S and key not in _REFRESHING
        if refresh:
            _REFRESHING.add(key)
    if refresh:
        threading.Thread(target=_refresh, args=(root, list(projects)), name="vault-index", daemon=True).start()
    return names
