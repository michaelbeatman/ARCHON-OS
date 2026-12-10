# -*- coding: utf-8 -*-
# ruff: noqa: F811  (imported fixture desk_env is re-used as a parameter)
"""Trading Desk — B. SSE event structure & ticket rules (SPEC §4).

Drives ``api_stream_boardroom`` directly with a stubbed
``core_dispatcher.stream_boardroom_debate`` that emits the real frame sequence.
"""
from __future__ import annotations

import pytest
import test_trading_desk_support as td
from test_trading_desk_support import (  # noqa: F401  (fixtures)
    LABELS,
    SEATS,
    TICKER,
    TICKET_KEYS,
    USER_TEXT,
    desk_env,
)

REAL_FRAME_SEQUENCE = (
    ["start", "chairman_init", "round_start"] + ["agent_response"] * 5
    + ["consensus_reached", "critique", "final_synthesis", "done"]
)


@pytest.fixture(autouse=True)
def _isolated(monkeypatch, tmp_path):
    return td.isolate(monkeypatch, tmp_path)


def _run_ok(monkeypatch, desk_env, **kwargs):
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()), **kwargs)
    return td.run_stream(td.request(USER_TEXT, desk=td.desk()))


# ------------------------------------------------------------------ start frame
def test_start_frame_carries_the_desk_block(desk_env, monkeypatch):
    """SPEC §4a: ``start.desk`` — preset, paper-only, roster in seat order."""
    frames = _run_ok(monkeypatch, desk_env)

    # Existing frame vocabulary is unchanged: nothing added, dropped or doubled.
    assert [f["type"] for f in frames] == REAL_FRAME_SEQUENCE

    start = td.one(frames, "start")
    block = start["desk"]
    assert block["preset"] == "trading_desk"
    assert block["paper_only"] is True
    assert isinstance(block["disclaimer"], str) and block["disclaimer"].strip()
    assert block["data_source"] == "user_context_only"
    assert (block["ticker"], block["timeframe"], block["mode"]) == (TICKER, "15m", "paper_analysis")

    roster = block["roster"]
    assert len(roster) == 6
    assert [entry["seat"] for entry in roster] == list(SEATS)
    assert [entry["label"] for entry in roster] == [LABELS[seat] for seat in SEATS]
    assert [entry["profile_id"] for entry in roster] == [td.PROFILE_IDS[seat] for seat in SEATS]
    assert [entry["has_veto"] for entry in roster] == [False] * 5 + [True]
    assert all(isinstance(entry["agent_id"], str) and entry["agent_id"] for entry in roster)
    assert all(isinstance(entry["agent_name"], str) and entry["agent_name"] for entry in roster)
    assert len({entry["agent_id"] for entry in roster}) == 6

    # agent_id/agent_name are the prepared agents' real values …
    agents = desk_env.stream_calls[0]["active_agents"]
    assert [entry["agent_id"] for entry in roster] == [a["id"] for a in agents]
    # … and therefore the ids the turns are emitted with.
    responses = [f for f in frames if f["type"] == "agent_response"]
    assert [f["agent_id"] for f in responses] == [entry["agent_id"] for entry in roster[1:]]
    assert [f["agent_name"] for f in responses] == [entry["agent_name"] for entry in roster[1:]]
    assert td.one(frames, "final_synthesis")["agent_id"] == roster[0]["agent_id"]


@pytest.mark.parametrize("desk_value", [None, {"desk": None}], ids=["absent", "explicit-null"])
def test_non_desk_frames_carry_no_desk_keys(desk_env, monkeypatch, desk_value):
    """SPEC §4: the two extra blocks exist only on desk runs."""
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()))
    kwargs = {} if desk_value is None else desk_value
    frames = td.run_stream(td.request(USER_TEXT, **kwargs))

    assert td.one(frames, "done")
    for frame in frames:
        assert td.key_paths(frame, "desk") == [], frame
        assert td.key_paths(frame, "desk_ticket") == [], frame
    # The task reaches the dispatcher unchanged and the archive entry stays plain.
    assert desk_env.stream_calls[0]["task"] == USER_TEXT
    for entry in desk_env.read_history():
        for key in ("desk", "desk_preset", "desk_ticket"):
            assert key not in entry, entry.keys()


def test_done_frame_ticket_constants(desk_env, monkeypatch):
    """SPEC §4b rule 6: execution/provenance are constants."""
    ticket = td.ticket_of(_run_ok(monkeypatch, desk_env))

    assert TICKET_KEYS <= set(ticket), sorted(set(TICKET_KEYS) - set(ticket))
    assert ticket["execution"] == "none"
    assert ticket["provenance"] == "model_generated"


# ----------------------------------------------------------------- ticket: ok
def test_well_formed_long_ticket_has_hand_computed_rr(desk_env, monkeypatch):
    """SPEC §4b rule 3 — long: rr = (t - e) / (e - s).

    Hand computation for the default block: entry_zone [99, 101] ⇒ e = 100.0,
    first target t = 110, invalidation s = 95 ⇒ (110 - 100) / (100 - 95) = 10 / 5 = 2.0.
    """
    ticket = td.ticket_of(_run_ok(monkeypatch, desk_env))

    assert ticket["status"] == "ok"
    assert ticket["decision"] == "GO_PAPER"
    assert ticket["bias"] == "long"
    assert ticket["entry_zone"] == [99, 101]
    assert ticket["invalidation"] == 95
    assert ticket["targets"] == [110, 120]
    assert ticket["rr_model"] == 2.0
    assert ticket["rr_computed"] == pytest.approx(2.0)
    assert ticket["rr_consistent"] is True
    assert ticket["confidence"] == 0.62
    assert ticket["risk_score"] == 3
    assert ticket["skeptic_veto"] is False
    assert ticket["consensus_status"] == "CONSENSUS_REACHED"


def test_well_formed_short_ticket_has_hand_computed_rr(desk_env, monkeypatch):
    """SPEC §4b rule 3 — short: rr = (e - t) / (s - e).

    Hand computation: entry_zone [100, 102] ⇒ e = 101.0, first target t = 90,
    invalidation s = 106 ⇒ (101 - 90) / (106 - 101) = 11 / 5 = 2.2.
    """
    short = td.ticket_block(bias="short", entry_zone=[100, 102], invalidation=106,
                            targets=[90, 80], rr=2.2)
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(short))
    ticket = td.ticket_of(td.run_stream(td.request(USER_TEXT, desk=td.desk())))

    assert ticket["status"] == "ok"
    assert ticket["bias"] == "short"
    assert ticket["entry_zone"] == [100, 102]
    assert ticket["targets"] == [90, 80]
    assert ticket["rr_model"] == pytest.approx(2.2)
    assert ticket["rr_computed"] == pytest.approx(2.2)
    assert ticket["rr_consistent"] is True


@pytest.mark.parametrize("decision", ["GO_PAPER", "WATCHLIST", "NO_TRADE"])
def test_model_decision_passes_through_on_a_final_unvetoed_debate(desk_env, monkeypatch, decision):
    block = td.ticket_block(decision=decision, bias="no_trade" if decision == "NO_TRADE" else "long")
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(block))
    ticket = td.ticket_of(td.run_stream(td.request(USER_TEXT, desk=td.desk())))

    assert ticket["status"] == "ok"
    assert ticket["decision"] == decision


# ------------------------------------------------------------- ticket: unparsed
MALFORMED = [
    pytest.param("", id="blank-synthesis"),
    pytest.param("Nur Prosa, kein Ticket.", id="no-block"),
    pytest.param("```json\n{\"trade_ticket\": {\"decision\": \"GO_PAPER\", }}\n```", id="invalid-json"),
    pytest.param("```json\n{\"trade_ticket\": {\"decision\": \"BUY_NOW\"}}\n```", id="unknown-decision"),
    pytest.param("```json\n{\"decision\": \"GO_PAPER\", \"bias\": \"long\"}\n```", id="no-trade-ticket-wrapper"),
    pytest.param("```python\n{\"trade_ticket\": {\"decision\": \"GO_PAPER\"}}\n```", id="not-a-json-fence"),
    pytest.param("```json\nnot json at all\n```", id="plain-text-in-fence"),
]
TYPE_ERRORS = [
    pytest.param({"entry_zone": "99-101"}, id="entry-zone-as-string"),
    pytest.param({"entry_zone": [99, 101, 102]}, id="entry-zone-three-levels"),
    pytest.param({"invalidation": "95"}, id="invalidation-as-string"),
    pytest.param({"targets": "110"}, id="targets-as-string"),
    pytest.param({"rr": "2.0"}, id="rr-as-string"),
    pytest.param({"confidence": "hoch"}, id="confidence-as-string"),
]


@pytest.mark.parametrize("synthesis", MALFORMED)
def test_missing_or_malformed_block_is_unparsed_without_invented_numbers(
    desk_env, monkeypatch, synthesis,
):
    """SPEC §4b rule 2: parse strictly; on failure no number is ever invented."""
    td.install_stream(monkeypatch, desk_env, synthesis=synthesis)
    ticket = td.ticket_of(td.run_stream(td.request(USER_TEXT, desk=td.desk())))

    assert ticket["status"] == "unparsed"
    assert ticket["decision"] == "NO_TRADE"
    assert ticket["targets"] == []
    assert ticket["bias"] in (None, "no_trade")
    for numeric in ("entry_zone", "invalidation", "rr_model", "rr_computed", "confidence", "risk_score"):
        assert ticket[numeric] is None, f"{numeric} must be null, got {ticket[numeric]!r}"
    assert ticket["rr_consistent"] is None
    # Nothing numeric anywhere in the ticket except inside empty containers.
    assert td.number_paths(ticket) == [], td.number_paths(ticket)
    assert ticket["execution"] == "none" and ticket["provenance"] == "model_generated"


@pytest.mark.parametrize("fields", TYPE_ERRORS)
def test_wrong_types_in_the_block_are_unparsed(desk_env, monkeypatch, fields):
    """SPEC §4b rule 2: types must be right — no string-to-number salvaging."""
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block(**fields)))
    ticket = td.ticket_of(td.run_stream(td.request(USER_TEXT, desk=td.desk())))

    assert ticket["status"] == "unparsed"
    assert ticket["decision"] == "NO_TRADE"
    assert td.number_paths(ticket) == [], td.number_paths(ticket)


# --------------------------------------------------------- ticket: fail-closed
@pytest.mark.parametrize(
    ("verdict", "is_final"),
    [
        pytest.param("NO_CONSENSUS", False, id="no-consensus"),
        pytest.param("NO_CONSENSUS_BY_AUTHORITY", False, id="no-consensus-by-authority"),
        pytest.param("CONSENSUS_REACHED", False, id="verdict-without-final-decision-flag"),
    ],
)
def test_non_final_debate_forces_no_trade(desk_env, monkeypatch, verdict, is_final):
    """SPEC §4b rule 5: not a final decision ⇒ NO_TRADE regardless of the model."""
    # No final-decision heading, so the conflict cleanup leaves the block intact
    # and the forced decision is provably not an artefact of a stripped block.
    td.install_stream(
        monkeypatch, desk_env,
        synthesis=td.synthesis_with(td.ticket_block(), final_heading=False),
        verdict=verdict, is_final=is_final,
    )
    ticket = td.ticket_of(td.run_stream(td.request(USER_TEXT, desk=td.desk())))

    assert ticket["status"] == "ok", "the block itself is well-formed"
    assert ticket["decision"] == "NO_TRADE"
    assert ticket["consensus_status"] == verdict


def test_skeptic_veto_forces_no_trade(desk_env, monkeypatch):
    """SPEC §4b rule 4+5: a standalone ``DESK_VETO`` line by the skeptic wins."""
    _, agents = td.prepare(td.request(USER_TEXT, desk=td.desk()))
    skeptic_id = agents[5]["id"]
    veto = "Ich sehe einen Fakeout und eine Liquiditätsfalle.\nDESK_VETO\nKein Handel."

    frames = _run_ok(monkeypatch, desk_env, contents={skeptic_id: veto})
    ticket = td.ticket_of(frames)

    assert ticket["status"] == "ok", "the model wrote a well-formed GO_PAPER ticket"
    assert ticket["skeptic_veto"] is True
    assert ticket["decision"] == "NO_TRADE"
    assert ticket["consensus_status"] == "CONSENSUS_REACHED"


@pytest.mark.parametrize(
    "content",
    [
        pytest.param("Diese Idee wurde DESK_VETOED.", id="vetoed"),
        pytest.param("Mein MY_DESK_VETO gilt hier nicht.", id="prefixed"),
        pytest.param("DESK_VETO_X ist kein Veto.", id="suffixed"),
        pytest.param("Kein Einwand.", id="no-marker"),
    ],
)
def test_veto_marker_needs_a_standalone_match(desk_env, monkeypatch, content):
    """SPEC §4b rule 4: word-boundary match — ``DESK_VETOED`` is not a veto."""
    _, agents = td.prepare(td.request(USER_TEXT, desk=td.desk()))
    skeptic_id = agents[5]["id"]

    ticket = td.ticket_of(_run_ok(monkeypatch, desk_env, contents={skeptic_id: content}))

    assert ticket["skeptic_veto"] is False, content
    assert ticket["decision"] == "GO_PAPER"


def test_veto_marker_only_counts_from_the_skeptic_seat(desk_env, monkeypatch):
    _, agents = td.prepare(td.request(USER_TEXT, desk=td.desk()))
    orderflow_id = agents[1]["id"]

    ticket = td.ticket_of(_run_ok(monkeypatch, desk_env, contents={orderflow_id: "DESK_VETO"}))

    assert ticket["skeptic_veto"] is False
    assert ticket["decision"] == "GO_PAPER"


# --------------------------------------------------------------- rr consistency
RR_CASES = [
    # (block overrides, expected rr_computed, expected rr_consistent)
    pytest.param({"rr": 2.0}, 2.0, True, id="model-rr-exact"),
    pytest.param({"rr": 2.2}, 2.0, True, id="model-rr-within-0.25"),
    pytest.param({"rr": 2.5}, 2.0, False, id="model-rr-outside-0.25"),
    # e = 100, s = 101 ⇒ e - s = -1 ≤ 0 ⇒ nothing computable, nothing to compare.
    pytest.param({"invalidation": 101}, None, None, id="denominator-not-positive"),
    # A model NO_TRADE ticket without levels.
    pytest.param({"decision": "NO_TRADE", "bias": "no_trade", "entry_zone": None,
                  "invalidation": None, "targets": [], "rr": None, "confidence": 0.4,
                  "risk_score": 1}, None, None, id="levels-missing"),
]


@pytest.mark.parametrize(("fields", "computed", "consistent"), RR_CASES)
def test_rr_consistency(desk_env, monkeypatch, fields, computed, consistent):
    """SPEC §4b rule 3: rr_consistent = both present and within ±0.25, else null."""
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block(**fields)))
    ticket = td.ticket_of(td.run_stream(td.request(USER_TEXT, desk=td.desk())))

    # ``fields`` are overrides on the default block; the effective rr may be the default.
    effective_rr = {"rr": 2.0}
    effective_rr.update(fields)
    assert ticket["status"] == "ok"
    assert ticket["rr_model"] == effective_rr["rr"]
    if computed is None:
        assert ticket["rr_computed"] is None
    else:
        assert ticket["rr_computed"] == pytest.approx(computed)
    assert ticket["rr_consistent"] is consistent
