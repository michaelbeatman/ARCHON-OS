"""Projekte von Hand anlegen und verstaendlich benennen (Ansicht „Projekte“)."""
from __future__ import annotations

import datetime
import re
from collections import Counter
from typing import Any, Dict, List

from fastapi import HTTPException
from pydantic import BaseModel, Field

_FOLDERS = ("01_Zwischenberichte", "02_Medien", "03_Endprodukte")


class ProjectCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    goal: str = Field(default="", max_length=2000)
    lead_agent: str = Field(default="", max_length=80)


def create_project(req: ProjectCreateRequest, created_by: str) -> Dict[str, Any]:
    """Legt den Projektordner mit den drei Unterordnern und PROJEKT.md im Vault an."""
    from backend.post_task_pipeline import _fm, _write_vault_text, get_vault_dir, slugify

    title = " ".join(req.title.split())
    if not title:
        raise HTTPException(status_code=422, detail="Das Projekt braucht einen Namen.")
    today = datetime.date.today()
    project_id = f"{today:%Y%m%d}-projekt-{slugify(title)}"
    folder = get_vault_dir() / "01_PROJEKTE" / project_id
    try:
        folder.mkdir(parents=True)
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail="Ein Projekt mit diesem Namen gibt es heute schon.") from exc
    for name in _FOLDERS:
        (folder / name).mkdir()
    goal = req.goal.strip()
    # Als Zitat, damit eine Zeile wie „status: …“ im Ziel nicht als Angabe gelesen wird.
    quoted = "\n".join(f"> {line}" for line in goal.splitlines())
    _write_vault_text(
        folder / "PROJEKT.md",
        "\n".join(
            [
                "---", f"project_id: {_fm(project_id)}", f"title: {_fm(title)}", f"agent_id: {_fm(req.lead_agent.strip())}",
                f"date: {_fm(today.isoformat())}", f"created_by: {_fm(created_by)}", f"status: {_fm('planned')}", "---",
                f"# {title}", "", "## Ziel", quoted or "Noch nicht festgelegt.", "", "---", "[[00_VAULT_KNOWLEDGE]]", "",
            ]
        ),
    )
    return {"id": project_id, "title": title, "goal": goal, "lead_agent": req.lead_agent.strip()}


def workflow_project_title(subtasks: List[Dict[str, Any]]) -> str:
    """„Kurzvideo: Spritpreise“ aus den Schritten eines Ablaufs, sonst ''.

    Die Karten eines Ablaufs heissen „Schritt: Thema“, die Elternkarte „[Workflow] Vorlage“.
    """
    titles = [str(t.get("title") or "").strip() for t in subtasks]
    parent = next((t for t in titles if t.startswith("[Workflow]")), "")
    if not parent:
        return ""
    template = re.sub(r"\s*\([^)]*\)\s*$", "", parent.removeprefix("[Workflow]").strip())
    template = re.sub(r"[- ]Pilot$", "", template)
    topics = Counter(t.split(": ", 1)[1].strip() for t in titles if ": " in t and t != parent)
    topic, hits = topics.most_common(1)[0] if topics else ("", 0)
    return f"{template}: {topic}" if hits > 1 else template
