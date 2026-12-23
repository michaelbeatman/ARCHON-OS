"""Einzelschritte des Chat-Streams, deren Reihenfolge und Fehlerpfade zählen."""
from __future__ import annotations

import asyncio
import contextlib
from types import SimpleNamespace

from archon.routers import chat


def _turn(**changes):
    turn = chat._ChatTurn("s", "a", "Frage", {}, "openrouter", "m", "low", {}, [])
    for key, value in changes.items():
        setattr(turn, key, value)
    return turn


def test_quittungen_bleiben_erhalten_wenn_ein_spaeterer_schritt_scheitert(monkeypatch):
    import backend.trajectory_budget as tb

    def _audit_kaputt(*_args):
        raise RuntimeError("audit")

    monkeypatch.setenv("ARCHON_AUDIT_STRICT", "1")
    monkeypatch.setattr(tb, "DEFAULT_MAX_DELEGATIONS_PER_RESPONSE", 1)
    monkeypatch.setattr(tb, "_audit", _audit_kaputt)
    monkeypatch.setattr("archon.routers._chat_turn._parse_delegation_blocks", lambda _text, **_k: (
        [{"ziel_agent": z, "auftrag": z} for z in "ab"], []
    ))
    ausgefuehrt: list[object] = []
    monkeypatch.setattr("archon.routers._chat_turn._execute_delegation", lambda *a, **_k: ausgefuehrt.append(a))
    quittungen: list[str] = []
    asyncio.run(chat._run_delegations(_turn(full_text="Text"), quittungen))
    assert "FANOUT_CAP" in quittungen[0] and "Ziel: b" in quittungen[0]
    assert "audit_write_failed" in quittungen[1]
    assert ausgefuehrt == []


def test_abbruch_durch_den_client_schliesst_den_span_sofort(monkeypatch):
    import backend.agent_router as ar
    import backend.trace_context as tc

    ereignisse: list[str] = []

    @contextlib.contextmanager
    def _span(**_kwargs):
        try:
            yield
        finally:
            ereignisse.append("span zu")

    async def _antwort(**_kwargs):
        yield "eins"
        yield "zwei"

    async def _kein_trace(turn):
        turn.trace_id = "t"

    async def _ende(_turn):
        ereignisse.append("trace zu")

    monkeypatch.setattr(ar, "router_instance", SimpleNamespace(stream_chat_completion=_antwort))
    monkeypatch.setattr(tc, "child_span", _span)
    monkeypatch.setattr("archon.routers._chat_turn._begin_llm_trace", _kein_trace)
    monkeypatch.setattr("archon.routers._chat_turn._finish_llm_trace", _ende)
    monkeypatch.setattr("archon.routers._chat_turn._m67_stream_host_state", lambda _sid: None)

    async def _lauf():
        stream = chat._chat_event_stream(_turn())
        await anext(stream)
        await stream.aclose()
        return list(ereignisse)

    assert asyncio.run(_lauf()) == ["span zu", "trace zu"]


def test_unlesbarer_anhang_laesst_die_nachricht_unveraendert():
    text = "Sieh dir das an [Datei angehängt: /gibt/es/nicht.png]"
    assert asyncio.run(chat._message_with_attachments(text)) == text
