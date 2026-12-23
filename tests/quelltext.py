"""Quelltext eines aufgeteilten Bereichs fuer Tests, die am Text pruefen.

Ein Teil der Tests sucht feste Stellen im Quelltext. Seit die grossen Dateien
aufgeteilt sind, liegt eine solche Stelle mal in der alten Datei und mal in
einer ihrer Nachbardateien. ``bereich_text`` liefert deshalb alle Dateien des
Bereichs hintereinander. So bleibt auch eine Pruefung mit ``not in`` streng.
"""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

BEREICHE: dict[str, tuple[str, ...]] = {
    "archon/core/delegation.py": (
        "archon/core/delegation_payload.py",
        "archon/core/delegation_store.py",
        "archon/core/delegation_result.py",
        "archon/core/delegation_start.py",
    ),
    "archon/routers/chat.py": (
        "archon/routers/_chat_store.py",
        "archon/routers/_chat_prompt.py",
        "archon/routers/_chat_sse.py",
        "archon/routers/_chat_mission.py",
        "archon/routers/_chat_turn.py",
    ),
    "archon/routers/decisions.py": (
        "archon/routers/_decision_api.py",
        "archon/routers/_decision_followups.py",
        "archon/routers/_decision_steps.py",
    ),
    "backend/agent_router.py": (
        "backend/router_failures.py",
        "backend/router_steps.py",
        "backend/router_token_guard.py",
    ),
    "backend/dag_execution.py": (
        "backend/dag_node_results.py",
        "backend/dag_research_node.py",
    ),
    "backend/dag_run.py": (
        "backend/dag_run_state.py",
        "backend/dag_node_run.py",
    ),
    "backend/operations_execution.py": (
        "backend/kanban_task_store.py",
        "backend/kanban_vault_io.py",
        "backend/kanban_admission.py",
        "backend/kanban_outcome.py",
    ),
}


def bereich_text(rel: str) -> str:
    """Text der Datei ``rel`` samt der Dateien, in die sie aufgeteilt wurde."""
    dateien = (rel, *BEREICHE.get(rel, ()))
    return "\n\n".join((ROOT / datei).read_text(encoding="utf-8") for datei in dateien)
