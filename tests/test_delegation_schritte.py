"""Verhalten der zerlegten Delegation, das beim Umbau leicht verloren geht."""
from __future__ import annotations

import asyncio
import sqlite3

import pytest

from archon.core import delegation


def _run(**changes):
    run = delegation._read_delegation_request(
        "default", {"ziel_agent": "ziel", "auftrag": "Prüfen"}, "origin"
    )
    run.ziel, run.tid, run.child_task_id = "ziel", "traj-1", "t-1"
    for key, value in changes.items():
        setattr(run, key, value)
    return run


def test_abgelehnte_delegation_verbraucht_keinen_hop(monkeypatch):
    import backend.trajectory_budget as tb

    hops: list[object] = []
    monkeypatch.setattr(tb, "reserve_hop", lambda *a, **k: hops.append(a) or {"allowed": True})
    monkeypatch.setattr(delegation, "_check_delegation_permission", lambda *_a: (False, "nein"))
    with pytest.raises(delegation._DelegationRejected) as info:
        delegation._authorize_delegation(_run())
    assert "Grund: nein" in str(info.value.receipt)
    assert hops == []


def test_task_id_gilt_erst_nach_dem_commit(tmp_path, monkeypatch):
    import backend.operations_api as ops

    db = tmp_path / "kanban.db"
    with sqlite3.connect(db) as conn:  # task_events fehlt: zweiter INSERT scheitert
        conn.execute(
            "CREATE TABLE tasks (id, title, body, assignee, status, priority, created_by, "
            "created_at, started_at, model_override, project_id, block_kind)"
        )
    monkeypatch.setattr(ops, "_get_kanban_connection", lambda: sqlite3.connect(db))
    monkeypatch.setattr("archon.core.delegation_start._delegation_autonomy", lambda: "manual")
    run = _run()
    with pytest.raises(sqlite3.OperationalError):
        delegation._insert_delegation_task(run)
    assert run.task_id is None
    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT count(*) FROM tasks").fetchone()[0] == 0


def test_projektpfad_bleibt_nach_abgebrochenem_export(tmp_path, monkeypatch):
    import backend.post_task_pipeline as pipeline

    async def _voll(**_kwargs):
        raise OSError("voll")

    monkeypatch.setattr("archon.core.delegation_result.OPT_DATA_DIR", str(tmp_path))
    monkeypatch.setattr("archon.core.delegation_store._get_obsidian_vault_dir", lambda: str(tmp_path / "vault"))
    monkeypatch.setattr(delegation, "mc_get_parent_context_sqlite", lambda _tid: (None, None))
    monkeypatch.setattr("archon.core.delegation_result.mc_get_parent_context_sqlite", lambda _tid: (None, None))
    monkeypatch.setattr("archon.core.delegation_result._persist_delegation_result_async", _voll)
    monkeypatch.setattr(pipeline, "project_folder_name", lambda _task: "ordner")
    name, pfad = asyncio.run(delegation._export_delegation_to_vault(
        task_id="t-1", clean_tid="t-1", prof_id="ziel", status="done",
        result="Text", final_title="Titel", parent_pid=None,
    ))
    assert name is None
    assert pfad == str(tmp_path / "vault" / "01_PROJEKTE" / "ordner")
