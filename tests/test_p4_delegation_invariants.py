"""P4-A: Negativ-Invarianten der Delegations-Fassade.

ZUERST gegen den unzerlegten Stand geschrieben und gruen gesehen:
HMAC-Manipulation, created_by-Spoofing, leere agent_id, Depth-/Hop-Caps
und Rekursionsschutz. Die Tests adressieren ausschliesslich die
öffentliche Fassade ``archon.core.delegation`` und bleiben nach der
Modulzerlegung unverändert gültig.
"""
from __future__ import annotations

import pytest

import archon.core.delegation as dlg
import backend.trajectory_budget as tb

_HMAC_ENV = "ARCHON_DELEGATION_HMAC_KEY"


def _stub_delegation_env(monkeypatch, tid: str, chain: list) -> list:
    """Minimaler, schreibfreier Kontext für die Cap-/Zyklus-Gates."""
    monkeypatch.setenv(_HMAC_ENV, "p4-a-invariant-key")
    monkeypatch.setattr(
        dlg, "api_get_hermes_profiles",
        lambda: [{"id": "default", "name": "Default"}, {"id": "coder", "name": "Coder"}],
    )
    monkeypatch.setattr(dlg, "_resolve_trajectory_id", lambda *a, **kw: tid)
    monkeypatch.setattr(dlg, "_check_delegation_permission", lambda *a: (True, "APEX"))
    monkeypatch.setattr(dlg, "_get_chain", lambda _tid: list(chain))
    monkeypatch.setattr(
        dlg, "_block_receipt",
        lambda tid, ziel, chain, reason, detail: f"BLOCKED:{reason}:{detail}",
    )
    seen_caps: list = []

    def _ensure(tid, root_ticket_id, max_hops):
        seen_caps.append(int(max_hops))
        return {"max_hops": int(max_hops)}

    monkeypatch.setattr(tb, "ensure_trajectory", _ensure)
    monkeypatch.setattr(tb, "get_trajectory", lambda tid: {"max_hops": tb.MAX_DELEGATION_DEPTH})
    return seen_caps


def _payload():
    return {"ziel_agent": "coder", "auftrag": "P4-A Testauftrag"}


def test_p4_a_hmac_manipulation_is_rejected(monkeypatch):
    monkeypatch.setenv(_HMAC_ENV, "p4-a-hmac-key")
    signed = dict(_payload())
    signed["tenant_id"] = "tenant-1"
    signed["payload_signature"] = dlg.sign_delegation_payload(signed)
    assert dlg.verify_delegation_payload(signed) is True

    for field, value in (("tenant_id", "angreifer"), ("auftrag", "manipuliert")):
        tampered = dict(signed)
        tampered[field] = value
        assert dlg.verify_delegation_payload(tampered) is False
        with pytest.raises(ValueError):
            dlg.load_verified_delegation_payload(tampered, require_signature=True)

    unsigned = dict(_payload())
    with pytest.raises(ValueError):
        dlg.load_verified_delegation_payload(unsigned, require_signature=True)


def test_p4_a_created_by_is_not_spoofable(monkeypatch):
    monkeypatch.setenv(_HMAC_ENV, "p4-a-hmac-key")
    payload = dlg.canonicalize_delegation_payload(
        {**_payload(), "created_by": "angreifer"}
    )
    # Kein Client-Feld darf zum signierten Aktor werden; es bleibt als
    # Beleg im extensions-Bucket und wird nie als created_by konsumiert.
    assert "created_by" not in payload
    assert payload["extensions"].get("created_by") == "angreifer"
    with pytest.raises(Exception):
        dlg.HandoffDelegationPayload.model_validate(
            {**_payload(), "created_by": "angreifer"}
        )

    captured: dict = {}
    monkeypatch.setitem(
        dlg._DEPS, "register_decision",
        lambda *a, **kw: captured.update(kw) or "ok",
    )
    dlg._register_decision("task-p4-a", created_by="   ")
    assert captured["created_by"] == "service:delegation-review"


def test_p4_a_empty_agent_id_fails_closed(monkeypatch):
    profiles = [{"id": "coder"}]
    assert dlg._resolve_target_agent_id("", profiles)[0] is None
    assert dlg._resolve_target_agent_id("   ", profiles)[0] is None
    assert dlg._check_delegation_permission("", "coder")[0] is False

    soul = dlg.build_dispatch_soul_context("")
    assert soul["pin_ok"] is False
    assert soul["error_code"] == "SOUL_AGENT_ID_MISSING"

    monkeypatch.setattr(dlg, "api_get_hermes_profiles", lambda: profiles)
    monkeypatch.setattr(dlg, "_resolve_trajectory_id", lambda *a, **kw: "traj-p4-empty")
    monkeypatch.setattr(dlg, "_block_receipt", lambda *a, **kw: "BLOCKED:UNKNOWN_AGENT")
    out = dlg._execute_delegation(
        "default", {"ziel_agent": "", "auftrag": "x"}, provider="x", all_keys={}
    )
    assert out == "BLOCKED:UNKNOWN_AGENT"


def test_p4_a_depth_is_capped_and_blocks_before_hop_reservation(monkeypatch):
    seen_caps = _stub_delegation_env(
        monkeypatch, "traj-p4-depth", ["default", "research_scout", "finance_lead"]
    )
    hops: list = []

    def _reserve(*args, **kwargs):
        hops.append((args, kwargs))
        return {"allowed": True, "hops_used": 1, "max_hops": 3}

    monkeypatch.setattr(tb, "reserve_hop", _reserve)
    out = dlg._execute_delegation(
        "default", {**_payload(), "root_ticket_id": "root-p4"},
        provider="x", all_keys={}, origin_session_id="traj-p4-depth",
    )
    assert "BLOCKED:DEPTH_EXCEEDED" in out
    assert seen_caps and seen_caps[0] == dlg._delegation_depth_cap()
    assert seen_caps[0] <= int(tb.MAX_DELEGATION_DEPTH)
    assert hops == [], "Tiefen-Gate muss vor dem Hop-Reservieren greifen"


def test_p4_a_max_hops_rejects_further_delegation(monkeypatch):
    seen_caps = _stub_delegation_env(monkeypatch, "traj-p4-hops", [])
    hops: list = []

    def _reserve(*args, **kwargs):
        hops.append((args, kwargs))
        return {
            "allowed": False, "reason": "HOP_CAP_REACHED",
            "hops_used": tb.MAX_DELEGATION_DEPTH,
            "max_hops": tb.MAX_DELEGATION_DEPTH,
        }

    monkeypatch.setattr(tb, "reserve_hop", _reserve)
    out = dlg._execute_delegation(
        "default", {**_payload(), "root_ticket_id": "root-p4"},
        provider="x", all_keys={}, origin_session_id="traj-p4-hops",
    )
    assert "BLOCKED:HOP_CAP_REACHED" in out
    assert len(hops) == 1
    assert seen_caps[0] == dlg._delegation_depth_cap()


def test_p4_a_no_recursion_loop(monkeypatch):
    seen_caps = _stub_delegation_env(monkeypatch, "traj-p4-cycle", ["default", "coder"])
    hops: list = []

    def _reserve(*args, **kwargs):
        hops.append((args, kwargs))
        return {"allowed": True, "hops_used": 1, "max_hops": 3}

    monkeypatch.setattr(tb, "reserve_hop", _reserve)
    out = dlg._execute_delegation(
        "default", {**_payload(), "root_ticket_id": "root-p4"},
        provider="x", all_keys={}, origin_session_id="traj-p4-cycle",
    )
    assert "BLOCKED:CYCLE_DETECTED" in out
    assert hops == [], "Ein Zyklus darf keinen Hop und keinen Task erzeugen"
    assert seen_caps[0] == dlg._delegation_depth_cap()
