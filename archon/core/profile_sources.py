"""Gemeinsame, mtime_ns-gecachte Dateizugriffe fuer Hermes-Profile.

Buendelt die Lese- und Scan-Hilfslogik, die ``archon/core/profiles.py``,
``api_provider.list_real_hermes_profiles`` und
``archon/routers/agent_chat.load_profiles_list`` teilen. Der Per-Datei-Cache
prueft ``st_mtime_ns`` und Groesse, damit unveraenderte YAML-/JSON-Dateien
auch nach einem Profil-Cache-Invalidieren nicht erneut geparst werden.
"""
from __future__ import annotations

import copy
import json
import os
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

_FILE_SIGNATURE = Tuple[int, int]
_TEXT_CACHE: Dict[Tuple[str, str], Tuple[_FILE_SIGNATURE, str]] = {}
_JSON_CACHE: Dict[str, Tuple[_FILE_SIGNATURE, Any]] = {}
_YAML_CACHE: Dict[str, Tuple[_FILE_SIGNATURE, Any]] = {}


def file_signature(path: str) -> Optional[_FILE_SIGNATURE]:
    """Liefert (mtime_ns, size) einer Datei oder None, wenn sie fehlt."""
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (st.st_mtime_ns, st.st_size)


def read_text_cached(path: str, errors: str = "strict") -> str:
    """Liest eine Textdatei mit Per-Datei-mtime_ns-Cache."""
    sig = file_signature(path)
    key = (path, errors)
    if sig is not None:
        cached = _TEXT_CACHE.get(key)
        if cached is not None and cached[0] == sig:
            return cached[1]
    with open(path, "r", encoding="utf-8", errors=errors) as fh:
        text = fh.read()
    if sig is not None:
        _TEXT_CACHE[key] = (sig, text)
    return text


def load_json_cached(path: str) -> Any:
    """Parst eine JSON-Datei mit Per-Datei-mtime_ns-Cache."""
    sig = file_signature(path)
    if sig is not None:
        cached = _JSON_CACHE.get(path)
        if cached is not None and cached[0] == sig:
            return copy.deepcopy(cached[1])
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    if sig is not None:
        _JSON_CACHE[path] = (sig, data)
    return copy.deepcopy(data)


def load_yaml_cached(path: str) -> Any:
    """Parst eine YAML-Datei (oder leeres Dict) mit mtime_ns-Cache."""
    import yaml

    sig = file_signature(path)
    if sig is not None:
        cached = _YAML_CACHE.get(path)
        if cached is not None and cached[0] == sig:
            return copy.deepcopy(cached[1])
    with open(path, "r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh.read()) or {}
    if sig is not None:
        _YAML_CACHE[path] = (sig, data)
    return copy.deepcopy(data)


def list_profile_dirs(profiles_dir: str, sort: bool = True) -> List[str]:
    """Listet sichtbare Profil-Unterordner eines Profile-Verzeichnisses."""
    try:
        entries = os.listdir(profiles_dir)
    except OSError:
        return []
    names = [
        entry for entry in entries
        if not entry.startswith(".") and os.path.isdir(os.path.join(profiles_dir, entry))
    ]
    if sort:
        names.sort()
    return names


def load_first_json(
    candidates: Sequence[str],
    on_error: Optional[Callable[[str, Exception], None]] = None,
) -> Any:
    """Laedt die erste vorhandene, gueltige JSON-Datei aus ``candidates``."""
    for cand in candidates:
        if not os.path.exists(cand):
            continue
        try:
            return load_json_cached(cand)
        except Exception as exc:
            if on_error is not None:
                on_error(cand, exc)
    return None
