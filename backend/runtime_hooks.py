# -*- coding: utf-8 -*-
"""Stdlib-only runtime hook & lazy attribute resolver for cycle-free Layer-0 modules.

Resolves cross-module runtime dependencies via ``sys.modules`` (preserving all
test monkeypatches on both target modules and ``sys.modules``) with on-demand
``importlib.import_module`` fallback, without introducing static AST import
cycles between core backend layers.
"""

from __future__ import annotations

import importlib
import sys
from typing import Any, Callable, Dict, Optional

_REGISTERED: Dict[str, Any] = {}


def register_hook(slot: str, value: Any) -> None:
    """Register an explicit runtime callback/object for a named slot."""
    _REGISTERED[slot] = value


def resolve_hook(module_name: str, attr: str, *, slot: Optional[str] = None) -> Any:
    """Resolve ``attr`` from ``sys.modules[module_name]`` (or import on demand).

    Live ``sys.modules`` lookup takes precedence over static registration so
    ``monkeypatch.setitem(sys.modules, ...)`` and ``monkeypatch.setattr(mod, ...)``
    always remain effective in tests.
    """
    mod = sys.modules.get(module_name)
    if mod is not None and hasattr(mod, attr):
        return getattr(mod, attr)
    if slot and slot in _REGISTERED:
        return _REGISTERED[slot]
    mod = importlib.import_module(module_name)
    return getattr(mod, attr)


class LazyModuleProxy:
    """Transparent attribute-forwarding proxy to a runtime-resolved singleton."""

    __slots__ = ("_module_name", "_attr")

    def __init__(self, module_name: str, attr: str) -> None:
        self._module_name = module_name
        self._attr = attr

    def _target(self) -> Any:
        return resolve_hook(self._module_name, self._attr)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._target(), name)

    def __setattr__(self, name: str, value: Any) -> None:
        if name in ("_module_name", "_attr"):
            object.__setattr__(self, name, value)
            return
        setattr(self._target(), name, value)

    def __delattr__(self, name: str) -> None:
        delattr(self._target(), name)


def make_lazy_callable(module_name: str, attr: str) -> Callable[..., Any]:
    """Return a thin wrapper forwarding calls to ``resolve_hook(module_name, attr)``."""

    def _call(*args: Any, **kwargs: Any) -> Any:
        return resolve_hook(module_name, attr)(*args, **kwargs)

    _call.__name__ = attr
    return _call
