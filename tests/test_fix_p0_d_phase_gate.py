"""Fix-D (P0, B1/B9): signierte Delegationskinder am Vor-Dispatch-Gate.

Produzent (HandoffDesk/create_handoff, phase=dispatched) und Konsument
(operations_execution._execute_kanban_task_inner -> require_accepted_handoff)
werden echt aufgerufen; nur Umgebungsabhängigkeiten werden gemockt.

Erwartete Semantik:
  * `dispatched` ist ein gültiger AUFTRAG vor dem Dispatch → LLM-Call läuft;
  * der Auftrag wird dadurch NICHT als Ergebnis quittiert (accept_handoff
    lehnt dispatched weiterhin ab, Status bleibt pending_acceptance);
  * fehlt/manipuliert der Envelope → 0 LLM-Calls, Task blocked;
  * der Standard-Gate (ohne Vor-Dispatch-Flag) lehnt dispatched weiterhin ab.
"""
from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace

import pytest

import core_dispatcher
import archon.core.delegation as delegation
from backend import cancellation, deadlock_supervisor, model_routing, precedent_log
from backend import operations_execution as oe
from backend import graceful_shutdown_coordinator as shutdown_coordinator
from backend.handoff_desk import HandoffDesk


TASK_ID = "fix-d-p0-task"
WORKER = "fix_d_worker"
DELEGATOR = "fix_d_delegator"
CRITERIA = "Bericht liegt als Artefakt vor"
ORDER = "Bitte erstelle den Bericht X"


class _CancelToken:
    def check(self) -> None:
        return None

    def register_task(self, task) -> None:
        return None

    def cancel(self, reason: str = "") -> None:
        return None


def _worker_task(task_id: str = TASK_ID) -> dict:
    return {
        "id": task_id,
        "title": "Delegationskind",
        "body": ORDER,
        "assignee": WORKER,
        "status": "in_progress",
        "model_override": "probe-model",
        "provider_override": "",
        "_delegation_signed": True,
        "_delegation_payload_model": None,
    }


def _install_worker_deps(monkeypatch, *, dispatched_calls, blocked_calls, task=None) -> None:
    """Verdrahtet den echten Worker-Inner-Lauf gegen harmlose Doubles."""
    fake_deps = oe.ExecutionDeps(
        get_active_kanban_db_path=lambda: "",
        get_kanban_connection=lambda **kwargs: None,
        load_kanban_delegation_payload=lambda *a, **k: None,
        sync_to_memory_bridge=lambda *a, **k: None,
        load_profiles_map=lambda: {WORKER: {"id": WORKER, "prompt": "Du bist der Worker."}},
        resolve_task_obsidian_rel=lambda *a, **k: None,
        load_kanban_meta=lambda: {},
    )
    monkeypatch.setattr(
        "backend.kanban_task_store._resolve_deps", lambda supplied=None: supplied if supplied is not None else fake_deps
    )
    monkeypatch.setattr(oe, "_kanban_load_task_sync", lambda task_id: dict(task or _worker_task(task_id)))
    monkeypatch.setattr("backend.kanban_task_store._kanban_autonomy_gate_sync", lambda *a, **k: "continue")
    monkeypatch.setattr("backend.kanban_task_store._kanban_mark_started_sync", lambda *a, **k: None)
    monkeypatch.setattr("backend.kanban_task_store._persist_kanban_result_sync", lambda *a, **k: blocked_calls.append(k))

    async def _fake_dispatch(**kwargs):
        dispatched_calls.append(kwargs)
        return {"status": "success", "content": "Kurzes Ergebnis", "total_tokens": 1}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", _fake_dispatch)
    monkeypatch.setattr(
        "backend.kanban_outcome.get_provider",
        lambda name: SimpleNamespace(broadcast_event=lambda *a, **k: None),
    )
    monkeypatch.setattr(
        cancellation, "get_token", lambda scope: _CancelToken()
    )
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
    monkeypatch.delenv("ARCHON_CROSS_MODEL_VERIFY", raising=False)


def _desk(tmp_path, monkeypatch) -> HandoffDesk:
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "fix-d-p0-handoff-key")
    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "fix-d-p0-delegation-key")
    desk = HandoffDesk(db_path=str(tmp_path / "handoffs.db"))
    monkeypatch.setattr("backend.handoff_desk.handoff_desk", desk)
    return desk


def _run_worker() -> dict:
    return asyncio.run(oe._execute_kanban_task_inner(TASK_ID, lease_token="probe-lease"))


def test_signed_dispatched_order_reaches_real_dispatch(tmp_path, monkeypatch):
    """B1/B9 rot: der signierte Auftrag muss zum echten LLM-Call durchgelassen werden."""
    desk = _desk(tmp_path, monkeypatch)
    created = desk.create_handoff(
        TASK_ID, DELEGATOR, WORKER,
        {"result": ORDER, "status": "delegated"},
        CRITERIA,
        trace_id="trace-fix-d-1", session_id="session-fix-d-1", phase="dispatched",
    )
    assert desk.verify_payload_hash(created["handoff_id"]) is True
    dispatched, blocked = [], []
    _install_worker_deps(monkeypatch, dispatched_calls=dispatched, blocked_calls=blocked)

    result = _run_worker()

    assert len(dispatched) == 1, f"Vor-Dispatch-Gate blockiert den signierten Auftrag: {result} / {blocked}"
    assert dispatched[0]["agent_id"] == WORKER
    assert not any(
        str(item.get("verdict", {}).get("block_kind") or "") == "handoff_not_accepted"
        for item in blocked
    ), blocked


def test_dispatched_order_is_never_quittiert_as_result(tmp_path, monkeypatch):
    """Ein durchgelassener Auftrag bleibt unquittiert; result-Envelopes erst nach Abschluss."""
    desk = _desk(tmp_path, monkeypatch)
    created = desk.create_handoff(
        TASK_ID, DELEGATOR, WORKER,
        {"result": ORDER, "status": "delegated"}, CRITERIA, phase="dispatched",
    )
    hid = created["handoff_id"]
    dispatched, blocked = [], []
    _install_worker_deps(monkeypatch, dispatched_calls=dispatched, blocked_calls=blocked)

    _run_worker()

    assert len(dispatched) == 1
    assert desk.get_handoff(hid)["status"] == "pending_acceptance"
    refused = desk.accept_handoff(hid, WORKER)
    assert refused["status"] == "error"
    assert "phase" in refused["message"].lower() or "dispatched" in refused["message"].lower()
    result_envelope = desk.create_handoff(
        TASK_ID, WORKER, DELEGATOR,
        {"result": "Bericht X erstellt", "status": "done"}, CRITERIA,
        phase="result", reply_to=hid,
    )
    assert desk.accept_handoff(result_envelope["handoff_id"], DELEGATOR)["status"] == "accepted"


def test_missing_or_tampered_envelope_blocks_without_llm_call(tmp_path, monkeypatch):
    """Negativsignal: ohne/gueltigkeitswidrigem Envelope bleibt der Gate hart."""
    desk = _desk(tmp_path, monkeypatch)
    dispatched, blocked = [], []

    # 1) Kein Envelope angelegt.
    _install_worker_deps(monkeypatch, dispatched_calls=dispatched, blocked_calls=blocked)
    missing = _run_worker()
    assert dispatched == []
    assert missing.get("blocked") == "handoff_not_accepted"

    # 2) Vorhandener, aber manipulierter Envelope.
    created = desk.create_handoff(
        TASK_ID, DELEGATOR, WORKER,
        {"result": ORDER, "status": "delegated"}, CRITERIA, phase="dispatched",
    )
    with desk._get_conn() as conn:
        conn.execute(
            "UPDATE agent_handoffs SET deliverables_json=? WHERE id=?",
            (json.dumps({"result": "TAMPERED", "status": "done"}), created["handoff_id"]),
        )
        conn.commit()
    tampered = _run_worker()
    assert dispatched == []
    assert tampered.get("blocked") == "handoff_not_accepted"


def test_default_gate_still_treats_dispatched_as_non_result(tmp_path, monkeypatch):
    """Ohne Vor-Dispatch-Flag bleibt dispatched eine unzulaessige Quittierung (M6)."""
    from backend.handoff_desk import require_accepted_handoff

    desk = _desk(tmp_path, monkeypatch)
    created = desk.create_handoff(
        "fix-d-default-gate", DELEGATOR, WORKER,
        {"result": ORDER, "status": "delegated"}, CRITERIA, phase="dispatched",
    )
    gate = require_accepted_handoff("fix-d-default-gate", WORKER, desk=desk, require_envelope=True)
    assert gate["allowed"] is False
    assert "dispatched" in str(gate["reason"]).lower()
    assert desk.get_handoff(created["handoff_id"])["status"] == "pending_acceptance"
