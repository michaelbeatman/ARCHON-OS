"""M1 rot/gruen-Tests: Daten-, Backup- und Restore-Integritaet (Phase 3).

Befunde: D03-B2 (leere Root-memory.db als Litestream-Ziel, Validator tot),
D03/D10-B11 (tenant_live als PASSED), D10-B4 (Backup-Fehler als success),
D13-HIGH (900-s-Synthese-TTL), D08-MED (ungelockte WAL-PRAGMA-Init).
"""

from __future__ import annotations

import ast
import asyncio
import inspect
import json
import os
import sqlite3
import sys
import textwrap
import threading
import time
import types
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _make_sqlite(path: Path, *, with_table: bool = True) -> None:
    """Erzeugt eine echte, lesbare SQLite-Datei (mit oder ohne Tabelle)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    try:
        if with_table:
            conn.execute("CREATE TABLE probe (id INTEGER PRIMARY KEY)")
            conn.execute("INSERT INTO probe (id) VALUES (1)")
        else:
            conn.execute("CREATE TABLE probe (id INTEGER)")
            conn.execute("DROP TABLE probe")
        conn.commit()
    finally:
        conn.close()


class _StopLoop(BaseException):
    """Beendet einen Endlosschleifen-Loop nach genau einer Iteration."""


def test_b2_litestream_config_excludes_empty_root_memory_db() -> None:
    """D03-B2: die leere Root-DB darf nicht als Replikationsziel stehen."""
    cfg = yaml.safe_load((ROOT / "config" / "litestream.yml").read_text(encoding="utf-8"))
    entries = [d for d in (cfg.get("dbs") or []) if isinstance(d, dict)]
    paths = [str(d.get("path") or "") for d in entries]
    assert "/app/data/memory.db" not in paths
    assert any(str(d.get("dir") or "").endswith("/tenants") for d in entries)


def test_b2_manager_validates_config_targets_and_fails_closed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """D03-B2: validate_litestream_target muss aus dem Manager erreicht werden."""
    import backend.db_paths as dp
    import scripts.litestream_manager as lm

    empty = tmp_path / "memory.db"
    _make_sqlite(empty, with_table=False)
    cfg_path = tmp_path / "litestream.yml"
    cfg_path.write_text(
        yaml.safe_dump({"dbs": [{"path": str(empty).replace(os.sep, "/")}]}),
        encoding="utf-8",
    )

    assert hasattr(lm, "validate_config_targets"), "Manager hat keinen Config-Validator verdrahtet"
    result = lm.validate_config_targets(str(cfg_path))
    assert result["ok"] is False
    assert any("0 Tabellen" in str(err) for err in result["errors"])

    good = tmp_path / "ops.db"
    _make_sqlite(good)
    cfg_path.write_text(
        yaml.safe_dump({"dbs": [{"path": str(good).replace(os.sep, "/")}]}),
        encoding="utf-8",
    )
    assert lm.validate_config_targets(str(cfg_path))["ok"] is True
    assert dp.validate_litestream_target(str(good))["table_count"] >= 1


def test_b2_manager_cli_exits_nonzero_on_invalid_config(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """D03-B2: ungueltige Ziele muessen den Manager mit exit!=0 beenden."""
    import scripts.litestream_manager as lm

    monkeypatch.setattr(
        lm,
        "validate_config_targets",
        lambda *a, **k: {"ok": False, "errors": ["Litestream-Ziel hat 0 Tabellen"]},
        raising=False,
    )
    monkeypatch.setattr(sys, "argv", ["litestream_manager.py"])
    with pytest.raises(SystemExit) as exc:
        lm.main()
    assert exc.value.code == 1


def test_b2_zero_table_litestream_replica_is_failed(tmp_path: Path) -> None:
    """D03-B2: ein 0-Tabellen-Replikat ist kein PASSED-Restore."""
    import scripts.automated_restore_test as rt

    empty = tmp_path / "memory.db"
    _make_sqlite(empty, with_table=False)
    report: dict = {}
    ok = rt._verify_sqlite_snapshot(str(empty), (), report)
    assert ok is False
    assert "0 Tabellen" in str(report.get("error"))


def test_b11_tenant_live_copy_is_failed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """D03-HIGH/B11: tenant_live darf nie als Restore-PASSED durchgehen."""
    import scripts.automated_restore_test as rt

    db = tmp_path / "app.db"
    _make_sqlite(db)
    tester = rt.AutomatedRestoreTester.__new__(rt.AutomatedRestoreTester)
    tester.dbs_to_test = [{
        "name": "tenant:t1/app.db",
        "source": str(db),
        "required_table": (),
        "optional": False,
        "source_kind": "tenant_live",
        "tenant_tid": "t1",
    }]
    monkeypatch.setattr(rt, "_find_litestream_replicas", lambda: [])
    monkeypatch.setattr(rt.AutomatedRestoreTester, "_save_history", lambda self, report: None)

    result = tester.run_restore_test(notify=False)
    detail = next(d for d in result["details"] if str(d.get("database", "")).startswith("tenant:"))
    assert detail["status"] == "FAILED"
    assert "tenant_live" in str(detail.get("error"))
    assert result["overall_status"] == "FAILED"


class _FailingBackupConnection:
    """Proxy, der genau SQLite-Backup-API-Aufrufe mit einem Fehler abbricht."""

    def __init__(self, real: object) -> None:
        self._real = real

    def backup(self, *args: object, **kwargs: object) -> None:
        raise RuntimeError("injected_backup_failure")

    def __getattr__(self, name: str) -> object:
        return getattr(self._real, name)


class _FailingSqliteProxy:
    def __init__(self, real: object) -> None:
        self._real = real

    def connect(self, *args: object, **kwargs: object) -> _FailingBackupConnection:
        return _FailingBackupConnection(self._real.connect(*args, **kwargs))

    def __getattr__(self, name: str) -> object:
        return getattr(self._real, name)


def test_b4_checkpoint_backup_reports_error_on_total_failure(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """D10-B4: Totalausfall der Sicherung ist status=error, nicht success."""
    import backend.db_backup_manager as bm

    target = tmp_path / "ops.db"
    _make_sqlite(target)
    tmp_ws = tmp_path / "ws"
    tmp_ws.mkdir()
    monkeypatch.setattr(bm, "WORKSPACE_DIR", str(tmp_ws))
    monkeypatch.setattr(bm, "POCKETBASE_DATA_DIR", str(tmp_path / "pb"))
    monkeypatch.setattr(bm, "TENANTS_DIR", str(tmp_path / "tenants"))
    monkeypatch.setattr(bm, "_tenant_roots", lambda: [str(tmp_path / "tenants")])
    monkeypatch.setattr(bm, "_CLEANUP_ROOTS", (str(tmp_path),))
    monkeypatch.setattr(bm, "SECRET_FILES", {})
    monkeypatch.setattr(bm, "_tenant_secret_files", lambda: {})
    monkeypatch.setattr(bm, "DB_TARGETS", [str(target)])
    monkeypatch.setattr(bm, "sqlite3", _FailingSqliteProxy(sqlite3))

    result = bm.DBBackupManager(backup_dir=str(tmp_path / "backups")).checkpoint_and_backup()
    assert result["status"] == "error"
    assert result["expected_targets"] == 1
    assert result["backed_up_count"] == 0
    assert "injected_backup_failure" in str(result.get("error"))
    assert any("injected_backup_failure" in str(err) for err in result.get("errors", []))


def test_b4_db_maintenance_loop_escalates_backup_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    """D10-B4: der Konsument setzt /readyz-Status und CRITICAL-Alert."""
    import backend.db_backup_manager as bbm
    import backend.db_optimizer as dbo
    import backend.metrics_collector as mc
    import archon.services.background_loops as bl

    sleeps: list[float] = []

    async def _fake_sleep(seconds: float) -> None:
        sleeps.append(float(seconds))
        if len(sleeps) >= 2:
            raise _StopLoop()

    monkeypatch.setattr(
        bl, "asyncio", types.SimpleNamespace(sleep=_fake_sleep, to_thread=asyncio.to_thread)
    )
    monkeypatch.setattr(
        bbm.db_backup_manager,
        "checkpoint_and_backup",
        lambda: {"status": "error", "error": "injected_backup_failure", "backed_up_count": 0},
    )
    monkeypatch.setattr(dbo, "optimize_all_databases", lambda: {"status": "ok"})
    alerts: list[tuple[tuple[object, ...], dict]] = []
    monkeypatch.setattr(mc, "report_external_alert", lambda *a, **k: alerts.append((a, k)))
    monkeypatch.setitem(bl._DB_MAINTENANCE_STATUS, "status", "not_started")
    monkeypatch.setitem(bl._DB_MAINTENANCE_STATUS, "error", None)

    with pytest.raises(_StopLoop):
        asyncio.run(bl._db_maintenance_loop.__wrapped__())

    assert bl._DB_MAINTENANCE_STATUS["status"] == "error"
    assert "injected_backup_failure" in str(bl._DB_MAINTENANCE_STATUS.get("error"))
    assert any(
        len(args) >= 3 and args[0] == "db_backup_failed" and args[1] == "CRITICAL"
        for args, _ in alerts
    ), f"fehlender CRITICAL-Alert: {alerts!r}"


def test_b4_readyz_is_503_for_backup_error() -> None:
    """D10-B4: /readyz spiegelt den db_maintenance-Fehler als 503."""
    from archon.services.health_probes import HealthProbeDeps, run_readiness_check

    deps = HealthProbeDeps(
        get_state_db=lambda: None,
        router_load_errors=[],
        audit_compromised={},
        failed_cancels=[],
        watchdog_stop_failed=[],
        startup_recovery_failed=[],
        n8n_startup_status={},
        db_maintenance_status={"status": "error", "error": "injected_backup_failure"},
        probe_external_dependency=lambda name, url: "",
        readiness_sync_checks=lambda: [],
    )
    response = asyncio.run(run_readiness_check(deps, []))
    assert response.status_code == 503
    assert "db_maintenance" in json.dumps(response.body.decode("utf-8"))


def test_d13_synthesis_watchdog_uses_30s_ttl() -> None:
    """D13-HIGH: der 30-s-Deadlock-Loop darf keine 900-s-TTL erzwingen."""
    import archon.services.background_loops as bl

    source = textwrap.dedent(inspect.getsource(bl._deadlock_supervisor_loop.__wrapped__))
    tree = ast.parse(source)
    calls = [
        node for node in ast.walk(tree)
        if isinstance(node, ast.Call)
        and getattr(node.func, "attr", None) == "to_thread"
        and node.args
        and getattr(node.args[0], "id", None) == "recover_stale_synthesis"
    ]
    assert calls, "recover_stale_synthesis wird nicht im Deadlock-Loop aufgerufen"
    ttl = next(
        (kw.value for kw in calls[0].keywords if kw.arg == "ttl_seconds"),
        None,
    )
    assert ttl is not None, "ttl_seconds muss explizit als Keyword gesetzt sein"
    assert ast.literal_eval(ttl) == 30


class _CountingConnection:
    def __init__(self, real: object, calls: list[float], lock: threading.Lock) -> None:
        self._real = real
        self._calls = calls
        self._lock = lock

    def execute(self, sql: str, *args: object, **kwargs: object) -> object:
        if "journal_mode" in str(sql).lower():
            with self._lock:
                self._calls.append(time.monotonic())
            time.sleep(0.02)
        return self._real.execute(sql, *args, **kwargs)  # type: ignore[attr-defined]

    def __getattr__(self, name: str) -> object:
        return getattr(self._real, name)


class _CountingSqliteProxy:
    def __init__(self, real: object, calls: list[float], lock: threading.Lock) -> None:
        self._real = real
        self._calls = calls
        self._lock = lock

    def connect(self, *args: object, **kwargs: object) -> _CountingConnection:
        return _CountingConnection(
            self._real.connect(*args, **kwargs), self._calls, self._lock
        )

    def __getattr__(self, name: str) -> object:
        return getattr(self._real, name)


def test_d08_wal_pragma_initialized_once_under_concurrency(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """D08-MED: 32 parallele Connections => genau ein journal_mode-PRAGMA."""
    import backend.db_paths as dp

    db = tmp_path / "fresh_concurrent.db"
    calls: list[float] = []
    monkeypatch.setattr(
        dp, "sqlite3", _CountingSqliteProxy(sqlite3, calls, threading.Lock())
    )

    errors: list[BaseException] = []

    def _open() -> None:
        try:
            conn = dp.get_db_connection(str(db))
            conn.close()
        except BaseException as exc:
            errors.append(exc)

    threads = [threading.Thread(target=_open) for _ in range(32)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)

    assert not errors, f"Verbindungsfehler: {errors!r}"
    assert len(calls) == 1, f"journal_mode-PRAGMA lief {len(calls)}x statt 1x"
