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

from archon.core.runtime import APP_ROOT, MEMORY_DIR, PROFILE_SSOT_LOCK, atomic_write_json, logger

MutatorResult = Union[bool, List[Dict[str, Any]]]


def get_agent_profiles_ssot_path(override_path: Optional[str] = None) -> str:
    """Return the canonical ``agent_profiles.json`` path (or an explicit override)."""
    if override_path:
        return override_path
    app_ssot = os.path.join(APP_ROOT, "agent_profiles.json")
    if os.path.exists(app_ssot) and os.access(app_ssot, os.W_OK):
        return app_ssot
    mem_ssot = os.path.join(MEMORY_DIR, "agent_profiles.json")
    if os.path.exists(mem_ssot):
        return mem_ssot
    if os.path.isdir(MEMORY_DIR) and os.access(MEMORY_DIR, os.W_OK):
        return mem_ssot
    return app_ssot


def mutate_agent_profiles_ssot(
    mutator: Callable[[List[Dict[str, Any]]], MutatorResult],
    *,
    path: Optional[str] = None,
    backup_fn: Optional[Callable[..., Any]] = None,
    max_backups: int = 3,
    invalidate_cache: bool = False,
) -> bool:
    """Atomically read, mutate, optionally back up, and write ``agent_profiles.json``.

    ``mutator`` receives the parsed list of profile dicts under ``PROFILE_SSOT_LOCK``:
    - Return ``True`` after mutating the list in place to persist changes.
    - Return ``False`` if nothing changed (skips disk write & backup).
    - Return a new ``list`` to replace the profile list (persisted unconditionally).
    """
    target = get_agent_profiles_ssot_path(path)
    if not os.path.exists(target):
        return False

    changed = False
    with PROFILE_SSOT_LOCK:
        if not os.path.exists(target):
            return False
        with open(target, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, list):
            logger.warning("[ProfilesSSOT] %s enthaelt keine Liste — Mutation abgebrochen.", target)
            return False

        result = mutator(data)
        if isinstance(result, list):
            next_data: List[Dict[str, Any]] = result
            changed = True
        else:
            next_data = data
            changed = bool(result)

        if changed:
            if backup_fn is not None:
                backup_fn(target, max_backups=max_backups)
            atomic_write_json(target, next_data)

    if changed and invalidate_cache:
        try:
            from archon.core.profiles import invalidate_hermes_profiles_cache

            invalidate_hermes_profiles_cache()
        except Exception as exc:
            logger.debug("[ProfilesSSOT] Cache-Invalidierung uebersprungen: %s", exc)

    return changed
