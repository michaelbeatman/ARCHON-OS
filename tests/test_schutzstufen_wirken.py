"""Die vier Schutzstufen entscheiden wirklich, welche Freigabe einen Passkey braucht."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

import backend.agent_authenticator as aa
import backend.passkey_hitl as pk
from archon.routers import _approval_passkey, _rbac, auth, operations_approvals
from backend import operations_api, workflow_gate_context

MONEY = {"id": "a", "domain": "finance", "amount": 120}
MAIL = {"id": "b", "domain": "email"}
DELETE = {"id": "c", "domain": "code_mode", "payload_json": json.dumps({"risk_level": "destructive"})}
WRITE = {"id": "d", "domain": "code_mode", "payload_json": json.dumps({"risk_level": "write"})}
KANBAN = {"id": "kanban:t-1"}
SYSTEM = {"id": "e", "domain": "system"}


@pytest.fixture()
def stage(tmp_path, monkeypatch):
    path = tmp_path / "settings.json"
    monkeypatch.setattr(aa, "SETTINGS_PATH", str(path))

    def set_stage(profile, **extra):
        path.write_text(json.dumps({"andere": 1, "agent_authenticator": {"profile": profile, **extra}}), encoding="utf-8")

    set_stage.path = path
    return set_stage


@pytest.mark.parametrize(
    ("profile", "needed"),
    [
        ("off", [SYSTEM]),
        ("guard", [SYSTEM, MONEY, DELETE]),
        ("strict", [SYSTEM, MONEY, DELETE, KANBAN]),
        ("paranoid", [SYSTEM, MONEY, DELETE, KANBAN, WRITE, MAIL]),
    ],
)
def test_jede_stufe_hat_ihre_wirkung(stage, profile, needed):
    stage(profile)
    for record in (SYSTEM, MONEY, DELETE, KANBAN, WRITE, MAIL):
        assert _approval_passkey._needs_passkey(record) is (record in needed), (profile, record)
        if record in needed:
            with pytest.raises(HTTPException):
                _approval_passkey.deny_without_passkey(record)
        else:
            _approval_passkey.deny_without_passkey(record)


def test_ohne_eintrag_gilt_guard_und_eigene_kategorie_zaehlt(stage):
    assert _approval_passkey._needs_passkey(MONEY) and not _approval_passkey._needs_passkey(MAIL)
    stage("guard", extra_categories=["email"])
    assert _approval_passkey._needs_passkey(MAIL)
    stage.path.write_text("{kaputt", encoding="utf-8")
    assert _approval_passkey._needs_passkey(MONEY)


def test_betrag_macht_jede_freigabe_zur_zahlung(stage):
    stage("guard")
    assert _approval_passkey._needs_passkey({"id": "x", "domain": "email", "amount": "3.50"})
    assert _approval_passkey._needs_passkey({"id": "x", "domain": "email", "amount": "kaputt"})


def test_haltepunkt_der_preisregel_ist_eine_zahlung(stage, monkeypatch):
    facts = {"run:preis": [{"label": "Preisvergleich", "value": "120 €"}], "run:video": []}
    monkeypatch.setattr(workflow_gate_context, "load_workflow_gate_context", lambda ref: {"facts": facts[ref]})
    seen = {}
    for profile in ("off", "guard", "strict"):
        stage(profile)
        seen[profile] = [aa.decision_needs_passkey("workflow_hitl_gate", ref) for ref in facts]
        assert aa.decision_needs_passkey("mission_freigabe", "m") is True
    assert seen == {"off": [False, False], "guard": [True, False], "strict": [True, True]}


def test_liste_zeigt_dasselbe_wie_die_pruefung(stage, monkeypatch):
    monkeypatch.setattr("backend.approval_content_hash.resolve_request_content_hash", lambda rid: "h")
    stage("strict")
    rows = operations_approvals._enrich_approval_items([dict(MONEY), dict(MAIL), {**KANBAN, "domain": "kanban"}])
    assert [r["requires_passkey"] for r in rows] == [True, False, True]


def test_kanban_knopf_umgeht_die_stufe_nicht(stage, monkeypatch):
    import asyncio

    monkeypatch.setattr(operations_api, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(operations_api, "_approve_kanban_task_db", lambda tid: pytest.fail("ohne Passkey freigegeben"))
    stage("strict")
    with pytest.raises(HTTPException) as exc:
        asyncio.run(operations_api.approve_kanban_task(None, "t-1"))
    assert exc.value.status_code == 403 and "Passkey" in exc.value.detail


@pytest.fixture()
def policy_route(stage, monkeypatch):
    state = {"credentials": [{"id": "k1"}], "enabled": True, "trusted": False, "proofs": []}
    monkeypatch.setattr(_rbac, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(auth, "_resolve_target_passkey_user", lambda request, uid=None: ("owner", "owner"))
    monkeypatch.setattr(pk, "get_user_passkey_config", lambda uid: {
        "enabled": state["enabled"], "credentials": state["credentials"], "has_credentials": bool(state["credentials"])})
    monkeypatch.setattr(pk, "is_trusted_hardware_credential", lambda uid, cid: state["trusted"])

    def consume(token, uid, category, *, action, resource):
        state["proofs"].append((token, category, action, resource))
        return token == "gut"

    monkeypatch.setattr(pk, "consume_hitl_proof_token", consume)

    def save(proof="", **body):
        request = SimpleNamespace(headers={"x-passkey-proof": proof} if proof else {})
        return auth.api_save_agent_authenticator_policy(request, auth.AgentAuthPolicyRequest(**body))["policy"]

    return state, save


def test_senken_braucht_passkey_erhoehen_nicht(stage, policy_route):
    state, save = policy_route
    assert save(profile="strict")["profile"] == "strict"
    for proof in ("", "falsch"):
        with pytest.raises(HTTPException) as exc:
            save(proof, profile="off")
        assert exc.value.status_code == 403 and "Passkey" in exc.value.detail
    assert aa.get_authenticator_policy()["profile"] == "strict"
    assert save("gut", profile="off")["profile"] == "off"
    assert state["proofs"][-1] == ("gut", "system", "Schutzstufe senken", "owner")


def test_niemand_sperrt_sich_aus(stage, policy_route):
    state, save = policy_route
    with pytest.raises(HTTPException) as exc:  # Zwang ohne geprueften Hardware-Schluessel
        save(hardware_key_only=True)
    assert exc.value.status_code == 409
    state["credentials"] = []
    with pytest.raises(HTTPException) as exc:  # hoehere Stufe ohne Passkey
        save(profile="paranoid")
    assert exc.value.status_code == 409
    assert save(profile="off")["profile"] == "off"  # ohne Passkey bleibt Senken moeglich


def test_hardware_zwang_wirkt_erst_mit_geprueftem_schluessel(stage, policy_route, monkeypatch):
    state, _ = policy_route
    stage("guard", hardware_key_only=True)
    assert aa.hardware_key_enforced("owner") is False
    state["trusted"] = True
    assert aa.hardware_key_enforced("owner") is True
    monkeypatch.setattr(pk, "is_trusted_hardware_credential", lambda uid, cid: cid == "k1")
    with pytest.raises(HTTPException) as exc:
        auth.api_passkey_hitl_verify(SimpleNamespace(headers={}), auth.PasskeyHitlVerifyRequest(id="windows-hello"))
    assert exc.value.status_code == 403 and "Hardware" in exc.value.detail


def test_notfall_am_rechner(stage, monkeypatch, capsys):
    logged = []
    monkeypatch.setattr(aa, "_record_audit_attestation", lambda *a: logged.append(a) or True)
    stage("paranoid", hardware_key_only=True)
    assert aa._main([]) == 0 and logged == []
    assert aa._main(["--stufe", "off", "--ohne-hardware-zwang"]) == 0
    policy = aa.get_authenticator_policy()
    assert (policy["profile"], policy["hardware_key_only"]) == ("off", False)
    assert json.loads(stage.path.read_text(encoding="utf-8"))["andere"] == 1
    assert logged[0][0] == "agent_authenticator_policy_cli" and "Stufe: off" in capsys.readouterr().out
