"""Final MED C6 (07-04): Kalender-Wartungs-Thread ist stoppbar.

Befund: ``backend/calendar_maintenance.py`` startete beim Import einen
``while True``-Thread (``daemon=True``, ``_t.sleep``) OHNE Stop-Event;
``_maint_started`` wurde nie zurueckgesetzt, es gab keinen Join im Shutdown.

Kriterium: Lifespan-Shutdown setzt das Event, ``join(timeout=10)``,
``_maint_started=False``.
"""

from __future__ import annotations

import time

from backend.operations_calendar import OperationsCalendarManager


def _fresh_started_false():
    OperationsCalendarManager._maint_started = False
    OperationsCalendarManager._maint_stop.clear()


def test_start_then_stop_sets_event_joins_and_resets_flag(monkeypatch):
    mgr = OperationsCalendarManager()
    calls: list[int] = []
    monkeypatch.setattr(mgr, "run_maintenance_cycle", lambda: calls.append(1))
    _fresh_started_false()

    mgr.start_background_maintenance(interval_sec=60, initial_delay_sec=0)
    assert OperationsCalendarManager._maint_started is True

    for _ in range(200):
        if calls:
            break
        time.sleep(0.01)
    assert calls, "Wartungszyklus lief nicht an"

    stopped = mgr.stop_background_maintenance(timeout=10)
    assert stopped is True
    assert OperationsCalendarManager._maint_stop.is_set()
    assert OperationsCalendarManager._maint_started is False
    thread = OperationsCalendarManager._maint_thread
    assert thread is None or not thread.is_alive()


def test_double_start_does_not_spawn_second_thread(monkeypatch):
    mgr = OperationsCalendarManager()
    monkeypatch.setattr(mgr, "run_maintenance_cycle", lambda: None)
    _fresh_started_false()

    mgr.start_background_maintenance(interval_sec=60, initial_delay_sec=0)
    first = OperationsCalendarManager._maint_thread
    mgr.start_background_maintenance(interval_sec=60, initial_delay_sec=0)
    assert OperationsCalendarManager._maint_thread is first
    mgr.stop_background_maintenance(timeout=10)


def test_restart_after_stop_works(monkeypatch):
    mgr = OperationsCalendarManager()
    monkeypatch.setattr(mgr, "run_maintenance_cycle", lambda: None)
    _fresh_started_false()

    mgr.start_background_maintenance(interval_sec=60, initial_delay_sec=0)
    mgr.stop_background_maintenance(timeout=10)
    assert OperationsCalendarManager._maint_started is False

    mgr.start_background_maintenance(interval_sec=60, initial_delay_sec=0)
    assert OperationsCalendarManager._maint_started is True
    mgr.stop_background_maintenance(timeout=10)


def test_shutdown_hook_is_registered_in_main():
    import main

    names = [getattr(h, "__name__", "") for h in main._SHUTDOWN_HOOKS]
    assert "_stop_calendar_maintenance" in names, "Wartungs-Stop fehlt im Lifespan-Shutdown"
