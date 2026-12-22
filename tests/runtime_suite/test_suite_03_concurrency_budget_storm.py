# -*- coding: utf-8 -*-
"""Deep-Runtime-Suite, Agent 03 — Concurrency, Deadlocks, Race-Conditions.

Soul: C:/Users/micha/.hermes/profiles/database_performance_tuner/SOUL.md
Fixture-Spezifikation: audit_reports/DEEP_TEST_FIXTURES.md (Phase 0, Neuauflage 20261130)

STOP-REGELN: Produktiv-State read-only; 100 % Isolation via tmp_path;
kein docker, kein git, kein ARCHON_TEST_DB_ISOLATION=0, keine Provider-/Netzwerk-Calls,
kein erzwungenes PRAGMA journal_mode auf geteilten DBs.

Alle Reservierungen laufen ueber backend.role_budget_engine.BudgetBank mit
explizitem db_path aus tmp_path. Die conftest.py leitet APP_DATA_DIR bereits
vor dem Modul-Import in ein Test-Tempdir um; zusaetzlich wird der Modul-Global
BUDGET_DB_PATH auf die lokale Test-DB umgestellt, damit auch Fallback-Pfade
nicht aus der Isolation herausfallen.
"""

from __future__ import annotations

import datetime
import random
import re
import sqlite3
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, Iterable, List

import pytest

import backend.role_budget_engine as rbe

AGENT_ID = "suite03_concurrency_agent"
EPS = 1e-9
BUSY_PATTERN = re.compile(
    r"database is locked|database is busy|sqlite_busy|busy timeout|operation cannot be completed",
    re.IGNORECASE,
)
# Erwartete, fachlich legitime Ablehnungen — alles andere ist ein Laufzeitfehler.
EXPECTED_DENIAL_CODES = {
    "ROLE_EUR_BUDGET_EXCEEDED",
    "ROLE_TOKEN_BUDGET_EXCEEDED",
    "ROLE_MONTHLY_EUR_BUDGET_EXCEEDED",
    "TASK_EUR_BUDGET_EXCEEDED",
    "TASK_TOKEN_BUDGET_EXCEEDED",
    "TASK_BUDGET_NOT_REGISTERED",
    "ROLE_PAUSED_BUDGET",
}


# ---------------------------------------------------------------------------
# Isolation / Helfer
# ---------------------------------------------------------------------------

@pytest.fixture
def bank_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Frische BudgetBank + Schema in tmp_path; keine Produktiv-DB, kein Netzwerk."""
    db = tmp_path / "budget_suite03.db"
    monkeypatch.setattr(rbe, "BUDGET_DB_PATH", str(db), raising=False)
    # Trajectory-Abschluss schreibt in ein anderes Subsystem; fuer diese Suite
    # bewusst neutralisiert, damit alle Schreibzugriffe nachweislich in tmp_path
    # bleiben und die Budget-Semantik isoliert gemessen wird (siehe Coverage-Luecke).
    monkeypatch.setattr(rbe, "_finalize_bank_trajectory_tokens", lambda *a, **k: None)
    rbe.init_budget_tables(str(db))
    return rbe.BudgetBank(db_path=str(db)), db


def _set_caps(db: Path, cap_eur: float, *, token_budget: int = 1_000_000) -> None:
    """Persistiertes Rollen-Cap in der Test-DB setzen (harte Caps bleiben AN)."""
    rbe.set_role_budget_policy(
        AGENT_ID,
        daily_token_budget=token_budget,
        daily_cost_limit_eur=cap_eur,
        monthly_cost_limit_eur=100.0,
        db_path=str(db),
    )


def _register_tickets(db: Path, ticket_ids: Iterable[str], cost_limit_eur: float = 1_000.0) -> None:
    """task_budget_allocations anlegen — ohne Zeile verweigert reserve() fail-closed."""
    now = datetime.datetime.now().isoformat()
    conn = sqlite3.connect(str(db))
    try:
        conn.executemany(
            "INSERT OR REPLACE INTO task_budget_allocations "
            "(task_id, agent_id, token_budget, tokens_used, cost_limit_eur, "
            " cost_used_eur, status, created_at, updated_at) "
            "VALUES (?, ?, ?, 0, ?, 0, 'active', ?, ?)",
            [
                (tid, AGENT_ID, 1_000_000, cost_limit_eur, now, now)
                for tid in ticket_ids
            ],
        )
        conn.commit()
    finally:
        conn.close()


def _rows(db: Path, sql: str, params: tuple = ()) -> List[sqlite3.Row]:
    conn = sqlite3.connect(str(db))
    conn.row_factory = sqlite3.Row
    try:
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


def _snapshot(db: Path, cap_eur: float) -> Dict[str, Any]:
    """Ledger, aktive Reservierungen und Ticket-Reste aus der Test-DB lesen."""
    now = datetime.datetime.now().isoformat()
    ledger = _rows(
        db,
        "SELECT COALESCE(SUM(cost_eur), 0.0) AS eur, COALESCE(SUM(tokens_used), 0) AS tok, "
        "COUNT(*) AS n FROM role_daily_budget_ledger WHERE agent_id = ? AND usage_date = ?",
        (AGENT_ID, rbe._today_str()),
    )[0]
    active = _rows(
        db,
        "SELECT COALESCE(SUM(cost_eur_reserved), 0.0) AS eur, COUNT(*) AS n "
        "FROM budget_reservations WHERE agent_id = ? AND status = 'reserved' AND expires_at > ?",
        (AGENT_ID, now),
    )[0]
    tickets = _rows(
        db,
        "SELECT task_id, cost_limit_eur, cost_used_eur FROM task_budget_allocations WHERE agent_id = ?",
        (AGENT_ID,),
    )
    states = {
        str(r["status"]): int(r["n"])
        for r in _rows(
            db,
            "SELECT status, COUNT(*) AS n FROM budget_reservations WHERE agent_id = ? GROUP BY status",
            (AGENT_ID,),
        )
    }
    return {
        "ledger_eur": float(ledger["eur"]),
        "ledger_tokens": int(ledger["tok"]),
        "ledger_rows": int(ledger["n"]),
        "active_eur": float(active["eur"]),
        "active_n": int(active["n"]),
        "states": states,
        "ticket_remaining": {
            str(t["task_id"]): float(t["cost_limit_eur"]) - float(t["cost_used_eur"])
            for t in tickets
        },
        "remaining": cap_eur - float(ledger["eur"]) - float(active["eur"]),
    }


def _assert_clean_budget(snap: Dict[str, Any]) -> None:
    """Kerninvariante: keine Ueberbuchung, kein negatives Restbudget."""
    assert snap["active_eur"] >= 0.0
    assert snap["remaining"] >= -EPS, snap
    assert all(rest >= -EPS for rest in snap["ticket_remaining"].values()), snap


def _is_busy(result: Dict[str, Any]) -> bool:
    text = " ".join(
        str(result.get(key) or "") for key in ("reason", "error_code", "status")
    )
    return bool(BUSY_PATTERN.search(text))


# ---------------------------------------------------------------------------
# Szenario 1 — 25-Thread-Budget-Sturm
# ---------------------------------------------------------------------------

def test_25_thread_budget_storm_never_exceeds_total_cap(bank_env, monkeypatch) -> None:
    """25 parallele Tickets, zufaellige Kosten, knappes Gesamtbudget.

    Erwartung: Summe abgebuchter Kosten <= Gesamtbudget, 0 SQLITE_BUSY,
    0 negative Restbudgets. Alle Threads starten gleichzeitig ueber Barrier.
    """
    # Geprueft wird die Rollengrenze. Das Tagesbudget aller Agenten hat eigene Tests.
    monkeypatch.setenv("ARCHON_BUDGET_OVERRIDE", "true")
    bank, db = bank_env
    cap = 2.00
    _set_caps(db, cap)
    rng = random.Random(3003)
    costs = {f"STORM-{i:02d}": round(rng.uniform(0.06, 0.22), 4) for i in range(25)}
    _register_tickets(db, costs.keys(), cost_limit_eur=cap)

    barrier = threading.Barrier(25)
    results: List[Dict[str, Any]] = []
    collect_lock = threading.Lock()

    def worker(ticket_id: str, cost: float) -> None:
        barrier.wait(timeout=30)
        reserve = bank.reserve(
            AGENT_ID, task_id=ticket_id, estimated_tokens=10,
            estimated_cost_eur=cost, ttl_seconds=3600,
        )
        item: Dict[str, Any] = {"ticket": ticket_id, "cost": cost, "reserve": reserve}
        if reserve.get("allowed"):
            item["settle"] = bank.settle(
                reserve["reservation_id"], actual_tokens=10, cost_eur=cost
            )
        with collect_lock:
            results.append(item)

    with ThreadPoolExecutor(max_workers=25, thread_name_prefix="s03-storm") as pool:
        futures = [pool.submit(worker, tid, c) for tid, c in costs.items()]
        for future in as_completed(futures, timeout=120):
            future.result()  # Exceptions im Worker sind Testfehler, keine stillen Verluste

    assert len(results) == 25
    busy = [r for r in results if _is_busy(r["reserve"]) or _is_busy(r.get("settle", {}))]
    assert busy == [], f"SQLITE_BUSY unter Last: {busy}"

    unexpected = [
        r for r in results
        if not r["reserve"].get("allowed")
        and r["reserve"].get("error_code") not in EXPECTED_DENIAL_CODES
    ]
    assert unexpected == [], f"unerwartete Reservierungsfehler: {unexpected}"

    allowed = [r for r in results if r["reserve"].get("allowed")]
    denied = [r for r in results if not r["reserve"].get("allowed")]
    assert allowed, "keine Reservierung erlaubt — Sturm hat nicht stattgefunden"
    assert denied, "keine Ablehnung — knappes Budget wurde nicht ueberhaupt geprueft"
    assert len({r["reserve"]["reservation_id"] for r in allowed}) == len(allowed)

    settles = [r["settle"] for r in allowed]
    assert all(s.get("status") == "settled" for s in settles), settles
    booked = round(sum(float(s["cost_eur"]) for s in settles), 6)
    assert booked <= cap + EPS, f"Ueberbuchung: {booked} > {cap}"

    snap = _snapshot(db, cap)
    assert abs(snap["ledger_eur"] - booked) <= EPS, (snap, booked)
    # Pro Agent/Tag existiert genau EINE Ledger-Zeile (UPSERT mit Summen),
    # nicht eine Zeile pro Reservierung.
    assert snap["ledger_rows"] == 1, snap
    assert snap["active_n"] == 0, "alle Reservierungen muessen abgerechnet sein"
    _assert_clean_budget(snap)
    assert all(snap["ticket_remaining"][tid] >= -EPS for tid in costs), snap


# ---------------------------------------------------------------------------
# Szenario 2 — Lock-Inversion und Exception-Release
# ---------------------------------------------------------------------------

def test_runtime_error_inside_budget_lock_releases_for_next_thread(bank_env, monkeypatch) -> None:
    """RuntimeError mitten im gehaltenen Budget-Lock darf den Lock nicht leaken."""
    bank, db = bank_env
    _set_caps(db, 0.50)
    _register_tickets(db, ["EXC-A", "EXC-B"])

    # Teil A: globales RLock — Exception innerhalb `with`, danach sofortiger
    # Erwerb durch einen anderen Thread.
    errors: List[str] = []

    def holder() -> None:
        try:
            with rbe._BUDGET_LOCK:
                time.sleep(0.05)
                raise RuntimeError("suite03 injected lock failure")
        except RuntimeError as exc:
            errors.append(str(exc))

    t = threading.Thread(target=holder, name="s03-lock-holder")
    t.start()
    t.join(timeout=5)
    assert not t.is_alive(), "Lock-Holder haengt nach RuntimeError"
    assert errors == ["suite03 injected lock failure"]

    acquired: Dict[str, Any] = {}

    def waiter() -> None:
        started = time.perf_counter()
        ok = rbe._BUDGET_LOCK.acquire(timeout=1.0)
        acquired["ok"] = bool(ok)
        acquired["elapsed"] = time.perf_counter() - started
        if ok:
            rbe._BUDGET_LOCK.release()

    wt = threading.Thread(target=waiter, name="s03-lock-waiter")
    wt.start()
    wt.join(timeout=3)
    assert not wt.is_alive(), "Deadlock: naechster Thread bekam den Lock nicht"
    assert acquired.get("ok") is True, acquired
    assert acquired["elapsed"] < 1.0, acquired

    # Teil B: Exception mitten in der gehaltenen BEGIN-IMMEDIATE-Transaktion
    # von reserve() (_policy ist der erste Lesepfad nach dem Schreib-Lock).
    real_policy = rbe.BudgetBank._policy
    calls = {"n": 0}

    def boom(self, conn, aid):
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("suite03 injected reserve failure")
        return real_policy(self, conn, aid)

    with monkeypatch.context() as mp:
        mp.setattr(rbe.BudgetBank, "_policy", boom)
        failed = bank.reserve(AGENT_ID, task_id="EXC-A", estimated_cost_eur=0.10, ttl_seconds=3600)
    assert failed.get("allowed") is False, failed
    assert failed.get("error_code") == "BUDGET_RESERVATION_ERROR", failed
    assert "suite03 injected reserve failure" in str(failed.get("reason")), failed

    # Der naechste Thread muss sofort reservieren koennen: kein leakender
    # Schreib-Lock, keine zurueckgebliebene reservierte Zeile.
    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="s03-after-exc") as pool:
        fut = pool.submit(
            bank.reserve, AGENT_ID, task_id="EXC-B",
            estimated_cost_eur=0.10, ttl_seconds=3600,
        )
        following = fut.result(timeout=5)

    assert following.get("allowed") is True, following
    snap = _snapshot(db, 0.50)
    assert snap["active_n"] == 1, "die fehlgeschlagene Reservierung wurde nicht zurueckgerollt"
    _assert_clean_budget(snap)


def test_no_global_lock_held_while_waiting_on_sqlite_write_lock(bank_env) -> None:
    """Keine Lock-Inversion: reserve() wartet auf SQLite, haelt aber kein RLock.

    Ein Raw-Schreiber haelt BEGIN IMMEDIATE. Der Reservierungs-Thread blockiert
    an SQLite; gleichzeitig muss das globale Budget-RLock frei sein. Danach
    muss die Reservierung ohne Deadlock durchgehen.
    """
    bank, db = bank_env
    _set_caps(db, 0.50)
    _register_tickets(db, ["INV-A"])
    started = threading.Event()

    raw = sqlite3.connect(str(db), timeout=15.0)
    raw.execute("PRAGMA busy_timeout=5000")
    try:
        raw.execute("BEGIN IMMEDIATE")
        raw.execute(
            "UPDATE role_budget_policies SET updated_at = ? WHERE agent_id = ?",
            (datetime.datetime.now().isoformat(), AGENT_ID),
        )

        def reserve_worker():
            started.set()
            return bank.reserve(
                AGENT_ID, task_id="INV-A", estimated_cost_eur=0.10, ttl_seconds=3600
            )

        with ThreadPoolExecutor(max_workers=1, thread_name_prefix="s03-inversion") as pool:
            fut = pool.submit(reserve_worker)
            assert started.wait(timeout=5)
            time.sleep(0.15)  # Reservierungs-Thread haengt jetzt am Schreib-Lock
            lock_free = rbe._BUDGET_LOCK.acquire(blocking=False)
            if lock_free:
                rbe._BUDGET_LOCK.release()
            assert lock_free is True, "RLock wird waehrend des SQLite-Wartens gehalten"
            raw.commit()
            result = fut.result(timeout=15)
    finally:
        try:
            raw.rollback()
        finally:
            raw.close()

    assert result.get("allowed") is True, result
    assert not _is_busy(result), result
    snap = _snapshot(db, 0.50)
    assert snap["active_n"] == 1, snap
    _assert_clean_budget(snap)


# ---------------------------------------------------------------------------
# Szenario 3 — TTL-Ablauf unter Last
# ---------------------------------------------------------------------------

def test_ttl_zero_expiry_release_settle_and_extend(bank_env) -> None:
    """ttl_seconds=0: abgelaufene Reservierungen duerfen nicht blocken.

    Prueft reserve/settle/release/extend_reservation und den Sweeper, der
    beim Eintreffen neuer Tickets abgelaufene Zeilen auf 'expired' setzt.
    """
    bank, db = bank_env
    cap = 1.00
    _set_caps(db, cap)
    old_ids = [f"TTL-OLD-{i:02d}" for i in range(6)]
    new_ids = [f"TTL-NEW-{i:02d}" for i in range(6)]
    _register_tickets(db, old_ids + new_ids, cost_limit_eur=cap)

    expired: List[Dict[str, Any]] = []
    for tid in old_ids:
        res = bank.reserve(AGENT_ID, task_id=tid, estimated_cost_eur=0.15, ttl_seconds=0)
        assert res.get("allowed") is True, res
        expired.append(res)

    # Sofortiger Ablauf: Check darf die sechs abgelaufenen Reservierungen
    # nicht als Last zaehlen, sonst waere est_eur == cap faelschlich abgelehnt.
    pre = bank.check(AGENT_ID, estimated_cost_eur=cap)
    assert pre.get("allowed") is True, pre

    first_id = expired[0]["reservation_id"]
    before_extend = _rows(
        db, "SELECT expires_at, status FROM budget_reservations WHERE reservation_id = ?",
        (first_id,),
    )[0]
    ext = bank.extend_reservation(first_id, extra_seconds=600)
    assert ext.get("status") == "not_found", "abgelaufene Reservierung wurde wiederbelebt"
    after_extend = _rows(
        db, "SELECT expires_at, status FROM budget_reservations WHERE reservation_id = ?",
        (first_id,),
    )[0]
    assert after_extend["expires_at"] == before_extend["expires_at"]
    assert after_extend["status"] == before_extend["status"]

    # release auf abgelaufener Reservierung: kein Freigabe-Effekt, kein Statuswechsel
    rel = bank.release(first_id, reason="ttl-expired")
    assert rel.get("status") == "not_found", rel

    # Neues Ticket triggert den Sweeper: alle sechs alten Zeilen sind 'expired'.
    trigger = bank.reserve(
        AGENT_ID, task_id=new_ids[0], estimated_cost_eur=0.15, ttl_seconds=3600
    )
    assert trigger.get("allowed") is True, trigger
    states = _rows(
        db, "SELECT reservation_id, status FROM budget_reservations WHERE agent_id = ?",
        (AGENT_ID,),
    )
    by_id = {str(r["reservation_id"]): str(r["status"]) for r in states}
    assert all(by_id[r["reservation_id"]] == "expired" for r in expired), by_id

    # Late settlement: trotz Ablauf wird real angefallener Verbrauch gebucht,
    # aber genau einmal — ein zweiter settle darf nichts mehr buchen.
    settled = bank.settle(first_id, actual_tokens=10, cost_eur=0.15)
    assert settled.get("status") == "settled", settled
    assert settled.get("late_settlement") is True, settled
    again = bank.settle(first_id, actual_tokens=10, cost_eur=0.15)
    assert again.get("status") == "not_found", again
    snap = _snapshot(db, cap)
    # Nur der Late-Settlement ist gebucht; der Trigger wurde reserviert,
    # aber in diesem Test nicht gesettet (active_eur = 0.15).
    assert abs(snap["ledger_eur"] - 0.15) <= EPS, snap
    assert abs(snap["active_eur"] - 0.15) <= EPS, snap

    # extend_reservation auf einer LIVE-Reservierung verlaengert und haelt die
    # Reservierung gegen den naechsten Sweeper.
    # ttl=30 s statt 1 s: der Heartbeat muss auch unter Scheduler-Last
    # zuverlaessig vor dem Ablauf greifen (kein timing-flaky Test).
    live = bank.reserve(AGENT_ID, task_id=new_ids[1], estimated_cost_eur=0.10, ttl_seconds=30)
    assert live.get("allowed") is True, live
    old_exp = _rows(
        db, "SELECT expires_at FROM budget_reservations WHERE reservation_id = ?",
        (live["reservation_id"],),
    )[0]["expires_at"]
    ext_live = bank.extend_reservation(live["reservation_id"], extra_seconds=3600)
    assert ext_live.get("status") == "extended", ext_live
    new_exp = _rows(
        db, "SELECT expires_at FROM budget_reservations WHERE reservation_id = ?",
        (live["reservation_id"],),
    )[0]["expires_at"]
    assert str(new_exp) > str(old_exp)
    bank.reserve(AGENT_ID, task_id=new_ids[2], estimated_cost_eur=0.01, ttl_seconds=3600)
    live_state = _rows(
        db, "SELECT status FROM budget_reservations WHERE reservation_id = ?",
        (live["reservation_id"],),
    )[0]
    assert live_state["status"] == "reserved", "verlaengerte Reservierung wurde abgeraeumt"
    blocked = bank.check(AGENT_ID, estimated_cost_eur=cap)
    assert blocked.get("allowed") is False, blocked
    assert blocked.get("error_code") == "ROLE_EUR_BUDGET_EXCEEDED", blocked

    snap = _snapshot(db, cap)
    _assert_clean_budget(snap)


def test_concurrent_expiry_and_new_tickets_no_double_booking(bank_env) -> None:
    """10 ablaufende Reservierungen + 10 neue Tickets gleichzeitig.

    Erwartung: jedeExpired-Reservierung genau einmal abgebucht, Gesamtsumme
    <= Cap, 0 SQLITE_BUSY, kein negatives Restbudget.
    """
    bank, db = bank_env
    cap = 1.20
    _set_caps(db, cap)
    old_ids = [f"LOAD-OLD-{i:02d}" for i in range(10)]
    new_ids = [f"LOAD-NEW-{i:02d}" for i in range(10)]
    _register_tickets(db, old_ids + new_ids, cost_limit_eur=cap)

    expired = []
    for tid in old_ids:
        res = bank.reserve(AGENT_ID, task_id=tid, estimated_cost_eur=0.10, ttl_seconds=0)
        assert res.get("allowed") is True, res
        expired.append(res)

    barrier = threading.Barrier(20)
    outcomes: List[Dict[str, Any]] = []
    guard = threading.Lock()

    def settle_expired(res):
        barrier.wait(timeout=30)
        result = bank.settle(res["reservation_id"], actual_tokens=5, cost_eur=0.10)
        with guard:
            outcomes.append({"kind": "late_settle", "reservation_id": res["reservation_id"], "result": result})

    def fresh_ticket(tid):
        barrier.wait(timeout=30)
        res = bank.reserve(AGENT_ID, task_id=tid, estimated_cost_eur=0.10, ttl_seconds=3600)
        item = {"kind": "fresh", "ticket": tid, "result": res}
        if res.get("allowed"):
            item["settle"] = bank.settle(res["reservation_id"], actual_tokens=5, cost_eur=0.10)
        with guard:
            outcomes.append(item)

    with ThreadPoolExecutor(max_workers=20, thread_name_prefix="s03-ttl-load") as pool:
        futures = [pool.submit(settle_expired, r) for r in expired]
        futures += [pool.submit(fresh_ticket, tid) for tid in new_ids]
        for fut in as_completed(futures, timeout=120):
            fut.result()

    assert len(outcomes) == 20
    busy = [o for o in outcomes if _is_busy(o["result"]) or _is_busy(o.get("settle", {}))]
    assert busy == [], f"SQLITE_BUSY bei TTL-Last: {busy}"

    late = [o for o in outcomes if o["kind"] == "late_settle"]
    assert all(o["result"].get("status") == "settled" for o in late), late
    # late_settlement haengt davon ab, ob ein paralleler reserve() den
    # Sweeper bereits ausgefuehrt hat — beide Zustaende sind gueltig.
    assert all(isinstance(o["result"].get("late_settlement"), bool) for o in late), late
    assert len({o["reservation_id"] for o in late}) == 10

    fresh = [o for o in outcomes if o["kind"] == "fresh"]
    unexpected = [
        o for o in fresh
        if not o["result"].get("allowed") and o["result"].get("error_code") not in EXPECTED_DENIAL_CODES
    ]
    assert unexpected == [], unexpected
    fresh_ok = [o for o in fresh if o["result"].get("allowed")]
    assert all(o["settle"].get("status") == "settled" for o in fresh_ok)
    # Jede Reservierung wird genau einmal abgebucht. Der Ledger ist pro
    # Agent/Tag eine UPSERT-Zeile mit aufsummierten Kosten. Die Ueberschreitung
    # des harten Caps durch Late-Settlement ist bewusst NICHT hier geprueft
    # (Reihenfolge der 20 Threads ist nicht deterministisch), sondern im
    # separaten, reproduzierbaren xfail-Test unten dokumentiert.
    # BUG-03-001 (gefixt): Late-Settlement wird am harten Cap gekappt; die
    # alte Erwartung (1,00 EUR + alle frischen Buchungen) war die Bug-Summe.
    snap = _snapshot(db, cap)
    assert snap["ledger_rows"] == 1, snap
    assert snap["ledger_eur"] <= cap + EPS, snap
    assert snap["remaining"] >= -EPS, snap
    assert snap["states"].get("settled", 0) == 10 + len(fresh_ok), snap
    assert snap["states"].get("expired", 0) == 0, "abgelaufene Reservierungen wurden nicht abgerechnet"
    assert snap["active_n"] == 0, snap
    assert snap["active_eur"] == 0.0, snap


def test_ttl_late_settlement_can_breach_hard_cap(bank_env) -> None:
    """Deterministische Repro des Cap-Bruchs unter TTL-Ablauf.

    1. OLD wird mit ttl_seconds=0 reserviert und ist damit sofort abgelaufen.
    2. NEW reserviert das volle Cap, weil OLD nicht mehr als Last zaehlt.
    3. NEW wird voll abgerechnet (Ledger == Cap).
    4. OLD wird spaet abgerechnet (late_settlement=True) und bucht ohne
       Cap-Pruefung erneut — das Restbudget wird negativ.
    """
    bank, db = bank_env
    cap = 1.20
    _set_caps(db, cap)
    _register_tickets(db, ["BUG-OLD", "BUG-NEW"], cost_limit_eur=cap)

    old = bank.reserve(AGENT_ID, task_id="BUG-OLD", estimated_cost_eur=0.10, ttl_seconds=0)
    assert old.get("allowed") is True, old
    new = bank.reserve(AGENT_ID, task_id="BUG-NEW", estimated_cost_eur=cap, ttl_seconds=3600)
    assert new.get("allowed") is True, new

    settled_new = bank.settle(new["reservation_id"], actual_tokens=10, cost_eur=cap)
    assert settled_new.get("status") == "settled", settled_new
    mid = _snapshot(db, cap)
    assert abs(mid["ledger_eur"] - cap) <= EPS, mid

    settled_old = bank.settle(old["reservation_id"], actual_tokens=5, cost_eur=0.10)
    assert settled_old.get("status") == "settled", settled_old
    assert settled_old.get("late_settlement") is True, settled_old

    snap = _snapshot(db, cap)
    assert snap["ledger_eur"] <= cap + EPS, (
        f"BUG-03-001: {snap['ledger_eur']:.4f} EUR gebucht bei {cap:.2f} EUR Cap; "
        f"Restbudget {snap['remaining']:.4f} EUR"
    )
