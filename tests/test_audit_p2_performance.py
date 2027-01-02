"""Audit P2/D08: keine blockierenden Hotpaths mehr."""

from __future__ import annotations

import ast
import re
from pathlib import Path

from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _text(rel: str) -> str:
    return bereich_text(rel)


def test_chat_sse_writes_off_the_event_loop():
    text = _text("archon/routers/chat.py")
    ast.parse(text)
    for name in ("_save_message_to_db", "_record_session_model_usage"):
        assert re.search(rf"await asyncio\.to_thread\(\s*(?:_chat_store\.)?{name}", text), name


def test_bounded_read_queries():
    kanban = _text("archon/routers/kanban.py")
    assert "ORDER BY id DESC LIMIT 5000" in kanban
    hybrid = _text("backend/hybrid_search_engine.py")
    assert "ORDER BY doc_id LIMIT 5000" in hybrid


def test_profile_list_uses_mtime_cache():
    text = _text("archon/routers/agent_chat.py")
    ast.parse(text)
    assert "_PROFILES_LIST_CACHE" in text
    sources = _text("archon/core/profile_sources.py")
    ast.parse(sources)
    assert "profile_sources" in text
    assert "st_mtime_ns" in sources


def test_compliance_export_supports_optional_pagination():
    text = _text("backend/audit_log.py")
    ast.parse(text)
    assert "limit: Optional[int] = None" in text
    assert 'sql += " LIMIT ?"' in text
