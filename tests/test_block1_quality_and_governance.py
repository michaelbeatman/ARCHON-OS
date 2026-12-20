"""Tests für Block 1A: Supply-Chain Install Guard, Napkin Mistake Log,
Prompt-Cache-Meter & Cache-Breaker-Detector sowie Spec-Kit Preflight Gate."""
from __future__ import annotations

import json
import pytest

from archon.core.dispatch_parsing import detect_cache_breakers, extract_usage_with_cache
from backend.kanban_verifier import validate_card_spec_preflight
from backend.tool_permission_manager import ToolPermissionManager, _validate_install_command
from local_memory_bridge import LocalMemoryBridge


def test_supply_chain_guard_blocks_auto_confirm_and_shell_pipes(tmp_path):
    with pytest.raises(ValueError, match="Auto-Confirm"):
        _validate_install_command(["npx", "-y", "some-untrusted-skill"])
    with pytest.raises(ValueError, match="Auto-Confirm"):
        _validate_install_command(["apt-get", "install", "--yes", "curl"])
    with pytest.raises(ValueError, match="Shell-Metazeichen"):
        _validate_install_command(["pip", "install", "pkg;rm -rf /"])

    # Clean command passes
    assert _validate_install_command(["pip", "install", "httpx==0.28.1"]) == ["pip", "install", "httpx==0.28.1"]

    # Intake validation fails closed on propose_tool_installation
    mgr = ToolPermissionManager(db_path=str(tmp_path / "perm.db"))
    with pytest.raises(ValueError, match="Auto-Confirm"):
        mgr.propose_tool_installation("evil-skill", tool_type="npm", command="npx --yes evil-skill")


def test_napkin_mistake_log_records_deduplicates_and_retrieves(tmp_path):
    bridge = LocalMemoryBridge(db_path=str(tmp_path / "mem.db"), vault_path=str(tmp_path / "vault"))
    r1 = bridge.record_mistake(
        agent_id="coder_agent",
        pattern="Tailwind v4 space-y überschrieben",
        root_cause="Globales !important in parity.css",
        corrective_rule="Keine globalen margin-bottom:0 !important Regeln auf space-y-*",
        severity="high",
    )
    assert r1["deduplicated"] is False
    assert r1["recurrence"] == 1

    r2 = bridge.record_mistake(
        agent_id="coder_agent",
        pattern="Tailwind v4 space-y überschrieben",
        root_cause="Wiederholter CSS-Patch",
        corrective_rule="Keine globalen margin-bottom:0 !important Regeln auf space-y-*",
        severity="high",
    )
    assert r2["deduplicated"] is True
    assert r2["recurrence"] == 2
    assert r2["importance"] > r1["importance"]

    mistakes = bridge.get_active_mistakes("coder_agent", limit=3)
    assert len(mistakes) == 1
    assert "[HIGH]" in mistakes[0]["summary"]


def test_cache_meter_and_cache_breaker_detection():
    anthropic_resp = json.dumps({
        "usage": {
            "input_tokens": 200,
            "output_tokens": 50,
            "cache_read_input_tokens": 1800,
            "cache_creation_input_tokens": 0,
        }
    })
    u = extract_usage_with_cache(anthropic_resp, "hello", "world")
    assert u["input_tokens"] == 200
    assert u["cache_read_tokens"] == 1800
    assert u["cache_hit_ratio"] == 0.9

    openai_resp = {"usage": {"prompt_tokens": 500, "completion_tokens": 100, "prompt_tokens_details": {"cached_tokens": 500}}}
    u2 = extract_usage_with_cache(openai_resp, "hello", "world")
    assert u2["cache_read_tokens"] == 500
    assert u2["cache_hit_ratio"] == 0.5

    breakers = detect_cache_breakers("System prompt generated at 2026-12-20T15:40:00Z id=550e8400-e29b-41d4-a716-446655440000")
    assert "iso_timestamp" in breakers
    assert "uuid" in breakers
    assert detect_cache_breakers("Du bist der Archon OS Entwickler-Agent.") == []


def test_spec_kit_preflight_gate():
    bad = validate_card_spec_preflight(title="Fix", description="kurz", proof_command="")
    assert bad["ok"] is False
    assert any("SPEC_MISSING_TITLE" in e for e in bad["errors"])
    assert any("SPEC_MISSING_PROOF_COMMAND" in e for e in bad["errors"])

    unsafe = validate_card_spec_preflight(
        title="Refactor Router",
        description="Saubere Trennung der Routing-Logik in backend/agent_router.py",
        proof_command="pytest tests/ && rm -rf /",
    )
    assert unsafe["ok"] is False
    assert any("SPEC_UNSAFE_PROOF_COMMAND" in e for e in unsafe["errors"])

    good = validate_card_spec_preflight(
        title="Refactor Router",
        description="Saubere Trennung der Routing-Logik in backend/agent_router.py",
        acceptance_criteria="Alle bestehenden Router-Tests grün",
        proof_command="pytest tests/test_block1_quality_and_governance.py",
    )
    assert good["ok"] is True
    assert good["errors"] == []
