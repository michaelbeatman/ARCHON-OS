"""Zentrale Registry für Fire-and-Forget-Coroutines.

Problem: ``asyncio.create_task(...)`` ohne Referenz. Der Event Loop haelt nur
Weak References; Tasks koennen vor oder waehrend der Ausführung
garbage-collected werden, und Exceptions bleiben unbeobachtet. In Archon
betraf das Sandy-Staffing, den Fan-In und die komplette Synthese-Kaskade —
Projekte blieben dauerhaft im Zustand "alle Ergebnisse da, Synthese nie
gestartet".

Dieses Modul ist bewusst zyklenfrei (kein Import aus main.py), damit es aus
archon.core.orchestration und archon.routers.* genutzt werden kann.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Coroutine, Dict, List, Optional

logger = logging.getLogger("archon_os.tasks")

__all__ = ["spawn", "pending", "cancel_all", "get"]

# R3-07-02 / HANDOFF (F4 besitzt diese Datei, NICHT die fünf Produktivpfade):
# Die folgenden Stellen laufen weiterhin mit nacktem create_task und sind
# TABU fuer F4. Sie muessen in einem spaeteren Modul auf spawn() umgestellt
# werden — inkl. bestehendem _on_resume_done-Callback bei dag_resume:
#   archon/routers/decisions.py:1305            asyncio.create_task(resume_workflow_run(...))
#   archon/routers/v2_capabilities.py:361       _asyncio.create_task(resume_workflow_run(...))
#   backend/dag_resume.py:451                   asyncio.create_task(_resume_runner())
#   archon/routers/operations_calendar.py:153   loop.create_task(_send_all())
#   backend/plugin_manager.py:392               asyncio.create_task(plugin.on_unload())

_TASKS: Dict[asyncio.Task, str] = {}


def spawn(coro: Coroutine, name: str = "") -> asyncio.Task:
    """Startet eine Coroutine mit stabiler Referenz und Exception-Logging."""
    task = asyncio.create_task(coro, name=name or None)

    def _done(done: asyncio.Task) -> None:
        _TASKS.pop(done, None)
        if done.cancelled():
            return
        exc = done.exception()
        if exc is not None:
            logger.error(
                "[TaskRegistry] Unhandled exception in '%s': %s",
                name or done.get_name(), exc, exc_info=exc,
            )

    _TASKS[task] = name or task.get_name()
    task.add_done_callback(_done)
    return task


def pending() -> List[str]:
    return [name for task, name in _TASKS.items() if not task.done()]


async def cancel_all() -> int:
    """Bricht alle registrierten Tasks ab (Shutdown).

    Audit 23.11.2026: begrenztes Warten, sonst kann ein Task, der Cancellation
    ignoriert, den Shutdown beliebig lange blockieren. Bei Timeout bleiben noch
    laufende Zombie-Tasks in ``_TASKS`` erhalten statt still geloescht zu werden.
    """
    tasks = [t for t in list(_TASKS) if not t.done()]
    for task in tasks:
        task.cancel()
    timed_out = False
    if tasks:
        try:
            await asyncio.wait_for(
                asyncio.gather(*tasks, return_exceptions=True), timeout=10.0
            )
        except asyncio.TimeoutError:
            timed_out = True
            still_running = [t for t in tasks if not t.done()]
            logger.error(
                "[TaskRegistry] %s/%s Task(s) haben Cancellation nicht innerhalb "
                "von 10 s beendet — bleiben als Zombie-Warnung registriert.",
                len(still_running), len(tasks),
            )
    removed = 0
    for task in tasks:
        if task.done() or not timed_out:
            _TASKS.pop(task, None)
            removed += 1
    return removed


def get(name: str) -> Optional[asyncio.Task]:
    for task, task_name in _TASKS.items():
        if task_name == name and not task.done():
            return task
    return None
