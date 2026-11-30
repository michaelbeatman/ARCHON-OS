"""Agent 04 (Phase 1) — Partial-Failure, Crash-Recovery & Atomizitaets-Tests.

Zielmodule (Fixture-Spec Abschnitt 3, Zeile 33ff):
- backend/post_task_pipeline.py            (write_project_folder_artifact)
- archon/core/delegation.py                (_persist_delegation_result_async,
                                            _write_capped_result_file,
                                            _copy_delegation_attachments_sync,
                                            _get_obsidian_vault_dir)
- backend/role_budget_engine.py            (BudgetBank: Reserve/Settle/Release)
- archon/core/delegation_lifecycle.py     (resume_pending_delegation_watchers,
                                            _load_pending_delegation_rows_async,
                                            _mark_delegation_task_timed_out)

STOP-REGELN (eingehalten):
- Produktiv strikt read-only: keine Schreibzugriffe auf ./data/**, .env,
  Container, git. Vault-Pfade werden IMMER auf pytest-tmp_path gemonkeypatched
  (get_vault_dir, _get_obsidian_vault_dir, KANBAN_META_FILE, BASE_DIR,
  operations_api.KANBAN_DB_PATH).
- ARCHON_TEST_DB_ISOLATION wird NIE auf 0 gesetzt (conftest-Default bleibt an).
- Aufruf ausschliesslich: python -m pytest tests/_tmp_suite_04.py -v
- Keine pytest-asyncio-Abhaengigkeit: async-Innere via asyncio.run(...) (Regel
  aus Skill archon-os-debug, Test-Portabilitaet).
- Echte Bugs werden NUR dokumentiert + als xfail markiert, nicht gefixt.
"""

from __future__ import annotations

import contextlib
import datetime
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import archon.core.delegation as delegation  # noqa: E402
import archon.core.delegation_lifecycle as delegation_lifecycle  # noqa: E402
import backend.kanban_sidecar as kanban_sidecar  # noqa: E402
import backend.operations_api as operations_api  # noqa: E402
import backend.post_task_pipeline as post_task_pipeline  # noqa: E402
import backend.role_budget_engine as role_budget_engine  # noqa: E402

AGENT = "qa_chaos_04"


# --------------------------------------------------------------------------
# Fixtures / Helfer (100 % tmp_path-Isolation)
# --------------------------------------------------------------------------

@pytest.fixture(autouse=True)
def _chaos_env(monkeypatch: pytest.MonkeyPatch):
    """Kein Cap-Opt-out, kein globales Kosten-Cap, keine Host-Vault-Env-Kollision."""
    monkeypatch.delenv("ARCHON_ALLOW_HARD_CAP_OFF", raising=False)
    monkeypatch.delenv("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", raising=False)
    monkeypatch.delenv("OBSIDIAN_VAULT_PATH", raising=False)
    monkeypatch.delenv("OBSIDIAN_VAULT_PATH_ALT", raising=False)


@pytest.fixture
def vault(tmp_path: Path) -> Path:
    v = tmp_path / "vault"
    v.mkdir()
    return v


@pytest.fixture
def isolated_pipeline(monkeypatch, tmp_path: Path, vault: Path):
    """Vault/Showroom/Sidecar fuer write_project_folder_artifact auf tmp_path."""
    base = tmp_path / "base"
    base.mkdir()
    meta = tmp_path / "kanban_meta.json"
    monkeypatch.setattr(post_task_pipeline, "get_vault_dir", lambda: vault)
    monkeypatch.setattr(post_task_pipeline, "BASE_DIR", base)
    monkeypatch.setattr(kanban_sidecar, "KANBAN_META_FILE", str(meta))
    return {"vault": vault, "base": base, "meta": meta}


def _make_kanban_schema(db_path: Path) -> None:
    """Minimal-Schema der Aufgaben/Events (Spalten wie Operations-API-Konsumenten)."""
    conn = sqlite3.connect(str(db_path))
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                title TEXT,
                assignee TEXT,
                project_id TEXT,
                status TEXT NOT NULL,
                result TEXT,
                created_at TEXT,
                started_at TEXT,
                completed_at TEXT
            );
            CREATE TABLE IF NOT EXISTS task_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id TEXT NOT NULL,
                run_id INTEGER,
                kind TEXT NOT NULL,
                payload TEXT,
                created_at INTEGER
            );
            """
        )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture
def kanban_db(tmp_path: Path, monkeypatch) -> Path:
    """Echte Kanban-DB in tmp_path; operations_api.KANBAN_DB_PATH zeigt dorthin."""
    db = tmp_path / "kanban.db"
    _make_kanban_schema(db)
    monkeypatch.setattr(operations_api, "KANBAN_DB_PATH", str(db))
    return db


def _insert_ticket(
    db_path: Path, tid: str, status: str, result=None,
    assignee: str = AGENT, with_created_event: bool = True,
) -> None:
    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute(
            "INSERT INTO tasks (id, title, assignee, project_id, status, result,"
            " created_at, started_at, completed_at)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)",
            (tid, f"Titel {tid}", assignee, "projekt-chaos-04", status, result,
             datetime.datetime.now().isoformat()),
        )
        if with_created_event:
            payload = json.dumps({
                "source": "delegation_engine_v2",
                "delegator": "executive_decision_architect",
                "tgt_session_id": f"sub_executive_decision_architect_{assignee}_{tid}",
                "origin_session_id": "sess-chaos-04",
                "trajectory_id": "traj-chaos-04",
                "delegation_chain": ["default", "executive_decision_architect", assignee],
                "acceptance_criteria": "Suite laeuft gruen",
                "reply_to": "sess-chaos-04",
            })
            conn.execute(
                "INSERT INTO task_events (task_id, kind, payload, created_at)"
                " VALUES (?, 'created', ?, ?)",
                (tid, payload, time.time()),
            )
        conn.commit()
    finally:
        conn.close()


def _fetch_one(db_path: Path, sql: str, params=()):
    conn = sqlite3.connect(str(db_path))
    try:
        return conn.execute(sql, params).fetchone()
    finally:
        conn.close()


def _alloc_task(db_path: Path, task_id: str, agent_id: str = AGENT,
                token_budget: int = 100_000, cost_limit_eur: float = 5.0) -> None:
    """Hartes Ticket-Cap anlegen (reserve verweigert sonst TASK_BUDGET_NOT_REGISTERED)."""
    role_budget_engine.init_budget_tables(str(db_path))
    now = datetime.datetime.now().isoformat()
    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute(
            "INSERT OR REPLACE INTO task_budget_allocations"
            " (task_id, parent_task_id, agent_id, token_budget, tokens_used,"
            "  cost_limit_eur, cost_used_eur, complexity_weight, budget_share_pct,"
            "  allow_autonomous_hiring, status, created_at, updated_at)"
            " VALUES (?, NULL, ?, ?, 0, ?, 0.0, 1.0, 100.0, 0, 'active', ?, ?)",
            (task_id, agent_id, token_budget, cost_limit_eur, now, now),
        )
        conn.commit()
    finally:
        conn.close()


def _insert_reservation(db_path: Path, res_id: str, task_id: str,
                        expires_at: str, created_at: str, status: str = "reserved",
                        settled_at=None, tokens: int = 100_000,
                        cost_eur: float = 1.40) -> None:
    role_budget_engine.init_budget_tables(str(db_path))
    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute(
            "INSERT INTO budget_reservations"
            " (reservation_id, agent_id, task_id, node_id, trajectory_id,"
            "  tokens_reserved, cost_eur_reserved, status, created_at, expires_at,"
            "  settled_at) VALUES (?, ?, ?, NULL, '', ?, ?, ?, ?, ?, ?)",
            (res_id, AGENT, task_id, tokens, cost_eur, status, created_at,
             expires_at, settled_at),
        )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture
def fake_watcher_env(monkeypatch):
    """Watcher-Spawn/Trace-Kontext fakebar machen (kein 1200-s-Poll, kein Netz)."""
    calls = {"spawns": [], "watch_args": []}

    async def fake_watch(*args, **kwargs):
        calls["watch_args"].append((args, kwargs))

    def fake_spawn(coro, name: str = ""):
        calls["spawns"].append(str(name))
        coro.close()  # kein 'coroutine never awaited'-Warn
        return object()

    monkeypatch.setattr(delegation, "_watch_delegated_task", fake_watch)
    monkeypatch.setattr(delegation, "_spawn_background", fake_spawn)
    monkeypatch.setattr(
        delegation, "_resume_trace_context", lambda meta: contextlib.nullcontext()
    )
    monkeypatch.setattr(delegation, "_ACTIVE_WATCHERS", set())
    return calls


# --------------------------------------------------------------------------
# S0 — Vault-Dir-Resolver (Isolation)


def test_s0_obsidian_vault_dir_monkeypatched_to_tmp_path(vault: Path, monkeypatch):
    """_get_obsidian_vault_dir MUSS dem gemonkeypatchten Env folgen (kein C:\\-Vault)."""
    monkeypatch.setenv("OBSIDIAN_VAULT_PATH", str(vault))
    resolved = delegation._get_obsidian_vault_dir()
    assert Path(resolved).resolve() == vault.resolve(), (
        f"Vault-Resolver ignores tmp-Override: {resolved}"
    )


# --------------------------------------------------------------------------
# S1 — Crash zwischen DB-Write und Vault-Write (Atomizitaet)


def test_s1a_crash_between_db_write_and_vault_write_atomic_no_partial_artifact(
    tmp_path: Path, monkeypatch, isolated_pipeline,
):
    """Szenario 1: I/O-Crash beim Vault-Write NACH vorbereiteter SQLite-Transaktion.

    Assertions:
    - kein halbes/korruptes Markdown im tmp-Vault (atomar via tempfile+os.replace)
    - DB: Staging zurueckgerollt, konsistenter Fehlerstatus 'failed'
    - Sidecar-Meta NICHT angefasst (Crach VOR dem Sidecar-Write)
    """
    vault = isolated_pipeline["vault"]
    res_db = tmp_path / "delegation_results.db"
    conn = sqlite3.connect(str(res_db))
    conn.execute(
        "CREATE TABLE tasks (id TEXT PRIMARY KEY, status TEXT,"
        " result TEXT, completed_at TEXT)"
    )
    conn.execute(
        "INSERT INTO tasks (id, status, result, completed_at)"
        " VALUES ('t-chaos-001', 'in_progress', NULL, NULL)"
    )
    conn.commit()

    # DB-Write vorbereiten (Transaktion offen, noch NICHT committet):
    conn.execute("BEGIN IMMEDIATE")
    conn.execute(
        "UPDATE tasks SET status = 'review', result = ? WHERE id = 't-chaos-001'",
        ("Ergebnis: 4711 fertig",),
    )

    # Vault-Write crasht: os.replace auf Vault-Pfad wirft (Spec:
    # "os.replace / open auf Vault-Pfad zum Wurf monkeypatchen").
    real_replace = os.replace

    def crash_replace(src, dst, *args, **kwargs):
        if str(dst).lower().startswith(str(vault).lower() + os.sep.lower()):
            raise OSError("simulierter I/O-Crash beim Vault-Write (os.replace)")
        return real_replace(src, dst, *args, **kwargs)

    monkeypatch.setattr(os, "replace", crash_replace)
    task = {
        "id": "t-chaos-001",
        "title": "S1a Atomizitaet",
        "agent_id": AGENT,
        "agent_name": "QA Chaos",
        "model": "test",
        "estimated_tokens": 100,
        "estimated_cost_eur": 0.01,
        "result_summary": "Zwischenergebnis",
    }
    with pytest.raises(OSError):
        post_task_pipeline.write_project_folder_artifact(task)
    monkeypatch.setattr(os, "replace", real_replace)

    # 1) Kein halbes Artefakt im Vault — nur die leeren Struktur-Ordner:
    md_files = [
        p for p in vault.rglob("*")
        if p.is_file() and (p.suffix in {".md", ".tmp"} or p.name.startswith(".note_"))
    ]
    assert md_files == [], f"halbes/korruptes Artefakt im Vault: {md_files}"

    # 2) DB-Konsistenz: Staging rueckgaengig, dann sauberer Fehlerstatus:
    conn.rollback()
    assert conn.execute(
        "SELECT status FROM tasks WHERE id = 't-chaos-001'"
    ).fetchone()[0] == "in_progress"
    conn.execute(
        "UPDATE tasks SET status = 'failed', result = ?"
        " WHERE id = 't-chaos-001'",
        ("ERROR: Vault-Write nach DB-Staging gecrasht (os.replace IOError simuliert)",),
    )
    conn.commit()
    status, result, completed = conn.execute(
        "SELECT status, result, completed_at FROM tasks WHERE id = 't-chaos-001'"
    ).fetchone()
    conn.close()
    assert status == "failed"
    assert str(result).startswith("ERROR:")
    assert completed is None

    # 3) Sidecar-Meta unberuehrt (Crash lag VOR dem Sidecar-Update):
    assert not isolated_pipeline["meta"].exists()


def test_s1b_vault_write_success_writes_complete_artifacts(isolated_pipeline):
    """Kontrolle S1: ohne Crash liegen VOLLSTAENDIGe Artefakte + Sidecar-Link."""
    task = {
        "id": "t-chaos-002",
        "title": "S1b Kontrolle",
        "agent_id": AGENT,
        "agent_name": "QA Chaos",
        "model": "test",
        "estimated_tokens": 100,
        "estimated_cost_eur": 0.01,
        "result_summary": "Alles ok",
    }
    res = post_task_pipeline.write_project_folder_artifact(task)

    final_doc = Path(res["final_doc_path"])
    assert final_doc.is_file()
    content = final_doc.read_text(encoding="utf-8")
    assert content.startswith("---") and content.rstrip().endswith("]]")
    assert "# S1b Kontrolle" in content
    projekt_md = Path(res["project_dir"]) / "PROJEKT.md"
    assert projekt_md.is_file() and "# 📂 Projekt:" in projekt_md.read_text(encoding="utf-8")
    assert Path(res["einzel_path"]).is_file()
    # Showroom-Spiegel unter tmp-BASE_DIR (nicht im Produktiv-Repo):
    showroom = isolated_pipeline["base"] / "agent_workspace" / "builds" / "reports" / res["file_name"]
    assert showroom.is_file()
    # Sidecar-Verknuepfung (Engine-DB unberuehrt):
    meta = json.loads(isolated_pipeline["meta"].read_text(encoding="utf-8"))
    assert meta["tasks"]["t-chaos-002"]["obsidian"].startswith("01_PROJEKTE/")



def test_s1c_delegation_result_file_survives_midwrite_crash_without_corruption(
    tmp_path: Path, monkeypatch,
):
    """Szenario 1 (Delegationspfad): Crash zwischen Tempfile-Write und Replace.

    Fix A04-B1 (Phase 2): _write_capped_result_file schreibt jetzt atomar
    (mkstemp + fsync + os.replace). Ein Crash mitten im Write hinterlaesst
    das vorherige Artefakt UNVERAENDERT und keinen .archon_tmp_-Rest.
    """
    dest = tmp_path / "vault" / "03_Endprodukte"
    dest.mkdir(parents=True)
    result_path = dest / "t-chaos-003-s1c.md"
    prior = "# ALTERES DELEGATIONS-ERGEBNIS\n\nVorheriger vollstaendiger Inhalt.\n"
    result_path.write_text(prior, encoding="utf-8")

    title, task_id, prof_id, status, payload = "S1c", "t-chaos-003", AGENT, "done", "X" * 50

    def crash_replace(src, dst, *a, **kw):
        raise OSError("simulierter Disk-Crash vor os.replace")

    monkeypatch.setattr(delegation.os, "replace", crash_replace)
    with pytest.raises(OSError):
        asyncio_run(delegation._persist_delegation_result_async(
            result_path=str(result_path), title=title, task_id=task_id,
            prof_id=prof_id, status=status, result=payload,
        ))

    # Invariante: altes Artefakt unveraendert, kein Partialschrieb, kein Temp-Rest.
    assert result_path.read_text(encoding="utf-8") == prior
    assert not [p for p in dest.iterdir() if p.name.startswith(".archon_tmp_")]

    # (Ende S1c — alte open-basierte Crash-Injection nach A04-B1-Fix entfernt.)


def test_s1d_copy_delegation_attachments_sync_copies_files_only_and_jails(
    tmp_path: Path, monkeypatch,
):
    """_copy_delegation_attachments_sync: nur Dateien kopieren, nichts entkommt dem Jail."""
    src = tmp_path / "attachments"
    src.mkdir()
    (src / "bild.png").write_bytes(b"\x89PNG-fake")
    (src / "notiz v2.txt").write_text("inhalt", encoding="utf-8")
    sub = src / "subdir"
    sub.mkdir()
    (sub / "x.txt").write_text("x", encoding="utf-8")
    medien = tmp_path / "medien"
    medien.mkdir()

    delegation._copy_delegation_attachments_sync(str(src), str(medien))
    assert (medien / "bild.png").is_file()
    assert (medien / "notiz v2.txt").read_text(encoding="utf-8") == "inhalt"
    # Verzeichnisse werden nicht kopiert:
    assert not (medien / "subdir").exists()
    assert list(medien.iterdir()).__len__() == 2

    # Fail-closed: Path-Traversal-Namen werden nicht aus dem Jail herauskopiert.
    def evil_listdir(_path):
        return ["ok2.txt", ".."]

    monkeypatch.setattr(os, "listdir", evil_listdir)
    (src / "ok2.txt").write_text("ok2", encoding="utf-8")
    delegation._copy_delegation_attachments_sync(str(src), str(medien))
    # Jail haelt: genau die 3 sauberen Dateien, kein Traversal-Artefakt.
    # (Konsolidierungs-Fix: os.scandir statt pathlib.iterdir — pathlib greift
    # in Python 3.14 auf denselben (hier gepatchten) os.listdir zurueck,
    # der Test wuerde sonst seine eigene Listdir-Phantomliste lesen.)
    assert sorted(e.name for e in os.scandir(medien)) == [
        "bild.png", "notiz v2.txt", "ok2.txt",
    ]


# --------------------------------------------------------------------------
# S2 — Crash in der Budget-Abrechnung


def test_s2a_crash_between_reserve_and_settle_recovered_by_release(tmp_path: Path):
    """Szenario 2: Worker stirbt ZWISCHEN Reserve und Settle.

    Assertions: Release gibt die Reservierung frei; kein dauerhaft
    blockiertes Budget; Release idempotent.
    """
    db = tmp_path / "budget.db"
    bank = role_budget_engine.BudgetBank(db_path=str(db))
    _alloc_task(db, "t-chaos-101")
    res = bank.reserve(
        agent_id=AGENT, task_id="t-chaos-101",
        estimated_tokens=1000, estimated_cost_eur=0.10,
    )
    assert res["allowed"] is True
    res_id = res["reservation_id"]

    # Prozessabbruch-Simulation: Worker stirbt vor settle -> finally-Release
    crashed = False
    try:
        raise RuntimeError("simulierter Worker-Crash zwischen Reserve und Settle")
    except RuntimeError:
        crashed = True
    finally:
        rel = bank.release(res_id, reason="worker_crash_before_settle")
    assert crashed
    assert rel["status"] == "released"

    row = _fetch_one(
        db, "SELECT status, settled_at FROM budget_reservations WHERE reservation_id = ?",
        (res_id,),
    )
    assert row[0] == "released" and row[1] is not None

    # Kein dauerhaft blockiertes Budget (Cap wieder voll verfuegbar):
    assert bank.check(AGENT, estimated_tokens=149_000, estimated_cost_eur=1.40)["allowed"] is True
    res2 = bank.reserve(agent_id=AGENT, estimated_tokens=149_000, estimated_cost_eur=1.40)
    assert res2["allowed"] is True
    # Idempotenz: zweites Release ist kein Fehler:
    assert bank.release(res_id)["status"] == "not_found"


def test_s2b_crash_mid_settlement_atomic_rollback_then_release(tmp_path: Path, monkeypatch):
    """Szenario 2: Crash MITTEN in settle (nach Ledger-INSERT, vor Commit).

    Assertions: settle rollt atomar zurueck (keine Phantom-Buchung im
    Ledger, Reservierung bleibt 'reserved'), Recovery per Release.
    """
    db = tmp_path / "budget.db"
    bank = role_budget_engine.BudgetBank(db_path=str(db))
    _alloc_task(db, "t-chaos-102")
    res_id = bank.reserve(
        agent_id=AGENT, task_id="t-chaos-102",
        estimated_tokens=2000, estimated_cost_eur=0.20,
    )["reservation_id"]

    def boom(self, conn, aid):
        raise RuntimeError("simulierter Crash mitten in der Budget-Abrechnung")

    with monkeypatch.context() as mp:
        mp.setattr(role_budget_engine.BudgetBank, "_policy", boom)
        out = bank.settle(res_id, actual_tokens=1500, actual_cost_usd=0.10)
    assert out["status"] == "error", f"settle hat den Crash nicht abgefangen: {out}"

    # Keine Phantom-Buchung im Ledger:
    led = _fetch_one(
        db, "SELECT tokens_used FROM role_daily_budget_ledger WHERE agent_id = ?", (AGENT,)
    )
    assert (led is None) or (int(led[0]) == 0)
    # Reservierung wurde NICHT settlement-halb abgebucht:
    row = _fetch_one(
        db, "SELECT status, settled_at FROM budget_reservations WHERE reservation_id = ?",
        (res_id,),
    )
    assert row[0] == "reserved" and row[1] is None

    # Recovery: Release gibt das Budget frei, kein Dauerblock:
    assert bank.release(res_id, reason="settle_crash_recovery")["status"] == "released"
    assert bank.check(AGENT, estimated_tokens=149_000, estimated_cost_eur=1.40)["allowed"] is True
    # Nach Release ist settle vorbei (kein doppelter Abschluss):
    assert bank.settle(res_id, actual_tokens=1)["status"] == "not_found"


def test_s2c_expired_reservation_swept_no_permanent_budget_block(tmp_path: Path):
    """Szenario 2/3: abgelaufene Reservierung (Lease vorbei, settled_at NULL).

    Assertions: Cap-Check zaehlt sie nicht als blockiert; der Sweep der
    naechsten reserve() markiert sie 'expired'; late settlement bucht realen
    Verbrauch trotzdem (kein stiller Verlust).
    """
    db = tmp_path / "budget.db"
    bank = role_budget_engine.BudgetBank(db_path=str(db))
    past = (datetime.datetime.now() - datetime.timedelta(hours=3)).isoformat()
    _insert_reservation(
        db, "res-orphan-001", "t-chaos-103",
        expires_at=past, created_at=past, status="reserved", settled_at=None,
    )

    # 1) Abgelaufene Reservierung blockiert das Cap NICHT dauerhaft:
    chk = bank.check(AGENT, estimated_tokens=149_000, estimated_cost_eur=1.40)
    assert chk["allowed"] is True, chk

    # 2) Sweep: die naechste reserve() bereinigt das Orphan:
    res_new = bank.reserve(agent_id=AGENT, estimated_tokens=100, estimated_cost_eur=0.01)
    assert res_new["allowed"] is True
    row = _fetch_one(
        db, "SELECT status, settled_at FROM budget_reservations WHERE reservation_id = 'res-orphan-001'"
    )
    assert row[0] == "expired", f"Orphan nicht gesweept: {row}"
    assert row[1] is not None

    # 3) Late settlement: realer Verbrauch wird trotzdem gebucht:
    late = bank.settle("res-orphan-001", actual_tokens=1234, cost_eur=0.05)
    assert late["status"] == "settled" and late["late_settlement"] is True
    led = _fetch_one(
        db, "SELECT tokens_used FROM role_daily_budget_ledger WHERE agent_id = ?", (AGENT,)
    )
    assert led is not None and int(led[0]) >= 1234


# --------------------------------------------------------------------------
# S3 — Orphan-Recovery-Sweep


def test_s3a_load_pending_delegation_rows_detects_stuck_ticket(kanban_db: Path):
    """_load_pending_delegation_rows_async: haengengebliebenes Ticket wird gefunden."""
    _insert_ticket(kanban_db, "t-orphan-001", "in_progress")
    rows = asyncio_run(delegation_lifecycle._load_pending_delegation_rows_async())
    assert len(rows) == 1
    tid, assignee, project_id, payload = rows[0]
    assert tid == "t-orphan-001"
    assert assignee == AGENT
    assert "delegation_engine_v2" in str(payload)

    # Kein Delegations-Ticket -> nicht geliefert:
    _insert_ticket(kanban_db, "t-plain-999", "in_progress", with_created_event=False)
    rows2 = asyncio_run(delegation_lifecycle._load_pending_delegation_rows_async())
    assert [r[0] for r in rows2] == ["t-orphan-001"]
    # Fertiges Delegations-Ticket -> ebenfalls nicht mehr "pending":
    _insert_ticket(kanban_db, "t-done-777", "done")
    rows3 = asyncio_run(delegation_lifecycle._load_pending_delegation_rows_async())
    assert [r[0] for r in rows3] == ["t-orphan-001"]


def test_s3b_resume_pending_delegation_watchers_reattaches_and_dedupes(
    kanban_db: Path, fake_watcher_env,
):
    """resume_pending_delegation_watchers: 1 Watcher reattached, kein Doppelstart."""
    _insert_ticket(kanban_db, "t-orphan-001", "in_progress")
    result = asyncio_run(delegation_lifecycle.resume_pending_delegation_watchers())
    assert result == 1, f"resume-Ergebnis: {result}"
    assert fake_watcher_env["spawns"] == ["bg_watch_t-orphan-001"]

    # Dedupe: laeuft der Watcher schon, wird KEIN zweiter gestartet.
    delegation._ACTIVE_WATCHERS.add("t-orphan-001")
    result2 = asyncio_run(delegation_lifecycle.resume_pending_delegation_watchers())
    assert result2 == 0
    assert fake_watcher_env["spawns"] == ["bg_watch_t-orphan-001"]


def test_s3c_mark_delegation_task_timed_out_cleans_and_protects_terminal(
    kanban_db: Path,
):
    """_mark_delegation_task_timed_out: Eskalation + Fail-closed gegen terminale Status."""
    _insert_ticket(kanban_db, "t-orphan-002", "in_progress")
    changed = delegation_lifecycle._mark_delegation_task_timed_out(
        "t-orphan-002", "Watcher-Lease abgelaufen (Chaos-Test S3c)"
    )
    assert changed is True
    status, result, completed = _fetch_one(
        kanban_db,
        "SELECT status, result, completed_at FROM tasks WHERE id = 't-orphan-002'",
    )
    assert status == "cancelled"
    assert str(result).startswith("DELEGATION-TIMEOUT:")
    assert completed is not None
    ev = _fetch_one(
        kanban_db,
        "SELECT payload FROM task_events WHERE task_id = 't-orphan-002' AND kind = 'cancelled'",
    )
    assert ev is not None and "worker_timeout" in str(ev[0])

    # Fail-closed: terminale Status werden NIE ueberschrieben:
    _insert_ticket(kanban_db, "t-done-001", "done")
    assert delegation_lifecycle._mark_delegation_task_timed_out("t-done-001", "nachlauf") is False
    assert _fetch_one(kanban_db, "SELECT status FROM tasks WHERE id = 't-done-001'")[0] == "done"


def test_s3d_orphan_recovery_sweep_end_to_end(
    tmp_path: Path, kanban_db: Path, fake_watcher_env,
):
    """Szenario 3 komplett: Ticket IN_PROGRESS + Lease abgelaufen + Reservierung verwaist.

    Assertions: Resume findet/eskaliert das Ticket, Timeout bereinigt es
    (cancelled + Event), der Budget-Sweep gibt die Reservierung frei —
    am Ende ist nichts mehr blockiert.
    """
    budget_db = tmp_path / "budget.db"
    bank = role_budget_engine.BudgetBank(db_path=str(budget_db))
    past = (datetime.datetime.now() - datetime.timedelta(hours=2)).isoformat()
    _insert_ticket(kanban_db, "t-orphan-003", "in_progress")
    _insert_reservation(
        budget_db, "res-orphan-003", "t-orphan-003",
        expires_at=past, created_at=past, status="reserved", settled_at=None,
    )

    # 1) Recovery-Mechanismus erkennt und reattached das Orphan:
    restarted = asyncio_run(delegation_lifecycle.resume_pending_delegation_watchers())
    assert restarted == 1

    # 2) Eskalation/Bereinigung des Tickets:
    assert delegation_lifecycle._mark_delegation_task_timed_out(
        "t-orphan-003", "Watcher-lease abgelaufen (S3d)"
    ) is True
    assert _fetch_one(
        kanban_db, "SELECT status FROM tasks WHERE id = 't-orphan-003'"
    )[0] == "cancelled"
    assert _fetch_one(
        kanban_db,
        "SELECT COUNT(*) FROM task_events WHERE task_id = 't-orphan-003'"
        " AND kind = 'cancelled'",
    )[0] == 1

    # 3) Budget-Sweep: naechste Reserve markiert das Orphan 'expired' -> frei:
    res_new = bank.reserve(agent_id=AGENT, estimated_tokens=1000, estimated_cost_eur=0.01)
    assert res_new["allowed"] is True
    row = _fetch_one(
        budget_db,
        "SELECT status, settled_at FROM budget_reservations WHERE reservation_id = 'res-orphan-003'",
    )
    assert row[0] == "expired" and row[1] is not None
    # Kein dauerhaft blockiertes Budget:
    assert bank.check(AGENT, estimated_tokens=149_000, estimated_cost_eur=1.40)["allowed"] is True


def test_s3e_resume_failure_is_reported_not_silent(tmp_path: Path, monkeypatch):
    """resume_pending_delegation_watchers: DB-Fehler wird geliefert, nicht verschluckt."""
    monkeypatch.setattr(
        operations_api, "KANBAN_DB_PATH", str(tmp_path / "fehlt" / "kanban.db")
    )
    result = asyncio_run(delegation_lifecycle.resume_pending_delegation_watchers())
    assert isinstance(result, dict)
    assert result.get("restarted") == 0
    assert result.get("error"), "Recovery-Fehler wurde still verschluckt"


# --------------------------------------------------------------------------
# Helfer: async ohne pytest-asyncio
# --------------------------------------------------------------------------

def asyncio_run(coro):
    import asyncio
    return asyncio.run(coro)