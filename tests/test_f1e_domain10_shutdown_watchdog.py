# -*- coding: utf-8 -*-
"""Welle F1e / Domäne 10 — die zwei restlichen MED-Befunde.

1. D10-MED: das 3-s-Einzelfenster in ``archon/services/lifecycle.py`` schneidet
   den 10-s-``gather``, die 5-s-Drainphase und den Watchdog-Stopp ab.
2. D10-MED: ein Startfehler des Watchdog-Supervisors wird in ``main.py``
   verschluckt; der Lifespan startet die App ohne Loop-Überwachung.

Die Tests rufen die echten Funktionen auf und patchen nur Zeitfenster,
Audit-Senke und den Supervisor-Start. Keine Container, keine Dienste,
keine Secrets. Async-Bodies laufen bewusst über ``asyncio.run`` (ohne
``pytest-asyncio``-Plugin).
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

CRITICAL_HOOKS = (
    "on_shutdown_graceful",
    "_cancel_background_tasks",
    "_stop_watchdog_daemon",
)


def _audit_sink(events: list[dict]):
    """Signierte Pflicht-Events aufzeichnen statt echte Audit-DB zu schreiben."""

    def _record(**kwargs: object) -> dict:
        events.append(kwargs)
        return {}

    return _record


def _quiet_liveness(monkeypatch):
    """Loop-Heartbeat im Test neither starten noch echt stoppen."""
    import backend.loop_liveness as liveness

    monkeypatch.setattr(liveness, "start_loop_heartbeat", AsyncMock())
    monkeypatch.setattr(liveness, "stop_loop_heartbeat", AsyncMock())


# ---------------------------------------------------------------------------
# Befund 1 — Hook-Fenster / Gesamtbudget
# ---------------------------------------------------------------------------


def test_f1e_default_hook_windows_cover_inner_shutdown_phases():
    """Mindestens 10 s je kritischem Hook, Gesamtbudget etwa 20 s."""
    from archon.services import lifecycle as lc

    assert 20.0 <= lc._SHUTDOWN_BUDGET_SECONDS <= 25.0, (
        f"Gesamtbudget {lc._SHUTDOWN_BUDGET_SECONDS}s statt ~20s"
    )
    assert lc._HOOK_TIMEOUT_SECONDS >= 10.0, (
        f"Globales Hook-Fenster {lc._HOOK_TIMEOUT_SECONDS}s statt >=10s"
    )
    for name in CRITICAL_HOOKS:
        window = lc._hook_timeout_seconds(name)
        assert window >= 10.0, f"Hook '{name}' bekommt nur {window}s"


def test_f1e_critical_hooks_get_their_full_window(monkeypatch):
    """Laufzeitbeweis: ein hängender Hook wird nicht nach 3 s abgeschnitten.

    Die Fenster werden für den Test skaliert (0,40 s statt 10 s), damit der
    Beweis schnell läuft. Ohne Patch kennt lifecycle.py dieOverride-Tabelle
    nicht und alle Hooks werden auf das globale 0,05-s-Fenster gekappt.
    """
    import backend.audit_log as audit_log
    from archon.services import background_loops, lifecycle as lc

    events: list[dict] = []
    monkeypatch.setattr(audit_log, "_require_audit_event", _audit_sink(events))
    _quiet_liveness(monkeypatch)

    monkeypatch.setattr(lc, "_SHUTDOWN_BUDGET_SECONDS", 1.5)
    monkeypatch.setattr(lc, "_HOOK_TIMEOUT_SECONDS", 0.05)
    # raising=False: auf dem ungepatchten Stand existiert das Dict nicht,
    # der Laufzeitvergleich (elapsed) wird dann trotzdem rot.
    monkeypatch.setattr(
        lc,
        "_HOOK_TIMEOUT_OVERRIDES_SECONDS",
        {name: 0.40 for name in CRITICAL_HOOKS},
        raising=False,
    )

    cancelled: list[str] = []

    def _hanging(name: str):
        async def _hook() -> None:
            try:
                await asyncio.sleep(60)
            except asyncio.CancelledError:
                cancelled.append(name)  # verifiziert, nicht nur auditiert
                raise

        _hook.__name__ = name
        return _hook

    before = len(background_loops._FAILED_CANCELS)
    try:

        async def _flow() -> float:
            loop = asyncio.get_running_loop()
            async with lc.lifespan_context(
                startup_hooks=[],
                shutdown_hooks=[_hanging(n) for n in CRITICAL_HOOKS],
                fail_fast_hooks=set(),
                init_readiness_probe_table=lambda: None,
            ):
                started = loop.time()
            return loop.time() - started

        elapsed = asyncio.run(_flow())
    finally:
        # /readyz konsumiert _FAILED_CANCELS — keine Testreste hinterlassen.
        del background_loops._FAILED_CANCELS[before:]

    assert sorted(cancelled) == sorted(CRITICAL_HOOKS), cancelled
    assert elapsed >= 1.0, (
        f"Shutdown endete nach {elapsed:.2f}s — die Hooks wurden statt "
        "0,40 s jeweils auf 0,05 s gekappt"
    )
    assert elapsed < 1.9, f"Gesamtbudget (1,5 s) überschritten: {elapsed:.2f}s"
    statuses = [
        e["payload"]["status"]
        for e in events
        if e.get("action") == "shutdown_hook"
    ]
    assert statuses.count("failed: TimeoutError") == len(CRITICAL_HOOKS), events


# ---------------------------------------------------------------------------
# Befund 2 — Watchdog-Startfehler sichtbar/escaliert
# ---------------------------------------------------------------------------


def test_f1e_watchdog_start_error_is_raised(monkeypatch):
    """Der RuntimeError darf nicht mehr print+None-verschluckt werden."""
    import main as app_main
    import watchdog_daemon

    def _boom():
        raise RuntimeError("Watchdog-Supervisor-Prozess nicht startbar")

    monkeypatch.setattr(watchdog_daemon, "start_background_watchdog", _boom)
    monkeypatch.setattr(app_main, "watchdog_runner", None)

    with pytest.raises(RuntimeError, match="Watchdog-Supervisor"):
        app_main._start_watchdog_daemon()
    assert app_main.watchdog_runner is None, "kein scheinbar aktiver Runner"


def test_f1e_watchdog_hook_is_fail_fast_in_effective_lifespan(monkeypatch):
    """Die main.py-Fassade übergibt den Watchdog-Hook als fail-fast."""
    import main as app_main
    from archon.services import lifecycle as lc

    captured: dict = {}

    class _Ctx:
        async def __aenter__(self):
            return None

        async def __aexit__(self, *_exc):
            return False

    def _fake_lifespan(**kwargs):
        captured.update(kwargs)
        return _Ctx()

    monkeypatch.setattr(lc, "lifespan_context", _fake_lifespan)

    async def _flow():
        # FastAPI registriert einen async-Generator als lifespan (main.py:891),
        # kein @asynccontextmanager — daher manuell treiben.
        agen = app_main._archon_lifespan(None)
        await agen.__anext__()
        await agen.aclose()

    asyncio.run(_flow())
    assert "_start_watchdog_daemon" in captured["fail_fast_hooks"], captured
    assert "_assert_router_health" in captured["fail_fast_hooks"], captured


def test_f1e_watchdog_start_aborts_real_lifespan(monkeypatch):
    """End-to-end: der echte Hook bricht den echten Lifespan ab."""
    import backend.audit_log as audit_log
    import main as app_main
    import watchdog_daemon
    from archon.services import lifecycle as lc

    monkeypatch.setattr(audit_log, "_require_audit_event", _audit_sink([]))
    _quiet_liveness(monkeypatch)

    def _boom():
        raise RuntimeError("Watchdog-Supervisor-Prozess nicht startbar")

    monkeypatch.setattr(watchdog_daemon, "start_background_watchdog", _boom)
    monkeypatch.setattr(app_main, "watchdog_runner", None)

    async def _flow():
        async with lc.lifespan_context(
            startup_hooks=[app_main._start_watchdog_daemon],
            shutdown_hooks=[],
            fail_fast_hooks={"_start_watchdog_daemon"},
            init_readiness_probe_table=lambda: None,
        ):
            pass  # darf nie erreicht werden

    with pytest.raises(RuntimeError, match="Watchdog-Supervisor"):
        asyncio.run(_flow())
