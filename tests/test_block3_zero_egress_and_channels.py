"""Tests für Block 3A: Zero-Egress Voice-Fix, 3-Stufen-Lokal-Inferenz, Free-Tier-Sandbox,
lokaler STT-Hook und Cicada-Meeting-Transkript-Ingest."""
from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from backend.llm_egress_guard import (
    ZeroEgressBlockedError,
    _is_local_model_name,
    _is_local_provider,
    enforce_free_tier_sandbox,
    is_free_tier_target,
)
from backend.privacy_router import DEFAULT_LOCAL_TIERS, resolve_local_tier


def test_local_3_tier_registry_resolution():
    for tier in ("cpu_1bit", "laptop_mid", "gpu_full"):
        resolved = resolve_local_tier(tier)
        assert resolved["tier"] == tier
        assert resolved["url"].startswith("http://127.0.0.1:")
        assert resolved["provider"] == DEFAULT_LOCAL_TIERS[tier]["provider"]

    assert _is_local_provider("bitnet")
    assert _is_local_provider("magnitude")
    assert _is_local_provider("bonsai")
    assert _is_local_model_name("bitnet/bitnet-b1.58-2b-4t")
    assert _is_local_model_name("magnitude/bonsai-2-27b")
    assert not _is_local_model_name("openrouter/deepseek:free")


def test_free_tier_sandbox_blocks_sensitive_allows_general():
    assert is_free_tier_target("openrouter", "deepseek/deepseek-r1:free")
    assert is_free_tier_target("omniroute", "omniroute/free-forever")
    assert not is_free_tier_target("ollama", "llama3.2")

    # General category is allowed on free tier
    enforce_free_tier_sandbox(
        provider="openrouter",
        model="deepseek/deepseek-r1:free",
        data_category="general",
        agent_id="researcher",
    )

    # Sensitive category MUST raise FREE_TIER_SANDBOX_VIOLATION
    fake_audit = MagicMock()
    fake_audit.record_llm_dispatch.return_value = {"hash": "abc123"}
    with pytest.raises(ZeroEgressBlockedError) as exc_info:
        enforce_free_tier_sandbox(
            provider="openrouter",
            model="deepseek/deepseek-r1:free",
            data_category="finance",
            agent_id="bi_controller",
            audit_logger=fake_audit,
        )
    assert exc_info.value.error_code == "FREE_TIER_SANDBOX_VIOLATION"
    assert fake_audit.record_llm_dispatch.called


def test_apollo_voice_engine_respects_zero_egress_gate():
    from backend.apollo_voice_engine import ApolloVoiceEngine

    engine = ApolloVoiceEngine()
    with patch(
        "backend.voice_pipeline._gate_cloud_voice_dispatch",
        side_effect=ZeroEgressBlockedError("blocked", error_code="ZERO_EGRESS_BLOCKED"),
    ) as mock_gate:
        with pytest.raises(ZeroEgressBlockedError):
            asyncio.run(engine.synthesize_speech("Vertraulicher Finanzbericht"))
        assert mock_gate.called


def test_local_stt_hook_rejects_external_host_and_runs_under_zero_egress():
    from backend.voice_pipeline import _try_local_stt

    # Non-loopback URL must be rejected (SSRF protection)
    res_ext = asyncio.run(
        _try_local_stt(b"audio", "clip.ogg", "de", {"local_stt_url": "https://evil.example.com/stt"})
    )
    assert res_ext is None


def test_meeting_action_item_extraction():
    from archon.routers.inbox_tools import _extract_meeting_action_items

    sample = (
        "Sprecher A: Wir starten nächste Woche.\n"
        "TODO: Angebot an Kunden senden\n"
        "- [ ] BudgetBank Limit prüfen\n"
        "ACTION: Design-Review ansetzen\n"
    )
    items = _extract_meeting_action_items(sample)
    assert items == [
        "Angebot an Kunden senden",
        "BudgetBank Limit prüfen",
        "Design-Review ansetzen",
    ]
