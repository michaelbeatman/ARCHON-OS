# -*- coding: utf-8 -*-
"""H6 — Decision-Chokepoint, Negation, LLM-Marker, FS-I/O (rot -> gruen).

Aufruf: python -m pytest tests/test_fix_h6_chokepoint.py -q
Alle Tests rufen echte Produktivfunktionen mit monkeypatch auf.
"""

from __future__ import annotations

import asyncio
import sys
import threading
import types
from typing import Any, Dict

import pytest
from fastapi import HTTPException

import backend.audit_log as audit_mod
import backend.consensus_gate as consensus_mod
import backend.operations_execution as exec_mod
import backend.operations_kanban_crud as crud_mod
import backend.operations_kanban_meta as meta_mod


# ---------------------------------------------------------------------------
# N14-F03: Statuswechsel mit Decision-Block umgeht den Decide-Chokepoint
# ---------------------------------------------------------------------------

def _crud_deps(status: str, meta: Dict[str, Any], calls: list) -> Any:
    def _db_update(*args: Any, **kwargs: Any) -> Dict[str, Any]:
        calls.append("db_update")
        raise AssertionError("Decision-Guard hat den DB-Update nicht blockiert")

    return crud_mod.KanbanCrudDeps(
        get_kanban_connection=lambda *a, **k: None,
        load_profiles_map=lambda: {},
        load_kanban_meta=lambda: meta,
        build_kanban_obsidian_map=lambda *a, **k: {},
        enrich_task=lambda *a, **k: {},
        sync_to_memory_bridge=lambda *a, **k: None,
        current_quality_review=lambda *a, **k: {},
        task_created_by=lambda *a, **k: "admin",
        task_status=lambda *a, **k: status,
        require_four_eyes_override=lambda *a, **k: {},
        execute_kanban_task_async=lambda *a, **k: None,
        update_task_status_db=_db_update,
        block_task_budget_allocation_failed_sync=lambda *a, **k: {},
        valid_kanban_statuses={"todo", "in_progress", "review", "done", "blocked", "approval"},
    )


@pytest.mark.parametrize("start_status", ["approval", "review", "freigegeben"])
def test_decision_block_guard_unabhaengig_vom_status(monkeypatch, start_status):
    calls: list = []
    meta = {"tasks": {"t-dec": {"decision": {"typ": "mission_freigabe", "status": "offen"}}}}
    deps = _crud_deps(start_status, meta, calls)
    monkeypatch.setattr(crud_mod, "_deps", lambda: deps)

    with pytest.raises(HTTPException) as err:
        asyncio.run(
            crud_mod.update_task_status_impl(
                "t-dec",
                "admin",
                crud_mod.TaskStatusUpdateRequest(status="in_progress"),
            )
        )
    assert err.value.status_code == 409, err.value.detail
    assert err.value.detail.get("code") == "decision_direct_patch_blocked", err.value.detail
    assert calls == [], "kein DB-Update und kein Spawn ohne Decide"


# ---------------------------------------------------------------------------
# N14-F04: decision.status direkt per Admin-Sidecar-POST setzen
# ---------------------------------------------------------------------------

def _patch_sidecar(monkeypatch, sidecar):
    import backend.kanban_sidecar as sidecar_mod

    def _fake_update(fn):
        result = fn(sidecar)
        return None, result

    monkeypatch.setattr(sidecar_mod, "update_kanban_meta", _fake_update)


def test_admin_darf_keine_decision_quittung_direkt_schreiben(monkeypatch):
    sidecar: Dict[str, Any] = {"tasks": {"t-dec": {}}}
    _patch_sidecar(monkeypatch, sidecar)

    with pytest.raises(HTTPException) as err:
        meta_mod.persist_kanban_meta(
            meta_mod.KanbanMetaSaveRequest(
                task_id="t-dec", decision={"status": "freigegeben"}
            )
        )
    assert err.value.status_code == 422, err.value.detail
    assert "tasks" not in sidecar or "decision" not in sidecar["tasks"]["t-dec"], sidecar


def test_decide_quittung_mit_audit_proof_bleibt_moeglich(monkeypatch):
    sidecar: Dict[str, Any] = {"tasks": {"t-dec": {}}}
    _patch_sidecar(monkeypatch, sidecar)
    monkeypatch.setattr(
        audit_mod.chained_audit_log,
        "list_events",
        lambda **kwargs: {
            "entries": [{
                "id": 77,
                "action": "decision_resolved",
                "payload_parsed": {"task_id": "t-dec", "decision_hash": "hash-77"},
            }]
        },
    )

    result = meta_mod.persist_kanban_meta(
        meta_mod.KanbanMetaSaveRequest(
            task_id="t-dec",
            decision={
                "status": "freigegeben",
                "entschieden_von": "admin",
                "entschieden_am": "2026-11-29T12:00:00",
                "decision_id": "t-dec",
                "audit_event_id": 77,
                "decision_hash": "hash-77",
            },
        )
    )
    assert result["status"] == "ok"
    assert sidecar["tasks"]["t-dec"]["decision"]["status"] == "freigegeben"


# ---------------------------------------------------------------------------
# N14-F05: satzlokale Negation nach dem Positivmarker
# ---------------------------------------------------------------------------

def test_negation_nach_positivmarker_zaehlt_als_nein():
    res = consensus_mod.resolve_debate_consensus([
        {"agent_id": "a", "content": "KONSENS_ERREICHT, NICHT"},
        {"agent_id": "b", "content": "KONSENS_ERREICHT"},
    ])
    assert res["consensus_reached"] is False, res
    markers = [str(e.marker) for e in res["evidence"]]
    assert "NEGATION:KONSENS_ERREICHT" in markers, markers


def test_echte_zustimmung_bleibt_konsens():
    res = consensus_mod.resolve_debate_consensus([
        {"agent_id": "a", "content": "KONSENS_ERREICHT"},
        {"agent_id": "b", "content": "AGREE"},
    ])
    assert res["consensus_reached"] is True, res
    assert res["yes_votes"] == 2, res


# ---------------------------------------------------------------------------
# N14-F06: FREIGABE-Marker darf nicht als Verifier-Erfolg gelten
# ---------------------------------------------------------------------------

def _fake_verifier(monkeypatch, content: str) -> None:
    import backend.kanban_verifier as verifier_mod

    monkeypatch.setattr(
        verifier_mod,
        "cross_model_verify_card",
        lambda *a, **k: {"passed": True, "verifier_model": "verifier-2", "reason": "ok"},
    )
    fake = types.ModuleType("core_dispatcher")

    async def _dispatch(**kwargs):
        return {"content": content}

    fake.dispatch_to_omniroute_or_container = _dispatch  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "core_dispatcher", fake)
    monkeypatch.delenv("ARCHON_CROSS_MODEL_VERIFY", raising=False)


def test_freigabe_marker_blockt_task(monkeypatch):
    _fake_verifier(monkeypatch, "FREIGABE")
    res = asyncio.run(
        exec_mod._cross_model_verify_task_result(
            task_id="t-dec", result_text="Ergebnis " * 40, primary_model="primary"
        )
    )
    assert res["passed"] is False, res
    assert res["requires_hitl"] is True, res
    assert res["block_kind"] == "cross_model_verification_failed_hitl", res


@pytest.mark.parametrize(
    "content,expected",
    [
        ('{"passed": true, "reason": "belegt"}', True),
        ('{"passed": true}', False),
        ("PASS", False),
    ],
)
def test_nur_strukturiertes_verifier_urteil_zaehlt(monkeypatch, content, expected):
    _fake_verifier(monkeypatch, content)
    res = asyncio.run(
        exec_mod._cross_model_verify_task_result(
            task_id="t-dec", result_text="Ergebnis " * 40, primary_model="primary"
        )
    )
    assert bool(res["passed"]) is expected, res


# ---------------------------------------------------------------------------
# N08-F02: Obsidian-Dateischreiben im Event-Loop
# ---------------------------------------------------------------------------

def test_obsidian_persist_laeuft_im_worker_thread(monkeypatch):
    seen: Dict[str, int] = {}

    def _record(**kwargs):
        seen["thread"] = threading.get_ident()
        return True

    monkeypatch.setattr(exec_mod, "_persist_obsidian_final_sync", _record, raising=False)
    asyncio.run(
        exec_mod._persist_obsidian_final(  # type: ignore[attr-defined]
            task_id="t-obs",
            title="Test",
            assignee="coder",
            status_label="ABGESCHLOSSEN",
            reply="Ergebnis",
            vault_dir=".",
            rel_path="vault/t-obs",
        )
    )
    assert "thread" in seen
    assert seen["thread"] != threading.get_ident(), "FS-IO lief im Event-Loop-Thread"


def test_obsidian_reply_wird_gekappt(tmp_path, monkeypatch):
    monkeypatch.setenv("ARCHON_OBSIDIAN_REPLY_MAX_CHARS", "120")
    vault = tmp_path / "vault"
    end_dir = vault / "t-obs" / "03_Endprodukte"
    end_dir.mkdir(parents=True)

    ok = exec_mod._persist_obsidian_final_sync(  # type: ignore[attr-defined]
        task_id="t-obs",
        title="Test",
        assignee="coder",
        status_label="ABGESCHLOSSEN",
        reply="A" * 2000,
        vault_dir=str(vault),
        rel_path="t-obs",
    )
    assert ok is True
    text = (end_dir / "t-obs-Test.md").read_text(encoding="utf-8")
    assert "gekürzt" in text, text
    assert len(text) < 400, len(text)
