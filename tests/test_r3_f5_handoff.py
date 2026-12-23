# -*- coding: utf-8 -*-
"""R3/F5 — Negativtests für Handoff-Integrität, HITL-Fail-Closed, Task-Registry.

Diese Datei gehört ausschließlich zu Modul F5. Alle Tests müssen im Working
Tree VOR den F5-Fixes rot sein und danach gemeinsam mit den Tests der Module
F1–F4 grün werden. Es wird nichts gemockt, was den zu prüfenden Effekt selbst
ersetzt: Playbook-Dispatch, Scheduler-SQLite, DAG-Retry und Plugin-Unload
laufen echt (nur externe Provider/Dispatcher werden durch Test-Doubles puffert).
"""
from __future__ import annotations

import ast
import asyncio
import json
import sqlite3
import time
import uuid
from pathlib import Path

import pytest
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return bereich_text(rel)


def _fn_source(rel: str, name: str) -> str:
    tree = ast.parse(_src(rel))
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
            return ast.get_source_segment(_src(rel), node) or ""
    raise AssertionError(f"{name} fehlt in {rel}")


# ---------------------------------------------------------------------------
# 11-01 (HIGH): markierte Kürzung + artefaktreferenzierbarer Volltext
# ---------------------------------------------------------------------------

def test_f5_11_01_playbook_prior_output_is_marked_and_fulltext_persisted(tmp_path, monkeypatch):
    import core_dispatcher
    from backend.playbooks_engine import PlaybooksEngine
    from backend.handoff_desk import TRUNCATION_MARKER_TEMPLATE

    engine = PlaybooksEngine(data_dir=str(tmp_path))
    run_record = {
        "run_id": "run-f5-11-01",
        "status": "queued",
        "steps": [
            {"order": 1, "title": "Schritt-Eins", "rendered_prompt": "Erster Schritt"},
            {"order": 2, "title": "Schritt-Zwei", "rendered_prompt": "Zweiter Schritt"},
        ],
    }
    # execute_run_async aktualisiert einen bereits registrierten Run; der
    # Producer der Produktivroute hat ihn vorher in die Runs-Datei gelegt.
    (tmp_path / "playbooks_runs.json").write_text(
        json.dumps([run_record], ensure_ascii=False), encoding="utf-8"
    )
    prompts: list[str] = []

    async def _fake_dispatch(**kwargs):
        prompts.append(str(kwargs.get("prompt") or ""))
        return {"status": "success", "content": "X" * 4000}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", _fake_dispatch)
    asyncio.run(engine.execute_run_async(run_record))

    runs = json.loads((tmp_path / "playbooks_runs.json").read_text(encoding="utf-8"))
    assert len(runs) == 1, runs
    step1 = runs[0]["steps"][0]
    assert step1["status"] == "completed"
    assert "gekürzt" in step1["output"], "Kürzung ohne sichtbaren Marker"
    assert "playbook:run-f5-11-01/step1" in step1["output"], "Marker ohne Artefaktreferenz"
    assert len(step1.get("output_full") or "") == 4000, "Volltext nicht im Run-Record abgelegt"
    assert len(prompts) == 2
    assert "gekürzt" in prompts[1], "Vorergergebnis unmarkiert in den Folge-Prompt injiziert"
    assert "playbook:run-f5-11-01/step1" in prompts[1]
    # Der Marker ist ein Bestandteil des 800-Zeichen-Budgets, kein Anhang.
    assert len(prompts[1].split("Vorherige Playbook-Ergebnisse:\n", 1)[1].split("\n\nAktueller Schritt:", 1)[0]) <= 800
    assert TRUNCATION_MARKER_TEMPLATE.split("{")[0] in prompts[1]


# ---------------------------------------------------------------------------
# 11-02 (HIGH): fehlende/werfende Decision-Factory ⇒ blocked + Alarm + kein Replay
# ---------------------------------------------------------------------------

@pytest.fixture
def hitl_event_db(tmp_path, monkeypatch):
    import backend.workflow_scheduler as ws

    db = tmp_path / "hitl_schedules.db"
    monkeypatch.setattr(ws, "SCHEDULES_DB_PATH", str(db))
    ws.init_schedules_db()
    conn = sqlite3.connect(str(db))
    conn.execute(
        "INSERT INTO workflow_schedules "
        "(id, template_id, title, enabled, trigger_type, watchdog_keyword, created_at, tenant_id) "
        "VALUES ('s-f5', 'wf_template', 'F5 HITL', 1, 'any_event', '', '2026-01-01T00:00:00+00:00', ?)",
        ("f5-tenant",),
    )
    conn.commit()
    conn.close()
    ws.upsert_event_policy("calendar", "workflow", "require_hitl")
    return ws


def _dispatch_hitl_event(ws, tenant: str):
    # Der Scheduler ist mandantengetrennt: die Test-Schedule wird auf den
    # isolierten Test-Mandanten gebunden, bevor der Event dispatched wird.
    conn = sqlite3.connect(ws._resolve_schedules_db_path())
    conn.execute("UPDATE workflow_schedules SET tenant_id = ?", (tenant,))
    conn.commit()
    conn.close()
    return ws.dispatch_workflow_event(
        source="calendar", event_type="f5_hitl_probe", title="F5", summary="F5 HITL",
        tenant_id=tenant,
    )


def test_f5_11_02_missing_decision_factory_blocks_event_and_replay(hitl_event_db, monkeypatch):
    import backend.metrics_collector as metrics
    import archon.core.permissions as perms

    ws = hitl_event_db
    tenant = "f5-tenant-" + uuid.uuid4().hex[:6]
    monkeypatch.setattr(perms, "get_decision_factory", lambda: None)
    result = _dispatch_hitl_event(ws, tenant)

    assert result["status"] not in ("awaiting_hitl", "triggered"), result
    assert result["status"] in ("hitl_decision_failed", "blocked"), result
    events = ws.list_workflow_events(tenant_id=tenant)
    assert events and all(e["status"] != "awaiting_hitl" for e in events), events
    assert ("hitl_decision_failed", "CRITICAL", "archon-os") in metrics._EXTERNAL_ALERTS

    replay = ws.replay_workflow_event(result["event_id"], bypass_hitl=True, tenant_id=tenant)
    assert replay.get("status") in ("blocked", "hitl_decision_failed"), replay
    after = ws.list_workflow_events(tenant_id=tenant)
    assert len(after) == len(events), "gesperrtes Replay hat einen neuen Event angelegt"


def test_f5_11_02_throwing_decision_factory_blocks_event(hitl_event_db, monkeypatch):
    import archon.core.permissions as perms

    ws = hitl_event_db
    tenant = "f5-tenant-" + uuid.uuid4().hex[:6]

    def _boom(**_kwargs):
        raise RuntimeError("decision factory exploded")

    monkeypatch.setattr(perms, "get_decision_factory", lambda: _boom)
    result = _dispatch_hitl_event(ws, tenant)
    assert result["status"] in ("hitl_decision_failed", "blocked"), result
    events = ws.list_workflow_events(tenant_id=tenant)
    assert events and events[0]["status"] in ("hitl_decision_failed", "blocked"), events


def test_f5_11_02_replay_requires_stored_decision_id(hitl_event_db, monkeypatch):
    ws = hitl_event_db
    tenant = "f5-tenant-" + uuid.uuid4().hex[:6]

    def _decision(**_kwargs):
        return {"id": "dec-f5-proof", "task_id": "dec-f5-proof"}

    import archon.core.permissions as perms
    monkeypatch.setattr(perms, "get_decision_factory", lambda: _decision)
    result = _dispatch_hitl_event(ws, tenant)
    assert result["status"] == "awaiting_hitl", result
    events = ws.list_workflow_events(tenant_id=tenant)
    assert events[0].get("hitl_decision_id") == "dec-f5-proof", events[0]

    # Legacy-/Manipulationsfall: awaiting_hitl ohne Beleg darf nicht freigegeben werden.
    conn = sqlite3.connect(ws._resolve_schedules_db_path())
    conn.execute("UPDATE workflow_events SET hitl_decision_id = '' WHERE id = ?", (result["event_id"],))
    conn.commit()
    conn.close()
    replay = ws.replay_workflow_event(result["event_id"], bypass_hitl=True, tenant_id=tenant)
    assert replay.get("status") in ("blocked", "hitl_decision_failed"), replay
    conn = sqlite3.connect(ws._resolve_schedules_db_path())
    status = conn.execute(
        "SELECT status FROM workflow_events WHERE id = ?", (result["event_id"],)
    ).fetchone()[0]
    conn.close()
    assert status != "hitl_approved", status


# ---------------------------------------------------------------------------
# R3-07-02: nackte create_task-Stellen → archon.core.task_registry.spawn
# ---------------------------------------------------------------------------

_SPAWN_TARGETS = (
    ("archon/routers/decisions.py", "_resume_decided_workflow", "resume_workflow_run"),
    ("backend/dag_resume.py", "schedule_workflow_resume", "_resume_runner"),
    ("archon/routers/operations_calendar.py", "broadcast_calendar_update", "_send_all"),
    ("backend/plugin_manager.py", "reload_plugin", "on_unload"),
)


@pytest.mark.parametrize("rel,fn_name,coroutine", _SPAWN_TARGETS)
def test_f5_r3_07_02_spawn_replaces_naked_create_task(rel, fn_name, coroutine):
    body = _fn_source(rel, fn_name)
    assert "create_task" not in body, f"nackter create_task in {rel}:{fn_name}"
    assert "spawn(" in body, f"task_registry.spawn fehlt in {rel}:{fn_name}"
    assert "name=" in body, f"Task-Name fehlt in {rel}:{fn_name}"
    assert coroutine in body


def test_f5_r3_07_02_dag_resume_route_delegates_to_guarded_helper():
    """Der Resume-Router legt keinen eigenen Hintergrund-Task an, sondern
    delegiert an backend/dag_resume.schedule_workflow_resume — genau den Pfad,
    der spawn() und den Failure-Callback (_on_resume_done) traegt.

    Historie: der direkte spawn(resume_workflow_run(...))-Fallback wurde in
    Commit 654d8dec entfernt, weil er ein nicht importiertes Symbol aufrief.
    Ein neuer, zweiter Task-Pfad im Router wuerde die Callback-Garantie
    (Run faellt bei Fehlern auf 'failed' statt ewig 'running') umgehen.
    """
    body = _fn_source("archon/routers/v2_capabilities.py", "api_v2_workflow_dag_resume")
    assert "create_task" not in body, "nackter Task im Resume-Router"
    assert "spawn(" not in body, "kein zweiter, ungesicherter Task-Pfad im Router"
    assert "schedule_workflow_resume(" in body, "Router muss an den gesicherten Helper delegieren"


def test_f5_r3_07_02_dag_resume_keeps_done_callback():
    body = _fn_source("backend/dag_resume.py", "schedule_workflow_resume")
    assert "_on_resume_done" in body, "Resume-Failure-Callback darf nicht verloren gehen"
    assert "add_done_callback(_on_resume_done)" in body


def test_f5_r3_07_02_plugin_unload_is_awaited_with_timeout(monkeypatch):
    import backend.plugin_manager as pm_mod

    events: list[str] = []

    class _Plugin:
        enabled = True
        plugin_dir = "fake-plugin-dir"

        async def on_unload(self):
            await asyncio.sleep(0)
            events.append("unload")

    manager = pm_mod.PluginManager.__new__(pm_mod.PluginManager)
    manager.plugins = {"fake": _Plugin()}
    manager._states = {}
    monkeypatch.setattr(manager, "_save_states", lambda: None)
    monkeypatch.setattr(manager, "load_plugin_from_dir", lambda _p: events.append("load"))

    manager.reload_plugin("fake")
    assert events == ["unload", "load"], "on_unload wurde nicht vor dem Entladen abgewartet"
    body = _fn_source("backend/plugin_manager.py", "reload_plugin")
    assert "wait_for" in body, "on_unload braucht ein hartes Timeout"


def test_f5_r3_07_02_plugin_unload_timeout_is_bounded(monkeypatch):
    import backend.plugin_manager as pm_mod

    monkeypatch.setattr(pm_mod, "PLUGIN_UNLOAD_TIMEOUT_SEC", 0.05)

    class _HangingPlugin:
        enabled = True
        plugin_dir = "hang-plugin-dir"

        async def on_unload(self):
            await asyncio.sleep(5.0)

    manager = pm_mod.PluginManager.__new__(pm_mod.PluginManager)
    manager.plugins = {"hang": _HangingPlugin()}
    manager._states = {}
    monkeypatch.setattr(manager, "_save_states", lambda: None)
    monkeypatch.setattr(manager, "load_plugin_from_dir", lambda _p: None)

    started = time.monotonic()
    manager.reload_plugin("hang")
    assert time.monotonic() - started < 2.0, "on_unload blockiert unbegrenzt"


# ---------------------------------------------------------------------------
# MED: Status-Positivliste, allowed-Default, Retry-/Token-Caps
# ---------------------------------------------------------------------------

def test_f5_11_03_delegated_is_not_an_acceptable_result_status(tmp_path):
    from backend.handoff_desk import HandoffDesk, _ACCEPTABLE_RESULT_STATUSES

    assert "delegated" not in _ACCEPTABLE_RESULT_STATUSES
    desk = HandoffDesk(db_path=str(tmp_path / "handoffs.db"))
    created = desk.create_handoff(
        task_id="t-f5-delegated", from_agent="origin", to_agent="receiver",
        deliverables={"result": "Ein echter, fertiger Text — kein Auftrag", "status": "delegated"},
        acceptance_criteria="Anderes Kriterium als der Auftragstext",
    )
    accepted = desk.accept_handoff(created["handoff_id"], "receiver")
    assert accepted["status"] == "error", accepted
    assert "handoff_status_not_acceptable" in accepted["message"], accepted


def test_f5_med_missing_allowed_key_fails_closed(monkeypatch):
    import backend.dag_execution as de
    import backend.trajectory_budget as tb
    import core_dispatcher

    async def _must_not_dispatch(**_kwargs):
        raise AssertionError("Dispatch ohne 'allowed' darf nie starten")

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", _must_not_dispatch)
    monkeypatch.setattr(tb, "reserve_tokens", lambda *_a, **_kw: {})
    node = {"id": "n-f5", "_trajectory_id": "traj-f5", "agent_id": "a"}
    out, blocked = asyncio.run(
        de._dispatch_with_node_budget(node, {"input_tokens": 10}, "model-x")
    )
    assert blocked is True, out
    assert out.get("error") == "TRAJECTORY_TOKEN_CAP", out


def test_f5_med_max_retries_clamped_at_two(monkeypatch):
    import backend.dag_execution as de

    calls: list[int] = []

    async def _always_error(_node, _upstream):
        calls.append(1)
        return {"status": "error", "error": "provider_down", "node_id": "n-f5"}

    monkeypatch.setattr(de.random, "uniform", lambda _a, _b: 0.0)
    monkeypatch.setattr("backend.dag_node_results._enqueue_dag_node_dlq", lambda *_a, **_kw: None)
    out = asyncio.run(de._exec_with_retry_and_timeout(
        _always_error, {"id": "n-f5", "max_retries": 5}, {}
    ))
    assert out.get("status") == "error"
    assert len(calls) == 3, f"max_retries 5 darf höchstens 2 Wiederholungen auslösen: {len(calls)}"


def test_f5_med_clamp_max_tokens_matches_hop_cap_discipline(tmp_path):
    import backend.trajectory_budget as tb

    assert tb.clamp_max_tokens(None) == 0
    assert tb.clamp_max_tokens(0) == 0
    assert tb.clamp_max_tokens(-10) == 0
    assert tb.clamp_max_tokens(tb.DEFAULT_MAX_TOKENS + 1) == tb.DEFAULT_MAX_TOKENS
    assert tb.clamp_max_tokens(5000) == 5000

    db = str(tmp_path / "trajectory.db")
    created = tb.ensure_trajectory(
        "traj-f5-token-cap", "ticket-f5", max_tokens=10_000_000, db_path=db
    )
    assert created["max_tokens"] == tb.DEFAULT_MAX_TOKENS, created
