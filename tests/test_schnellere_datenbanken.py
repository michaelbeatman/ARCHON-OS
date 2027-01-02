"""Grosse Tabellen und die Bibliothek duerfen im Alltag nicht komplett gelesen werden."""

from __future__ import annotations

import asyncio
import importlib.util
import os
import sqlite3
import time
import types
from pathlib import Path
from typing import Any, List

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def bib(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    vault = tmp_path / "vault"
    ordner = vault / "02_Wissensbibliothek" / "Garten"
    ordner.mkdir(parents=True)
    for name, text in (("a", "Kräutertee aus Salbei"), ("b", "Kompost und Regenwurm")):
        (ordner / f"{name}.md").write_text(f"# {name}\n" + f"{text} im Garten. " * 15, encoding="utf-8")
    monkeypatch.setenv("ARCHON_DATA_DIR", str(tmp_path / "data"))
    spec = importlib.util.spec_from_file_location(
        "library_rag_test", ROOT / "plugins/arcx/ceo-cadre-governance/library_rag.py"
    )
    assert spec and spec.loader
    mod: Any = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    monkeypatch.setattr(mod, "_resolve_vault_root", lambda: str(vault))
    monkeypatch.setattr(mod, "_embed_query_openrouter", lambda _q: None)
    mod.ordner = ordner
    return mod


def _treffer(bib: Any, wort: str) -> List[str]:
    with sqlite3.connect(bib._resolve_db_path()) as conn:
        conn.execute("INSERT INTO library_fts(library_fts, rank) VALUES('integrity-check', 1)")
        rows = conn.execute(
            "SELECT DISTINCT c.rel_path FROM library_fts f JOIN library_chunks c ON c.chunk_id = f.rowid "
            "WHERE library_fts MATCH ? ORDER BY 1", (wort,),
        ).fetchall()
    return [os.path.basename(r[0]) for r in rows]


def _aendern(pfad: Path, text: str) -> None:
    pfad.write_text("# neu\n" + f"{text} im Garten. " * 15, encoding="utf-8")
    os.utime(pfad, (time.time() + 60, time.time() + 60))


@pytest.mark.parametrize("grenze", [500, 0])  # einzeln nachgefuehrt / kompletter Neuaufbau
def test_index_folgt_aenderungen(bib: Any, monkeypatch: pytest.MonkeyPatch, grenze: int) -> None:
    monkeypatch.setattr(bib, "_FTS_REBUILD_FILES", grenze)
    assert bib.sync_library_fts(force=True)["indexed"] == 2
    assert _treffer(bib, "salbei") == ["a.md"]
    with sqlite3.connect(bib._resolve_db_path()) as conn:
        conn.execute("INSERT INTO chunk_vectors SELECT chunk_id, 'm', 1, 1.0, x'00' FROM library_chunks")
        vorher = conn.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0]

    _aendern(bib.ordner / "a.md", "Lavendel")
    (bib.ordner / "b.md").unlink()
    _aendern(bib.ordner / "c.md", "Thymian")
    ergebnis = bib.sync_library_fts(force=True)

    assert (ergebnis["indexed"], ergebnis["removed"]) == (2, 1)
    assert _treffer(bib, "salbei") == [] and _treffer(bib, "regenwurm") == []
    assert _treffer(bib, "lavendel") == ["a.md"] and _treffer(bib, "thymian") == ["c.md"]
    assert vorher > 0 and ergebnis["total_vectors"] == 0  # alte Vektoren gehoeren zu altem Text


def test_wenige_aenderungen_bauen_nicht_alles_neu(bib: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    bib.sync_library_fts(force=True)
    _aendern(bib.ordner / "a.md", "Lavendel")
    befehle: List[str] = []
    original = bib._connect

    def connect() -> sqlite3.Connection:
        conn = original()
        conn.set_trace_callback(befehle.append)
        return conn

    monkeypatch.setattr(bib, "_connect", connect)
    bib.sync_library_fts(force=True)
    assert any("'delete'" in b for b in befehle)
    assert not any("'rebuild'" in b for b in befehle)


def test_fehlender_vault_loescht_den_index_nicht(bib: Any) -> None:
    bib.sync_library_fts(force=True)
    bib.ordner.rename(bib.ordner.parents[1] / "ausgehaengt")
    assert bib.sync_library_fts(force=True) == {"error": "vault_empty"}
    assert _treffer(bib, "salbei") == ["a.md"]


def test_suche_wartet_nicht_auf_den_abgleich(bib: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    import threading

    bib.sync_library_fts(force=True)
    monkeypatch.setattr(os.path, "getsize", lambda _p: 10**6)
    monkeypatch.setattr(bib, "_LAST_SYNC_TS", time.monotonic() - bib._SYNC_TTL_S - 1)
    gestartet, weiter = threading.Event(), threading.Event()

    def langsam(force: bool = False) -> None:
        gestartet.set()
        weiter.wait(5)

    monkeypatch.setattr(bib, "sync_library_fts", langsam)
    ergebnis = bib.search_library_hybrid("Salbei Kräutertee")
    assert gestartet.wait(5)
    weiter.set()
    assert [os.path.basename(h["path"]) for h in ergebnis["hits"]] == ["a.md"]
    assert ergebnis["total_chunks"] > 0


def _plan(conn: sqlite3.Connection, sql: str) -> str:
    return " ".join(str(r[3]) for r in conn.execute("EXPLAIN QUERY PLAN " + sql))


def test_haeufige_abfragen_nutzen_indizes(bib: Any, tmp_path: Path) -> None:
    from backend.event_ledger import EventLedger
    from backend.otel_tracer import OpenTelemetryTracer

    otel = str(tmp_path / "otel.db")
    OpenTelemetryTracer(db_path=otel)
    ledger = str(tmp_path / "ledger.db")
    EventLedger(ledger)
    bib._connect().close()
    for db, sql, index in (
        (otel, "SELECT * FROM otel_traces ORDER BY start_time DESC LIMIT 25", "idx_otel_traces_start"),
        (otel, "SELECT name FROM otel_traces WHERE LOWER(COALESCE(agent_id,'')) = LOWER('x') "
               "ORDER BY start_time DESC LIMIT 5", "idx_otel_traces_agent"),
        (otel, "SELECT COUNT(*) FROM otel_spans WHERE LOWER(COALESCE(span_type, '')) IN ('llm', 'agent')",
         "idx_otel_spans_type"),
        (ledger, "SELECT MAX(last_event_id) FROM ledger_anchors", "idx_ledger_anchors_last"),
        (bib._resolve_db_path(), "SELECT COUNT(*) FROM chunk_vectors", "idx_vectors_dim"),
    ):
        with sqlite3.connect(db) as conn:
            assert index in _plan(conn, sql), sql


def test_alte_kanban_tabellen_werden_trotz_neuer_indizes_migriert(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import operations_api

    db = str(tmp_path / "kanban_alt.db")
    with sqlite3.connect(db) as conn:
        conn.execute("CREATE TABLE task_comments (id INTEGER PRIMARY KEY, task_id TEXT, body TEXT)")
        conn.execute("CREATE TABLE task_links (parent_id TEXT, child_id TEXT)")
    monkeypatch.setattr(operations_api, "_get_active_kanban_db_path", lambda _c=None: db)
    conn = operations_api._get_kanban_connection()
    try:
        assert "kind" in {r[1] for r in conn.execute("PRAGMA table_info(task_links)")}
        plan = _plan(conn, "SELECT COUNT(*) FROM task_comments WHERE task_id = 'x'")
        assert "idx_task_comments_task" in plan
        assert "idx_task_links_child" in _plan(conn, "SELECT parent_id FROM task_links WHERE child_id = 'x'")
    finally:
        conn.close()


class _Ende(Exception):
    pass


@pytest.mark.parametrize(
    ("sicherung_ok", "probe_ok", "erwartet"),
    [
        (True, True, ["sichern", "pruefen", "aufraeumen"]),
        (True, False, ["sichern", "pruefen"]),
        (False, True, ["sichern"]),
    ],
)
def test_aufraeumen_nur_nach_gepruefter_sicherung(
    monkeypatch: pytest.MonkeyPatch, sicherung_ok: bool, probe_ok: bool, erwartet: List[str]
) -> None:
    import archon.services.background_loops as bl
    import backend.db_backup_manager as bbm
    import backend.db_optimizer as dbo
    import backend.trace_retention as retention

    ablauf: List[str] = []
    pausen: List[float] = []

    async def _sleep(seconds: float) -> None:
        pausen.append(seconds)
        if len(pausen) >= 2:
            raise _Ende()

    def _sichern() -> Any:
        ablauf.append("sichern")
        if not sicherung_ok:
            return {"status": "error", "error": "Platte voll"}
        return {"status": "success", "expected_targets": 1, "db_backed_up_count": 1}

    def _pruefen() -> None:
        ablauf.append("pruefen")
        if not probe_ok:
            raise RuntimeError("nicht bestanden")

    monkeypatch.setattr(bl, "asyncio", types.SimpleNamespace(sleep=_sleep, to_thread=asyncio.to_thread))
    monkeypatch.setattr(bbm.db_backup_manager, "seconds_until_due", lambda: 0.0)
    monkeypatch.setattr(bbm.db_backup_manager, "checkpoint_and_backup", _sichern)
    monkeypatch.setattr(bl, "_run_restore_check", _pruefen)
    monkeypatch.setattr(bl, "_alert_db_backup_failure", lambda _msg: None)
    monkeypatch.setattr(retention, "prune_traces", lambda: ablauf.append("aufraeumen"))
    monkeypatch.setattr(dbo, "optimize_all_databases", lambda: {"status": "ok"})
    monkeypatch.setitem(bl._DB_MAINTENANCE_STATUS, "status", "not_started")
    monkeypatch.setitem(bl._DB_MAINTENANCE_STATUS, "error", None)

    with pytest.raises(_Ende):
        asyncio.run(getattr(bl._db_maintenance_loop, "__wrapped__")())
    assert ablauf == erwartet


def test_start_laedt_loop_module_ausserhalb_des_event_loops(monkeypatch: pytest.MonkeyPatch) -> None:
    import threading

    import archon.services.background_loops as bl

    gestartet: List[str] = []
    geladen_in: List[int] = []

    def _laden() -> None:
        assert gestartet == [], "Loops duerfen erst nach dem Vorladen starten"
        geladen_in.append(threading.get_ident())

    def _spawn(coro: Any, **_kw: Any) -> None:
        coro.close()
        gestartet.append("task")

    monkeypatch.setattr(bl, "_LOOPS_STARTED", False)
    monkeypatch.setattr(bl, "_preload_loop_modules", _laden)
    monkeypatch.setattr(bl, "_resolve_deps", lambda: types.SimpleNamespace(get_service_token=lambda: "x"))
    monkeypatch.setattr(bl, "_spawn_supervised_loop", lambda _f, name: gestartet.append(name))
    monkeypatch.setattr(bl, "_spawn_background", _spawn)

    asyncio.run(bl._start_gateway_idle_loop())
    assert geladen_in and geladen_in[0] != threading.get_ident()
    assert "db_maintenance_6h" in gestartet


def test_vorladen_uebersteht_ein_defektes_modul(monkeypatch: pytest.MonkeyPatch) -> None:
    import archon.services.background_loops as bl

    monkeypatch.setattr(bl, "_LOOP_MODULES", ("gibt.es.nicht", "json"))
    bl._preload_loop_modules()


def test_blockierter_event_loop_nennt_die_stelle(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    import backend.loop_liveness as ll

    monkeypatch.setattr(ll, "STALL_LOG_S", 0.1)

    async def _lauf() -> None:
        mon = ll.LoopLivenessMonitor(interval_s=0.05)
        mon.start()
        await asyncio.sleep(0.15)
        time.sleep(0.5)  # Absicht: blockiert den Event-Loop
        await asyncio.sleep(0.1)
        await mon.stop()

    with caplog.at_level("WARNING", logger="archon.loop_liveness"):
        asyncio.run(_lauf())
    meldungen = [r.getMessage() for r in caplog.records if "Event-Loop steht" in r.getMessage()]
    assert len(meldungen) == 1
    assert "time.sleep(0.5)" in meldungen[0]


def test_warten_auf_loop_sperre_haelt_den_event_loop_nicht_an(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.process_lock as pl

    monkeypatch.setattr(pl, "_LOCK_DIR", str(tmp_path))

    async def _still(_name: str) -> None:
        return None

    monkeypatch.setattr(pl, "_escalate_loop_lock_failure", _still)
    gelaufen: List[int] = []

    @pl.exclusive_loop("probe")
    async def _arbeit() -> None:
        gelaufen.append(1)

    async def _lauf() -> float:
        ticks = [time.monotonic()]
        aufgabe = asyncio.create_task(_arbeit())
        while not aufgabe.done():
            await asyncio.sleep(0.01)
            ticks.append(time.monotonic())
        return max(b - a for a, b in zip(ticks, ticks[1:]))

    sperre = pl.try_acquire_loop_lock("probe")
    assert sperre is not None
    assert asyncio.run(_lauf()) < 0.2
    assert gelaufen == []
    sperre.release()
    asyncio.run(_lauf())
    assert gelaufen == [1]
    frei = pl.try_acquire_loop_lock("probe")
    assert frei is not None, "Sperre muss nach dem Lauf frei sein"
    frei.release()
