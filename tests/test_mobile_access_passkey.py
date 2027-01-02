"""Paket 1: Sicherer Zugang vom Handy — Multi-Origin-Passkeys, Proxy-HTTPS und Auth-Zwang.

Prueft:
- Feste Liste erlaubter Passkey-Adressen (ARCHON_PASSKEY_ORIGINS), Auswahl nur aus Allowlist
- Ablehnung unbekannter/fremder Adressen (fail-closed)
- Bindung gespeicherter Passkeys an ihre Adresse (A gilt nicht fuer B, Filterung in allowCredentials)
- Rueckwaertskompatibilitaet fuer Einzel-Konfiguration (ARCHON_PASSKEY_RP_ID / ARCHON_PASSKEY_ORIGIN)
- Sichere HTTPS-Erkennung (x-forwarded-proto nur vom vertrauten Proxy) + Secure-Cookie
- Anmeldepflicht (_must_force_auth + 401 im Auth-Gate) sobald eine Nicht-Localhost-Adresse konfiguriert ist
"""

from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path
from typing import Any, Dict, Optional

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from starlette.requests import Request

LOCAL_ORIGIN = "http://localhost:8501"
LOCAL_RP_ID = "localhost"
TAILSCALE_ORIGIN = "https://archon.tail1234.ts.net"
TAILSCALE_RP_ID = "archon.tail1234.ts.net"
AAGUID = bytes.fromhex("0102030405060708090a0b0c0d0e0f10")


def _b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _cbor(value: Any) -> bytes:
    if isinstance(value, int) and not isinstance(value, bool):
        if value >= 0:
            return _cbor_head(0, value)
        return _cbor_head(1, -1 - value)
    if isinstance(value, (bytes, bytearray)):
        return _cbor_head(2, len(value)) + bytes(value)
    if isinstance(value, str):
        raw = value.encode("utf-8")
        return _cbor_head(3, len(raw)) + raw
    if isinstance(value, dict):
        out = bytearray(_cbor_head(5, len(value)))
        for k, v in value.items():
            out.extend(_cbor(k))
            out.extend(_cbor(v))
        return bytes(out)
    raise TypeError(type(value))


def _cbor_head(major: int, n: int) -> bytes:
    prefix = major << 5
    if n < 24:
        return bytes([prefix | n])
    if n < 256:
        return bytes([prefix | 24, n])
    if n < 65536:
        return bytes([prefix | 25]) + n.to_bytes(2, "big")
    return bytes([prefix | 26]) + n.to_bytes(4, "big")


def _make_request(
    headers: Optional[Dict[str, str]] = None,
    *,
    scheme: str = "http",
    client_ip: str = "127.0.0.1",
    path: str = "/api/auth/passkey/hitl/options",
    method: str = "POST",
) -> Request:
    raw = [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in (headers or {}).items()]
    return Request({
        "type": "http",
        "http_version": "1.1",
        "method": method,
        "scheme": scheme,
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "root_path": "",
        "headers": raw,
        "client": (client_ip, 54321),
        "server": ("127.0.0.1", 8501),
    })


def _register_passkey(
    pk_mod: Any,
    *,
    user_id: str,
    credential_id: str,
    rp_id: str,
    origin: str,
) -> ec.EllipticCurvePrivateKey:
    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    opts = pk_mod.create_registration_options(user_id, user_id, rp_id)
    client_raw = json.dumps({
        "type": "webauthn.create",
        "challenge": opts["challenge"],
        "origin": origin,
    }).encode("utf-8")
    cred_bytes = credential_id.encode("ascii")
    nums = priv.public_key().public_numbers()
    cose_key = _cbor({
        1: 2,
        3: -7,
        -1: 1,
        -2: nums.x.to_bytes(32, "big"),
        -3: nums.y.to_bytes(32, "big"),
    })
    auth_data = (
        hashlib.sha256(rp_id.encode("utf-8")).digest()
        + bytes([0x45])  # UP | UV | AT
        + (0).to_bytes(4, "big")
        + AAGUID
        + len(cred_bytes).to_bytes(2, "big")
        + cred_bytes
        + cose_key
    )
    sig = priv.sign(auth_data + hashlib.sha256(client_raw).digest(), ec.ECDSA(hashes.SHA256()))
    att_obj = _cbor({
        "fmt": "packed",
        "attStmt": {"alg": -7, "sig": sig},
        "authData": auth_data,
    })
    pk_mod.verify_and_store_registration(
        user_id=user_id,
        credential_id=credential_id,
        client_data_b64=_b64u(client_raw),
        public_key_spki_b64=_b64u(spki),
        alg=-7,
        label=f"Key-{rp_id}",
        expected_origin=origin,
        authenticator_data_b64=_b64u(auth_data),
        attestation_object_b64=_b64u(att_obj),
    )
    return priv


def _sign_assertion(
    priv: ec.EllipticCurvePrivateKey,
    *,
    challenge: str,
    rp_id: str,
    origin: str,
    counter: int = 1,
) -> Dict[str, str]:
    client_raw = json.dumps({
        "type": "webauthn.get",
        "challenge": challenge,
        "origin": origin,
    }).encode("utf-8")
    auth_data = (
        hashlib.sha256(rp_id.encode("utf-8")).digest()
        + bytes([0x05])  # UP | UV
        + counter.to_bytes(4, "big")
    )
    sig = priv.sign(auth_data + hashlib.sha256(client_raw).digest(), ec.ECDSA(hashes.SHA256()))
    return {
        "client_data_b64": _b64u(client_raw),
        "authenticator_data_b64": _b64u(auth_data),
        "signature_b64": _b64u(sig),
    }


@pytest.fixture()
def isolated_passkey_env(tmp_path: Path, monkeypatch):
    import backend.passkey_hitl as pk

    monkeypatch.setattr(pk, "PASSKEY_FILE", str(tmp_path / "passkey_hitl.json"))
    monkeypatch.setattr(pk, "CONFIG_DIR", str(tmp_path))
    monkeypatch.setenv("ARCHON_PASSKEY_AAGUID_ALLOWLIST", AAGUID.hex())
    monkeypatch.delenv("ARCHON_PASSKEY_RP_ID", raising=False)
    monkeypatch.delenv("ARCHON_PASSKEY_ORIGIN", raising=False)
    monkeypatch.delenv("ARCHON_PASSKEY_ORIGINS", raising=False)
    monkeypatch.delenv("ARCHON_PASSKEY_TRUSTED_HOSTS", raising=False)
    monkeypatch.delenv("ARCHON_TRUSTED_PROXIES", raising=False)
    monkeypatch.delenv("ARCHON_RATE_LIMIT_TRUSTED_PROXIES", raising=False)
    return pk


# ---------------------------------------------------------------------------
# 1. Fremde Adressen ablehnen & Auswahl nur aus fester Server-Allowlist
# ---------------------------------------------------------------------------

def test_foreign_origin_and_host_are_rejected_in_multi_origin_mode(isolated_passkey_env, monkeypatch):
    from archon.routers import auth as auth_router

    monkeypatch.setenv("ARCHON_PASSKEY_ORIGINS", f"{LOCAL_ORIGIN},{TAILSCALE_ORIGIN}")

    foreign_origin_req = _make_request({
        "origin": "https://evil.attacker.example",
        "host": "evil.attacker.example",
    })
    with pytest.raises(HTTPException) as exc_origin:
        auth_router._request_rp_id_and_origin(foreign_origin_req)
    assert exc_origin.value.status_code == 403

    foreign_host_req = _make_request({"host": "evil.attacker.example"})
    with pytest.raises(HTTPException) as exc_host:
        auth_router._request_rp_id_and_origin(foreign_host_req)
    assert exc_host.value.status_code == 403

    mismatch_req = _make_request({
        "origin": TAILSCALE_ORIGIN,
        "host": "evil.attacker.example",
    })
    with pytest.raises(HTTPException) as exc_mismatch:
        auth_router._request_rp_id_and_origin(mismatch_req)
    assert exc_mismatch.value.status_code == 403


def test_both_configured_addresses_are_selected_cleanly(isolated_passkey_env, monkeypatch):
    from archon.routers import auth as auth_router

    monkeypatch.setenv("ARCHON_PASSKEY_ORIGINS", f"{LOCAL_ORIGIN},{TAILSCALE_ORIGIN}")

    local_req = _make_request({"origin": LOCAL_ORIGIN, "host": "localhost:8501"})
    assert auth_router._request_rp_id_and_origin(local_req) == (LOCAL_RP_ID, LOCAL_ORIGIN)

    ts_req = _make_request(
        {
            "origin": TAILSCALE_ORIGIN,
            "host": TAILSCALE_RP_ID,
            "x-forwarded-proto": "https",
        },
        client_ip="127.0.0.1",
    )
    assert auth_router._request_rp_id_and_origin(ts_req) == (TAILSCALE_RP_ID, TAILSCALE_ORIGIN)

    # Ohne Origin-Header wird ueber Host + Proxy-Schema aus der Allowlist gewaehlt
    ts_host_only = _make_request(
        {"host": TAILSCALE_RP_ID, "x-forwarded-proto": "https"},
        client_ip="127.0.0.1",
    )
    assert auth_router._request_rp_id_and_origin(ts_host_only) == (TAILSCALE_RP_ID, TAILSCALE_ORIGIN)


def test_explicit_rp_id_equals_origin_syntax_and_invalid_config_fail_closed(isolated_passkey_env, monkeypatch):
    pk = isolated_passkey_env

    monkeypatch.setenv(
        "ARCHON_PASSKEY_ORIGINS",
        f"localhost={LOCAL_ORIGIN},tail1234.ts.net={TAILSCALE_ORIGIN}",
    )
    identities = pk.passkey_allowed_identities()
    assert identities == (
        ("localhost", LOCAL_ORIGIN),
        ("tail1234.ts.net", TAILSCALE_ORIGIN),
    )

    # Ungueltige RP-ID (kein Suffix des Origin-Hosts) muss fail-closed scheitern
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGINS", f"other.example={TAILSCALE_ORIGIN}")
    with pytest.raises(ValueError):
        pk.passkey_allowed_identities()


# ---------------------------------------------------------------------------
# 2. Passkey von Adresse A gilt nicht fuer Adresse B + allowCredentials-Filter
# ---------------------------------------------------------------------------

def test_passkey_from_address_a_is_not_offered_or_valid_for_address_b(isolated_passkey_env, monkeypatch):
    pk = isolated_passkey_env
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGINS", f"{LOCAL_ORIGIN},{TAILSCALE_ORIGIN}")

    uid = "michael"
    priv_local = _register_passkey(
        pk, user_id=uid, credential_id="cred-local-1", rp_id=LOCAL_RP_ID, origin=LOCAL_ORIGIN
    )
    priv_mobile = _register_passkey(
        pk, user_id=uid, credential_id="cred-mobile-1", rp_id=TAILSCALE_RP_ID, origin=TAILSCALE_ORIGIN
    )
    pk.update_user_passkey_config(uid, enabled=True, scope="all")

    cfg = pk.get_user_passkey_config(uid)
    by_id = {c["id"]: c for c in cfg["credentials"]}
    assert by_id["cred-local-1"]["rp_id"] == LOCAL_RP_ID
    assert by_id["cred-local-1"]["origin"] == LOCAL_ORIGIN
    assert by_id["cred-mobile-1"]["rp_id"] == TAILSCALE_RP_ID
    assert by_id["cred-mobile-1"]["origin"] == TAILSCALE_ORIGIN

    # allowCredentials bietet je Adresse nur den passenden Passkey an
    opts_local = pk.create_hitl_assertion_options(
        uid, LOCAL_RP_ID, category="all", expected_origin=LOCAL_ORIGIN
    )
    assert [c["id"] for c in opts_local["allowCredentials"]] == ["cred-local-1"]

    opts_mobile = pk.create_hitl_assertion_options(
        uid, TAILSCALE_RP_ID, category="all", expected_origin=TAILSCALE_ORIGIN
    )
    assert [c["id"] for c in opts_mobile["allowCredentials"]] == ["cred-mobile-1"]

    # Passkey A (localhost) darf eine Challenge von Adresse B (Tailscale) NICHT bestehen
    bad_sig = _sign_assertion(
        priv_local,
        challenge=opts_mobile["challenge"],
        rp_id=TAILSCALE_RP_ID,
        origin=TAILSCALE_ORIGIN,
        counter=1,
    )
    with pytest.raises(ValueError, match="andere|Adresse|rpId|Origin"):
        pk.verify_hitl_assertion(
            user_id=uid,
            credential_id="cred-local-1",
            expected_origin=TAILSCALE_ORIGIN,
            **bad_sig,
        )

    # Beide Passkeys funktionieren auf ihrer jeweils eigenen Adresse
    good_local = _sign_assertion(
        priv_local,
        challenge=opts_local["challenge"],
        rp_id=LOCAL_RP_ID,
        origin=LOCAL_ORIGIN,
        counter=1,
    )
    res_local = pk.verify_hitl_assertion(
        user_id=uid,
        credential_id="cred-local-1",
        expected_origin=LOCAL_ORIGIN,
        **good_local,
    )
    assert res_local["verified"] is True

    opts_mobile_2 = pk.create_hitl_assertion_options(
        uid, TAILSCALE_RP_ID, category="all", expected_origin=TAILSCALE_ORIGIN
    )
    good_mobile = _sign_assertion(
        priv_mobile,
        challenge=opts_mobile_2["challenge"],
        rp_id=TAILSCALE_RP_ID,
        origin=TAILSCALE_ORIGIN,
        counter=1,
    )
    res_mobile = pk.verify_hitl_assertion(
        user_id=uid,
        credential_id="cred-mobile-1",
        expected_origin=TAILSCALE_ORIGIN,
        **good_mobile,
    )
    assert res_mobile["verified"] is True


def test_passkey_bound_to_origin_rejected_on_sibling_origin_with_same_rp_id(isolated_passkey_env):
    pk = isolated_passkey_env
    uid = "michael"
    origin_a = "https://a.tail1234.ts.net"
    origin_b = "https://b.tail1234.ts.net"
    shared_rp = "tail1234.ts.net"

    priv_a = _register_passkey(
        pk, user_id=uid, credential_id="cred-a", rp_id=shared_rp, origin=origin_a
    )
    _register_passkey(
        pk, user_id=uid, credential_id="cred-b", rp_id=shared_rp, origin=origin_b
    )
    pk.update_user_passkey_config(uid, enabled=True, scope="all")

    opts_b = pk.create_hitl_assertion_options(
        uid, shared_rp, category="all", expected_origin=origin_b
    )
    assert [c["id"] for c in opts_b["allowCredentials"]] == ["cred-b"]

    cross_sig = _sign_assertion(
        priv_a, challenge=opts_b["challenge"], rp_id=shared_rp, origin=origin_b, counter=1
    )
    with pytest.raises(ValueError, match="andere|Adresse|Origin"):
        pk.verify_hitl_assertion(
            user_id=uid,
            credential_id="cred-a",
            expected_origin=origin_b,
            **cross_sig,
        )


def test_single_address_legacy_configuration_keeps_working(isolated_passkey_env, monkeypatch):
    pk = isolated_passkey_env
    from archon.routers import auth as auth_router

    monkeypatch.setenv("ARCHON_PASSKEY_RP_ID", "archon.internal")
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGIN", "https://archon.internal")

    assert pk.passkey_server_identity() == ("archon.internal", "https://archon.internal")
    req = _make_request({"host": "archon.internal", "origin": "https://archon.internal"})
    assert auth_router._request_rp_id_and_origin(req) == ("archon.internal", "https://archon.internal")


# ---------------------------------------------------------------------------
# 3. HTTPS-Erkennung (x-forwarded-proto) nur vom vertrauten Proxy + Secure-Cookie
# ---------------------------------------------------------------------------

def test_session_cookie_secure_only_for_trusted_proxy_https(monkeypatch):
    from archon.routers import auth as auth_router

    monkeypatch.delenv("ARCHON_TRUSTED_PROXIES", raising=False)
    monkeypatch.delenv("ARCHON_RATE_LIMIT_TRUSTED_PROXIES", raising=False)
    monkeypatch.setattr(
        auth_router.auth_service,
        "authenticate",
        lambda u, p, **kw: {"token": "tok-session-test", "user": {"id": "u1", "username": u, "role": "admin"}},
    )
    monkeypatch.setattr(auth_router, "_audit_auth_event", lambda *a, **k: None)

    payload = auth_router.AuthLoginRequest(username="admin", password="pw")

    # 1) Tailscale Serve (lokaler Proxy 127.0.0.1 + x-forwarded-proto: https) -> Secure-Cookie
    ts_req = _make_request(
        {"host": TAILSCALE_RP_ID, "x-forwarded-proto": "https"},
        scheme="http",
        client_ip="127.0.0.1",
        path="/api/auth/login",
    )
    ts_res = auth_router.api_auth_login(ts_req, payload)
    ts_cookie = ts_res.headers.get("set-cookie", "")
    assert "archon_session=tok-session-test" in ts_cookie
    assert "; secure" in ts_cookie.lower()

    # 2) Lokales HTTP ohne x-forwarded-proto -> kein Secure-Flag (localhost bleibt nutzbar)
    local_req = _make_request(
        {"host": "localhost:8501"},
        scheme="http",
        client_ip="127.0.0.1",
        path="/api/auth/login",
    )
    local_res = auth_router.api_auth_login(local_req, payload)
    local_cookie = local_res.headers.get("set-cookie", "")
    assert "archon_session=tok-session-test" in local_cookie
    assert "; secure" not in local_cookie.lower()

    # 3) Fremder Client faelscht x-forwarded-proto: https -> wird NICHT geglaubt
    spoof_req = _make_request(
        {"host": "localhost:8501", "x-forwarded-proto": "https"},
        scheme="http",
        client_ip="203.0.113.42",
        path="/api/auth/login",
    )
    spoof_res = auth_router.api_auth_login(spoof_req, payload)
    spoof_cookie = spoof_res.headers.get("set-cookie", "")
    assert "; secure" not in spoof_cookie.lower()

    # 4) Explizit konfigurierter Proxy (z. B. Docker-Bridge) -> wird geglaubt
    monkeypatch.setenv("ARCHON_TRUSTED_PROXIES", "172.17.0.1")
    docker_proxy_req = _make_request(
        {"host": TAILSCALE_RP_ID, "x-forwarded-proto": "https"},
        scheme="http",
        client_ip="172.17.0.1",
        path="/api/auth/login",
    )
    docker_res = auth_router.api_auth_login(docker_proxy_req, payload)
    assert "; secure" in docker_res.headers.get("set-cookie", "").lower()

    # 5) Multi-Hop x-forwarded-proto: https, http -> letzter Hop (http) gewinnt
    multihop_req = _make_request(
        {"host": TAILSCALE_RP_ID, "x-forwarded-proto": "https, http"},
        scheme="http",
        client_ip="172.17.0.1",
        path="/api/auth/login",
    )
    multihop_res = auth_router.api_auth_login(multihop_req, payload)
    assert "; secure" not in multihop_res.headers.get("set-cookie", "").lower()


# ---------------------------------------------------------------------------
# 4. Anmeldepflicht (_must_force_auth) und 401 ohne Session
# ---------------------------------------------------------------------------

def test_non_local_passkey_address_forces_auth_and_returns_401(monkeypatch):
    from archon_security_support import import_main, make_request, run_gate, status_of

    from backend.auth_service import AuthService

    for env_key in (
        "ARCHON_REQUIRE_AUTH",
        "ENVIRONMENT",
        "ARCHON_ENV",
        "ARCHON_DOMAIN",
        "ARCHON_BIND_IP",
        "UVICORN_HOST",
        "HOST",
        "ARCHON_PASSKEY_ORIGINS",
        "ARCHON_PASSKEY_ORIGIN",
        "ARCHON_PASSKEY_RP_ID",
    ):
        monkeypatch.delenv(env_key, raising=False)

    # Nur localhost -> kein Zwang
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGINS", LOCAL_ORIGIN)
    assert AuthService._must_force_auth() is False

    # Sobald eine Nicht-Localhost-Adresse eingetragen ist -> Auth erzwungen
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGINS", f"{LOCAL_ORIGIN},{TAILSCALE_ORIGIN}")
    assert AuthService._must_force_auth() is True

    monkeypatch.setattr(AuthService, "_read_auth_enabled", staticmethod(lambda: False))
    assert AuthService.is_auth_enabled() is True

    # Auth-Gate weist unauthentifizierte API-Anfrage mit 401 ab
    main = import_main()
    monkeypatch.setattr(main.auth_service, "verify_session", lambda tok: None)
    resp = run_gate(main, make_request("/api/needs-me/for-you", "GET"))
    assert status_of(resp) == 401


def test_single_non_local_passkey_origin_also_forces_auth(monkeypatch):
    from backend.auth_service import AuthService

    for env_key in (
        "ARCHON_REQUIRE_AUTH",
        "ENVIRONMENT",
        "ARCHON_ENV",
        "ARCHON_DOMAIN",
        "ARCHON_BIND_IP",
        "UVICORN_HOST",
        "HOST",
        "ARCHON_PASSKEY_ORIGINS",
        "ARCHON_PASSKEY_ORIGIN",
        "ARCHON_PASSKEY_RP_ID",
    ):
        monkeypatch.delenv(env_key, raising=False)

    monkeypatch.setenv("ARCHON_PASSKEY_ORIGIN", TAILSCALE_ORIGIN)
    assert AuthService._must_force_auth() is True
