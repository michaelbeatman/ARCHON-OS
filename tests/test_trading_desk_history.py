# -*- coding: utf-8 -*-
"""Trading Desk — C. history persistence & redaction (SPEC §5)."""
from __future__ import annotations

import asyncio
import json

import pytest

import test_trading_desk_support as td
from test_trading_desk_support import (  # noqa: F401  (fixtures)
    LABELS, SEATS, TICKER, TICKER_BASE, USER_TEXT, client, desk_env,
)

USUAL_REDACTED_KEYS = ("task", "transcript", "synthesis", "slots", "vault_file")


@pytest.fixture(autouse=True)
def _isolated(monkeypatch, tmp_path):
    return td.isolate(monkeypatch, tmp_path)


def _run_desk_stream(desk_env, monkeypatch):
    td.install_stream(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()))
    return td.run_stream(td.request(USER_TEXT, desk=td.desk()))


def _run_desk_run(desk_env, monkeypatch):
    import archon.routers.boardroom as br

    td.install_run(monkeypatch, desk_env, synthesis=td.synthesis_with(td.ticket_block()))
    return asyncio.run(br.api_run_boardroom(
        td.request(USER_TEXT, desk=td.desk()), td.fake_request(),
    ))


def _assert_desk_entry(entry):
    """SPEC §5: a desk entry is a normal entry plus desk_preset / desk."""
    assert entry["desk_preset"] == "trading_desk"
    desk = entry["desk"]
    assert {key: desk[key] for key in ("ticker", "timeframe", "mode")} == {
        "ticker": TICKER, "timeframe": "15m", "mode": "paper_analysis",
    }
    assert desk["paper_only"] is True
    assert desk["data_source"] == "user_context_only"

    # … and keeps the normal fields.
    assert isinstance(entry["id"], str) and entry["id"]
    assert isinstance(entry["timestamp"], str) and entry["timestamp"]
    assert entry["decision_status"] == "approved"
    assert len(entry["slots"]) == 5
    assert [slot["role"] for slot in entry["slots"]] == [LABELS[seat] for seat in SEATS[1:]]


def test_completed_desk_stream_is_archived_exactly_once(desk_env, monkeypatch):
    frames = _run_desk_stream(desk_env, monkeypatch)
    done = td.one(frames, "done")

    history = desk_env.read_history()
    assert isinstance(history, list) and len(history) == 1, history
    entry = history[0]
    _assert_desk_entry(entry)

    assert entry["desk_ticket"] == done["desk_ticket"]
    assert entry["desk_ticket"]["execution"] == "none"
    assert entry["desk_ticket"]["provenance"] == "model_generated"
    assert entry["id"] == done["history_id"]
    # Same HMAC-audited writer as every boardroom entry.
    assert td.audit_actions(desk_env).count("decision_saved") == 1


def test_completed_desk_run_is_archived_exactly_once(desk_env, monkeypatch):
    res = _run_desk_run(desk_env, monkeypatch)

    assert res["decision_status"] == "approved"
    history = desk_env.read_history()
    assert isinstance(history, list) and len(history) == 1, history
    entry = history[0]
    _assert_desk_entry(entry)

    assert res["desk_ticket"] == entry["desk_ticket"]
    assert entry["desk_ticket"]["execution"] == "none"
    assert res["history_id"] == entry["id"]


def test_history_get_still_returns_a_bare_array(client, desk_env, monkeypatch):
    first = td.one(_run_desk_stream(desk_env, monkeypatch), "done")["history_id"]
    second = td.one(_run_desk_stream(desk_env, monkeypatch), "done")["history_id"]

    res = client.get("/api/boardroom/history")

    assert res.status_code == 200
    body = res.json()
    assert isinstance(body, list), "no new envelope — the payload stays a bare array"
    assert [entry["id"] for entry in body] == [second, first], "newest first"
    assert body == desk_env.read_history()

    # Desk entries stay re-openable by id.
    item = client.get(f"/api/boardroom/history/{second}")
    assert item.status_code == 200
    assert item.json()["desk_preset"] == "trading_desk"
    assert item.json()["desk_ticket"] == body[0]["desk_ticket"]


@pytest.mark.parametrize("path", ["stream", "run"])
def test_redaction_strips_desk_blocks_and_leaves_no_ticker(client, desk_env, monkeypatch, path):
    """SPEC §5: DELETE also strips ``desk_ticket`` and ``desk``."""
    if path == "stream":
        entry_id = td.one(_run_desk_stream(desk_env, monkeypatch), "done")["history_id"]
    else:
        entry_id = _run_desk_run(desk_env, monkeypatch)["history_id"]
    before = desk_env.entry(entry_id)
    assert TICKER_BASE in json.dumps(before, ensure_ascii=False), "ticker must be archived first"
    assert before["desk_ticket"] and before["desk"]

    res = client.delete(f"/api/boardroom/history/{entry_id}")

    assert res.status_code == 200
    assert res.json() == {"status": "success", "redacted": True}
    after = desk_env.entry(entry_id)
    assert after["redacted"] is True
    for key in ("desk_ticket", "desk") + USUAL_REDACTED_KEYS:
        assert key not in after, f"{key} survived the redaction"
    assert TICKER_BASE not in json.dumps(after, ensure_ascii=False), after
    # Tombstone: the entry stays identifiable without its content.
    assert after["id"] == entry_id
    assert td.audit_actions(desk_env).count("decision_redacted") == 1
