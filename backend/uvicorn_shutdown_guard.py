"""Begrenzt uvicorns Graceful-Shutdown.

Problem: `uvicorn --reload` wartet beim Code-Wechsel unbegrenzt auf offene
Connections/Streams ("Waiting for connections to close"), weil
`timeout_graceful_shutdown` standardmäßig None ist. Jede Dateiänderung friert
den Server dadurch dauerhaft ein.

Dieses Modul patcht `Server._wait_tasks_to_complete` beim Import: nach
`SHUTDOWN_GRACE_SECONDS` wird `force_exit` gesetzt, uvicorn bricht die
Warteschleife ab und führt anschließend den Lifespan-Shutdown aus (der unsere
Hintergrund-Tasks abbricht).

Der Patch ist idempotent und greift nur, wenn uvicorn geladen ist.

D10-M7 / R3-10-01: zusaetzlich wird ``Server.shutdown`` (Connection-Drain +
Lifespan) begrenzt. Es gibt jetzt EIN Budget-SSOT: den Lifespan-Wert aus
``archon.services.lifecycle._SHUTDOWN_BUDGET_SECONDS`` (20 s) plus Puffer.
Der äussere Guard darf den Lifespan nicht vor dem Checkpoint-/WAL-Flush
abschneiden; er ist nur der letzte Rueckhalt gegen einen unendlichen Hang.
"""

from __future__ import annotations

import asyncio
import logging

logger = logging.getLogger("archon.shutdown_guard")

# SSOT: der Lifespan in archon/services/lifecycle.py besitzt das Budget.
LIFESPAN_SSOT_SOURCE = "archon.services.lifecycle._SHUTDOWN_BUDGET_SECONDS"
_FALLBACK_LIFESPAN_BUDGET_SECONDS = 20.0
SHUTDOWN_BUFFER_SECONDS = 5.0
SHUTDOWN_GRACE_SECONDS = 5.0


def lifespan_ssot_seconds() -> float:
    """Liest das Lifespan-Budget aus der SSOT (fail-closed: konservativer Wert)."""
    try:
        from archon.services.lifecycle import _SHUTDOWN_BUDGET_SECONDS

        return max(0.0, float(_SHUTDOWN_BUDGET_SECONDS))
    except Exception as exc:  # pragma: no cover - nur bei Importfehler
        logger.warning("[shutdown_guard] Lifespan-SSOT nicht lesbar: %s", exc)
        return _FALLBACK_LIFESPAN_BUDGET_SECONDS


def budget_ssot() -> dict:
    """Einzige Budgetquelle fuer alle Shutdown-Guards (inkl. Puffer)."""
    base = lifespan_ssot_seconds()
    total = max(25.0, base + SHUTDOWN_BUFFER_SECONDS)
    return {
        "source": LIFESPAN_SSOT_SOURCE,
        "lifecycle_seconds": base,
        "buffer_seconds": SHUTDOWN_BUFFER_SECONDS,
        "total_seconds": total,
    }


_BUDGET = budget_ssot()
# Der Connection-Drain liegt INNERHALB des Gesamtbudgets, nicht zusätzlich
# dazu — sonst wird der Lifespan erneut gekürzt.
LIFESPAN_BUDGET_SECONDS = max(_BUDGET["lifecycle_seconds"],
                              _BUDGET["total_seconds"] - SHUTDOWN_GRACE_SECONDS)
TOTAL_SHUTDOWN_BUDGET_SECONDS = _BUDGET["total_seconds"]


def install() -> bool:
    try:
        import uvicorn.server as uv_server
    except Exception:
        return False

    server_cls = uv_server.Server
    if getattr(server_cls, "_archon_shutdown_patched", False):
        return True

    original = server_cls._wait_tasks_to_complete

    async def _wait_bounded(self):
        try:
            await asyncio.wait_for(original(self), timeout=SHUTDOWN_GRACE_SECONDS)
        except asyncio.TimeoutError:
            pending = len(getattr(self.server_state, "connections", []) or []) + len(
                getattr(self.server_state, "tasks", []) or []
            )
            logger.warning(
                "[shutdown_guard] Graceful Shutdown nach %.0fs abgebrochen (%d offene Verbindung/Task).",
                SHUTDOWN_GRACE_SECONDS,
                pending,
            )
            self.force_exit = True

    setattr(server_cls, "_wait_tasks_to_complete", _wait_bounded)
    setattr(server_cls, "_archon_shutdown_patched", True)

    if not getattr(server_cls, "_archon_total_shutdown_patched", False):
        original_shutdown = server_cls.shutdown

        async def _shutdown_bounded(self, *args, **kwargs):
            try:
                await asyncio.wait_for(
                    original_shutdown(self, *args, **kwargs), timeout=TOTAL_SHUTDOWN_BUDGET_SECONDS
                )
            except asyncio.TimeoutError:
                logger.error(
                    "[shutdown_guard] Gesamt-Shutdown nach %.0fs abgebrochen.",
                    TOTAL_SHUTDOWN_BUDGET_SECONDS,
                )
                self.force_exit = True

        setattr(server_cls, "shutdown", _shutdown_bounded)
        setattr(server_cls, "_archon_total_shutdown_patched", True)

    logger.info(
        "[shutdown_guard] aktiv (drain=%.0fs, gesamt=%.0fs)",
        SHUTDOWN_GRACE_SECONDS,
        TOTAL_SHUTDOWN_BUDGET_SECONDS,
    )
    return True
