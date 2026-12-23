"""Einzelschritte der Provider-Fallback-Kette im Agent-Router."""
from __future__ import annotations

import asyncio
import json
import time

import pytest

from backend import agent_router as ar


@pytest.mark.parametrize(("puffer", "erwartet"), [
    ("Hallo", ("Hallo", "")),
    ("An [EMAIL_", ("An ", "[EMAIL_")),
    ("An [EMAIL_1] und", ("An [EMAIL_1] und", "")),
    ("[" + "x" * 40, ("[" + "x" * 40, "")),
])
def test_unvollstaendiges_schutz_tag_wird_zurueckgehalten(puffer, erwartet):
    assert ar._split_incomplete_tag(puffer) == erwartet


@pytest.mark.parametrize(("chunk", "provider", "text"), [
    ({"choices": [{"delta": {"content": "a"}}]}, "openrouter", "a"),
    ({"choices": []}, "openrouter", ""),
    ({"type": "content_block_delta", "delta": {"type": "text_delta", "text": "b"}}, "anthropic", "b"),
    ({"type": "message_stop"}, "anthropic", ""),
])
def test_sse_text_je_provider(chunk, provider, text):
    assert ar._sse_piece(chunk, provider) == text


@pytest.mark.parametrize("data", [[], {}, {"choices": []}, {"choices": [{"message": {"content": " "}}]}])
def test_http_200_ohne_inhalt_ist_kein_erfolg(data):
    with pytest.raises(RuntimeError):
        ar._extract_completion_text(data, "openrouter", "m")


def test_backoff_startet_nach_der_deadline_nicht(monkeypatch):
    async def _verboten(*_args):
        raise AssertionError("Backoff trotz abgelaufener Deadline")

    monkeypatch.setattr("backend.router_failures._router_provider_backoff", _verboten)
    with pytest.raises(TimeoutError, match="aufgebraucht"):
        asyncio.run(ar._backoff_within_deadline(time.monotonic() - 1, 503, {}, "aufgebraucht"))


def test_gate_umleitung_auf_lokal_hat_keine_cloud_fallbacks():
    provider, kandidaten = ar._resolve_gate_and_candidates(
        {"routed_to_local": True, "model": "llama"}, "openrouter", "m1"
    )
    assert (provider, kandidaten) == ("local", ["llama"])


def test_breaker_meldet_stream_erst_nach_nutzlast_gesund(monkeypatch):
    class _Breaker:
        def __init__(self):
            self.events: list[str] = []

        def record_failure(self, _key):
            self.events.append("failure")

        def record_success(self, _key):
            self.events.append("success")

    class _Response:
        def __init__(self, lines):
            self.lines = lines

        async def aiter_lines(self):
            for line in self.lines:
                yield line

    monkeypatch.setattr("backend.router_steps._issue_execution_receipt", lambda **_kwargs: None)
    router = ar.AgentRouter()
    monkeypatch.setattr(router, "_finalize_output_guard", lambda text, _sid, _local: text)
    hop = ar._ProviderHop("m", "openrouter", "https://x.invalid", {}, {}, False, "s", {})
    request = ar._DispatchRequest([], "openrouter", {}, "a", "", "", "")

    def _lauf(lines):
        breaker = _Breaker()

        async def _collect():
            return [piece async for piece in router._relay_stream_body(
                _Response(lines), hop, request, breaker, "openrouter", time.monotonic() + 30
            )]

        return asyncio.run(_collect()), breaker.events

    voll = "data: " + json.dumps({"choices": [{"delta": {"content": "Hi"}}]})
    assert _lauf([voll, "data: [DONE]"]) == (["Hi"], ["success"])
    texte, events = _lauf(["data: [DONE]"])
    assert events == ["failure"] and texte[0].startswith("ERROR:")
