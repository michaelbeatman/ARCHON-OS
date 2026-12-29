"""Ansicht „Projekte“: lesbare Namen fuer Ablaeufe, Projekte von Hand anlegen."""
from __future__ import annotations

import pytest
from fastapi import HTTPException

from backend import post_task_pipeline, project_create


def test_workflow_projects_are_named_after_their_topic():
    tasks = [
        {"title": "[Workflow] Kurzvideo-Pilot (9:16)"},
        {"title": "Plan freigeben: Spritpreise"},
        {"title": "Recherche zum Thema: Spritpreise"},
        {"title": "Hochladen"},
    ]
    assert project_create.workflow_project_title(tasks) == "Kurzvideo: Spritpreise"
    assert project_create.workflow_project_title(tasks[:1]) == "Kurzvideo"
    assert project_create.workflow_project_title([{"title": "Plan: A"}, {"title": "Text: A"}]) == ""


def test_new_project_gets_folders_and_cannot_overwrite(tmp_path, monkeypatch):
    monkeypatch.setattr(post_task_pipeline, "get_vault_dir", lambda: tmp_path)
    req = project_create.ProjectCreateRequest(title="  Newsletter   Februar ", goal='Drei "Themen"\nstatus: completed')
    project = project_create.create_project(req, "michael")
    folder = tmp_path / "01_PROJEKTE" / project["id"]
    assert project["title"] == "Newsletter Februar" and project["id"].endswith("-projekt-newsletter-februar")
    assert sorted(p.name for p in folder.iterdir()) == ["01_Zwischenberichte", "02_Medien", "03_Endprodukte", "PROJEKT.md"]
    lines = (folder / "PROJEKT.md").read_text(encoding="utf-8").splitlines()
    assert [line for line in lines if line.startswith("status:")] == ['status: "planned"']
    with pytest.raises(HTTPException) as err:
        project_create.create_project(req, "michael")
    assert err.value.status_code == 409


def test_name_without_letters_is_refused():
    with pytest.raises(HTTPException):
        project_create.create_project(project_create.ProjectCreateRequest(title="   "), "michael")
