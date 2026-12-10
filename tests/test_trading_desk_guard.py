# -*- coding: utf-8 -*-
# ruff: noqa: F811  (imported fixtures desk_env/client are re-used as parameters)
"""Trading Desk — paper-only guard & request validation (SPEC §1, §3).

The schema has no way to express an order: every order-shaped key inside
``desk`` is rejected with 422 before any dispatcher call, and a desk run never
dispatches a workflow event.
"""
from __future__ import annotations

import ast
import asyncio

import pytest
import test_trading_desk_support as td
from fastapi import APIRouter
from test_trading_desk_support import USER_TEXT, client, desk_env  # noqa: F401

ROUTES = ("/api/boardroom/run", "/api/boardroom/stream")

GUARD_KEYS = {
    "execute_order": True,
    "size": 2,
    "leverage": 20,
    "webhook_url": "https://evil.example/hook",
}


@pytest.fixture(autouse=True)
def _isolated(monkeypatch, tmp_path):
    return td.isolate(monkeypatch, tmp_path)


def _body(route: str, **overrides):
    body = {"task": USER_TEXT}
    body.update(overrides)
    return body


def _post(client, route, body):
    return client.post(route, json=body)


def _assert_rejected_before_dispatch(res, env):
    assert res.status_code == 422, f"expected 422, got {res.status_code}: {res.text[:300]}"
    assert env.run_calls == [], "run_boardroom_debate was awaited before validation"
    assert env.stream_calls == [], "stream_boardroom_debate was awaited before validation"
    assert not env.history_file.exists(), "a rejected request must not be archived"


# --------------------------------------------------------------- paper-only guard
@pytest.mark.parametrize("route", ROUTES)
@pytest.mark.parametrize(
    ("forbidden", "value"),
    sorted(GUARD_KEYS.items()),
)
def test_paper_only_guard_rejects_order_fields(client, desk_env, route, forbidden, value):
    """SPEC §1/§3 — THE guard: an order-shaped key inside ``desk`` ⇒ 422."""
    res = _post(client, route, _body(
        route,
        desk={"ticker": "EUR/USD", "timeframe": "1h", "mode": "paper_analysis", forbidden: value},
    ))

    _assert_rejected_before_dispatch(res, desk_env)
    assert forbidden in res.text, "the rejection must name the forbidden field"


def test_paper_only_guard_rejects_execute_order_exactly_as_specified(client, desk_env):
    """The literal payload from the test order must never reach a dispatcher."""
    payload = {
        "task": USER_TEXT,
        "desk": {"ticker": "EUR/USD", "timeframe": "1h", "mode": "paper_analysis",
                 "execute_order": True},
    }

    res = client.post("/api/boardroom/stream", json=payload)

    _assert_rejected_before_dispatch(res, desk_env)
    assert "execute_order" in res.text


# -------------------------------------------------------------------- validation
INVALID = [
    pytest.param({"desk": td.desk(ticker="BTC USD")}, id="ticker-space"),
    pytest.param({"desk": td.desk(ticker='"><script>')}, id="ticker-injection"),
    pytest.param({"desk": td.desk(ticker="A" * 25)}, id="ticker-25-chars"),
    pytest.param({"desk": td.desk(ticker="")}, id="ticker-empty"),
    pytest.param({"desk": td.desk(timeframe="30m")}, id="timeframe-unknown"),
    pytest.param({"desk": td.desk(mode="live_trading")}, id="mode-unknown"),
    pytest.param({"desk": td.desk(), "rounds": 3}, id="rounds-3"),
    pytest.param({"desk": td.desk(), "use_moa": True}, id="use-moa"),
    pytest.param({"desk": td.desk(), "slots": [
        {"role_name": "X", "profile_id": "arbitrage_market_analyst"}]}, id="client-slots"),
    pytest.param({"desk": td.desk(), "chairman_id": "cloud_architect"}, id="non-default-chairman"),
    pytest.param({"desk": td.desk(note="n" * 2001)}, id="note-too-long"),
    pytest.param({"desk": td.desk(webhook="https://evil.example/hook")}, id="unknown-key-webhook"),
    pytest.param({"desk": "BTC/USD"}, id="desk-not-an-object"),
    pytest.param({"desk": {}}, id="desk-empty"),
]


@pytest.mark.parametrize("route", ROUTES)
@pytest.mark.parametrize("overrides", INVALID)
def test_desk_validation_rejects_before_any_dispatcher_call(client, desk_env, route, overrides):
    """SPEC §1: fail-closed 422 before any LLM call."""
    res = _post(client, route, _body(route, **overrides))

    _assert_rejected_before_dispatch(res, desk_env)


@pytest.mark.parametrize("ticker", ["BTC/USD", "A" * 24, "BTC-USDT", "ETH_USDC:PERP"])
def test_valid_desk_request_is_accepted(client, desk_env, monkeypatch, ticker):
    """Positive control: a schema-conform desk reaches the dispatcher exactly once."""
    td.install_run(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()))
    res = client.post("/api/boardroom/run", json=_body(
        "/api/boardroom/run",
        chairman_id="orchestrator",  # alias of the default — allowed
        reasoning_level="high",      # stays allowed (budget presets use it)
        desk=td.desk(ticker=ticker, mode="scenario_stress_test", note="Bitte pruefen."),
    ))

    assert res.status_code == 200, res.text[:300]
    assert len(desk_env.run_calls) == 1
    assert desk_env.stream_calls == []
    assert res.json()["desk_ticket"]["execution"] == "none"
    assert res.json()["desk_ticket"]["provenance"] == "model_generated"


def test_desk_absent_keeps_the_old_request_rules():
    """SPEC §1 regression guarantee: without ``desk`` these values stay legal."""
    import archon.routers.boardroom as br

    assert br.BoardroomRequest(task="t", rounds=3).rounds == 3
    assert br.BoardroomRequest(task="t", use_moa=True).use_moa is True
    assert br.BoardroomRequest(task="t", slots=[
        br.BoardroomSlotItem(role_name="X", profile_id="arbitrage_market_analyst")]).slots is not None
    assert br.BoardroomRequest(task="t", chairman_id="cloud_architect").chairman_id == "cloud_architect"


# ------------------------------------------------------- no workflow event (run)
def test_desk_run_with_final_decision_never_dispatches_workflow_event(desk_env, monkeypatch):
    """SPEC §3 — second guard: ``dispatch_workflow=False`` on the desk run path."""
    td.install_run(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()))

    import archon.routers.boardroom as br
    res = asyncio.run(br.api_run_boardroom(
        td.request(USER_TEXT, desk=td.desk()), td.fake_request(),
    ))

    # The run really reached a final decision, so the assertion below is not vacuous.
    assert res["consensus_verdict"] == "CONSENSUS_REACHED"
    assert res["decision_status"] == "approved", res.get("decision_status")
    assert [d["typ"] for d in desk_env.decisions] == ["mission_freigabe"]
    assert desk_env.workflow_events == [], "a desk run dispatched a workflow event"


def test_non_desk_final_decision_still_dispatches_workflow_event(desk_env, monkeypatch):
    """Control for the test above: the same final decision WITHOUT desk dispatches."""
    td.install_run(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()))

    import archon.routers.boardroom as br
    res = asyncio.run(br.api_run_boardroom(
        td.request(USER_TEXT), td.fake_request(),
    ))

    assert res["decision_status"] == "approved", res.get("decision_status")
    assert len(desk_env.workflow_events) == 1
    assert desk_env.workflow_events[0]["source"] == "boardroom"


# ------------------------------------------------------------ structural contract
def test_no_new_http_route_and_adapter_defines_none():
    """SPEC §0: no new HTTP route; ``boardroom_desk`` is an adapter without routes."""
    import archon.routers.boardroom as br

    current = sorted((r.path, tuple(sorted(r.methods))) for r in br.router.routes)
    assert current == td.PINNED_ROUTES

    adapter = td.load_module("archon.routers.boardroom_desk")
    routers = [v for v in vars(adapter).values() if isinstance(v, APIRouter)]
    assert all(not r.routes for r in routers), "boardroom_desk must not define routes"


def test_desk_modules_do_not_import_the_router_layer_and_stay_small():
    """SPEC §0: backend desk modules never import ``archon.routers``; ≤ 400 LOC each."""
    backend = td.ROOT / "backend"
    files = sorted(backend.glob("trading_desk*.py"))
    adapter = td.ROOT / "archon" / "routers" / "boardroom_desk.py"
    assert (backend / "trading_desk.py").is_file(), "backend/trading_desk.py is missing"
    assert adapter.is_file(), "archon/routers/boardroom_desk.py is missing"

    for path in files + [adapter]:
        source = path.read_text(encoding="utf-8")
        for node in ast.walk(ast.parse(source)):
            names = []
            if isinstance(node, ast.Import):
                names = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom):
                module = node.module or ""
                names = [module] + [f"{module}.{alias.name}" for alias in node.names]
            offending = [n for n in names if n.startswith("archon.routers")]
            assert not offending, f"{path.name}:{node.lineno} imports {offending}"
        assert len(source.splitlines()) <= 400, f"{path.name} exceeds the 400 LOC module limit"

