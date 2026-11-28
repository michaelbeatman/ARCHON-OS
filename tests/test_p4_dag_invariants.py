# -*- coding: utf-8 -*-
"""P4-B — Invarianten der DAG-Engine (rot-vor-grün, lokal, ohne Live-Board).

Alle Tests sind bewusst SYNC mit ``asyncio.run`` geschrieben: der CI-Venv
enthält kein pytest-asyncio. Ein noop-Executor verhindert LLM-Kosten; es werden
keine HITL-Decisions erzeugt (die Decision-Factory ist ohne main-Import nicht
registriert). Jeder Test nutzt eine eigene Temp-DB und eine eigene run_id.
"""

from __future__ import annotations

import asyncio
import os
import tempfile
import uuid
from typing import Any, Dict, List

import pytest

from backend.workflow_dag_runner import (
    get_workflow_run,
    resume_workflow_run,
    run_workflow_dag,
)

TENANT_A = "p4b-tenant-a"
TENANT_B = "p4b-tenant-b"


def _db() -> str:
    handle, path = tempfile.mkstemp(prefix="p4b_dag_", suffix=".db")
    os.close(handle)
    os.unlink(path)
    return path


def _rid(prefix: str) -> str:
    return f"p4b-{prefix}-{uuid.uuid4().hex[:10]}"


def _dag(*nodes: Dict[str, Any], budget: float = 10.0) -> Dict[str, Any]:
    return {
        "id": "p4b-dag",
        "max_budget_eur": budget,
        "nodes": list(nodes),
    }


async def _noop_executor(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
    return {"status": "success", "content": f"ok:{node['id']}"}


def test_p4b_cycle_fails_instead_of_hanging():
    """Ein Zyklus muss als `failed` enden — nicht in einer Endlosschleife stehen."""
    db = _db()
    seen: List[str] = []

    async def _exec(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
        seen.append(node["id"])
        return {"status": "success", "content": "ok"}

    async def _flow() -> Dict[str, Any]:
        dag = _dag(
            {"id": "a", "type": "agent", "depends_on": ["b"]},
            {"id": "b", "type": "agent", "depends_on": ["a"]},
        )
        return await asyncio.wait_for(
            run_workflow_dag(
                dag, executor_fn=_exec, run_id=_rid("cycle"), db_path=db, tenant_id=TENANT_A
            ),
            timeout=10.0,
        )

    result = asyncio.run(_flow())
    assert result["status"] == "failed", result
    assert "Zyklus" in str(result.get("error") or "") + str(result.get("errors") or ""), result
    assert seen == [], "Kein Node darf bei einem erkannten Zyklus starten"


def test_p4b_unknown_dependency_fails():
    """Eine unbekannte Abhängigkeit ist ein harter Planfehler (fail-closed)."""
    db = _db()
    seen: List[str] = []

    async def _exec(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
        seen.append(node["id"])
        return {"status": "success", "content": "ok"}

    async def _flow() -> Dict[str, Any]:
        dag = _dag({"id": "n1", "type": "agent", "depends_on": ["does-not-exist"]})
        return await asyncio.wait_for(
            run_workflow_dag(
                dag, executor_fn=_exec, run_id=_rid("unknown-dep"), db_path=db, tenant_id=TENANT_A
            ),
            timeout=10.0,
        )

    result = asyncio.run(_flow())
    assert result["status"] == "failed", result
    detail = str(result.get("error") or "") + " " + str(result.get("errors") or "")
    assert ("Unknown dependency" in detail or "Unbekannte Abhängigkeit" in detail), result
    assert seen == []


def test_p4b_double_resume_is_prevented():
    """Ein zweites Resume nach Abschluss darf den Run nicht erneut starten."""
    db = _db()
    rid = _rid("double-resume")
    calls: List[str] = []

    async def _exec(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
        calls.append(node["id"])
        return {"status": "success", "content": f"ok:{node['id']}"}

    dag = _dag(
        {"id": "n1", "type": "agent"},
        {"id": "g1", "type": "gate", "depends_on": ["n1"]},
    )

    async def _flow() -> Dict[str, Any]:
        first = await run_workflow_dag(
            dag, executor_fn=_exec, run_id=rid, db_path=db, tenant_id=TENANT_A
        )
        assert first["status"] == "paused", first
        approved = await resume_workflow_run(
            rid, gate_approvals={"g1": True}, executor_fn=_exec,
            db_path=db, tenant_id=TENANT_A,
        )
        assert approved["status"] in ("success", "completed"), approved
        return await resume_workflow_run(
            rid, gate_approvals={"g1": True}, executor_fn=_exec,
            db_path=db, tenant_id=TENANT_A,
        )

    second = asyncio.run(_flow())
    assert second.get("status") == "skipped" or second.get("reason") == "durable_claim_not_acquired", second
    assert calls.count("n1") == 1, f"Node wurde doppelt ausgeführt: {calls}"


def test_p4b_cross_tenant_access_is_blocked():
    """Ein Run aus Mandant A ist unter Mandant B unsichtbar und nicht resumierbar."""
    db = _db()
    rid = _rid("tenant")

    async def _create() -> Dict[str, Any]:
        return await run_workflow_dag(
            _dag({"id": "n1", "type": "agent"}),
            executor_fn=_noop_executor, run_id=rid, db_path=db, tenant_id=TENANT_A,
        )

    created = asyncio.run(_create())
    assert created["status"] in ("success", "completed"), created

    assert get_workflow_run(rid, db_path=db, tenant_id=TENANT_A) is not None
    assert get_workflow_run(rid, db_path=db, tenant_id=TENANT_B) is None

    async def _foreign_resume() -> Dict[str, Any]:
        return await resume_workflow_run(
            rid, gate_approvals={}, executor_fn=_noop_executor,
            db_path=db, tenant_id=TENANT_B,
        )

    with pytest.raises(KeyError):
        asyncio.run(_foreign_resume())
    assert get_workflow_run(rid, db_path=db, tenant_id=TENANT_A) is not None


def test_p4b_per_run_lock_blocks_parallel_execution():
    """Ein zweiter Aufruf derselben run_id erhält `already_running`."""
    db = _db()
    rid = _rid("lock")
    release = asyncio.Event()
    started = asyncio.Event()

    async def _blocking(node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
        started.set()
        await release.wait()
        return {"status": "success", "content": "ok"}

    async def _flow() -> Any:
        first = asyncio.create_task(
            run_workflow_dag(
                _dag({"id": "n1", "type": "agent"}), executor_fn=_blocking,
                run_id=rid, db_path=db, tenant_id=TENANT_A,
            )
        )
        await asyncio.wait_for(started.wait(), timeout=5.0)
        second = await asyncio.wait_for(
            run_workflow_dag(
                _dag({"id": "n1", "type": "agent"}), executor_fn=_blocking,
                run_id=rid, db_path=db, tenant_id=TENANT_A,
            ),
            timeout=5.0,
        )
        release.set()
        first_result = await asyncio.wait_for(first, timeout=10.0)
        return second, first_result

    second, first_result = asyncio.run(_flow())
    assert second["status"] == "already_running", second
    assert first_result["status"] in ("success", "completed"), first_result
