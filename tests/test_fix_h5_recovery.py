"""H5 (HIGH-Welle): Shutdown-Wahrheit, Autoheal-Alarm, Watcher-Recovery,
SLA-Ziel, Dead-Man-Status und CRITICAL-Telegram.

Rot zuerst: alle Tests rufen die ECHTEN Produktivfunktionen auf und patchen
nur deren Abhängigkeiten (DB/HTTP/Clock/Alert). Kein Quelltext-Test.
"""
from __future__ import annotations

import asyncio
import sqlite3
import time
from types import SimpleNamespace

import pytest

import backend.fleet_self_healing as fleet
import backend.graceful_shutdown_coordinator as gsc
import backend.metrics_collector as metrics
import scripts.archon_autoheal as autoheal
import scripts.chaos_tester as chaos
import telegram_notify
from archon.core.delegation_lifecycle import resume_pending_delegation_watchers
from backend.notification_hub import NotificationHub


# ---------------------------------------------------------------------------
# N07-F03: shutdown_ready darf nicht bei Checkpoint-/WAL-Fehler kommen
# ---------------------------------------------------------------------------

def _shutdown_coordinator(monkeypatch, flush):
    coord = gsc.GracefulShutdownCoordinator()
    audits = []
    monkeypatch.setattr(coord, "checkpoint_remaining_tasks", lambda: [])
    monkeypatch.setattr(coord, "flush_all_databases", lambda: flush)
    monkeypatch.setattr(
        gsc, "_audit_recovery",
        lambda action, payload: audits.append((action, dict(payload))),
    )
    return coord, audits


def test_n07f03_wal_fehler_ergibt_error_und_audit(monkeypatch):
    coord, audits = _shutdown_coordinator(monkeypatch, {
        "status": "error", "flushed_databases": [], "errors": ["WAL-Fehler"],
    })
    result = asyncio.run(coord.execute_graceful_shutdown(reason="test"))
    assert result["status"] == "error"
    assert any(action == "shutdown_incomplete" for action, _ in audits), audits


def test_n07f03_sync_wal_fehler_ergibt_error(monkeypatch):
    coord, audits = _shutdown_coordinator(monkeypatch, {
        "status": "error", "flushed_databases": [], "errors": ["WAL-Fehler"],
    })
    result = coord.execute_graceful_shutdown_sync(reason="test")
    assert result["status"] == "error"
    assert any(action == "shutdown_incomplete" for action, _ in audits), audits


def test_n07f03_checkpoint_timeout_ergibt_error(monkeypatch):
    coord = gsc.GracefulShutdownCoordinator()
    audits = []
    monkeypatch.setattr(gsc, "_SHUTDOWN_PHASE_TIMEOUT_SECONDS", 0.001)
    monkeypatch.setattr(coord, "checkpoint_remaining_tasks", lambda: time.sleep(0.2) or [])
    monkeypatch.setattr(coord, "flush_all_databases", lambda: {
        "status": "success", "flushed_databases": ["kanban.db"], "errors": [],
    })
    monkeypatch.setattr(
        gsc, "_audit_recovery",
        lambda action, payload: audits.append((action, dict(payload))),
    )
    result = asyncio.run(coord.execute_graceful_shutdown(reason="test"))
    assert result["status"] == "error"
    assert any(action == "shutdown_incomplete" for action, _ in audits), audits


def test_n07f03_erfolg_bleibt_shutdown_ready(monkeypatch):
    coord, audits = _shutdown_coordinator(monkeypatch, {
        "status": "success", "flushed_databases": ["kanban.db"], "errors": [],
    })
    result = asyncio.run(coord.execute_graceful_shutdown(reason="test"))
    assert result["status"] == "shutdown_ready"
    assert audits == []


# ---------------------------------------------------------------------------
# N07-F04: fehlgeschlagener Restart muss alarmieren und starten
# ---------------------------------------------------------------------------

class _StopLoop(Exception):
    pass


class _Clock:
    """Ersetzt autoheal.time komplett — kein Eingriff in globale time.sleep()."""

    def __init__(self, stop_after: int):
        self.calls = []
        self.stop_after = stop_after

    def time(self) -> float:
        return time.time()

    def sleep(self, seconds: float) -> None:
        self.calls.append(seconds)
        if len(self.calls) >= self.stop_after:
            raise _StopLoop()


def test_n07f04_startfehler_alarmiert_und_rettet_container(monkeypatch):
    alerts = []
    starts = []
    monkeypatch.setattr(autoheal, "time", _Clock(stop_after=3))
    monkeypatch.setattr(autoheal, "FAILURES", 2)
    monkeypatch.setattr(
        autoheal, "probe",
        lambda: {"ok": False, "watchdog_stale": False, "detail": "HTTP 503"},
    )
    monkeypatch.setattr(
        autoheal, "container_state", lambda: {"status": "running", "health": "healthy"},
    )
    monkeypatch.setattr(autoheal, "_do_restart", lambda: False)

    def _request(method, path, payload=None):
        if method == "POST" and path.endswith("/start"):
            starts.append(path)
            if len(starts) == 1:
                raise OSError("erster Start noch blockiert")
        return {}

    monkeypatch.setattr(autoheal, "docker_request", _request)
    monkeypatch.setattr(
        metrics, "report_external_alert",
        lambda *a, **k: alerts.append((a, k)),
    )

    with pytest.raises(_StopLoop):
        autoheal.main()

    assert any(a and a[0] == "autoheal_restart_failed" for a, _ in alerts), alerts
    assert len(starts) >= 2, starts


# ---------------------------------------------------------------------------
# N07-F05: Watcher-Recovery darf nicht im DEBUG versanden
# ---------------------------------------------------------------------------

def test_n07f05_watcher_recovery_fehler_wird_eskaliert(monkeypatch):
    import archon.core.delegation as delegation
    import backend.audit_log as audit_log

    audits, alerts, errors = [], [], []
    monkeypatch.setattr(
        audit_log, "_require_audit_event",
        lambda **kw: audits.append(dict(kw)) or {},
    )
    monkeypatch.setattr(
        metrics, "report_external_alert",
        lambda *a, **k: alerts.append((a, k)),
    )
    monkeypatch.setattr(delegation.logger, "error", lambda *a, **k: errors.append((a, k)))

    def _boom(*args, **kwargs):
        raise sqlite3.OperationalError("simulated kanban failure")

    monkeypatch.setattr("backend.operations_api._get_kanban_connection", _boom)
    result = asyncio.run(resume_pending_delegation_watchers())

    assert isinstance(result, dict), result
    assert result["restarted"] == 0
    assert result.get("error")
    assert any(
        a.get("action") == "delegation_watcher_recovery_failed"
        for a in audits
    ), audits
    assert any(
        a and a[0] == "delegation_watcher_recovery_failed"
        for a, _ in alerts
    ), alerts
    assert errors


# ---------------------------------------------------------------------------
# N10-F02: SLA-Ziel muss im Deploy existieren
# ---------------------------------------------------------------------------

def _patch_chaos_tests(monkeypatch, seen):
    def _restart(self, name, **kwargs):
        seen.append(name)
        return {"status": "passed", "container": name, "recovery_time_sec": 0.5}

    monkeypatch.setattr(chaos.ArchonChaosTester, "test_simulated_container_restart", _restart)
    monkeypatch.setattr(
        chaos.ArchonChaosTester, "test_database_concurrency",
        lambda self, **kw: {"status": "passed"},
    )
    monkeypatch.setattr(
        chaos.ArchonChaosTester, "test_container_discovery_and_health",
        lambda self: {"status": "passed"},
    )
    monkeypatch.setattr(
        chaos.ArchonChaosTester, "test_watchdog_supervisor_responsiveness",
        lambda self: {"status": "passed"},
    )


def test_n10f02_restart_ziel_kommt_aus_deploy(monkeypatch, tmp_path):
    monkeypatch.setattr(chaos, "RESULTS_FILE", str(tmp_path / "chaos.json"))
    seen = []
    _patch_chaos_tests(monkeypatch, seen)
    monkeypatch.setattr(
        chaos.subprocess, "run",
        lambda *a, **k: SimpleNamespace(
            returncode=0, stdout="archon-os\nhermes\nanything-llm\n", stderr="",
        ),
    )
    result = chaos.ArchonChaosTester(dry_run=True).run_all()
    # scripts/chaos_tester.py:53,72-84 — resolve_restart_target() waehlt die
    # erste deployte Kandidatin MIT echtem Health-Endpoint aus
    # ("n8n", "anything-llm", "hermes"). hermes hat bewusst KEINE Default-URL.
    assert seen == ["anything-llm"], seen
    assert result["details"]["container_restart"]["status"] == "passed"


def test_n10f02_nicht_deploytes_ziel_ist_failed(monkeypatch, tmp_path):
    monkeypatch.setattr(chaos, "RESULTS_FILE", str(tmp_path / "chaos.json"))
    seen = []
    _patch_chaos_tests(monkeypatch, seen)
    monkeypatch.setattr(
        chaos.subprocess, "run",
        lambda *a, **k: SimpleNamespace(
            returncode=0, stdout="archon-os\n", stderr="",
        ),
    )
    result = chaos.ArchonChaosTester(dry_run=True).run_all()
    assert seen == []
    assert result["details"]["container_restart"]["status"] == "failed"
    assert result["details"]["container_restart"]["reason"] == "target_not_deployed"


# ---------------------------------------------------------------------------
# N10-F03: Dead-Man-Status darf nach Webhook-Fehler nicht klebrig sein
# ---------------------------------------------------------------------------

def _webhook_boom(*args, **kwargs):
    raise OSError("simulated webhook outage")


def test_n10f03_webhook_fehler_loescht_timestamp(monkeypatch):
    monkeypatch.setenv("ARCHON_HEARTBEAT_WEBHOOK_URL", "http://example.invalid/heartbeat")
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_LAST_TS", time.time())
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_FAILURES", 0)
    monkeypatch.setattr("utils.safe_http.webhook_signature_headers", lambda body: {})
    monkeypatch.setattr("utils.safe_http.safe_http_request", _webhook_boom)
    assert fleet._post_heartbeat_webhook("ok", force=True) is False
    assert fleet._HEARTBEAT_WEBHOOK_LAST_TS == 0.0


def test_n10f03_check_fleet_degraded_bei_webhook_fehler(monkeypatch):
    monkeypatch.setenv("ARCHON_HEARTBEAT_WEBHOOK_URL", "http://example.invalid/heartbeat")
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_LAST_TS", 0.0)
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_FAILURES", 0)
    monkeypatch.setattr(fleet, "_list_containers", lambda: {"n8n": "Up 2 minutes"})
    monkeypatch.setattr(
        fleet, "_check_main_process_heartbeat",
        lambda: {"status": "ok", "webhook_sent": False},
    )
    monkeypatch.setattr("utils.safe_http.webhook_signature_headers", lambda body: {})
    monkeypatch.setattr("utils.safe_http.safe_http_request", _webhook_boom)
    alerts = []
    monkeypatch.setattr(
        metrics, "report_external_alert",
        lambda *a, **k: alerts.append((a, k)),
    )
    result = fleet.check_fleet_and_heal.__wrapped__(["n8n"])
    assert result["status"] == "degraded"
    assert result["dead_man_switch_configured"] is False
    assert sum(1 for a, _ in alerts if a and a[0] == "heartbeat_webhook_unreachable") == 1


def test_n10f03_erreichbarer_webhook_bleibt_ok(monkeypatch):
    monkeypatch.setenv("ARCHON_HEARTBEAT_WEBHOOK_URL", "http://example.invalid/heartbeat")
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_LAST_TS", 0.0)
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_FAILURES", 0)
    monkeypatch.setattr(fleet, "_list_containers", lambda: {"n8n": "Up 2 minutes"})
    monkeypatch.setattr(
        fleet, "_check_main_process_heartbeat",
        lambda: {"status": "ok", "webhook_sent": False},
    )
    monkeypatch.setattr("utils.safe_http.webhook_signature_headers", lambda body: {})
    # fleet_self_healing.py:151-157 erwartet das 3-Tupel
    # (status_code, headers, ack_body); das alte 1-Tupel war ein Testartefakt.
    monkeypatch.setattr(
        "utils.safe_http.safe_http_request",
        lambda *a, **k: (200, {}, b'{"status":"ok"}'),
    )
    alerts = []
    monkeypatch.setattr(
        metrics, "report_external_alert",
        lambda *a, **k: alerts.append((a, k)),
    )
    result = fleet.check_fleet_and_heal.__wrapped__(["n8n"])
    assert result["status"] == "ok"
    assert result["dead_man_switch_configured"] is True
    assert not any(
        a and a[0] == "heartbeat_webhook_unreachable" and k.get("active", True)
        for a, k in alerts
    )


# ---------------------------------------------------------------------------
# N10-F04: CRITICAL muss Telegram auch in Ruhezeiten durchbrechen
# ---------------------------------------------------------------------------

POLICY = {
    "enabled": True,
    "quiet_hours_enabled": True,
    "quiet_hours_start": "22:00",
    "quiet_hours_end": "07:00",
    "allow_critical_during_quiet_hours": True,
    "telegram_enabled": True,
    "telegram_min_severity": "WARNING",
}


def _hub(monkeypatch, tmp_path, sender):
    import backend.notification_hub as nh

    # notification_hub.py:31-55 — der Zustellnachweis kommt NUR aus einem
    # signierten Kettenerfolg (delivery_state + canonical_chain + telegram_ack).
    # Eine blosse Persistenzquittung ('delivered') zaehlt nicht als Beweis.
    monkeypatch.setattr(nh, "_submit_ceo_briefing", lambda *a, **k: {
        "submitted": True,
        "result": {
            "delivery_state": "delivered",
            "canonical_chain": [
                "default", "telegram_bot", "executive_decision_architect", "teams"
            ],
            "telegram_ack": {"message_id": "tg-ack-n10f04"},
        },
    })
    monkeypatch.setattr(telegram_notify, "send_telegram_message", sender)
    hub = NotificationHub(db_path=str(tmp_path / "notifications.db"))
    monkeypatch.setattr(hub, "_get_policy", lambda: dict(POLICY))
    monkeypatch.setattr(hub, "is_in_quiet_hours", lambda *a, **k: True)
    return hub


def test_n10f04_critical_via_ceo_chain(monkeypatch, tmp_path):
    """Soll: CRITICAL durchbruicht die Ruhezeit ueber die kanonische Kette."""
    sent = []
    hub = _hub(monkeypatch, tmp_path, lambda text, *a, **k: sent.append(text))
    result = hub.dispatch_notification(
        title="ALARM", message="Restore fehlgeschlagen",
        severity="CRITICAL", category="fleet_health",
    )
    assert result["status"] == "success"
    assert "ceo_inbox" in result["channels"]
    # notification_hub.py:244-264 — der Kanal 'telegram' bedeutet hier den
    # signierten Ketten-Ack, NICHT einen Direktversand aus diesem Modul.
    assert "telegram" in result["channels"]
    assert sent == [], "kein direkter Telegram-Versand aus dem NotificationHub"
    assert result["telegram_delivered"] is True


def test_n10f04_ceo_chain_failure_is_error(monkeypatch, tmp_path):
    """Soll: kein Erfolg ohne Zustellnachweis aus der CEO-Kette."""
    import backend.notification_hub as nh
    hub = _hub(monkeypatch, tmp_path, lambda text, *a, **k: None)
    monkeypatch.setattr(nh, "_submit_ceo_briefing",
                        lambda *a, **k: {"delivered": False, "fallback": "unavailable"})
    result = hub.dispatch_notification(
        title="ALARM", message="Restore fehlgeschlagen",
        severity="CRITICAL", category="fleet_health",
    )
    assert result["status"] == "error"
    assert "ceo_inbox_unavailable" in result["channels"]
    assert "telegram" not in result["channels"]


def test_n10f04_warning_bleibt_in_ruhezeit_stumm(monkeypatch, tmp_path):
    sent = []
    hub = _hub(monkeypatch, tmp_path, lambda text, *a, **k: sent.append(text) or True)
    result = hub.dispatch_notification(
        title="Hinweis", message="Budget", severity="WARNING", category="budget",
    )
    assert result["suppressed_by_quiet_hours"] is True
    assert sent == []
