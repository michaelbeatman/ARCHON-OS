# -*- coding: utf-8 -*-
"""Regressions-Gate P03 — Audit 08-02 (Scheduler-DDL) und 10-07 / 10-Med (Backup).

08-02: Der 30-s-Tick (``evaluate_due_schedules`` -> ``_execute_schedule_row``)
setzte pro Schedule-Zeile ein ``CREATE TABLE IF NOT EXISTS workflow_events`` ab.
Das ist DDL: sie holt sich auch dann einen SQLite-Write-Lock, wenn sich am Schema
nichts aendert. Der Tick muss ohne jedes DDL-Statement laufen; das Schema wird
einmalig (pro Datenbankpfad) in ``init_schedules_db`` angelegt.

10-07 / 10-Med: ``--keep-days <= 0`` loeschte bisher alle Archive (Cutoff
"jetzt"), und ein Lauf mit Kopierfehlern rotierte trotzdem und meldete Exit 0.
Beides ist jetzt fail-closed.

Die Tests binden die DB-Pfade explizit um (tmp_path / monkeypatch), damit weder
die Produktiv-DB noch der echte ``backups/``-Ordner beruehrt werden.
"""

from __future__ import annotations

import datetime
import importlib.util
import os
import sqlite3
import tarfile
import time
from pathlib import Path
from types import ModuleType
from typing import Any, Dict, List, Tuple

import pytest

import backend.workflow_scheduler as ws

ROOT = Path(__file__).resolve().parents[1]
BACKUP_SCRIPT = ROOT / "scripts" / "archon_daily_backup.py"


def _is_schema_ddl(sql: str) -> bool:
    """True fuer CREATE/ALTER/DROP TABLE oder CREATE INDEX (Schema-DDL)."""
    head = " ".join(sql.strip().upper().split())[:24]
    return head.startswith(("CREATE TABLE", "CREATE INDEX", "CREATE UNIQUE", "ALTER TABLE", "DROP TABLE"))


# Authorizer-Aktionen, die Schema-DDL darstellen (CREATE TABLE/INDEX/VIEW/TRIGGER,
# DROP_*, ALTER TABLE). Sie laufen bei JEDEM zugelassenen Statement durch den
# Hook der jeweiligen Connection — anders als set_trace_callback, das nur die
# eigene Connection sieht (der Scheduler oeffnet seine Verbindung aber selbst).
_DDL_AUTHORIZER_ACTIONS = frozenset(
    {
        sqlite3.SQLITE_CREATE_TABLE,
        sqlite3.SQLITE_CREATE_INDEX,
        getattr(sqlite3, "SQLITE_CREATE_VIEW", 8),
        getattr(sqlite3, "SQLITE_CREATE_TRIGGER", 7),
        getattr(sqlite3, "SQLITE_DROP_TABLE", 11),
        getattr(sqlite3, "SQLITE_DROP_INDEX", 10),
        getattr(sqlite3, "SQLITE_DROP_VIEW", 17),
        getattr(sqlite3, "SQLITE_DROP_TRIGGER", 16),
        sqlite3.SQLITE_ALTER_TABLE,
    }
)


def _authorizer_sink(sink: List[Tuple[Any, ...]]):
    def _hook(action: int, arg1: Any, arg2: Any, dbname: Any, trigger: Any) -> int:
        sink.append((action, arg1, arg2))
        return sqlite3.SQLITE_OK

    return _hook


def _ddl_from(sink: List[Tuple[Any, ...]]) -> List[Tuple[Any, ...]]:
    return [ev for ev in sink if ev[0] in _DDL_AUTHORIZER_ACTIONS]


def _statements_while(conn: sqlite3.Connection, fn) -> List[str]:
    """Fuehrt ``fn`` aus und liefert alle dabei abgesetzten SQL-Statements."""
    seen: List[str] = []
    conn.set_trace_callback(seen.append)
    try:
        fn()
    finally:
        conn.set_trace_callback(None)
    return seen


class _ConnSpy:
    """Schaltet sich in jede Scheduler-Connection und beobachtet Schema-DDL.

    ``sqlite3.Connection`` ist nicht ableitbar, deshalb wird ``ws._get_conn``
    gewrappt: der Scheduler erhaelt genau die Verbindung, deren Authorizer und
    Trace-Callback der Test gesetzt hat. Damit ist beweisbar, was WAEHREND des
    Ticks auf dem Scheduler-Pfad passiert — inklusive Null-Aussage, wenn gar
    keine Verbindung geoeffnet wird.
    """

    def __init__(self, monkeypatch: pytest.MonkeyPatch, module: ModuleType) -> None:
        self.sink: List[Tuple[Any, ...]] = []
        self.sql: List[str] = []
        self.connections = 0
        self._real = module._get_conn
        monkeypatch.setattr(module, "_get_conn", self._connect)

    def _connect(self) -> sqlite3.Connection:
        conn = self._real()
        self.connections += 1
        conn.set_authorizer(_authorizer_sink(self.sink))
        conn.set_trace_callback(self.sql.append)
        return conn

    @property
    def ddl(self) -> List[Tuple[Any, ...]]:
        return _ddl_from(self.sink)

    @property
    def ddl_sql(self) -> List[str]:
        return [s for s in self.sql if _is_schema_ddl(s)]

    def reset(self) -> None:
        self.sink.clear()
        self.sql.clear()


def _bind_scheduler_db(monkeypatch: pytest.MonkeyPatch, db_file: Path) -> None:
    monkeypatch.setattr(ws, "SCHEDULES_DB_PATH", str(db_file))
    monkeypatch.setattr(ws, "_INITIALIZED_SCHEDULER_DBS", set())
    # Der Tick darf nie echte Fremdsysteme (Kanban, Kalender) anfassen.
    monkeypatch.setattr(ws, "_has_open_workflow_run", lambda _tpl: False)
    monkeypatch.setattr(ws, "_run_content_publish_sweep", lambda _now: None)
    monkeypatch.setattr(ws, "_run_content_feedback_sweep", lambda _now: None)


def _insert_schedule(db_file: Path, sid: str = "sched-p03", **over: Any) -> None:
    cols: Dict[str, Any] = {
        "id": sid,
        "template_id": "tpl-p03",
        "title": "P03",
        "enabled": 1,
        "trigger_type": "cron",
        "cron_expr": "*/5 * * * *",
        # Faellig in der Vergangenheit -> der Tick greift die Zeile an und
        # laeuft wirklich durch _execute_schedule_row (der DDL-Pfad).
        "next_run_at": "2020-01-01T00:00:00+00:00",
        "created_at": "2020-01-01T00:00:00+00:00",
    }
    cols.update(over)
    with sqlite3.connect(db_file) as conn:
        conn.execute(
            f"INSERT INTO workflow_schedules ({', '.join(cols)}) "
            f"VALUES ({', '.join('?' for _ in cols)})",
            tuple(cols.values()),
        )


def test_scheduler_tick_creates_schema_once_and_zero_ddl_on_second_tick(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """08-02: erster Tick darf initialisieren, der zweite kein DDL mehr senden."""
    db_file = tmp_path / "sched.db"
    _bind_scheduler_db(monkeypatch, db_file)
    import backend.workflow_templates as wt

    monkeypatch.setattr(wt, "launch_workflow_run", lambda **_kw: {"run_id": "run-p03"})
    spy = _ConnSpy(monkeypatch, ws)

    # Einmalige Initialisierung (der einzige erlaubte DDL-Ort).
    ws.init_schedules_db()
    assert spy.connections >= 1
    assert spy.ddl, "init_schedules_db muss das Schema anlegen (Authorizer sah kein CREATE)"
    touched = {str(ev[1]) for ev in spy.ddl}
    assert "workflow_schedules" in touched
    assert "workflow_events" in touched

    # Zweiter Aufruf ist ein No-Op: pro db_path genau einmal DDL.
    spy.reset()
    ws.init_schedules_db()
    assert spy.ddl == [], f"Zweiter init_schedules_db darf kein DDL senden: {spy.ddl}"
    assert spy.connections <= 1, (
        "Der Cache muss vor dem Datenbankzugriff greifen (sonst schreibt jeder "
        "Aufruf erneut ins WAL)"
    )

    _insert_schedule(db_file)
    now = datetime.datetime.now(datetime.timezone.utc)

    spy.reset()
    ws.evaluate_due_schedules(now)
    first_sql, first_ddl = list(spy.sql), list(spy.ddl)

    # Tick 2: derselbe Schedule ist wieder faellig.
    with sqlite3.connect(db_file) as r:
        r.execute(
            "UPDATE workflow_schedules SET next_run_at = '2020-01-01T00:00:00+00:00', "
            "enabled = 1, last_status = 'idle' WHERE id = 'sched-p03'"
        )
    spy.reset()
    ws.evaluate_due_schedules(now)
    second_sql, second_ddl = list(spy.sql), list(spy.ddl)

    # Beide Ticks muessen wirklich SQL absetzen, sonst testet der Test nichts.
    assert first_sql, "Tick 1 hat kein SQL abgesetzt — der Test waere vakuum-gruen"
    assert second_sql, "Tick 2 hat kein SQL abgesetzt — der Test waere vakuum-gruen"
    assert any("claiming" in s for s in first_sql), "Tick 1 muss den Schedule geclaimt haben"
    assert any("claiming" in s for s in second_sql), "Tick 2 muss den Schedule geclaimt haben"

    assert first_ddl == [], f"Tick 1 darf kein Schema-DDL senden: {first_ddl}"
    assert second_ddl == [], f"Tick 2 darf kein CREATE TABLE senden: {second_ddl}"
    assert [s for s in second_sql if "CREATE" in s.upper()] == []


def test_scheduler_skips_execution_paths_without_ddl(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """08-02: auch die Abbruch-Zweige (expired/max_runs/skipped) bleiben DDL-frei."""
    db_file = tmp_path / "sched2.db"
    _bind_scheduler_db(monkeypatch, db_file)
    ws.init_schedules_db()

    _insert_schedule(db_file, "sched-expired", end_at="2020-01-02T00:00:00+00:00")
    _insert_schedule(db_file, "sched-maxruns", end_condition="max_runs", max_runs=1, run_count=5)
    _insert_schedule(db_file, "sched-skip", start_condition="no_active_run")
    # no_active_run: ein offener Run fuehrt in den skipped_active_run-Zweig.
    monkeypatch.setattr(ws, "_has_open_workflow_run", lambda _tpl: True)

    spy = _ConnSpy(monkeypatch, ws)
    ws.evaluate_due_schedules(datetime.datetime.now(datetime.timezone.utc))

    assert spy.sql, "Der Tick muss SQL absetzen"
    assert spy.ddl == [], f"Abbruch-Zweige duerfen kein DDL senden: {spy.ddl}"
    assert any("expired" in s for s in spy.sql), spy.sql
    assert any("completed_max_runs" in s for s in spy.sql), spy.sql
    assert any("skipped_active_run" in s for s in spy.sql), spy.sql


# ---------------------------------------------------------------------------
# Backup: keep_days-Guard (10-Med) und Fehler-Semantik (10-07)
# ---------------------------------------------------------------------------


def _load_backup_module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("archon_daily_backup_p03", BACKUP_SCRIPT)
    assert spec and spec.loader, f"Backup-Skript nicht ladbar: {BACKUP_SCRIPT}"
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _make_fake_db(path: Path) -> Path:
    """Echte SQLite-Datei (damit sqlite3.backup() greift statt zu scheitern)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)")
        conn.execute("INSERT INTO t (v) VALUES ('p03')")
    return path


def _fake_targets(tmp_path: Path) -> List[Tuple[str, Path]]:
    return [
        ("ops.db", _make_fake_db(tmp_path / "src" / "ops.db")),
        ("tenant_a__business.db", _make_fake_db(tmp_path / "src" / "tenant_a" / "business.db")),
    ]


def _seed_old_archives(dest: Path, count: int = 2) -> List[Path]:
    """Alte, intakte Archive — die duerfen ein fehlerhafter Lauf NIE loeschen.

    Der Archiv-Name traegt nur ``%Y-%m-%d_%H%M``; die Rotation vergleicht ihn mit
    einem sekundengenauen Cutoff. Ein Name exakt auf der Grenze kann je nach
    Sekundenbruchteil auf die falsche Seite fallen, deshalb liegen die Archive
    hier klar ausserhalb (100 Tage alte Zeitstempel, dazu ein sicherer Abstand
    zwischen den Namen).
    """
    dest.mkdir(parents=True, exist_ok=True)
    base = datetime.datetime.now() - datetime.timedelta(days=100)
    made: List[Path] = []
    for idx in range(count):
        stamp = (base - datetime.timedelta(minutes=idx + 1)).replace(minute=(30 + idx) % 60)
        archive = dest / f"archon_backup_{stamp.strftime('%Y-%m-%d_%H%M')}.tar.gz"
        with tarfile.open(archive, "w:gz") as tar:
            payload = dest / f"payload_{idx}.txt"
            payload.write_text("intakt", encoding="utf-8")
            tar.add(payload, arcname=f"payload_{idx}.txt")
            payload.unlink()
        os.utime(archive, (time.mktime(stamp.timetuple()), time.mktime(stamp.timetuple())))
        made.append(archive)
    return made


def _prime_backup(module: ModuleType, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Tuple[Path, List[Path]]:
    dest = tmp_path / "backups"
    monkeypatch.setattr(module, "DEST", dest)
    monkeypatch.setattr(module, "runtime_db_targets", lambda: _fake_targets(tmp_path))
    # Configs/DBS aus dem Repo ignorieren — nur die synthetischen Ziele zaehlen.
    monkeypatch.setattr(module, "DBS", [])
    monkeypatch.setattr(module, "CONFIGS", [])
    return dest, _seed_old_archives(dest)


@pytest.mark.parametrize("keep_days", [0, -5])
def test_backup_rejects_non_positive_keep_days_fail_closed(
    keep_days: int, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """10-Med: keep_days <= 0 bricht ab und loescht kein bestehendes Archiv."""
    module = _load_backup_module()
    dest, old_archives = _prime_backup(module, monkeypatch, tmp_path)
    assert len(old_archives) == 2

    monkeypatch.setattr("sys.argv", ["archon_daily_backup.py", "--keep-days", str(keep_days)])
    exit_code = module.main()

    assert exit_code != 0, "keep_days <= 0 muss fail-closed mit Exit != 0 enden"
    for archive in old_archives:
        assert archive.is_file(), f"Bestehendes Archiv wurde geloescht: {archive}"
    # Kein Neuanlauf: weder Temp-Ordner noch neues Archiv.
    assert not list(dest.glob(".tmp_*")), "Der Guard muss VOR dem Kopieren greifen"
    assert sorted(dest.glob("archon_backup_*.tar.gz")) == sorted(old_archives)


@pytest.mark.parametrize("keep_days", [0, -5])
def test_backup_keep_days_guard_blocks_rotation(
    keep_days: int, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """10-Med: auch bei sonst fehlerfreier Umgebung darf nichts rotiert werden."""
    module = _load_backup_module()
    dest, old_archives = _prime_backup(module, monkeypatch, tmp_path)

    monkeypatch.setattr("sys.argv", ["archon_daily_backup.py", "--keep-days", str(keep_days)])
    assert module.main() == 1

    remaining = sorted(dest.glob("archon_backup_*.tar.gz"))
    assert remaining == sorted(old_archives), "Rotation lief trotz keep_days-Guard"


def test_backup_copy_error_exits_nonzero_and_keeps_old_archives(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """10-07: Kopierfehler -> Exit != 0 und keine Loeschung intakter Altarchive."""
    module = _load_backup_module()
    dest, old_archives = _prime_backup(module, monkeypatch, tmp_path)
    assert len(old_archives) == 2

    calls = {"n": 0}
    real_backup = module.sqlite_backup

    def flaky_backup(src: Path, dst: Path) -> None:
        calls["n"] += 1
        if calls["n"] == 1:
            raise OSError("simulierter Kopierfehler (P03)")
        real_backup(src, dst)

    monkeypatch.setattr(module, "sqlite_backup", flaky_backup)
    monkeypatch.setattr("sys.argv", ["archon_daily_backup.py", "--keep-days", "1"])

    exit_code = module.main()

    assert exit_code != 0, "Ein Lauf mit Kopierfehlern darf nicht Exit 0 melden"
    for archive in old_archives:
        assert archive.is_file(), (
            "10-07: fehlerhafter Lauf hat ein intaktes Altarchiv geloescht — "
            "das neue Archiv ist unvollstaendig, die alten waren die letzte gute Kopie"
        )
    # keep-days=1 mit 90 Tage alten Archiven waere ohne Fehler rotiert -> der
    # Fehlerpfad ist der einzige Grund, warum sie noch existieren.
    assert calls["n"] >= 2, "Test muss mindestens einen erfolgreichen und einen fehlerhaften Kopiervorgang sehen"


def test_backup_clean_run_still_rotates(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Gegenprobe: ohne Fehler bleibt die Rotation aktiv (Guard ist kein Total-Stopp)."""
    module = _load_backup_module()
    dest, old_archives = _prime_backup(module, monkeypatch, tmp_path)

    monkeypatch.setattr("sys.argv", ["archon_daily_backup.py", "--keep-days", "14"])
    assert module.main() == 0

    for archive in old_archives:
        assert not archive.exists(), "Fehlerfreier Lauf muss alte Archive rotieren"
    assert len(list(dest.glob("archon_backup_*.tar.gz"))) == 1
