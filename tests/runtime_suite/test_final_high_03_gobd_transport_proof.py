"""Final HIGH 05-01: jeder Transportfehler schreibt einen signierten GoBD-Proof."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

import api_provider
import backend.image_generate as image_generate
import backend.llm_egress_guard as guard
import backend.receipt_ocr_engine as receipt_ocr_engine
from archon.routers import container_ops
from backend.image_generate import ImageGenerateToolRequest


class _BrokenClient:
    def __init__(self, *args, **kwargs):
        return None

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def post(self, *args, **kwargs):
        raise OSError("simulierter Transportfehler")


class _BrokenAsyncClient:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def post(self, *args, **kwargs):
        raise OSError("simulierter Transportfehler")


class _ChildSpan:
    def __enter__(self):
        return ("trace-1", "span-1", "parent-1")

    def __exit__(self, *args):
        return False


def _gate() -> dict:
    return {
        "routed_to_local": True,
        "target_url": "http://127.0.0.1:1/v1/chat/completions",
        "provider": "local",
        "model": "test-model",
        "data_category": "general",
        "zero_egress_active": False,
    }


def _patch_common(monkeypatch, proofs: list):
    monkeypatch.setattr(guard, "evaluate_and_gate_llm_dispatch", lambda **kw: _gate())
    monkeypatch.setattr(guard, "enforce_egress_firewall_for_url", lambda *a, **kw: None)
    monkeypatch.setattr(
        guard, "sanitize_outbound_llm_payload", lambda payload, **kw: payload
    )
    monkeypatch.setattr(
        guard, "log_completed_llm_dispatch", lambda **kw: proofs.append(("completed", kw)) or {}
    )

    def _failed(**kwargs):
        proofs.append(("failed", kwargs))
        return {}

    monkeypatch.setattr(guard, "audit_dispatch_sync", _failed)

    async def _failed_async(**kwargs):
        proofs.append(("failed_async", kwargs))
        return {}

    monkeypatch.setattr(guard, "audit_dispatch_async", _failed_async)


def test_container_ops_transport_error_writes_failed_proof(monkeypatch):
    proofs = []
    _patch_common(monkeypatch, proofs)
    import archon.core.provider_registry as registry
    import backend.trace_context as trace_context

    monkeypatch.setattr(
        registry, "get_provider", lambda name: SimpleNamespace(load_roles=lambda: [], DEFAULT_ROLES=[])
    )
    monkeypatch.setattr(trace_context, "inject_headers", lambda headers: headers)
    monkeypatch.setattr(trace_context, "child_span", lambda: _ChildSpan())
    monkeypatch.setattr(container_ops.httpx, "Client", _BrokenClient)

    with pytest.raises(RuntimeError):
        container_ops.send_prompt_to_agent("test-agent", {}, "hallo")

    failed = [kw for kind, kw in proofs if kind == "failed"]
    assert failed, "kein signierter Fehlproof bei Transportfehler geschrieben"
    assert failed[0]["completed"] is False
    assert failed[0]["error_code"] == "LLM_TRANSPORT_ERROR"


def test_receipt_ocr_transport_error_writes_failed_proof(monkeypatch):
    proofs = []
    _patch_common(monkeypatch, proofs)
    monkeypatch.setenv("OMNIROUTE_API_KEY", "test-key")

    def _raise(*args, **kwargs):
        raise OSError("simulierter Transportfehler")

    monkeypatch.setattr(receipt_ocr_engine.urllib.request, "urlopen", _raise)
    engine = object.__new__(receipt_ocr_engine.ReceiptOCREngine)
    engine.omniroute_url = "http://127.0.0.1:1/v1/chat/completions"
    with pytest.raises(RuntimeError, match="VISION_EXTRACTION_FAILED"):
        receipt_ocr_engine.ReceiptOCREngine.extract_metadata_from_vision(
            engine, b"bild", "beleg.jpg"
        )

    failed = [kw for kind, kw in proofs if kind == "failed"]
    assert failed, "kein signierter Fehlproof bei OCR-Transportfehler geschrieben"
    assert failed[0]["completed"] is False
    assert failed[0]["error_code"] == "LLM_TRANSPORT_ERROR"


def test_image_generate_transport_error_writes_failed_proof(monkeypatch):
    proofs = []
    _patch_common(monkeypatch, proofs)
    monkeypatch.setattr(api_provider, "collect_keys", lambda: {"OPENROUTER_API_KEY": "test-key"})
    monkeypatch.setattr(image_generate.httpx, "AsyncClient", _BrokenAsyncClient)

    with pytest.raises(HTTPException):
        asyncio.run(image_generate.api_tool_image_generate(ImageGenerateToolRequest(prompt="bild")))

    failed = [kw for kind, kw in proofs if kind == "failed_async"]
    assert failed, "kein signierter Fehlproof bei Bild-Transportfehler geschrieben"
    assert failed[0]["completed"] is False
    assert failed[0]["error_code"] == "LLM_TRANSPORT_ERROR"
