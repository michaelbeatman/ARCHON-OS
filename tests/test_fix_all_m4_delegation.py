"""M4 (Delegation/Handoff/Trajectory) — Fix-All 29.11.2026.

Jeder Test ruft eine echte Produktivfunktion (ggf. ueber monkeypatch), keine
reinen Quelltext-Pruefungen. ROT vor dem Patch, GRUEN danach.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import threading
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

import core_dispatcher as cd
import views_core
from archon.core import delegation as dlg
from archon.core import delegation_identity as did
from archon.core import delegation_lifecycle as dlife
from archon.core import delegation_trajectory as dtraj
from archon.routers import brain as brain_router
from archon.routers import chat as chat_router
from archon.routers import context_help as ch
from archon.routers import context_packages as cp
from archon.routers import mission_control as mc
from archon.routers import prompts as prompts_router
from backend import dag_persistence as dagp
from backend import dag_run as dagr
from backend import handoff_desk as hd
from backend import trajectory_budget as tb


# ---------------------------------------------------------------- M4-01 (D02 HIGH)
def test_settle_error_quits_fail_closed(monkeypatch):
    """settle()->status=error muss Dispatcher-Ergebnis + SSOT-Pause ausloesen."""
    marked = {}

    def _mark(res, detail, agent_id=""):
        marked["detail"] = detail
        marked["agent"] = agent_id
        res["status"] = "error"
        res["error_code"] = "BUDGET_SETTLEMENT_FAILED"

    monkeypatch.setattr(cd, "_mark_budget_settlement_failed", _mark)
    res = {"status": "ok"}
    assert cd._settle_confirmed(res, {"status": "error", "reason": "db down"}, "agent-x") is False
    assert res["status"] == "error"
    assert res["error_code"] == "BUDGET_SETTLEMENT_FAILED"
    assert marked == {"detail": "db down", "agent": "agent-x"}
    assert cd._settle_confirmed({"status": "ok"}, {"status": "settled"}, "agent-x") is True


# ---------------------------------------------------------------- M4-02 (D02 HIGH)
def test_unknown_taint_is_fail_closed(monkeypatch):
    marked = []
    monkeypatch.setattr(
        "backend.session_taint_guard.mark_session_tainted",
        lambda session, *, source, reason: marked.append((session, source, reason)),
    )
    reason = dlg._inherit_parent_taint("parent-sess", "child-sess", "unknown")
    assert marked and marked[0][1] == "taint_unknown_fail_closed"
    assert reason and "parent-sess" in reason


# ---------------------------------------------------------------- M4-03 (D02 MED)
def test_chain_registry_hard_cap(monkeypatch):
    monkeypatch.setattr(dtraj, "_MAX_TRACKED_CHAINS", 1)
    monkeypatch.setattr(dtraj, "_DELEGATION_CHAIN_BY_SESSION", {})
    monkeypatch.setattr(dtraj, "_TRAJECTORY_ACTIVE", set())
    monkeypatch.setattr(dtraj, "_CHAIN_TASK_BY_TRAJECTORY", {})
    dtraj._put_chain("t-1", ("a",))
    with pytest.raises(RuntimeError, match="REGISTRY_FULL"):
        dtraj._put_chain("t-2", ("b",))
    assert len(dtraj._DELEGATION_CHAIN_BY_SESSION) <= 1


# ---------------------------------------------------------------- M4-04 (D07 MED)
async def test_idem_io_cancel_has_deadline(monkeypatch):
    gate = threading.Event()
    audits = []

    def _blocking():
        gate.wait(5)
        return "done"

    monkeypatch.setattr(dagp, "_IDEM_CANCEL_TIMEOUT", 0.05)
    monkeypatch.setattr(dagp, "_audit_cancel_persist_failed", lambda detail: audits.append(detail))
    task = asyncio.create_task(dagp._idem_io(_blocking))
    try:
        await asyncio.sleep(0.03)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await asyncio.wait_for(task, 1.0)
    finally:
        gate.set()
    assert audits and "cancel_persist_failed" in audits[0]


# ---------------------------------------------------------------- M4-05 (D08 HIGH)
async def test_delegation_vault_result_capped_and_offloaded(monkeypatch, tmp_path):
    calls = []
    real_to_thread = asyncio.to_thread

    async def _recorded_to_thread(func, *args, **kwargs):
        calls.append(func.__name__)
        return await real_to_thread(func, *args, **kwargs)

    monkeypatch.setattr(dlg.asyncio, "to_thread", _recorded_to_thread)
    out = tmp_path / "result.md"
    written = await dlg._persist_delegation_result_async(
        result_path=str(out), title="Task", task_id="t-1", prof_id="agent",
        status="done", result="X" * 20000,
    )
    assert len(written) < 5000 and "[gekürzt" in written
    assert out.read_text(encoding="utf-8").endswith(written) or written in out.read_text(encoding="utf-8")
    assert any("persist_delegation_result" in name or "write_capped" in name for name in calls)


# ---------------------------------------------------------------- M4-06 (D08 HIGH)
class _FakeUpload:
    def __init__(self, payload: bytes):
        self.payload = payload

    async def read(self, size=-1):
        return self.payload if size < 0 else self.payload[:size]


async def test_context_package_upload_capped():
    with pytest.raises(HTTPException) as exc:
        await cp.read_upload_capped(_FakeUpload(b"X" * 100), limit=10)
    assert exc.value.status_code == 413


# ---------------------------------------------------------------- M4-07 (D08 MED)
def test_vault_file_read_capped(tmp_path):
    p = tmp_path / "big.md"
    p.write_text("A" * 20000, encoding="utf-8")
    content, truncated = views_core._read_capped(str(p), limit=100)
    assert truncated is True
    assert len(content) <= 100 + 200


# ---------------------------------------------------------------- M4-08 (D08 MED)
async def test_help_profile_loaded_off_loop(monkeypatch):
    import builtins

    thread_ids = []

    class _Ctx:
        def __enter__(self):
            thread_ids.append(threading.get_ident())
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return "{}"

    monkeypatch.setattr(ch._os.path, "exists", lambda p: True)
    monkeypatch.setattr(ch._json, "load", lambda fh: {"profiles": [{"id": "default", "system_prompt": "P"}]})
    monkeypatch.setattr(builtins, "open", lambda *a, **kw: _Ctx())
    prof = await ch._load_support_profile_async("default")
    assert prof.get("system_prompt") == "P"
    assert thread_ids and thread_ids[0] != threading.get_ident()


# ---------------------------------------------------------------- M4-09 (D08 MED)
def test_prompt_text_extract_capped(tmp_path):
    p = tmp_path / "big.md"
    p.write_text("B" * 20000, encoding="utf-8")
    text = prompts_router._extract_text_capped(str(p), limit=100)
    assert len(text) <= 100 + 200 and "[gekürzt" in text


# ---------------------------------------------------------------- M4-10 (D08 MED)
def test_mission_control_artifact_capped(tmp_path):
    p = tmp_path / "artifact.txt"
    p.write_text("C" * 20000, encoding="utf-8")
    content, truncated = mc._read_file_content(str(p), limit=100)
    assert truncated is True and len(content) <= 100 + 200


# ---------------------------------------------------------------- M4-11 (D08 MED)
async def test_brain_upload_capped():
    with pytest.raises(HTTPException) as exc:
        await brain_router.read_upload_capped(_FakeUpload(b"X" * 100), limit=10)
    assert exc.value.status_code == 413


# ---------------------------------------------------------------- M4-12 (D08 MED)
async def test_recovery_db_read_off_loop(monkeypatch):
    import backend.operations_api as ops

    thread_ids = []

    class _FakeConn:
        def execute(self, *_a, **_kw):
            thread_ids.append(threading.get_ident())
            return SimpleNamespace(fetchall=lambda: [])

        def close(self):
            pass

    monkeypatch.setattr(ops, "_get_kanban_connection", lambda: _FakeConn())
    rows = await dlife._load_pending_delegation_rows_async()
    assert rows == []
    assert thread_ids and thread_ids[0] != threading.get_ident()


# ---------------------------------------------------------------- M4-13 (D11 HIGH)
def test_accept_handoff_rejects_failed_status(monkeypatch, tmp_path):
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "m4-test-key")
    desk = hd.HandoffDesk(db_path=str(tmp_path / "handoffs.db"))
    env = desk.create_handoff(
        task_id="t-status", from_agent="a", to_agent="b",
        deliverables={"result": "echtes Ergebnis", "status": "blocked"},
        acceptance_criteria="Kriterium", phase="result",
    )
    res = desk.accept_handoff(env["handoff_id"], "b")
    assert res["status"] == "error"
    assert "status" in res["message"].lower()


# ---------------------------------------------------------------- M4-14 (D11 MED)
def test_dispatched_order_requires_criteria(monkeypatch):
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "m4-test-key")
    desk = hd.HandoffDesk(db_path=":memory:")
    item = {
        "phase": "dispatched", "status": "pending_acceptance", "to_agent": "b",
        "acceptance_criteria": "", "trace_id": "", "session_id": "", "correlation_id": "",
    }
    env = hd.HandoffEnvelope.model_validate({
        "task_id": "t", "from_agent": "a", "to_agent": "b",
        "deliverables": {"result": "Auftrag", "status": "delegated", "artifact_path": ""},
        "acceptance_criteria": "", "message_id": "m", "reply_to": "",
        "trace_id": "", "session_id": "", "phase": "dispatched",
    })
    monkeypatch.setattr(desk, "latest_handoff_id_for_task", lambda *_a, **_kw: "h-empty")
    monkeypatch.setattr(desk, "_get_conn", lambda: _FakeConnCtx(item))
    monkeypatch.setattr(desk, "_envelope_from_row", lambda _row: env)
    monkeypatch.setattr(desk, "verify_envelope", lambda *_a: True)
    res = hd.require_accepted_handoff(
        "t", "b", desk=desk, require_envelope=True, allow_dispatched_order=True
    )
    assert res["allowed"] is False and res["reason"] == "handoff_criteria_missing"


class _FakeConnCtx:
    def __init__(self, row):
        self.row = row

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, *_a, **_kw):
        return SimpleNamespace(fetchone=lambda: dict(self.row))


# ---------------------------------------------------------------- M4-15 (D11 MED)
def test_unknown_phase_is_rejected(monkeypatch, tmp_path):
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "m4-test-key")
    desk = hd.HandoffDesk(db_path=str(tmp_path / "phase.db"))
    with pytest.raises(ValueError, match="handoff_phase_unknown"):
        desk.create_handoff(
            task_id="t-phase", from_agent="a", to_agent="b",
            deliverables={"result": "r", "status": "done"},
            acceptance_criteria="c", phase="validated",
        )


# ---------------------------------------------------------------- M4-16 (D11 MED)
def test_signature_covers_child_context_fields(monkeypatch):
    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "m4-sign-key")
    payload = dlg.HandoffDelegationPayload(
        ziel_agent="agent", auftrag="task", trace_id="tr",
        acceptance_criteria="crit", allowed_tools=["read"],
    ).model_dump()
    payload["payload_signature"] = dlg.sign_delegation_payload(payload)
    assert dlg.verify_delegation_payload(payload) is True
    for field, value in (("acceptance_criteria", "mutated"), ("allowed_tools", ["pay"]), ("reply_to", "other")):
        tampered = dict(payload)
        tampered[field] = value
        assert dlg.verify_delegation_payload(tampered) is False, field


# ---------------------------------------------------------------- M4-17 (D11 MED)
def test_acceptance_criteria_is_mandatory():
    with pytest.raises(ValueError, match="ACCEPTANCE_CRITERIA_MISSING"):
        dtraj._resolve_handoff_criteria("", "agent", "task")
    with pytest.raises(ValueError, match="ACCEPTANCE_CRITERIA_MISSING"):
        dlg._require_handoff_criteria(" ", "agent", "task")


# ---------------------------------------------------------------- M4-18 (D12 MED)
def test_cost_fallback_stays_unverified():
    display, verified = chat_router._cost_display_for_tokens(
        {"status": "error"}, "opus-large", 10, 5
    )
    assert display == "unverifiziert" and verified is False


# ---------------------------------------------------------------- M4-19 (D16 MED)
def test_sse_frames_carry_correlation_id():
    frame = chat_router._sse_event_payload(
        {"type": "delta", "delta": "chunk"}, "corr-123"
    )
    assert frame["correlation_id"] == "corr-123"


# ---------------------------------------------------------------- M4-20 (D13 HIGH)
def test_client_root_cannot_reset_trajectory():
    a = tb.server_trajectory_id(root_ticket_id="ticket-A", task_id="run-1")
    b = tb.server_trajectory_id(root_ticket_id="ticket-B", task_id="run-1")
    assert a == b


# ---------------------------------------------------------------- M4-21 (D16 MED)
async def test_dag_trace_closed_on_cancel(monkeypatch):
    closed = []

    async def _fake_locked(*_a, trace_holder=None, **_kw):
        trace_holder["trace_id"] = "tr-cancel"
        raise asyncio.CancelledError()

    monkeypatch.setattr(dagr, "_run_workflow_dag_locked", _fake_locked)
    monkeypatch.setattr(dagr, "_otel_end", lambda tid, status: closed.append((tid, status)))
    with pytest.raises(asyncio.CancelledError):
        await dagr._run_dag_locked_with_trace({}, None, "rid", None, None)
    assert closed == [("tr-cancel", "CANCELLED")]


# ---------------------------------------------------------------- M4-22 (D13 HIGH)
def test_finalize_closes_all_pending_for_source_key(tmp_path):
    db = str(tmp_path / "ops.db")
    tb.reserve_tokens("traj-m4", 1000, source_key="default:1000", db_path=db)
    tb.reserve_tokens("traj-m4", 1000, source_key="default:1000", db_path=db)
    before = tb.get_trajectory("traj-m4", db_path=db)
    assert int(before["tokens_used"]) == 2000
    res = tb.finalize_tokens("traj-m4", source_key="default:1000", actual_tokens=400, db_path=db)
    assert res["status"] == "settled"
    with tb._connect(db) as conn:
        pending = conn.execute(
            "SELECT COUNT(*) FROM trajectory_token_reservations "
            "WHERE trajectory_id=? AND source_key=? AND status='pending'",
            ("traj-m4", "default:1000"),
        ).fetchone()[0]
    after = tb.get_trajectory("traj-m4", db_path=db)
    assert pending == 0
    assert int(after["reserved_tokens"]) == 0
    assert int(after["tokens_used"]) == 400
    assert int(after["actual_tokens"]) == 400


# ---------------------------------------------------------------- M4-23 (D13 MED)
def test_created_by_resolution_and_projection(tmp_path):
    db = str(tmp_path / "ops.db")
    assert tb.resolve_trajectory_created_by("", "actor-1") == "actor-1"
    assert tb.resolve_trajectory_created_by("", "") == "service:archon"
    tb.ensure_trajectory("traj-actor", root_ticket_id="ticket", created_by="actor-1", db_path=db)
    proj = tb.task_budget_meta_projection("traj-actor", db_path=db)
    assert proj["created_by"] == "actor-1"


# ---------------------------------------------------------------- M4-24 (D15 HIGH)
def test_soul_pin_must_match_dispatched_prompt(monkeypatch):
    class _Mgr:
        def get_inventory(self):
            return [{"agent_id": "m4-agent", "soul_sha256": "a" * 64}]

    import backend.eu_ai_act_inventory as inv
    import backend.role_budget_engine as rbe

    monkeypatch.setattr(inv, "eu_ai_act_inventory_manager", _Mgr())
    monkeypatch.setattr(rbe, "canonical_agent_id", lambda aid, _known: aid)
    monkeypatch.setattr(did, "_canonical_soul_sha256_for_dispatch", lambda aid: "b" * 64)
    monkeypatch.setattr(did, "_soul_artifact_sha256_for_dispatch", lambda aid: "a" * 64)
    ctx = did.build_dispatch_soul_context("m4-agent")
    assert ctx["pin_ok"] is False
    assert ctx["error_code"] == "SOUL_SHA256_MISMATCH"


# ---------------------------------------------------------------- M4-25 (D15 MED)
def test_boardroom_critic_has_profile_and_negative_scope():
    prof = cd._require_dispatch_profile("boardroom-critic")
    assert prof.get("negative_scope")
    assert "NEGATIVE_SCOPE" in cd._dedupe_negative_scope("Basis-Prompt", prof)
    with pytest.raises(ValueError, match="UNKNOWN_AGENT_NO_PROFILE"):
        cd._require_dispatch_profile("unknown-agent-m4")


# ---------------------------------------------------------------- M4-26 (D16 MED)
def test_prompt_version_canary_reach_span():
    attrs = cd._prompt_span_attributes({"version": "v3", "prompt_hash": "abc", "canary": True})
    assert attrs["archon.prompt_version"] == "v3"
    assert attrs["archon.canary"] is True
    assert attrs["archon.prompt_hash"] == "abc"
