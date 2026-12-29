"""Passkey-Schalter: Ausschalten darf ohne hinterlegten Passkey nicht in eine Sackgasse fuehren."""
from __future__ import annotations

import json

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException

import backend.passkey_hitl as ph
import tests.test_f1c_domain04_nontenant as w
from archon.routers import auth


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(ph, "CONFIG_DIR", str(tmp_path))
    monkeypatch.setattr(ph, "PASSKEY_FILE", str(tmp_path / "passkey_hitl.json"))
    monkeypatch.setattr(auth, "_resolve_target_passkey_user", lambda request, uid=None: ("u1", "u1"))

    def write(enabled, creds):
        ph._save_store({"users": {"u1": {"enabled": enabled, "scope": "all", "credentials": creds}}})
    return write


class _Request:
    headers: dict = {}


def _ausschalten():
    return auth.api_update_passkey_config(_Request(), auth.PasskeyConfigRequest(user_id="u1", enabled=False))


def test_ohne_passkey_laesst_sich_die_pflicht_ausschalten(store):
    store(True, [])
    assert _ausschalten()["enabled"] is False


@pytest.mark.parametrize("enabled", [True, False])
def test_ohne_passkey_bleibt_hochrisiko_gesperrt(store, enabled):
    store(enabled, [])
    assert ph.is_passkey_required("u1", "system") is True
    assert ph.is_passkey_required("u1", "payments") is True
    assert ph.is_passkey_required("u1", "all") is False


def test_mit_passkey_verlangt_ausschalten_einen_nachweis(store):
    store(True, [{"id": "c1"}])
    with pytest.raises(HTTPException) as exc:
        _ausschalten()
    assert exc.value.status_code == 403
    assert ph.get_user_passkey_config("u1")["enabled"] is True


def test_unlesbare_konfiguration_bleibt_geschuetzt(store, tmp_path):
    (tmp_path / "passkey_hitl.json").write_text("kaputt", encoding="utf-8")
    with pytest.raises(HTTPException):
        _ausschalten()


# --- Normale Passkeys (Windows Hello, Handy): kein Herstellernachweis, kein Zaehler ---

def _registrieren(user_id, fmt="none", mit_nachweis=True):
    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    auth_data = w._registration_auth_data(priv, b"normal-01")
    opts = ph.create_registration_options(user_id, user_id, w.RP_ID)
    client_raw = json.dumps(
        {"type": "webauthn.create", "challenge": opts["challenge"], "origin": w.ORIGIN}
    ).encode()
    objekt = w._cbor({"fmt": fmt, "attStmt": {}, "authData": auth_data})
    ph.verify_and_store_registration(
        user_id=user_id, credential_id="normal-01", client_data_b64=w._b64u(client_raw),
        public_key_spki_b64=w._b64u(spki), expected_origin=w.ORIGIN,
        authenticator_data_b64=w._b64u(auth_data),
        attestation_object_b64=w._b64u(objekt) if mit_nachweis else "",
    )
    return opts, priv


@pytest.fixture
def normal(store, monkeypatch):
    monkeypatch.delenv("ARCHON_PASSKEY_AAGUID_ALLOWLIST", raising=False)
    monkeypatch.delenv("ARCHON_PASSKEY_ALLOW_ATTESTATION_NONE", raising=False)


def test_normaler_passkey_laesst_sich_anlegen_und_mehrfach_benutzen(normal):
    opts, priv = _registrieren("u1")
    assert opts["attestation"] == "none"
    for _ in range(3):
        assert ph.verify_hitl_assertion(**w._assertion("u1", "normal-01", priv, 0))["verified"]
    assert ph.is_trusted_hardware_credential("u1", "normal-01") is False


def test_alte_antwort_gilt_nicht_noch_einmal(normal):
    _, priv = _registrieren("u1")
    antwort = w._assertion("u1", "normal-01", priv, 0)
    ph.verify_hitl_assertion(**antwort)
    with pytest.raises(ValueError, match="Challenge"):
        ph.verify_hitl_assertion(**antwort)


def test_zaehler_der_auf_null_zurueckfaellt_wird_abgelehnt(normal):
    _, priv = _registrieren("u1")
    ph.verify_hitl_assertion(**w._assertion("u1", "normal-01", priv, 5))
    with pytest.raises(ValueError, match="Replay/Klon"):
        ph.verify_hitl_assertion(**w._assertion("u1", "normal-01", priv, 0))


def test_ohne_attestation_objekt_wird_abgelehnt(normal):
    with pytest.raises(ValueError, match="Attestation"):
        _registrieren("u1", mit_nachweis=False)


def test_mit_bauartliste_bleibt_der_nachweis_pflicht(normal, monkeypatch):
    monkeypatch.setenv("ARCHON_PASSKEY_AAGUID_ALLOWLIST", w.AAGUID.hex())
    with pytest.raises(ValueError, match="Attestation"):
        _registrieren("u1")


# --- Bremse: Statusabfragen duerfen Anlegen und Testen nicht aussperren ---

def test_statusabfragen_sperren_die_passkey_schritte_nicht():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from utils.rate_limit import LIGHT_READ_PATHS, RateLimitMiddleware

    app = FastAPI()
    app.add_middleware(RateLimitMiddleware, default_limit=600, strict_limit=20)

    @app.api_route("/{path:path}", methods=["GET", "POST"])
    def ok(path: str):
        return {"ok": True}

    client = TestClient(app)
    for _ in range(10):
        for path in sorted(LIGHT_READ_PATHS):
            assert client.get(path).status_code == 200
    while client.post("/api/chat").status_code == 200:
        pass
    assert client.post("/api/auth/passkey/register/options").status_code == 200
    codes = [client.post("/api/auth/login").status_code for _ in range(25)]
    assert codes.count(200) <= 20 and codes[-1] == 429
    assert client.post("/api/auth/passkey/config").status_code == 429
    assert client.get("/api/auth/irgendwas").status_code == 429
