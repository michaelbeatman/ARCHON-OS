"""Single canonical SSOT writer for ``agent_profiles.json``.

All runtime mutations to ``agent_profiles.json`` (profile CRUD, gateway status,
orchestration auto-hire/standby, org-chart sync, settings_state sync) funnel
through :func:`mutate_agent_profiles_ssot` so every read-modify-write runs
inside ``PROFILE_SSOT_LOCK`` and writes atomically via ``atomic_write_json``.
"""
from __future__ import annotations

import json
import os
from typing import Any, Callable, Dict, List, Optional, Union

from archon.core.hermes_parking import sync_parked_profiles
from archon.core.runtime import APP_ROOT, MEMORY_DIR, PROFILE_SSOT_LOCK, atomic_write_json, logger

MutatorResult = Union[bool, List[Dict[str, Any]]]
_CACHE_INVALIDATORS: List[Callable[[], None]] = []


def register_profiles_cache_invalidator(fn: Callable[[], None]) -> None:
    """Registriert einen Cache-Invalidierungs-Callback ohne Rueckimport auf profiles."""
    if fn not in _CACHE_INVALIDATORS:
        _CACHE_INVALIDATORS.append(fn)


def _is_writable_ssot_file(file_path: str) -> bool:
    parent = os.path.dirname(os.path.abspath(file_path)) or "."
    return (
        os.path.exists(file_path)
        and os.access(file_path, os.W_OK)
        and os.access(parent, os.W_OK)
    )


def get_agent_profiles_ssot_path(
    override_path: Optional[str] = None,
    *,
    app_root: Optional[str] = None,
    memory_dir: Optional[str] = None,
) -> str:
    """Return the canonical ``agent_profiles.json`` path (or an explicit override)."""
    if override_path:
        return override_path
    eff_app_root = app_root or APP_ROOT
    eff_memory_dir = memory_dir or MEMORY_DIR
    app_ssot = os.path.join(eff_app_root, "agent_profiles.json")
    if _is_writable_ssot_file(app_ssot):
        return app_ssot
    mem_ssot = os.path.join(eff_memory_dir, "agent_profiles.json")
    if os.path.exists(mem_ssot):
        return mem_ssot
    if os.path.isdir(eff_memory_dir) and os.access(eff_memory_dir, os.W_OK):
        return mem_ssot
    return app_ssot


def mutate_agent_profiles_ssot(
    mutator: Callable[[List[Dict[str, Any]]], MutatorResult],
    *,
    path: Optional[str] = None,
    app_root: Optional[str] = None,
    memory_dir: Optional[str] = None,
    backup_fn: Optional[Callable[..., Any]] = None,
    max_backups: int = 3,
    invalidate_cache: bool = False,
) -> bool:
    """Atomically read, mutate, optionally back up, and write ``agent_profiles.json``.

    ``mutator`` receives the parsed list of profile dicts under ``PROFILE_SSOT_LOCK``:
    - Return ``True`` after mutating the list in place to persist changes.
    - Return ``False`` if nothing changed (skips disk write & backup).
    - Return a new ``list`` to replace the profile list (persisted unconditionally).

    When ``APP_ROOT/agent_profiles.json`` is read-only and the writable
    ``MEMORY_DIR/agent_profiles.json`` does not exist yet, the read-only file
    serves as seed and the mutated list is persisted to ``MEMORY_DIR``.
    """
    eff_app_root = app_root or APP_ROOT
    target = get_agent_profiles_ssot_path(path, app_root=app_root, memory_dir=memory_dir)
    app_seed = os.path.join(eff_app_root, "agent_profiles.json")

    def _resolve_read_source() -> Optional[str]:
        if os.path.exists(target):
            return target
        if path is None and os.path.exists(app_seed):
            return app_seed
        return None

    if _resolve_read_source() is None:
        return False

    changed = False
    with PROFILE_SSOT_LOCK:
        read_source = _resolve_read_source()
        if read_source is None:
            return False
        with open(read_source, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, list):
            logger.warning("[ProfilesSSOT] %s enthaelt keine Liste — Mutation abgebrochen.", read_source)
            return False

        result = mutator(data)
        if isinstance(result, list):
            next_data: List[Dict[str, Any]] = result
            changed = True
        else:
            next_data = data
            changed = bool(result)

        if changed:
            if backup_fn is not None and os.path.exists(target):
                backup_fn(target, max_backups=max_backups)
            atomic_write_json(target, next_data)
            if path is None:
                sync_parked_profiles(next_data)

    if changed and invalidate_cache:
        for _inv in list(_CACHE_INVALIDATORS):
            try:
                _inv()
            except Exception as exc:
                logger.debug("[ProfilesSSOT] Cache-Invalidierung uebersprungen: %s", exc)

    return changed
