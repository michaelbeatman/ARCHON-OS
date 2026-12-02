"""WELLE-04: Unbekannte agent_id darf kein Phantom-Agent werden.

Aus dem neutralen 16-Domänen-Scan: `GET /api/v1/agent/NICHT_EXISTIEREND_42/…`
lieferte 200 mit **fabriziertem** Standby-Zustand (drei frisch gestempelte
Log-Zeilen, `sources.standby=3`) und `/stats` meldete `is_deployed: true` —
obwohl der Dispatch-Pfad `/api/v1/agent/chat` dieselbe ID seit D11/HIGH mit
404 `UNKNOWN_AGENT_PROFILE` ablehnt. Ein Routing, das auf `agent_status` baut,
konnte Phantom-Agenten als aktiv lesen (fail-open).

Zusätzlich: Ein Standby-Platzhalter für eine **existierende** Rolle wurde als
`live: true` ausgegeben. Das ist jetzt als Platzhalter gekennzeichnet.
"""

from __future__ import annotations

from typing import Any, cast

import pytest
from fastapi import HTTPException

UNBEKANNT = "NICHT_EXISTIEREND_42"
BEKANNT = "qa_test_engineer"


def _mock_collectors(monkeypatch, telemetry: Any) -> None:
    monkeypatch.setattr(telemetry, "_collect_ops_activity", lambda clean_id: ([], {}))
    monkeypatch.setattr(telemetry, "_collect_memory_activity", lambda clean_id: ([], {}))
    monkeypatch.setattr(telemetry, "_read_recent_turns", lambda clean_id: [])
    monkeypatch.setattr(telemetry.os.path, "exists", lambda _path: False)


def test_welle_04_unbekannte_id_ist_404_activity(monkeypatch):
    from archon.routers import telemetry

    monkeypatch.setattr(telemetry, "_known_role_ids", lambda: {BEKANNT})

    with pytest.raises(HTTPException) as excinfo:
        telemetry.api_get_agent_activity(UNBEKANNT)

    assert excinfo.value.status_code == 404, "unbekannte agent_id muss 404 sein, nicht 200"
    assert cast(dict, excinfo.value.detail)["code"] == "UNKNOWN_AGENT_PROFILE"


def test_welle_04_unbekannte_id_ist_404_stats(monkeypatch):
    from archon.routers import memory_ops, telemetry

    monkeypatch.setattr(telemetry, "_known_role_ids", lambda: {BEKANNT})

    with pytest.raises(HTTPException) as excinfo:
        memory_ops.api_get_agent_real_stats(UNBEKANNT)

    assert excinfo.value.status_code == 404, "/stats darf für Phantom-IDs kein 200 liefern"
    assert cast(dict, excinfo.value.detail)["code"] == "UNKNOWN_AGENT_PROFILE"


def test_welle_04_bekannte_rolle_erlaubt_und_platzhalter_markiert(monkeypatch):
    from archon.routers import telemetry

    monkeypatch.setattr(telemetry, "_known_role_ids", lambda: {BEKANNT})
    _mock_collectors(monkeypatch, telemetry)

    antwort = telemetry.api_get_agent_activity(BEKANNT)

    assert antwort["status"] == "success"
    assert antwort["placeholder"] is True, "erfundene Standby-Zeilen müssen als Platzhalter gelten"
    assert antwort["live"] is False, "ein Platzhalter darf nicht als Live-Zustand gelten"
    assert antwort["log_source"] == "standby_placeholder"


def test_welle_04_lookup_ausfall_lehnt_nicht_pauschal_ab(monkeypatch):
    """Ist die Rollenliste nicht ermittelbar, darf NICHT alles 404 werden.

    Sonst macht ein Profil-Fehler jeden Agenten unsichtbar — schlechter als ein
    Platzhalter. Deshalb: fail-soft bei Lookup-Ausfall, fail-closed bei
    definitiv unbekannter ID.
    """
    from archon.routers import telemetry

    monkeypatch.setattr(telemetry, "_known_role_ids", lambda: None)
    _mock_collectors(monkeypatch, telemetry)

    antwort = telemetry.api_get_agent_activity(UNBEKANNT)

    assert antwort["status"] == "success"
