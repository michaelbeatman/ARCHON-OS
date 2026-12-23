"""D09/H-09-2: neutraler Skill-Datei-Index ohne HTTP-Schicht (reine
Dateisystem-Logik in archon.core; der Router re-exportiert die Funktion)."""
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
_SKILL_INDEX_TTL = 300.0
_REFRESH_LOCK = threading.Lock()  # gehalten, solange ein Hintergrund-Rundgang laeuft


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
    roots = [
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
    # Hermes-Desktop-App (Windows): eigenes Home unter %LOCALAPPDATA%\hermes —
    # ohne diesen Root fehlen Desktop-only-Skills im Archon-Katalog.
    if os.environ.get("LOCALAPPDATA"):
        roots.append(os.path.join(os.environ["LOCALAPPDATA"], "hermes", "skills"))
    return roots


def _refresh_in_background() -> None:
    """Startet hoechstens einen Rundgang; Leser behalten solange den alten Index."""
    if not _REFRESH_LOCK.acquire(blocking=False):
        return

    def _run() -> None:
        try:
            _build_index_locked(force=False)
        except Exception as exc:
            logger.warning("[Skills] Index-Auffrischung fehlgeschlagen, alter Stand bleibt: %s", exc)
        finally:
            _REFRESH_LOCK.release()

    try:
        threading.Thread(target=_run, daemon=True, name="skill-index-refresh").start()
    except RuntimeError:
        _REFRESH_LOCK.release()
        raise


def build_skills_file_index(force: bool = False):
    """Globaler Index aller SKILL.md-Dateien.

    Ein abgelaufener Index wird sofort geliefert und im Hintergrund erneuert:
    der Rundgang ueber den Windows-Mount dauert rund 8 s und lief frueher in
    der Anfrage des Nutzers. ``force=True`` wartet auf den frischen Stand.
    """
    index = _SKILL_FILE_INDEX
    if force or not index:
        return _build_index_locked(force=force)
    if (time.time() - _SKILL_FILE_INDEX_TIME) >= _SKILL_INDEX_TTL:
        _refresh_in_background()
    return index


@_serialized(_SKILL_INDEX_LOCK)
def _build_index_locked(force: bool = False):
    """Rundgang ueber alle Skill-Ordner; immer nur einer gleichzeitig."""
    global _SKILL_FILE_INDEX, _SKILL_FILE_INDEX_TIME
    now = time.time()
    if not force and _SKILL_FILE_INDEX and (now - _SKILL_FILE_INDEX_TIME) < _SKILL_INDEX_TTL:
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
