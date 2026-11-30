"""M6 — Resilienz/Recovery/Backup: echte Produktivpfade, rot -> gruen.

Deckt die 11 Funde aus audit_reports/domain_03/06/07/10 ab, deren erste
zitierte Datei im M6-Besitzlisteintrag steht. Keine Quelltext-Regex-Tests:
alle Checks rufen echte Produktivfunktionen mit injizierten Abhaengigkeiten.
"""
from __future__ import annotations

import asyncio
import gzip
import os
import sqlite3
import sys
import types

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)


# --- D03: Litestream-Check gegen die SSOT-Ziele -----------------------------

def test_litestream_check_reads_configured_replication_targets(tmp_path, monkeypatch):
    import scripts.litestream_manager as lm

    db = tmp_path / "ops.db"
    conn = sqlite3.connect(str(db))
    conn.execute("CREATE TABLE tasks (id INTEGER)")
    conn.commit()
    conn.close()
    cfg = tmp_path / "litestream.yml"
    cfg.write_text(
        "dbs:\n  - path: %s\n    replicas:\n      - type: file\n        path: %s/replica\n"
        % (db, tmp_path),
        encoding="utf-8",
    )

    # DELETE ist kein Replikationsziel: der --check muss rot werden.
    conn = sqlite3.connect(str(db))
    conn.execute("PRAGMA journal_mode=DELETE")
    conn.close()
    assert lm.check_wal_status(config_path=str(cfg)) is False

    conn = sqlite3.connect(str(db))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.close()
    assert lm.check_wal_status(config_path=str(cfg)) is True


# --- D03: zweiter Vault-DB-Resolver mit Workspace-Fallback ------------------

def test_offline_vault_uses_app_data_dir_only(monkeypatch, tmp_path):
    import backend.db_paths as db_paths
    import backend.offline_memory_vault as vault
    import backend.tenant_db_registry as registry

    app_data = str(tmp_path / "appdata")
    monkeypatch.setattr(db_paths, "APP_DATA_DIR", app_data)
    calls = []

    def resolver(name, tenant_id, base_dir=None):
        calls.append((name, tenant_id, base_dir))
        assert base_dir == app_data
        return os.path.join(base_dir, "tenants", tenant_id, name)

    monkeypatch.setattr(registry, "resolve_tenant_db_path", resolver)
    db_path, key_path = vault._tenant_vault_paths("tenant-x")
    assert calls == [("compartment_vault.db", "tenant-x", app_data)]
    assert db_path == os.path.join(app_data, "tenants", "tenant-x", "compartment_vault.db")
    assert os.path.dirname(key_path) == os.path.dirname(db_path)


# --- D03: Secret-Restore ohne fsync vor os.replace --------------------------

def test_secret_restore_fsyncs_temp_before_replace(tmp_path, monkeypatch):
    from backend import db_backup_manager as dbm

    target = tmp_path / "compartment.key"
    target.write_bytes(b"OLD-KEY")
    archive_dir = tmp_path / "archives"
    archive_dir.mkdir()
    archive = archive_dir / "compartment_key_20260101_120000.secret.gz"
    with gzip.open(str(archive), "wb") as fh:
        fh.write(b"NEW-KEY")

    manager = object.__new__(dbm.DBBackupManager)
    manager.backup_dir = str(archive_dir)
    monkeypatch.setattr(dbm, "SECRET_FILES", {"compartment_key": str(target)})
    monkeypatch.setattr(dbm, "_tenant_secret_files", lambda: {})
    monkeypatch.setattr(dbm, "_within", lambda path, root: True)
    monkeypatch.setattr(dbm, "_audit_backup_restore", lambda *a, **k: {})

    def failing_fsync(fd):
        raise OSError("simulierter fsync-Fehler")

    monkeypatch.setattr(dbm.os, "fsync", failing_fsync)
    with pytest.raises(OSError):
        manager.restore_secret_files(archive.name, dry_run=False, confirm=True)
    assert target.read_bytes() == b"OLD-KEY", "alte Key-Datei muss unveraendert bleiben"


# --- D06: unvalidierte Readiness-Probe-URLs ---------------------------------

def test_readiness_probe_blocks_unsafe_urls(monkeypatch):
    from archon.services import health_probes as hp

    class _Resp:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return b'{"data": [{"id": "m1"}]}'

    network_calls = []
    monkeypatch.setattr(hp.urllib.request, "urlopen", lambda url, **kw: network_calls.append(url) or _Resp())

    for bad in (
        "file:///etc/passwd",
        "http://169.254.169.254/latest/meta-data/",
        "http://user:pass@omniroute:20128/v1/models",
        "http://127.0.0.1:20128/v1/models\nX-Evil: 1",
    ):
        problem = hp._probe_external_dependency("bad", bad)
        assert "probe_blocked" in problem, (bad, problem)
    assert network_calls == [], "blockierte Ziele duerfen keinen HTTP-Call ausloesen"


# --- D07: Lifespan quittiert Shutdown-Fehler als ok --------------------------

def test_shutdown_hook_audit_status_detects_error_without_coordinator_keys():
    from archon.services.lifecycle import _shutdown_hook_audit_status

    for status in ("error", "cancelled", "incomplete"):
        assert _shutdown_hook_audit_status({"status": status, "error": "boom"}) == "error"
    assert _shutdown_hook_audit_status({"status": "shutdown_ready", "wal_flush": {"status": "success"},
                                        "checkpoints_created": [], "draining": {}}) == "ok"


# --- D07: Autoheal verschweigt Docker-Inspect-Fehler -------------------------

def test_autoheal_inspect_failure_becomes_critical(monkeypatch):
    import scripts.archon_autoheal as ah

    def boom(*a, **k):
        raise OSError("inspect unavailable")

    monkeypatch.setattr(ah, "docker_request", boom)
    state = ah.container_state()
    assert state.get("status") == "unknown"
    assert state.get("error")

    monkeypatch.setattr(ah, "container_state", lambda: dict(state))
    monkeypatch.setattr(ah, "probe", lambda: {"ok": False, "detail": "down"})
    monkeypatch.setattr(ah, "FAILURES", 1)
    monkeypatch.setattr(ah, "COOLDOWN", 0.0)
    monkeypatch.setattr(ah, "INTERVAL", 0.0)
    alerts = []
    monkeypatch.setattr(ah, "_report_critical", lambda name, msg, **k: alerts.append(name))

    class StopLoop(Exception):
        pass

    sleeps = []

    def fake_sleep(seconds):
        sleeps.append(seconds)
        if len(sleeps) >= 2:
            raise StopLoop()

    monkeypatch.setattr(ah.time, "sleep", fake_sleep)
    with pytest.raises(StopLoop):
        ah.main()
    assert "autoheal_inspect_failed" in alerts


# --- D07: Checkpoint-DB-Statusfehler nur stderr ------------------------------

def test_checkpoint_db_status_failure_is_audited(tmp_path, monkeypatch):
    from backend import graceful_shutdown_coordinator as coord

    db = tmp_path / "kanban.db"
    conn = sqlite3.connect(str(db))
    conn.execute("CREATE TABLE tasks (id TEXT, status TEXT)")
    conn.execute("INSERT INTO tasks VALUES ('t1', 'in_progress')")
    conn.commit()
    conn.close()

    audits = []
    escalations = []
    monkeypatch.setattr(coord, "_audit_recovery", lambda action, payload: audits.append((action, payload)))
    monkeypatch.setattr(coord, "_hitl_escalate", lambda title, detail: escalations.append(title))

    def broken_connect(*a, **k):
        raise sqlite3.OperationalError("simulated DB lock")

    monkeypatch.setattr(coord.sqlite3, "connect", broken_connect)
    coordinator = coord.GracefulShutdownCoordinator()
    ok = coordinator._update_task_db_status("t1", "checkpointed", db_path=str(db))
    assert ok is False
    assert any(action == "checkpoint_db_status_failed" for action, _ in audits)
    assert "t1" in coordinator.failed_checkpoints
    assert escalations


# --- D07: Task-Self-Healer verschluckt Blockierfehler -----------------------

def test_self_heal_block_failure_escalates(tmp_path, monkeypatch):
    import core_dispatcher
    import backend.autonomy_settings as settings
    import backend.audit_log as audit_log
    import backend.metrics_collector as metrics
    from backend import task_self_healer as tsh

    async def failed_dispatch(**kwargs):
        return {"status": "error", "content": ""}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", failed_dispatch)
    monkeypatch.setattr(settings, "get_module_config", lambda name: {"enabled": True, "max_attempts": 1})
    monkeypatch.setattr(tsh, "_log_healing_sync", lambda *a, **k: None)
    alerts, audits = [], []
    monkeypatch.setattr(metrics, "report_external_alert", lambda *a, **k: alerts.append(a))
    monkeypatch.setattr(audit_log, "_require_audit_event", lambda **kw: audits.append(kw) or {})

    bridge_module = types.ModuleType("local_memory_bridge")

    class FailingBridge:
        def sync_task(self, **kwargs):
            raise RuntimeError("board unavailable")

    bridge_module.LocalMemoryBridge = FailingBridge
    monkeypatch.setitem(sys.modules, "local_memory_bridge", bridge_module)

    healer = object.__new__(tsh.TaskSelfHealer)
    healer.db_path = str(tmp_path / "healing.db")
    result = asyncio.run(healer.attempt_self_healing(
        task_id="T-1", task_title="Test", failed_code="broken", error_output="boom", attempt=1, max_attempts=1
    ))
    assert result["blocked_persisted"] is False
    assert any(a[0] == "self_heal_block_failed" for a in alerts)
    assert any(a.get("action") == "self_heal_block_failed" for a in audits)


# --- D10: Chaos-SLA gegen toten /livez-Endpunkt -----------------------------

def test_chaos_restart_target_uses_real_health_endpoint(monkeypatch):
    import scripts.chaos_tester as chaos

    monkeypatch.setattr(chaos, "deployed_services", lambda: ["hermes", "n8n"])
    monkeypatch.delenv("CHAOS_HERMES_LIVEZ_URL", raising=False)
    target, reason = chaos.resolve_restart_target()
    assert target == "n8n", (target, reason)
    assert chaos.livez_url_for_container("n8n") == "http://n8n:5678/healthz"
    assert chaos.livez_url_for_container("hermes") == ""


def test_chaos_restart_requires_livez_baseline(monkeypatch):
    import scripts.chaos_tester as chaos
    import utils.docker_client as docker_client

    class ShouldNotBeCalled:
        def __init__(self, *a, **k):
            raise AssertionError("Restart darf ohne Baseline nicht ausgeloest werden")

    monkeypatch.setattr(docker_client, "DockerAdminClient", ShouldNotBeCalled)
    monkeypatch.setattr(chaos, "livez_ok", lambda url: False)
    tester = chaos.ArchonChaosTester(dry_run=False)
    result = tester.test_simulated_container_restart(
        "n8n", probe_url="http://n8n:5678/healthz"
    )
    assert result["status"] == "failed"
    assert result["reason"] == "target_livez_unreachable"


# --- D10: Cron-Alarm im falschen Schema mit || true -------------------------

def test_ansible_cron_alerts_use_alertmanager_v2_and_fail_closed():
    import yaml

    with open(os.path.join(ROOT, "ansible", "roles", "archon_node", "tasks", "main.yml"),
              "r", encoding="utf-8") as fh:
        tasks = yaml.safe_load(fh)
    wanted = {
        "archon-litestream-restore-test": "ArchonRestoreTestFailed",
        "archon-chaos-resilience-test": "ArchonChaosTestFailed",
    }
    jobs = {
        t["cron"]["name"]: t["cron"].get("job", "")
        for t in tasks if isinstance(t, dict) and isinstance(t.get("cron"), dict)
    }
    for cron_name, alertname in wanted.items():
        job = str(jobs.get(cron_name, ""))
        assert '"alerts":[' in job, cron_name
        assert '"alertname":"%s"' % alertname in job, cron_name
        assert '"severity":"critical"' in job, cron_name
        assert '"startsAt"' in job, cron_name
        assert "|| true" not in job, cron_name
        assert 'exit "$_rc"' in job, cron_name


# --- D10: Restore-Gate ignoriert uebersprungene Pflichtquellen ---------------

def _verified_restore_entry():
    return {
        "database": "LITESTREAM_RESTORE:ops.db",
        "status": "PASSED",
        "restore_returncode": 0,
        "source_exists": True,
        "integrity_check": "ok",
        "foreign_key_check": "OK",
    }


def test_restore_gate_rejects_skipped_required_sources():
    import scripts.automated_restore_test as art

    results = {
        "litestream_preflight": {"ready": True},
        "databases_failed": 0,
        "databases_skipped": 1,
        "details": [_verified_restore_entry()],
    }
    out = art.finalize_restore_gate(results)
    assert out["overall_status"] == "FAILED"
    verdict = [d for d in out["details"] if d["database"] == "RESTORE_GATE_VERDICT"][0]
    assert "bersprungene Pflichtquellen" in str(verdict["error"])

    ok = {
        "litestream_preflight": {"ready": True},
        "databases_failed": 0,
        "databases_skipped": 0,
        "details": [_verified_restore_entry()],
    }
    assert art.finalize_restore_gate(ok)["overall_status"] == "PASSED"


def test_pocketbase_restore_source_is_required(monkeypatch):
    import scripts.automated_restore_test as art

    monkeypatch.setattr(art, "_tenant_dbs_present", lambda: [])
    monkeypatch.setattr(art, "resolve_db_path", lambda name: os.path.join("/nonexistent", name))
    tester = art.AutomatedRestoreTester()
    # GRENZE (2026-11-30): PocketBase (LinkedIn-CRM) ist kein Archon-Restore-Ziel
    # mehr. PocketBase verwahrt/restauriert seine Daten selbst.
    pb = [d for d in tester.dbs_to_test if str(d["name"]).startswith("pb_")]
    assert pb == [], f"PocketBase ist noch Restore-Ziel: {pb}"
