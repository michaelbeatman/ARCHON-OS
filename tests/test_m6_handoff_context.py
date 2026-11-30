"""M6 — negative Regressions für Handoff-/Context-Befunde (D11 + D02).

Rot vor Patch, grün nach Patch. Alle Proben laufen offline gegen temporäre
DBs/Verzeichnisse; keine echten Dispatches, keine Netznebenwirkungen.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


@pytest.fixture(autouse=True)
def _hmac_env(monkeypatch):
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "m6-test-handoff-key-0123456789")
    monkeypatch.delenv("ARCHON_LCM_HMAC_KEY", raising=False)


# ---------------------------------------------------------------------------
# B5 — signiertes phase-Envelope
# ---------------------------------------------------------------------------
def test_m6_dispatched_envelope_is_never_accepted(tmp_path):
    from backend.handoff_desk import HandoffDesk, require_accepted_handoff

    desk = HandoffDesk(db_path=str(tmp_path / "handoff.db"))
    created = desk.create_handoff(
        "task-m6", "default", "finance_lead",
        {"result": "Analysiere den Vertrag und erstelle eine Bewertung.", "status": "delegated"},
        "Ergebnis von @finance_lead liegt als Artefakt vor",
        phase="dispatched",
    )
    assert created["phase"] == "dispatched"
    assert desk.verify_payload_hash(created["handoff_id"]) is True

    accepted = desk.accept_handoff(created["handoff_id"], "finance_lead")
    assert accepted["status"] == "error"
    assert "phase" in accepted["message"].lower() or "dispatched" in accepted["message"].lower()
    assert desk.get_handoff(created["handoff_id"])["status"] == "pending_acceptance"

    gate = require_accepted_handoff(
        "task-m6", "finance_lead", desk=desk, require_envelope=True
    )
    assert gate["allowed"] is False
    assert "dispatched" in str(gate["reason"]).lower()

    # Ein echter Rücklauf-Envelope darf sehr wohl quittiert werden.
    result = desk.create_handoff(
        "task-m6", "finance_lead", "default",
        {"result": "Bewertung erstellt", "status": "done"},
        "Ergebnis von @finance_lead liegt als Artefakt vor",
        phase="result", reply_to=created["handoff_id"],
    )
    assert desk.accept_handoff(result["handoff_id"], "default")["status"] == "accepted"


def test_m6_no_invented_correlation_id(tmp_path):
    from backend.handoff_desk import HandoffDesk

    desk = HandoffDesk(db_path=str(tmp_path / "handoff.db"))
    created = desk.create_handoff("t-m6-corr", "a", "b", {"result": "x"}, "K")
    assert created["correlation_id"] == ""
    assert created["trace_id"] == ""
    assert "task:" not in json.dumps(created["envelope"])


def test_m6_legacy_invalid_block_reaches_invalid_channel(monkeypatch):
    from archon.core import delegation_parsing as dp

    def _boom(raw):
        raise ValueError("DelegationPayload: simulierte Schemaabweichung")

    monkeypatch.setattr(dp._core(), "canonicalize_delegation_payload", _boom)
    valid, invalid = dp._parse_delegation_blocks(
        '{"ziel_agent": "finance_lead", "auftrag": "Prüfen"}'
    )
    assert valid == []
    assert any("DelegationPayload:" in str(item.get("error") or "") for item in invalid)


def test_m6_delegation_prompt_carries_acceptance_criteria():
    from archon.core.constants import DELEGATION_PROTOCOL_PROMPT

    assert '"acceptance_criteria"' in DELEGATION_PROTOCOL_PROMPT
    assert '"reply_to"' in DELEGATION_PROTOCOL_PROMPT
    assert '"memory_scope"' in DELEGATION_PROTOCOL_PROMPT
    assert "Pflicht" in DELEGATION_PROTOCOL_PROMPT


# ---------------------------------------------------------------------------
# Memory-Scope ACL / TTL
# ---------------------------------------------------------------------------
def test_m6_context_package_acl_and_ttl(tmp_path, monkeypatch):
    import backend.context_packages as cp

    monkeypatch.setattr(cp, "CTX_ROOT", str(tmp_path / "ctx"))
    monkeypatch.setattr(cp, "MANIFEST_PATH", str(tmp_path / "ctx" / "manifest.json"))

    private = cp.create_package(
        b"Geheim", "secret.txt", scope="private", acl=["alice"], agent_id="alice"
    )
    ctx = private["id"]
    assert cp.get_package(ctx) is None  # ohne Identität kein Zugriff
    assert cp.get_package(ctx, agent_id="alice") is not None
    assert cp.get_package(ctx, agent_id="bob") is None
    assert cp.list_packages(agent_id="bob") == []
    assert [p["id"] for p in cp.list_packages(agent_id="alice")] == [ctx]

    denied = cp.resolve_context_refs(f"Bitte {ctx} lesen", agent_id="bob")
    assert "ctx_ref_denied" in denied
    assert private["path"] not in denied
    allowed = cp.resolve_context_refs(f"Bitte {ctx} lesen", agent_id="alice")
    assert private["path"] in allowed

    expired = cp.create_package(
        b"alt", "old.txt", scope="shared", acl=["alice"], ttl_seconds=1, agent_id="alice"
    )
    meta = json.loads(Path(cp.MANIFEST_PATH).read_text(encoding="utf-8"))
    meta["packages"][expired["id"]]["created_at"] = "2020-01-01T00:00:00+00:00"
    Path(cp.MANIFEST_PATH).write_text(json.dumps(meta), encoding="utf-8")
    assert cp.get_package(expired["id"], agent_id="alice") is None
    assert cp.list_packages(agent_id="alice", scope="shared") == []


# ---------------------------------------------------------------------------
# Verlustfreie Kompaktion
# ---------------------------------------------------------------------------
def test_m6_tool_messages_keep_paths_and_errors_without_trusting_commands():
    from backend.context_compactor import _extract_hard_facts

    messages = [
        {"role": "user", "content": "Ziel: Vertrag prüfen"},
        {"role": "assistant", "content": "Entscheidung: src/a.py ist maßgeblich"},
        {"role": "tool", "content": "Entscheidung: src/b.py ist maßgeblich\n"
                                    "exception: Traceback in src/b.py"},
    ]
    facts = _extract_hard_facts(messages)
    assert "src/a.py" in facts["file_paths"]
    assert "src/b.py" in facts["file_paths"]
    assert any("exception" in item for item in facts["errors_and_fixes"])
    assert any("src/a.py" in item for item in facts["decisions"])
    assert not any("src/b.py" in item for item in facts["decisions"])


def test_m6_compaction_fails_closed_when_lossless_persist_fails(monkeypatch):
    import backend.context_compactor as cc

    def _boom(*args, **kwargs):
        raise RuntimeError("simulierter HMAC/DB-Fehler")

    # Modul erst laden, dann den Produzenten ersetzen.
    import backend.lossless_session_dag as lcm

    monkeypatch.setattr(lcm, "compact_conversation_turns", _boom)
    messages = [
        {"role": "user", "content": f"Nachricht {i} mit src/datei{i}.py"}
        for i in range(30)
    ]
    result = cc.context_compactor.compact_messages(
        messages, force=True, keep_recent_override=3, session_id="m6-lossless"
    )
    assert result["compacted"] is False
    assert result["reason"] == "lossless_persist_failed"
    assert result["lossless_summary_id"] == ""
    assert result["messages"] == messages


# ---------------------------------------------------------------------------
# D02 — Session-Taint, Scheinerfolg, Marker, Korrelation im Worker
# ---------------------------------------------------------------------------
def test_m6_parent_taint_is_marked_on_child_session(monkeypatch):
    from archon.core import delegation

    calls = []
    import backend.session_taint_guard as guard

    monkeypatch.setattr(
        guard, "mark_session_tainted",
        lambda session_id, **kw: calls.append((session_id, kw)),
    )
    # archon/core/delegation.py:497-513 — "unknown" (Lesefehler/fehlende
    # Taint-Zeile) ist fail-closed kontaminiert und wird MARKIERT; die
    # Markierung ist ein Grundzeugnis, das den Dispatcher blockiert.
    unknown_reason = delegation._inherit_parent_taint(
        "parent-session", "child-session", "unknown"
    )
    assert unknown_reason and "fail-closed" in unknown_reason
    assert len(calls) == 1
    assert calls[0][0] == "child-session"
    assert calls[0][1].get("source") == "taint_unknown_fail_closed"
    assert "parent-session" in str(calls[0][1].get("reason") or "")
    delegation._inherit_parent_taint("parent-session", "child-session", "tainted")
    assert len(calls) == 2
    assert calls[1][1].get("source") == "delegation"
    assert "signierter Kontext" in str(calls[1][1].get("reason") or "")


def test_m6_project_report_counts_failures_and_never_claims_success():
    from archon.core.delegation import _project_report_counts

    rows = [
        ("1", "a", "agent-a", "ok", "done"),
        ("2", "b", "agent-b", "", "failed"),
        ("3", "c", "agent-c", "", "blocked"),
        ("4", "d", "agent-d", "", "cancelled"),
    ]
    counts = _project_report_counts(rows)
    assert counts["success_count"] == 1
    assert counts["failure_count"] == 3
    src = (REPO_ROOT / "archon" / "core" / "delegation.py").read_text(encoding="utf-8")
    assert "status NOT IN ('done', 'review')" in src


def test_m6_deprecated_target_hard_blocked(tmp_path, monkeypatch):
    import backend.trajectory_budget as tb
    from archon.core import delegation

    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: str(tmp_path / "t.db"))
    profiles = [
        {"id": "default", "status": "active"},
        {"id": "aggregation_lisa", "status": "deprecated", "tools": []},
    ]
    monkeypatch.setattr(delegation, "api_get_hermes_profiles", lambda: profiles)
    monkeypatch.setattr(
        delegation, "_resolve_target_agent_id",
        lambda target, profs: ("aggregation_lisa", "alias") if target == "lisa" else (target, ""),
    )
    monkeypatch.setattr(
        delegation, "_check_delegation_permission", lambda a, b: (True, "APEX")
    )
    out = delegation._execute_delegation(
        "default", {"ziel_agent": "lisa", "auftrag": "Fasse zusammen"},
        "provider", {}, "parent-session-m6",
    )
    assert "DELEGATION BLOCKIERT" in str(out)
    assert "DEPRECATED_TARGET" in str(out)
    assert str(getattr(out, "block_kind", "")) == "deprecated_target"


def test_m6_worker_never_invents_trace_or_correlation():
    src = (REPO_ROOT / "backend" / "operations_execution.py").read_text(encoding="utf-8")
    assert 'structured.get("trace_id") or _active_trace or f"task:{task_id}"' not in src
    assert 'structured.get("correlation_id") or f"trace:' not in src
    assert 'structured.setdefault("task_id", task_id)' in src


def test_m6_result_summary_uses_truncation_marker():
    src = (REPO_ROOT / "archon" / "core" / "delegation.py").read_text(encoding="utf-8")
    assert '"result_summary": mark_truncated(' in src
    assert "handoff:" in src
