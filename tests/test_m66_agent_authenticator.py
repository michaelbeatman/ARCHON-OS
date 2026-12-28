"""
Tests fuer M66 Phase 1 — Hardware-gebundener Agent Authenticator (FIDO2 / WebAuthn Dynamic Linking).
Deckt alle 4 Schutzstufen (off/guard/strict/paranoid), hardware_key_only (cross-platform),
Dynamic-Linking-Pruefungen (Hash, Replay, Expiry, Origin) sowie die FastAPI-Endpunkte in auth.py ab.
"""

from __future__ import annotations

import hashlib
import json
import time
from types import SimpleNamespace

import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_f1c_domain04_nontenant import ORIGIN, RP_ID, _b64u, _register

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


USER = "u_m66"


def _signiere(challenge: dict, priv, *, counter: int = 1) -> dict:
    """Spielt den Browser: unterschreibt genau die ausgestellte Challenge."""
    client_raw = json.dumps(
        {"type": "webauthn.get", "challenge": challenge["challenge"], "origin": ORIGIN}
    ).encode("utf-8")
    auth_data = hashlib.sha256(RP_ID.encode()).digest() + bytes([0x05]) + counter.to_bytes(4, "big")
    sig = priv.sign(auth_data + hashlib.sha256(client_raw).digest(), ec.ECDSA(hashes.SHA256()))
    return {
        "client_data_b64": _b64u(client_raw),
        "authenticator_data_b64": _b64u(auth_data),
        "signature_b64": _b64u(sig),
    }


@pytest.fixture()
def m66(tmp_path, monkeypatch):
    """Registrierter Schluessel, Stufe guard und mitgeschriebene Audit-Eintraege."""
    priv, credential_id = _register(tmp_path, monkeypatch, user_id=USER)
    settings_file = str(tmp_path / "settings.json")
    aa.save_authenticator_policy(profile="guard", hardware_key_only=True, settings_path=settings_file)
    events: list = []
    monkeypatch.setattr(
        aa, "_record_audit_attestation",
        lambda action, agent_id, payload: events.append((action, payload)) or True,
    )

    def challenge(**kw):
        return aa.create_action_challenge(**{
            "agent_id": "cfo_agent", "on_behalf_of": "micha", "action_category": "payments",
            "tool_name": "sepa_transfer", "target": "DE89370400440532013000",
            "payload_hash": "abc123", "user_id": USER, "rp_id": RP_ID,
            "origin": ORIGIN, "settings_path": settings_file, **kw,
        })

    def verify(ch, **kw):
        return aa.verify_and_record_action(**{
            "challenge_id": ch["challenge_id"], "signed_action_hash": ch["action_hash"],
            "credential_id": credential_id, "user_id": USER, "origin": ORIGIN, **kw,
        })

    return SimpleNamespace(priv=priv, events=events, challenge=challenge, verify=verify)


def test_real_signature_is_accepted_once(m66):
    ch = m66.challenge()
    assert ch["hardware_key_only"] is True
    ok = m66.verify(ch, **_signiere(ch, m66.priv))
    assert ok["verified"] is True
    assert ok["attestation_level"] == "fido2_hardware_key"
    assert ok["audit_recorded"] is True
    assert m66.events[-1][0] == "agent_authenticator_verified"

    replay = m66.verify(ch, **_signiere(ch, m66.priv, counter=2))
    assert replay == {"verified": False, "error_code": "CHALLENGE_ALREADY_USED"}


def test_missing_or_foreign_signature_is_rejected(m66):
    """Der Action-Hash allein (den jeder Aufrufer kennt) ist keine Freigabe."""
    ch = m66.challenge()
    assert m66.verify(ch) == {"verified": False, "error_code": "SIGNATURE_INVALID"}
    assert m66.events[-1][0] == "agent_authenticator_rejected"

    ch = m66.challenge()
    fremd = _signiere(ch, ec.generate_private_key(ec.SECP256R1()))
    assert m66.verify(ch, **fremd)["error_code"] == "SIGNATURE_INVALID"


def test_signature_for_another_action_is_rejected(m66):
    klein, gross = m66.challenge(target="A"), m66.challenge(target="B")
    assert m66.verify(gross, **_signiere(klein, m66.priv))["error_code"] == "SIGNATURE_INVALID"


def test_hardware_key_only_needs_an_approved_model(m66, monkeypatch):
    monkeypatch.delenv("ARCHON_PASSKEY_AAGUID_ALLOWLIST")
    ch = m66.challenge()
    rejected = m66.verify(ch, **_signiere(ch, m66.priv))
    assert rejected == {"verified": False, "error_code": "HARDWARE_KEY_REQUIRED"}


def test_challenge_without_passkey_is_refused(m66):
    with pytest.raises(ValueError, match="Kein Passkey"):
        m66.challenge(user_id="niemand")


@pytest.mark.parametrize(("abweichung", "fehler"), [
    ({"signed_action_hash": "0" * 64}, "ACTION_HASH_MISMATCH"),
    ({"origin": "https://evil.example"}, "ORIGIN_MISMATCH"),
    ({"user_id": "jemand_anders"}, "USER_MISMATCH"),
    ({"now_ts": time.time() + 9999}, "CHALLENGE_EXPIRED"),
])
def test_deviations_are_rejected_despite_valid_signature(m66, abweichung, fehler):
    ch = m66.challenge()
    result = m66.verify(ch, **{**_signiere(ch, m66.priv), **abweichung})
    assert result == {"verified": False, "error_code": fehler}


def test_auth_router_agent_authenticator_endpoints(tmp_path, monkeypatch):
    from archon.routers import _rbac
    from archon.routers.auth import router as auth_router

    settings_file = str(tmp_path / "settings.json")
    monkeypatch.setattr(aa, "SETTINGS_PATH", settings_file)
    monkeypatch.setattr(_rbac, "require_admin_or_503", lambda request: {"username": "admin", "role": "admin"})
    monkeypatch.setattr(aa, "_record_audit_attestation", lambda action, agent_id, payload: True)

    from archon.routers import auth as auth_module

    priv, credential_id = _register(tmp_path, monkeypatch, user_id=USER)
    monkeypatch.setattr(auth_module, "_resolve_target_passkey_user", lambda request, uid=None: (USER, USER))

    app = FastAPI()
    app.include_router(auth_router)
    client = TestClient(app, base_url=ORIGIN)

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
    assert ch_data["allowCredentials"] == [{"type": "public-key", "id": credential_id}]

    body = {
        "challenge_id": ch_data["challenge_id"],
        "signed_action_hash": ch_data["action_hash"],
        "credential_id": credential_id,
    }
    signed = _signiere(ch_data, priv)
    r_ver = client.post(
        "/api/auth/agent-authenticator/verify",
        json={
            **body,
            "clientDataJSON": signed["client_data_b64"],
            "authenticatorData": signed["authenticator_data_b64"],
            "signature": signed["signature_b64"],
        },
    )
    assert r_ver.status_code == 200, r_ver.text
    assert r_ver.json()["attestation_level"] == "fido2_hardware_key"

    # Bis 28.12.2026 reichte hier eine erfundene Signatur fuer "verified".
    fake = client.post("/api/auth/agent-authenticator/challenge", json={"agent_id": "architect"}).json()
    r_fake = client.post(
        "/api/auth/agent-authenticator/verify",
        json={
            **body,
            "challenge_id": fake["challenge_id"],
            "signed_action_hash": fake["action_hash"],
            "signature": "cafe0123",
        },
    )
    assert r_fake.status_code == 403
