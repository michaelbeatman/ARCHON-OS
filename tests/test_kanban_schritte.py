"""Der einzige Weg zum Modellaufruf einer Kanban-Aufgabe ist abgesichert."""
from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any, Dict, List

import pytest

from backend import operations_execution as oe


@pytest.fixture
def aufrufe(monkeypatch) -> List[Any]:
    import core_dispatcher

    calls: List[Any] = []

    async def dispatch(**kwargs: Any) -> Dict[str, Any]:
        calls.append(("dispatch", kwargs["prompt"]))
        return {"status": "success", "content": "ok", "total_tokens": 4}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", dispatch)
    monkeypatch.setattr(
        "backend.kanban_task_store._persist_kanban_result_sync",
        lambda task_id, **kwargs: calls.append((kwargs["mode"], kwargs.get("target_status"))),
    )
    monkeypatch.setattr("backend.kanban_admission.require_accepted_handoff", lambda *a, **k: {"allowed": True})
    return calls


def _run(**extra: Any) -> oe._KanbanRun:
    werte: Dict[str, Any] = {
        "task_id": "t1", "lease_token": "", "task": {}, "deps": None, "cancel_token": None,
        "assignee": "worker", "profile": {}, "title": "T", "body": "B", **extra,
    }
    return oe._KanbanRun(**werte)


def test_abgelehntes_gate_verhindert_den_modellaufruf(aufrufe, monkeypatch):
    monkeypatch.setattr("backend.kanban_admission.require_accepted_handoff", lambda *a, **k: {"allowed": False, "reason": "fehlt"})
    _, ended = asyncio.run(oe._fenced_dispatch(_run(), "auftrag"))
    assert ended == {"blocked": "handoff_not_accepted", "task_id": "t1"}
    assert aufrufe == [("result", "blocked")]


def test_verlorene_lease_verhindert_den_modellaufruf(aufrufe, monkeypatch):
    from backend import deadlock_supervisor

    monkeypatch.setattr(
        deadlock_supervisor, "deadlock_supervisor", SimpleNamespace(heartbeat=lambda *a: False)
    )
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(oe._fenced_dispatch(_run(lease_token="lease"), "auftrag"))
    assert aufrufe == []


def test_gate_gilt_auch_fuer_den_nachversuch(aufrufe, monkeypatch):
    antworten = iter([{"allowed": True}, {"allowed": False, "reason": "entzogen"}])

    async def prompt(run):
        return "auftrag"

    async def verify(*args, **kwargs):
        return {"status": "retry", "reason": "unvollständig"}

    monkeypatch.setattr("backend.kanban_admission.require_accepted_handoff", lambda *a, **k: next(antworten))
    monkeypatch.setattr("backend.kanban_admission._build_task_prompt", prompt)
    monkeypatch.setattr("backend.kanban_outcome._verify_reply", verify)
    run = _run(deps=SimpleNamespace(load_kanban_meta=lambda: {}))
    ended = asyncio.run(oe._work_on_task(run))
    assert ended == {"blocked": "handoff_not_accepted", "task_id": "t1"}
    assert aufrufe == [("dispatch", "auftrag"), ("result", "blocked")]


@pytest.mark.parametrize("res,tokens", [
    ({"total_tokens": 5, "tokens_used": 9}, 5),
    ({"tokens_used": 9}, 9),
    ({"input_tokens": 3, "output_tokens": None}, 3),
    ({}, 0),
])
def test_tokenverbrauch(res, tokens):
    assert oe._tokens_used(res) == tokens
