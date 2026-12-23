"""Router-Sperre fuer abschaltbare Module (``backend.module_registry``).

Die Routen bleiben registriert, antworten bei ausgeschaltetem Modul aber mit
404 und fassen keine Datenbank an. Der Schalter wirkt dadurch sofort in beide
Richtungen, ohne Neustart.
"""

from __future__ import annotations

from typing import Callable

from fastapi import HTTPException


def require_module(module_id: str) -> Callable[[], None]:
    """FastAPI-Dependency: 404 ``module_disabled``, solange das Modul aus ist."""

    def _gate() -> None:
        from backend.module_registry import is_module_enabled

        if not is_module_enabled(module_id):
            raise HTTPException(
                status_code=404,
                detail={"code": "module_disabled", "params": {"module_id": module_id}},
            )

    return _gate
