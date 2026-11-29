"""Re-Audit D11 — MED-Funde (nur MED-Zeilen).

Behandelt hier: ``audit_reports/reaudit/domain_11.md:19`` (S-11.4,
Korrelationsfelder des Handoffs). Die uebrigen MED-Zeilen betreffen
ausschliesslich Blacklist-Dateien und werden nicht angefasst.
"""
from __future__ import annotations

import pytest

import backend.trace_context as tc
from backend.handoff_desk import HandoffDesk, bind_handoff_context

TRACE = "a" * 32
SPAN = "b" * 16


@pytest.fixture
def desk(tmp_path):
    return HandoffDesk(db_path=str(tmp_path / "handoff.db"))


def _no_active_trace(monkeypatch):
    monkeypatch.setattr(tc, "current_trace_id", lambda: "")


def test_med1_correlation_comes_from_real_trace_context(desk, monkeypatch):
    """M6: ambient OTel-Trace darf nie in eine signierte Kante sickern.

    Korrelation ist NUR explizit; die echte trace_id steht als eigenes Feld
    im Envelope und wird nicht zu ``trace:<id>`` synthetisiert.
    """
    monkeypatch.setattr(tc, "current_trace_id", lambda: TRACE)

    ambient = desk.create_handoff("task-med1", "agent-a", "agent-b", {"result": "x"}, "K")

    assert ambient["trace_id"] == ""
    assert ambient["correlation_id"] == ""
    assert ambient["correlation_id"] != f"trace:{TRACE}"
    row = desk.get_handoff(ambient["handoff_id"])
    assert row["trace_id"] == ""
    assert row["correlation_id"] == ""
    assert row["envelope"]["trace_id"] == ""

    explicit = desk.create_handoff(
        "task-med1-explicit", "agent-a", "agent-b", {"result": "x"}, "K",
        trace_id=TRACE, correlation_id="corr-explicit", session_id="sess-explicit",
    )
    assert explicit["trace_id"] == TRACE
    assert explicit["correlation_id"] == "corr-explicit"
    assert explicit["session_id"] == "sess-explicit"
    row = desk.get_handoff(explicit["handoff_id"])
    assert row["trace_id"] == TRACE
    assert row["correlation_id"] == "corr-explicit"
    assert row["envelope"]["correlation_id"] == "corr-explicit"


def test_med1_bound_context_carries_session_id(desk, monkeypatch):
    """Die Session-ID der Kante landet im Envelope, statt leer zu bleiben."""
    _no_active_trace(monkeypatch)

    with bind_handoff_context(trace_id=TRACE, session_id="sess-origin"):
        created = desk.create_handoff("task-med1b", "agent-a", "agent-b", {"result": "x"}, "K")

    assert created["trace_id"] == TRACE
    assert created["session_id"] == "sess-origin"
    # M6: auch der explizit gebundene Kontext erzeugt keine synthetische
    # ``trace:<id>``-Korrelation; correlation_id bleibt leer bis sie explizit
    # an create_handoff() übergeben wird.
    assert created["correlation_id"] == ""
    row = desk.get_handoff(created["handoff_id"])
    assert row["session_id"] == "sess-origin"
    assert row["envelope"]["session_id"] == "sess-origin"
    assert row["envelope"]["trace_id"] == TRACE
    assert row["envelope"]["correlation_id"] == ""


def test_med1_context_is_restored_after_exit(desk, monkeypatch):
    """Kein Kontext-Leak in die naechste Übergabe."""
    _no_active_trace(monkeypatch)

    with bind_handoff_context(trace_id=TRACE, session_id="sess-inner"):
        pass
    after = desk.create_handoff("task-med1c", "agent-a", "agent-b", {"result": "x"}, "K")

    assert after["trace_id"] == ""
    assert after["session_id"] == ""
    # M6: kein ``task:``-Default und keine trace-abgeleitete Korrelation.
    assert after["correlation_id"] == ""
    row = desk.get_handoff(after["handoff_id"])
    assert row["envelope"]["trace_id"] == ""
    assert row["envelope"]["session_id"] == ""
    assert row["envelope"]["correlation_id"] == ""


def test_med1_explicit_arguments_win(desk, monkeypatch):
    """Explizite Korrelationswerte haben weiterhin Vorrang vor dem Kontext."""
    monkeypatch.setattr(tc, "current_trace_id", lambda: TRACE)
    with bind_handoff_context(trace_id=TRACE, session_id="ambient"):
        created = desk.create_handoff(
            "task-med1d",
            "agent-a",
            "agent-b",
            {"result": "x"},
            "K",
            trace_id="explicit-trace",
            session_id="explicit-session",
            correlation_id="explicit-correlation",
        )

    assert created["trace_id"] == "explicit-trace"
    assert created["session_id"] == "explicit-session"
    assert created["correlation_id"] == "explicit-correlation"


def test_med1_hmac_still_valid_with_trace_correlation(desk, monkeypatch):
    """Die Signatur bleibt ueber die geaenderten Korrelationsfelder gueltig."""
    monkeypatch.setattr(tc, "current_trace_id", lambda: TRACE)

    created = desk.create_handoff("task-med1e", "agent-a", "agent-b", {"result": "x"}, "K")

    assert desk.verify_payload_hash(created["handoff_id"]) is True
