"""Final MED 07-01 / C3: MoA-Abbruch laesst keine verwaisten Provider-Calls zurueck.

Befund: ``token.check()`` stand vor dem ``try``; ``asyncio.gather`` lief ohne
``return_exceptions``/``finally``. Bricht EIN Kind ab, propagiert gather die
Ausnahme, laesst die Geschwister-MoA-Calls aber als verwaiste Provider-Calls
weiterlaufen.

Kriterium: Abbruch waehrend MoA ⇒ ALLE Kinder ``cancelled``, keiner laeuft zu
Ende (keine verwaisten Provider-Calls).
"""

from __future__ import annotations

import asyncio
from pathlib import Path

import core_dispatcher

ROOT = Path(__file__).resolve().parents[2]


def test_one_child_failure_cancels_all_siblings():
    cancelled: list[str] = []
    completed: list[str] = []

    async def scenario():
        async def failing():
            await asyncio.sleep(0)  # Geschwister starten lassen
            raise asyncio.CancelledError("simulated token.check()")

        async def blocking(name: str):
            try:
                await asyncio.sleep(30)
            except asyncio.CancelledError:
                cancelled.append(name)
                raise
            completed.append(name)
            return name

        tasks = [
            asyncio.create_task(failing()),
            asyncio.create_task(blocking("b")),
            asyncio.create_task(blocking("c")),
        ]
        raised = False
        try:
            await core_dispatcher._gather_with_cancellation(tasks)
        except asyncio.CancelledError:
            raised = True
        return tasks, raised

    tasks, raised = asyncio.run(scenario())
    assert raised, "der Abbruch muss propagiert werden"
    assert completed == [], "kein Geschwister-Call darf weiterlaufen"
    assert sorted(cancelled) == ["b", "c"], cancelled
    assert all(t.cancelled() for t in tasks), "alle Kinder muessen abgebrochen sein"


def test_external_token_cancel_stops_registered_children():
    from backend.cancellation import CancelToken

    cancelled: list[str] = []

    async def scenario():
        token = CancelToken("moa:test-cancel")

        async def blocking(name: str):
            try:
                await asyncio.sleep(30)
            except asyncio.CancelledError:
                cancelled.append(name)
                raise
            return name

        tasks = [asyncio.create_task(blocking("x")), asyncio.create_task(blocking("y"))]
        gather_task = asyncio.create_task(core_dispatcher._gather_with_cancellation(tasks, token))
        await asyncio.sleep(0.05)  # Kinder sind am Provider-Call
        token.cancel("kill_switch")
        try:
            await gather_task
        except asyncio.CancelledError:
            pass
        return tasks

    tasks = asyncio.run(scenario())
    assert sorted(cancelled) == ["x", "y"], cancelled
    assert all(t.cancelled() for t in tasks)


def test_success_path_returns_results_in_order():
    async def ok(name: str):
        await asyncio.sleep(0)
        return name

    async def scenario():
        tasks = [asyncio.create_task(ok("a")), asyncio.create_task(ok("b"))]
        return await core_dispatcher._gather_with_cancellation(tasks)

    assert asyncio.run(scenario()) == ["a", "b"]


def test_boardroom_moa_uses_the_cancellation_helper():
    src = (ROOT / "archon/core/dispatch_boardroom_rounds.py").read_text(encoding="utf-8")
    assert "_gather_with_cancellation(moa_tasks, token)" in src
    assert "moa_results = await asyncio.gather(*moa_tasks)" not in src
