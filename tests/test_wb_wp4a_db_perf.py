"""WB-1: Tiefenscan .dockerignore + DB-Performance-Fixes (Punkte 1-7)."""

from __future__ import annotations

import asyncio
import json
import sqlite3
import types
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

import pytest

ROOT = Path(__file__).resolve().parents[1]


# ---------------------------------------------------------------------------
# 1. .dockerignore: grosse Verzeichnisse raus, Dockerfile-COPY-Quellen bleiben
# ---------------------------------------------------------------------------


def _dockerignore_lines() -> List[str]:
    text = (ROOT / ".dockerignore").read_text(encoding="utf-8")
    return [ln.strip() for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("#")]


def _dockerfile_copy_sources() -> List[str]:
    sources: List[str] = []
    for raw in (ROOT / "Dockerfile").read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line.upper().startswith("COPY "):
            continue
        if "--from=" in line:
            continue
        tokens = [token for token in line.split()[1:] if not token.startswith("--")]
        for src in tokens[:-1]:
            if src != ".":
                sources.append(src)
    return sources


def test_dockerignore_excludes_large_dirs_and_keeps_copy_sources() -> None:
    patterns = set(_dockerignore_lines())
    required = {
        "apps/",
        "android-app/",
        "docs/",
        "distribution-intern/",
        "_sicherung_*/",
        "pocketbase/",
        "audit_anchor/",
        "agent_workspace/",
        "antigravity_complete_skills_package/",
        "_uebergabe/",
    }
    assert required <= patterns
    sources = _dockerfile_copy_sources()
    assert "requirements.lock.txt" in sources
    assert "backend/" in sources
    assert "ui/package.json" in sources
    for src in sources:
        top = src.split("/", 1)[0]
        assert top not in patterns, f"Dockerfile-COPY-Quelle {src} ist ignoriert"
        assert f"{top}/" not in patterns, f"Dockerfile-COPY-Quelle {src} ist ignoriert"
        assert f"**/{top}/" not in patterns, f"Dockerfile-COPY-Quelle {src} ist ignoriert"


# ---------------------------------------------------------------------------
# 2. PRAGMA mmap_size in get_db_connection()
# ---------------------------------------------------------------------------


def test_get_db_connection_sets_mmap_size_when_wal_enabled(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import db_paths

    monkeypatch.delenv("ARCHON_DISABLE_WAL", raising=False)
    db = tmp_path / "mmap_wal.db"
    conn = db_paths.get_db_connection(str(db))
    try:
        value = int(conn.execute("PRAGMA mmap_size;").fetchone()[0])
    finally:
        conn.close()
    assert db_paths.DB_MMAP_SIZE_BYTES == 268435456
    assert value == 268435456


def test_get_db_connection_skips_mmap_size_when_wal_disabled(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import db_paths

    monkeypatch.setenv("ARCHON_DISABLE_WAL", "1")
    db = tmp_path / "mmap_nowal.db"
    conn = db_paths.get_db_connection(str(db))
    try:
        value = int(conn.execute("PRAGMA mmap_size;").fetchone()[0])
    finally:
        conn.close()
    assert value == 0


def test_event_ledger_keeps_explicit_synchronous_full() -> None:
    """Audit-/Anmelde-DBs mit explizitem synchronous=FULL bleiben unangetastet."""
    text = (ROOT / "backend" / "event_ledger.py").read_text(encoding="utf-8")
    assert "PRAGMA synchronous=FULL" in text


# ---------------------------------------------------------------------------
# 3. VACUUM-Lock-Konflikt im Wartungsloop
# ---------------------------------------------------------------------------


class _StopMaintenanceLoop(Exception):
    pass


def _make_db(path: Path) -> str:
    conn = sqlite3.connect(str(path))
    try:
        conn.execute("CREATE TABLE t (id INTEGER PRIMARY KEY, payload TEXT)")
        conn.executemany("INSERT INTO t (payload) VALUES (?)", [("x" * 200,) for _ in range(40)])
        conn.commit()
    finally:
        conn.close()
    return str(path)


def _no_glob(_pattern: str) -> List[str]:
    return []


def test_optimize_all_databases_direct_call_still_respects_lock(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.db_optimizer as dbo
    import backend.process_lock as pl

    monkeypatch.setattr(pl, "_LOCK_DIR", str(tmp_path / "locks"))
    db = _make_db(tmp_path / "direct.db")
    monkeypatch.setattr(dbo, "DB_TARGETS", [db])
    monkeypatch.setattr(dbo.glob, "glob", _no_glob)

    lock = pl.try_acquire_loop_lock("db_maintenance", timeout=0.5)
    assert lock is not None
    try:
        result = dbo.optimize_all_databases()
    finally:
        lock.release()
    assert result["status"] == "skipped"
    assert result["optimized_databases_count"] == 0


def test_optimize_all_databases_with_lock_held_runs_vacuum(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.db_optimizer as dbo
    import backend.process_lock as pl

    monkeypatch.setattr(pl, "_LOCK_DIR", str(tmp_path / "locks"))
    db = _make_db(tmp_path / "held.db")
    monkeypatch.setattr(dbo, "DB_TARGETS", [db])
    monkeypatch.setattr(dbo.glob, "glob", _no_glob)

    lock = pl.try_acquire_loop_lock("db_maintenance", timeout=0.5)
    assert lock is not None
    try:
        result = dbo.optimize_all_databases(lock_held=True)
    finally:
        lock.release()
    assert result["status"] == "success", result
    assert result["optimized_databases_count"] == 1
    assert result["details"][0]["status"] == "optimized"


def test_maintenance_loop_runs_optimizer_without_self_lock_conflict(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import archon.services.background_loops as bl
    import backend.db_backup_manager as bbm
    import backend.db_optimizer as dbo
    import backend.process_lock as pl
    import backend.trace_retention as retention

    monkeypatch.setattr(pl, "_LOCK_DIR", str(tmp_path / "locks"))
    db = _make_db(tmp_path / "loop.db")
    monkeypatch.setattr(dbo, "DB_TARGETS", [db])
    monkeypatch.setattr(dbo.glob, "glob", _no_glob)

    original_optimize = dbo.optimize_all_databases
    seen: List[Tuple[bool, Dict[str, Any]]] = []

    def _spy_optimize(lock_held: bool = False) -> Dict[str, Any]:
        result = original_optimize(lock_held=lock_held)
        seen.append((lock_held, result))
        return result

    monkeypatch.setattr(dbo, "optimize_all_databases", _spy_optimize)

    sleeps: List[float] = []

    async def _fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        if len(sleeps) >= 2:
            raise _StopMaintenanceLoop()

    def _ok_backup() -> Dict[str, Any]:
        return {"status": "success", "expected_targets": 1, "db_backed_up_count": 1}

    def _noop(*_args: Any, **_kwargs: Any) -> None:
        return None

    monkeypatch.setattr(
        bl, "asyncio", types.SimpleNamespace(sleep=_fake_sleep, to_thread=asyncio.to_thread)
    )
    monkeypatch.setattr(bbm.db_backup_manager, "seconds_until_due", lambda: 0.0)
    monkeypatch.setattr(bbm.db_backup_manager, "checkpoint_and_backup", _ok_backup)
    monkeypatch.setattr(bl, "_run_restore_check", _noop)
    monkeypatch.setattr(bl, "_alert_db_backup_failure", _noop)
    monkeypatch.setattr(retention, "prune_traces", _noop)
    monkeypatch.setitem(bl._DB_MAINTENANCE_STATUS, "status", "not_started")
    monkeypatch.setitem(bl._DB_MAINTENANCE_STATUS, "error", None)

    with pytest.raises(_StopMaintenanceLoop):
        asyncio.run(bl._db_maintenance_loop())
    assert seen, "Optimizer wurde im Wartungsloop nicht aufgerufen"
    assert seen[0][0] is True
    assert seen[0][1]["status"] == "success", seen[0][1]
    assert seen[0][1]["optimized_databases_count"] == 1
    assert bl._DB_MAINTENANCE_STATUS["status"] == "ok"


# ---------------------------------------------------------------------------
# 4. Zombie-Reset gebuendelt in einer Transaktion
# ---------------------------------------------------------------------------


class _CountingCursor:
    def __init__(self, real: sqlite3.Cursor, stats: Dict[str, int]) -> None:
        self._real = real
        self._stats = stats

    def execute(self, sql: str, params: Any = ()) -> sqlite3.Cursor:
        self._stats["execute"] = self._stats.get("execute", 0) + 1
        return self._real.execute(sql, params)

    def executemany(self, sql: str, seq: Any) -> sqlite3.Cursor:
        self._stats["executemany"] = self._stats.get("executemany", 0) + 1
        return self._real.executemany(sql, seq)

    def fetchall(self) -> List[Any]:
        return self._real.fetchall()


class _CountingConnection:
    def __init__(self, real: sqlite3.Connection) -> None:
        self._real = real
        self.stats: Dict[str, int] = {"commit": 0, "execute": 0, "executemany": 0}

    def cursor(self) -> _CountingCursor:
        return _CountingCursor(self._real.cursor(), self.stats)

    def commit(self) -> None:
        self.stats["commit"] += 1
        self._real.commit()

    def close(self) -> None:
        self._real.close()


def test_reset_zombie_kanban_tasks_batches_updates_in_one_transaction(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.operations_kanban_crud as okc

    db = tmp_path / "kanban.db"
    raw = sqlite3.connect(str(db))
    try:
        raw.executescript(
            """
            CREATE TABLE tasks (
                id TEXT PRIMARY KEY, title TEXT, assignee TEXT, status TEXT, started_at TEXT
            );
            CREATE TABLE task_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT, kind TEXT, payload TEXT, created_at TEXT
            );
            """
        )
        raw.executemany(
            "INSERT INTO tasks (id, title, assignee, status, started_at) VALUES (?, ?, ?, ?, ?)",
            [
                ("T1", "Eins", "agent-a", "in_progress", "2026-01-01T00:00:00"),
                ("T2", "Zwei", "agent-a", "in_progress", "2026-01-01T00:00:00"),
                ("T3", "Drei", "agent-b", "in_progress", "2026-01-01T00:00:00"),
                ("DONE", "Fertig", "agent-a", "done", "2026-01-01T00:00:00"),
            ],
        )
        raw.commit()
    finally:
        raw.close()

    holders: List[_CountingConnection] = []

    def _connect(maintenance: bool = False) -> _CountingConnection:
        conn = sqlite3.connect(str(db))
        conn.row_factory = sqlite3.Row
        proxy = _CountingConnection(conn)
        holders.append(proxy)
        return proxy

    synced: List[Tuple[str, str, str, str]] = []

    def _sync(task_id: str, title: str, assignee: str, status: str) -> None:
        synced.append((task_id, title, assignee, status))

    broadcasts: List[Tuple[str, Dict[str, Any]]] = []

    class _Provider:
        def broadcast_event(self, event: str, payload: Dict[str, Any]) -> None:
            broadcasts.append((event, payload))

    def _empty(*_args: Any, **_kwargs: Any) -> Dict[str, Any]:
        return {}

    def _noop(*_args: Any, **_kwargs: Any) -> None:
        return None

    deps = okc.KanbanCrudDeps(
        get_kanban_connection=_connect,
        load_profiles_map=_empty,
        load_kanban_meta=_empty,
        build_kanban_obsidian_map=_empty,
        enrich_task=lambda task, *_args, **_kwargs: task,
        sync_to_memory_bridge=_sync,
        current_quality_review=_empty,
        task_created_by=lambda _tid: "",
        task_status=lambda _tid: "",
        require_four_eyes_override=_empty,
        execute_kanban_task_async=_noop,
        update_task_status_db=_empty,
        block_task_budget_allocation_failed_sync=_empty,
        valid_kanban_statuses={"todo", "in_progress", "done"},
    )
    monkeypatch.setattr(okc, "_DEPS_PROVIDER", lambda: deps)
    monkeypatch.setattr(okc, "get_provider", lambda _name: _Provider())

    out = okc.reset_zombie_kanban_tasks_impl("agent-a", "", "todo")
    assert out == {
        "status": "ok",
        "reset_count": 2,
        "task_ids": ["T1", "T2"],
        "target_status": "todo",
    }
    assert synced == [
        ("T1", "Eins", "agent-a", "todo"),
        ("T2", "Zwei", "agent-a", "todo"),
    ]
    assert broadcasts == [
        ("kanban_updated", {"action": "zombie_reset", "task_ids": ["T1", "T2"], "to": "todo"})
    ]
    assert len(holders) == 1
    stats = holders[0].stats
    assert stats["commit"] == 1
    assert stats["executemany"] == 2
    assert stats["execute"] == 1

    check = sqlite3.connect(str(db))
    try:
        statuses = dict(check.execute("SELECT id, status FROM tasks").fetchall())
        started = dict(check.execute("SELECT id, started_at FROM tasks").fetchall())
        events = check.execute(
            "SELECT task_id, kind, payload FROM task_events ORDER BY id"
        ).fetchall()
    finally:
        check.close()
    assert statuses == {"T1": "todo", "T2": "todo", "T3": "in_progress", "DONE": "done"}
    assert started["T1"] is None and started["T2"] is None
    assert started["T3"] == "2026-01-01T00:00:00"
    assert started["DONE"] == "2026-01-01T00:00:00"
    assert [(row[0], row[1]) for row in events] == [("T1", "zombie_reset"), ("T2", "zombie_reset")]
    assert all(json.loads(row[2])["to"] == "todo" for row in events)


# ---------------------------------------------------------------------------
# 5. eval_gates schliesst SQLite-Verbindungen deterministisch
# ---------------------------------------------------------------------------


def test_eval_gates_closes_all_sqlite_connections(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import eval_gates as eg

    source = (ROOT / "backend" / "eval_gates.py").read_text(encoding="utf-8")
    assert "with sqlite3.connect(" not in source
    assert "with closing(sqlite3.connect(" in source

    db_path = str(tmp_path / "eval_gates.db")
    opened: List[sqlite3.Connection] = []
    real_connect = sqlite3.connect

    def _recording_connect(*args: Any, **kwargs: Any) -> sqlite3.Connection:
        conn = real_connect(*args, **kwargs)
        if args and args[0] == db_path:
            opened.append(conn)
        return conn

    monkeypatch.setattr(eg.sqlite3, "connect", _recording_connect)
    eg.init_eval_db(db_path)
    approval_id = eg.approve_gold_dataset({"gold": [1, 2]}, "tester", db_path=db_path)
    assert eg.is_gold_dataset_approved({"gold": [1, 2]}, approval_id, db_path=db_path) is True
    eg._persist_eval_run(
        db_path, "eval-1", "profile", "p", 80.0, True, 90.0, 100.0, 0.01, 10.0, 1, 1,
        [{"item_id": "x", "score": 80.0}], "auto", 1.0,
    )
    assert eg.list_eval_runs("p", db_path=db_path)
    assert eg.get_eval_run("eval-1", db_path=db_path) is not None
    assert eg.get_replay_fixture("missing", db_path=db_path) is None
    assert eg.build_fixture_from_trace("missing-trace", db_path=db_path) is None

    assert opened
    for conn in opened:
        with pytest.raises(sqlite3.ProgrammingError):
            conn.execute("SELECT 1")


# ---------------------------------------------------------------------------
# 6. Fehlende Sekundaerindizes
# ---------------------------------------------------------------------------


def _index_map(conn: sqlite3.Connection, table: str) -> Dict[str, Tuple[str, ...]]:
    out: Dict[str, Tuple[str, ...]] = {}
    for row in conn.execute(f"PRAGMA index_list({table})").fetchall():
        name = str(row[1])
        cols = tuple(str(r[2]) for r in conn.execute(f"PRAGMA index_info({name})").fetchall())
        out[name] = cols
    return out


def _has_index_on(conn: sqlite3.Connection, table: str, columns: Tuple[str, ...]) -> bool:
    return any(cols == columns for cols in _index_map(conn, table).values())


def test_kanban_and_sessions_schema_create_secondary_indexes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from archon.routers import _chat_store
    from backend import operations_api

    kdb = tmp_path / "kanban.db"
    sqlite3.connect(str(kdb)).close()
    monkeypatch.setattr(operations_api, "_get_active_kanban_db_path", lambda _c=None: str(kdb))
    kconn = operations_api._get_kanban_connection()
    try:
        assert _has_index_on(kconn, "task_comments", ("task_id", "created_at"))
        assert _has_index_on(kconn, "task_links", ("parent_id",))
        assert _has_index_on(kconn, "task_links", ("child_id",))
    finally:
        kconn.close()

    sconn = sqlite3.connect(str(tmp_path / "state.db"))
    try:
        _chat_store._ensure_chat_schema(sconn)
        sconn.commit()
        assert _has_index_on(sconn, "sessions", ("last_activity_at",))
        assert _has_index_on(sconn, "sessions", ("profile_name",))
        rows = sconn.execute(
            "SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='sessions'"
        ).fetchall()
        sql_by_name = {str(name): str(sql or "") for name, sql in rows}
        names = [
            name
            for name, cols in _index_map(sconn, "sessions").items()
            if cols == ("last_activity_at",)
        ]
        assert names and "DESC" in sql_by_name[names[0]].upper()
    finally:
        sconn.close()


def test_approval_receipts_and_erp_schema_create_secondary_indexes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import approval_policy_engine, erp_core, execution_receipt_ledger

    approval_path = tmp_path / "approval.db"
    approval_policy_engine.ApprovalPolicyEngine(db_path=str(approval_path))
    aconn = sqlite3.connect(str(approval_path))
    try:
        assert _has_index_on(aconn, "approval_requests", ("status", "domain"))
    finally:
        aconn.close()

    receipts_path = tmp_path / "receipts.db"
    execution_receipt_ledger._init_db(str(receipts_path))
    rconn = sqlite3.connect(str(receipts_path))
    try:
        assert _has_index_on(rconn, "execution_receipts_ledger", ("task_id",))
        assert _has_index_on(rconn, "execution_receipts_ledger", ("created_at",))
    finally:
        rconn.close()

    mixin = erp_core.ERPCoreMixin()

    def _no_gobd(_company_id: Optional[str] = None) -> int:
        return 0

    monkeypatch.setattr(mixin, "ensure_gobd_triggers_on_tenant_copies", _no_gobd)
    econn = sqlite3.connect(str(tmp_path / "erp.db"))
    econn.row_factory = sqlite3.Row
    try:
        mixin._init_schema(econn, "default", True)
        econn.commit()
        assert _has_index_on(econn, "erp_document_lines", ("document_id", "pos_no"))
    finally:
        econn.close()


def test_dag_and_auth_schema_create_secondary_indexes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import auth_service, dag_persistence

    dconn = sqlite3.connect(str(tmp_path / "dag.db"))
    try:
        dag_persistence._ensure_dag_schema(dconn, lambda: "default")
        dconn.commit()
        assert _has_index_on(dconn, "workflow_runs", ("tenant_id", "updated_at"))
        assert _has_index_on(dconn, "workflow_node_states", ("tenant_id", "run_id"))
        # Fastpath muss fehlende Indizes auf Bestands-DBs nachziehen.
        dconn.execute("DROP INDEX idx_workflow_runs_tenant_updated")
        dag_persistence._ensure_dag_schema(dconn, lambda: "default")
        dconn.commit()
        assert _has_index_on(dconn, "workflow_runs", ("tenant_id", "updated_at"))
    finally:
        dconn.close()

    auth_path = tmp_path / "auth.db"
    monkeypatch.setattr(auth_service, "DB_PATH", str(auth_path))
    svc = auth_service.AuthService.__new__(auth_service.AuthService)
    svc._init_tables()
    uconn = sqlite3.connect(str(auth_path))
    try:
        assert _has_index_on(uconn, "user_sessions", ("user_id",))
        assert _has_index_on(uconn, "user_sessions", ("expires_at",))
    finally:
        uconn.close()


def test_audit_log_schema_creates_company_and_timestamp_indexes(tmp_path: Path) -> None:
    from backend import audit_log as al

    db_path = tmp_path / "audit.db"
    al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    conn = sqlite3.connect(str(db_path))
    try:
        assert _has_index_on(conn, "audit_log", ("company_id", "id"))
        assert _has_index_on(conn, "audit_log", ("timestamp",))
        rows = conn.execute(
            "SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='audit_log'"
        ).fetchall()
        sql_by_name = {str(name): str(sql or "") for name, sql in rows}
        names = [
            name
            for name, cols in _index_map(conn, "audit_log").items()
            if cols == ("company_id", "id")
        ]
        assert names and "DESC" in sql_by_name[names[0]].upper()
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 7. Unbegrenzte Voll-Scans: output_economics + audit_verify-Batching
# ---------------------------------------------------------------------------


def test_output_economics_queries_are_bounded_and_aggregated(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import output_economics as oe

    source = (ROOT / "backend" / "output_economics.py").read_text(encoding="utf-8")
    assert "SELECT * FROM execution_receipts_ledger" not in source
    assert "SELECT * FROM task_budget_allocations" not in source
    assert "SELECT * FROM tasks" not in source
    assert "GROUP BY task_id, model_used" in source
    assert "LOWER(TRIM(COALESCE(status, ''))) = 'done'" in source

    db = tmp_path / "memory.db"
    conn = sqlite3.connect(str(db))
    try:
        conn.executescript(
            """
            CREATE TABLE tasks (
                id TEXT PRIMARY KEY, status TEXT, role TEXT, obsidian_note TEXT,
                created_at TEXT, finished_at TEXT, model TEXT
            );
            CREATE TABLE agent_handoffs (task_id TEXT, deliverables_json TEXT);
            CREATE TABLE execution_receipts_ledger (
                id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT,
                prompt_tokens INTEGER, completion_tokens INTEGER,
                cost_usd REAL, model_used TEXT
            );
            CREATE TABLE task_budget_allocations (
                task_id TEXT PRIMARY KEY, tokens_used INTEGER,
                cost_used_eur REAL, cost_limit_eur REAL
            );
            """
        )
        conn.execute(
            "INSERT INTO tasks VALUES ('t1', 'done', 'coder', '01_PROJEKTE/alpha/x.md', "
            "'2026-11-01T09:00:00', '2026-11-01T10:00:00', 'm-task')"
        )
        conn.execute(
            "INSERT INTO tasks VALUES ('t2', 'todo', 'coder', '', "
            "'2026-11-01T09:00:00', NULL, NULL)"
        )
        conn.execute(
            "INSERT INTO agent_handoffs VALUES ('t1', ?)",
            (json.dumps({"deliverables": {"result": "x", "output_type": "Report"}}),),
        )
        conn.execute(
            "INSERT INTO execution_receipts_ledger "
            "(task_id, prompt_tokens, completion_tokens, cost_usd, model_used) "
            "VALUES ('t1', 10, 5, 0.1, 'm1')"
        )
        conn.execute(
            "INSERT INTO execution_receipts_ledger "
            "(task_id, prompt_tokens, completion_tokens, cost_usd, model_used) "
            "VALUES ('t1', 20, 5, 0.2, 'm2')"
        )
        conn.execute("INSERT INTO task_budget_allocations VALUES ('t1', 100, 0.5, 1.0)")
        conn.commit()
    finally:
        conn.close()

    result = oe.aggregate_output_economics(memory_db_path=str(db), kanban_meta={"tasks": {}})
    assert result["summary"]["task_count"] == 1
    assert result["summary"]["tokens"] == 40
    assert result["summary"]["actual_cost_eur"] == pytest.approx(
        (0.1 + 0.2) * oe.USD_TO_EUR_RATE, abs=1e-4
    )
    assert result["groups"][0]["models"] == ["m1", "m2", "m-task"]


class _AuditCursorSpy:
    def __init__(self, real: sqlite3.Cursor) -> None:
        self._real = real
        self._active: Optional[sqlite3.Cursor] = None
        self.fetchmany_calls: List[int] = []

    def execute(self, sql: str, *args: Any) -> "_AuditCursorSpy":
        self._active = self._real.execute(sql, *args)
        return self

    def __iter__(self) -> Iterator[Any]:
        if self._active is None:
            return iter(())
        return iter(self._active)

    def fetchmany(self, size: int = 1) -> List[Any]:
        self.fetchmany_calls.append(size)
        if self._active is None:
            return []
        return self._active.fetchmany(size)

    def fetchall(self) -> List[Any]:
        raise AssertionError("fetchall() ueber die Audit-Kette ist nicht erlaubt")


class _AuditConnSpy:
    def __init__(self, real: sqlite3.Connection) -> None:
        self._real = real
        self.cursors: List[_AuditCursorSpy] = []

    def cursor(self) -> _AuditCursorSpy:
        cursor = _AuditCursorSpy(self._real.cursor())
        self.cursors.append(cursor)
        return cursor

    def execute(self, sql: str, *args: Any) -> Any:
        return self._real.execute(sql, *args)

    def rollback(self) -> None:
        self._real.rollback()

    def close(self) -> None:
        self._real.close()


def test_audit_verify_streams_chain_in_fetchmany_batches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import audit_log as al

    source = (ROOT / "backend" / "audit_verify.py").read_text(encoding="utf-8")
    assert ".fetchall()" not in source
    assert "fetchmany(1000)" in source

    db_path = tmp_path / "audit.db"
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    for i in range(5):
        log.record_event("system", "success", "agent", {"seq": i})
    expected = log.verify_integrity()
    assert expected["valid"] is True
    assert expected["total_records"] == 5

    real_get_conn = log._get_conn
    spies: List[_AuditConnSpy] = []

    def _spy_get_conn() -> _AuditConnSpy:
        proxy = _AuditConnSpy(real_get_conn())
        spies.append(proxy)
        return proxy

    monkeypatch.setattr(log, "_get_conn", _spy_get_conn)

    result = log.verify_integrity()
    assert result == expected
    sizes = [
        size
        for spy in spies
        for cursor in spy.cursors
        for size in cursor.fetchmany_calls
    ]
    assert sizes, "verify_integrity muss fetchmany nutzen"
    assert all(size == 1000 for size in sizes)
    assert len(sizes) >= 2
