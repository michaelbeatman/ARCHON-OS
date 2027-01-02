"""Die Oberflaeche erfaehrt von Aenderungen, ohne dass die Last steigt."""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any, List

import pytest

from archon.core import runtime
from archon.services import live_changes
from archon.services.live_changes import ChangeDetector, Source


def _sql(path: Path, *statements: str) -> None:
    with closing(sqlite3.connect(path)) as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        for statement in statements:
            conn.execute(statement)
        conn.commit()


@pytest.fixture()
def board(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db = tmp_path / "kanban mit leerzeichen.db"
    _sql(
        db,
        "CREATE TABLE tasks (id TEXT, title TEXT, status TEXT, assignee TEXT, priority INTEGER, "
        "block_kind TEXT, last_heartbeat_at INTEGER)",
        "INSERT INTO tasks VALUES ('t-1', 'Eins', 'todo', 'a', 1, NULL, 0)",
    )
    gates = tmp_path / "gates.json"
    monkeypatch.setattr(
        live_changes,
        "sources",
        lambda: [
            Source("kanban", db, live_changes._TASKS_SQL),
            Source("approvals", gates),
            Source("workflows", tmp_path / "fehlt.db", live_changes._RUNS_SQL),
        ],
    )
    return db


def test_meldet_nur_sichtbare_aenderungen(board: Path) -> None:
    detector = ChangeDetector()
    assert detector.poll() == set()  # Ausgangsstand
    _sql(board, "UPDATE tasks SET last_heartbeat_at = 99")
    assert detector.poll() == set()
    _sql(board, "UPDATE tasks SET status = 'review'")
    assert detector.poll() == {"kanban"}
    assert detector.poll() == set()
    (board.parent / "gates.json").write_text("{}", encoding="utf-8")
    assert detector.poll() == {"approvals"}


def test_offene_schreibverbindung_wird_gesehen(board: Path) -> None:
    """Im WAL-Betrieb steht die Aenderung zuerst nur in der -wal-Datei."""
    with closing(sqlite3.connect(board)) as writer:
        detector = ChangeDetector()
        detector.poll()
        writer.execute("INSERT INTO tasks (id, title, status) VALUES ('t-2', 'Zwei', 'todo')")
        writer.commit()
        assert detector.poll() == {"kanban"}


def test_ohne_aenderung_wird_keine_datenbank_geoeffnet(board: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    detector = ChangeDetector()
    detector.poll()
    opened: List[Any] = []
    monkeypatch.setattr(live_changes, "_digest", lambda source: opened.append(source))
    detector.poll()
    assert opened == []


def test_gesperrte_datenbank_wird_spaeter_nachgeholt(board: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    detector = ChangeDetector()
    detector.poll()
    _sql(board, "UPDATE tasks SET status = 'done'")
    real = live_changes._digest

    def locked(_source: Source) -> str:
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr(live_changes, "_digest", locked)
    assert detector.poll() == set()
    monkeypatch.setattr(live_changes, "_digest", real)
    assert detector.poll() == {"kanban"}


def test_quellen_enthalten_alle_mandanten(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import db_paths

    for tenant in ("alpha", "beta"):
        os.makedirs(tmp_path / "tenants" / tenant)
    monkeypatch.setattr(db_paths, "APP_DATA_DIR", str(tmp_path))
    boards = [s.path.parent.name for s in live_changes.sources() if s.area == "kanban"]
    assert boards == ["alpha", "beta"]


def test_waechter_laeuft_nur_solange_jemand_zuschaut(board: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(live_changes, "INTERVAL_S", 0.02)

    async def next_change(stream: Any) -> dict[str, Any]:
        while True:
            line = await anext(stream)
            if '"data_changed"' in line:
                event: dict[str, Any] = json.loads(line.removeprefix("data: "))
                return event

    async def scenario() -> None:
        from archon.services.runtime_endpoints import sse_events_stream

        before = len(runtime._SSE_SUBSCRIBERS)
        stream: Any = (await sse_events_stream()).body_iterator
        second: Any = (await sse_events_stream()).body_iterator
        assert live_changes._task is None
        assert '"connected"' in await anext(stream)
        await anext(second)
        task = live_changes._task
        assert task is not None
        await asyncio.sleep(0.1)
        _sql(board, "UPDATE tasks SET status = 'blocked'")
        event = await asyncio.wait_for(next_change(stream), timeout=5)
        assert event["data"] == {"areas": ["kanban"]}
        await second.aclose()
        assert live_changes._task is task
        await stream.aclose()
        assert live_changes._task is None
        await asyncio.sleep(0)
        assert task.cancelled() or task.cancelling()
        assert len(runtime._SSE_SUBSCRIBERS) == before

    asyncio.run(scenario())
