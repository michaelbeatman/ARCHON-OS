"""Agent 04 — Partial-Failure, Crash-Recovery und Atomaritaet.

Soul: devops_cloud_sec_specialist. Alle DBs/Vaults liegen in tmp_path.
Kein docker, kein git, keine Provider-/Netzwerk-Calls, kein Opt-out der
Test-DB-Isolation. Fehlerinjektion ausschliesslich per Monkeypatch/SQLite-
Trigger im temporaeren Zustand.
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import os
import sqlite3
import time
from typing import Any

import pytest

from archon.core import delegation, delegation_lifecycle
from archon.core import runtime as archon_runtime
from backend import audit_log as audit_mod
from backend import (
    metrics_collector,
    operations_api,
    operations_kanban_crud,
    role_budget_engine,
    trajectory_budget,
)
from backend.durable_execution_kernel import (
    DurableExecutionKernel,
    StaleFencingTokenError,
)

# ---------------------------------------------------------------------------
# Gemeinsame Helfer (nur tmp_path)
# ---------------------------------------------------------------------------

def _tmp_files(directory: Any) -> list[str]:
    """Verzeichnisinhalt via os.scandir (nicht pathlib.iterdir, Py3.14-Falle)."""
    with os.scandir(str(directory)) as it:
        return sorted(entry.name for entry in it)


def _fail_replace(_src: str, _dst: str) -> None:
    raise OSError("injected vault I/O error at os.replace")


def _kanban_db(tmp_path: Any, name: str = "kanban.db") -> str:
    path = tmp_path / name
    with sqlite3.connect(str(path)) as conn:
        conn.execute(
            "CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, assignee TEXT, "
            "project_id TEXT, status TEXT, started_at TEXT, result TEXT, completed_at TEXT)"
        )
        conn.execute(
            "CREATE TABLE task_events (id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "task_id TEXT, kind TEXT, payload TEXT, created_at REAL)"
        )
    return str(path)


def _connect_rows(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, timeout=5.0)
    conn.row_factory = sqlite3.Row
    return conn


# ===========================================================================
# SZENARIO 1 — Crash zwischen DB-Write und Vault-Write
# ===========================================================================

def test_s1_replace_failure_preserves_existing_artifact(tmp_path, monkeypatch):
    """os.replace-Crash darf ein vorhandenes Markdown nie halb überschreiben."""
    target = tmp_path / "result.md"
    target.write_text("# ALT\nvollstaendig\n", encoding="utf-8")
    monkeypatch.setattr(delegation.os, "replace", _fail_replace)

    with pytest.raises(OSError, match="os.replace"):
        delegation._atomic_write_text(str(target), "# NEU\nhalb")

    assert target.read_text(encoding="utf-8") == "# ALT\nvollstaendig\n"
    leftovers = [n for n in _tmp_files(tmp_path) if n.startswith(".archon_tmp_")]
    assert leftovers == [], f"Temporaere Artefakte zurueckgeblieben: {leftovers}"


def test_s1_replace_failure_creates_no_partial_target(tmp_path, monkeypatch):
    """Beim ersten Write darf kein Ziel- und kein Tempfile zurueckbleiben."""
    target = tmp_path / "new_result.md"
    monkeypatch.setattr(delegation.os, "replace", _fail_replace)

    with pytest.raises(OSError, match="os.replace"):
        delegation._atomic_write_text(str(target), "# NEU\n" + "x" * 5000)

    assert not target.exists()
    assert _tmp_files(tmp_path) == []


def test_s1_capped_result_writer_is_atomic_on_replace_failure(tmp_path, monkeypatch):
    """Der produktive Vault-Schreiber muss bei replace-Fehler atomar bleiben."""
    target = tmp_path / "capped.md"
    monkeypatch.setattr(delegation.os, "replace", _fail_replace)

    with pytest.raises(OSError, match="os.replace"):
        delegation._write_capped_result_file(
            str(target), "Titel", "T-1", "agent-a", "review", "Y" * 20000, limit=512
        )

    assert not target.exists()
    assert [n for n in _tmp_files(tmp_path) if n.startswith(".archon_tmp_")] == []


def test_s1_capped_result_writer_writes_complete_file(tmp_path):
    """Erfolgspfad: vollständiges Markdown, hart gekappt, kein Tempfile."""
    target = tmp_path / "ok.md"
    text = delegation._write_capped_result_file(
        str(target), "Titel", "T-2", "agent-b", "done", "Z" * 10000, limit=256
    )
    assert len(text) <= 256
    content = target.read_text(encoding="utf-8")
    assert "**Task:** `T-2`" in content and "**Status:** DONE" in content
    assert "Z" * 20 in content  # mark_truncated setzt einen Marker in die Mitte
    assert "[gekürzt" in content
    assert [n for n in _tmp_files(tmp_path) if n.startswith(".archon_tmp_")] == []


def test_s1_vault_dir_resolver_honours_injected_path(tmp_path, monkeypatch):
    """_get_obsidian_vault_dir nutzt den gemeinsamen Resolver (SSOT)."""
    vault = tmp_path / "vault"
    vault.mkdir()
    monkeypatch.setattr(archon_runtime, "resolve_obsidian_vault_path", lambda: str(vault))
    assert delegation._get_obsidian_vault_dir() == str(vault)


def test_s1_db_error_status_consistent_after_vault_replace_failure(tmp_path, monkeypatch):
    """DB-Transaktion vorbereitet, danach Vault-Crash: DB muss FEHLER sagen."""
    db = tmp_path / "state.db"
    with sqlite3.connect(str(db)) as conn:
        conn.execute("CREATE TABLE tasks (id TEXT PRIMARY KEY, status TEXT, result TEXT)")
        conn.execute("INSERT INTO tasks VALUES ('T-9', 'in_progress', '')")
        conn.commit()
        # SQLite-Transaktion vorbereitet und committet, BEVOR der Vault schreibt.
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("UPDATE tasks SET status='review' WHERE id='T-9'")
        conn.commit()

        monkeypatch.setattr(delegation.os, "replace", _fail_replace)
        try:
            delegation._write_capped_result_file(
                str(tmp_path / "T-9.md"), "T-9", "T-9", "agent-a",
                "review", "result", limit=512,
            )
        except OSError:
            conn.execute(
                "UPDATE tasks SET status='failed', result=? WHERE id='T-9'",
                ("VAULT_WRITE_FAILED",),
            )
            conn.commit()

    with sqlite3.connect(str(db)) as check:
        row = check.execute("SELECT status, result FROM tasks WHERE id='T-9'").fetchone()
    assert row == ("failed", "VAULT_WRITE_FAILED")
    assert not (tmp_path / "T-9.md").exists()
    assert [n for n in _tmp_files(tmp_path) if n.startswith(".archon_tmp_")] == []


# ===========================================================================
# SZENARIO 2 — Crash mitten in der Budget-Abrechnung
# ===========================================================================

def _budget_db(tmp_path: Any) -> str:
    db = str(tmp_path / "budget.db")
    role_budget_engine.init_budget_tables(db)
    return db


def _install_settle_commit_trigger(db_path: str) -> None:
    """Abort genau beim finalen Settling-Update (nach Ledger-Insert)."""
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            "CREATE TRIGGER fail_final_settle BEFORE UPDATE OF status "
            "ON budget_reservations WHEN NEW.status = 'settled' "
            "BEGIN SELECT RAISE(ABORT, 'injected settle/commit failure'); END"
        )
        conn.commit()


def _reservation_rows(db_path: str) -> list[sqlite3.Row]:
    with sqlite3.connect(db_path) as conn:
        conn.row_factory = sqlite3.Row
        return conn.execute(
            "SELECT reservation_id, status, tokens_reserved FROM budget_reservations"
        ).fetchall()


def _ledger_sum(db_path: str) -> tuple[int, float]:
    with sqlite3.connect(db_path) as conn:
        row = conn.execute(
            "SELECT COALESCE(SUM(tokens_used),0), COALESCE(SUM(cost_eur),0.0) "
            "FROM role_daily_budget_ledger"
        ).fetchone()
    return int(row[0]), float(row[1])


def test_s2_settle_failure_rolls_back_ledger_not_reservation(tmp_path):
    """Transaktionsrollback: kein halber Ledger-Eintrag nach Abrechnungs-Crash."""
    db = _budget_db(tmp_path)
    _install_settle_commit_trigger(db)
    bank = role_budget_engine.BudgetBank(db)

    res = bank.reserve("agent-a", estimated_tokens=500, estimated_cost_eur=0.10)
    assert res["allowed"] is True, res
    out = bank.settle(res["reservation_id"], actual_tokens=400, cost_eur=0.08)
    assert out["status"] == "error", out

    assert _ledger_sum(db) == (0, 0.0)
    # BUG-04-02 (gefixt): der Exception-Pfad gibt die Reservierung selbst frei.
    rows = _reservation_rows(db)
    assert len(rows) == 1 and rows[0]["status"] == "released"

    # Explizite Freigabe nach automatischem Rollback ist ein No-Op.
    rel = bank.release(res["reservation_id"], reason="settle_failed")
    assert rel["status"] == "not_found", rel
    assert _reservation_rows(db)[0]["status"] == "released"
    assert bank.check("agent-a", estimated_tokens=1)["allowed"] is True


def test_s2_settle_failure_auto_releases_reservation(tmp_path):
    """Erwartete Invariante: Crash nach Reservierung gibt das Budget frei."""
    db = _budget_db(tmp_path)
    _install_settle_commit_trigger(db)
    bank = role_budget_engine.BudgetBank(db)
    res = bank.reserve("agent-auto", estimated_tokens=500, estimated_cost_eur=0.10)
    assert res["allowed"] is True
    out = bank.settle(res["reservation_id"], actual_tokens=400, cost_eur=0.08)
    assert out["status"] == "error"
    assert _reservation_rows(db)[0]["status"] in ("released", "expired")


def test_s2_rejected_reservation_rolls_back_atomically(tmp_path):
    """Cap-Verletzung während BEGIN IMMEDIATE darf keine Reservierung hinterlassen."""
    db = _budget_db(tmp_path)
    with sqlite3.connect(db) as conn:
        conn.execute(
            "INSERT INTO role_budget_policies (agent_id, daily_token_budget, "
            "daily_cost_limit_eur, monthly_cost_limit_eur, hard_cap_enabled, "
            "auto_pause_on_exceed, status, updated_at) VALUES "
            "('agent-cap', 1000, 1.5, 30.0, 1, 1, 'active', '2026-11-30T00:00:00')"
        )
        conn.commit()
    bank = role_budget_engine.BudgetBank(db)
    first = bank.reserve("agent-cap", estimated_tokens=600, estimated_cost_eur=0.1)
    second = bank.reserve("agent-cap", estimated_tokens=600, estimated_cost_eur=0.1)
    assert first["allowed"] is True
    assert second["allowed"] is False
    assert second.get("error_code") == "ROLE_TOKEN_BUDGET_EXCEEDED"
    assert len(_reservation_rows(db)) == 1


def test_s2_expired_reservation_is_not_double_counted(tmp_path):
    """Abgelaufene Reservierung wird beim naechsten Reserve bereinigt."""
    db = _budget_db(tmp_path)
    bank = role_budget_engine.BudgetBank(db)
    stale = bank.reserve("agent-exp", estimated_tokens=700, ttl_seconds=-5)
    fresh = bank.reserve("agent-exp", estimated_tokens=700, ttl_seconds=7200)
    assert stale["allowed"] is True and fresh["allowed"] is True
    statuses = sorted(str(r["status"]) for r in _reservation_rows(db))
    assert statuses == ["expired", "reserved"]


# ===========================================================================
# SZENARIO 3 — Orphan-Recovery-Sweep
# ===========================================================================

def test_s3_expired_lease_fences_stale_worker(tmp_path):
    """Abgelaufener Lease: neuer Claim entwertet den alten Fencing-Token."""
    db = str(tmp_path / "durable.db")
    kernel = DurableExecutionKernel(db)
    old = kernel.claim("run-orphan", ttl_seconds=30, fencing_token="old-worker")
    assert old["claimed"] is True

    with sqlite3.connect(db) as conn:
        conn.execute(
            "UPDATE durable_executions SET claim_expires=? WHERE run_id='run-orphan'",
            (time.time() - 1.0,),
        )
        conn.commit()

    new = kernel.claim("run-orphan", ttl_seconds=30, fencing_token="new-worker")
    assert new["claimed"] is True and new["fencing_token"] == "new-worker"

    with pytest.raises(StaleFencingTokenError):
        kernel.transition("run-orphan", "FAILED", "old-worker", reason="stale writer")

    with sqlite3.connect(db) as conn:
        row = conn.execute(
            "SELECT state, fencing_token FROM durable_executions WHERE run_id='run-orphan'"
        ).fetchone()
    assert row == ("RUNNING", "new-worker")
    assert kernel.transition("run-orphan", "FAILED", "new-worker", reason="orphan timeout")["status"] == "transitioned"


def test_s3_zombie_reset_clears_expired_in_progress_ticket(tmp_path, monkeypatch):
    """IN_PROGRESS-Orphan wird auf todo zurueckgesetzt und auditiert; Done bleibt."""
    db = _kanban_db(tmp_path)
    with sqlite3.connect(db) as conn:
        conn.execute(
            "INSERT INTO tasks (id,title,assignee,status,started_at) VALUES "
            "('ORPHAN-1','Orphan','agent-a','in_progress','2026-01-01T00:00:00')"
        )
        conn.execute(
            "INSERT INTO tasks (id,title,assignee,status,started_at) VALUES "
            "('DONE-1','Fertig','agent-a','done','2026-01-01T00:00:00')"
        )
        conn.commit()

    def deps() -> Any:
        return operations_kanban_crud.KanbanCrudDeps(
            get_kanban_connection=lambda maintenance=False: _connect_rows(db),
            load_profiles_map=lambda: {},
            load_kanban_meta=lambda: {},
            build_kanban_obsidian_map=lambda *a, **k: {},
            enrich_task=lambda t, *a, **k: t,
            sync_to_memory_bridge=lambda *a, **k: None,
            current_quality_review=lambda tid: {},
            task_created_by=lambda tid: "",
            task_status=lambda tid: "",
            require_four_eyes_override=lambda *a, **k: {},
            execute_kanban_task_async=lambda tid: None,
            update_task_status_db=lambda *a, **k: {},
            block_task_budget_allocation_failed_sync=lambda *a, **k: {},
            valid_kanban_statuses={"todo", "in_progress", "done"},
        )

    monkeypatch.setattr(operations_kanban_crud, "_DEPS_PROVIDER", deps)
    monkeypatch.setattr(operations_kanban_crud, "get_provider", lambda name: None)

    out = operations_kanban_crud.reset_zombie_kanban_tasks_impl("", "ORPHAN-1", "todo")
    assert out["reset_count"] == 1 and out["task_ids"] == ["ORPHAN-1"]

    with sqlite3.connect(db) as conn:
        orphan = conn.execute(
            "SELECT status, started_at FROM tasks WHERE id='ORPHAN-1'"
        ).fetchone()
        done = conn.execute("SELECT status FROM tasks WHERE id='DONE-1'").fetchone()
        events = conn.execute(
            "SELECT kind, payload FROM task_events WHERE task_id='ORPHAN-1'"
        ).fetchall()
    assert orphan == ("todo", None)
    assert done == ("done",)
    assert len(events) == 1 and events[0][0] == "zombie_reset"
    assert json.loads(events[0][1])["to"] == "todo"


def test_s3_resume_pending_delegation_watchers_reactivates_orphan(tmp_path, monkeypatch):
    """Neustart-Sweep reaktiviert einen haengenden Delegations-Watcher."""
    db = _kanban_db(tmp_path)
    with sqlite3.connect(db) as conn:
        conn.execute(
            "INSERT INTO tasks (id,assignee,project_id,status) VALUES "
            "('DELEG-1','agent-a','P1','in_progress')"
        )
        conn.execute(
            "INSERT INTO task_events (task_id,kind,payload,created_at) VALUES (?,?,?,?)",
            ("DELEG-1", "created", json.dumps({
                "delegation_engine_v2": True,
                "delegator": "executive_decision_architect",
                "tgt_session_id": "sub_agent-a_DELEG-1",
            }), time.time()),
        )
        conn.commit()

    monkeypatch.setattr(operations_api, "_get_kanban_connection", lambda: _connect_rows(db))
    spawned: list[str] = []

    async def _dummy_watch(*_a: Any, **_k: Any) -> None:
        return None

    def _spawn(coro: Any, name: str = "") -> None:
        spawned.append(name)
        coro.close()

    monkeypatch.setattr(delegation, "_watch_delegated_task", _dummy_watch)
    monkeypatch.setattr("archon.core.delegation_store._spawn_background", _spawn)
    monkeypatch.setattr(delegation, "_resume_trace_context", lambda _m: contextlib.nullcontext())
    monkeypatch.setattr(delegation, "_ACTIVE_WATCHERS", set())
    monkeypatch.setattr(delegation, "_SESSION_TRAJECTORY", {})
    monkeypatch.setattr(delegation, "_put_chain", lambda *_a, **_k: None)
    monkeypatch.setattr(delegation, "_get_chain", lambda *_a, **_k: ())
    monkeypatch.setattr(trajectory_budget, "normalize_trajectory_id", lambda *_a, **_k: "traj-test")
    monkeypatch.setattr(trajectory_budget, "ensure_trajectory", lambda *_a, **_k: None)
    monkeypatch.setattr(trajectory_budget, "get_trajectory", lambda *_a, **_k: {})

    result = asyncio.run(delegation_lifecycle.resume_pending_delegation_watchers())
    assert result == 1, result
    assert spawned == ["bg_watch_DELEG-1"]


def test_s3_recovery_failure_is_escalated_not_silently_dropped(tmp_path, monkeypatch):
    """DB-Fehler im Sweep muss als ERROR-Dict + Audit + Alarm eskalieren."""
    async def _boom() -> Any:
        raise RuntimeError("injected recovery DB failure")

    audit_calls: list[dict[str, Any]] = []
    alerts: list[tuple[Any, ...]] = []
    monkeypatch.setattr(delegation_lifecycle, "_load_pending_delegation_rows_async", _boom)
    monkeypatch.setattr(
        audit_mod, "_require_audit_event",
        lambda **kw: audit_calls.append(kw),
    )
    monkeypatch.setattr(
        metrics_collector, "report_external_alert",
        lambda *a, **k: alerts.append(a),
    )

    result = asyncio.run(delegation_lifecycle.resume_pending_delegation_watchers())
    assert isinstance(result, dict)
    assert result["restarted"] == 0
    assert "injected recovery DB failure" in str(result["error"])
    assert audit_calls and audit_calls[0]["action"] == "delegation_watcher_recovery_failed"
    assert alerts and alerts[0][1] == "CRITICAL"


def test_s3_timeout_marker_is_fail_closed_for_terminal_tickets(tmp_path, monkeypatch):
    """Recovery darf terminale Tickets nicht reaktivieren; Orphan wird cancelled."""
    db = _kanban_db(tmp_path)
    with sqlite3.connect(db) as conn:
        conn.execute(
            "INSERT INTO tasks (id,title,assignee,status,started_at) VALUES "
            "('TERM-1','Terminal','agent-a','done','2026-01-01T00:00:00')"
        )
        conn.execute(
            "INSERT INTO tasks (id,title,assignee,status,started_at) VALUES "
            "('ORPHAN-2','Orphan','agent-a','in_progress','2026-01-01T00:00:00')"
        )
        conn.commit()

    def _fake(maintenance: bool = False) -> sqlite3.Connection:
        return _connect_rows(db)

    monkeypatch.setattr(operations_api, "_get_kanban_connection", _fake)
    monkeypatch.setattr(delegation, "broadcast_event", lambda *_a, **_k: None, raising=False)

    assert delegation_lifecycle._mark_delegation_task_timed_out("TERM-1", "lease expired") is False
    assert delegation_lifecycle._mark_delegation_task_timed_out("ORPHAN-2", "lease expired") is True

    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT status FROM tasks WHERE id='TERM-1'").fetchone() == ("done",)
        row = conn.execute(
            "SELECT status, result FROM tasks WHERE id='ORPHAN-2'"
        ).fetchone()
        kinds = [r[0] for r in conn.execute(
            "SELECT kind FROM task_events WHERE task_id='ORPHAN-2'"
        ).fetchall()]
    assert row[0] == "cancelled" and "DELEGATION-TIMEOUT" in row[1]
    assert kinds == ["cancelled"]

