"""EPOCH_FROM der Haupt-Kette darf kurze Ketten nicht ohne Schluessel lassen."""
from __future__ import annotations

import pytest

from backend import audit_crypto, audit_log, execution_receipt_ledger


@pytest.fixture(autouse=True)
def _rotated_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "epoch-test-" + "a" * 32)
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_EPOCH_FROM", "1711")
    for name in ("ARCHON_AUDIT_HMAC_EPOCHS", "ARCHON_RECEIPT_HMAC_KEY", "ARCHON_RECEIPT_HMAC_EPOCHS"):
        monkeypatch.delenv(name, raising=False)


def test_dispatch_probe_is_valid_after_rotation() -> None:
    status = audit_log._dispatch_audit_integrity()
    assert status["valid"] is True, status.get("reason")
    assert audit_log._dispatch_audit_enforced() is True


def test_low_block_signs_and_verifies() -> None:
    signed = audit_crypto.sign_block("inhalt", 1)
    assert signed.startswith(audit_crypto.HMAC_PREFIX)
    assert audit_crypto._verify_hash("inhalt", signed, 1)
    assert not audit_crypto._verify_hash("geaendert", signed, 1)
    assert execution_receipt_ledger._receipt_key_for_block(1)


def test_without_key_still_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_KEY")
    with pytest.raises(RuntimeError):
        audit_crypto.sign_block("inhalt", 1)
