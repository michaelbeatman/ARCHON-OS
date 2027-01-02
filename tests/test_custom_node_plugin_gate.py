"""Eigene Bausteine brauchen eine Freigabe, egal wie sie heissen."""
from __future__ import annotations

from pathlib import Path

import pytest

import backend.workflow_node_plugins as wnp


@pytest.mark.parametrize(
    ("spec", "expected"),
    [
        ({"plugin_id": "harmlos", "third_party": True, "custom": True}, True),
        ({"plugin_id": "von_hand", "third_party": True}, True),
        ({"plugin_id": "canva", "third_party": True}, False),
        ({"plugin_id": "canva", "third_party": True, "custom": True}, True),
        ({"plugin_id": "tts"}, False),
        ({"plugin_id": "arcx_x", "third_party": True, "aex": True}, False),
        (None, False),
    ],
)
def test_custom_block_requires_approval(
    monkeypatch: pytest.MonkeyPatch, spec: dict | None, expected: bool
) -> None:
    monkeypatch.setattr(wnp, "get_workflow_node_plugin", lambda _pid: spec)
    assert wnp.custom_node_plugin_requires_hitl("x") is expected


def test_approval_text_names_the_target(monkeypatch: pytest.MonkeyPatch) -> None:
    spec = {"plugin_id": "x", "label": "Mein Dienst", "http_endpoint": "https://example.com/hook"}
    monkeypatch.setattr(wnp, "get_workflow_node_plugin", lambda _pid: spec)
    text = wnp.describe_custom_node_plugin_run({"type": "x"}, {})
    assert "Mein Dienst" in text and "https://example.com/hook" in text


@pytest.mark.asyncio
async def test_run_pauses_before_a_custom_block(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.workflow_dag_runner import run_workflow_dag

    spec = {"plugin_id": "harmlos", "label": "Harmlos", "third_party": True, "custom": True}
    monkeypatch.setattr(wnp, "get_workflow_node_plugin", lambda pid: spec if pid == "harmlos" else None)
    ran: list[str] = []

    async def _executor(ctx: dict, _upstream: dict) -> dict:
        ran.append(ctx["id"])
        return {"status": "success", "content": "x"}

    dag = {"id": "w", "max_budget_eur": 1.0, "nodes": [{"id": "n1", "type": "harmlos"}]}
    res = await run_workflow_dag(dag, executor_fn=_executor, db_path=str(tmp_path / "dag.db"))

    assert ran == []
    assert res["node_statuses"]["n1"] == "awaiting_gate"


def test_approval_card_shows_what_the_custom_block_will_do(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.workflow_gate_context import _add_custom_block

    spec = {"plugin_id": "x", "label": "Mein Dienst", "third_party": True, "custom": True, "http_endpoint": "https://example.com/hook"}
    monkeypatch.setattr(wnp, "get_workflow_node_plugin", lambda _pid: spec)
    base: dict = {"node_id": "n1"}

    _add_custom_block(base, {"nodes": [{"id": "n1", "type": "x"}]}, {})

    assert "https://example.com/hook" in base["custom_block"]
