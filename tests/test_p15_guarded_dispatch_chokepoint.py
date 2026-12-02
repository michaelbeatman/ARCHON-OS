# -*- coding: utf-8 -*-
"""P15 — zentraler ``_guarded_dispatch``-Chokepoint (Welle E: 13-01/13-06/02-01/14-05).

Negativtests fahren zuerst den echten Pfad: eine Profil-ID ``hermes`` muss durch
``reserve_hop`` laufen, ein Bandit-Modellwechsel auf Cloud muss unter Zero-Egress
scheitern, und ein Stream-Abbruch muss reserviertes Budget im ``finally``
freigeben. Alle DB-Zugriffe laufen ausschliesslich auf ``tmp_path``.
"""
from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def budget_env(tmp_path, monkeypatch):
    """Trajectory-DB und BudgetBank zeigen auf tmp_path; Audit bleibt lokal still."""
    import backend.role_budget_engine as rbe
    import backend.trajectory_budget as tb

    traj_db = str(tmp_path / "trajectory.db")
    bank_db = str(tmp_path / "budget.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: traj_db)
    monkeypatch.setattr(tb, "_audit", lambda *a, **k: None)
    rbe.init_budget_tables(db_path=bank_db)
    monkeypatch.setattr(rbe.budget_bank, "db_path", bank_db)
    return {"trajectory": traj_db, "bank": bank_db}


def _hops(traj_db: str, trajectory_id: str) -> int:
    import backend.trajectory_budget as tb

    row = tb.get_trajectory(trajectory_id, db_path=traj_db) or {}
    return int(row.get("hops_used") or 0)


# ---------------------------------------------------------------------------
# 13-01 — Profil-ID "hermes" laeuft nachweislich durch reserve_hop
# ---------------------------------------------------------------------------
def test_hermes_profile_consumes_hop_and_blocks_on_depth_exceeded(budget_env, monkeypatch):
    import backend.dispatch_chokepoint as dc
    import backend.role_budget_engine as rbe
    import backend.trajectory_budget as tb

    monkeypatch.setattr(rbe.budget_bank, "reserve", lambda **kw: {
        "allowed": True, "reservation_id": f"res-{kw.get('agent_id')}",
    })
    ticket = "ticket-p15-hermes-depth"
    tid = tb.ensure_trajectory(root_ticket_id=ticket, max_hops=1, db_path=budget_env["trajectory"])
    tid = tid["trajectory_id"]

    first = asyncio.run(
        dc.reserve_guarded(agent_id="hermes", task_id=ticket, model="hermes-gateway")
    )
    assert first.hop_counted is True
    assert _hops(budget_env["trajectory"], tid) == 1

    with pytest.raises(dc.DispatchBlockedError) as blocked:
        asyncio.run(dc.reserve_guarded(agent_id="hermes", task_id=ticket, model="hermes-gateway"))
    assert blocked.value.error_code == "DEPTH_EXCEEDED"
    assert blocked.value.detail["hops_used"] == 1


def test_hermes_profile_cycle_is_detected_before_any_provider_call(budget_env, monkeypatch):
    import backend.dispatch_chokepoint as dc
    import backend.role_budget_engine as rbe

    monkeypatch.setattr(rbe.budget_bank, "reserve", lambda **kw: {
        "allowed": True, "reservation_id": f"res-{kw.get('agent_id')}",
    })
    ticket = "ticket-p15-hermes-cycle"
    # allow_repeat=False: ein erneuter Besuch ist ein ECHTER Delegationszyklus.
    asyncio.run(dc.reserve_guarded(
        agent_id="hermes", task_id=ticket, reason="agent_switch", allow_repeat=False
    ))
    asyncio.run(dc.reserve_guarded(
        agent_id="reviewer", task_id=ticket, reason="agent_switch", allow_repeat=False
    ))
    with pytest.raises(dc.DispatchBlockedError) as blocked:
        asyncio.run(
            dc.reserve_guarded(
                agent_id="hermes", task_id=ticket, reason="agent_switch", allow_repeat=False
            )
        )
    assert blocked.value.error_code == "CYCLE_DETECTED"


def test_container_branch_for_hermes_goes_through_guarded_dispatch(monkeypatch):
    import core_dispatcher

    seen = {}

    async def _fake_guarded(execute, **kwargs):
        seen.update(kwargs)
        return await execute(None)

    async def _fake_container(agent_name, prompt, timeout):
        return {"status": "success", "content": "hermes-ok", "provider": "hermes"}

    monkeypatch.setattr(core_dispatcher, "_guarded_dispatch", _fake_guarded)
    monkeypatch.setattr(core_dispatcher, "dispatch_to_hermes", _fake_container)
    monkeypatch.setattr(core_dispatcher, "_with_prompt_info", lambda res, *a, **k: res)

    res = asyncio.run(
        core_dispatcher.dispatch_to_external_agent(
            agent_id="hermes", agent_name="Hermes", prompt="ping", task_id="ticket-p15-branch",
        )
    )
    assert res["status"] == "success"
    assert seen["agent_id"] == "hermes"
    assert seen["task_id"] == "ticket-p15-branch"
    assert seen["reason"] == "llm_call:hermes"


# ---------------------------------------------------------------------------
# 02-01 — Bandit-Modellwechsel auf Cloud wird unter Zero-Egress blockiert
# ---------------------------------------------------------------------------
def _zero_egress_cfg():
    from backend import privacy_router as pr

    cfg = dict(pr.DEFAULT_PRIVACY_CONFIG)
    cfg["zero_egress_strict"] = True
    cfg["sensitive_local_routing"] = False
    return cfg


def test_bandit_model_switch_to_cloud_is_blocked_in_zero_egress(tmp_path, monkeypatch):
    import backend.llm_egress_guard as eg
    from backend import privacy_router as pr
    from backend.audit_log import ChainedAuditLog
    from backend.dispatch_chokepoint import EgressDecision, recheck_after_model_change

    # HMAC-Pflicht: es gibt keinen Abschalter, also signiert der Test mit eigenem Key.
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "p15-test-key")
    cfg = _zero_egress_cfg()
    alog = ChainedAuditLog(db_path=str(tmp_path / "p15_audit.db"))
    monkeypatch.setattr(eg, "chained_audit_log", alog)
    monkeypatch.setattr(eg, "get_privacy_config", lambda: cfg)
    monkeypatch.setattr(pr, "get_privacy_config", lambda: cfg)
    # Der Privacy-Router soll den Payload NICHT umrouten: dieser Test prueft den
    # Re-Check des Chokepoints, nicht die Offline-Erkennung des lokalen Modells.
    # Der Guard importiert die Funktion direkt -> beide Referenzen patchen.
    monkeypatch.setattr(pr, "route_sensitive_payload", lambda **kwargs: {"routed": False})
    monkeypatch.setattr(eg, "route_sensitive_payload", lambda **kwargs: {"routed": False})

    prev = EgressDecision(allowed=True, provider="local", model="llama3.2")
    switched = recheck_after_model_change(
        previous=prev,
        candidate_provider="openrouter",
        candidate_model="openai/gpt-4o",
        agent_id="hermes",
    )
    assert switched.model == "llama3.2", "Cloud-Ziel darf das lokale Modell nicht ersetzen"
    assert switched.allowed is True, "das vorher gepruefte Ziel bleibt benutzbar"
    # 02-01: das Gate lehnt den Wechsel selbst ab (Zero-Egress-Default-Deny) — der
    # Block-Beweis wird aus dem Gate uebernommen, nie still ignoriert.
    assert switched.error_code, "ein abgelehnter Modellwechsel braucht einen Fehlercode"
    assert switched.audit_event, "der abgelehnte Wechsel muß als Beweis in der Kette landen"
    assert alog.verify_integrity()["valid"] is True
    assert any(
        d["action"] == "llm_dispatch_blocked_egress_policy"
        for d in alog.list_llm_dispatches()
    )


def test_bandit_recheck_rejects_model_outside_local_allowlist_under_zero_egress():
    """02-01: ein "lokal" deklariertes, aber nicht gelistetes Modell ist Cloud."""
    from backend.dispatch_chokepoint import (
        EgressDecision,
        is_locally_allowed_model,
        recheck_after_model_change,
    )

    assert is_locally_allowed_model("llama3.2") is True
    assert is_locally_allowed_model("openai/gpt-4o") is False
    switched = recheck_after_model_change(
        previous=EgressDecision(allowed=True, provider="local", model="llama3.2"),
        candidate_provider="local",
        candidate_model="mistral-mystery",
        gate=lambda **kwargs: {"zero_egress_active": True, "provider": "local"},
    )
    assert switched.model == "llama3.2"
    assert switched.error_code == "ZERO_EGRESS_MODEL_SWITCH_BLOCKED"


def test_bandit_recheck_keeps_local_model_when_gate_rejects(monkeypatch):
    import core_dispatcher
    from backend.llm_egress_guard import ZeroEgressBlockedError

    def _reject(**kwargs):
        raise ZeroEgressBlockedError(
            "Zero-Egress blockt Cloud-Ziel", error_code="ZERO_EGRESS_CLOUD_ENDPOINT_BLOCKED"
        )

    import backend.dispatch_chokepoint as dc

    monkeypatch.setattr(dc, "_default_gate", lambda: _reject)
    model, marker = core_dispatcher._recheck_bandit_model(
        "hermes", "auto/bandit", {"selected_model": "openai/gpt-4o", "provider": "openrouter"}
    )
    assert model == "auto/bandit"
    assert marker == "reverted"


def test_bandit_recheck_accepts_locally_allowed_model(monkeypatch):
    import core_dispatcher
    from backend import privacy_router as pr

    cfg = dict(pr.DEFAULT_PRIVACY_CONFIG)
    cfg["zero_egress_strict"] = False
    monkeypatch.setattr(pr, "get_privacy_config", lambda: cfg)
    monkeypatch.setattr(pr, "check_local_llm_status", lambda **_kw: {"available": True, "models": ["qwen2.5"]})

    model, marker = core_dispatcher._recheck_bandit_model(
        "hermes", "auto/bandit", {"selected_model": "qwen2.5", "provider": "local"}
    )
    assert model == "qwen2.5"
    assert marker == "egress_ok"


# ---------------------------------------------------------------------------
# 13-06 — Stream-/Dispatch-Reservierung aus max_tokens, Abbruch gibt Budget frei
# ---------------------------------------------------------------------------
def test_reservation_budget_is_derived_from_max_tokens_not_hardcoded():
    from backend.dispatch_chokepoint import MAX_RESERVATION_TOKENS, reservation_token_budget

    assert reservation_token_budget(512) == 512
    assert reservation_token_budget(0) == 1024, "ohne max_tokens gilt der Floor, nicht 4096"
    assert reservation_token_budget(10**9) == MAX_RESERVATION_TOKENS


def test_cancelled_dispatch_releases_reserved_budget_in_finally(budget_env, monkeypatch):
    import backend.dispatch_chokepoint as dc
    import backend.role_budget_engine as rbe

    released = []

    def _reserve(**kwargs):
        return {"allowed": True, "reservation_id": "bank-res-1"}

    def _release(reservation_id, reason=""):
        released.append((reservation_id, reason))
        return {"status": "released"}

    def _settle(reservation_id, actual_tokens=0, cost_eur=None, **kwargs):
        raise AssertionError("ein abgebrochener Dispatch darf NIE gesettled werden")

    monkeypatch.setattr(rbe.budget_bank, "reserve", _reserve)
    monkeypatch.setattr(rbe.budget_bank, "release", _release)
    monkeypatch.setattr(rbe.budget_bank, "settle", _settle)

    async def _execute(_reservation):
        raise asyncio.CancelledError("stream abgebrochen")

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(
            dc.guarded_dispatch(
                _execute, agent_id="hermes", task_id="ticket-p15-cancel", max_tokens=2048,
            )
        )
    assert released == [("bank-res-1", "dispatch_failed")]

    import backend.trajectory_budget as tb

    with tb._connect(budget_env["trajectory"]) as conn:
        pending = conn.execute(
            "SELECT COUNT(*) AS c FROM trajectory_token_reservations WHERE status = 'pending'"
        ).fetchone()["c"]
    assert pending == 0, "Stream-Abbruch darf keine Token-Reservierung offen lassen"


def test_successful_dispatch_settles_actual_tokens(budget_env, monkeypatch):
    import backend.dispatch_chokepoint as dc
    import backend.role_budget_engine as rbe

    settled = []
    monkeypatch.setattr(rbe.budget_bank, "reserve", lambda **kw: {
        "allowed": True, "reservation_id": "bank-res-2",
    })
    monkeypatch.setattr(
        rbe.budget_bank, "settle",
        lambda rid, actual_tokens=0, cost_eur=None, **kw: settled.append((rid, actual_tokens)),
    )

    async def _execute(_reservation):
        return {"status": "success", "content": "ok", "input_tokens": 12, "output_tokens": 30}

    res = asyncio.run(
        dc.guarded_dispatch(
            _execute, agent_id="hermes", task_id="ticket-p15-settle", max_tokens=1024,
        )
    )
    assert res["status"] == "success"
    assert settled == [("bank-res-2", 42)]


def test_dispatch_without_task_id_is_fail_closed(budget_env):
    import backend.dispatch_chokepoint as dc

    with pytest.raises(dc.DispatchBlockedError) as blocked:
        asyncio.run(dc.reserve_guarded(agent_id="hermes", task_id=""))
    assert blocked.value.error_code == "TRAJECTORY_CONTEXT_MISSING"
