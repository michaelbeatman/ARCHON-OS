"""
Tests fuer M66 Phase 1 — Hardware-gebundener Agent Authenticator (FIDO2 / WebAuthn Dynamic Linking).
Deckt alle 4 Schutzstufen (off/guard/strict/paranoid), hardware_key_only (cross-platform),
Dynamic-Linking-Pruefungen (Hash, Replay, Expiry, Origin) sowie die FastAPI-Endpunkte in auth.py ab.
"""

from __future__ import annotations

import time
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend import agent_authenticator as aa


def test_protection_profiles_and_persistence(tmp_path):
    settings_file = str(tmp_path / "settings.json")

    # Default ist 'guard'
    default_pol = aa.get_authenticator_policy(settings_path=settings_file)
    assert default_pol["profile"] == "guard"
    assert default_pol["hardware_key_only"] is False
    assert aa.requires_hardware_approval("payments", settings_path=settings_file) is True
    assert aa.requires_hardware_approval("workflow_start", settings_path=settings_file) is False

    # Stufe 'off' deaktiviert aktionsgebundene Prompts
    aa.save_authenticator_policy(profile="off", settings_path=settings_file)
    assert aa.requires_hardware_approval("payments", is_mutation=True, settings_path=settings_file) is False

    # Stufe 'strict' schuetzt zusaetzlich workflow_start & policy_change
    saved = aa.save_authenticator_policy(
        profile="strict",
        hardware_key_only=True,
        challenge_ttl_seconds=90,
        extra_categories=["custom_export"],
        settings_path=settings_file,
    )
    assert saved["profile"] == "strict"
    assert saved["hardware_key_only"] is True
    assert saved["authenticator_attachment"] == "cross-platform"
    assert saved["challenge_ttl_seconds"] == 90
    assert aa.requires_hardware_approval("workflow_start", settings_path=settings_file) is True
    assert aa.requires_hardware_approval("custom_export", settings_path=settings_file) is True
    assert aa.requires_hardware_approval("read_only_query", is_mutation=True, settings_path=settings_file) is False

    # Stufe 'paranoid' erzwingt Hardware-Touch fuer jede Mutation
    aa.save_authenticator_policy(profile="paranoid", settings_path=settings_file)
    assert aa.requires_hardware_approval("arbitrary_tool", is_mutation=True, settings_path=settings_file) is True
    assert aa.requires_hardware_approval("arbitrary_read", is_mutation=False, settings_path=settings_file) is False


def test_dynamic_linking_and_fail_closed_checks(tmp_path, monkeypatch):
    settings_file = str(tmp_path / "settings.json")
    aa.save_authenticator_policy(profile="guard", hardware_key_only=True, settings_path=settings_file)

    audit_events = []
    monkeypatch.setattr(
        aa,
        "_record_audit_attestation",
        lambda action, agent_id, payload: audit_events.append((action, agent_id, payload)) or True,
    )

    # 1. Erfolgreiche Hardware-Key-Verifizierung (cross-platform) + Replay-Schutz
    ch = aa.create_action_challenge(
        agent_id="cfo_agent",
        on_behalf_of="micha",
        action_category="payments",
        tool_name="sepa_transfer",
        target="DE89370400440532013000",
        payload_hash="abc123",
        origin="http://localhost:8501",
        settings_path=settings_file,
    )
    assert ch["authenticator_attachment"] == "cross-platform"
    assert ch["hardware_key_only"] is True

    ok = aa.verify_and_record_action(
        challenge_id=ch["challenge_id"],
        signed_action_hash=ch["action_hash"],
        credential_id="yubikey-5-nfc-01",
        authenticator_attachment="cross-platform",
        signature_hex="deadbeef01234567",
        origin="http://localhost:8501",
    )
    assert ok["verified"] is True
    assert ok["attestation_level"] == "fido2_hardware_key"
    assert ok["audit_recorded"] is True
    assert audit_events[-1][0] == "agent_authenticator_verified"

    replay = aa.verify_and_record_action(
        challenge_id=ch["challenge_id"],
        signed_action_hash=ch["action_hash"],
        credential_id="yubikey-5-nfc-01",
        authenticator_attachment="cross-platform",
        origin="http://localhost:8501",
    )
    assert replay == {"verified": False, "error_code": "CHALLENGE_ALREADY_USED"}

    # 2. hardware_key_only lehnt Plattform-Passkey (platform) ab
    ch_hw = aa.create_action_challenge(
        agent_id="ops_agent",
        on_behalf_of="micha",
        action_category="destructive_actions",
        tool_name="shell_exec",
        target="rm -rf /tmp/test",
        payload_hash="def456",
        origin="http://localhost:8501",
        settings_path=settings_file,
    )
    rej_hw = aa.verify_and_record_action(
        challenge_id=ch_hw["challenge_id"],
        signed_action_hash=ch_hw["action_hash"],
        credential_id="win-hello",
        authenticator_attachment="platform",
        origin="http://localhost:8501",
    )
    assert rej_hw == {"verified": False, "error_code": "HARDWARE_KEY_REQUIRED"}

    # 3. Manipulierter Action-Hash wird abgelehnt
    ch_hash = aa.create_action_challenge(
        agent_id="ops_agent",
        on_behalf_of="micha",
        action_category="payments",
        tool_name="sepa_transfer",
        target="DE00000000000000000001",
        payload_hash="111",
        origin="http://localhost:8501",
        settings_path=settings_file,
    )
    rej_hash = aa.verify_and_record_action(
        challenge_id=ch_hash["challenge_id"],
        signed_action_hash="0" * 64,
        credential_id="nitrokey-3",
        authenticator_attachment="cross-platform",
        origin="http://localhost:8501",
    )
    assert rej_hash == {"verified": False, "error_code": "ACTION_HASH_MISMATCH"}

    # 4. Origin-Mismatch wird abgelehnt
    ch_orig = aa.create_action_challenge(
        agent_id="ops_agent",
        on_behalf_of="micha",
        action_category="payments",
        tool_name="sepa_transfer",
        target="DE00000000000000000002",
        payload_hash="222",
        origin="https://archon.local",
        settings_path=settings_file,
    )
    rej_orig = aa.verify_and_record_action(
        challenge_id=ch_orig["challenge_id"],
        signed_action_hash=ch_orig["action_hash"],
        credential_id="nitrokey-3",
        authenticator_attachment="cross-platform",
        origin="https://evil.example",
    )
    assert rej_orig == {"verified": False, "error_code": "ORIGIN_MISMATCH"}

    # 5. Abgelaufene Challenge wird abgelehnt
    ch_exp = aa.create_action_challenge(
        agent_id="ops_agent",
        on_behalf_of="micha",
        action_category="payments",
        tool_name="sepa_transfer",
        target="DE00000000000000000003",
        payload_hash="333",
        origin="http://localhost:8501",
        settings_path=settings_file,
    )
    rej_exp = aa.verify_and_record_action(
        challenge_id=ch_exp["challenge_id"],
        signed_action_hash=ch_exp["action_hash"],
        credential_id="nitrokey-3",
        authenticator_attachment="cross-platform",
        origin="http://localhost:8501",
        now_ts=time.time() + 999,
    )
    assert rej_exp == {"verified": False, "error_code": "CHALLENGE_EXPIRED"}


def test_auth_router_agent_authenticator_endpoints(tmp_path, monkeypatch):
    from archon.routers import _rbac
    from archon.routers.auth import router as auth_router

    settings_file = str(tmp_path / "settings.json")
    monkeypatch.setattr(aa, "SETTINGS_PATH", settings_file)
    monkeypatch.setattr(_rbac, "require_admin_or_503", lambda request: {"username": "admin", "role": "admin"})
    monkeypatch.setattr(aa, "_record_audit_attestation", lambda action, agent_id, payload: True)

    app = FastAPI()
    app.include_router(auth_router)
    client = TestClient(app)

    r_get = client.get("/api/auth/agent-authenticator/policy")
    assert r_get.status_code == 200
    assert r_get.json()["policy"]["profile"] == "guard"

    r_post = client.post(
        "/api/auth/agent-authenticator/policy",
        json={"profile": "strict", "hardware_key_only": True, "challenge_ttl_seconds": 120},
    )
    assert r_post.status_code == 200
    assert r_post.json()["policy"]["profile"] == "strict"
    assert r_post.json()["policy"]["hardware_key_only"] is True

    r_ch = client.post(
        "/api/auth/agent-authenticator/challenge",
        json={
            "agent_id": "architect",
            "on_behalf_of": "micha",
            "action_category": "policy_change",
            "tool_name": "update_policy",
            "target": "egress_rules",
            "payload_hash": "998877",
        },
    )
    assert r_ch.status_code == 200
    ch_data = r_ch.json()
    assert ch_data["authenticator_attachment"] == "cross-platform"

    r_ver = client.post(
        "/api/auth/agent-authenticator/verify",
        json={
            "challenge_id": ch_data["challenge_id"],
            "signed_action_hash": ch_data["action_hash"],
            "credential_id": "yubikey-usb-c",
            "authenticator_attachment": "cross-platform",
            "signature_hex": "cafe0123",
        },
    )
    assert r_ver.status_code == 200
    assert r_ver.json()["verified"] is True
    assert r_ver.json()["attestation_level"] == "fido2_hardware_key"
