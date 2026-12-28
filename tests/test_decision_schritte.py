"""Bausteine von ``api_decide_decision``: Reihenfolge der Sperren vor der Freigabe."""
from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from archon.routers import decisions


def _turn(decision: str, block: dict, calls: list) -> decisions._DecisionTurn:
    def self_api(method, path, payload=None, timeout=None):
        calls.append((method, path))
        return {"tasks": {"t1": {"decision": block}}} if method == "GET" else {}

    return decisions._DecisionTurn(
        request=SimpleNamespace(), body={}, task_id="t1", decision=decision, von="bob", self_api=self_api
    )


def _block(**extra) -> dict:
    return {"status": "offen", "typ": "synthesis_freigabe", "created_by": "ana", **extra}


@pytest.mark.parametrize("created_by", ["", "bob", " Bob (i.V.)"])
def test_claim_ohne_vier_augen_setzt_keinen_marker(created_by):
    calls: list = []
    claim = decisions._cas_claim(_turn("approve", _block(created_by=created_by), calls))
    assert claim["_error"] == "four_eyes_violation"
    assert [method for method, _ in calls] == ["GET"]


def test_claim_ohne_passkey_beleg_setzt_keinen_marker(monkeypatch):
    def kein_beleg(*args):
        raise HTTPException(status_code=401, detail="Passkey fehlt")

    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda von: (True, "org"))
    monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof", kein_beleg)
    calls: list = []
    turn = _turn("approve", _block(), calls)
    claim = decisions._cas_claim(turn)
    assert (claim["_error"], claim["status"]) == ("hitl_proof_required", 401)
    assert [method for method, _ in calls] == ["GET"]
    assert (turn.proof_token, turn.proof_uid) == ("", "")


def test_claim_uebernimmt_den_beleg_und_setzt_den_marker(monkeypatch):
    from backend import passkey_hitl as pk
    from backend.approval_content_hash import content_hash_for_decision

    block = _block()
    ch = content_hash_for_decision("t1", block)
    with pk._LOCK:
        pk._PROOF_TOKENS["tok"] = {
            "user_id": "uid", "category": "system", "uv_verified": True,
            "created_ts": 9e12, "action": "test", "resource": "r1", "content_hash": ch,
        }
    try:
        monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda von: (True, "org"))
        monkeypatch.setattr("archon.routers._decision_api._decision_hitl_proof", lambda *args: ("tok", "uid"))
        monkeypatch.setattr(
            "backend.approval_content_hash.resolve_decision_content_hash",
            lambda tid, dec=None: content_hash_for_decision(tid, dec or block),
        )
        calls: list = []
        turn = _turn("approve", block, calls)
        turn.body = {"content_hash": ch}
        claim = decisions._cas_claim(turn)
        assert claim["_ok"] is True
        assert (turn.proof_token, turn.proof_uid) == ("tok", "uid")
        assert [method for method, _ in calls] == ["GET", "POST"]
    finally:
        with pk._LOCK:
            pk._PROOF_TOKENS.pop("tok", None)


def test_ablehnung_braucht_keinen_passkey(monkeypatch):
    monkeypatch.setattr(
        "archon.routers._decision_api._decision_hitl_proof", lambda *args: pytest.fail("Beleg bei Ablehnung verlangt")
    )
    claim = decisions._cas_claim(_turn("reject", _block(), []))
    assert claim["_ok"] is True


@pytest.mark.parametrize(
    "error,status", [("no_decision", 404), ("four_eyes_violation", 403), ("workflow_not_waiting", 409), ("cas_write_failed", 502)]
)
def test_claim_fehler_werden_zu_http_status(error, status):
    with pytest.raises(HTTPException) as exc:
        decisions._raise_claim_error({"_error": error}, "t1")
    assert exc.value.status_code == status


def test_resume_ohne_knoten_startet_nichts():
    assert "übersprungen" in decisions._resume_decided_workflow("run1", "", "approve")
