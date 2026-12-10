# -*- coding: utf-8 -*-
# ruff: noqa: F811  (imported fixtures desk_env/client are re-used as parameters)
"""Trading Desk — D. cancel handling (SPEC §4b end, §5).

A cancelled desk run yields exactly one ``cancelled`` frame, no ``done`` frame,
no ticket, and exactly one archive entry.
"""
from __future__ import annotations

import asyncio
import inspect

import pytest
import test_trading_desk_support as td
from test_trading_desk_support import TICKER, USER_TEXT, client, desk_env  # noqa: F401  (fixtures)

# Shape of the circuit-breaker event in dispatch_boardroom_stream.py.
CANCELLED_FRAME = {
    "type": "cancelled", "round": 1, "reason": "circuit_breaker",
    "content": "Debatte durch Circuit-Breaker beendet (Endlosschleife erkannt).",
}


@pytest.fixture(autouse=True)
def _isolated(monkeypatch, tmp_path):
    return td.isolate(monkeypatch, tmp_path)


def _assert_single_terminal_cancel(desk_env, frames):
    assert [f["type"] for f in frames].count("cancelled") == 1, [f["type"] for f in frames]
    assert [f["type"] for f in frames].count("done") == 0
    assert frames[-1]["type"] == "cancelled"
    assert td.one(frames, "cancelled")["decision_status"] == "cancelled"
    for frame in frames:
        assert td.key_paths(frame, "desk_ticket") == [], frame

    history = desk_env.read_history()
    assert isinstance(history, list) and len(history) == 1, history
    entry = history[0]
    assert entry["decision_status"] == "cancelled"
    assert entry["desk_preset"] == "trading_desk"
    assert entry["desk"]["ticker"] == TICKER
    assert entry["desk"]["paper_only"] is True
    assert len(entry["slots"]) == 5
    assert td.key_paths(entry, "desk_ticket") == [], entry.keys()


def test_dispatcher_cancelled_frame_yields_one_cancel_and_one_entry(desk_env, monkeypatch):
    """SPEC: a cancelled run yields the normal ``cancelled`` frame and no ticket."""
    td.install_stream(monkeypatch, desk_env, tail=[CANCELLED_FRAME])
    frames = td.run_stream(td.request(USER_TEXT, desk=td.desk()))

    _assert_single_terminal_cancel(desk_env, frames)
    assert [f["type"] for f in frames] == (
        ["start", "chairman_init", "round_start"] + ["agent_response"] * 5
        + ["round_start", "cancelled"]
    )
    assert td.audit_actions(desk_env).count("decision_saved") == 1


def test_global_kill_switch_stops_a_running_desk_debate(desk_env, monkeypatch, admin_rbac_bypass):
    """/api/boardroom/cancel (global kill switch, no desk logic) ends a desk run."""
    import archon.routers.boardroom as br

    presses = []

    async def _press_mid_run():
        presses.append(await br.api_cancel_boardroom(td.fake_request()))

    td.install_stream(monkeypatch, desk_env, after_start=_press_mid_run)
    frames = td.run_stream(td.request(USER_TEXT, desk=td.desk()))

    assert presses == [{"status": "success", "cancelled": True}]
    _assert_single_terminal_cancel(desk_env, frames)

    # The root scope is reset: a second press reports "not_running" and a new
    # debate is not blocked by the cancelled token of the old one.
    assert asyncio.run(br.api_cancel_boardroom(td.fake_request())) == {
        "status": "not_running", "cancelled": False,
    }
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()))
    again = td.run_stream(td.request(USER_TEXT, desk=td.desk()))
    assert [f["type"] for f in again].count("cancelled") == 0
    # The fresh run completes normally: final verdict on the frame, approved in the archive.
    assert td.one(again, "done")["consensus_verdict"] == "CONSENSUS_REACHED"
    latest = desk_env.read_history()[0]
    assert latest["decision_status"] == "approved"
    assert latest["desk_preset"] == "trading_desk"


def test_cancelled_error_after_kill_archives_exactly_once(desk_env, monkeypatch, admin_rbac_bypass):
    """Producer raises CancelledError after a kill ⇒ still exactly one archive entry."""
    import archon.routers.boardroom as br

    presses = []

    async def _press_then_raise():
        presses.append(await br.api_cancel_boardroom(td.fake_request()))
        raise asyncio.CancelledError()

    td.install_stream(monkeypatch, desk_env, after_start=_press_then_raise)
    frames = td.run_stream(td.request(USER_TEXT, desk=td.desk()))

    assert presses == [{"status": "success", "cancelled": True}]
    _assert_single_terminal_cancel(desk_env, frames)
    assert td.audit_actions(desk_env).count("decision_saved") == 1


def test_cancelled_desk_run_on_the_run_path_has_no_ticket(desk_env, monkeypatch):
    """SPEC §5: desk keys on the cancelled-archive path — cancelled: no ticket."""
    import archon.routers.boardroom as br

    td.install_run(monkeypatch, desk_env, cancelled=True)
    res = asyncio.run(br.api_run_boardroom(
        td.request(USER_TEXT, desk=td.desk()), td.fake_request(),
    ))

    assert res["decision_status"] == "cancelled"
    assert td.key_paths(res, "desk_ticket") == [], res.keys()

    history = desk_env.read_history()
    assert isinstance(history, list) and len(history) == 1, history
    entry = history[0]
    assert entry["decision_status"] == "cancelled"
    assert entry["desk_preset"] == "trading_desk"
    assert entry["desk"]["ticker"] == TICKER
    assert td.key_paths(entry, "desk_ticket") == [], entry.keys()
    assert res["history_id"] == entry["id"]
    assert desk_env.workflow_events == []


def test_cancel_route_is_unchanged_global_kill_switch_without_body(client):
    import archon.routers.boardroom as br
    from backend import cancellation

    # Stale root tokens of earlier tests must not turn this into a "success".
    cancellation.reset_scope("boardroom")

    assert list(inspect.signature(br.api_cancel_boardroom).parameters) == ["request"]

    res = client.post("/api/boardroom/cancel")  # no body at all

    assert res.status_code == 200
    assert res.json() == {"status": "not_running", "cancelled": False}
