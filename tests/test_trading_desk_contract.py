# -*- coding: utf-8 -*-
"""Trading Desk — A. preset & request contract (SPEC §1, §2, §3).

``_prepare_boardroom_agents`` with and without ``desk``, the fixed roster, the
composed PAPER-ONLY task and the default profiles against the real roles.json.
"""
from __future__ import annotations

import json

import pytest
from fastapi import HTTPException

import test_trading_desk_support as td
from test_trading_desk_support import (  # noqa: F401  (fixtures)
    LABELS, PROFILE_IDS, SEATS, TICKER, USER_TEXT, desk_env,
)


@pytest.fixture(autouse=True)
def _isolated(monkeypatch, tmp_path):
    return td.isolate(monkeypatch, tmp_path)


# A keyword every formulation of the seat mandate (German or English) must carry.
MANDATE_HINTS = {
    "lead": ("synthes", "konsens", "consensus", "no-go", "watchlist"),
    "orderflow": ("liquidit", "liquidity", "volume", "volumen", "orderflow", "order flow",
                  "market structure", "marktstruktur"),
    "news": ("macro", "makro", "news", "catalyst", "katalys", "narrativ", "event"),
    "execution": ("entry", "einstieg", "invalidation", "stop", "target", "ziel", "r:r"),
    "risk": ("drawdown", "position", "correlation", "korrelation", "risk", "risiko"),
    "skeptic": ("veto", "counter", "fakeout", "devil", "skept", "gegenargument"),
}


@pytest.mark.parametrize("desk_kwargs", [{}, {"desk": None}], ids=["absent", "explicit-null"])
def test_desk_absent_prepare_is_unchanged(desk_env, desk_kwargs):
    """SPEC §1: no ``desk`` ⇒ same chairman, same slot count, task unchanged."""
    req = td.request(USER_TEXT, **desk_kwargs)
    chairman, agents = td.prepare(req)

    assert req.task == USER_TEXT
    assert chairman["id"] == "executive_decision_architect"
    assert chairman["role"] == "Moderator & Chairman"
    # Standard fallback is roles[1:4] ⇒ 3 participants, 4 agents in total.
    assert len(agents) == 4
    assert agents[0] == chairman
    assert [a["id"] for a in agents[1:]] == [r["id"] for r in desk_env.roles[1:4]]
    for agent, profile in zip(agents[1:], desk_env.roles[1:4]):
        assert agent["prompt"] == profile["prompt"]  # byte-identical, no mandate
        assert agent["role"] == profile["role"]
    assert chairman["prompt"] == desk_env.roles[0]["prompt"]


def test_desk_present_builds_fixed_six_seat_roster(desk_env):
    """SPEC §2: chairman = lead seat, five participants in fixed seat order."""
    chairman, agents = td.prepare(td.request(USER_TEXT, desk=td.desk()))

    assert len(agents) == 6
    assert agents[0] == chairman, "chairman must be the lead seat"

    prefixes = []
    for seat, agent in zip(SEATS, agents):
        own = td.own_prompt(PROFILE_IDS[seat])
        prompt = agent["prompt"]

        assert agent["role"] == LABELS[seat], f"{seat}: role must be the desk label"
        # Mandate prefixed, the profile's own prompt preserved, no other profile mixed in.
        assert own in prompt, f"{seat}: profile prompt of {PROFILE_IDS[seat]} missing"
        prefix = prompt[: prompt.index(own)]
        assert prefix.strip(), f"{seat}: no mandate prefixed to the profile prompt"
        other = [td.own_prompt(pid) for s, pid in PROFILE_IDS.items() if s != seat]
        assert not any(o in prompt for o in other), f"{seat}: foreign profile prompt mixed in"
        hint = MANDATE_HINTS[seat]
        assert any(h in prefix.lower() for h in hint), (
            f"{seat}: mandate prefix does not name the seat's mandate: {prefix[:200]!r}"
        )
        prefixes.append(prefix)

    assert chairman["id"] == agents[0]["id"]
    assert len(set(prefixes)) == 6, "every seat needs its own mandate"


@pytest.mark.parametrize("rounds", [1, 2])
def test_desk_rounds_fit_the_agent_call_budget(desk_env, rounds):
    """SPEC §0: desk = 6 agents ⇒ rounds ≤ 2 stays within MAX_AGENT_CALLS=12."""
    _, agents = td.prepare(td.request(USER_TEXT, rounds=rounds, desk=td.desk()))
    assert len(agents) == 6


def test_desk_composed_task_is_paper_only_and_carries_context(desk_env, monkeypatch):
    """SPEC §3: the task handed to the debate starts with the PAPER-ONLY block."""
    td.install_stream(monkeypatch, desk_env)
    td.run_stream(td.request(USER_TEXT, desk=td.desk()))

    assert len(desk_env.stream_calls) == 1
    call = desk_env.stream_calls[0]
    task = call["task"]

    assert "PAPER-ONLY" in task
    assert task.upper().find("PAPER-ONLY") <= 24, "PAPER-ONLY block must open the task"
    assert task.index("PAPER-ONLY") < task.index(USER_TEXT)
    assert USER_TEXT in task
    assert TICKER in task
    assert "15m" in task
    assert "paper_analysis" in task
    # The debate is wired to the prepared lead + five seats, nothing else.
    assert len(call["active_agents"]) == 6
    assert call["chairman_id"] == call["active_agents"][0]["id"]
    assert call["max_rounds"] == 2
    assert call["use_moa"] is False


def test_default_roster_ids_resolve_in_real_roles_json():
    """SPEC §2: every default profile_id exists in roles.json (file read, no live loader)."""
    roles = json.loads((td.ROOT / "roles.json").read_text(encoding="utf-8"))
    registered = {str(r.get("id")).strip().lower() for r in roles}

    for seat, profile_id in PROFILE_IDS.items():
        assert profile_id.lower() in registered, f"{seat}: {profile_id} missing in roles.json"


def test_unresolvable_seat_profile_is_an_explicit_non_500_error(desk_env, monkeypatch):
    """SPEC §2: an unresolvable id ⇒ explicit error, never a silent fallback profile."""
    missing = "research_scout"  # the ``news`` seat
    desk_env.roles = [r for r in desk_env.roles if r["id"] != missing]
    import archon.routers.boardroom as br
    monkeypatch.setitem(br._DEPS, "load_roles", lambda: [dict(r) for r in desk_env.roles])

    with pytest.raises(HTTPException) as exc:
        td.prepare(td.request(USER_TEXT, desk=td.desk()))

    assert 400 <= exc.value.status_code < 500, exc.value.status_code
    assert desk_env.stream_calls == [] and desk_env.run_calls == []
