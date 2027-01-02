"""Welle F1c / Domäne 04 (nicht-tenant-Teil) — rot/grün-Negativtests.

F04-03 (unbekannter Genehmiger + Body-Override), F04-05 (sign_count=0-Replay),
F04-06 (Attestation nur als fmt-String), F04-07 (API-Key ohne Mandantenbindung)
und der im eigenen Scope mögliche Teil von F04-04 (Admin-Zaun/Mandanten-Guard
im Audit-Export). Läuft synchron ohne pytest-asyncio.
"""
from __future__ import annotations

import asyncio
import base64
import datetime
import hashlib
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID, ObjectIdentifier
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

AAGUID = bytes.fromhex("11223344556677889900112233445566")
RP_ID = "localhost"
ORIGIN = "http://localhost:8501"


def _b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


# --- Minimaler CBOR-Encoder (genug für WebAuthn-attestationObject-Fixtures) ---
def _head(major: int, length: int) -> bytes:
    if length < 24:
        return bytes([(major << 5) | length])
    if length < 256:
        return bytes([(major << 5) | 24, length])
    if length < 65536:
        return bytes([(major << 5) | 25]) + length.to_bytes(2, "big")
    return bytes([(major << 5) | 26]) + length.to_bytes(4, "big")


def _cbor(value) -> bytes:
    if isinstance(value, bool):
        return b"\xf5" if value else b"\xf4"
    if isinstance(value, int):
        return _head(0, value) if value >= 0 else _head(1, -1 - value)
    if isinstance(value, bytes):
        return _head(2, len(value)) + value
    if isinstance(value, str):
        raw = value.encode("utf-8")
        return _head(3, len(raw)) + raw
    if isinstance(value, (list, tuple)):
        return _head(4, len(value)) + b"".join(_cbor(v) for v in value)
    if isinstance(value, dict):
        return _head(5, len(value)) + b"".join(_cbor(k) + _cbor(v) for k, v in value.items())
    raise TypeError(type(value).__name__)


def _registration_auth_data(priv: ec.EllipticCurvePrivateKey, credential_id: bytes) -> bytes:
    nums = priv.public_key().public_numbers()
    cose = _cbor({
        1: 2,
        3: -7,
        -1: 1,
        -2: nums.x.to_bytes(32, "big"),
        -3: nums.y.to_bytes(32, "big"),
    })
    return (
        hashlib.sha256(RP_ID.encode()).digest()
        + bytes([0x45])  # UP | UV | AT
        + (1).to_bytes(4, "big")
        + AAGUID
        + len(credential_id).to_bytes(2, "big")
        + credential_id
        + cose
    )


def _attestation_object(auth_data: bytes, sig: bytes, *, tamper_auth_data: bool = False) -> bytes:
    embedded = auth_data[:-1] + bytes([auth_data[-1] ^ 0x01]) if tamper_auth_data else auth_data
    return _cbor({
        "fmt": "packed",
        "attStmt": {"alg": -7, "sig": sig},
        "authData": embedded,
    })


def _make_hw_attestation_ca_and_leaf(aaguid: bytes = AAGUID):
    now = datetime.datetime.now(datetime.timezone.utc)
    ca_key = ec.generate_private_key(ec.SECP256R1())
    ca_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "F1C Test FIDO CA")])
    ca_cert = (
        x509.CertificateBuilder()
        .subject_name(ca_name)
        .issuer_name(ca_name)
        .public_key(ca_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(days=1))
        .not_valid_after(now + datetime.timedelta(days=30))
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .sign(ca_key, hashes.SHA256())
    )
    leaf_key = ec.generate_private_key(ec.SECP256R1())
    leaf_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "F1C Test Hardware Key")])
    oid = ObjectIdentifier("1.3.6.1.4.1.45724.1.1.4")
    leaf_cert = (
        x509.CertificateBuilder()
        .subject_name(leaf_name)
        .issuer_name(ca_name)
        .public_key(leaf_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(hours=1))
        .not_valid_after(now + datetime.timedelta(days=10))
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(x509.UnrecognizedExtension(oid, bytes([0x04, len(aaguid)]) + aaguid), critical=False)
        .sign(ca_key, hashes.SHA256())
    )
    return ca_cert, leaf_cert, leaf_key


def _register(tmp_path: Path, monkeypatch, user_id: str = "u_f1c"):
    import backend.passkey_hitl as pk

    monkeypatch.setattr(pk, "PASSKEY_FILE", str(tmp_path / "passkeys.json"))
    monkeypatch.setattr(pk, "CONFIG_DIR", str(tmp_path))
    monkeypatch.setenv("ARCHON_PASSKEY_AAGUID_ALLOWLIST", AAGUID.hex())

    ca_cert, leaf_cert, leaf_key = _make_hw_attestation_ca_and_leaf(AAGUID)
    monkeypatch.setenv(
        "ARCHON_PASSKEY_ATTESTATION_CA_PEM",
        ca_cert.public_bytes(serialization.Encoding.PEM).decode("ascii"),
    )

    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    credential_id = b"f1c-credential-01"
    auth_data = _registration_auth_data(priv, credential_id)
    opts = pk.create_registration_options(user_id, "f1c", RP_ID)
    client_raw = json.dumps({
        "type": "webauthn.create", "challenge": opts["challenge"], "origin": ORIGIN,
    }).encode("utf-8")
    sig = leaf_key.sign(auth_data + hashlib.sha256(client_raw).digest(), ec.ECDSA(hashes.SHA256()))
    att_obj = _cbor({
        "fmt": "packed",
        "attStmt": {"alg": -7, "sig": sig, "x5c": [leaf_cert.public_bytes(serialization.Encoding.DER)]},
        "authData": auth_data,
    })
    pk.verify_and_store_registration(
        user_id=user_id,
        credential_id=credential_id.decode("ascii"),
        client_data_b64=_b64u(client_raw),
        public_key_spki_b64=_b64u(spki),
        alg=-7,
        expected_origin=ORIGIN,
        authenticator_data_b64=_b64u(auth_data),
        attestation_object_b64=_b64u(att_obj),
    )
    pk.update_user_passkey_config(user_id, enabled=True, scope="all")
    return priv, credential_id.decode("ascii")


def _assertion(user_id: str, credential_id: str, priv: ec.EllipticCurvePrivateKey, counter: int):
    import backend.passkey_hitl as pk

    opts = pk.create_hitl_assertion_options(user_id, RP_ID, category="all")
    client_raw = json.dumps({
        "type": "webauthn.get", "challenge": opts["challenge"], "origin": ORIGIN,
    }).encode("utf-8")
    auth_data = (
        hashlib.sha256(RP_ID.encode()).digest()
        + bytes([0x05])
        + counter.to_bytes(4, "big")
    )
    sig = priv.sign(auth_data + hashlib.sha256(client_raw).digest(), ec.ECDSA(hashes.SHA256()))
    return dict(
        user_id=user_id,
        credential_id=credential_id,
        client_data_b64=_b64u(client_raw),
        authenticator_data_b64=_b64u(auth_data),
        signature_b64=_b64u(sig),
        expected_origin=ORIGIN,
    )


# ---------------------------------------------------------------------------
# F04-03 — M95/RBAC bei unbekanntem Genehmiger
# ---------------------------------------------------------------------------

def test_unknown_approver_is_denied(tmp_path: Path, monkeypatch) -> None:
    from backend import approval_policy_engine as ape

    engine = ape.ApprovalPolicyEngine(db_path=str(tmp_path / "gate.db"))
    monkeypatch.setattr(ape, "approval_engine", engine)
    monkeypatch.setattr(
        ape.ApprovalPolicyEngine, "_lookup_human_user",
        lambda self, conn, ident: (
            {"role": "admin", "is_active": True, "username": ident}
            if ident == "bekannt-admin" else None
        ),
    )

    unknown = ape.evaluate_policy_gate(
        domain="finance", amount_eur=900.0, approver="unbekannter-mensch",
        db_path=str(tmp_path / "gate.db"),
    )
    assert unknown["decision"] == "deny", unknown
    assert unknown["reason_code"] == "m95_approver_unverified", unknown

    known = ape.evaluate_policy_gate(
        domain="finance", amount_eur=900.0, approver="bekannt-admin",
        db_path=str(tmp_path / "gate.db"),
    )
    assert known["decision"] == "require_approval", known


def test_router_approver_comes_only_from_session_actor(tmp_path: Path, monkeypatch) -> None:
    from archon.routers import policy_gates
    from backend import approval_policy_engine as ape

    monkeypatch.setattr(ape, "approval_engine", ape.ApprovalPolicyEngine(db_path=str(tmp_path / "gate.db")))
    monkeypatch.setattr(
        ape.ApprovalPolicyEngine, "_lookup_human_user",
        lambda self, conn, ident: (
            {"role": "admin", "is_active": True, "username": ident}
            if ident == "session-actor" else None
        ),
    )
    monkeypatch.setattr(policy_gates._rbac, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(policy_gates._rbac, "require_session_actor", lambda request: "session-actor")

    app = FastAPI()
    app.include_router(policy_gates.router)
    app.dependency_overrides[policy_gates.forbid_viewer_writes] = lambda: None
    res = TestClient(app).post(
        "/api/policy-gates/evaluate",
        json={
            "domain": "finance", "amount_eur": 900.0,
            "actor": "agent:rogue", "approver": "body-injected",
        },
    )
    assert res.status_code == 200, res.text
    gate = res.json()["gate"]
    assert gate["m95"]["approver"] == "session-actor", gate
    assert gate["decision"] == "require_approval", gate


# ---------------------------------------------------------------------------
# F04-05 — sign_count=0 darf nicht unbegrenzt replaybar sein
# ---------------------------------------------------------------------------

def test_zero_sign_count_cannot_replay(tmp_path: Path, monkeypatch) -> None:
    import backend.passkey_hitl as pk

    priv, credential_id = _register(tmp_path, monkeypatch)
    first = pk.verify_hitl_assertion(**_assertion("u_f1c", credential_id, priv, 0))
    assert first["verified"] is True

    with pytest.raises(ValueError, match="Replay/Klon"):
        pk.verify_hitl_assertion(**_assertion("u_f1c", credential_id, priv, 0))


# ---------------------------------------------------------------------------
# F04-06 — Attestation kryptografisch prüfen, nicht nur fmt-String
# ---------------------------------------------------------------------------

def test_manipulated_attestation_is_rejected(tmp_path: Path, monkeypatch) -> None:
    import backend.passkey_hitl as pk

    monkeypatch.setattr(pk, "PASSKEY_FILE", str(tmp_path / "passkeys.json"))
    monkeypatch.setattr(pk, "CONFIG_DIR", str(tmp_path))
    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    credential_id = b"f1c-attestation-cred"
    auth_data = _registration_auth_data(priv, credential_id)
    opts = pk.create_registration_options("u_att", "f1c", RP_ID)
    client_raw = json.dumps({
        "type": "webauthn.create", "challenge": opts["challenge"], "origin": ORIGIN,
    }).encode("utf-8")
    sig = priv.sign(auth_data + hashlib.sha256(client_raw).digest(), ec.ECDSA(hashes.SHA256()))
    # Positivkontrolle: echtes packed-Self-Attestation-Statement wird akzeptiert.
    pk.verify_and_store_registration(
        user_id="u_att",
        credential_id=credential_id.decode("ascii"),
        client_data_b64=_b64u(client_raw),
        public_key_spki_b64=_b64u(spki),
        alg=-7,
        expected_origin=ORIGIN,
        authenticator_data_b64=_b64u(auth_data),
        attestation_object_b64=_b64u(_attestation_object(auth_data, sig)),
    )

    # Negativ 1: manipulierte Signatur bei sonst identischer Attestation.
    forged = bytearray(sig)
    forged[-1] ^= 0x01
    opts2 = pk.create_registration_options("u_att_forged", "f1c", RP_ID)
    client2 = json.dumps({
        "type": "webauthn.create", "challenge": opts2["challenge"], "origin": ORIGIN,
    }).encode("utf-8")
    with pytest.raises(ValueError, match="Attestation"):
        pk.verify_and_store_registration(
            user_id="u_att_forged",
            credential_id="forged-cred",
            client_data_b64=_b64u(client2),
            public_key_spki_b64=_b64u(spki),
            alg=-7,
            expected_origin=ORIGIN,
            authenticator_data_b64=_b64u(auth_data),
            attestation_object_b64=_b64u(_attestation_object(auth_data, bytes(forged))),
        )

    # Negativ 2: im Attestation-Objekt eingebettetes authData weicht ab.
    opts3 = pk.create_registration_options("u_att_mismatch", "f1c", RP_ID)
    client3 = json.dumps({
        "type": "webauthn.create", "challenge": opts3["challenge"], "origin": ORIGIN,
    }).encode("utf-8")
    sig3 = priv.sign(auth_data + hashlib.sha256(client3).digest(), ec.ECDSA(hashes.SHA256()))
    with pytest.raises(ValueError, match="Attestation"):
        pk.verify_and_store_registration(
            user_id="u_att_mismatch",
            credential_id="mismatch-cred",
            client_data_b64=_b64u(client3),
            public_key_spki_b64=_b64u(spki),
            alg=-7,
            expected_origin=ORIGIN,
            authenticator_data_b64=_b64u(auth_data),
            attestation_object_b64=_b64u(_attestation_object(auth_data, sig3, tamper_auth_data=True)),
        )


# ---------------------------------------------------------------------------
# F04-07 — API-Key-Mandantenbindung
# ---------------------------------------------------------------------------

def test_api_key_from_tenant_a_does_not_validate_in_tenant_b(tmp_path: Path, monkeypatch) -> None:
    from backend.api_key_manager import ApiKeyManager
    from backend.mcp_gateway import mcp_gateway

    mgr = ApiKeyManager(db_path=str(tmp_path / "api_keys.db"))
    key_a = mgr.create_key("mandant-a", ["read_only"], tenant_id="tenant-a")["raw_token"]
    mgr.create_key("mandant-b", ["read_only"], tenant_id="tenant-b")

    ok_a, info_a, err_a = mgr.validate_and_consume(
        key_a, required_scope="read_only", expected_tenant="tenant-a"
    )
    assert ok_a is True, err_a
    assert info_a is not None and info_a["tenant_id"] == "tenant-a", info_a

    ok_b, _, err_b = mgr.validate_and_consume(
        key_a, required_scope="read_only", expected_tenant="tenant-b"
    )
    assert ok_b is False, "Key aus Mandant A wurde in Mandant B akzeptiert"
    assert "tenant" in err_b.lower(), err_b

    monkeypatch.setattr("backend.api_key_manager.api_key_manager", mgr)
    ok_gw, _, gw_err = mcp_gateway.authenticate_headers(
        {"x-archon-api-key": key_a, "X-Tenant-Id": "tenant-b"}
    )
    assert ok_gw is False, "MCP-Gateway liess mandanten fremden Key zu: " + str(gw_err)


# ---------------------------------------------------------------------------
# F04-04 (Scope-Teil) — Admin-Zaun + Mandantenbindung im Audit-Export
# ---------------------------------------------------------------------------

def test_audit_export_requires_admin_and_tenant_scope(monkeypatch) -> None:
    from archon.middleware import auth_gate
    from backend import tenant_context

    class _Manager:
        def list_companies(self):
            return [{"id": "tenant-a"}, {"id": "tenant-b"}]

    monkeypatch.setattr(tenant_context.tenant_context, "_get_corporate_manager", lambda: _Manager())
    deps = auth_gate.AuthGateDeps(
        request_has_service_token=lambda _req: False,
        auth_unavailable_response=lambda: JSONResponse(status_code=503, content={}),
        auth_public_exact=set(),
        auth_public_prefixes=(),
        auth_api_prefixes=("/api/",),
        auth_protected_prefixes=(),
    )

    def _request(role: str, tenant_header: str | None, session_tenant: str | None = None):
        headers = {"X-Tenant-Id": tenant_header} if tenant_header else {}
        return SimpleNamespace(
            url=SimpleNamespace(path="/api/operations/gdpr/audit-log"),
            method="GET",
            headers=headers,
            cookies={},
            state=SimpleNamespace(user={
                "role": role,
                "tenant_id": session_tenant,
                "company_id": session_tenant,
            }),
        )

    async def _call_next(_req):
        return JSONResponse(status_code=200, content={"ok": True})

    def _run(req):
        return asyncio.run(auth_gate.run_tenant_context_middleware(req, _call_next, deps))

    operator = _run(_request("operator", "tenant-a"))
    assert operator.status_code == 403, "Audit-Export ist nicht admin-geschützt"
    assert operator.body and b"audit_export_forbidden" in operator.body

    no_tenant = _run(_request("admin", None))
    assert no_tenant.status_code == 403, "Audit-Export ohne Mandantenbindung darf nicht lesen"

    mismatch = _run(_request("admin", "tenant-b", "tenant-a"))
    assert mismatch.status_code == 403, "Fremdmandant darf Audit-Quittungen nicht lesen"

    allowed = _run(_request("admin", "tenant-a", "tenant-a"))
    assert allowed.status_code == 200
