# -*- coding: utf-8 -*-
"""Agent 02 (Soul: enterprise_solutions_architect) — Idempotenz-, Replay- &
Deduplizierungs-Tests fuer DEEP-TEST (Phase 1), Suite 02.

Szenario 1  DOPPELTES WEBHOOK / REPLAY:
  - M69-Freigabe-Token: derselbe Token 3x verbrauchen -> exakt EINMAL.
  - M69-Issuance: 3x request_id issuance -> 3 distinct jti (Dedup erst am
    Verbrauch, request_id ist in m69_approval_tokens NICHT unique).
  - M69-Expiry (Time-Freeze): abgelaufener Token wird nie konsumiert.
  - approval_requests: Replay nach terminalem Status -> deterministische
    ValueError-Ablehnung (Status-CAS).
  - BudgetBank Reserve->Settle: derselbe reservation_id 3x settle ->
    Ledger exakt EINMAL gebucht; 2./3. Anfrage deterministisch not_found.
  - BudgetBank Reserve-Cap: Replay/parallele Reserve wird am harten Cap
    gezaehlt (kein TOCTOU, keine Cap-Mintung).
  - record_budget_usage (Direktbuchung ohne Reservierung): Replay bucht 3x
    -> XFAIL, dokumentierte Idempotenz-Luecke.
  - Delegation-Timeout-Markierung 3x replayed -> exakt EIN statuswechsel.
  - _write_cancelled_event_sync: 3 parallele Watcher -> exakt EIN Event.

Szenario 2  OUT-OF-ORDER-EVENTS:
  - Verspaeteter Subagenten-Callback nach Timeout-Abbruch darf den
    terminalen 'cancelled'-Status NICHT ueberschreiben:
      * archon/core/delegation_lifecycle._mark_delegation_blocked  (XFAIL: kein Status-CAS)
      * backend/operations_kanban_crud._update_task_status_db      (XFAIL: kein Status-CAS)

Alle DBs liegen in pytest-tmp_path (Stop-Regel 3); kein Zugriff auf ./data,
kein Netzwerk, keine Container. Ausfuehrung NUR einzeln:
    python -m pytest tests/_tmp_suite_02.py -v
"""

from __future__ import annotations

import asyncio
import datetime
import sqlite3
import threading

import pytest

import backend.approval_policy_engine as ape
import backend.operations_api as operations_api
import backend.role_budget_engine as rbe
from archon.core import delegation as delegation_mod
from archon.core.delegation_lifecycle import (
    _mark_delegation_blocked,
    _mark_delegation_task_timed_out,
    _write_cancelled_event_sync,
)

T0 = 1_800_000_000  # fester Time-Freeze-Zeitpunkt (Sekunden, UTC-naiv)


# ---------------------------------------------------------------------------
# Fixtures / Helpers (alles tmp_path-isoliert)
# ---------------------------------------------------------------------------

@pytest.fixture
def approval_db(tmp_path) -> str:
    """Frische Approval-Policy-DB in tmp_path (Engine-Init inkl. Seed)."""
    path = str(tmp_path / "approval.db")
    ape.ApprovalPolicyEngine(db_path=path)
    return path


@pytest.fixture
def budget_db(tmp_path) -> str:
    path = str(tmp_path / "budget.db")
    rbe.init_budget_tables(path)
    return path


def _budget_bank(db_path: str) -> rbe.BudgetBank:
    return rbe.BudgetBank(db_path=db_path)


@pytest.fixture
def kanban_db(tmp_path, monkeypatch) -> str:
    """Kanban-DB in tmp_path; operations_api.KANBAN_DB_PATH darauf umgeleitet.

    Schema-Spiegel der produktiven kanban.db (tasks/task_events), soweit die
    getesteten Pfade benoetigen — inkl. block_kind (F-039) und Zombie-Reset-
    Spalten (started_at/created_at), damit der maintenance-Connect identisch
    reagiert wie produktiv.
    """
    path = str(tmp_path / "kanban.db")
    conn = sqlite3.connect(path)
    conn.executescript(
        """
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY,
            title TEXT DEFAULT '',
            status TEXT DEFAULT 'todo',
            assignee TEXT DEFAULT '',
            project_id TEXT,
            result TEXT,
            block_kind TEXT,
            created_at TEXT,
            started_at TEXT,
            completed_at TEXT
        );
        CREATE TABLE task_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT NOT NULL,
            run_id INTEGER,
            kind TEXT NOT NULL,
            payload TEXT,
            created_at INTEGER NOT NULL
        );
        """
    )
    conn.commit()
    conn.close()
    # _get_active_kanban_db_path() liefert KANBAN_DB_PATH, sobald es vom
    # aufloesungsbasierten Default abweicht -> tmp_path-DB wird genutzt.
    monkeypatch.setattr(operations_api, "KANBAN_DB_PATH", path)
    return path


def _insert_task(db_path: str, task_id: str, status: str = "in_progress") -> None:
    now_iso = datetime.datetime.now().isoformat()
    conn = sqlite3.connect(db_path)
    conn.execute(
        "INSERT INTO tasks (id, title, status, assignee, created_at, started_at) "
        "VALUES (?, ?, ?, 'qa02', ?, ?)",
        (task_id, f"Task {task_id}", status, now_iso, now_iso),
    )
    conn.commit()
    conn.close()


def _task_row(db_path: str, task_id: str) -> sqlite3.Row:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    conn.close()
    return row


def _event_count(db_path: str, task_id: str, kind: str) -> int:
    conn = sqlite3.connect(db_path)
    n = conn.execute(
        "SELECT COUNT(*) FROM task_events WHERE task_id = ? AND kind = ?",
        (task_id, kind),
    ).fetchone()[0]
    conn.close()
    return n


def _ledger_row(db_path: str, agent_id: str) -> sqlite3.Row:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    row = conn.execute(
        "SELECT tokens_used, cost_eur, dispatch_count, paused_at "
        "FROM role_daily_budget_ledger WHERE agent_id = ? AND usage_date = ?",
        (agent_id, rbe._today_str()),
    ).fetchone()
    conn.close()
    return row


def _approval_request(approval_db: str, amount: float = 10.0, requester: str = "bob"):
    engine = ape.ApprovalPolicyEngine(db_path=approval_db)
    return engine.evaluate_and_enqueue(
        "finance", "Suite-02 Replay-Fixture", amount=amount, requester_id=requester
    )


# ---------------------------------------------------------------------------
# Szenario 1 — DOPPELTES WEBHOOK / REPLAY
# ---------------------------------------------------------------------------

class TestM69TokenReplay:
    """M69-Freigabe-Token: Replay desselben Tokens darf exakt EINMAL wirken."""

    def test_same_token_consumed_exactly_once_sequential(self, approval_db):
        req = _approval_request(approval_db)
        issued = ape.issue_approval_token(
            req["request_id"], "approve", actor="bob",
            db_path=approval_db, now_epoch=T0,
        )
        v1 = ape.verify_approval_token(
            issued["token"], consume=True, db_path=approval_db, now_epoch=T0 + 1
        )
        v2 = ape.verify_approval_token(
            issued["token"], consume=True, db_path=approval_db, now_epoch=T0 + 1
        )
        v3 = ape.verify_approval_token(
            issued["token"], consume=True, db_path=approval_db, now_epoch=T0 + 1
        )
        assert v1["valid"] is True and v1["consumed"] is True
        # 2./3. Anfrage: deterministische Ablehnung (DUPLICATE_REJECTED)
        assert v2["valid"] is False and v2["consumed"] is False
        assert v2["reason"] == "already_used"
        assert v3["valid"] is False and v3["reason"] == "already_used"
        # Persistenz: exakt EIN Token-Row, exakt EINMAL verbraucht
        conn = sqlite3.connect(approval_db)
        rows = conn.execute(
            "SELECT jti, used_at FROM m69_approval_tokens WHERE request_id = ?",
            (req["request_id"],),
        ).fetchall()
        conn.close()
        assert len(rows) == 1
        assert rows[0][0] == issued["token_id"]
        assert rows[0][1] is not None

    def test_same_token_parallel_consume_exactly_one_wins(self, approval_db):
        """3 gleichzeitige Webhook-Worker am selben Token: nur EIN consumption."""
        req = _approval_request(approval_db)
        issued = ape.issue_approval_token(
            req["request_id"], "approve", actor="bob",
            db_path=approval_db, now_epoch=T0,
        )
        # Schema vorab anlegen, damit die Threads nur um BEGIN IMMEDIATE
        # konkurrieren (kein CREATE-TABLE-Rennen).
        ape._init_token_db(approval_db).close()

        results = []
        barrier = threading.Barrier(3)

        def _consume():
            barrier.wait()
            results.append(
                ape.verify_approval_token(
                    issued["token"], consume=True,
                    db_path=approval_db, now_epoch=T0 + 1,
                )
            )

        threads = [threading.Thread(target=_consume) for _ in range(3)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=30)
        assert len(results) == 3
        winners = [r for r in results if r["valid"]]
        losers = [r for r in results if not r["valid"]]
        assert len(winners) == 1 and winners[0]["consumed"] is True
        assert len(losers) == 2
        # Verlierer sind deterministisch abgelehzt (kein valid-Durchlauf)
        assert all(
            r["reason"] in ("already_used", "already_used_or_expired") for r in losers
        )
        conn = sqlite3.connect(approval_db)
        used = conn.execute(
            "SELECT COUNT(*) FROM m69_approval_tokens "
            "WHERE jti = ? AND used_at IS NOT NULL",
            (issued["token_id"],),
        ).fetchone()[0]
        conn.close()
        assert used == 1

    def test_issuance_replay_mints_distinct_jti_per_request(self, approval_db):
        """request_id ist in m69_approval_tokens NICHT dedupliziert (by design).

        Dedup-Schicht ist der jti-PRIMARY-KEY + Einmalverbrauch; die Issuance
        selbst erzeugt pro Aufruf eine neue (jti-)Kapazitaet. Dokumentiertes
        Ist-Verhalten: ein Replay der Issuance mintet zusaetzliche,
        jeweils EINMAL verbrauchbare Tokens — kein Fehler, aber keine
        generische Webhook-Idempotenz (siehe Bericht, Coverage-Luecke).
        """
        req = _approval_request(approval_db)
        tokens = [
            ape.issue_approval_token(
                req["request_id"], "approve", actor="bob",
                db_path=approval_db, now_epoch=T0,
            )
            for _ in range(3)
        ]
        assert len({t["token_id"] for t in tokens}) == 3  # 3 distinct jti
        conn = sqlite3.connect(approval_db)
        n = conn.execute(
            "SELECT COUNT(*) FROM m69_approval_tokens WHERE request_id = ?",
            (req["request_id"],),
        ).fetchone()[0]
        conn.close()
        assert n == 3
        # Jedes Token ist unabhaengig EINMAL verbrauchbar
        for t in tokens:
            first = ape.verify_approval_token(
                t["token"], consume=True, db_path=approval_db, now_epoch=T0 + 1
            )
            assert first["valid"] is True and first["consumed"] is True
            second = ape.verify_approval_token(
                t["token"], consume=True, db_path=approval_db, now_epoch=T0 + 1
            )
            assert second["valid"] is False and second["reason"] == "already_used"

    def test_expired_token_is_never_consumed_time_freeze(self, approval_db):
        """Time-Freeze: Token mit manipuliertem/verspaetetem expiry wird
        deterministisch abgelehnt und NICHT verbraucht (used_at bleibt NULL)."""
        req = _approval_request(approval_db)
        issued = ape.issue_approval_token(
            req["request_id"], "approve", actor="bob",
            ttl_seconds=30, db_path=approval_db, now_epoch=T0,
        )
        assert issued["ttl_seconds"] == 30
        late1 = ape.verify_approval_token(
            issued["token"], consume=True, db_path=approval_db, now_epoch=T0 + 31
        )
        late2 = ape.verify_approval_token(
            issued["token"], consume=True, db_path=approval_db, now_epoch=T0 + 60
        )
        assert late1["valid"] is False and late1["reason"] == "expired"
        assert late2["valid"] is False and late2["reason"] == "expired"
        conn = sqlite3.connect(approval_db)
        used = conn.execute(
            "SELECT COUNT(*) FROM m69_approval_tokens WHERE used_at IS NOT NULL"
        ).fetchone()[0]
        conn.close()
        assert used == 0


class TestApprovalRequestReplay:
    """Freigabeanfrage: Replay nach terminalem Status wird abgelehnt."""

    def test_approve_replay_after_final_status_rejected(self, approval_db):
        engine = ape.ApprovalPolicyEngine(db_path=approval_db)
        req = engine.evaluate_and_enqueue(
            "finance", "Suite-02 4-Augen-Replay", amount=600.0, requester_id="bob"
        )
        assert req["requires_four_eyes"] is True
        engine.approve_request(req["request_id"], "alice")       # 1. Freigabe
        engine.approve_request(req["request_id"], "carol")      # 2. Freigabe -> approved
        assert engine.get_request(req["request_id"])["status"] == "approved"
        # Replay derselben (bzw. jeder weiterer) Freigabe-Webhooks:
        with pytest.raises(ValueError, match="aktueller Status: approved"):
            engine.approve_request(req["request_id"], "dave")
        with pytest.raises(ValueError):
            engine.approve_request(req["request_id"], "alice")  # nochmal derselbe
        row = engine.get_request(req["request_id"])
        assert row["status"] == "approved"
        assert row["second_approver"].startswith("carol")


class TestBudgetReplay:
    """BudgetBank Reserve->Settle: Replay darf Budget exakt EINMAL abbuchen."""

    def test_settle_replay_books_ledger_exactly_once(self, budget_db):
        rbe.allocate_task_budget_to_subagents(
            parent_task_id="T02-PARENT", total_token_budget=10000,
            subtasks=[], total_cost_limit_eur=1.0, db_path=budget_db,
        )
        bank = _budget_bank(budget_db)
        res = bank.reserve(
            "qa02", task_id="T02-PARENT",
            estimated_tokens=5000, estimated_cost_eur=0.20,
        )
        assert res["allowed"] is True
        rid = res["reservation_id"]

        s1 = bank.settle(rid, actual_tokens=5000, actual_cost_usd=0.22, cost_eur=0.20)
        s2 = bank.settle(rid, actual_tokens=5000, actual_cost_usd=0.22, cost_eur=0.20)
        s3 = bank.settle(rid, actual_tokens=5000, actual_cost_usd=0.22, cost_eur=0.20)

        assert s1["status"] == "settled"
        # 2./3. Replay: deterministisch not_found, KEINE Zweitabbuchung
        assert s2["status"] == "not_found"
        assert s3["status"] == "not_found"

        led = _ledger_row(budget_db, "qa02")
        assert led is not None
        assert led["tokens_used"] == 5000        # exakt EINMAL abgebucht
        assert abs(led["cost_eur"] - 0.20) < 1e-9
        assert led["dispatch_count"] == 1

        conn = sqlite3.connect(budget_db)
        row = conn.execute(
            "SELECT status, settled_at FROM budget_reservations WHERE reservation_id = ?",
            (rid,),
        ).fetchone()
        conn.close()
        assert row[0] == "settled" and row[1] is not None

    def test_reserve_replay_counted_in_hard_cap_no_toctou(self, budget_db):
        rbe.set_role_budget_policy(
            "qa02", daily_token_budget=8000, daily_cost_limit_eur=0.50,
            monthly_cost_limit_eur=5.00, db_path=budget_db,
        )
        rbe.allocate_task_budget_to_subagents(
            parent_task_id="T02-PARENT-CAP", total_token_budget=10000,
            subtasks=[], total_cost_limit_eur=1.0, db_path=budget_db,
        )
        bank = _budget_bank(budget_db)
        first = bank.reserve(
            "qa02", task_id="T02-PARENT-CAP",
            estimated_tokens=5000, estimated_cost_eur=0.20,
        )
        # Replay derselben Anfrage (gleiche Payload, neue reservation_id):
        second = bank.reserve(
            "qa02", task_id="T02-PARENT-CAP",
            estimated_tokens=5000, estimated_cost_eur=0.20,
        )
        assert first["allowed"] is True
        # Bereits reservierte Tokens werden ins harte Cap eingerechnet:
        # 5000 (reserved) + 5000 (estimate) > 8000 -> deterministischer Reject.
        assert second["allowed"] is False
        assert second.get("error_code") == "ROLE_TOKEN_BUDGET_EXCEEDED"
        conn = sqlite3.connect(budget_db)
        n = conn.execute(
            "SELECT COUNT(*) FROM budget_reservations WHERE agent_id = 'qa02' "
            "AND status = 'reserved'"
        ).fetchone()[0]
        conn.close()
        assert n == 1  # nur die erste Reservierung ist aktiv

    
    def test_record_budget_usage_replay_books_once_with_idempotency_key(self, budget_db):
        """B3-Fix (Phase 2): record_budget_usage kennt idempotency_key.

        Ein replayter Verbrauchs-Webhook mit stabilem Key liefert
        deterministisch das gecachte Ergebnis und bucht das Budget exakt
        EINMAL ab (keylose Buchung bleibt bewusst additiv: echter
        Verbrauch MUSS gebucht werden).
        """
        rbe.set_role_budget_policy(
            "qa02", daily_token_budget=50000, daily_cost_limit_eur=5.00,
            db_path=budget_db,
        )
        # Dieselbe (replayede) Verbrauchs-Webhook 3x mit stabilem Key:
        results = [
            rbe.record_budget_usage(
                "qa02", tokens_used=5000, cost_usd=0.10,
                cost_eur=0.10, db_path=budget_db,
                idempotency_key="webhook-req-b3-001",
            )
            for _ in range(3)
        ]
        led = _ledger_row(budget_db, "qa02")
        assert led is not None, "Direktbuchung hat keine Ledger-Zeile erzeugt"
        # Invariante: exakt EINMAL abgebucht.
        assert led["tokens_used"] == 5000
        assert led["dispatch_count"] == 1
        # Replay deterministisch: 2./3. Anfrage liefert das gecachte Ergebnis.
        assert results[0].get("status") == "settled"
        assert results[1].get("idempotent_replay") is True
        assert results[2].get("idempotent_replay") is True


class TestDelegationTimeoutReplay:
    """Delegations-Timeout: Replay markiert / abbricht exakt EINMAL."""

    def test_timeout_mark_replay_changes_status_once(self, kanban_db):
        tid = "T02-TIMEOUT-REPLAY"
        _insert_task(kanban_db, tid, status="in_progress")

        ok1 = _mark_delegation_task_timed_out(tid, "länger als 15 Minuten")
        ok2 = _mark_delegation_task_timed_out(tid, "länger als 15 Minuten (Replay)")
        ok3 = _mark_delegation_task_timed_out(tid, "länger als 15 Minuten (Replay)")

        assert ok1 is True
        # Status-CAS: bereits terminale Status werden nie ueberschrieben
        assert ok2 is False
        assert ok3 is False

        row = _task_row(kanban_db, tid)
        assert row["status"] == "cancelled"
        assert str(row["result"]).startswith("DELEGATION-TIMEOUT:")
        # Grund des ERSTEN Abbruchs bleibt erhalten (kein Ueberschreiben)
        assert "15 Minuten" in str(row["result"])
        assert "Replay" not in str(row["result"])
        # Exakt EIN cancelled-Event trotz 3 Aufrufe
        assert _event_count(kanban_db, tid, "cancelled") == 1

    def test_cancelled_event_dedup_with_parallel_watchers(self, kanban_db):
        tid = "T02-CANCEL-EVENT-DEDUP"
        _insert_task(kanban_db, tid, status="in_progress")

        barrier = threading.Barrier(3)
        errors = []

        def _write():
            try:
                barrier.wait()
                _write_cancelled_event_sync(tid, "parallel watcher", "in_progress")
            except Exception as exc:  # pragma: no cover
                errors.append(exc)

        threads = [threading.Thread(target=_write) for _ in range(3)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=30)
        assert not errors
        # Zwei parallele Watcher duerfen nur EIN cancelled-Event erzeugen (D08-M2)
        assert _event_count(kanban_db, tid, "cancelled") == 1
        # Der Task selbst bleibt unveraendert (nur das Event wird geschrieben)
        assert _task_row(kanban_db, tid)["status"] == "in_progress"


# ---------------------------------------------------------------------------
# Szenario 2 — OUT-OF-ORDER-EVENTS (verspaetete Subagenten-Callbacks)
# ---------------------------------------------------------------------------

class TestOutOfOrderLateCallbacks:
    """Verspaetete Callbacks nach Timeout-Abbruch duerfen 'cancelled'
    (terminal) NICHT ueberschreiben."""

    def test_handle_delegation_timeout_persists_terminal_state(self, kanban_db):
        """Vollstaendiger Timeout-Handler: Markierung, DLQ-Enqueue, Cancel,
        Quittung — Reihenfolge & Persistenz gegen tmp_path-Kanban-DB."""
        tid = "T02-FULL-TIMEOUT"
        _insert_task(kanban_db, tid, status="in_progress")
        reason = asyncio.run(
            delegation_mod._handle_delegation_timeout(
                tid, "sess_t02", "qa02", 900.0,
                worker=None, child_scope=None,
            )
        )
        assert "900" in reason
        row = _task_row(kanban_db, tid)
        assert row["status"] == "cancelled"
        assert str(row["result"]).startswith("DELEGATION-TIMEOUT:")
        assert _event_count(kanban_db, tid, "cancelled") == 1

    
    def test_late_blocked_mark_must_not_overwrite_cancelled(self, kanban_db):
        tid = "T02-LATE-BLOCKED"
        _insert_task(kanban_db, tid, status="in_progress")
        assert _mark_delegation_task_timed_out(tid, "Deadline 900s") is True
        assert _task_row(kanban_db, tid)["status"] == "cancelled"
        # Verspaeteter Spawn-Failure-Callback (out-of-order):
        _mark_delegation_blocked(tid, "worker spawn failed (late)")
        # Invariante: terminaler Status bleibt 'cancelled'.
        current = _task_row(kanban_db, tid)
        assert current["status"] == "cancelled", (
            f"BUG reproduziert: 'cancelled' wurde zu '{current['status']}' "
            f"ueberschrieben (block_kind={current['block_kind']})"
        )

    
    def test_late_done_callback_must_not_overwrite_cancelled(self, kanban_db):
        tid = "T02-LATE-DONE"
        _insert_task(kanban_db, tid, status="in_progress")
        assert _mark_delegation_task_timed_out(tid, "Deadline 900s") is True
        assert _task_row(kanban_db, tid)["status"] == "cancelled"
        _completed_at_at_timeout = _task_row(kanban_db, tid)["completed_at"]
        # Verspaeteter Subagenten-Callback via generischem Status-Endpoint:
        # Fix (Phase 2): der Terminal-State-Guard weist den Wechsel hart mit
        # HTTP 409 ab, statt den terminalen Status still zu ueberschreiben.
        from fastapi import HTTPException as _FHI
        with pytest.raises(_FHI) as excinfo:
            operations_api._update_task_status_db(
                tid, "done", "late subagent result (out-of-order)",
                False, "late-callback",
            )
        assert excinfo.value.status_code == 409
        current = _task_row(kanban_db, tid)
        assert current["status"] == "cancelled", (
            f"BUG reproduziert: 'cancelled' wurde zu '{current['status']}' "
            "ueberschrieben"
        )
        # completed_at stammt vom Timeout-Marker selbst (berechtigt) — der
        # abgewiesene Late-Callback darf es nicht mehr veraendern.
        assert current["completed_at"] == _completed_at_at_timeout