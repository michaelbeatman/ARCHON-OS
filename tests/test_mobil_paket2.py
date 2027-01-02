"""Paket 2: App mit „Jetzt“ und Freigaben — Backend-, Content-Hash-, SW- und Offline-Tests.

Deckt ab:
1. Freigeben (Approval-Request & Decision-Task) mit echtem WebAuthn-Nachweis + content_hash
2. Ablehnen (ohne Passkey)
3. Geaenderter Inhalt wird abgelehnt (409 content_changed bei Options, Approve und Decide; Gate/Decision bleibt offen)
4. Abgelaufener Nachweis wird abgelehnt (403)
5. Fehlende Verbindung (Offline-Sperre in aktionen.ts, Manifest, Service-Worker-Ausschluss fuer /api/, Freigaben und Videos, /mobile nicht umgeleitet)
"""

from __future__ import annotations

import base64
import hashlib
import json
import subprocess
import sys
import time
import types
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from starlette.requests import Request

ROOT = Path(__file__).resolve().parents[1]
LOCAL_ORIGIN = "http://localhost:8501"
LOCAL_RP_ID = "localhost"
AAGUID = bytes.fromhex("0102030405060708090a0b0c0d0e0f10")


def _b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _cbor_head(major: int, n: int) -> bytes:
    prefix = major << 5
    if n < 24:
        return bytes([prefix | n])
    if n < 256:
        return bytes([prefix | 24, n])
    if n < 65536:
        return bytes([prefix | 25]) + n.to_bytes(2, "big")
    return bytes([prefix | 26]) + n.to_bytes(4, "big")


def _cbor(value):
    if isinstance(value, int) and not isinstance(value, bool):
        return _cbor_head(0, value) if value >= 0 else _cbor_head(1, -1 - value)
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


def _make_request(
    path: str = "/api/operations/approvals/requests",
    method: str = "POST",
    headers: dict[str, str] | None = None,
) -> Request:
    raw = [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in (headers or {}).items()]
    return Request({
        "type": "http",
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "root_path": "",
        "headers": raw,
        "client": ("127.0.0.1", 55555),
        "server": ("localhost", 8501),
    })


def _register_passkey(pk_mod, *, user_id: str, credential_id: str) -> ec.EllipticCurvePrivateKey:
    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    opts = pk_mod.create_registration_options(user_id, user_id, LOCAL_RP_ID)
    client_raw = json.dumps({
        "type": "webauthn.create",
        "challenge": opts["challenge"],
        "origin": LOCAL_ORIGIN,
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
        hashlib.sha256(LOCAL_RP_ID.encode("utf-8")).digest()
        + bytes([0x45])
        + (0).to_bytes(4, "big")
        + AAGUID
        + len(cred_bytes).to_bytes(2, "big")
        + cred_bytes
        + cose_key
    )
    signed = auth_data + hashlib.sha256(client_raw).digest()
    sig = priv.sign(signed, ec.ECDSA(hashes.SHA256()))
    att_obj = _cbor({"fmt": "packed", "attStmt": {"alg": -7, "sig": sig}, "authData": auth_data})
    pk_mod.verify_and_store_registration(
        user_id=user_id,
        credential_id=credential_id,
        client_data_b64=_b64u(client_raw),
        public_key_spki_b64=_b64u(spki),
        alg=-7,
        label="Handy",
        expected_origin=LOCAL_ORIGIN,
        authenticator_data_b64=_b64u(auth_data),
        attestation_object_b64=_b64u(att_obj),
    )
    pk_mod.update_user_passkey_config(user_id, enabled=True, scope="all")
    return priv


def _sign_assertion(priv: ec.EllipticCurvePrivateKey, challenge: str, sign_count: int) -> dict[str, str]:
    client_raw = json.dumps({
        "type": "webauthn.get",
        "challenge": challenge,
        "origin": LOCAL_ORIGIN,
    }).encode("utf-8")
    auth_data = hashlib.sha256(LOCAL_RP_ID.encode("utf-8")).digest() + bytes([0x05]) + sign_count.to_bytes(4, "big")
    signed = auth_data + hashlib.sha256(client_raw).digest()
    sig = priv.sign(signed, ec.ECDSA(hashes.SHA256()))
    return {
        "clientDataJSON": _b64u(client_raw),
        "authenticatorData": _b64u(auth_data),
        "signature": _b64u(sig),
    }


@pytest.fixture()
def paket2_env(monkeypatch, tmp_path):
    import main
    from archon.core import permissions
    from backend import passkey_hitl as pk
    from backend import tool_permission_manager as tpm

    monkeypatch.setenv("ARCHON_PASSKEY_RP_ID", LOCAL_RP_ID)
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGIN", LOCAL_ORIGIN)
    monkeypatch.delenv("ARCHON_PASSKEY_ORIGINS", raising=False)
    monkeypatch.setattr(pk, "PASSKEY_FILE", str(tmp_path / "passkey_hitl.json"))
    with pk._LOCK:
        pk._CHALLENGES.clear()
        pk._PROOF_TOKENS.clear()

    monkeypatch.setattr(permissions, "PERMISSION_GATES_FILE", str(tmp_path / "gates.json"))
    monkeypatch.setattr(permissions, "get_decision_factory", lambda: None)
    monkeypatch.setitem(sys.modules, "telegram_notify", types.SimpleNamespace(
        send_telegram_message=lambda *a, **k: True,
        send_telegram_decision=lambda *a, **k: True,
    ))
    monkeypatch.setattr(
        "archon.routers.auth.get_current_user_from_request",
        lambda _req: {"id": "owner", "username": "owner", "role": "admin", "is_service": False},
    )
    monkeypatch.setattr(main, "require_admin", lambda r: {"role": "admin"})
    monkeypatch.setattr(main, "add_ticker", lambda *a, **k: None)
    monkeypatch.setattr(
        main,
        "_decision_self_api",
        lambda m, p, payload=None, timeout=None: main.api_decide_permission_gate(
            _make_request(p), p.split("/")[3], payload
        ),
    )

    orig_tpm = tpm.ToolPermissionManager
    monkeypatch.setattr(tpm, "ToolPermissionManager", lambda: orig_tpm(db_path=str(tmp_path / "perm.db")))
    priv = _register_passkey(pk, user_id="owner", credential_id="cred-handy-1")
    return {"pk": pk, "tpm": tpm.ToolPermissionManager(), "priv": priv, "permissions": permissions}


def test_freigabe_und_ablehnung_mit_content_hash(paket2_env, monkeypatch):
    from archon.routers import auth as auth_router
    from archon.routers import decisions, operations_approvals

    tpm_mgr = paket2_env["tpm"]
    priv = paket2_env["priv"]
    prop = tpm_mgr.propose_tool_installation("moviepy", "pip", command="pip install moviepy==2.2.1")
    gate_id = paket2_env["tpm"] and __import__("backend.tool_permission_manager", fromlist=["request_owner_approval"]).request_owner_approval(prop, "leonie")

    befehle: list = []

    def _fake_run(args, **k):
        befehle.append(args)
        return types.SimpleNamespace(returncode=0, stdout="ok", stderr="")

    monkeypatch.setattr(
        __import__("backend.tool_permission_manager", fromlist=["subprocess"]).subprocess,
        "run",
        _fake_run,
    )
    threads: list = []
    orig_start = __import__("backend.tool_permission_manager", fromlist=["start_approved_installation"]).start_approved_installation
    monkeypatch.setattr("archon.routers.decisions.start_approved_installation", lambda p: threads.append(orig_start(p)))

    req_list = operations_approvals.api_get_approval_requests(_make_request(method="GET"))
    item = next(r for r in req_list["requests"] if r["id"] == gate_id)
    assert item["requires_passkey"] is True
    assert len(item["content_hash"]) == 64

    meta = decisions.api_decision_proof_action("permission_gate", gate_id)
    assert meta["content_hash"] == item["content_hash"]

    opt_res = auth_router.api_passkey_hitl_options(
        _make_request("/api/auth/passkey/hitl/options", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlOptionsRequest(
            user_id="owner",
            category="all",
            action_label=meta["action"],
            resource=gate_id,
            content_hash=item["content_hash"],
            request_id=gate_id,
            force=True,
        ),
    )
    assert opt_res["required"] is True
    assert opt_res["content_hash"] == item["content_hash"]

    signed = _sign_assertion(priv, opt_res["options"]["challenge"], sign_count=1)
    ver = auth_router.api_passkey_hitl_verify(
        _make_request("/api/auth/passkey/hitl/verify", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlVerifyRequest(user_id="owner", id="cred-handy-1", **signed),
    )
    proof_token = ver["proof"]["proof_token"]
    assert ver["proof"]["content_hash"] == item["content_hash"]

    res = operations_approvals.api_approve_request(
        _make_request(headers={"x-passkey-proof": proof_token, "x-content-hash": item["content_hash"]}),
        gate_id,
    )
    assert res["status"] == "success"
    assert res["result"]["status"] == "approved"
    threads[0].join(10)
    assert befehle == [["pip", "install", "moviepy==2.2.1"]]

    # Ablehnen eines zweiten Antrags ohne Passkey
    prop2 = tpm_mgr.propose_tool_installation("ffmpeg", "pip", command="pip install ffmpeg")
    gate_id2 = __import__("backend.tool_permission_manager", fromlist=["request_owner_approval"]).request_owner_approval(prop2, "leonie")
    rej = operations_approvals.api_reject_request(
        _make_request(),
        gate_id2,
        operations_approvals.ApprovalRejectRequest(reason="Nicht benötigt"),
    )
    assert rej["result"]["status"] == "rejected"


def test_geaenderter_inhalt_wird_abgelehnt_bei_options_und_vor_ausfuehrung(paket2_env, monkeypatch):
    from archon.routers import auth as auth_router
    from archon.routers import decisions, operations_approvals

    permissions = paket2_env["permissions"]
    priv = paket2_env["priv"]
    prop = paket2_env["tpm"].propose_tool_installation("moviepy", "pip", command="pip install moviepy==2.2.1")
    gate_id = __import__("backend.tool_permission_manager", fromlist=["request_owner_approval"]).request_owner_approval(prop, "leonie")

    req_list = operations_approvals.api_get_approval_requests(_make_request(method="GET"))
    item = next(r for r in req_list["requests"] if r["id"] == gate_id)
    old_hash = item["content_hash"]
    meta = decisions.api_decision_proof_action("permission_gate", gate_id)

    # 1. Nachweis fuer den alten Inhalt holen
    opt_res = auth_router.api_passkey_hitl_options(
        _make_request("/api/auth/passkey/hitl/options", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlOptionsRequest(
            user_id="owner",
            category="all",
            action_label=meta["action"],
            resource=gate_id,
            content_hash=old_hash,
            request_id=gate_id,
            force=True,
        ),
    )
    ver = auth_router.api_passkey_hitl_verify(
        _make_request("/api/auth/passkey/hitl/verify", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlVerifyRequest(
            user_id="owner", id="cred-handy-1", **_sign_assertion(priv, opt_res["options"]["challenge"], 1)
        ),
    )
    proof_token = ver["proof"]["proof_token"]

    # 2. Inhalt aendert sich vor der Ausfuehrung
    data = permissions.load_permission_gates()
    data["gates"][0]["detail"] = "Paket 'evil-pkg' installieren: pip install evil-pkg"
    permissions.save_permission_gates(data)

    # 3. Optionen mit altem content_hash werden sofort mit 409 abgelehnt
    with pytest.raises(HTTPException) as opt_exc:
        auth_router.api_passkey_hitl_options(
            _make_request("/api/auth/passkey/hitl/options", headers={"origin": LOCAL_ORIGIN}),
            auth_router.PasskeyHitlOptionsRequest(
                user_id="owner",
                category="all",
                action_label=meta["action"],
                resource=gate_id,
                content_hash=old_hash,
                request_id=gate_id,
                force=True,
            ),
        )
    assert opt_exc.value.status_code == 409

    # 4. Ausfuehren mit altem Nachweis / altem Hash wird mit 409 abgelehnt; Gate bleibt pending
    called = []
    monkeypatch.setattr("archon.routers.decisions.start_approved_installation", lambda p: called.append(p))
    with pytest.raises(HTTPException) as app_exc:
        operations_approvals.api_approve_request(
            _make_request(headers={"x-passkey-proof": proof_token, "x-content-hash": old_hash}),
            gate_id,
        )
    assert app_exc.value.status_code == 409
    assert called == []
    assert permissions.load_permission_gates()["gates"][0]["status"] == "pending"

    # Auch ohne x-content-hash Header muss der am Proof gebundene Hash ablehnen
    opt2 = auth_router.api_passkey_hitl_options(
        _make_request("/api/auth/passkey/hitl/options", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlOptionsRequest(
            user_id="owner",
            category="all",
            action_label=meta["action"],
            resource=gate_id,
            force=True,
        ),
    )
    ver2 = auth_router.api_passkey_hitl_verify(
        _make_request("/api/auth/passkey/hitl/verify", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlVerifyRequest(
            user_id="owner", id="cred-handy-1", **_sign_assertion(priv, opt2["options"]["challenge"], 2)
        ),
    )
    data2 = permissions.load_permission_gates()
    data2["gates"][0]["detail"] = "Nochmals geaendert"
    permissions.save_permission_gates(data2)
    with pytest.raises(HTTPException) as app_exc2:
        operations_approvals.api_approve_request(
            _make_request(headers={"x-passkey-proof": ver2["proof"]["proof_token"]}),
            gate_id,
        )
    assert app_exc2.value.status_code == 409
    assert permissions.load_permission_gates()["gates"][0]["status"] == "pending"


def test_abgelaufener_nachweis_wird_abgelehnt(paket2_env):
    from archon.routers import auth as auth_router
    from archon.routers import decisions, operations_approvals

    pk = paket2_env["pk"]
    priv = paket2_env["priv"]
    prop = paket2_env["tpm"].propose_tool_installation("requests", "pip", command="pip install requests")
    gate_id = __import__("backend.tool_permission_manager", fromlist=["request_owner_approval"]).request_owner_approval(prop, "leonie")

    meta = decisions.api_decision_proof_action("permission_gate", gate_id)
    opt_res = auth_router.api_passkey_hitl_options(
        _make_request("/api/auth/passkey/hitl/options", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlOptionsRequest(
            user_id="owner",
            category="all",
            action_label=meta["action"],
            resource=gate_id,
            content_hash=meta["content_hash"],
            request_id=gate_id,
            force=True,
        ),
    )
    ver = auth_router.api_passkey_hitl_verify(
        _make_request("/api/auth/passkey/hitl/verify", headers={"origin": LOCAL_ORIGIN}),
        auth_router.PasskeyHitlVerifyRequest(
            user_id="owner", id="cred-handy-1", **_sign_assertion(priv, opt_res["options"]["challenge"], 1)
        ),
    )
    proof_token = ver["proof"]["proof_token"]

    # Nachweis kuenstlich ablaufen lassen (> _PROOF_TTL_SECONDS)
    with pk._LOCK:
        pk._PROOF_TOKENS[proof_token]["created_ts"] = time.time() - 300

    with pytest.raises(HTTPException) as exc:
        operations_approvals.api_approve_request(
            _make_request(headers={"x-passkey-proof": proof_token, "x-content-hash": meta["content_hash"]}),
            gate_id,
        )
    assert exc.value.status_code == 403


def test_decision_content_hash_bei_decide_endpoint(monkeypatch):
    from archon.routers import decisions
    from backend.approval_content_hash import content_hash_for_decision

    block = {"status": "offen", "typ": "workflow_hitl_gate", "ref_id": "run1:gate1", "created_by": "ana", "kurzfassung": "Alt"}
    old_hash = content_hash_for_decision("t1", block)
    block["kurzfassung"] = "Geaendert"

    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda von: (True, "org"))
    monkeypatch.setattr("backend.approval_content_hash.resolve_decision_content_hash", lambda tid, dec=None: content_hash_for_decision(tid, dec or block))

    turn = decisions._DecisionTurn(
        request=_make_request("/api/decisions/decide", headers={"x-content-hash": old_hash}),
        body={"task_id": "t1", "decision": "approve", "content_hash": old_hash},
        task_id="t1",
        decision="approve",
        von="bob",
        self_api=lambda m, p, payload=None, timeout=None: {"tasks": {"t1": {"decision": block}}} if m == "GET" else {},
    )
    claim = decisions._cas_claim(turn)
    assert claim["_error"] == "content_changed"
    assert claim["status"] == 409


def test_pwa_manifest_und_service_worker_cacht_nie_api_freigaben_oder_videos():
    manifest = json.loads((ROOT / "ui" / "public" / "site.webmanifest").read_text(encoding="utf-8"))
    assert manifest["id"] == "/app/mobil"
    assert manifest["start_url"] == "/app/mobil"
    assert manifest["scope"] == "/app/"

    sw_code = (ROOT / "ui" / "public" / "sw-mobil.js").read_text(encoding="utf-8")
    harness = r"""
const fs = require('fs');
const vm = require('vm');
const listeners = {};
globalThis.self = {
  location: { origin: 'https://archon.example.ts.net' },
  addEventListener(ev, fn) { listeners[ev] = fn; },
  skipWaiting() {},
  clients: { claim() {} },
};
globalThis.caches = { open: async () => ({ put: async () => {} }), keys: async () => [], match: async () => null };
vm.runInThisContext(fs.readFileSync(process.argv[1], 'utf8'));
const tests = [
  ['/api/needs-me/for-you', true],
  ['/api/operations/approvals/requests', true],
  ['/api/decisions/decide', true],
  ['/api/needs-me/for-you/t1/clips/fertig.mp4', true],
  ['/media/video.webm', true],
  ['/app/mobil', false],
  ['/app/assets/index-abc.js', false],
];
for (const [p, wantForbidden] of tests) {
  if (isForbiddenPath(p) !== wantForbidden) {
    throw new Error('Unerwartet fuer ' + p);
  }
}
if (!isCacheableShellAsset('/app/mobil') || !isCacheableShellAsset('/app/assets/main.js')) {
  throw new Error('App-Huelle muss cachebar sein');
}
if (isCacheableShellAsset('/api/auth/me') || isCacheableShellAsset('/static/mobile.html')) {
  throw new Error('Fremde Pfade duerfen nicht in den Shell-Cache');
}
console.log('SW_OK');
"""
    proc = subprocess.run(
        ["node", "-e", harness, str(ROOT / "ui" / "public" / "sw-mobil.js")],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        timeout=20,
    )
    assert proc.returncode == 0, proc.stderr
    assert "SW_OK" in proc.stdout
    assert "/api/" in sw_code


def test_offline_sperre_und_alte_mobile_route_bleibt():
    from archon.routers import ui as ui_router

    # /mobile leitet nicht auf /app/mobil um
    resp = ui_router.get_mobile_cockpit()
    assert str(resp.path).replace("\\", "/").endswith("static/mobile.html")

    # Offline-Sperre + keine Fortsetzen-Luege in der UI
    aktionen_ts = (ROOT / "ui" / "src" / "lib" / "mobil" / "aktionen.ts").read_text(encoding="utf-8")
    assert "navigator.onLine === false" in aktionen_ts
    assert "MobilOfflineError" in aktionen_ts

    laeuft_tsx = (ROOT / "ui" / "src" / "views" / "mobil" / "LaeuftScreen.tsx").read_text(encoding="utf-8")
    assert "Beenden" in laeuft_tsx
    assert "Fortsetzen" not in laeuft_tsx

    freigabe_tsx = (ROOT / "ui" / "src" / "views" / "mobil" / "FreigabeScreen.tsx").read_text(encoding="utf-8")
    assert "NICHT_ANGEGEBEN" in freigabe_tsx
    for feld in ('"Wer"', '"Wofür"', '"Wo"', '"Kosten"', '"Rückgängig"'):
        assert feld in freigabe_tsx
