# -*- coding: utf-8 -*-
"""_tmp_suite_03 — High-Concurrency-, Deadlock- & Race-Condition-Tests.

Agent 03 (Soul: ``database_performance_tuner``) — Phase 1 der
DEEP-RUNTIME-Fixtures (siehe ``audit_reports/DEEP_TEST_FIXTURES.md``).

Zielmodule:
- ``backend/role_budget_engine.py`` — BudgetBank (Reserve → Settle/Release
  unter ``BEGIN IMMEDIATE``), Tab. ``budget_reservations`` (``expires_at``,
  ``settled_at``), ``init_budget_tables``, ``check_budget_gate``,
  ``record_budget_usage``, ``set_role_budget_policy``.
- ``archon/core/dispatch_budget_cache.py`` — ``_reserve_trajectory_budget_sync``.

Szenarien:
1. 25-Thread-Budget-Sturm gegen ein knappes Rollen-Gesamtbudget.
2. Exception-Release mitten im gehaltenen Budget-Lock (RuntimeError +
   BaseException/KeyboardInterrupt-Simulation) — Folge-Reserve ohne Deadlock.
3. TTL-Ablauf abgelaufener Reservierungen unter Last — abgelaufene
   Reservierungen dürfen nicht als liveness-Budget zählen.

STOP-REGELN (Fixture-Spec §2): 100 % Isolation über ``tmp_path`` /
conftest-``ARCHON_DATA_DIR`` (fail-closed); niemals
``ARCHON_TEST_DB_ISOLATION=0``; keine Writes nach ``./data/**``, kein docker,
kein git. Nur ``python -m pytest tests/_tmp_suite_03.py -v`` aus dem Repo-Root.
"""

from __future__ import annotations

import concurrent.futures
import datetime
import random
import threading
import time
import uuid

import pytest

from backend import role_budget_engine as rbe
from backend.role_budget_engine import (
    BudgetBank,
    check_budget_gate,
    init_budget_tables,
    record_budget_usage,
    set_role_budget_policy,
)

# ---------------------------------------------------------------------------
# Helpers / Isolation
# ---------------------------------------------------------------------------

_BUSY_MARKERS = (
    "database is locked",
    "database table is locked",
    "sqlite_busy",
    "sqlite_busyerror",
    "database schema is locked",
)


def _is_busy_result(result: dict) -> bool:
    """Erkennt BUSY/LOCKED-Fragmente in BudgetBank-Rückgaben (fail-closed textuell)."""
    if not isinstance(result, dict):
        return False
    text = " ".join(
        str(result.get(key, "")) for key in ("reason", "error_code", "status", "detail")
    ).lower()
    return any(marker in text for marker in _BUSY_MARKERS)


@pytest.fixture(autouse=True)
def _suite03_env_guard(monkeypatch: pytest.MonkeyPatch) -> None:
    """Deterministische Caps: globales Tages-Cap raus, Hard-Cap-Opt-Out verboten."""
    monkeypatch.delenv("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", raising=False)
    monkeypatch.delenv("ARCHON_ALLOW_HARD_CAP_OFF", raising=False)


def _alloc_task_row(db: str, task_id: str, agent: str, token_budget: int, eur: float) -> None:
    """Legt eine harte task_budget_allocations-Zeile an (Reserve fail-closed ohne sie)."""
    now_iso = datetime.datetime.now().isoformat()
    with rbe._get_conn(db) as conn:
        conn.execute(
            """
            INSERT INTO task_budget_allocations (
                task_id, parent_task_id, agent_id, token_budget, tokens_used,
                cost_limit_eur, cost_used_eur, complexity_weight, budget_share_pct,
                allow_autonomous_hiring, status, created_at, updated_at
            ) VALUES (?, NULL, ?, ?, 0, ?, 0.0, 1.0, 100.0, 0, 'active', ?, ?)
            """,
            (task_id, agent, token_budget, eur, now_iso, now_iso),
        )
        conn.commit()


def _set_policy(db: str, agent: str, tokens: int, eur: float, monthly: float) -> None:
    set_role_budget_policy(
        agent_id=agent,
        daily_token_budget=tokens,
        daily_cost_limit_eur=eur,
        monthly_cost_limit_eur=monthly,
        db_path=db,
    )


# ---------------------------------------------------------------------------
# Szenario 1 — 25-THREAD BUDGET-STURM
# ---------------------------------------------------------------------------

S1_N_TICKETS = 25
S1_TOKEN_CAP = 50_000
S1_EUR_CAP = 2.0


def test_s1_25_thread_budget_storm_never_exceeds_total_budget(tmp_path) -> None:
    """25 parallele Tickets (zufällige Kosten) gegen knappes Gesamtbudget.

    Invarianten (Fixture-Spec Szenario 1):
    - Summe aller abgebuchten Kosten (Settle) <= Gesamtbudget (Tokens + EUR).
    - 0 SQLITE_BUSY-Fehler (kein 'database is locked' in irgendeinem Result).
    - 0 negative Restbudgets (Ledger-Used <= Cap je Agent; Task-Used <= Task-Cap).
    """
    db = str(tmp_path / "storm.db")
    init_budget_tables(db)
    _set_policy(db, "storm_worker", S1_TOKEN_CAP, S1_EUR_CAP, 100.0)
    bank = BudgetBank(db_path=db)

    # Reproduzierbare Zufallskosten: Token-Estimates so gewählt, dass die
    # Summe (62.500..100.000) das knappe Cap (50.000) garantiert übersteigt
    # -> es MUSS kontrolliert geblockt werden, ohne es zu überschreiten.
    rng = random.Random(20261130)
    tickets = []
    for i in range(S1_N_TICKETS):
        est_tok = rng.randint(2500, 4000)
        est_eur = round(rng.uniform(0.05, 0.25), 4)
        tickets.append((f"ticket-{i:02d}", est_tok, est_eur))
    assert sum(t[1] for t in tickets) > S1_TOKEN_CAP  # Cap ist wirklich knapp
    for tid, _, _ in tickets:
        _alloc_task_row(db, tid, "storm_worker", 60_000, 3.0)

    barrier = threading.Barrier(S1_N_TICKETS)
    results: dict[str, dict] = {}
    latencies: list[float] = []

    def work(ticket) -> dict:
        tid, est_tok, est_eur = ticket
        barrier.wait(timeout=60)
        t0 = time.monotonic()
        res = bank.reserve(
            agent_id="storm_worker",
            task_id=tid,
            estimated_tokens=est_tok,
            estimated_cost_eur=est_eur,
        )
        latency = time.monotonic() - t0
        out = {"reserve": res, "settle": None, "latency": latency}
        if res.get("allowed"):
            out["settle"] = bank.settle(
                res["reservation_id"],
                actual_tokens=est_tok,
                actual_cost_usd=round(est_eur, 6),
                cost_eur=est_eur,
            )
        return out

    with concurrent.futures.ThreadPoolExecutor(max_workers=S1_N_TICKETS) as ex:
        futs = {ex.submit(work, t): t[0] for t in tickets}
        for fut, tid in futs.items():
            results[tid] = fut.result(timeout=180)  # kein Timeout-Deadlock
            latencies.append(results[tid]["latency"])

    # --- Assertion 1: 0 SQLITE_BUSY / LOCKED ---
    busy = [
        (tid, r)
        for tid, r in results.items()
        if _is_busy_result(r["reserve"]) or _is_busy_result(r["settle"])
    ]
    assert busy == [], f"SQLITE_BUSY-Fehler im Sturm: {busy}"

    # --- Gate-Resultate sind binär sauber (allowed oder Budget-Block, nie Error) ---
    allowed_codes = {
        "ROLE_TOKEN_BUDGET_EXCEEDED",
        "ROLE_EUR_BUDGET_EXCEEDED",
        "ROLE_MONTHLY_EUR_BUDGET_EXCEEDED",
        "TASK_TOKEN_BUDGET_EXCEEDED",
        "TASK_EUR_BUDGET_EXCEEDED",
        "TASK_BUDGET_NOT_REGISTERED",
        "ROLE_PAUSED_BUDGET",
    }
    n_allowed = 0
    for tid, r in results.items():
        res = r["reserve"]
        assert isinstance(res.get("allowed"), bool)
        if res["allowed"] is True:
            n_allowed += 1
            assert res.get("reservation_id"), f"{tid}: Reservierung ohne ID"
            assert r["settle"]["status"] == "settled", f"{tid}: settle={r['settle']}"
            assert r["settle"]["late_settlement"] is False
        else:
            assert res.get("error_code") in allowed_codes, f"{tid}: {res}"
    assert n_allowed >= 1, "mindestens das erste Ticket muss durchs Gate kommen"
    assert n_allowed < S1_N_TICKETS, "knappes Cap muss mindestens ein Ticket blocken"

    # --- Assertion 2: Summe aller abgebuchten Kosten <= Gesamtbudget ---
    settled = [r for r in results.values() if r["settle"]]
    total_tok = sum(r["settle"]["tokens_used"] for r in settled)
    total_eur = sum(r["settle"]["cost_eur"] for r in settled)
    assert total_tok <= S1_TOKEN_CAP, f"Token-Overdraft: {total_tok} > {S1_TOKEN_CAP}"
    assert total_eur <= S1_EUR_CAP + 1e-6, f"EUR-Overdraft: {total_eur} > {S1_EUR_CAP}"

    # --- Assertion 3: Ledger == Summe der Settles; 0 negative Restbudgets ---
    with rbe._get_conn(db) as conn:
        row = conn.execute(
            "SELECT tokens_used, cost_eur FROM role_daily_budget_ledger "
            "WHERE agent_id = 'storm_worker' AND usage_date = ?",
            (rbe._today_str(),),
        ).fetchone()
        task_rows = conn.execute(
            "SELECT task_id, tokens_used, cost_used_eur FROM task_budget_allocations"
        ).fetchall()
        res_rows = conn.execute(
            "SELECT status, COUNT(*) c FROM budget_reservations GROUP BY status"
        ).fetchall()
    assert row is not None, "Ledger-Zeile fehlt"
    used_tok, used_eur = int(row["tokens_used"]), float(row["cost_eur"])
    assert used_tok == total_tok, "Ledger != Summe der Settles (Buchungsverlust)"
    assert used_eur <= S1_EUR_CAP + 1e-6
    remaining_tokens = S1_TOKEN_CAP - used_tok
    remaining_eur = S1_EUR_CAP - used_eur
    assert remaining_tokens >= 0, f"negatives Token-Restbudget: {remaining_tokens}"
    assert remaining_eur >= -1e-6, f"negatives EUR-Restbudget: {remaining_eur}"

    # Task-Ebene: kein Ticket über sein eigenes hartes Cap gebucht
    for tr in task_rows:
        if str(tr["task_id"]).startswith("ticket-"):
            assert int(tr["tokens_used"]) <= 60_000
            assert float(tr["cost_used_eur"]) <= 3.0 + 1e-6

    # Reservierungen: alle abgerechneten haben status='settled' + settled_at
    res_status = {str(r["status"]): int(r["c"]) for r in res_rows}
    assert res_status.get("reserved", 0) == 0
    assert res_status.get("settled", 0) == n_allowed

    # Determinismus: keine Reserve hat unendlich lang geblockt (busy-free)
    assert max(latencies) < 30.0, f"max. Reserve-Latenz {max(latencies):.2f}s zu hoch"


# ---------------------------------------------------------------------------
# Szenario 2 — LOCK-INVERSION & EXCEPTION-RELEASE
# ---------------------------------------------------------------------------

def _s2_setup(db: str) -> BudgetBank:
    init_budget_tables(db)
    for agent in ("boom_agent", "ki_agent", "ok_agent"):
        _set_policy(db, agent, 10_000, 1.0, 5.0)
        # Reserve ist fail-closed: task_id ohne Allokationszeile wird verweigert.
        _alloc_task_row(db, f"{agent.split('_')[0]}-task", agent, 60_000, 3.0)
    for i in range(10):
        _alloc_task_row(db, f"follow-{i:02d}", "ok_agent", 60_000, 3.0)
    return BudgetBank(db_path=db)


def test_s2_runtimeerror_mid_budget_lock_releases_for_next_thread(
    tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """RuntimeError mitten im gehaltenen BEGIN-IMMEDIATE-Lock (BudgetBank.reserve).

    Erwartung: rollback im except-Pfad, Lock sofort frei, Folge-Reserve
    deterministisch in endlicher Zeit (kein Deadlock, kein 5s-BUSY-Wartetor).
    """
    db = str(tmp_path / "lock_runtimeerror.db")
    bank = _s2_setup(db)

    original_policy = BudgetBank._policy

    def exploding_policy(self, conn, aid):
        if aid == "boom_agent":
            raise RuntimeError("injected-mid-budget-lock")
        return original_policy(self, conn, aid)

    monkeypatch.setattr(BudgetBank, "_policy", exploding_policy)

    boom = bank.reserve(
        agent_id="boom_agent",
        task_id="boom-task",
        estimated_tokens=1000,
        estimated_cost_eur=0.1,
    )
    # RuntimeError wurde gefangen (kein Crash), aber als Fehler-result gemeldet:
    assert boom["allowed"] is False
    assert boom.get("error_code") == "BUDGET_RESERVATION_ERROR"
    assert "injected-mid-budget-lock" in str(boom.get("reason", ""))
    assert not _is_busy_result(boom), "RuntimeError fälschlich als BUSY klassifiziert"

    # Kein Reservierungs-Schrieb aus dem abgebrochenen Versuch übrig:
    with rbe._get_conn(db) as conn:
        leaked = conn.execute(
            "SELECT COUNT(*) c FROM budget_reservations WHERE agent_id = 'boom_agent'"
        ).fetchone()["c"]
    assert int(leaked) == 0, "abgebrochene Reserve hinterlässt Reservierungszeile"

    # Folge-Reserve: Lock sofort frei — deterministisch, deutlich unter dem
    # 5000-ms-busy_timeout (ein verlorener Lock würde erst nach 5 s BUSY werfen).
    t0 = time.monotonic()
    ok = bank.reserve(
        agent_id="ok_agent",
        task_id="ok-task",
        estimated_tokens=1000,
        estimated_cost_eur=0.1,
    )
    dt = time.monotonic() - t0
    assert ok["allowed"] is True, f"Folge-Reserve blockiert: {ok}"
    assert dt < 4.0, f"Folge-Reserve brauchte {dt:.2f}s — Lock nicht sofort frei"
    # Und aufräumen, damit nachfolgende Szenarien sauber bleiben:
    bank.release(ok["reservation_id"], reason="test-cleanup")


def test_s2_baseexception_keyboardinterrupt_mid_budget_lock_releases(
    tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """BaseException-Abbruch (KeyboardInterrupt) mitten im Budget-Lock.

    KeyboardInterrupt läuft am ``except Exception`` der Reserve vorbei;
    der Lock muss trotzdem über ``finally: conn.close()`` freigegeben werden.
    """
    db = str(tmp_path / "lock_keyboardinterrupt.db")
    bank = _s2_setup(db)

    original_policy = BudgetBank._policy

    def ki_policy(self, conn, aid):
        if aid == "ki_agent":
            raise KeyboardInterrupt("simulated-cancel-mid-budget-lock")
        return original_policy(self, conn, aid)

    monkeypatch.setattr(BudgetBank, "_policy", ki_policy)

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as ex:
        fut = ex.submit(
            bank.reserve,
            agent_id="ki_agent",
            task_id="ki-task",
            estimated_tokens=1000,
            estimated_cost_eur=0.1,
        )
        with pytest.raises(KeyboardInterrupt):
            fut.result(timeout=30)

    # Kein Reservierungsschrieb, kein offener Lock vom abgebrochenen Versuch:
    with rbe._get_conn(db) as conn:
        leaked = conn.execute(
            "SELECT COUNT(*) c FROM budget_reservations WHERE agent_id = 'ki_agent'"
        ).fetchone()["c"]
    assert int(leaked) == 0

    # Folge-Reserve (nächster 'Thread') erhält den Lock sofort, deterministisch:
    t0 = time.monotonic()
    ok = bank.reserve(
        agent_id="ok_agent",
        task_id="ok-task",
        estimated_tokens=1000,
        estimated_cost_eur=0.1,
    )
    dt = time.monotonic() - t0
    assert ok["allowed"] is True, f"Folge-Reserve blockiert: {ok}"
    assert dt < 4.0, f"Folge-Reserve brauchte {dt:.2f}s — Deadlock/Verzögerung nach BaseException"
    bank.release(ok["reservation_id"], reason="test-cleanup")


def test_s2_lock_handover_under_mixed_load_after_baseexception(
    tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Nach dem BaseException-Abbruch laufen 10 parallele Folge-Reserves ohne Deadlock."""
    db = str(tmp_path / "lock_handover.db")
    bank = _s2_setup(db)

    original_policy = BudgetBank._policy

    def ki_policy(self, conn, aid):
        if aid == "ki_agent":
            raise KeyboardInterrupt("simulated-cancel-mid-budget-lock")
        return original_policy(self, conn, aid)

    monkeypatch.setattr(BudgetBank, "_policy", ki_policy)

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as ex:
        fut = ex.submit(
            bank.reserve,
            agent_id="ki_agent",
            task_id="ki-task",
            estimated_tokens=100,
            estimated_cost_eur=0.01,
        )
        with pytest.raises(KeyboardInterrupt):
            fut.result(timeout=30)

    n = 10
    barrier = threading.Barrier(n)

    def follower(i: int) -> dict:
        barrier.wait(timeout=30)
        return bank.reserve(
            agent_id="ok_agent",
            task_id=f"follow-{i:02d}",
            estimated_tokens=100,
            estimated_cost_eur=0.01,
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=n) as ex:
        futs = [ex.submit(follower, i) for i in range(n)]
        outs = [f.result(timeout=120) for f in futs]

    assert all(o["allowed"] for o in outs), f"Folge-Reserves nach Abbruch geblockt: {outs}"
    assert not any(_is_busy_result(o) for o in outs)
    # Aufräumen der Live-Reservierungen:
    for o in outs:
        bank.release(o["reservation_id"], reason="test-cleanup")


# ---------------------------------------------------------------------------
# Szenario 3 — TTL-ABLAUF UNTER LAST
# ---------------------------------------------------------------------------

def test_s3a_expired_reservations_not_counted_as_live_budget(tmp_path) -> None:
    """Abgelaufene Reservierungen (expires_at in Vergangenheit) zählen nicht als live.

    Setup: 15 Reservierungen à 1000 Tokens/0,05 EUR, deren TTL abgelaufen ist
    (15.000 Tokens bzw. 0,75 EUR 'Kadaver'). Ein neues Ticket mit 15.000
    Tokens/0,80 EUR MUSS durchs Gate — nur wenn die Kadaver ignoriert werden.
    """
    db = str(tmp_path / "ttl.db")
    init_budget_tables(db)
    _set_policy(db, "ttl_agent", 20_000, 1.0, 50.0)
    bank = BudgetBank(db_path=db)

    rids = []
    for i in range(15):
        tid = f"old-{i:02d}"
        _alloc_task_row(db, tid, "ttl_agent", 60_000, 3.0)
        r = bank.reserve(
            agent_id="ttl_agent", task_id=tid,
            estimated_tokens=1000, estimated_cost_eur=0.05,
        )
        assert r["allowed"] is True, f"Baseline-Reserve {tid} geblockt: {r}"
        rids.append(r["reservation_id"])

    # TTL kippen: expires_at in die Vergangenheit (Simulation abgelaufener TTL)
    past = (datetime.datetime.now() - datetime.timedelta(hours=2)).isoformat()
    with rbe._get_conn(db) as conn:
        conn.executemany(
            "UPDATE budget_reservations SET expires_at = ? WHERE reservation_id = ?",
            [(past, rid) for rid in rids],
        )
        conn.commit()

    # Read-only-Sicht der BudgetBank: Live-Reservierungen == 0
    now = datetime.datetime.now().isoformat()
    with rbe._get_conn(db) as conn:
        res_tok, res_eur = BudgetBank._reserved(conn, "ttl_agent", None, now)
    assert (res_tok, res_eur) == (0, 0.0), (
        f"abgelaufene Reservierungen zählen als live: {(res_tok, res_eur)}"
    )

    # Neues Ticket sieht korrektes Rest-Budget (0 used / 0 live reserved):
    _alloc_task_row(db, "fresh-ticket", "ttl_agent", 60_000, 3.0)
    fresh = bank.reserve(
        agent_id="ttl_agent",
        task_id="fresh-ticket",
        estimated_tokens=15_000,
        estimated_cost_eur=0.80,
    )
    assert fresh["allowed"] is True, (
        f"Rest-Budget falsch: abgelaufene Kadaver blockieren (res=15.000): {fresh}"
    )
    assert not _is_busy_result(fresh)

    # Der Reserve-Aufruf hat den Sweep durchgeführt: Kadaver status='expired'
    # UND settled_at gesetzt (Expiry-Logik der BudgetBank).
    with rbe._get_conn(db) as conn:
        rows = conn.execute(
            "SELECT status, settled_at FROM budget_reservations WHERE reservation_id IN "
            f"({','.join('?' * len(rids))})",
            rids,
        ).fetchall()
    assert rows, "Sweep hat Zeilen gelöscht statt zu expirieren"
    assert all(str(r["status"]) == "expired" and r["settled_at"] for r in rows), (
        f"Sweep-Status: {[(r['status'], r['settled_at']) for r in rows]}"
    )

    # Late-Settle einer abgelaufenen Reservierung: REAL gebuchter Verbrauch
    # muss trotz Ablauf durchgebucht werden (D13/MED) -> late_settlement=True.
    late = bank.settle(rids[0], actual_tokens=900, actual_cost_usd=0.04, cost_eur=0.04)
    assert late["status"] == "settled"
    assert late["late_settlement"] is True, f"late_settlement fehlt: {late}"

    # Release einer (nun expired) Reservierung ist idempotent-fail-closed:
    rel = bank.release(rids[1], reason="nach-ablauf")
    assert rel["status"] in ("not_found", "released")

    bank.release(fresh["reservation_id"], reason="test-cleanup")


def test_s3b_ttl_expiry_under_parallel_load(tmp_path) -> None:
    """TTL-Churn unter Last: Expiry-Sweep rennt gegen parallele neue Tickets.

    6 Churner-Threads (reservieren + TTL sofort ablaufen lassen) vs.
    6 Ticket-Threads (3 Reserves je) — Invarianten:
    - 0 SQLITE_BUSY, keine Thread-Crashes,
    - abgelaufene Reservierungen zählen nie als live (finaler Full-Cap-Beweis),
    - Summe Live-Reservierungen + Used <= Cap.
    """
    db = str(tmp_path / "ttl_load.db")
    init_budget_tables(db)
    token_cap, eur_cap = 30_000, 3.0
    _set_policy(db, "ttl_agent", token_cap, eur_cap, 50.0)
    bank = BudgetBank(db_path=db)

    churn_threads, churn_iters = 6, 4
    ticket_threads, ticket_iters = 6, 3
    n_total = churn_threads + ticket_threads

    for i in range(churn_threads):
        for it in range(churn_iters):
            _alloc_task_row(db, f"churn-{i}-{it}", "ttl_agent", 60_000, 3.0)
    for i in range(ticket_threads):
        for it in range(ticket_iters):
            _alloc_task_row(db, f"new-{i}-{it}", "ttl_agent", 60_000, 3.0)

    barrier = threading.Barrier(n_total)
    busy_hits: list[str] = []
    ticket_results: list[dict] = []
    lock = threading.Lock()

    def churner(idx: int) -> None:
        barrier.wait(timeout=30)
        for it in range(churn_iters):
            r = bank.reserve(
                agent_id="ttl_agent",
                task_id=f"churn-{idx}-{it}",
                estimated_tokens=500,
                estimated_cost_eur=0.05,
            )
            if _is_busy_result(r):
                with lock:
                    busy_hits.append(f"churn-{idx}-{it}")
            if r.get("allowed"):
                past = (datetime.datetime.now() - datetime.timedelta(hours=1)).isoformat()
                with rbe._get_conn(db) as conn:
                    conn.execute(
                        "UPDATE budget_reservations SET expires_at = ? WHERE reservation_id = ?",
                        (past, r["reservation_id"]),
                    )
                    conn.commit()

    def ticketer(idx: int) -> None:
        barrier.wait(timeout=30)
        for it in range(ticket_iters):
            r = bank.reserve(
                agent_id="ttl_agent",
                task_id=f"new-{idx}-{it}",
                estimated_tokens=1500,
                estimated_cost_eur=0.15,
            )
            if _is_busy_result(r):
                with lock:
                    busy_hits.append(f"new-{idx}-{it}")
            with lock:
                ticket_results.append(r)

    with concurrent.futures.ThreadPoolExecutor(max_workers=n_total) as ex:
        futs = [ex.submit(churner, i) for i in range(churn_threads)]
        futs += [ex.submit(ticketer, i) for i in range(ticket_threads)]
        for f in futs:
            f.result(timeout=180)  # Timeout statt Endlos-Deadlock

    assert busy_hits == [], f"SQLITE_BUSY unter TTL-Last: {busy_hits}"
    assert ticket_results, "keine Ticket-Reserve lief zurück"
    assert any(r["allowed"] for r in ticket_results), "alle Tickets unter Last geblockt"

    # Invariante nach der Last-Phase: Used + Live-Reservierung <= Cap.
    now = datetime.datetime.now().isoformat()
    with rbe._get_conn(db) as conn:
        used_row = conn.execute(
            "SELECT tokens_used, cost_eur FROM role_daily_budget_ledger "
            "WHERE agent_id = 'ttl_agent' AND usage_date = ?",
            (rbe._today_str(),),
        ).fetchone()
        res_tok, res_eur = BudgetBank._reserved(conn, "ttl_agent", None, now)
    used_tok = int(used_row["tokens_used"]) if used_row else 0
    used_eur = float(used_row["cost_eur"]) if used_row else 0.0
    assert used_tok + res_tok <= token_cap, (
        f"Used {used_tok} + live reserved {res_tok} > Cap {token_cap}"
    )
    assert used_eur + res_eur <= eur_cap + 1e-6

    # Finaler Determinismus-Beweis: ALLE Rest-Reservierungen ablaufen lassen,
    # dann muss ein Near-Cap-Ticket durch (Kadaver zählen nicht) und ein
    # Over-Cap-Ticket muss blocken.
    past = (datetime.datetime.now() - datetime.timedelta(hours=1)).isoformat()
    with rbe._get_conn(db) as conn:
        conn.execute(
            "UPDATE budget_reservations SET expires_at = ? WHERE status = 'reserved'",
            (past,),
        )
        conn.commit()
    _alloc_task_row(db, "final-near-cap", "ttl_agent", 60_000, 3.0)
    _alloc_task_row(db, "final-over-cap", "ttl_agent", 60_000, 3.0)

    near = bank.reserve(
        agent_id="ttl_agent", task_id="final-near-cap",
        estimated_tokens=token_cap - 1, estimated_cost_eur=2.5,
    )
    assert near["allowed"] is True, (
        f"abgelaufene Reservierungen zählen noch als live: {near} "
        f"(live_reserved sollte 0 sein)"
    )
    over = bank.reserve(
        agent_id="ttl_agent", task_id="final-over-cap",
        estimated_tokens=token_cap + 1, estimated_cost_eur=0.4,
    )
    assert over["allowed"] is False
    assert over.get("error_code") in {
        "ROLE_TOKEN_BUDGET_EXCEEDED",
        "ROLE_EUR_BUDGET_EXCEEDED",
        "TASK_TOKEN_BUDGET_EXCEEDED",
        "TASK_EUR_BUDGET_EXCEEDED",
    }, f"unerwarteter Block-Code: {over}"
    assert not _is_busy_result(over)

    bank.release(near["reservation_id"], reason="test-cleanup")


# ---------------------------------------------------------------------------
# Zielmodul dispatch_budget_cache — _reserve_trajectory_budget_sync
# ---------------------------------------------------------------------------

def test_s4_reserve_trajectory_budget_sync_25_threads(tmp_path) -> None:
    """Dispatch-seitiger Chokepoint: 25 parallele Trajectory-Reservierungen.

    ``_reserve_trajectory_budget_sync`` (hop + tokens) muss unter 25 Threads
    erlaubte Reservierungen ausstellen, ohne BUSY, ohne Thread-Crash — und
    die Token-Reservierung je Trajectory korrekt buchen (isolierte conftest-DB).
    """
    from archon.core.dispatch_budget_cache import _reserve_trajectory_budget_sync

    n = 25
    est = 1000
    barrier = threading.Barrier(n)
    busy: list[str] = []

    def call(i: int) -> dict:
        barrier.wait(timeout=60)
        return _reserve_trajectory_budget_sync(
            task_id=f"traj-ticket-suite03-{i:02d}",
            agent_id=f"worker_{i:02d}",
            estimated_tokens=est,
            reason="llm_call:suite03",
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=n) as ex:
        futs = [ex.submit(call, i) for i in range(n)]
        outs = []
        for i, f in enumerate(futs):
            out = f.result(timeout=180)
            if _is_busy_result(out):
                busy.append(str(i))
            outs.append(out)

    assert busy == [], f"SQLITE_BUSY im Dispatch-Budget-Cache: {busy}"
    assert all(o["allowed"] for o in outs), f"geblockte Dispatch-Reserve: {outs}"
    assert all(o.get("reservation_id") for o in outs)
    assert all(o.get("trajectory_id", "").startswith("traj-") for o in outs)


def test_s4_hop_cap_blocks_repeats_beyond_depth() -> None:
    """Hop-Cap einer Trajectory: Wiederholte LLM-Calls desselben Agenten
    verbrauchen das Repeat-Budget (max_hops-1=2) — der 4. Call wird hart blockiert."""
    from archon.core.dispatch_budget_cache import _reserve_trajectory_budget_sync

    unique = uuid.uuid4().hex[:10]
    task_id = f"hop-cap-suite03-{unique}"
    outs = [
        _reserve_trajectory_budget_sync(
            task_id=task_id,
            agent_id="cap_worker",
            estimated_tokens=100,
            reason="llm_call:cap",
        )
        for _ in range(4)
    ]
    allowed_flags = [o["allowed"] for o in outs]
    assert allowed_flags == [True, True, True, False], (
        f"Hop/Repeat-Cap greift nicht korrekt: {allowed_flags}"
    )
    assert outs[3]["allowed"] is False
    assert not _is_busy_result(outs[3])


def test_s4_trajectory_token_cap_blocks_overdraft() -> None:
    """Token-Cap einer Trajectory (200k Default): zweite 150k-Schätzung blockt."""
    from archon.core.dispatch_budget_cache import _reserve_trajectory_budget_sync

    unique = uuid.uuid4().hex[:10]
    task_id = f"tok-cap-suite03-{unique}"
    first = _reserve_trajectory_budget_sync(
        task_id=task_id, agent_id="tok_worker", estimated_tokens=150_000,
        reason="llm_call:tok1",
    )
    assert first["allowed"] is True
    second = _reserve_trajectory_budget_sync(
        task_id=task_id, agent_id="tok_worker", estimated_tokens=150_000,
        reason="llm_call:tok2",
    )
    assert second["allowed"] is False, f"Token-Cap überschritten: {second}"
    assert not _is_busy_result(second)


# ---------------------------------------------------------------------------
# Task-Cap-Isolation (Befund F-03-1) — xfail, Fix ist Phase 2 vorbehalten
# ---------------------------------------------------------------------------


def test_s5_task_cap_must_not_consume_other_tickets_live_reservations(tmp_path) -> None:
    """Semantik des harten Task-Caps: Task B hat sein EIGENES Budget.

    Ein paralleles Ticket A (task-A) mit 9.000 Tokens Live-Reservierung darf
    die Reservierung von Ticket B (task-B, eigenes 10.000-Token-Cap) nicht
    blockieren, solange Rollen- und Task-Cap von B weit offen sind.
    """
    db = str(tmp_path / "taskcap.db")
    init_budget_tables(db)
    _set_policy(db, "task_agent", 200_000, 10.0, 500.0)  # Rollen-Cap bewusst weit
    bank = BudgetBank(db_path=db)
    _alloc_task_row(db, "task-A", "task_agent", 10_000, 5.0)
    _alloc_task_row(db, "task-B", "task_agent", 10_000, 5.0)

    a = bank.reserve(
        agent_id="task_agent", task_id="task-A",
        estimated_tokens=9_000, estimated_cost_eur=0.10,
    )
    assert a["allowed"] is True

    b = bank.reserve(
        agent_id="task_agent", task_id="task-B",
        estimated_tokens=9_000, estimated_cost_eur=0.10,
    )
    # Aktuell: TASK_TOKEN_BUDGET_EXCEEDED (0 used + 9.000 agent-weit reserviert
    # + 9.000 est > 10.000 Task-Cap von B). Erwartete Task-Cap-Semantik: erlaubt.
    assert b["allowed"] is True, (
        f"Task-Cap von B wird durch A's Live-Reservierung verbraucht: {b}"
    )



def test_s0b_monthly_eur_cap_blocks_reserve(tmp_path) -> None:
    """F-010: Monatslimit wird atomar in reserve() (BEGIN IMMEDIATE) erzwungen."""
    db = str(tmp_path / "monthly.db")
    init_budget_tables(db)
    _set_policy(db, "month_agent", 5_000, 2.0, 0.30)  # Monats-Cap absichtlich hart
    bank = BudgetBank(db_path=db)

    # Konsistenz-Vorbedingung: das read-only-Gate meldet die Ueberschreitung.
    rec = record_budget_usage(
        "month_agent", tokens_used=1000, cost_usd=0.25, cost_eur=0.25, db_path=db
    )
    assert rec["status"] == "settled"

    gate = check_budget_gate(
        "month_agent", estimated_tokens=100, estimated_cost_eur=0.10, db_path=db
    )
    usage = gate.get("usage") or {}
    assert usage.get("monthly_cost_limit_eur") == 0.30, (
        f"get_role_budget_policy liest falsches Monatslimit: {usage}"
    )

    blocked = bank.reserve(
        agent_id="month_agent", estimated_tokens=100, estimated_cost_eur=0.10
    )
    # 0.25 EUR gebucht + 0.10 est > 0.30 EUR Monats-Cap -> MUSS hart blockieren.
    assert blocked["allowed"] is False, (
        f"reserve() ignoriert konfiguriertes Monats-Cap: {blocked} "
        f"(m_eur=0.25 + est 0.10 > limit 0.30)"
    )
    assert blocked.get("error_code") == "ROLE_MONTHLY_EUR_BUDGET_EXCEEDED"
    assert not _is_busy_result(blocked)

def test_s0_gate_sees_live_reservations_and_release_frees_budget(tmp_path) -> None:
    """check_budget_gate (read-only) + record_budget_usage (Direktbuchung).

    - Gate sieht agent-weite Live-Reservierungen (TOCTOU-Fix der BudgetBank),
    - release() macht den Platz wieder frei,
    - record_budget_usage bucht echten Verbrauch direkt in den Ledger.
    """
    db = str(tmp_path / "gate.db")
    init_budget_tables(db)
    _set_policy(db, "gate_agent", 5_000, 0.5, 50.0)
    bank = BudgetBank(db_path=db)

    pre = check_budget_gate(
        "gate_agent", task_id="g1", estimated_tokens=1000, estimated_cost_eur=0.1, db_path=db
    )
    assert pre["allowed"] is True, f"leeres Gate geblockt: {pre}"

    hold = bank.reserve(
        agent_id="gate_agent", estimated_tokens=4000, estimated_cost_eur=0.4
    )
    assert hold["allowed"] is True

    # Gate (read-only) muss die Live-Reservierung sehen: 4000 + 2000 > 5000
    blocked = check_budget_gate(
        "gate_agent", task_id="g2", estimated_tokens=2000, estimated_cost_eur=0.1, db_path=db
    )
    assert blocked["allowed"] is False
    assert blocked.get("error_code") == "ROLE_TOKEN_BUDGET_EXCEEDED"
    assert not _is_busy_result(blocked)

    # Release -> Platz wieder frei
    rel = bank.release(hold["reservation_id"], reason="test")
    assert rel["status"] == "released"
    after = check_budget_gate(
        "gate_agent", task_id="g2", estimated_tokens=2000, estimated_cost_eur=0.1, db_path=db
    )
    assert after["allowed"] is True

    # Direktbuchung echten Verbrauchs (kein Cap-Check — Realverbrauch MUSS gebucht werden)
    rec = record_budget_usage(
        "gate_agent", tokens_used=1500, cost_usd=0.05, cost_eur=0.05, task_id="g1", db_path=db
    )
    assert rec["status"] == "settled"
    with rbe._get_conn(db) as conn:
        row = conn.execute(
            "SELECT tokens_used, cost_eur FROM role_daily_budget_ledger "
            "WHERE agent_id = 'gate_agent' AND usage_date = ?",
            (rbe._today_str(),),
        ).fetchone()
    assert int(row["tokens_used"]) == 1500
    assert abs(float(row["cost_eur"]) - 0.05) < 1e-9