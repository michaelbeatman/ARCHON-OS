"""WELLE-01 / -19 / -21: HTTP-Antwortsemantik darf Fehlschläge nicht als Erfolg verkaufen.

Aus dem neutralen 16-Domänen-Scan (2026-12-01):
- WELLE-01: `GET /api/demo/showcase` liess die bewusste Blockade
  (`DemoShowcaseBlocked`, ausserhalb des Demo-Modus) unbehandelt in den
  Catch-All laufen -> 500 `internal_error` + Traceback (die einzigen 500er im
  Log). Erwartet: 4xx (403), kein Serverfehler.
- WELLE-19: `GET /api/traces/{task_id}` antwortete fuer unbekannte IDs mit
  200 `success` + leerer Trace. Ein Fehlschlag, der als Erfolg gelesen wird.
- WELLE-21: `GET /api/notifications/recent?limit=-1` bzw. `?limit=2**31-1`
  reichte den Wert unverändert an SQLite durch (volle Tabelle, wächst mit ihr).
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, cast

import pytest
from fastapi import HTTPException


def _request_without_state() -> Any:
    """Minimal-Request: `_resolve_request_lang` braucht `.state` und `.headers`."""
    return SimpleNamespace(state=None, headers={})


# --- WELLE-01 -----------------------------------------------------------------


def test_welle_01_demo_showcase_blockade_antwortet_403(monkeypatch):
    from archon.routers import demo
    from backend.demo_mode import DemoShowcaseBlocked

    def _blockiert(*_args, **_kwargs):
        raise DemoShowcaseBlocked("serves synthetic data only in demo mode")

    monkeypatch.setattr(demo, "get_demo_showcase", _blockiert)

    with pytest.raises(HTTPException) as excinfo:
        demo.api_demo_showcase(request=cast(Any, _request_without_state()), lang="en")

    assert excinfo.value.status_code == 403, "Blockade muss 403 sein, nicht 500"
    assert cast(dict, excinfo.value.detail)["code"] == "demo_showcase_unavailable"


def test_welle_01_demo_showcase_erfolgsfall_bleibt_unveraendert(monkeypatch):
    from archon.routers import demo

    monkeypatch.setattr(demo, "get_demo_showcase", lambda lang: {"demo": lang})
    ergebnis = demo.api_demo_showcase(request=cast(Any, _request_without_state()), lang="en")

    assert ergebnis == {"demo": "en"}


# --- WELLE-19 -----------------------------------------------------------------


def test_welle_19_unbekannte_task_id_antwortet_404(monkeypatch):
    from archon.routers import resilience
    from backend import time_travel_debugger as ttd

    monkeypatch.setattr(ttd.time_travel_debugger, "get_task_trace", lambda task_id: [])

    with pytest.raises(HTTPException) as excinfo:
        resilience.api_get_task_trace("definitely-not-exist")

    assert excinfo.value.status_code == 404
    assert cast(dict, excinfo.value.detail)["code"] == "trace_not_found"


def test_welle_19_bekannte_task_id_liefert_trace(monkeypatch):
    from archon.routers import resilience
    from backend import time_travel_debugger as ttd

    zeilen = [{"step_index": 0, "tool": "read_file"}]
    monkeypatch.setattr(ttd.time_travel_debugger, "get_task_trace", lambda task_id: zeilen)

    antwort = resilience.api_get_task_trace("task-1")

    assert antwort["status"] == "success"
    assert antwort["trace"] == zeilen


# --- WELLE-21 -----------------------------------------------------------------


def test_welle_21_limit_wird_auf_sinnvolle_werte_begrenzt(monkeypatch):
    from archon.routers import resilience
    from backend.notification_hub import notification_hub

    gesehen: dict[str, int] = {}

    def _merken(limit):
        gesehen["limit"] = limit
        return []

    monkeypatch.setattr(notification_hub, "list_recent", _merken)

    resilience.api_list_recent_notifications(limit=-1)
    assert gesehen["limit"] == 1, "negatives limit lief unverändert bis SQLite durch"

    resilience.api_list_recent_notifications(limit=2**31 - 1)
    assert gesehen["limit"] == 500, "unbegrenztes limit lief unverändert bis SQLite durch"

    resilience.api_list_recent_notifications(limit=50)
    assert gesehen["limit"] == 50, "normales limit darf nicht verändert werden"
