"""Final HIGH 11-01: every field injected into the child prompt must be signed."""

from __future__ import annotations

import hashlib
import hmac
import json

import pytest

from archon.core import delegation as core
from archon.core import delegation_crypto as crypto
from backend.operations_execution import _DELEGATION_CHILD_FIELDS

NEW_SIGNED_FIELDS = (
    "tgt_session_id",
    "isolated",
    "memory_ttl_seconds",
    "hops_used",
    "via",
    "delegator",
    "extensions",
    "payload_signature",
)


def _payload() -> dict:
    payload = {name: f"wert-{name}" for name in core._SIGNED_DELEGATION_FIELDS}
    payload["delegation_chain"] = ["root"]
    payload["allowed_tools"] = ["web_search"]
    payload["payload_signature"] = ""
    return payload


def test_every_injected_child_field_is_in_the_signed_set():
    assert set(_DELEGATION_CHILD_FIELDS) <= set(core._SIGNED_DELEGATION_FIELDS)
    for field in NEW_SIGNED_FIELDS:
        assert field in core._SIGNED_DELEGATION_FIELDS


def test_tampering_any_new_field_breaks_verification(monkeypatch):
    monkeypatch.setattr(crypto, "_delegation_hmac_key", lambda: b"final-high-test-key")
    payload = _payload()
    signature = crypto.sign_delegation_payload(payload)
    payload["payload_signature"] = signature
    assert crypto.verify_delegation_payload(payload) is True

    for field in NEW_SIGNED_FIELDS:
        tampered = dict(payload)
        if field == "payload_signature":
            tampered[field] = core._DELEGATION_HMAC_PREFIX + "0" * 64
        else:
            tampered[field] = "MANIPULIERT"
        assert crypto.verify_delegation_payload(tampered) is False, field


def test_payload_signed_with_the_old_field_set_is_rejected(monkeypatch):
    monkeypatch.setattr(crypto, "_delegation_hmac_key", lambda: b"final-high-test-key")
    payload = _payload()
    old_fields = tuple(
        f for f in core._SIGNED_DELEGATION_FIELDS if f not in NEW_SIGNED_FIELDS
    )
    canonical = {k: payload.get(k) for k in old_fields}
    raw = json.dumps(
        canonical, sort_keys=True, ensure_ascii=False, separators=(",", ":"), default=str
    ).encode("utf-8")
    old_signature = (
        core._DELEGATION_HMAC_PREFIX
        + hmac.new(b"final-high-test-key", raw, hashlib.sha256).hexdigest()
    )
    legacy_payload = {k: v for k, v in payload.items() if k not in NEW_SIGNED_FIELDS}
    legacy_payload["payload_signature"] = old_signature
    assert crypto.verify_delegation_payload(legacy_payload) is False


def test_missing_new_field_fails_closed(monkeypatch):
    monkeypatch.setattr(crypto, "_delegation_hmac_key", lambda: b"final-high-test-key")
    payload = _payload()
    payload["payload_signature"] = crypto.sign_delegation_payload(payload)
    reduced = dict(payload)
    reduced.pop("isolated")
    assert crypto.verify_delegation_payload(reduced) is False
    with pytest.raises(ValueError):
        crypto.load_verified_delegation_payload(reduced, require_signature=True)
