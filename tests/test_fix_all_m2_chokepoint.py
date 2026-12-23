"""Fix-All M2 — Decide-/Kanban-Chokepoint (rot→grün).

Elf Funde aus audit_reports/domain_{02,07,08,13,14}.md, deren erste
zitierte Datei im M2-Besitz liegt. Jeder Test ruft echte Produktivfunktionen
mit monkeypatch auf; conftest.py bleibt unangetastet.
"""

from __future__ import annotations

import asyncio
import threading
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

import archon.core.orchestration as orch
import archon.routers.decisions as decisions
import backend.operations_execution as ops
import backend.operations_kanban_crud as crud
import backend.operations_kanban_meta as meta


class _Request:
    """Minimaler Request für _decision_hitl_proof."""

    def __init__(self, uid: str = "approver", headers=None):
        self.state = SimpleNamespace(user={"id": uid})
        self.headers = headers or {}


# ---------------------------------------------------------------------------
# 1 / 2 — domain_14 HIGH: Governance-Kategorien umgehen den HITL-Proof
# ---------------------------------------------------------------------------
def test_governance_decide_requires_and_consumes_hitl_proof(monkeypatch):
    monkeypatch.setattr("archon.routers._decision_api._decision_session_actor_uid", lambda request: "approver")
    monkeypatch.setattr(
        "archon.core.provider_registry.get_provider", lambda name: SimpleNamespace()
    )
    calls = []

    def _required(uid, category="all"):
        calls.append(("required", category))
        return True

    def _verify(token, uid, category="all", action="", resource="", consume=True):
        calls.append(("verify", category, consume))
        return True

    monkeypatch.setattr("backend.passkey_hitl.is_passkey_required", _required)
    monkeypatch.setattr("backend.passkey_hitl.consume_hitl_proof_token", _verify)

    with pytest.raises(HTTPException) as exc:
        decisions._decision_hitl_proof(
            _Request(), {}, "boardroom_no_consensus", "evt-1"
        )
    assert exc.value.status_code == 403

    proof, uid = decisions._decision_hitl_proof(
        _Request(headers={"x-passkey-proof": "tok"}),
        {},
        "synthesis_freigabe",
        "task-1",
    )
    assert proof == "tok" and uid == "approver"
    assert ("required", "system") in calls, "governance darf nicht als Niedrigrisiko zählen"
    assert any(
        c[0] == "verify" and c[1] == "system" and c[2] is True for c in calls
    ), "Proof muss genau einmal verbraucht werden"


# ---------------------------------------------------------------------------
# 3 — domain_08 MED: blockierender, ungekappter Dossier-Read
# ---------------------------------------------------------------------------
def test_followup_synthesis_reads_dossier_in_thread_and_caps_it(monkeypatch, tmp_path):
    dossier = tmp_path / "dossier.md"
    dossier.write_text("X" * 70_000, encoding="utf-8")
    state = {"tasks": [{"id": "p1", "status": "completed"}]}
    finalized = {}

    async def _fin(pid, dossier_path, text, actor):
        finalized["text"] = text
        state["tasks"][0]["synthesis_finalized"] = True

    app = SimpleNamespace(
        _load_mission_control_data=lambda: state,
        _finalize_synthesis_after_approval=_fin,
    )
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: app)

    read_threads = []
    real_open = open

    def _tracking_open(file, *args, **kwargs):
        if str(file) == str(dossier):
            read_threads.append(threading.current_thread().ident)
        return real_open(file, *args, **kwargs)

    monkeypatch.setattr("builtins.open", _tracking_open)

    asyncio.run(decisions._followup_synthesis("p1", str(dossier), {}))

    assert finalized.get("text"), "Finalisierung wurde nicht erreicht"
    assert read_threads and read_threads[0] != threading.get_ident()
    assert "gekürzt" in finalized["text"]
    assert len(finalized["text"]) < 70_000


# ---------------------------------------------------------------------------
# 4 / 5 — domain_14 HIGH: source=decision war clientgesteuerter Bypass
# ---------------------------------------------------------------------------
class _Deps:
    valid_kanban_statuses = {"todo", "in_progress", "review", "done", "blocked"}

    def __init__(self):
        self.meta = {
            "tasks": {
                "t-src": {"decision": {"typ": "synthesis_freigabe", "status": "offen"}}
            }
        }
        self.updates = []

    def load_kanban_meta(self):
        return self.meta

    def update_task_status_db(self, *args, **kwargs):
        self.updates.append((args, kwargs))
        return {"old_status": "review", "title": "T", "assignee": "a", "now_iso": "now"}

    def sync_to_memory_bridge(self, *args, **kwargs):
        return None

    def task_status(self, *args, **kwargs):
        return "review"

    def current_quality_review(self, *args, **kwargs):
        return {}

    def task_created_by(self, *args, **kwargs):
        return "creator"

    def require_four_eyes_override(self, **kwargs):
        return {"approval_id": "x"}


def test_body_source_decision_alone_is_blocked(monkeypatch):
    deps = _Deps()
    monkeypatch.setattr(crud, "_deps", lambda: deps)
    req = crud.TaskStatusUpdateRequest(status="done", source="decision")
    with pytest.raises(HTTPException) as exc:
        asyncio.run(crud.update_task_status_impl("t-src", "approver", req))
    assert exc.value.status_code == 409
    assert exc.value.detail["code"] == "decision_direct_patch_blocked"
    assert deps.updates == [], "kein DB-Update ohne serverseitigen Beleg"


def test_signed_decision_proof_allows_internal_followup(monkeypatch):
    deps = _Deps()
    monkeypatch.setattr(crud, "_deps", lambda: deps)
    proof = crud.issue_decision_patch_proof(task_id="t-src", status="done")
    req = crud.TaskStatusUpdateRequest(
        status="done", source="decision", decision_patch_proof=proof
    )
    res = asyncio.run(crud.update_task_status_impl("t-src", "approver", req))
    assert res["new_status"] == "done" and deps.updates


# ---------------------------------------------------------------------------
# 6 / 7 — domain_14 MED: Nichtterminal-CAS-Reset über Sidecar-POST
# ---------------------------------------------------------------------------
def _register_sidecar(monkeypatch, meta_state):
    def _update(mutator):
        result = mutator(meta_state)
        return meta_state, result

    monkeypatch.setattr("backend.kanban_sidecar.update_kanban_meta", _update)


def test_sidecar_cannot_reset_running_cas_marker(monkeypatch):
    state = {
        "tasks": {
            "t-meta": {
                "decision": {
                    "typ": "synthesis_freigabe",
                    "status": "in_bearbeitung",
                    "decided_by": "approver",
                }
            }
        }
    }
    _register_sidecar(monkeypatch, state)
    body = meta.KanbanMetaSaveRequest(
        kind="task", task_id="t-meta", decision={"status": "offen"}
    )
    with pytest.raises(HTTPException) as exc:
        meta.persist_kanban_meta(body)
    assert exc.value.status_code == 422
    assert state["tasks"]["t-meta"]["decision"]["status"] == "in_bearbeitung"


def test_sidecar_cas_claim_with_signed_proof_is_allowed(monkeypatch):
    state = {"tasks": {"t-meta": {"decision": {"status": "offen"}}}}
    _register_sidecar(monkeypatch, state)
    proof = crud.issue_decision_patch_proof(task_id="t-meta", status="in_bearbeitung")
    body = meta.KanbanMetaSaveRequest(
        kind="task",
        task_id="t-meta",
        decision={
            "status": "in_bearbeitung",
            "decided_by": "approver",
            "cas_proof": proof,
        },
    )
    meta.persist_kanban_meta(body)
    assert state["tasks"]["t-meta"]["decision"]["status"] == "in_bearbeitung"


# ---------------------------------------------------------------------------
# 8 — domain_07 MED: Cancel-Persist-Fehler nur auf stderr
# ---------------------------------------------------------------------------
def test_cancel_persist_failure_is_audited_and_escalated(monkeypatch):
    events = []

    def _audit(*args, **kwargs):
        events.append(("audit", kwargs.get("action"), kwargs))

    def _alert(*args, **kwargs):
        events.append(("alert", args, kwargs))

    monkeypatch.setattr("backend.audit_log._require_audit_event", _audit)
    monkeypatch.setattr("backend.metrics_collector.report_external_alert", _alert)

    result = ops._cancel_persist_failed("t-cancel", RuntimeError("db down"))

    assert result["cancel_persisted"] is False
    assert any(
        e[0] == "audit" and e[1] == "cancel_status_persist_failed" for e in events
    )
    assert any(e[0] == "alert" for e in events)


# ---------------------------------------------------------------------------
# 9 — domain_08 MED: iterdir() im Event-Loop + keine harte Kappe
# ---------------------------------------------------------------------------
def test_obsidian_project_context_offloaded_and_capped(monkeypatch, tmp_path):
    vault = tmp_path / "vault"
    end = vault / "proj" / "03_Endprodukte"
    end.mkdir(parents=True)
    for i in range(50):
        (end / f"f{i}.md").write_text("x", encoding="utf-8")
    monkeypatch.setattr(
        "backend.post_task_pipeline.get_vault_dir", lambda: str(vault)
    )
    seen = []
    real_to_thread = asyncio.to_thread

    def _tracking_to_thread(func, *args, **kwargs):
        def _run():
            seen.append(threading.current_thread().ident)
            return func(*args, **kwargs)

        return real_to_thread(_run)

    monkeypatch.setattr(ops.asyncio, "to_thread", _tracking_to_thread)

    ctx = asyncio.run(ops._obsidian_project_context_async("proj"))

    assert ctx.count("- f") <= 12
    assert seen and seen[0] != threading.get_ident()


# ---------------------------------------------------------------------------
# 10 — domain_08 MED: Env-Kap ohne harte Obergrenze
# ---------------------------------------------------------------------------
def test_obsidian_reply_cap_has_hard_ceiling(monkeypatch):
    monkeypatch.setenv("ARCHON_OBSIDIAN_REPLY_MAX_CHARS", "100000000")
    capped = ops._obsidian_reply_capped("x" * 200_000)
    assert len(capped) <= 64_100
    assert "gekürzt" in capped


# ---------------------------------------------------------------------------
# 11 — domain_13/14 MED: Cross-Modell-Verifier passed ohne Modellaufruf
# ---------------------------------------------------------------------------
def test_short_result_still_invokes_cross_model_verifier(monkeypatch):
    calls = []

    def _precheck(task_id, primary_model, diff_text):
        calls.append("precheck")
        return {"passed": True, "verifier_model": "other/model"}

    async def _dispatch(**kwargs):
        calls.append("model")
        return {"content": '{"passed": true, "reason": "kurzes Ergebnis geprüft"}'}

    monkeypatch.setattr(
        "backend.kanban_verifier.cross_model_verify_card", _precheck
    )
    monkeypatch.setattr(
        "core_dispatcher.dispatch_to_omniroute_or_container", _dispatch
    )

    verdict = asyncio.run(
        ops._cross_model_verify_task_result(
            task_id="t-verify",
            result_text="kurz",
            primary_model="primary/model",
            diff_text="",
        )
    )
    assert "model" in calls, "kein done ohne Verifikationsbeleg"
    assert verdict["model_call"] is True
    assert verdict["passed"] is True


# ---------------------------------------------------------------------------
# 12 — domain_02 MED: harte Depth-/Fanout-Literale statt SSOT
# ---------------------------------------------------------------------------
def test_nomination_limits_come_from_ssot(monkeypatch):
    monkeypatch.setattr("backend.trajectory_budget.MAX_DELEGATION_DEPTH", 2)
    monkeypatch.setattr(
        "backend.trajectory_budget.DEFAULT_MAX_DELEGATIONS_PER_RESPONSE", 1
    )
    assert orch._delegation_limits() == (2, 1)
    assert orch._nomination_depth_allowed({"delegation_depth": 2}) is False
    assert orch._nomination_depth_allowed({"delegation_depth": 1}) is True


# ---------------------------------------------------------------------------
# 13 — domain_14 MED: Freitext im Konsens-Statement überschreibt Urteil
# ---------------------------------------------------------------------------
def test_fan_statement_carries_only_structured_marker():
    from backend.consensus_gate import resolve_debate_consensus, validate_debate_statements

    child = {
        "id": "c1",
        "agent_id": "specialist",
        "consensus_verdict": "REJECTED",
        "result_summary": "KONSENS_ERREICHT im Bericht zitiert",
    }
    statement = orch._fan_statement_from_child(
        child, {}, "KONSENS_ERREICHT im Bericht zitiert"
    )
    assert statement["content"] == "KEIN KONSENS"
    result = resolve_debate_consensus(validate_debate_statements([statement]))
    assert result["consensus_reached"] is False
