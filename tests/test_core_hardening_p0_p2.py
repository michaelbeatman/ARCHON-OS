"""Regressions-Tests für alle 6 Kern-Härtungs-Fixes (P0-1 bis P2-6)."""
from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest


def test_p0_1_approval_policy_db_override_cannot_loosen_ssot():
    from backend.approval_policy_engine import load_policy_ssot, resolve_amount_thresholds

    ssot = load_policy_ssot()
    # DB-Override darf SSOT NICHT aufweichen (999999 wird auf SSOT gedeckelt)
    loosened = resolve_amount_thresholds({
        "finance_auto_approval_max": "999999",
        "finance_four_eyes_min": "999999",
    })
    assert loosened["auto_max"] == ssot.auto_max_eur
    assert loosened["four_eyes_min"] == ssot.four_eyes_min_eur

    # Strengerer DB-Override (kleiner als SSOT) greift
    tightened = resolve_amount_thresholds({
        "finance_auto_approval_max": "1",
        "finance_four_eyes_min": "10",
    })
    assert tightened["auto_max"] == min(ssot.auto_max_eur, 1.0)
    assert tightened["four_eyes_min"] == min(ssot.four_eyes_min_eur, 10.0)


def test_p0_2_warrant_revocation_enforced_directly_and_survives_restart(tmp_path, monkeypatch):
    from backend import tool_warrants as tw
    from backend import warrant_registry as wr

    monkeypatch.setattr(wr, "_REVOCATION_DB_PATH", tmp_path / "rev_ops.db")
    wr._REVOKED_WARRANT_IDS.clear()

    w = tw.issue_warrant(session_id="sess-p0", allowed_tools=["filesystem"], ttl_seconds=300, secret="test-sec")
    wid = w["payload"]["warrant_id"]

    assert tw.verify_warrant_for_call(w, "sess-p0", "filesystem", secret="test-sec")["allowed"] is True

    # Widerrufen -> direkter Verify-Call muss sofort ablehnen
    assert wr.revoke_warrant(wid) is True
    v1 = tw.verify_warrant_for_call(w, "sess-p0", "filesystem", secret="test-sec")
    assert v1["allowed"] is False
    assert v1.get("reason_code") == "warrant_revoked"

    # Simulierter Prozess-Neustart (RAM-Cache leeren) -> SQLite-Persistenz hält Widerruf aktiv
    wr._REVOKED_WARRANT_IDS.clear()
    v2 = tw.verify_warrant_for_call(w, "sess-p0", "filesystem", secret="test-sec")
    assert v2["allowed"] is False
    assert v2.get("reason_code") == "warrant_revoked"


def test_p0_3_zero_egress_blocks_secondary_urllib_leaks(monkeypatch):
    monkeypatch.setenv("PRIVACY_ZERO_EGRESS", "true")

    from backend.deep_research_lab import _default_fetcher
    from backend.llm_prices import _get_llm_prices_locked
    from archon.routers.usecase_catalog import _translate_batch

    # Deep Research Fetcher blockt ohne Socket
    res_dr = _default_fetcher("https://example.com/article")
    assert res_dr["ok"] is False
    assert "ZERO_EGRESS_BLOCKED" in res_dr["error"]

    # LLM Prices überspringt OpenRouter-Abruf
    res_pr = _get_llm_prices_locked(refresh=1)
    assert res_pr.get("zero_egress_skipped") is True

    # Usecase Catalog Translate gibt Originaltext ohne Google-Abruf zurück
    orig = ["Hello Archon"]
    assert _translate_batch(orig, "de") == orig


def test_p1_4_dispatch_chokepoint_releases_budget_on_token_cap_failure(monkeypatch):
    from backend import dispatch_chokepoint as dc
    from backend import role_budget_engine as rbe
    from backend import trajectory_budget as tb

    released = []
    monkeypatch.setattr(rbe.budget_bank, "reserve", lambda **kw: {"allowed": True, "reservation_id": "res-leak-test"})
    monkeypatch.setattr(rbe.budget_bank, "release", lambda rid, reason="": released.append((rid, reason)))
    monkeypatch.setattr(tb, "reserve_hop", lambda *a, **kw: {"allowed": True})
    monkeypatch.setattr(tb, "reserve_tokens", lambda *a, **kw: {"allowed": False, "reason": "TOKEN_CAP_REACHED"})

    with pytest.raises(dc.DispatchBlockedError):
        asyncio.run(dc.reserve_guarded(agent_id="a1", task_id="t1", model="deepseek/deepseek-chat", estimated_input_tokens=100))

    assert released == [("res-leak-test", "token_cap_blocked")]


def test_p2_6_core_only_skips_optional_routers(monkeypatch):
    monkeypatch.setenv("ARCHON_CORE_ONLY", "1")
    from archon.routers.router_registry import OPTIONAL_ROUTER_MODULE_MAP, register_standard_routers

    fake_app = MagicMock()
    res = register_standard_routers(fake_app)
    for mod_path in OPTIONAL_ROUTER_MODULE_MAP:
        alias = f"_{mod_path.rsplit('.', 1)[-1]}_router"
        assert alias in res["skipped"], f"{alias} sollte bei ARCHON_CORE_ONLY=1 übersprungen werden"
        assert alias not in res["registered"]
