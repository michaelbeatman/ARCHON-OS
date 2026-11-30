"""Fix-B / BLOCKER B5: eine SSOT-Aktion fuer alle HITL-Proof-Produzenten.

Ruht echte Produktivfunktionen auf: backend.passkey_hitl (SSOT + Konsument),
archon.routers.decisions (Decide-Pruefung, Gate-Executor, Endpunkt, Autoritaet)
sowie die echte Browserfunktion aus static/js/passkey_hitl.js via Node.
"""

from __future__ import annotations

import json
import secrets
import subprocess
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]


def _action(typ: str, ref: str) -> str:
    from backend.passkey_hitl import decision_proof_action

    return decision_proof_action(typ, ref)


@pytest.fixture
def proof_tokens():
    from backend import passkey_hitl as pk

    issued: list[str] = []
    yield issued
    with pk._LOCK:
        for token in issued:
            pk._PROOF_TOKENS.pop(token, None)


def _install_proof(issued, action: str, ref: str, *, token: str = "", uid: str = "admin"):
    from backend import passkey_hitl as pk

    token = token or ("p0b-" + secrets.token_hex(12))
    with pk._LOCK:
        pk._PROOF_TOKENS[token] = {
            "user_id": uid,
            "credential_id": "cred-test",
            "category": "system",
            "uv_verified": True,
            "created_ts": time.time(),
            "action": action,
            "resource": ref,
        }
    issued.append(token)
    return token


def _patch_producer(monkeypatch, gates=None):
    """App-Main-Provider, Session-Actor und Passkey-Requirement deterministisch."""
    import archon.core.provider_registry as registry
    import archon.routers.auth as auth_router
    from backend import passkey_hitl as pk

    app_main = SimpleNamespace(
        require_admin=lambda _request: None,
        _load_permission_gates=lambda: {"gates": gates or []},
        _save_permission_gates=lambda _gates: None,
        save_profile=lambda payload: {"ok": True},
    )
    monkeypatch.setattr(registry, "get_provider", lambda _name: app_main)
    # _rbac.py:90-121 liest username/user_id/sub/email aus der verifizierten
    # Identitaet; ein reines {"id": ...} wird seit F1 mit 401 abgelehnt.
    monkeypatch.setattr(
        auth_router, "get_current_user_from_request",
        lambda _req: {"id": "admin", "username": "admin", "role": "admin", "is_service": False},
    )
    monkeypatch.setattr(pk, "is_passkey_required", lambda *_a, **_k: True)
    return SimpleNamespace(headers={}, state=SimpleNamespace(user={"id": "admin"}))


def test_ssot_action_labels_are_canonical():
    assert _action("permission_gate", "g1") == "Gate-Freigabe g1"
    assert _action("mission_freigabe", "t-7") == "Mission-Freigabe t-7"
    assert _action("synthesis_freigabe", "t-8") == "Mission-Freigabe t-8"
    assert _action("boardroom_no_consensus", "e-1") == "Mission-Freigabe e-1"
    with pytest.raises(ValueError):
        _action("permission_gate", "   ")


def test_proof_consumer_accepts_only_ssot_action(proof_tokens):
    from backend import passkey_hitl as pk

    token = _install_proof(proof_tokens, _action("permission_gate", "g1"), "g1")
    assert pk.consume_hitl_proof_token(
        token, "admin", "system", action=_action("permission_gate", "g1"), resource="g1", consume=False
    ) is True
    assert pk.consume_hitl_proof_token(
        token, "admin", "system", action="permission_gate", resource="g1", consume=False
    ) is False


def test_decide_endpoint_uses_ssot_action(monkeypatch, proof_tokens):
    from archon.routers import decisions

    request = _patch_producer(monkeypatch)
    good = _install_proof(proof_tokens, _action("permission_gate", "g1"), "g1")
    bad = _install_proof(proof_tokens, "permission_gate", "g1")

    proof, uid = decisions._decision_hitl_proof(
        request, {"passkey_proof_token": good}, "permission_gate", "g1"
    )
    assert (proof, uid) == (good, "admin")
    with pytest.raises(HTTPException) as exc:
        decisions._decision_hitl_proof(
            request, {"passkey_proof_token": bad}, "permission_gate", "g1"
        )
    assert exc.value.status_code == 403


def test_gate_executor_uses_ssot_action(monkeypatch, proof_tokens):
    from archon.routers import decisions

    gate = {"id": "g1", "status": "pending", "kind": "tools_erweiterung", "payload": {"id": "p1"}}
    request = _patch_producer(monkeypatch, gates=[gate])
    good = _install_proof(proof_tokens, _action("permission_gate", "g1"), "g1")
    antwort = decisions.api_decide_permission_gate(
        request, "g1", {"decision": "approve", "passkey_proof_token": good}
    )
    assert antwort["status"] == "ok"
    assert gate["status"] == "approved"

    gate["status"] = "pending"
    bad = _install_proof(proof_tokens, "permission_gate", "g1")
    with pytest.raises(HTTPException) as exc:
        decisions.api_decide_permission_gate(
            request, "g1", {"decision": "approve", "passkey_proof_token": bad}
        )
    assert exc.value.status_code == 403


def test_proof_action_endpoint_serves_ssot():
    from archon.routers import decisions

    result = decisions.api_decision_proof_action("permission_gate", "g1")
    assert result["action"] == _action("permission_gate", "g1")


def test_authority_check_consumes_profiles_function(monkeypatch):
    import archon.core.profiles as profiles
    from archon.routers import decisions

    monkeypatch.setattr(profiles, "get_approval_authority_ids", lambda: frozenset({"human-admin"}))
    ok, reason = decisions._decision_authority_check("human-admin")
    assert (ok, reason) == (True, "org_authority")
    ok2, _reason2 = decisions._decision_authority_check("agent-profil")
    assert ok2 is False

    monkeypatch.setattr(profiles, "get_approval_authority_ids", lambda: frozenset())
    ok3, reason3 = decisions._decision_authority_check("human-admin")
    assert (ok3, reason3) == (False, "no_authority_configured")


NODE_HARNESS = r"""
const fs = require('fs');
const vm = require('vm');
globalThis.window = {};
globalThis.document = { addEventListener() {}, getElementById() { return null; },
                        querySelectorAll() { return []; } };
globalThis.AbortSignal = { timeout() { return undefined; } };
const calls = [];
globalThis.fetch = async (url, opts) => {
  calls.push({ url, body: opts && opts.body ? JSON.parse(opts.body) : null });
  if (url.startsWith('/api/auth/me')) {
    return { ok: true, status: 200,
             json: async () => ({ user: { id: 'admin', username: 'admin' } }) };
  }
  if (url.startsWith('/api/decisions/proof-action')) {
    // Absichtlich markiert: beweist, dass die JS-Funktion die SSOT über HTTP holt.
    const u = new URL(url, 'http://localhost');
    return { ok: true, status: 200,
             json: async () => ({ action: 'SSOT:' + u.searchParams.get('typ') + '/' +
                                          u.searchParams.get('ref') }) };
  }
  if (url.startsWith('/api/auth/passkey/hitl/options')) {
    return { ok: true, status: 200, json: async () => ({ required: true }) };
  }
  throw new Error('unerwarteter fetch: ' + url);
};
const file = process.argv[1];
vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file });
(async () => {
  window.requirePasskeyForHitl = async () => ({ verified: true, proof_token: 'x' });
  const gate = await window.archonDecisionProofContext('permission_gate', 'g1');
  const mission = await window.archonDecisionProofContext('mission_freigabe', 't-7');
  const opt = calls.find(c => c.url.startsWith('/api/auth/passkey/hitl/options'));
  console.log(JSON.stringify({ gate, mission,
                               optAction: opt && opt.body && opt.body.action_label,
                               proofCalls: calls.filter(c =>
                                 c.url.startsWith('/api/decisions/proof-action')).length }));
})().catch(err => { console.error(err); process.exit(1); });
"""


def test_frontend_consumes_ssot_endpoint():
    js_file = ROOT / "static" / "js" / "passkey_hitl.js"
    proc = subprocess.run(
        ["node", "-e", NODE_HARNESS, str(js_file)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert proc.returncode == 0, proc.stderr
    data = json.loads(proc.stdout.strip().splitlines()[-1])
    assert data["gate"]["actionLabel"] == "SSOT:permission_gate/g1"
    assert data["mission"]["actionLabel"] == "SSOT:mission_freigabe/t-7"
    assert data["optAction"] == "SSOT:permission_gate/g1"
    assert data["proofCalls"] >= 2
