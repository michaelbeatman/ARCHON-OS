# -*- coding: utf-8 -*-
"""M4 (Domäne 04/15/02) — Negativtests VOR dem Patch.

Exklusiver Besitz: tests/test_m4_*.py. Kein Commit, keine Produktiv-DB.
Jeder Test ist gegen HEAD eb119389e0dfde6ffa1a7956afd954b050557c14 rot.
"""
from __future__ import annotations

import inspect
import json
import threading
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]

HITL_TOOL = "archon__trigger_boardroom_debate"
HITL_ID = "m4-approval-cas-1"


class _StubApprovalEngine:
    """Minimaler SSOT-Stub: db_path + bereits freigegebener Request."""

    def __init__(self, db_path: str, requests: List[Dict[str, Any]]) -> None:
        self.db_path = db_path
        self._requests = requests

    def get_requests(self) -> List[Dict[str, Any]]:
        return list(self._requests)

    def evaluate_and_enqueue(self, **kwargs: Any) -> Dict[str, Any]:
        raise AssertionError("evaluate_and_enqueue darf im Verbrauchspfad nicht erneut aufrufen")


def _approved_request(approval_id: str = HITL_ID) -> Dict[str, Any]:
    return {
        "id": approval_id,
        "status": "approved",
        "reference_id": "mcp:k1",
        "payload": {"tool": HITL_TOOL, "arguments": {}},
    }


def _request_stub(path: str = "/api/operations/gdpr/audit-log") -> SimpleNamespace:
    return SimpleNamespace(method="GET", url=SimpleNamespace(path=path))


# ---------------------------------------------------------------------------
# 1. HITL-CAS: genau ein Verbrauch bei parallelem Replay
# ---------------------------------------------------------------------------
def test_m4_hitl_cas_accepts_only_one_of_two_parallel_calls(monkeypatch, tmp_path: Path) -> None:
    import backend.mcp_gateway as mg
    import backend.approval_policy_engine as ape

    engine = _StubApprovalEngine(str(tmp_path / "m4_hitl.db"), [_approved_request()])
    monkeypatch.setattr(ape, "approval_engine", engine)
    gw = mg.ArchonMcpGateway()

    # Simuliert die echte TOCTOU: beide Leser sehen "nicht verbraucht",
    # bevor irgendein Thread den Verbrauch markiert. Nur der CAS darf
    # entscheiden — nicht der getrennte Lese-Back.
    read_barrier = threading.Barrier(2, timeout=10)

    def _both_read_unconsumed(self: Any, approval_id: str, approval_engine: Any = None) -> bool:
        try:
            read_barrier.wait()
        except threading.BrokenBarrierError:
            pass
        return False

    monkeypatch.setattr(mg.ArchonMcpGateway, "_is_hitl_consumed", _both_read_unconsumed)

    start_barrier = threading.Barrier(2, timeout=10)
    results: List[bool] = []
    errors: List[str] = []

    def _worker() -> None:
        try:
            start_barrier.wait()
            allowed, _pending = gw._check_hitl_gate(
                HITL_TOOL,
                {"hitl_approval_id": HITL_ID},
                {"key_id": "k1", "scopes": ["admin_full"]},
            )
            results.append(bool(allowed))
        except Exception as exc:  # pragma: no cover - Fehler sichtbar machen
            errors.append(f"{type(exc).__name__}: {exc}")

    threads = [threading.Thread(target=_worker) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=20)

    assert not errors, errors
    assert sorted(results) == [False, True], results


def test_m4_hitl_cas_only_one_consumer_wins(monkeypatch, tmp_path: Path) -> None:
    import backend.mcp_gateway as mg

    engine = _StubApprovalEngine(str(tmp_path / "m4_hitl_cas.db"), [])
    gw = mg.ArchonMcpGateway()

    start_barrier = threading.Barrier(6, timeout=10)
    outcomes: List[str] = []

    def _worker() -> None:
        try:
            start_barrier.wait()
            gw._mark_hitl_consumed(HITL_ID, engine)
            outcomes.append("won")
        except mg.HITLVerificationUnavailable:
            outcomes.append("rejected")
        except Exception as exc:  # pragma: no cover
            outcomes.append(f"error:{type(exc).__name__}")

    threads = [threading.Thread(target=_worker) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=20)

    assert len(outcomes) == 6, outcomes
    assert outcomes.count("won") == 1, outcomes
    assert outcomes.count("rejected") == 5, outcomes


def test_m4_hitl_replay_after_success_is_blocked(monkeypatch, tmp_path: Path) -> None:
    import backend.mcp_gateway as mg
    import backend.approval_policy_engine as ape

    engine = _StubApprovalEngine(str(tmp_path / "m4_hitl_replay.db"), [_approved_request()])
    monkeypatch.setattr(ape, "approval_engine", engine)
    gw = mg.ArchonMcpGateway()

    allowed1, _ = gw._check_hitl_gate(
        HITL_TOOL, {"hitl_approval_id": HITL_ID}, {"key_id": "k1", "scopes": ["admin_full"]}
    )
    allowed2, pending = gw._check_hitl_gate(
        HITL_TOOL, {"hitl_approval_id": HITL_ID}, {"key_id": "k1", "scopes": ["admin_full"]}
    )

    assert allowed1 is True
    assert allowed2 is False
    assert "bereits verwendet" in pending["message"]


# ---------------------------------------------------------------------------
# 2. Break-Glass Actor aus verifiziertem Auth-Kontext
# ---------------------------------------------------------------------------
def test_m4_break_glass_operator_is_verified_session_actor(monkeypatch) -> None:
    from archon.routers import _rbac
    from archon.routers import operations_security as sec
    import scripts.break_glass_recovery as bgr

    monkeypatch.setattr(sec, "require_admin_or_503", lambda _r: None)
    monkeypatch.setattr(_rbac, "require_session_actor", lambda _r: "alice@archon.test")

    seen: List[Any] = []

    def _fake_create(*args: Any, **kwargs: Any) -> Dict[str, Any]:
        seen.append(kwargs.get("operator", args[0] if args else None))
        return {"vault_path": "/sandbox/vault", "recovery_key": "test-only"}

    monkeypatch.setattr(bgr, "create_break_glass_vault", _fake_create)

    res = sec.api_create_break_glass_vault(_request_stub("/api/operations/security/break-glass/create"))

    assert res["status"] == "success"
    assert seen == ["alice@archon.test"], seen


# ---------------------------------------------------------------------------
# 3. DSGVO-Audit-Export: Mandanten-Header bis zum Konsumenten
# ---------------------------------------------------------------------------
def _call_audit_export(endpoint: Any, tenant: Any) -> Dict[str, Any]:
    kwargs: Dict[str, Any] = {"limit": 50}
    signature = inspect.signature(endpoint)
    if "request" in signature.parameters:
        kwargs["request"] = _request_stub()
    return endpoint(**kwargs)


def test_m4_gdpr_audit_export_filters_receipts_by_active_tenant(monkeypatch) -> None:
    from archon.routers import operations_sysops as sysops
    from backend.gdpr_compliance_engine import gdpr_engine

    receipts = [
        {"id": 1, "details": {"tenant_id": "tenant-a", "subject_hash": "hash-a1"}},
        {"id": 2, "details": {"tenant_id": "tenant-b", "subject_hash": "hash-b1"}},
        {
            "id": 3,
            "details_json": json.dumps({"tenant_id": "tenant-a", "subject_hash": "hash-a2"}),
            "details": {"tenant_id": "tenant-a", "subject_hash": "hash-a2"},
        },
    ]
    monkeypatch.setattr(gdpr_engine, "list_audit_receipts", lambda limit=50: list(receipts))
    monkeypatch.setattr(sysops, "require_admin_or_503", lambda _r: None)

    from backend import tenant_context as tc

    tok_value = tc.set_request_tenant("tenant-a")
    tok_marked = tc.mark_request_tenant_context()
    try:
        result = _call_audit_export(sysops.api_gdpr_audit_log, "tenant-a")
    finally:
        tc._REQUEST_TENANT_SET.reset(tok_marked)
        tc.reset_request_tenant(tok_value)

    tenants = {r.get("details", {}).get("tenant_id") for r in result["receipts"]}
    assert tenants == {"tenant-a"}, result
    assert result["count"] == 2, result


def test_m4_gdpr_audit_export_without_tenant_header_denies(monkeypatch) -> None:
    from archon.routers import operations_sysops as sysops
    from backend import tenant_context as tc

    monkeypatch.setattr(sysops, "require_admin_or_503", lambda _r: None)
    tok_value = tc.set_request_tenant(None)
    tok_marked = tc.mark_request_tenant_context()
    try:
        with pytest.raises(HTTPException) as exc_info:
            _call_audit_export(sysops.api_gdpr_audit_log, None)
        assert exc_info.value.status_code == 403
    finally:
        tc._REQUEST_TENANT_SET.reset(tok_marked)
        tc.reset_request_tenant(tok_value)


# ---------------------------------------------------------------------------
# 4. Organigramm-SSOT: Tier 1 nicht unter Tier 3
# ---------------------------------------------------------------------------
def test_m4_org_hierarchy_tier1_not_under_tier3() -> None:
    data = json.loads((ROOT / "config" / "org_hierarchy.json").read_text(encoding="utf-8"))
    nodes = {str(n.get("id")): n for n in data.get("nodes", [])}
    links = {(str(l.get("from")), str(l.get("to"))) for l in data.get("links", [])}

    assert nodes["default"].get("supervisor_id") == "executive_decision_architect"
    assert ("default", "executive_decision_architect") in links
    assert ("executive_decision_architect", "telegram_bot") in links

    for node_id, node in nodes.items():
        if int(node.get("tier") or 3) != 1:
            continue
        supervisor_id = str(node.get("supervisor_id") or "")
        supervisor = nodes.get(supervisor_id)
        if supervisor is not None:
            assert int(supervisor.get("tier") or 3) != 3, node_id


# ---------------------------------------------------------------------------
# 5. Soul-UI: Negativblock erzwingen (422 ohne Schreibvorgang)
# ---------------------------------------------------------------------------
_SOUL_PROFILE = {
    "id": "red_team_challenger",
    "name": "Red Team & Adversarial Challenger",
    "negative_scope": "Als Red Team Challenger keine echten Angriffe ausfuehren.",
    "prompt": "# alt",
    "system_prompt": "# alt",
}


def _patch_soul_environment(monkeypatch: Any, tmp_path: Path, saved: List[Any]) -> None:
    from archon.core import profiles as profiles_mod
    from archon.core import provider_registry
    from scripts import sync_soul_modes
    from backend import eu_ai_act_inventory

    class _AppMain:
        def profile_dir(self, agent_id: str) -> str:
            return str(tmp_path)

    monkeypatch.setattr(provider_registry, "get_provider", lambda _name: _AppMain())
    monkeypatch.setattr(
        profiles_mod,
        "api_get_hermes_profiles",
        lambda: json.loads(json.dumps([_SOUL_PROFILE])),
    )
    monkeypatch.setattr(profiles_mod, "save_all_agent_profiles", lambda data: saved.append(data))
    monkeypatch.setattr(profiles_mod, "invalidate_hermes_profiles_cache", lambda: None)
    monkeypatch.setattr(
        sync_soul_modes,
        "get_hermes_profiles_base_dirs",
        lambda: [],
        raising=False,
    )
    monkeypatch.setattr(
        sync_soul_modes,
        "refresh_soul_pin_for_agents",
        lambda **kwargs: {"pin_refreshed": True},
    )
    monkeypatch.setattr(
        eu_ai_act_inventory,
        "compute_live_soul_sha256",
        lambda _agent_id: "test-sha256",
    )


def test_m4_soul_save_without_negative_scope_is_422_without_write(monkeypatch, tmp_path: Path) -> None:
    from archon.routers import hr

    target = tmp_path / "SOUL.md"
    original = "# ORIGINAL SOUL\n"
    target.write_text(original, encoding="utf-8")
    saved: List[Any] = []
    _patch_soul_environment(monkeypatch, tmp_path, saved)
    monkeypatch.setattr(hr, "_require_admin", lambda _r: None)

    req = hr.SaveSoulReq(markdown="# Neuer SOUL-Text ohne Negativblock\n")
    with pytest.raises(HTTPException) as exc_info:
        hr.api_save_hermes_soul(_request_stub(), "red_team_challenger", req)

    assert exc_info.value.status_code == 422
    assert target.read_text(encoding="utf-8") == original
    assert saved == [], saved


def test_m4_soul_save_with_negative_scope_refreshes_pin(monkeypatch, tmp_path: Path) -> None:
    from archon.routers import hr
    from scripts.sync_soul_modes import ARCHON_NEGATIVE_SCOPE_MARKER

    target = tmp_path / "SOUL.md"
    target.write_text("# ORIGINAL SOUL\n", encoding="utf-8")
    saved: List[Any] = []
    _patch_soul_environment(monkeypatch, tmp_path, saved)
    monkeypatch.setattr(hr, "_require_admin", lambda _r: None)

    valid = (
        "# Neuer SOUL-Text\n\n"
        + ARCHON_NEGATIVE_SCOPE_MARKER
        + "\n## Explizit nicht erlaubt / Rollen-spezifische Abgrenzung\n"
        + "- Als Red Team Challenger keine echten Angriffe ausfuehren.\n"
    )
    res = hr.api_save_hermes_soul(_request_stub(), "red_team_challenger", hr.SaveSoulReq(markdown=valid))

    assert res["pin_refreshed"] is True
    assert target.read_text(encoding="utf-8") == valid
    assert len(saved) == 1, saved
    assert saved[0][0]["prompt"] == valid
