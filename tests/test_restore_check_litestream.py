"""Wiederherstellungstest: Abgleich der laufenden Litestream-Kopien."""
import os
import shutil
import sqlite3
import subprocess
import time

import scripts.automated_restore_test as rt


def _db(path, rows):
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE t (id INTEGER PRIMARY KEY, x TEXT)")
        conn.executemany("INSERT INTO t (x) VALUES (?)", [(str(i),) for i in range(rows)])
    conn.close()


def test_newer_file_date_without_new_data_is_not_stale(tmp_path, monkeypatch):
    live, restored = tmp_path / "live.db", tmp_path / "restored.db"
    _db(live, 500)
    shutil.copyfile(live, restored)
    monkeypatch.setattr(rt, "_litestream_source_path", lambda _replica: str(live))
    assert rt._replica_matches_live("x", str(restored))
    with sqlite3.connect(live) as conn:
        conn.execute("UPDATE t SET x = 'neu' WHERE id = 400")
    conn.close()
    assert not rt._replica_matches_live("x", str(restored))
    live.unlink()
    assert not rt._replica_matches_live("x", str(restored))
    assert not (tmp_path / "restored.db.live").exists()


def test_litestream_message_is_found_on_both_channels():
    for out, err in (("database not found in config", ""), ("", "database not found in config")):
        done = subprocess.CompletedProcess([], 1, out, err)
        assert rt._litestream_output(done) == "database not found in config"


def test_only_database_without_tables_is_ignored(tmp_path):
    empty, filled, broken = (tmp_path / n for n in ("leer.db", "voll.db", "kaputt.db"))
    conn = sqlite3.connect(empty)
    conn.execute("PRAGMA user_version = 1")
    conn.close()
    _db(filled, 1)
    broken.write_bytes(b"kein sqlite" * 500)
    assert not rt._has_tables(str(empty))
    assert rt._has_tables(str(filled))
    assert rt._has_tables(str(broken))


def test_only_foreign_database_may_be_unreadable(tmp_path, monkeypatch):
    replica = tmp_path / "state.db"
    replica.mkdir()
    (replica / "1.ltx").write_bytes(b"x")
    monkeypatch.setattr(rt.os, "access", lambda *_a: False)
    assert rt._is_private_foreign_replica(str(replica))
    for other in ("/app/data/ops.db", "/opt/data/kanban.db"):
        monkeypatch.setattr(rt, "_litestream_source_path", lambda _replica, path=other: path)
        assert not rt._is_private_foreign_replica(str(replica))


def test_real_lag_stays_an_error(tmp_path, monkeypatch):
    live, replica = tmp_path / "live.db", tmp_path / "kopie.db"
    for path, age in ((live, 10), (replica, 5000)):
        path.write_bytes(b"x")
        os.utime(path, (time.time() - age, time.time() - age))
    monkeypatch.setattr(rt, "_litestream_source_path", lambda _replica: str(live))
    monkeypatch.setattr(rt.time, "sleep", lambda _s: None)
    monkeypatch.setattr(rt, "_replica_matches_live", lambda *_a: False)
    assert rt._confirmed_lag_s(str(replica), "x", 4990.0) > rt.LITESTREAM_MAX_AGE_S
    monkeypatch.setattr(rt, "_replica_matches_live", lambda *_a: True)
    assert rt._confirmed_lag_s(str(replica), "x", 4990.0) == 0.0


def test_checked_copies_are_removed_before_the_next_one(tmp_path):
    (tmp_path / "a.db").write_bytes(b"x")
    (tmp_path / "a.db-litestream").mkdir()
    rt._empty_sandbox(str(tmp_path))
    assert os.listdir(tmp_path) == []
