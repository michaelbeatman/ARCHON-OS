"""Final MED C5 (07-03): Der RAG-Sync Exit-Code wird geloggt/alarmiert.

Befund: ``trigger_background_rag_sync`` startete den Sync per
``Popen(..., DEVNULL)`` und legte den Prozess nur als Modul-Attribut ab;
``poll()`` lief erst beim naechsten Upload — der Exit-Code wurde NIE sichtbar.

Kriterium: Exit-Code im Log/Audit; bei ``!= 0`` ein CRITICAL-Alarm.
"""

from __future__ import annotations

import time
from types import SimpleNamespace

import main


def test_success_exit_is_logged_as_info(monkeypatch):
    logs: list[tuple[str, tuple]] = []
    monkeypatch.setattr(main.logger, "info", lambda *a, **k: logs.append(("info", a)))
    monkeypatch.setattr(main.logger, "critical", lambda *a, **k: logs.append(("critical", a)))

    main._await_rag_sync_process(SimpleNamespace(wait=lambda: 0))

    assert any(lvl == "info" and "exit=0" in " ".join(map(str, a)) for lvl, a in logs)
    assert not any(lvl == "critical" for lvl, _ in logs)


def test_nonzero_exit_raises_critical_alarm(monkeypatch):
    logs: list[tuple[str, tuple]] = []
    monkeypatch.setattr(main.logger, "info", lambda *a, **k: logs.append(("info", a)))
    monkeypatch.setattr(main.logger, "critical", lambda *a, **k: logs.append(("critical", a)))
    events: list[tuple] = []
    monkeypatch.setattr(main, "broadcast_event", lambda *a, **k: events.append((a, k)))

    main._await_rag_sync_process(SimpleNamespace(wait=lambda: 7))

    assert any(lvl == "critical" and "exit=7" in " ".join(map(str, a)) for lvl, a in logs)
    assert events, "bei exit!=0 muss ein Alarm-Event entstehen"


def test_register_starts_waiter_and_stores_process(monkeypatch):
    seen: list = []
    monkeypatch.setattr(main, "_await_rag_sync_process", lambda proc: seen.append(proc))
    proc = SimpleNamespace(wait=lambda: 0, poll=lambda: None)

    main.register_rag_sync_process(proc)

    for _ in range(100):
        if seen:
            break
        time.sleep(0.02)
    assert seen == [proc], "Waiter-Thread hat den Prozess nicht beobachtet"
    assert main._RAG_SYNC_PROCESS is proc
