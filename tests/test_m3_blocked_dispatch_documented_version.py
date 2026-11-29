# -*- coding: utf-8 -*-
"""Blockierte Dispatches: ehrlich dokumentierte fehlende Prompt-Version ist gültig.

Negativprobe bleibt tests/test_m3_audit_chain_egress_rbac.py:116 (unverified ohne
Beleg → ungültig). Hier wird genau der signierte Grund geprüft, den Block #74
(28.11.2026) trägt: prompt_provenance_verified=false + no_active_prompt_version.
"""
from __future__ import annotations

from pathlib import Path

import pytest


def _key(monkeypatch: pytest.MonkeyPatch) -> str:
    key = "m3-doc-test-" + "a" * 44
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", key)
    for name in (
        "ARCHON_AUDIT_HMAC_EPOCHS",
        "ARCHON_AUDIT_ANCHOR_KEY",
        "ARCHON_AUDIT_ANCHOR_EPOCHS",
        "ARCHON_ALLOW_INSECURE_AUDIT_DEV",
        "ARCHON_AUDIT_STRICT",
        "ARCHON_AUDIT_LEGACY_MAX_BLOCK",
    ):
        monkeypatch.delenv(name, raising=False)
    return key


def _blocked_payload(*, documented: bool) -> dict:
    payload: dict[str, object] = {
        "provider": "omniroute:20128",
        "model": "egress-firewall",
        "target_endpoint": "http://omniroute:20128/v1/chat/completions",
        "target_host": "omniroute:20128",
        "egress_zone": "INTERNAL_GATEWAY",
        "prompt_version": "unverified",
        "canary_version": "unverified",
        "error_code": "EGRESS_DNS_NOT_LOCAL",
    }
    if documented:
        payload["prompt_provenance_verified"] = False
        payload["effective_prompt_info"] = {
            "agent_id": "security_guard",
            "error": "no_active_prompt_version",
            "verified": False,
        }
    return payload


def test_documented_missing_prompt_version_in_blocked_dispatch_is_valid(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.audit_log as al

    _key(monkeypatch)
    log = al.ChainedAuditLog(db_path=str(tmp_path / "documented.db"), start_anchor=False)
    log.record_event(
        category="llm_dispatch",
        action="llm_dispatch_blocked_dns_not_local",
        agent_id="security_guard",
        payload=_blocked_payload(documented=True),
    )
    result = log.verify_integrity()
    assert result.get("valid") is True, result


def test_documented_missing_prompt_version_in_failed_dispatch_is_valid(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.audit_log as al

    _key(monkeypatch)
    log = al.ChainedAuditLog(db_path=str(tmp_path / "failed.db"), start_anchor=False)
    log.record_event(
        category="llm_dispatch",
        action="llm_dispatch_failed",
        agent_id="security_guard",
        payload=_blocked_payload(documented=True),
    )
    assert log.verify_integrity().get("valid") is True


def test_undocumented_placeholder_in_blocked_dispatch_stays_invalid(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.audit_log as al

    _key(monkeypatch)
    log = al.ChainedAuditLog(db_path=str(tmp_path / "undocumented.db"), start_anchor=False)
    log.record_event(
        category="llm_dispatch",
        action="llm_dispatch_blocked_dns_not_local",
        agent_id="security_guard",
        payload=_blocked_payload(documented=False),
    )
    result = log.verify_integrity()
    assert result.get("valid") is False, result
    assert "prompt_version" in str(result.get("reason") or ""), result
