# -*- coding: utf-8 -*-
"""IB-Integrationswelle: Handoffs H14-H25 + echte Regressions (rot -> gruen).

Keine Gate-Lockerung, kein skip/xfail. Alle Tests laufen mit
``.venv/Scripts/python.exe -m pytest tests/test_fix_ib_ssot.py``.
"""
from __future__ import annotations

import asyncio
import inspect
import json
import os
import sqlite3
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

WORKER = "ib_test_worker"
TASK_ID = "ib-test-task"
CRITERIA = "Bericht liegt als Artefakt vor"


def _worker_setup(monkeypatch, dispatched, *, profile=None):
    """Minimaler, echter Worker-Durchlauf mit harmlosen Umgebungs-Doubles."""
    import core_dispatcher
    import backend.operations_execution as oe
    import backend.graceful_shutdown_coordinator as shutdown_coordinator
    from backend import cancellation, deadlock_supervisor, model_routing, precedent_log
    import archon.core.delegation as delegation

    prof = profile or {"id": WORKER, "name": "IB Rollenname", "category": "7. Tech", "prompt": "Basis"}
    deps = oe.ExecutionDeps(
        get_active_kanban_db_path=lambda: "",
        get_kanban_connection=lambda **kw: None,
        load_kanban_delegation_payload=lambda *a, **k: None,
        sync_to_memory_bridge=lambda *a, **k: None,
        load_profiles_map=lambda: {WORKER: prof},
        resolve_task_obsidian_rel=lambda *a, **k: None,
        load_kanban_meta=lambda: {},
    )
    monkeypatch.setattr("backend.kanban_task_store._resolve_deps", lambda supplied=None: supplied if supplied is not None else deps)
    task = {
        "id": TASK_ID, "title": "IB Auftrag", "body": "Bitte Bericht erstellen",
        "assignee": WORKER, "status": "in_progress", "model_override": "probe-model",
        "provider_override": "", "_delegation_signed": False, "_delegation_payload_model": None,
    }
    monkeypatch.setattr(oe, "_kanban_load_task_sync", lambda tid: dict(task))
    monkeypatch.setattr("backend.kanban_task_store._kanban_autonomy_gate_sync", lambda *a, **k: "continue")
    monkeypatch.setattr("backend.kanban_task_store._kanban_mark_started_sync", lambda *a, **k: None)
    monkeypatch.setattr("backend.kanban_task_store._persist_kanban_result_sync", lambda *a, **k: None)
    monkeypatch.setattr("backend.kanban_task_store._merge_task_meta_facts", lambda *a, **k: None)
    monkeypatch.setattr("backend.kanban_outcome.get_provider", lambda name: SimpleNamespace(broadcast_event=lambda *a, **k: None))

    async def _dispatch(**kwargs):
        dispatched.append(kwargs)
        return {"status": "success", "content": "Kurzes Ergebnis", "total_tokens": 1}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", _dispatch)

    class _Token:
        def check(self): return None
        def register_task(self, task): return None
        def cancel(self, reason=""): return None

    monkeypatch.setattr(cancellation, "get_token", lambda scope: _Token())
    monkeypatch.setattr(
        deadlock_supervisor, "deadlock_supervisor",
        SimpleNamespace(heartbeat=lambda *a, **k: True, release_lease=lambda *a, **k: True),
    )
    monkeypatch.setattr(
        shutdown_coordinator, "graceful_shutdown_coordinator",
        SimpleNamespace(register_task=lambda **k: None, unregister_task=lambda *a: None),
    )
    monkeypatch.setattr(
        delegation, "build_dispatch_soul_context",
        lambda *a, **k: {"pin_ok": True, "inventory_known": True, "tier": "compact", "text": ""},
    )
    monkeypatch.setattr(model_routing, "is_enabled", lambda: False)
    monkeypatch.setattr(precedent_log, "find_matching_precedents", lambda *a, **k: [])
    monkeypatch.setattr(precedent_log, "format_precedents_for_prompt", lambda *a, **k: "")
    return oe


# ---------------------------------------------------------------- H14 / H15
def test_h14_single_verifier_no_duplicate_qa_dispatch(monkeypatch):
    """Ein Task = genau EIN kostenpflichtiger Writer-Dispatch."""
    import backend.operations_execution as oe

    dispatched = []
    oe = _worker_setup(monkeypatch, dispatched)
    asyncio.run(oe._execute_kanban_task_inner(TASK_ID))
    assert len(dispatched) == 1, f"QA-Verifier verdoppelt Calls: {[c.get('agent_id') for c in dispatched]}"


def test_h15_worker_role_comes_from_profile_ssot_not_category(monkeypatch):
    """Die Fachdomaene ist kein Rollenname (Profile-SSOT ist die Quelle)."""
    import backend.operations_execution as oe

    dispatched = []
    oe = _worker_setup(monkeypatch, dispatched)
    asyncio.run(oe._execute_kanban_task_inner(TASK_ID))
    role = str(dispatched[0].get("role") or "")
    assert role == "IB Rollenname", role
    assert "7. Tech" not in role


# ---------------------------------------------------------------- H16
def test_h16_telegram_prompt_role_is_profile_name():
    src = (ROOT / "archon" / "routers" / "telegram.py").read_text(encoding="utf-8")
    assert "DOMAIN: {prof.get('category')" in src
    assert 'role=prof.get("name") or prof.get("person_name") or ziel' in src
    assert "role=prof.get(\"category\"" not in src


# ---------------------------------------------------------------- H17
def test_h17_dag_trace_end_is_in_finally():
    src = bereich_text("backend/dag_run.py")
    start = src.index("async def _run_dag_locked_with_trace")
    body = src[start:src.index("\nasync def _run_workflow_dag_locked", start)]
    assert "finally:" in body, "Trace-Abschluss haengt nur an except-Zweigen"
    assert "_otel_end(" in body[body.index("finally:"):]


def test_h17_dag_cancel_closes_trace_exactly_once(monkeypatch):
    import backend.dag_run as dag_run

    ended = []

    async def _boom(*args, **kwargs):
        holder = kwargs.get("trace_holder")
        if isinstance(holder, dict):
            holder["trace_id"] = "traj-ib-h17"
        raise RuntimeError("IB Testfehler")

    async def _end(tid, status):
        ended.append((tid, status))

    monkeypatch.setattr(dag_run, "_run_workflow_dag_locked", _boom)
    monkeypatch.setattr(dag_run, "_otel_end", _end)
    with pytest.raises(RuntimeError):
        asyncio.run(dag_run._run_dag_locked_with_trace({}, None, "ib-run", {}, None))
    assert ended == [("traj-ib-h17", "ERROR")], ended


# ---------------------------------------------------------------- H18
def test_h18_every_sse_frame_carries_correlation_id():
    src = bereich_text("archon/routers/chat.py")
    raw = [line for line in src.splitlines() if line.lstrip().startswith('yield f"data:')]
    assert not raw, f"SSE-Frames ohne Korrelation: {len(raw)}"

    from archon.routers.chat import _sse_event_payload
    frame = _sse_event_payload({"type": "delta", "delta": "x"}, "trace-ib-18")
    assert frame["correlation_id"] == "trace-ib-18"


# ---------------------------------------------------------------- H19 / H25
def test_h19_llm_stream_span_has_prompt_version_hash_and_canary():
    src = bereich_text("archon/routers/chat.py")
    assert "_prompt_span_attributes" in src, "Stream-Span verliert Prompt-Provenienz"
    from core_dispatcher import _prompt_span_attributes

    attrs = _prompt_span_attributes({
        "version": "v9", "prompt_hash": "abc123", "is_canary": True,
    })
    assert attrs == {
        "archon.prompt_version": "v9",
        "archon.prompt_hash": "abc123",
        "archon.canary": True,
    }


def test_h25_canary_prompt_is_provable_via_registry_version_and_hash():
    from backend.prompt_registry import PromptRegistry

    ref = PromptRegistry._effective_ref("ib-agent", "CANARY-TEXT", 7, "m", True, 25)
    assert ref["version"] == "7" and ref["prompt_version"] == "7"
    assert ref["is_canary"] is True and ref["canary_percentage"] == 25
    assert ref["prompt_hash"] == __import__("hashlib").sha256(b"CANARY-TEXT").hexdigest()
    from core_dispatcher import _prompt_span_attributes

    attrs = _prompt_span_attributes(ref)
    assert attrs["archon.prompt_version"] == "7"
    assert attrs["archon.prompt_hash"] == ref["prompt_hash"]
    assert attrs["archon.canary"] is True


# ---------------------------------------------------------------- H20
def test_h20_watchdog_alarm_webhook_env_is_separate_from_killswitch():
    src = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert "- N8N_WEBHOOK_URL=${N8N_WEBHOOK_URL:-" in src
    assert "- ARCHON_WATCHDOG_ALARM_WEBHOOK_URL=${ARCHON_WATCHDOG_ALARM_WEBHOOK_URL:-" in src


# ---------------------------------------------------------------- H21
def test_h21_fleet_status_error_mirrors_into_readyz_checks(monkeypatch):
    import archon.services.background_loops as loops
    from archon.services.health_probes import run_readiness_sync_checks

    monkeypatch.setattr(
        loops, "_FLEET_STATUS",
        {"status": "error", "error": "docker_inventory_unavailable", "ts": 0.0},
        raising=False,
    )
    with sqlite3.connect(":memory:") as conn:
        problems = run_readiness_sync_checks(lambda: conn)
    assert any("fleet_healing" in p for p in problems), problems
    assert any("docker_inventory_unavailable" in p for p in problems), problems


# ---------------------------------------------------------------- H22
def test_h22_unauthenticated_calendar_push_is_401(monkeypatch):
    import sys as _sys
    import archon.routers.operations_calendar as facade
    from fastapi import HTTPException
    from backend.calendar_http_integrations import receive_calendar_push_webhook

    monkeypatch.setattr(
        facade.operations_calendar, "handle_webhook_push",
        lambda **kw: {"matched": True, "authenticated": False, "status": "success"},
    )

    class _Req:
        headers = {}
        async def body(self): return b""

    with pytest.raises(HTTPException) as exc:
        asyncio.run(receive_calendar_push_webhook(_Req(), validationToken=None))
    assert exc.value.status_code == 401


# ---------------------------------------------------------------- H23 / H24
def test_h23_org_aliases_have_source_evidence():
    org = json.loads((ROOT / "config" / "org_hierarchy.json").read_text(encoding="utf-8"))
    assert org["aliases"]["lisa"] == "aggregation_lisa"
    for handle in ("synthese", "aggregation", "aggregator"):
        assert org["aliases"][handle] == "!UNKNOWN_AGENT!"
    src = (ROOT / "backend" / "agent_aliases.py").read_text(encoding="utf-8")
    assert 'UNKNOWN_AGENT_ID = "!UNKNOWN_AGENT!"' in src


def test_h24_supervisor_chain_matches_canonical_ssot():
    org = json.loads((ROOT / "config" / "org_hierarchy.json").read_text(encoding="utf-8"))
    nodes = {n["id"]: n for n in org["nodes"]}
    assert nodes["default"]["supervisor_id"] == "executive_decision_architect"
    assert not str(nodes["executive_decision_architect"].get("supervisor_id") or "").strip()
    assert nodes["executive_decision_architect"]["approval_principal_ids"] == ["admin"]


# ---------------------------------------------------------------- H26
def test_h26_agent_router_has_no_indentation_error():
    import py_compile

    py_compile.compile(str(ROOT / "backend" / "agent_router.py"), doraise=True)


# ------------------------------------------------------- Regression: Phase-Gate
def test_reg_phase_gate_dispatched_order_is_active_order_not_result(monkeypatch):
    from backend.handoff_desk import HandoffDesk

    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "ib-handoff-key")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        desk = HandoffDesk(db_path=os.path.join(tmp, "h.db"))
        created = desk.create_handoff(
            TASK_ID, "ib-delegator", WORKER,
            {"result": "Auftrag", "status": "delegated"}, CRITERIA,
            phase="dispatched",
        )
        from backend.handoff_desk import require_accepted_handoff

        allowed = require_accepted_handoff(
            TASK_ID, WORKER, desk=desk,
            require_envelope=True, allow_dispatched_order=True,
        )
        assert allowed["allowed"] is True and allowed["reason"] == "active_order"
        assert desk.get_handoff(created["handoff_id"])["status"] == "pending_acceptance"
        refused = desk.accept_handoff(created["handoff_id"], "ib-delegator")
        assert refused["status"] == "error"


# ------------------------------------------------------- Regression: Orphan-Lease
def test_reg_orphan_lease_schema_without_created_at_stays_safe():
    import backend.graceful_shutdown_coordinator as gsc
    import backend.deadlock_supervisor as dl

    monkeypatch = pytest.MonkeyPatch()
    try:
        monkeypatch.setattr(dl.DeadlockSupervisor, "_pid_alive", lambda pid: False)
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            dbp = os.path.join(tmp, "kanban.db")
            with sqlite3.connect(dbp) as conn:
                conn.execute("CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, body TEXT, status TEXT, result TEXT)")
                conn.execute("INSERT INTO tasks (id,title,status) VALUES ('ib-orphan','Alt','in_progress')")
                conn.execute("INSERT INTO tasks (id,title,status) VALUES ('ib-done','Fertig','done')")
            healed = gsc.GracefulShutdownCoordinator()._heal_orphan_tasks(db_path=dbp)
            assert healed == 1, healed
            with sqlite3.connect(dbp) as conn:
                status = conn.execute("SELECT status FROM tasks WHERE id='ib-orphan'").fetchone()[0]
            assert status == "todo"
    finally:
        monkeypatch.undo()


# ------------------------------------------------------- Regression: DAG Pause/Resume
def test_reg_dag_resume_keeps_its_server_trajectory():
    import backend.dag_run as dag_run

    dag_def = {"id": "ib-workflow", "trajectory_id": "traj-from-first-run"}
    assert dag_run._dag_server_trajectory_id(dag_def, "ib-run", allow_stored=True) == "traj-from-first-run"
    # Ohne Resume-Flag bleibt ein Clientwert unvertraeut (fail-closed).
    assert dag_run._dag_server_trajectory_id(dag_def, "ib-run") != "traj-from-first-run"


# ------------------------------------------------------- Regression: Chaos-SLA
def test_reg_chaos_failed_measurement_reports_sla_violation(monkeypatch):
    sys.path.insert(0, str(ROOT / "scripts"))
    import chaos_tester as ct

    monkeypatch.setattr(ct, "RESTART_SLA_S", 0.001)
    tester = ct.ArchonChaosTester(dry_run=False)
    result = tester.test_simulated_container_restart("ib-nonexistent-target", probe_url="")
    assert result["status"] == "failed"
    assert result["sla_violation"] is True


# ------------------------------------------------------- Regression: Shutdown-Checkpoint
def test_reg_checkpoint_without_task_table_is_not_a_silent_failure(monkeypatch):
    import backend.graceful_shutdown_coordinator as gsc

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        for name in ("kanban.db", "state.db", "agent_os.db"):
            sqlite3.connect(os.path.join(tmp, name)).close()
        coord = gsc.GracefulShutdownCoordinator()
        monkeypatch.setattr(
            coord, "_known_db_paths",
            lambda names: [os.path.join(tmp, n) for n in names],
        )
        coord.register_task("ib-slow", "Langlaeufer", total_steps=10, current_step=2)
        checkpoints = coord.checkpoint_remaining_tasks()
        assert len(checkpoints) == 1, checkpoints
        assert checkpoints[0]["task_id"] == "ib-slow"
        assert coord.failed_checkpoints == []
