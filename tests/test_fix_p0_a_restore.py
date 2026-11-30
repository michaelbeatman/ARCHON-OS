"""P0 BLOCKER B4 (Fix-A): Restore-Gate nur mit verifiziertem Replikat-Artefakt.

Die Tests rufen die echten Produktivfunktionen aus
``scripts.automated_restore_test`` auf (kein reiner Quelltext-Check). Host-DBs,
Historie und Benachrichtigungen werden via monkeypatch isoliert.
"""

import os
import shutil
import sqlite3
import subprocess
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import scripts.automated_restore_test as restore_mod  # noqa: E402


def _make_sqlite(path: Path) -> None:
    conn = sqlite3.connect(str(path))
    try:
        conn.execute("CREATE TABLE ops_events (id INTEGER PRIMARY KEY, payload TEXT)")
        conn.execute("INSERT INTO ops_events (payload) VALUES ('restore-evidence')")
        conn.commit()
    finally:
        conn.close()


@pytest.fixture
def gate_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dict:
    """Minimaler, echter Restore-Gate: Replikatdatei + Binary + Config."""
    replica_dir = tmp_path / "replicas"
    replica_dir.mkdir()
    _make_sqlite(replica_dir / "ops.db")

    cfg = tmp_path / "litestream.yml"
    cfg.write_text("dbs: []\n", encoding="utf-8")
    binary = tmp_path / "litestream"
    binary.write_text("test stub\n", encoding="utf-8")
    binary.chmod(0o755)

    monkeypatch.setattr(restore_mod, "LITESTREAM_REPLICA_DIR", str(replica_dir))
    monkeypatch.setattr(restore_mod, "LITESTREAM_CONFIG", str(cfg))
    monkeypatch.setattr(restore_mod, "LITESTREAM_BIN", str(binary))
    monkeypatch.setattr(restore_mod, "HISTORY_FILE", str(tmp_path / "history.json"))
    monkeypatch.setattr(restore_mod, "BACKUP_DIR", str(tmp_path / "no-backups"))
    monkeypatch.setattr(restore_mod, "_tenant_dbs_present", lambda: [])

    def _fake_run(cmd, **_kwargs):
        out_path = cmd[cmd.index("-o") + 1]
        shutil.copyfile(replica_dir / "ops.db", out_path)
        return subprocess.CompletedProcess(list(cmd), 0, "", "")

    monkeypatch.setattr(
        restore_mod, "subprocess", types.SimpleNamespace(run=_fake_run)
    )
    return {"tmp": tmp_path, "replica_dir": replica_dir, "binary": binary}


def _run_gate():
    tester = restore_mod.AutomatedRestoreTester()
    tester.dbs_to_test = []  # Host-DBs sind nicht Teil dieses BLOCKER-Tests
    return tester.run_restore_test(notify=False)


def test_preflight_requires_binary_replica_and_config(gate_env, monkeypatch):
    ok = restore_mod.preflight_restore_environment()
    assert ok["ready"] is True
    assert ok["binary_available"] is True
    assert ok["config_available"] is True
    assert ok["replica_dir_available"] is True

    missing = gate_env["tmp"] / "does-not-exist"
    monkeypatch.setattr(restore_mod, "LITESTREAM_BIN", str(missing))
    bad = restore_mod.preflight_restore_environment()
    assert bad["ready"] is False
    assert bad["binary_available"] is False


def test_run_gate_passes_with_verified_litestream_artifact(gate_env):
    report = _run_gate()
    assert report["overall_status"] == "PASSED"
    assert report["litestream_preflight"]["ready"] is True
    assert report["litestream_replicas_found"] == 1
    assert report["litestream_restores_verified"] >= 1
    assert any(
        d["database"].startswith("LITESTREAM_RESTORE:ops.db")
        and d["status"] == "PASSED"
        and d["restore_returncode"] == 0
        and str(d["integrity_check"]).lower() == "ok"
        for d in report["details"]
    )


def test_run_gate_fails_when_binary_missing(gate_env, monkeypatch):
    monkeypatch.setattr(
        restore_mod, "LITESTREAM_BIN", str(gate_env["tmp"] / "no-such-binary")
    )
    report = _run_gate()
    assert report["overall_status"] == "FAILED"
    preflight = next(
        d for d in report["details"] if d["database"] == "LITESTREAM_PREFLIGHT"
    )
    assert preflight["status"] == "FAILED"
    assert "binary" in str(preflight["error"]).lower()
    assert report["litestream_restores_verified"] == 0


def test_run_gate_fails_with_empty_replica_volume(gate_env):
    for artifact in gate_env["replica_dir"].iterdir():
        artifact.unlink()
    report = _run_gate()
    assert report["overall_status"] == "FAILED"
    assert report["litestream_restores_verified"] == 0
    assert any(
        d["database"] == "RESTORE_GATE_VERDICT" and d["status"] == "FAILED"
        for d in report["details"]
    )


def test_finalize_gate_never_defaults_to_success():
    empty = {
        "details": [],
        "databases_failed": 0,
        "databases_skipped": 0,
        "overall_status": "PASSED",
    }
    assert restore_mod.finalize_restore_gate(empty)["overall_status"] == "FAILED"

    good_artifact = {
        "database": "LITESTREAM_RESTORE:ops.db",
        "status": "PASSED",
        "restore_returncode": 0,
        "source_exists": True,
        "integrity_check": "ok",
        "foreign_key_check": "OK",
    }
    good = {
        "details": [good_artifact],
        "databases_failed": 0,
        "overall_status": "PASSED",
        "litestream_preflight": {"ready": True},
    }
    assert restore_mod.finalize_restore_gate(good)["overall_status"] == "PASSED"

    for broken in (
        dict(good_artifact, restore_returncode=1),
        dict(good_artifact, integrity_check="FAILED"),
        dict(good_artifact, source_exists=False),
        dict(good_artifact, status="SKIPPED"),
    ):
        tampered = dict(good, details=[broken])
        assert restore_mod.finalize_restore_gate(tampered)["overall_status"] == "FAILED"


def test_deployment_wiring_mounts_ro_binary_and_cron_env():
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    app = compose.split("\n  archon-os:\n", 1)[1].split("\n  omniroute:\n", 1)[0]
    assert any(
        ":ro" in line and "/opt/litestream_replicas" in line
        for line in app.splitlines()
    )
    assert "ARCHON_LITESTREAM_REPLICA_DIR=/opt/litestream_replicas" in app
    assert "ARCHON_LITESTREAM_BIN=" in app

    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert "litestream" in dockerfile
    assert "a9584520f49ef3cfec3cb79fa8144ec5abc88e966b143e24e3a3dc87afdc9881" in dockerfile
    assert "6c60eea90c8ff1dfc526780951a6470d6754fa1ba040f8ed29b40d21048887c9" in dockerfile

    cron = (ROOT / "ansible/roles/archon_node/tasks/main.yml").read_text(encoding="utf-8")
    restore_job = cron.split("archon-litestream-restore-test", 1)[1]
    restore_job = restore_job.split("- name:", 1)[0]
    assert "-e ARCHON_LITESTREAM_REPLICA_DIR=/opt/litestream_replicas" in restore_job
    assert "archon-os python scripts/automated_restore_test.py" in restore_job
