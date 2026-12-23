"""Obsidian-Anteil einer Kanban-Aufgabe: Projektordner lesen, Ergebnis ablegen."""

from __future__ import annotations

import asyncio
import logging
import os
from pathlib import Path
from typing import Any, Optional

logger = logging.getLogger("archon_os.operations_api")


OBSIDIAN_REPLY_HARD_CAP_CHARS = 64_000

OBSIDIAN_PROJECT_FILES_CAP = 12


def _obsidian_project_context_sync(
    rel_path: str, limit: int = OBSIDIAN_PROJECT_FILES_CAP
) -> str:
    """N08-F03: Sync-Helfer NUR via _obsidian_project_context_async aufrufen."""
    from backend.operations_projects import safe_path_within
    from backend.post_task_pipeline import get_vault_dir

    vault = Path(get_vault_dir()).resolve()
    p_dir = safe_path_within(vault, rel_path)
    if p_dir is None:
        logger.warning("[OperationsAPI] Unsicherer Obsidian-Pfad abgewiesen: %s", rel_path)
        return ""
    context = f"\n\nPROJEKT-ORDNER IM OBSIDIAN VAULT: `{rel_path}`\n"
    end_dir = p_dir / "03_Endprodukte"
    if not end_dir.is_dir():
        return context
    files: list[str] = []
    for entry in end_dir.iterdir():
        if len(files) >= limit:
            break
        if entry.is_file() and not entry.name.startswith("."):
            files.append(entry.name)
    if files:
        context += (
            "Bereits vorhandene Projektergebnisse in 03_Endprodukte:\n"
            + "\n".join(f"- {name}" for name in files)
            + "\n"
        )
    return context


async def _obsidian_project_context_async(rel_path: str) -> str:
    """N08-F03: Verzeichnisauflistung nie im Event-Loop, hart auf 12 Namen."""
    if not rel_path:
        return ""
    try:
        return await asyncio.to_thread(_obsidian_project_context_sync, rel_path)
    except Exception as exc:
        logger.warning("[OperationsAPI] Obsidian-Projektkontext nicht lesbar: %s", exc)
        return ""


def _obsidian_reply_capped(reply: Any) -> str:
    """N08-F02 + N08-F03: konfigurierbare Kappe MIT harter Obergrenze."""
    try:
        cap = int(os.environ.get("ARCHON_OBSIDIAN_REPLY_MAX_CHARS", "20000"))
    except (TypeError, ValueError):
        cap = 20000
    cap = max(200, cap)
    if cap > OBSIDIAN_REPLY_HARD_CAP_CHARS:
        logger.warning(
            "[Obsidian] ARCHON_OBSIDIAN_REPLY_MAX_CHARS=%s ueber der harten Kappe %s — geklemmt.",
            cap, OBSIDIAN_REPLY_HARD_CAP_CHARS,
        )
        cap = OBSIDIAN_REPLY_HARD_CAP_CHARS
    text = str(reply or "")
    if len(text) <= cap:
        return text
    return text[:cap] + f"\n\n[… gekürzt: {len(text) - cap} Zeichen …]"


def _persist_obsidian_final_sync(
    *,
    task_id: str,
    title: str,
    assignee: str,
    status_label: str,
    reply: str,
    vault_dir: Any,
    rel_path: Optional[str],
) -> bool:
    """N08-F02: synchrone FS-Arbeit — NUR ueber _persist_obsidian_final aufrufen."""
    from backend.operations_projects import safe_path_within

    vault = Path(vault_dir).resolve()
    p_dir = safe_path_within(vault, rel_path) if rel_path else None
    if p_dir is None:
        return False
    end_dir = p_dir / "03_Endprodukte"
    if not end_dir.is_dir():
        return False
    content = (
        f"# {title}\n\n"
        f"**Task:** `{task_id}` | **Ziel-Agent:** `@{assignee}` | "
        f"**Status:** {status_label}\n\n{_obsidian_reply_capped(reply)}\n"
    )
    for f in end_dir.iterdir():
        if task_id in f.name and f.suffix == ".md":
            f.write_text(content, encoding="utf-8")
            return True
    slug = "".join(c if c.isalnum() or c in "-_" else "-" for c in str(title).lower())[:40].strip("-")
    (end_dir / f"{task_id}-{slug}.md").write_text(content, encoding="utf-8")
    return True


async def _persist_obsidian_final(**kwargs: Any) -> bool:
    """N08-F02: blockierendes Obsidian-FS-I/O aus dem Event-Loop auslagern."""
    return await asyncio.to_thread(_persist_obsidian_final_sync, **kwargs)
