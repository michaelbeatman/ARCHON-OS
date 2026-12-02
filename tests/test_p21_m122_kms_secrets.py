r"""P21 / M122 — Tests fuer Secret-Provider und Envelope-Epochen.

Alles offline: der OpenBao-Transport wird injiziert, es oeffnet sich kein
Socket. Secret-Werte sind bewusst neutral ("test-secret-value-001"), damit
kein Secret-Scanner sie als echten Key meldet.
"""

from __future__ import annotations

import json
import urllib.error
from typing import Any, Dict, List, Tuple

import pytest

from backend.kms_envelope import EpochError, KeyEpochRing
from backend.secrets_provider import (
    LocalEnvFileProvider,
    OpenBaoVaultProvider,
    SecretProvider,
    SecretProviderError,
    get_secrets_provider,
)

BODY = b"payload-block-42"
SECRET_V1 = b"epoch-one-secret-material-0001"
SECRET_V2 = b"epoch-two-secret-material-0002"


# --------------------------------------------------------------------------
# Fake-Transport: zeichnet (url, headers) auf und liefert vorgegebene Antwort.
# --------------------------------------------------------------------------
class FakeTransport:
    def __init__(self, status: int = 200, body: bytes = b"") -> None:
        self.status = status
        self.body = body
        self.calls: List[Tuple[str, Dict[str, str], float]] = []

    def __call__(self, url: str, headers: Dict[str, str], timeout_s: float) -> Tuple[int, bytes]:
        self.calls.append((url, dict(headers), timeout_s))
        return self.status, self.body


def kv2_body(**fields: Any) -> bytes:
    return json.dumps({"data": {"data": fields, "metadata": {"version": 1}}}).encode("utf-8")


# --------------------------------------------------------------------------
# LocalEnvFileProvider
# --------------------------------------------------------------------------
def test_local_env_provider_reads_env_var() -> None:
    provider = LocalEnvFileProvider({"ARCHON_TEST_FAKE_KEY": "test-secret-value-001"})
    assert provider.get_secret("ARCHON_TEST_FAKE_KEY") == "test-secret-value-001"
    assert provider.provider_name == "env"


def test_local_env_provider_returns_default_when_missing() -> None:
    provider = LocalEnvFileProvider({})
    assert provider.get_secret("ARCHON_TEST_FAKE_MISSING") is None
    assert provider.get_secret("ARCHON_TEST_FAKE_MISSING", default="fallback") == "fallback"
    # Ein leerer Wert zaehlt als fehlend (kein stiller Leerstring-Secret).
    assert LocalEnvFileProvider({"K": ""}).get_secret("K", default="fallback") == "fallback"


def test_local_env_provider_satisfies_protocol_and_health_leaks_nothing() -> None:
    provider = LocalEnvFileProvider({"SECRET_KEY": "test-secret-value-001"})
    assert isinstance(provider, SecretProvider)
    health = provider.health()
    assert health["status"] == "ok"
    assert "test-secret-value-001" not in json.dumps(health)


# --------------------------------------------------------------------------
# OpenBaoVaultProvider — KV-v2-Parsing ueber gemockten Transport
# --------------------------------------------------------------------------
def test_openbao_parses_kv2_payload() -> None:
    transport = FakeTransport(200, kv2_body(value="test-secret-value-001", note="ignored"))
    provider = OpenBaoVaultProvider(
        base_url="http://openbao:8200", token="test-token", transport=transport
    )
    assert provider.get_secret("archon/api") == "test-secret-value-001"

    url, headers, _ = transport.calls[0]
    assert url == "http://openbao:8200/v1/secret/data/archon%2Fapi"
    assert headers["X-Vault-Token"] == "test-token"


def test_openbao_single_field_without_value_key() -> None:
    transport = FakeTransport(200, kv2_body(api_token="test-secret-value-001"))
    provider = OpenBaoVaultProvider(transport=transport)
    assert provider.get_secret("svc") == "test-secret-value-001"


def test_openbao_http_403_and_500_fail_closed() -> None:
    for status in (403, 500):
        transport = FakeTransport(status, b"")
        provider = OpenBaoVaultProvider(transport=transport)
        with pytest.raises(SecretProviderError):
            provider.get_secret("svc")


def test_openbao_transport_error_fails_closed() -> None:
    def boom(url: str, headers: Dict[str, str], timeout_s: float) -> Tuple[int, bytes]:
        raise urllib.error.URLError("connection refused")

    provider = OpenBaoVaultProvider(transport=boom)
    with pytest.raises(SecretProviderError):
        provider.get_secret("svc")


def test_openbao_rejects_broken_json_and_missing_envelope() -> None:
    for body in (b"<html>nope</html>", json.dumps({"data": {"metadata": {}}}).encode()):
        provider = OpenBaoVaultProvider(transport=FakeTransport(200, body))
        with pytest.raises(SecretProviderError):
            provider.get_secret("svc")


@pytest.mark.parametrize(
    "url",
    ["ftp://openbao:8200", "file:///etc/passwd", "openbao:8200", "http://user:pw@openbao:8200"],
)
def test_openbao_rejects_unsafe_base_url(url: str) -> None:
    with pytest.raises(SecretProviderError):
        OpenBaoVaultProvider(base_url=url, transport=FakeTransport())


def test_openbao_health_never_echoes_token() -> None:
    provider = OpenBaoVaultProvider(token="test-token-xyz", transport=FakeTransport())
    health = provider.health()
    assert health["status"] == "configured"
    assert "test-token-xyz" not in json.dumps(health)


# --------------------------------------------------------------------------
# Factory
# --------------------------------------------------------------------------
def test_factory_default_is_env_provider() -> None:
    provider = get_secrets_provider({"ARCHON_TEST_FAKE_KEY": "test-secret-value-001"})
    assert provider.provider_name == "env"
    assert provider.get_secret("ARCHON_TEST_FAKE_KEY") == "test-secret-value-001"


def test_factory_builds_openbao_provider() -> None:
    provider = get_secrets_provider(
        {
            "ARCHON_SECRETS_PROVIDER": "openbao",
            "ARCHON_OPENBAO_URL": "http://openbao:8200",
            "ARCHON_OPENBAO_TOKEN": "test-token",
        }
    )
    assert isinstance(provider, OpenBaoVaultProvider)
    assert provider.provider_name == "openbao"


def test_factory_rejects_unknown_provider() -> None:
    with pytest.raises(ValueError):
        get_secrets_provider({"ARCHON_SECRETS_PROVIDER": "unknown_kms"})


# --------------------------------------------------------------------------
# KeyEpochRing — Rotation entwertet die Historie nicht
# --------------------------------------------------------------------------
def test_old_epoch_still_verifies_after_rotation() -> None:
    ring = KeyEpochRing(initial_secret=SECRET_V1, key_id="audit-2026-01")
    tag = ring.sign_with_active_epoch(BODY)
    assert tag["epoch"] == 1
    assert tag["key_id"] == "audit-2026-01"
    assert tag["alg"] == "hmac-sha256"
    assert ring.verify_with_epoch(BODY, tag["epoch"], tag["sig_hex"]) is True

    new_epoch = ring.rotate_epoch(SECRET_V2, key_id="audit-2026-02")
    assert new_epoch == 2
    assert ring.current_epoch == 2

    # Der Block aus Epoche 1 bleibt nach der Rotation verifizierbar.
    assert ring.verify_with_epoch(BODY, 1, tag["sig_hex"]) is True
    # Neue Signaturen laufen auf Epoche 2 und passen nicht zu Epoche 1.
    tag2 = ring.sign_with_active_epoch(BODY)
    assert tag2["epoch"] == 2
    assert tag2["sig_hex"] != tag["sig_hex"]
    assert ring.verify_with_epoch(BODY, 1, tag2["sig_hex"]) is False
    assert ring.known_epochs() == [1, 2]
    assert ring.is_active(1) is False and ring.is_active(2) is True


def test_tampered_signature_returns_false() -> None:
    ring = KeyEpochRing(initial_secret=SECRET_V1)
    tag = ring.sign_with_active_epoch(BODY)
    tampered = ("0" if tag["sig_hex"][0] != "0" else "1") + tag["sig_hex"][1:]
    assert ring.verify_with_epoch(BODY, 1, tampered) is False
    # Manipulierter Payload ebenfalls False.
    assert ring.verify_with_epoch(b"payload-block-43", 1, tag["sig_hex"]) is False


@pytest.mark.parametrize("bad_epoch", [0, 7, -1, True])
def test_verify_with_unknown_epoch_returns_false(bad_epoch: Any) -> None:
    ring = KeyEpochRing(initial_secret=SECRET_V1)
    tag = ring.sign_with_active_epoch(BODY)
    assert ring.verify_with_epoch(BODY, bad_epoch, tag["sig_hex"]) is False


def test_verify_rejects_malformed_signature_format() -> None:
    ring = KeyEpochRing(initial_secret=SECRET_V1)
    for bad in ("", "zz", "A" * 64 + "ZZ"):
        assert ring.verify_with_epoch(BODY, 1, bad) is False


def test_rotation_is_monotonic_and_secrets_never_leak() -> None:
    ring = KeyEpochRing(initial_secret=SECRET_V1, key_id="k1")
    assert ring.rotate_epoch(SECRET_V2, "k2") == 2
    assert ring.rotate_epoch(b"epoch-three-secret-material-003", "k3") == 3
    snap = ring.snapshot()
    assert snap["current_epoch"] == 3
    assert [e["epoch"] for e in snap["epochs"]] == [1, 2, 3]
    assert [e["active"] for e in snap["epochs"]] == [False, False, True]
    assert SECRET_V1.decode() not in json.dumps(snap)


@pytest.mark.parametrize("secret", [b"short", b"", "not-bytes"])
def test_invalid_secret_material_raises(secret: Any) -> None:
    with pytest.raises(EpochError):
        KeyEpochRing(initial_secret=secret)


def test_invalid_key_id_raises() -> None:
    with pytest.raises(EpochError):
        KeyEpochRing(initial_secret=SECRET_V1, key_id="bad id/with slash")
