"""B8 (Fix-G): genau EIN llm-Span im echten POST /api/chat/stream-Pfad.

Der Test ruft die echte Endpoint-Funktion ``api_chat_stream`` auf, verbrueckt
deren echten SSE-Generator und ersetzt nur den Provider sowie DB-/Hilfsfunktionen
durch deterministische Doubles. Der Tracer wird als Spy installiert: ohne den
Fix gibt es keinen Span und kein end_trace — der Test ist rot.
"""

import asyncio
import importlib
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import pytest  # noqa: E402

from archon.routers import chat as chat_mod  # noqa: E402
from backend import otel_tracer  # noqa: E402
from backend import trace_context  # noqa: E402

TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736"
SPAN_ID = "00f067aa0ba902b7"


class _SpyTracer:
    """Zeichnet echte record_span()/end_trace()-Aufrufe auf."""

    def __init__(self):
        self.spans = []
        self.ends = []

    def start_trace(self, name=None, trace_id=None, **kwargs):
        return trace_id or TRACE_ID

    def record_span(self, trace_id, **kwargs):
        self.spans.append((trace_id, kwargs))
        return "spy-span"

    def end_trace(self, trace_id, status="OK", **kwargs):
        self.ends.append((trace_id, status))


def _patch_stream_dependencies(monkeypatch, spy):
    monkeypatch.setattr(otel_tracer, "tracer", spy)

    async def _fake_provider_stream(**kwargs):
        for part in ("HALLO", " WELT"):
            yield part

    agent_router = importlib.import_module("backend.agent_router")
    monkeypatch.setattr(
        agent_router,
        "router_instance",
        SimpleNamespace(stream_chat_completion=_fake_provider_stream),
    )

    monkeypatch.setattr(
        chat_mod,
        "_prepare_chat_stream_context",
        lambda *a, **k: {
            "prof": {"name": "Default"},
            "agent_name": "Default",
            "system_prompt": "sys",
            "all_keys": {},
            "provider": "omniroute",
            "reasoning_level": "medium",
            "model": "auto/best-coding",
        },
    )
    monkeypatch.setattr("archon.routers._chat_store._db_init_session_and_message", lambda *a, **k: None)
    monkeypatch.setattr("archon.routers._chat_store.load_recent_chat_history_with_marker", lambda *a, **k: [])
    monkeypatch.setattr("archon.routers._chat_prompt.resolve_effective_prompt_messages", lambda msgs, *a, **k: msgs)
    monkeypatch.setattr("archon.routers._chat_turn._m67_stream_host_state", lambda *a, **k: None)
    monkeypatch.setattr("archon.routers._chat_store._save_message_to_db", lambda *a, **k: None)
    monkeypatch.setattr("archon.routers._chat_store._record_session_model_usage", lambda *a, **k: None)
    monkeypatch.setattr("archon.routers._chat_turn.get_llm_prices", lambda: {"prices": {}})
    monkeypatch.setattr("archon.routers._chat_turn._parse_delegation_blocks", lambda text, **k: ([], []))
    monkeypatch.setattr("archon.routers._chat_turn._execute_delegation", lambda *a, **k: "")
    monkeypatch.setattr("archon.routers._chat_prompt.build_skills_file_index", lambda: {})

    sanitizer = importlib.import_module("backend.dual_llm_sanitizer")
    monkeypatch.setattr(
        sanitizer, "sanitize_external_input", lambda *a, **k: {"is_safe": True}
    )
    context_meter = importlib.import_module("archon.routers.context_meter")
    monkeypatch.setattr(
        context_meter, "maybe_auto_compact_session", lambda *a, **k: {"compacted": False}
    )
    skill_resolver = importlib.import_module("scripts.skill_resolver")
    monkeypatch.setattr(
        skill_resolver,
        "resolve_and_prepare_skill_context",
        lambda **k: (None, [], None),
    )


def _run_stream():
    async def _consume():
        request = chat_mod.ChatStreamRequest(
            agent_id="default",
            message="hallo",
            session_id="s-b8-test",
            provider="omniroute",
            model="auto/best-coding",
        )
        with trace_context.use_trace_context(
            trace_id=TRACE_ID, span_id=SPAN_ID, sampled=True
        ):
            response = await chat_mod.api_chat_stream(request, request=None)
            return [chunk async for chunk in response.body_iterator]

    return asyncio.run(_consume())


def test_stream_creates_exactly_one_llm_span(monkeypatch):
    spy = _SpyTracer()
    _patch_stream_dependencies(monkeypatch, spy)

    sse = _run_stream()
    assert any("HALLO" in chunk for chunk in sse)

    llm_spans = [
        (tid, kw)
        for tid, kw in spy.spans
        if kw.get("span_type") == "llm" or str(kw.get("name") or "").startswith("llm.")
    ]
    assert len(llm_spans) == 1, f"erwartet genau 1 llm-Span, erhalten: {llm_spans}"
    tid, span = llm_spans[0]
    assert tid == TRACE_ID, "keine synthetische Trace-ID"
    assert span["name"] == "llm.stream.default"
    assert span["model"] == "auto/best-coding"
    assert int(span["output_tokens"]) == 2
    assert span["status"] == "OK"
    assert spy.ends == [(TRACE_ID, "OK")], "genau einmal end_trace pro Call"


def test_failed_stream_still_closes_single_error_span(monkeypatch):
    spy = _SpyTracer()
    _patch_stream_dependencies(monkeypatch, spy)

    async def _broken(**kwargs):
        raise RuntimeError("provider down")
        yield  # pragma: no cover

    agent_router = importlib.import_module("backend.agent_router")
    monkeypatch.setattr(
        agent_router,
        "router_instance",
        SimpleNamespace(stream_chat_completion=_broken),
    )

    _run_stream()

    llm_spans = [
        kw for _tid, kw in spy.spans if kw.get("span_type") == "llm"
    ]
    assert len(llm_spans) == 1, f"erwartet genau 1 llm-Span, erhalten: {llm_spans}"
    assert llm_spans[0]["status"] == "ERROR"
    assert spy.ends == [(TRACE_ID, "ERROR")]
