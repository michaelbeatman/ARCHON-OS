"""Wer hat in einem Chat zuletzt geantwortet (ohne HTTP-Schicht).

``sessions.profile_name`` nennt nur den Agenten, mit dem der Chat begann. Wer
wirklich geantwortet hat, steht in der Fußzeile jeder gespeicherten Antwort
(siehe ``_price_turn`` in ``archon/routers/_chat_turn.py``).
"""

from __future__ import annotations

import logging
import re
import sqlite3
from typing import Any, Dict, List

from archon.core.state_db import _get_state_db

logger = logging.getLogger(__name__)

_FOOTER = re.compile(r"🧠 Antwort generiert von `@?([^`]+)` via `")

_LAST_ANSWERS = """
    SELECT s.id, (
        SELECT substr(m.content, -600) FROM messages m
        WHERE m.session_id = s.id AND m.role = 'assistant'
          AND m.content LIKE '%Antwort generiert von `%'
        ORDER BY m.id DESC LIMIT 1
    )
    FROM sessions s WHERE s.id IN ({marks})
"""


def add_last_agents(sessions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Ergänzt ``last_agent_id``, wenn eine Antwort ihren Absender nennt."""
    ids = [str(session.get("id") or "") for session in sessions]
    found: Dict[str, str] = {}
    try:
        with _get_state_db() as conn:
            for start in range(0, len(ids), 400):
                part = ids[start : start + 400]
                query = _LAST_ANSWERS.format(marks=",".join("?" * len(part)))
                for session_id, tail in conn.execute(query, part).fetchall():
                    names = _FOOTER.findall(tail or "")
                    if names:
                        found[session_id] = names[-1].strip()
    except sqlite3.Error as exc:
        logger.warning("[Chat Sessions] Letzter Absender nicht lesbar: %s", exc)
    for session in sessions:
        session["last_agent_id"] = found.get(str(session.get("id") or ""))
    return sessions
