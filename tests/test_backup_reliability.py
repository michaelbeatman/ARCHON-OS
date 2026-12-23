"""Sicherung: keine Reste nach Abbruch, begrenzte Protokolle, versiegelte Zweitkopie."""
from __future__ import annotations

import datetime
import gzip
import json
import os
import sqlite3
import time
from pathlib import Path

import pytest

import backend.backup_crypto as crypto
import backend.db_backup_manager as dbm
import backend.trace_retention as retention
import scripts.backup_mirror as mirror


def _db(path: Path, rows: int = 50) -> None:
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)")
    conn.executemany("INSERT INTO t (v) VALUES (?)", [(f"wert-{i}",) for i in range(rows)])
    conn.commit()
    conn.close()


@pytest.fixture
def manager(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dbm.DBBackupManager:
    data = tmp_path / "data"
    data.mkdir()
    _db(data / "ops.db")
    secret = tmp_path / "compartment.key"
    secret.write_bytes(b"streng-geheimer-schluessel")
    monkeypatch.setenv("ARCHON_BACKUP_STAGING_DIR", str(tmp_path / "staging"))
    monkeypatch.setattr(dbm, "DB_TARGETS", [str(data / "ops.db")])
    monkeypatch.setattr(dbm, "_tenant_roots", lambda: [])
    monkeypatch.setattr(dbm, "_CLEANUP_ROOTS", (str(data),))
    monkeypatch.setattr(dbm, "SECRET_FILES", {"compartment_key": str(secret)})
    monkeypatch.setattr(dbm, "_tenant_secret_files", lambda: {})
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "ceo_inbox.json").write_text('{"postfach": 1}', encoding="utf-8")
    monkeypatch.setattr(dbm, "WORKSPACE_DIR", str(tmp_path))
    return dbm.DBBackupManager(backup_dir=str(tmp_path / "backups"))


def test_abgebrochener_lauf_wird_beim_naechsten_mal_aufgeraeumt(manager, tmp_path):
    staging, backups = tmp_path / "staging", Path(manager.backup_dir)
    staging.mkdir()
    for name in ("archon_bkp_abcd1234.db", "archon_bkp_abcd1234.db-wal"):
        (staging / name).write_bytes(b"rest")
    (backups / ".archon_part_x.tmp").write_bytes(b"rest")
    # Alte Reste im Sicherungsordner loescht nur der Betreiber selbst.
    (backups / "archon_bkp_alt00000.db").write_bytes(b"alt")

    assert manager.checkpoint_and_backup(keep_days=7)["status"] == "success"
    assert os.listdir(staging) == []
    names = os.listdir(backups)
    assert "archon_bkp_alt00000.db" in names
    assert not [n for n in names if n.startswith(".archon_part_")]


def test_zwischenkopie_entsteht_nicht_im_sicherungsordner(manager, monkeypatch):
    seen = []
    real = dbm._gzip_atomic
    monkeypatch.setattr(dbm, "_gzip_atomic", lambda src, dst: (seen.append(src), real(src, dst)))
    manager.checkpoint_and_backup(keep_days=7)
    snapshots = [s for s in seen if "archon_bkp_" in s]
    assert snapshots and not any(s.startswith(manager.backup_dir) for s in snapshots)


def test_nach_frischer_sicherung_ist_keine_weitere_faellig(manager):
    assert manager.seconds_until_due() == 0.0
    manager.checkpoint_and_backup(keep_days=7)
    assert 23.9 * 3600 < manager.seconds_until_due() <= 24 * 3600


def test_sicherungstakt_ist_einstellbar(manager, monkeypatch):
    import backend.autonomy_settings as settings

    manager.checkpoint_and_backup(keep_days=7)
    monkeypatch.setattr(settings, "get_module_config", lambda _: {"db_backup_min_interval_hours": 6})
    assert 5.9 * 3600 < manager.seconds_until_due() <= 6 * 3600


def test_fehlgeschlagener_lauf_gilt_nicht_als_sicherung(manager, monkeypatch):
    monkeypatch.setattr(dbm, "_gzip_atomic", lambda *_: (_ for _ in ()).throw(OSError("voll")))
    assert manager.checkpoint_and_backup(keep_days=7)["status"] == "error"
    assert manager.seconds_until_due() == 0.0


def test_rotation_behaelt_die_neuesten_staende(manager):
    old = time.time() - 40 * 86400
    for i in range(5):
        path = Path(manager.backup_dir) / f"ops.db_2026010{i + 1}_000000.db.gz"
        path.write_bytes(b"x")
        os.utime(path, (old + i, old + i))
    manager._rotate_backups(keep_days=7)
    assert sorted(os.listdir(manager.backup_dir)) == [
        f"ops.db_2026010{i}_000000.db.gz" for i in (3, 4, 5)
    ]


def test_klartext_kopien_laufen_nur_mit_verschluesseltem_ersatz_aus(manager):
    backups, now = Path(manager.backup_dir), time.time()
    for name, days in {
        "a_20260101_000000.secret.gz": 40, "a_20260102_000000.secret.gz": 1,
        "a_20260103_000000.secret.sealed": 0, "b_20260101_000000.secret.gz": 40,
    }.items():
        (backups / name).write_bytes(b"x")
        os.utime(backups / name, (now - days * 86400,) * 2)
    manager._rotate_backups(keep_days=7)
    # a: nur die alte Klartext-Kopie geht; b hat keinen verschluesselten Ersatz.
    assert sorted(os.listdir(backups)) == [
        "a_20260102_000000.secret.gz", "a_20260103_000000.secret.sealed", "b_20260101_000000.secret.gz",
    ]


def test_versiegeln_und_oeffnen(tmp_path):
    code, public = crypto.generate_recovery_code()
    for size in (0, 1, crypto._CHUNK, crypto._CHUNK + 1, 3 * crypto._CHUNK):
        src = tmp_path / "klar"
        src.write_bytes(os.urandom(size))
        crypto.seal_file(str(src), str(tmp_path / "zu"), public)
        crypto.unseal_file(str(tmp_path / "zu"), str(tmp_path / "auf"), code.lower().replace("-", " "))
        assert (tmp_path / "auf").read_bytes() == src.read_bytes()


def test_veraendert_gekuerzt_oder_falscher_code_wird_abgelehnt(tmp_path):
    code, public = crypto.generate_recovery_code()
    src, sealed, out = tmp_path / "klar", tmp_path / "zu", tmp_path / "auf"
    src.write_bytes(os.urandom(2 * crypto._CHUNK))
    crypto.seal_file(str(src), str(sealed), public)
    good = sealed.read_bytes()
    first_block_only = good[: 40 + crypto._CHUNK + 16]
    flipped = good[:100] + bytes([good[100] ^ 1]) + good[101:]
    for bad in (first_block_only, flipped, good[:-1]):
        sealed.write_bytes(bad)
        with pytest.raises(crypto.SealedFileError):
            crypto.unseal_file(str(sealed), str(out), code)
        assert not out.exists()
    sealed.write_bytes(good)
    with pytest.raises(crypto.SealedFileError):
        crypto.unseal_file(str(sealed), str(out), crypto.generate_recovery_code()[0])
    typo = ("A" if code[0] != "A" else "B") + code[1:]
    with pytest.raises(crypto.SealedFileError, match="Tippfehler"):
        crypto.unseal_file(str(sealed), str(out), typo)


def test_zweitkopie_enthaelt_keine_klartext_geheimnisse_und_laesst_sich_oeffnen(manager, tmp_path):
    target = tmp_path / "nas"
    target.mkdir()
    code = mirror.setup_key(manager.backup_dir)
    result = manager.checkpoint_and_backup(keep_days=7)
    assert result["status"] == "success"
    assert not [n for n in os.listdir(manager.backup_dir) if n.endswith(".secret.gz")]

    with pytest.raises(mirror.MirrorError):
        mirror.mirror(manager.backup_dir, str(target))  # nicht eingerichtet
    mirror.init_target(str(target))
    assert mirror.mirror(manager.backup_dir, str(target))["sets"] == 1
    assert mirror.mirror(manager.backup_dir, str(target))["sets"] == 0
    for path in target.rglob("*"):
        if path.is_file():
            raw = path.read_bytes()
            assert b"streng-geheim" not in raw and b"SQLite format" not in raw and raw[:2] != b"\x1f\x8b"

    out = tmp_path / "auf"
    restored = mirror.restore(str(target), "neueste", str(out), code)
    assert restored["databases"] == 1
    assert (out / "compartment_key.secret").read_bytes() == b"streng-geheimer-schluessel"
    assert json.loads((out / "ceo_inbox.json").read_text(encoding="utf-8")) == {"postfach": 1}
    conn = sqlite3.connect(out / "ops.db")
    assert conn.execute("SELECT COUNT(*) FROM t").fetchone()[0] == 50
    conn.close()


def test_ohne_schluessel_wird_nichts_kopiert(manager, tmp_path):
    target = tmp_path / "nas"
    target.mkdir()
    mirror.init_target(str(target))
    manager.checkpoint_and_backup(keep_days=7)
    with pytest.raises(crypto.BackupKeyMissing):
        mirror.mirror(manager.backup_dir, str(target))
    assert os.listdir(target) == [mirror.TARGET_MARKER]


def test_veraenderte_quelldatei_wird_nicht_kopiert(manager, tmp_path):
    target = tmp_path / "nas"
    target.mkdir()
    mirror.init_target(str(target))
    mirror.setup_key(manager.backup_dir)
    manager.checkpoint_and_backup(keep_days=7)
    victim = next(Path(manager.backup_dir).glob("*.db.gz"))
    victim.write_bytes(gzip.compress(b"anders"))
    with pytest.raises(mirror.MirrorError):
        mirror.mirror(manager.backup_dir, str(target))
    assert mirror._target_sets(str(target)) == []


def test_aufbewahrung_am_zweiten_ort():
    now = datetime.datetime(2026, 12, 31, 12)
    stamps = [
        (now - datetime.timedelta(hours=6 * i)).strftime("%Y%m%d_%H%M%S") for i in range(4 * 400)
    ]
    kept = set(stamps) - set(mirror.expired_sets(stamps, now))
    ages = [(now - datetime.datetime.strptime(s, "%Y%m%d_%H%M%S")).days for s in kept]
    assert sum(a < 7 for a in ages) == 28
    assert max(ages) <= 365
    assert 60 < len(kept) < 75
    # Wiederholtes Ausduennen entfernt nichts weiter.
    assert mirror.expired_sets(sorted(kept), now) == []


@pytest.fixture
def trace_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    from backend.otel_tracer import OpenTelemetryTracer

    path = tmp_path / "agentic_memory.db"
    OpenTelemetryTracer(db_path=str(path))
    cfg = {"trace_retention_enabled": True}
    monkeypatch.setattr(retention, "_config", lambda: cfg)
    return path


NOW = datetime.datetime(2026, 12, 23, 12, tzinfo=datetime.timezone.utc)


def _span(conn, key: str, days: float, **kw) -> None:
    start = (NOW - datetime.timedelta(days=days)).isoformat()
    row = {"name": "http.get./api/x", "span_type": "root", "status": "OK", "cost": 0.0, "tokens": 0, **kw}
    conn.execute(
        "INSERT INTO otel_traces (trace_id, name, status, total_tokens, total_cost_usd, start_time) "
        "VALUES (?,?,?,?,?,?)",
        (key, row["name"], row["status"], row["tokens"], row["cost"], start),
    )
    conn.execute(
        "INSERT INTO otel_spans (span_id, trace_id, span_type, name, status, total_tokens, cost_usd, start_time) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (key, key, row["span_type"], row["name"], row["status"], row["tokens"], row["cost"], start),
    )


def test_protokolle_werden_nach_art_und_alter_begrenzt(trace_db):
    conn = sqlite3.connect(trace_db)
    _span(conn, "neu", 6)
    _span(conn, "alt", 8)
    _span(conn, "puls-neu", 0.5, name="http.get./livez")
    _span(conn, "puls-alt", 2, name="http.get./livez")
    _span(conn, "fehler", 20, status="ERROR")
    _span(conn, "fehler-alt", 31, status="ERROR")
    _span(conn, "ki", 200, span_type="llm")
    _span(conn, "kosten", 200, cost=0.5)
    conn.commit()
    conn.close()

    retention.prune_traces(str(trace_db), now=NOW)
    conn = sqlite3.connect(trace_db)
    expected = {"neu", "puls-neu", "fehler", "ki", "kosten"}
    for table in ("otel_spans", "otel_traces"):
        assert {r[0] for r in conn.execute(f"SELECT trace_id FROM {table}")} == expected
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    conn.close()


def test_abgeschaltet_loescht_nichts(trace_db, monkeypatch):
    conn = sqlite3.connect(trace_db)
    _span(conn, "alt", 100)
    conn.commit()
    monkeypatch.setattr(retention, "_config", lambda: {"trace_retention_enabled": False})
    assert retention.prune_traces(str(trace_db), now=NOW)["status"] == "disabled"
    assert conn.execute("SELECT COUNT(*) FROM otel_spans").fetchone()[0] == 1
    conn.close()


def test_manifest_nennt_pruefsummen(manager):
    manager.checkpoint_and_backup(keep_days=7)
    manifest = json.loads(next(Path(manager.backup_dir).glob("set_*.json")).read_text(encoding="utf-8"))
    assert {f["name"].split("_2")[0] for f in manifest["files"]} == {"ops.db", "compartment_key", "ceo_inbox"}
    for entry in manifest["files"]:
        assert dbm._sha256(os.path.join(manager.backup_dir, entry["name"])) == entry["sha256"]


@pytest.mark.parametrize("with_key", [True, False])
def test_backup_archon_schickt_nur_versiegeltes_aufs_nas(tmp_path, monkeypatch, with_key):
    import backup_archon as ba

    keys, nas, local = tmp_path / "keys", tmp_path / "nas", tmp_path / "local"
    code = mirror.setup_key(str(keys)) if with_key else ""
    project = tmp_path / "project"
    (project / "profiles" / "a").mkdir(parents=True)
    (project / "profiles" / "a" / "profile.yaml").write_text("api_key: geheim", encoding="utf-8")
    _db(tmp_path / "ops.db")
    monkeypatch.setattr(ba, "PROJECT", str(project))
    monkeypatch.setattr(ba, "HOME", str(tmp_path))
    monkeypatch.setattr(ba, "DATABASES", [("ops.db", str(tmp_path / "ops.db"), True)])
    monkeypatch.setattr(ba, "SEAL_KEY_DIR", str(keys))
    monkeypatch.setattr(ba, "NAS_BACKUP_DIR", str(nas))
    monkeypatch.setattr(ba, "LOCAL_BACKUP_DIR", str(local))
    monkeypatch.setattr("sys.argv", ["backup_archon.py"])
    if not with_key:
        with pytest.raises(SystemExit):
            ba.main()
        assert not nas.exists()
        assert list(local.rglob("ops.db"))
        return
    ba.main()
    copies = [p for p in nas.rglob("*") if p.is_file()]
    assert {p.name for p in copies} == {"ops.db.sealed", "profile.yaml.sealed"}
    opened = tmp_path / "auf"
    crypto.unseal_file(str(next(nas.rglob("profile.yaml.sealed"))), str(opened), code)
    assert opened.read_text(encoding="utf-8") == "api_key: geheim"
