"""Tests fuer M125 SCRUM-Mechanik (Sprints, Backlog, DoD, Retrospektive)."""

from __future__ import annotations

from backend.scrum_service import (
    add_dod_item,
    assign_task_to_sprint,
    create_sprint,
    delete_dod_item,
    delete_sprint,
    get_sprint_detail,
    list_sprints,
    remove_task_from_sprint,
    save_retrospective,
    toggle_dod_item,
    update_sprint,
)


def test_m125_sprint_lifecycle_backlog_dod_and_retro(tmp_path):
    db = tmp_path / "scrum.db"

    s1 = create_sprint(
        name="Sprint 1 — Kern-Haertung",
        goal="Alle P0-Checks gruen und AEX v1 produktiv",
        status="active",
        start_date="2026-12-21",
        end_date="2027-01-03",
        capacity_points=25,
        db_path=db,
    )
    assert s1["status"] == "active"
    assert s1["dod_total"] == 3
    assert s1["dod_done"] == 0

    # Backlog-Tasks mit Story-Points zuweisen
    s1 = assign_task_to_sprint(s1["id"], "t-101", story_points=5, priority_rank=1, db_path=db)
    assert s1 is not None
    s1 = assign_task_to_sprint(s1["id"], "t-102", story_points=8, priority_rank=2, db_path=db)
    assert s1 is not None
    assert s1["total_points"] == 13
    assert [t["task_id"] for t in s1["tasks"]] == ["t-101", "t-102"]

    # DoD abhaken und ergaenzen
    first_dod_id = s1["dod"][0]["id"]
    s1 = toggle_dod_item(first_dod_id, True, db_path=db)
    assert s1 is not None and s1["dod_done"] == 1
    s1 = add_dod_item(s1["id"], "Zero-Egress-Check gruen", db_path=db)
    assert s1 is not None and s1["dod_total"] == 4
    last_dod_id = s1["dod"][-1]["id"]
    s1 = delete_dod_item(last_dod_id, db_path=db)
    assert s1 is not None and s1["dod_total"] == 3

    # Retrospektive speichern
    s1 = save_retrospective(
        s1["id"],
        went_well=["AEX-Standard sauber getrennt", "Tests laufen in <5s"],
        to_improve=["UI-Paritaet frueher per Screenshot pruefen"],
        action_items=["Smoke-Check vor jedem Merge"],
        notes="Guter erster Sprint",
        db_path=db,
    )
    assert s1 is not None
    assert len(s1["retro"]["went_well"]) == 2
    assert s1["retro"]["notes"] == "Guter erster Sprint"

    # Task entfernen & Sprint abschliessen
    s1 = remove_task_from_sprint(s1["id"], "t-101", db_path=db)
    assert s1 is not None and s1["total_points"] == 8
    s1 = update_sprint(s1["id"], status="completed", db_path=db)
    assert s1 is not None and s1["status"] == "completed"

    all_sprints = list_sprints(db_path=db)
    assert len(all_sprints) == 1
    assert get_sprint_detail(s1["id"], db_path=db) is not None
    assert delete_sprint(s1["id"], db_path=db) is True
    assert list_sprints(db_path=db) == []
