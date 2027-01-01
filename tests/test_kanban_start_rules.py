"""Die Angaben aus dem Dialog „Neue Aufgabe“ wirken beim Ausfuehren."""
from __future__ import annotations

import asyncio
import datetime
import uuid
from typing import Any, Dict, List

import pytest
from fastapi import HTTPException

from backend import kanban_start_rules as rules


@pytest.fixture
def board(monkeypatch, tmp_path):
    """Echte Ausfuehrung bis kurz vor dem Anbieter; dort zaehlt eine Attrappe die Aufrufe."""
    import core_dispatcher
    import main  # noqa: F401 - registriert die Provider
    from backend import kanban_sidecar, kanban_task_store, operations_api, operations_kanban_crud
    from backend.deadlock_supervisor import deadlock_supervisor
    from backend.operations_kanban_crud import TaskCreateRequest, create_kanban_task_impl

    monkeypatch.setattr(kanban_sidecar, "KANBAN_META_FILE", str(tmp_path / "kanban_meta.json"))
    monkeypatch.setattr(operations_api, "_load_kanban_meta", kanban_sidecar.load_kanban_meta)
    # Andere Testdateien ersetzen die Provider; hier zaehlt die echte Verdrahtung.
    monkeypatch.setattr(kanban_task_store, "_DEPS_PROVIDER", operations_api._build_execution_deps)
    monkeypatch.setattr(operations_kanban_crud, "_DEPS_PROVIDER", operations_api._build_kanban_crud_deps)
    monkeypatch.setattr(deadlock_supervisor, "db_path", operations_api._get_active_kanban_db_path())
    monkeypatch.setattr("backend.model_routing.autonomy_level", lambda *_: "autonomous")

    class Board:
        calls: List[Dict[str, Any]] = []

        def create(self, **extra: Any) -> str:
            # Eigener Text je Aufgabe, sonst antwortet der semantische Cache.
            fields = {"title": f"Probe {uuid.uuid4().hex}", "body": uuid.uuid4().hex, "assignee": "research_scout"}
            return str(create_kanban_task_impl(TaskCreateRequest(**{**fields, **extra}), "admin")["task_id"])

        def run(self, task_id: str) -> Any:
            return asyncio.run(operations_api._execute_kanban_task_async(task_id))

        def task(self, task_id: str) -> Dict[str, Any]:
            return dict(self._query("SELECT * FROM tasks WHERE id = ?", task_id)[0])

        def set_status(self, task_id: str, status: str) -> None:
            self._query("UPDATE tasks SET status = ? WHERE id = ?", status, task_id)

        def children(self, task_id: str) -> List[str]:
            return [str(r[0]) for r in self._query("SELECT child_id FROM task_links WHERE parent_id = ?", task_id)]

        def _query(self, sql: str, *params: Any) -> List[Any]:
            conn = operations_api._get_kanban_connection()
            try:
                rows = conn.execute(sql, params).fetchall()
                conn.commit()
                return rows
            finally:
                conn.close()

    instance = Board()
    instance.calls = []

    async def provider_call(agent_id, name, prompt, role, system, model, provider, timeout, level, task_id, **_):
        instance.calls.append({"task_id": task_id, "prompt": prompt, "level": level})
        return {"status": "success", "content": "Ein belastbares Ergebnis. " * 12, "total_tokens": 20}

    monkeypatch.setattr(core_dispatcher, "_dispatch_to_omniroute_or_container_exec", provider_call)
    return instance


def test_aufgabe_ohne_limit_startet(board):
    task_id = board.create()
    board.run(task_id)
    assert [call["task_id"] for call in board.calls] == [task_id]
    assert board.task(task_id)["status"] == "review"


def test_kostenlimit_stoppt_vor_dem_modellaufruf(board, monkeypatch):
    import core_dispatcher

    monkeypatch.setattr(core_dispatcher, "estimate_model_cost_usd", lambda *a, **k: 5.0)
    task_id = board.create(cost_limit_eur=0.5)
    board.run(task_id)
    assert board.calls == []
    assert board.task(task_id)["status"] == "blocked"


def test_zerlegen_legt_teilaufgaben_mit_budget_an(board):
    task_id = board.create(decompose=True)
    children = board.children(task_id)
    assert children
    board.run(children[0])
    assert [call["task_id"] for call in board.calls] == [children[0]]


def test_freigabe_haelt_auch_bei_voller_autonomie_an(board):
    from backend.operations_api import _approve_kanban_task_db

    task_id = board.create(require_hitl=True)
    board.run(task_id)
    assert board.calls == []
    assert (board.task(task_id)["status"], board.task(task_id)["block_kind"]) == ("blocked", "approval")

    board.set_status(task_id, "todo")
    board.run(task_id)
    assert board.calls == [], "Verschieben ersetzt keine Freigabe"

    _approve_kanban_task_db(task_id)
    board.run(task_id)
    assert len(board.calls) == 1
    assert board.task(task_id)["block_kind"] is None


def test_startfreigabe_geht_sofort_ohne_vorher_zu_starten(board):
    from backend.for_you import list_for_you
    from backend.operations_api import _approve_kanban_task_db

    task_id = board.create(require_hitl=True)
    assert (board.task(task_id)["status"], board.task(task_id)["block_kind"]) == ("todo", "approval")
    assert task_id in [item["id"] for item in list_for_you()]

    _approve_kanban_task_db(task_id)
    board.run(task_id)
    assert [call["task_id"] for call in board.calls] == [task_id]


def test_wartet_auf_andere_aufgabe(board):
    from backend.operations_kanban_crud import TaskStatusUpdateRequest, update_task_status_impl

    parent = board.create(title="Vorarbeit")
    child = board.create(depends_on=parent)
    board.run(child)
    assert board.calls == []
    assert board.task(child)["status"] == "todo"
    with pytest.raises(HTTPException) as refused:
        asyncio.run(update_task_status_impl(child, "admin", TaskStatusUpdateRequest(status="in_progress")))
    assert refused.value.status_code == 409
    assert "Vorarbeit" in refused.value.detail

    assert child not in rules.collect_startable_tasks()
    board.set_status(parent, "done")
    assert rules.collect_startable_tasks() == [child]
    assert rules.collect_startable_tasks() == [], "startet genau einmal"
    board.run(child)
    assert [call["task_id"] for call in board.calls] == [child]


def test_altbestand_mit_abhaengigkeit_startet_nicht_von_selbst(board):
    parent, child = board.create(), board.create()
    board._query("INSERT INTO task_links (parent_id, child_id, kind, created_at) VALUES (?, ?, 'blocks', '')", parent, child)
    board.set_status(parent, "done")
    assert rules.collect_startable_tasks() == []


def test_unbekannte_abhaengigkeit_wird_abgelehnt(board):
    with pytest.raises(HTTPException) as refused:
        board.create(depends_on="t-fehlt")
    assert refused.value.status_code == 422


def test_wiederholung_legt_kopien_an_bis_zum_archivieren(board):
    source = board.create(title="Tagesbericht", cron_schedule="0 9 * * *", require_hitl=True, cost_limit_eur=2)
    soon = datetime.datetime.now(datetime.timezone.utc)
    assert rules.collect_startable_tasks(soon) == []

    first = rules.collect_startable_tasks(soon + datetime.timedelta(days=1))
    assert len(first) == 1 and first[0] != source
    copy = board.task(first[0])
    assert (copy["title"], copy["block_kind"], copy["status"]) == ("Tagesbericht", "approval", "todo")

    assert rules.collect_startable_tasks(soon + datetime.timedelta(days=2)) == [], "letzter Lauf ist noch offen"
    board.set_status(first[0], "done")
    assert len(rules.collect_startable_tasks(soon + datetime.timedelta(days=3))) == 1
    board.set_status(source, "archived")
    assert rules.collect_startable_tasks(soon + datetime.timedelta(days=9)) == []


@pytest.mark.parametrize("month,offset", [(1, "+01:00"), (7, "+02:00")])
def test_neun_uhr_ist_ortszeit(monkeypatch, month, offset):
    monkeypatch.setenv("ARCHON_LOCAL_TZ", "Europe/Berlin")
    after = datetime.datetime(2027, month, 5, 12, tzinfo=datetime.timezone.utc)
    assert rules.next_run("0 9 * * *", after) == f"2027-{month:02d}-06T09:00:00{offset}"


def test_ungueltiger_zeitplan_wird_abgelehnt(board):
    with pytest.raises(HTTPException) as refused:
        board.create(cron_schedule="morgens")
    assert refused.value.status_code == 422


def test_denkaufwand_erreicht_den_modellaufruf(board):
    board.run(board.create(reasoning_effort="high"))
    board.run(board.create())
    assert [call["level"] for call in board.calls] == ["high", "medium"]


def test_anhang_steht_im_auftrag(board, monkeypatch, tmp_path):
    uploads = tmp_path / "agent_workspace" / "uploads"
    uploads.mkdir(parents=True)
    (uploads / "daten.csv").write_text("Anbieter;Preis\nA;12", encoding="utf-8")
    (tmp_path / "geheim.txt").write_text("GEHEIM", encoding="utf-8")
    monkeypatch.setattr(rules, "WORKSPACE_DIR", str(tmp_path))
    board.run(board.create(
        body=f"Vergleiche.\n\n[Datei angehängt: {uploads / 'daten.csv'}]\n[Datei angehängt: {tmp_path / 'geheim.txt'}]"
    ))
    prompt = board.calls[0]["prompt"]
    assert "Anbieter;Preis\nA;12" in prompt
    assert "GEHEIM" not in prompt
    assert "Anhang geheim.txt konnte nicht gelesen werden" in prompt
