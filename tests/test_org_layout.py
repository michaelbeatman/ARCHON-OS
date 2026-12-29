"""Speichern und Zuruecksetzen des Organigramms duerfen Aliase und Rechte nicht loeschen."""

import json
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest

from archon.routers import operations_org as org
from backend import operations_api

FILE = {
    "aliases": {"robert": "executive_decision_architect"},
    "tool_aliases": {"WebSearch": "web_search"},
    "nodes": [
        {"id": "executive_decision_architect", "x": 1, "y": 1, "tier": 1, "is_approval_authority": True},
        {"id": "default", "x": 2, "y": 2, "tier": 1},
    ],
    "links": [],
}


@pytest.fixture()
def org_file(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    path = tmp_path / "org_hierarchy.json"
    path.write_text(json.dumps(FILE), encoding="utf-8")
    profiles = tmp_path / "agent_profiles.json"
    profiles.write_text("[]", encoding="utf-8")
    monkeypatch.setattr(org, "_get_org_hierarchy_file", lambda: str(path))
    monkeypatch.setattr(org, "require_admin_or_503", lambda _req: None)
    monkeypatch.setattr(operations_api, "PROFILES_FILE", str(profiles))
    return path


def test_save_keeps_aliases(org_file: Path) -> None:
    req: Any = MagicMock()
    org.save_org_hierarchy(req, org.OrgHierarchySaveRequest(nodes=[{"id": "default", "x": 9, "y": 9}], links=[]))
    saved = json.loads(org_file.read_text(encoding="utf-8"))
    assert saved["aliases"] == FILE["aliases"]
    assert saved["tool_aliases"] == FILE["tool_aliases"]
    assert saved["nodes"] == [{"id": "default", "x": 9, "y": 9}]


def test_save_refuses_to_replace_a_broken_file(org_file: Path) -> None:
    org_file.write_text("{kaputt", encoding="utf-8")
    req: Any = MagicMock()
    with pytest.raises(org.HTTPException):
        org.save_org_hierarchy(req, org.OrgHierarchySaveRequest(nodes=[], links=[]))
    assert org_file.read_text(encoding="utf-8") == "{kaputt"


def test_reset_keeps_aliases_rights_and_roles_without_team(org_file: Path) -> None:
    req: Any = MagicMock()
    org.reset_org_hierarchy(req)
    saved = json.loads(org_file.read_text(encoding="utf-8"))
    nodes = {n["id"]: n for n in saved["nodes"]}
    assert saved["aliases"] == FILE["aliases"]
    assert nodes["executive_decision_architect"]["is_approval_authority"] is True
    assert nodes["default"]["tier"] == 1
    assert org.get_org_hierarchy()["custom"] is False
