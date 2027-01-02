"""Zeitpläne: wartende Freigaben zählen als offen, gescheiterte Starts werden gemeldet."""
from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

import archon.core.runtime as runtime
import backend.kanban_sidecar as sidecar
import backend.runtime_hooks as hooks
import backend.workflow_scheduler as ws
import telegram_notify


@pytest.mark.parametrize(
    ("status", "block_kind", "expected"),
    [("blocked", "hitl_gate", True), ("blocked", "workflow_error", False), ("done", None, False)],
)
def test_open_run_counts_waiting_approval(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, status: str, block_kind: str | None, expected: bool
) -> None:
    db = tmp_path / "kanban.db"
    with sqlite3.connect(db) as conn:
        conn.execute("CREATE TABLE tasks (id TEXT, status TEXT, block_kind TEXT)")
        conn.execute("INSERT INTO tasks VALUES ('t1', ?, ?)", (status, block_kind))
    monkeypatch.setattr(sidecar, "load_kanban_meta", lambda: {"tasks": {"t1": {"workflow_tpl_id": "tpl"}}})
    monkeypatch.setattr(hooks, "resolve_hook", lambda *_a: (lambda: str(db)))

    assert ws._has_open_workflow_run("tpl") is expected


def test_failed_start_is_reported_once_per_series(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[str] = []
    monkeypatch.setattr(runtime, "add_ticker", lambda *_a: None)

    def _send(text: str, *_a: object, **_k: object) -> bool:
        sent.append(text)
        return True

    monkeypatch.setattr(telegram_notify, "send_telegram_message", _send)
    sched = {"id": "s1", "template_id": "tpl", "last_status": "triggered"}

    ws._report_failed_start(sched, RuntimeError("kaputt"), False)
    ws._report_failed_start({**sched, "last_status": "error: kaputt"}, RuntimeError("kaputt"), False)

    assert len(sent) == 1 and "kaputt" in sent[0]
