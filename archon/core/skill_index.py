"""D09/H-09-2: neutraler Skill-Datei-Index ohne HTTP-Schicht.

Frueher lag ``build_skills_file_index`` in ``archon/routers/skills.py`` und wurde
von ``archon/core/profiles.py`` importiert. Damit verletzte archon.core die
Invariante #2 (kein Router-Import) und backend.operations_enrichment haengte
transitiv an archon.routers. Der Index ist reine Dateisystem-Logik und gehoert
deshalb in archon.core; der Router re-exportiert die Funktion nur noch.
"""
from __future__ import annotations

import functools
import json
import os
import tempfile
import threading
import time
from typing import Any, Dict

from archon.core.paths import OPT_DATA_DIR
from archon.core.runtime import APP_ROOT, DATA_DIR, MEMORY_DIR, WORKSPACE_DIR, logger

_SKILL_INDEX_DISK_PATH = os.path.join(DATA_DIR, "hermes_skills_index.json")
_SKILL_INDEX_LOCK = threading.Lock()
_SKILL_FILE_INDEX: Dict[str, str] = {}
_SKILL_FILE_INDEX_TIME: float = 0.0


def _atomic_write_json(path: str, data: Any) -> None:
    """Temp-Datei + fsync + os.replace — kein halber Cache bei Abbruch."""
    tdir = os.path.dirname(os.path.abspath(path)) or "."
    os.makedirs(tdir, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=tdir, prefix=".skills_cache_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _serialized(lock: threading.Lock):
    def deco(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            with lock:
                return fn(*args, **kwargs)
        return wrapper
    return deco


def get_all_skill_search_roots():
    return [
        os.path.join(APP_ROOT, "antigravity_complete_skills_package"),
        os.path.join(APP_ROOT, "templates", "skills"),
        os.path.join(APP_ROOT, ".agents", "skills"),
        os.path.join(APP_ROOT, "config", "skills"),
        os.path.join(APP_ROOT, "paperclip", "skills"),
        os.path.join(APP_ROOT, "paperclip", ".agents", "skills"),
        os.path.join(APP_ROOT, "paperclip", "packages", "skills-catalog"),
        os.path.join(APP_ROOT, "OpenMontage", ".agents", "skills"),
        os.path.join(APP_ROOT, "OpenMontage", "skills"),
        os.path.join(APP_ROOT, "agent_workspace", "obsidian_vault", "Skripte"),
        os.path.join(OPT_DATA_DIR, "skills"),
        os.path.expanduser("~/.hermes/skills"),
        os.path.join(WORKSPACE_DIR, "data", "hermes_skills"),
        os.path.join(WORKSPACE_DIR, "templates", "skills"),
        os.path.join(WORKSPACE_DIR, ".agents", "skills"),
        os.path.join(MEMORY_DIR, "hermes_skills"),
        "/app/skills",
    ]


@_serialized(_SKILL_INDEX_LOCK)
def build_skills_file_index(force: bool = False):
    """Globaler, atomar gecachter Index aller SKILL.md-Dateien."""
    global _SKILL_FILE_INDEX, _SKILL_FILE_INDEX_TIME
    now = time.time()
    if not force and _SKILL_FILE_INDEX and (now - _SKILL_FILE_INDEX_TIME) < 300.0:
        return _SKILL_FILE_INDEX

    if not force and not _SKILL_FILE_INDEX and os.path.exists(_SKILL_INDEX_DISK_PATH):
        try:
            with open(_SKILL_INDEX_DISK_PATH, "r", encoding="utf-8") as f:
                _SKILL_FILE_INDEX = json.load(f)
                _SKILL_FILE_INDEX_TIME = now
                return _SKILL_FILE_INDEX
        except (OSError, ValueError) as exc:
            logger.debug("[Skills] Disk-Index Cache nicht lesbar, baue neu: %s", exc)

    index: Dict[str, str] = {}
    for s_dir in get_all_skill_search_roots():
        if not os.path.exists(s_dir):
            continue
        try:
            for root, dirs, files in os.walk(s_dir):
                dirs[:] = [d for d in dirs if d not in
                           ("node_modules", ".git", "backups", "__pycache__", ".venv", "venv")
                           and not d.endswith(".bak") and not d.startswith(".")]
                if "node_modules" in root or ".git" in root or "backups" in root or root.endswith(".bak"):
                    continue
                if "SKILL.md" in files:
                    folder_name = os.path.basename(root)
                    skill_path = os.path.join(root, "SKILL.md")
                    if folder_name not in index:
                        index[folder_name] = skill_path
                    if folder_name.startswith("skill-"):
                        stripped = folder_name[6:]
                        if stripped not in index:
                            index[stripped] = skill_path
                    else:
                        prefixed = f"skill-{folder_name}"
                        if prefixed not in index:
                            index[prefixed] = skill_path
        except Exception as exc:
            print(f"[Skills Indexer] Error walking {s_dir}: {exc}")

    _SKILL_FILE_INDEX = index
    _SKILL_FILE_INDEX_TIME = now
    try:
        _atomic_write_json(_SKILL_INDEX_DISK_PATH, index)
    except OSError as exc:
        logger.debug("[Skills] Disk-Index Cache konnte nicht geschrieben werden: %s", exc)
    return index
