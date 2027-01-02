"""Grosse Aufgaben duerfen beim Sortieren keine grossen Temp-Dateien schreiben."""
from __future__ import annotations

import sqlite3
import sys
from pathlib import Path
from typing import Any, Iterator

import pytest

from archon.core import mission_control
from backend import operations_kanban_crud as crud

ROWS = 24


@pytest.fixture()
def big_board(tmp_path: Path) -> Path:
    path = tmp_path / "kanban.db"
    with sqlite3.connect(path) as conn:
        conn.row_factory = sqlite3.Row
        mission_control._ensure_mc_tables(conn)
        conn.execute("ALTER TABLE tasks ADD COLUMN provider_override TEXT")
        conn.execute("ALTER TABLE tasks ADD COLUMN block_kind TEXT")
        conn.execute("CREATE TABLE task_comments (id INTEGER PRIMARY KEY, task_id TEXT, body TEXT)")
        for i in range(ROWS):
            conn.execute(
                "INSERT INTO tasks (id, title, body, status, priority, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (f"t{i}", f"Aufgabe {i}", "x" * 1_000_000, "archived" if i >= ROWS - 2 else "todo", i % 3, 1000 + i, 2000 + i),
            )
    return path


@pytest.fixture()
def small_temp_space() -> Iterator[None]:
    """Keine Datei darf ueber 2 MB wachsen, auch nicht SQLites Temp-Datei."""
    if sys.platform == "win32":
        pytest.skip("RLIMIT_FSIZE gibt es unter Windows nicht")
    import resource

    old = resource.getrlimit(resource.RLIMIT_FSIZE)
    resource.setrlimit(resource.RLIMIT_FSIZE, (2_000_000, old[1]))
    try:
        yield
    finally:
        resource.setrlimit(resource.RLIMIT_FSIZE, old)


def _open(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def test_plain_sort_needs_big_temp_file(big_board: Path, small_temp_space: None) -> None:
    conn = _open(big_board)
    with pytest.raises(sqlite3.OperationalError):
        conn.execute("SELECT * FROM tasks ORDER BY priority DESC, created_at DESC").fetchall()
    conn.close()


def test_board_and_archive_are_sorted(big_board: Path, small_temp_space: None, monkeypatch: pytest.MonkeyPatch) -> None:
    def enrich(task: dict[str, Any], *_a: Any, **_k: Any) -> dict[str, Any]:
        return task

    deps = crud.KanbanCrudDeps(**{name: (lambda *a, **k: {}) for name in crud.KanbanCrudDeps._fields})  # type: ignore[arg-type]
    deps = deps._replace(get_kanban_connection=lambda *a, **k: _open(big_board), enrich_task=enrich)
    monkeypatch.setattr(crud, "_deps", lambda: deps)

    todo = crud.list_kanban_tasks()["columns"]["todo"]
    expected = sorted(range(ROWS - 2), key=lambda i: (-(i % 3), -i))
    assert [t["id"] for t in todo] == [f"t{i}" for i in expected]
    assert len(todo[0]["body"]) == 1_000_000 and "sort_pos" not in todo[0]

    archive = crud.list_kanban_tasks(archived=True)["tasks"]
    assert [t["id"] for t in archive] == [f"t{ROWS - 1}", f"t{ROWS - 2}"]


def test_mission_control_state_is_sorted(big_board: Path, small_temp_space: None) -> None:
    conn = _open(big_board)
    state = mission_control._load_sqlite_state_from_conn(conn)
    conn.close()
    assert [t["id"] for t in state["tasks"]] == [f"t{i}" for i in reversed(range(ROWS - 2))]
