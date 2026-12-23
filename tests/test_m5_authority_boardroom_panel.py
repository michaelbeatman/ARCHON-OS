# -*- coding: utf-8 -*-
"""M5 — rot/gruen: Autoritaets-SSOT, Passkey-Proof, Boardroom-Quittungen,
Policy-Timeouts und Approval-LESERBAC."""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

CEO = "executive_decision_architect"


class _Req:
    """Minimaler Request fuer direkte Handler-Aufrufe (kein HTTP-Server)."""

    def __init__(self, actor="usr_admin", username="admin", role="admin"):
        self.headers = {}
        self.cookies = {}
        self.state = SimpleNamespace(user={
            "id": actor, "username": username, "role": role, "auth_enabled": True,
        })
        self.url = SimpleNamespace(path="/api/decisions/decide")
        self.method = "POST"


def _patch_decide_store(monkeypatch, typ, created_by="specialist-a"):
    """In-Memory-Selbst-API; kein Container, keine Produktiv-DB."""
    import archon.core.provider_registry as registry

    state = {"meta": {"tasks": {"t-m5": {"decision": {
        "typ": typ, "ref_id": "ref-m5", "titel": "Test", "status": "offen",
        "created_by": created_by,
    }}}}, "calls": []}

    def _self_api(method, path, payload=None, timeout=2.0):
        state["calls"].append((method, path, payload))
        if method == "GET" and path == "/api/operations/kanban/meta":
            return json.loads(json.dumps(state["meta"]))
        return {}

    class _App:
        _decision_self_api = staticmethod(_self_api)

    monkeypatch.setattr(registry, "get_provider", lambda name: _App())
    return state


# ---------------------------------------------------------------------------
# D14/HIGH: Autoritaets-SSOT + Passkey-Proof am zentralen Decide-Pfad
# ---------------------------------------------------------------------------


def test_m5_admin_ohne_organigramm_autoritaet_wird_403(monkeypatch):
    from archon.routers import _rbac
    from archon.routers import auth as auth_router
    from archon.routers import decisions as dec

    _patch_decide_store(monkeypatch, "synthesis_freigabe")
    monkeypatch.setattr(_rbac, "require_session_actor", lambda request: "random-admin")
    monkeypatch.setattr(
        auth_router, "get_current_user_from_request",
        lambda request: {"id": "u-1", "username": "random-admin", "role": "admin"},
    )
    monkeypatch.setattr(
        "archon.routers._decision_api._decision_hitl_proof", lambda request, body, typ, ref: ("p", "random-admin")
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dec.api_decide_decision(
            _Req(actor="u-1", username="random-admin"),
            {"task_id": "t-m5", "decision": "approve"},
        ))
    assert exc.value.status_code == 403
    assert "authority_violation" in json.dumps(exc.value.detail), exc.value.detail


def test_m5_synthesis_freigabe_braucht_passkey_proof(monkeypatch):
    import backend.passkey_hitl as passkey
    from archon.routers import _rbac
    from archon.routers import auth as auth_router
    from archon.routers import decisions as dec

    _patch_decide_store(monkeypatch, "synthesis_freigabe")
    monkeypatch.setattr(_rbac, "require_session_actor", lambda request: CEO)
    # decisions.py:1116-1131 — die Organigramm-Autorität wird VOR dem HITL-
    # Proof geprüft. Der Test simuliert einen autorisierten CEO, damit die
    # Passkey-Erwartung überhaupt erreichbar bleibt.
    monkeypatch.setattr("archon.routers._decision_api._decision_authority_check", lambda actor: (True, "org_authority"))
    monkeypatch.setattr(
        auth_router, "get_current_user_from_request",
        lambda request: {"id": "u-ceo", "username": CEO, "role": "admin"},
    )
    monkeypatch.setattr(passkey, "is_passkey_required", lambda *a, **k: True)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(dec.api_decide_decision(
            _Req(actor="u-ceo", username=CEO),
            {"task_id": "t-m5", "decision": "approve"},
        ))
    assert exc.value.status_code == 403
    assert "Passkey" in str(exc.value.detail)


def test_m5_boardroom_typen_sind_im_proof_zaun():
    from archon.routers.decisions import _DECISION_HITL_TYPEN

    assert "boardroom_no_consensus" in _DECISION_HITL_TYPEN
    assert "synthesis_freigabe" in _DECISION_HITL_TYPEN


# ---------------------------------------------------------------------------
# D14/HIGH + D03/HIGH: Boardroom-Quittungen und tenant-bewusster Vault-Schreiber
# ---------------------------------------------------------------------------


def test_m5_boardroom_decision_id_und_tenant_vault(monkeypatch, tmp_path):
    import archon.routers._rbac as rbac
    import archon.routers.boardroom as br
    import archon.routers.decisions as decisions
    import backend.audit_log as audit_log
    import backend.tenant_context as tenant_context
    import backend.workflow_scheduler as scheduler

    roles = [
        {"id": CEO, "name": "Chair", "role": "Executive",
         "prompt": "p", "model": "m", "provider": "openrouter"},
        {"id": "cloud_architect", "name": "Lead", "role": "Lead",
         "prompt": "p", "model": "m", "provider": "openrouter"},
    ]
    monkeypatch.setitem(br._DEPS, "load_roles", lambda: list(roles))
    monkeypatch.setitem(br._DEPS, "api_get_hermes_profiles", lambda: [])
    monkeypatch.setattr(br, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(br, "add_ticker", lambda *a, **k: None)
    vault_root = tmp_path / "vault"
    vault_root.mkdir()
    monkeypatch.setattr(br, "OBSIDIAN_VAULT_DIR", str(vault_root))
    history_file = tmp_path / "history.json"
    monkeypatch.setattr(br, "BOARDROOM_HISTORY_FILE", str(history_file))
    monkeypatch.setattr(scheduler, "dispatch_workflow_event", lambda **kw: None)

    async def _fake_dispatch(**kwargs):
        return {
            "status": "no_consensus",
            "transcript": "Diskussion",
            "synthesis": "Kein Konsens.",
            "consensus_verdict": "NO_CONSENSUS",
            "evidence": [],
        }

    monkeypatch.setattr(br.core_dispatcher, "run_boardroom_debate", _fake_dispatch)
    audit = []

    def _record(*args, actor_id=None, payload=None, **kw):
        effective = payload if payload is not None else (args[3] if len(args) > 3 else {})
        audit.append({"category": args[0] if args else kw.get("category"),
                      "action": args[1] if len(args) > 1 else kw.get("action"),
                      "payload": effective})
        return {"id": len(audit)}

    monkeypatch.setattr(audit_log.chained_audit_log, "record_event", _record)
    monkeypatch.setattr(
        decisions, "create_decision",
        lambda typ, **kw: {"task_id": "dec-m5-board", "decision": {"status": "offen"}},
    )
    monkeypatch.setattr(rbac, "get_session_actor", lambda request, fallback="": "tester")

    token = tenant_context.set_request_tenant("m5-tenant")
    mark = tenant_context.mark_request_tenant_context()
    try:
        res = asyncio.run(br.api_run_boardroom(
            br.BoardroomRequest(task="M5 Konflikt"), _Req()
        ))
    finally:
        tenant_context.reset_request_tenant(token)
        tenant_context._REQUEST_TENANT_SET.reset(mark)

    assert res["no_consensus_escalation_id"] == "dec-m5-board", res
    escalated = next(a for a in audit if a["action"] == "no_consensus_escalated")
    assert escalated["payload"]["decision_id"] == "dec-m5-board", escalated
    hist = json.loads(history_file.read_text(encoding="utf-8"))
    assert hist[0]["decision_id"] == "dec-m5-board", hist[0]
    tenant_vault = vault_root / "m5-tenant"
    files = list(tenant_vault.glob("boardroom_debatte_*.md"))
    assert files, "Protokoll nicht im Mandanten-Vault"
    assert not list(vault_root.glob("boardroom_debatte_*.md")), "Protokoll in der Root-Wurzel"


# ---------------------------------------------------------------------------
# D14/MED: policy-domänen-spezifische Timeouts im Braucht-mich-Panel
# ---------------------------------------------------------------------------


def test_m5_needs_me_nutzt_policy_domain_timeout(monkeypatch):
    from backend import needs_me_panel as panel

    created = dt.datetime(2026, 11, 29, 8, 0, tzinfo=dt.timezone.utc)
    now = created + dt.timedelta(hours=7)

    def _row(name, domain):
        return {
            "id": name, "reference_id": name, "title": name, "domain": domain,
            "status": "pending", "tenant_id": "default", "assigned_to": "alice",
            "created_at": created.isoformat(),
        }

    def _policies():
        return [
            {"domain": "system", "policy_key": "system_timeout_hours", "policy_value": "6"},
            {"domain": "finance", "policy_key": "finance_timeout_hours", "policy_value": "24"},
        ]

    bundle = panel.collect_needs_me(
        "alice", "default",
        approval_provider=lambda tenant: [_row("sys-1", "system"), _row("fin-1", "finance")],
        mission_provider=lambda tenant: [],
        question_provider=lambda tenant: [],
        abort_provider=lambda tenant: [],
        policy_timeout_provider=_policies,
        now=now,
    )
    by_id = {item.id: item for item in bundle.items}
    assert by_id["sys-1"].overdue is True, by_id["sys-1"]
    assert by_id["sys-1"].timeout_at == (created + dt.timedelta(hours=6)).isoformat()
    assert by_id["fin-1"].overdue is False, by_id["fin-1"]
    assert by_id["fin-1"].timeout_at == (created + dt.timedelta(hours=24)).isoformat()


# ---------------------------------------------------------------------------
# M4b-Handoff: Lese-Endpunkt /approvals/delegation braucht Actor + Rollenzaun
# ---------------------------------------------------------------------------


def test_m5_delegation_lesen_nur_eigene_oder_admin(monkeypatch):
    from archon.routers import auth as auth_router
    from archon.routers import operations_approvals as approvals

    monkeypatch.setattr(approvals, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(approvals, "require_session_actor", lambda request: "alice")
    seen = []

    class _Engine:
        def get_delegation(self, user_id=None):
            seen.append(user_id)
            return {"user_id": user_id, "is_active": False}

    import backend.approval_policy_engine as ape
    monkeypatch.setattr(ape, "approval_engine", _Engine())

    req = _Req(actor="u-alice", username="alice", role="operator")
    monkeypatch.setattr(
        auth_router, "get_current_user_from_request",
        lambda request: {"id": "u-alice", "username": "alice", "role": "operator"},
    )
    own = approvals.api_get_delegation(req)
    assert own["delegation"]["user_id"] == "alice"
    assert seen[-1] == "alice"

    with pytest.raises(HTTPException) as exc:
        approvals.api_get_delegation(req, "bob")
    assert exc.value.status_code == 403
    assert seen[-1] == "alice", "fremder Actor wurde trotzdem gelesen"
