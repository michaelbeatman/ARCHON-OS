"""Chatliste nennt den Agenten, der zuletzt geantwortet hat."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from archon.services import chat_agents


def _footer(agent: str) -> str:
    return f"Hallo\n\n*- 🧠 Antwort generiert von `@{agent}` via `mistral` | Tier: `High` | Est. Cost: `0$`*"


def test_last_agent_comes_from_the_stored_answers(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "state.db"
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE sessions (id TEXT PRIMARY KEY, profile_name TEXT)")
        conn.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT)")
        conn.executemany("INSERT INTO sessions VALUES (?, 'clara')", [("mixed",), ("quiet",)])
        conn.executemany(
            "INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)",
            [
                ("mixed", "assistant", _footer("clara")),
                ("mixed", "assistant", _footer("jenson")),
                ("mixed", "user", _footer("uwe")),
                ("mixed", "assistant", "Hinweis ohne Absender"),
                ("quiet", "user", "Hallo"),
            ],
        )
    monkeypatch.setattr(chat_agents, "_get_state_db", lambda: sqlite3.connect(path))
    rows = chat_agents.add_last_agents([{"id": "mixed"}, {"id": "quiet"}, {"id": "telegram"}])
    assert [row["last_agent_id"] for row in rows] == ["jenson", None, None]


def test_unreadable_database_keeps_the_list(monkeypatch: pytest.MonkeyPatch) -> None:
    def broken() -> sqlite3.Connection:
        raise sqlite3.OperationalError("locked")

    monkeypatch.setattr(chat_agents, "_get_state_db", broken)
    assert chat_agents.add_last_agents([{"id": "a"}]) == [{"id": "a", "last_agent_id": None}]
