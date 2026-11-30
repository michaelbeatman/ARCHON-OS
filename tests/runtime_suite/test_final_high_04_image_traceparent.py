"""Final HIGH 16-01: Bild-Hop traegt einen echten W3C-traceparent (Child-Span)."""

from __future__ import annotations

import asyncio

import api_provider
import backend.image_generate as image_generate
import backend.llm_egress_guard as guard
from backend.image_generate import ImageGenerateToolRequest


class _Resp:
    status_code = 200
    text = ""

    def json(self):
        return {"choices": [{"message": {"content": "ok", "images": []}}]}


class _CapturingAsyncClient:
    captured_headers: dict = {}

    def __init__(self, *args, **kwargs):
        return None

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def post(self, url, headers=None, json=None):
        _CapturingAsyncClient.captured_headers = dict(headers or {})
        return _Resp()


def _gate() -> dict:
    return {
        "routed_to_local": False,
        "target_url": "https://openrouter.ai/api/v1/chat/completions",
        "provider": "openrouter",
        "model": "google/gemini-2.5-flash-image",
        "data_category": "general",
        "zero_egress_active": False,
    }


def test_image_hop_sends_traceparent_and_records_child_span(monkeypatch):
    audits = []
    monkeypatch.setattr(guard, "evaluate_and_gate_llm_dispatch", lambda **kw: _gate())
    monkeypatch.setattr(guard, "enforce_egress_firewall_for_url", lambda *a, **kw: None)
    monkeypatch.setattr(
        guard, "sanitize_outbound_llm_payload", lambda payload, **kw: payload
    )

    async def _audit(**kwargs):
        audits.append(kwargs)
        return {}

    monkeypatch.setattr(guard, "audit_dispatch_async", _audit)
    monkeypatch.setattr(api_provider, "collect_keys", lambda: {"OPENROUTER_API_KEY": "test-key"})
    monkeypatch.setattr(image_generate.httpx, "AsyncClient", _CapturingAsyncClient)

    result = asyncio.run(
        image_generate.api_tool_image_generate(ImageGenerateToolRequest(prompt="testbild"))
    )

    assert result["status"] == "ok"
    traceparent = _CapturingAsyncClient.captured_headers.get("traceparent")
    assert traceparent, "Bild-Hop sendet keinen traceparent"
    assert traceparent.startswith("00-")
    assert audits, "kein Audit-Dispatch-Proof fuer den Bild-Hop"
    extra = audits[0].get("extra") or {}
    assert extra.get("span_id"), "Audit-Proof ohne Hop-Span-ID"
    assert audits[0].get("trace_id"), "Audit-Proof ohne Trace-ID"
