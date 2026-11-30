"""Fix-All M5 (Integrationen/Webhooks): rot->gruen-Tests fuer 15 Audit-Funde.

Die Tests rufen echte Produktivfunktionen auf (monkeypatch nur fuer Transport,
Zeit und externe Effekte) und decken die 10 M5-Besitzdateien ab.
"""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _alert_spy(monkeypatch):
    """report_external_alert ersetzen und die Aufrufe aufzeichnen."""
    from backend import metrics_collector

    calls = []

    def _spy(name, severity, entity, message, **kwargs):
        calls.append(
            {"name": name, "severity": severity, "entity": entity,
             "message": message, **kwargs}
        )

    monkeypatch.setattr(metrics_collector, "report_external_alert", _spy)
    return calls


# ---------------------------------------------------------------------------
# watchdog_daemon.py — 2 Funde (D06/HIGH, D10/MED)
# ---------------------------------------------------------------------------

def test_watchdog_alarm_uses_dedicated_receiver_and_escalates_http_500(monkeypatch):
    import watchdog_daemon as wd

    monkeypatch.setenv("ARCHON_WEBHOOK_HMAC_SECRET", "test-secret")
    monkeypatch.setitem(
        wd.CONFIG, "N8N_WEBHOOK_URL", "http://n8n:5678/webhook/archon-watchdog-abort"
    )
    monkeypatch.setitem(
        wd.CONFIG, "ARCHON_WATCHDOG_ALARM_WEBHOOK_URL",
        "http://n8n:5678/webhook/archon-alarm",
    )
    from utils import safe_http

    seen = {}

    def _fake(url, **kwargs):
        seen["url"] = url
        seen["headers"] = dict(kwargs.get("headers") or {})
        return 500, {}, b'{"error":"boom"}'

    monkeypatch.setattr(safe_http, "safe_http_request", _fake)
    alerts = _alert_spy(monkeypatch)

    ok = wd.WatchdogDaemon().trigger_n8n_webhook("agent", "loop", {"x": 1})

    assert ok is False
    assert seen.get("url") == "http://n8n:5678/webhook/archon-alarm"
    assert "X-Archon-Webhook-Signature" in seen.get("headers", {})
    assert seen.get("headers", {}).get("X-Idempotency-Key")
    assert any(a["severity"] == "CRITICAL" for a in alerts), alerts


def test_watchdog_alarm_requires_execution_id_ack(monkeypatch):
    import watchdog_daemon as wd
    from utils import safe_http

    monkeypatch.setenv("ARCHON_WEBHOOK_HMAC_SECRET", "test-secret")
    monkeypatch.setitem(
        wd.CONFIG, "ARCHON_WATCHDOG_ALARM_WEBHOOK_URL", "http://n8n/webhook/archon-alarm"
    )
    alerts = _alert_spy(monkeypatch)
    responses = iter(
        [(200, {}, b"{}"), (200, {}, b'{"status":"success","executionId":"exec-42"}')]
    )
    monkeypatch.setattr(
        safe_http, "safe_http_request", lambda url, **kw: next(responses)
    )
    daemon = wd.WatchdogDaemon()

    first = daemon.trigger_n8n_webhook("agent", "loop", {})
    second = daemon.trigger_n8n_webhook("agent", "loop", {})

    assert first is False, "HTTP 200 ohne executionId ist kein bestaetigter Alarm"
    assert second is True
    assert any("ACK_UNCONFIRMED" in str(a.get("message", "")) for a in alerts), alerts


def test_watchdog_alarm_receiver_is_registered_in_n8n_bundle():
    bundle = json.loads((ROOT / "scripts" / "n8n_workflows_bundle.json").read_text(encoding="utf-8"))
    alarm = [
        wf for wf in bundle
        if any(
            str((n.get("parameters") or {}).get("path") or "") == "archon-alarm"
            for n in wf.get("nodes", [])
        )
    ]
    assert alarm, "Alarmpfad archon-alarm ist nicht im Bundle registriert"
    nodes = alarm[0].get("nodes", [])
    types = {n.get("type") for n in nodes}
    assert "n8n-nodes-base.respondToWebhook" in types
    assert any("hmac" in str((n.get("parameters") or {}).get("jsCode", "")).lower() for n in nodes)
    assert any("executionId" in str(n.get("parameters") or {}) for n in nodes)


# ---------------------------------------------------------------------------
# backend/dead_letter_queue.py — 2 Funde (D06/HIGH, D06/MED)
# ---------------------------------------------------------------------------

def _dlq_db(monkeypatch, tmp_path, status="queued"):
    from backend import dead_letter_queue as dlq

    path = str(tmp_path / "dlq.db")
    dlq._init_db(path)
    monkeypatch.setattr(dlq, "_ensure_db", lambda tenant_id=None: path)
    monkeypatch.setattr(dlq, "_tenant_sql", lambda tenant_id: ("1=1", ()))
    with sqlite3.connect(path) as conn:
        conn.execute(
            "INSERT INTO dead_letter_queue (dlq_id, job_type, source_module, payload_json, "
            "error_message, retry_count, max_retries, status, created_at, tenant_id) "
            "VALUES ('dlq-m5', 'webhook_delivery', 'test', '{}', 'old', 2, 3, ?, 'now', 'default')",
            (status,),
        )
        conn.commit()
    return dlq, path


def _dlq_row(path):
    with sqlite3.connect(path) as conn:
        conn.row_factory = sqlite3.Row
        return dict(conn.execute("SELECT * FROM dead_letter_queue WHERE dlq_id='dlq-m5'").fetchone())


def test_dlq_replay_delivery_failed_stays_queued(monkeypatch, tmp_path):
    dlq, path = _dlq_db(monkeypatch, tmp_path)
    dlq.register_job_executor("webhook_delivery", lambda payload, item: {
        "status": "delivery_failed", "http_status": 503, "error": "HTTP 503"
    })

    res = dlq.DeadLetterQueueManager().replay_job("dlq-m5")

    row = _dlq_row(path)
    assert res["replayed"] is False
    assert row["status"] == "queued", row
    assert row["error_message"], "Fehlerursache muss in der DLQ-Zeile stehen"
    assert row["next_backoff_seconds"] > 0


def test_dlq_simulation_does_not_write_success_to_production(monkeypatch, tmp_path):
    dlq, path = _dlq_db(monkeypatch, tmp_path)
    before = _dlq_row(path)

    res = dlq.DeadLetterQueueManager().replay_job("dlq-m5", simulate_success=True)
    after = _dlq_row(path)

    assert res["replayed"] is False
    assert res["demo_only"] is True
    assert after["status"] == before["status"] == "queued"
    assert after["retry_count"] == before["retry_count"] == 2
    assert after["next_backoff_seconds"] == before["next_backoff_seconds"]
    assert after["last_replay_at"] == before["last_replay_at"]


# ---------------------------------------------------------------------------
# backend/fleet_self_healing.py — 2 Funde (D06/MED, D12/HIGH)
# ---------------------------------------------------------------------------

def _heartbeat_setup(monkeypatch):
    import backend.fleet_self_healing as fh
    from utils import safe_http

    monkeypatch.setenv("ARCHON_WEBHOOK_HMAC_SECRET", "test-secret")
    monkeypatch.setattr(fh, "_get_heartbeat_webhook_url", lambda: "http://n8n/webhook/heartbeat")
    monkeypatch.setattr(fh, "_HEARTBEAT_WEBHOOK_LAST_TS", 0.0)
    monkeypatch.setattr(fh, "_HEARTBEAT_WEBHOOK_FAILURES", 0)
    return fh, safe_http


def test_heartbeat_http_500_counts_failure(monkeypatch):
    fh, safe_http = _heartbeat_setup(monkeypatch)
    monkeypatch.setattr(
        safe_http, "safe_http_request", lambda url, **kw: (500, {}, b'{"status":"error"}')
    )

    sent = fh._post_heartbeat_webhook("ok", force=True)

    assert sent is False
    assert fh.get_heartbeat_webhook_failure_count() == 1
    assert fh._HEARTBEAT_WEBHOOK_LAST_TS == 0.0


def test_heartbeat_empty_200_is_not_an_ack(monkeypatch):
    fh, safe_http = _heartbeat_setup(monkeypatch)
    responses = iter([(200, {}, b""), (200, {}, b'{"status":"ok","received":true}')])
    monkeypatch.setattr(safe_http, "safe_http_request", lambda url, **kw: next(responses))

    empty = fh._post_heartbeat_webhook("ok", force=True)
    failures_after_empty = fh.get_heartbeat_webhook_failure_count()
    acknowledged = fh._post_heartbeat_webhook("ok", force=True)

    assert empty is False
    assert failures_after_empty == 1
    assert acknowledged is True
    assert fh.get_heartbeat_webhook_failure_count() == 0
    assert fh._HEARTBEAT_WEBHOOK_LAST_TS > 0


# ---------------------------------------------------------------------------
# archon/services/background_loops.py — 2 Funde (D07/MED, D10/MED)
# ---------------------------------------------------------------------------

def _loop_spy(monkeypatch):
    from archon.services import background_loops as bl

    failures, resets = [], []
    monkeypatch.setattr(bl, "_record_loop_failure", lambda name, exc: failures.append((name, exc)))
    monkeypatch.setattr(bl, "_reset_loop_failures", lambda name: resets.append(name))
    return bl, failures, resets


def test_fleet_loop_error_is_recorded_not_only_debug(monkeypatch):
    from backend import fleet_self_healing

    bl, failures, resets = _loop_spy(monkeypatch)
    monkeypatch.setattr(
        fleet_self_healing, "check_fleet_and_heal",
        lambda: {"status": "error", "error": "docker_inventory_unavailable"},
    )

    asyncio.run(bl._fleet_self_healing_tick())

    assert failures and failures[0][0] == "fleet_self_healing", failures
    assert "docker_inventory_unavailable" in str(failures[0][1])
    assert bl.get_fleet_self_healing_status()["status"] == "error"


def test_fleet_loop_success_resets_and_refreshes_snapshot(monkeypatch):
    from backend import fleet_self_healing

    bl, failures, resets = _loop_spy(monkeypatch)
    monkeypatch.setattr(
        fleet_self_healing, "check_fleet_and_heal",
        lambda: {"status": "ok", "missing_services": [], "healed_count": 0},
    )

    asyncio.run(bl._fleet_self_healing_tick())

    assert not failures
    assert "fleet_self_healing" in resets
    assert bl.get_fleet_self_healing_status()["status"] == "ok"


# ---------------------------------------------------------------------------
# n8n-Bundle + Treiber — 2 Funde (D06/MED x2)
# ---------------------------------------------------------------------------

def test_n8n_bundle_response_flags_are_derived_from_real_response():
    bundle = json.loads((ROOT / "scripts" / "n8n_workflows_bundle.json").read_text(encoding="utf-8"))
    flags = ("dispatched", "rendered", "synced")
    found = 0
    on_demand = {"archon-extract-article", "archon-dispatch-message", "archon-render-document",
                 "archon-search-feed", "archon-sync-crm"}
    for wf in bundle:
        paths = {str((n.get("parameters") or {}).get("path") or "") for n in wf.get("nodes", [])}
        if not paths & on_demand:
            continue
        for node in wf.get("nodes", []):
            if node.get("type") != "n8n-nodes-base.set":
                continue
            for assignment in (node.get("parameters") or {}).get("assignments", {}).get("assignments", []):
                name = str(assignment.get("name") or "")
                value = str(assignment.get("value") or "")
                if name in flags or name == "status":
                    found += 1
                    if name in flags:
                        assert "$json" in value, (name, value)
                        assert value.strip().lower() not in ("true", "={{ true }}"), (name, value)
                    else:
                        assert "unverified" in value, value
    assert found >= 4


def test_n8n_capabilities_reflect_webhook_probe_not_healthz(monkeypatch):
    from scripts import mcp_n8n_driver as driver_mod

    driver = driver_mod.N8nMcpDriver(base_url="http://n8n:5678")
    monkeypatch.setattr(driver, "health_check", lambda: {"status": "ok"})
    probed = []

    def _probe(path, payload, max_retries=3):
        probed.append(path)
        if path == "archon-sync-crm":
            return {"status": "error", "error": "unregistered_path"}
        return {"status": "success", "executionId": f"exec-{path}"}

    monkeypatch.setattr(driver, "execute_webhook", _probe)

    caps = driver.list_capabilities()["available_tools"]
    by_path = {str(c.get("webhook_path") or ""): c for c in caps}
    assert by_path["archon-sync-crm"]["status"] in ("degraded", "not_configured")
    assert by_path["archon-extract-article"]["status"] == "ready"
    assert probed, "Capabilities brauchen einen echten Webhook-Probe"
    internal = [c for c in caps if not c.get("webhook_path")]
    assert internal and all(c["status"] == "internal" for c in internal)


# ---------------------------------------------------------------------------
# backend/workflow_node_plugins.py — 2 Funde (D06/MED, D11/MED)
# ---------------------------------------------------------------------------

def test_external_plugin_fields_stay_under_data():
    from backend import workflow_node_plugins as wnp

    result = wnp._finalize_external_result(
        {"status": "success", "execution": "unconfirmed", "verified": "fake", "data": {"x": 1}}
    )
    assert set(result) == {"status", "content", "error", "data"}, result
    assert result["data"]["execution"] == "unconfirmed"
    assert result["data"]["verified"] == "fake"
    assert "verified" not in result


def test_context_ref_resolution_requires_verified_identity(monkeypatch):
    from backend import workflow_node_plugins as wnp

    seen = {}

    monkeypatch.setattr(
        wnp, "get_plugin_schema",
        lambda pid: {"plugin_id": pid, "label": pid, "fields": [
            {"key": "prompt", "type": "text", "default": ""}
        ]},
    )
    monkeypatch.setattr(
        wnp, "validate_node_config", lambda pid, overlay: []
    )

    def _resolve(value, *, agent_id="", scope=None):
        seen["agent_id"] = agent_id
        seen["scope"] = scope
        return value

    from backend import context_packages
    monkeypatch.setattr(context_packages, "resolve_context_refs", _resolve)

    overlay = {"prompt": "ctx_abcdef123456"}
    denied = pytest.raises(ValueError, match="ctx_ref_denied")
    with denied:
        wnp.resolve_node_config("ffmpeg", overlay=overlay)
    result = wnp.resolve_node_config("ffmpeg", overlay=overlay, agent_id="alice", scope="project")

    assert result["prompt"] == "ctx_abcdef123456"
    assert seen == {"agent_id": "alice", "scope": "project"}


# ---------------------------------------------------------------------------
# archon/routers/telegram.py — 1 Fund (D15/MED)
# ---------------------------------------------------------------------------

def test_telegram_relay_passes_profile_name_as_role(monkeypatch):
    import archon.routers.telegram as tg
    from archon.core import provider_registry

    captured = {}

    async def _dispatch(**kwargs):
        captured.update(kwargs)
        return {"content": "ok"}

    class _App:
        def add_ticker(self, *args, **kwargs):
            return None

        core_dispatcher = type("D", (), {"dispatch_to_omniroute_or_container": staticmethod(_dispatch)})()

    monkeypatch.setattr(provider_registry, "get_provider", lambda name: _App())

    def _prepare(*args, **kwargs):
        return (
            "ziel",
            {"name": "Talent Acquisition & HR Recruiting Lead",
             "category": "1. Strategie", "system_prompt": "prompt"},
            "Ziel-Agent", "Nachricht", "",
        )

    monkeypatch.setattr(tg, "_prepare_telegram_relay_payload", _prepare)
    from archon.core import profiles
    monkeypatch.setattr(profiles, "append_negative_scope", lambda p, prof: p)
    import telegram_notify
    monkeypatch.setattr(telegram_notify, "send_telegram_message", lambda text: True)

    asyncio.run(tg.api_telegram_relay(ziel_agent="ziel", text="Hallo"))

    assert captured.get("role") == "Talent Acquisition & HR Recruiting Lead", captured
    assert "1. Strategie" not in str(captured.get("role"))


# ---------------------------------------------------------------------------
# backend/calendar_sync.py + calendar_webhook.py — 2 Funde (D12/MED, D06/MED)
# ---------------------------------------------------------------------------

def test_calendar_sync_empty_ics_does_not_overwrite_cache(monkeypatch, tmp_path):
    from backend import calendar_sync
    from utils import safe_http

    import threading
    obj = calendar_sync.CalendarSyncMixin()
    monkeypatch.setattr(obj, "_lock", threading.Lock(), raising=False)
    src = {
        "id": "src-m5", "name": "Test", "provider": "ics", "url": "http://cal/test.ics",
        "enabled": True, "last_sync": "old", "event_count": 3,
    }
    monkeypatch.setattr(obj, "list_sources", lambda: [dict(src)])
    saved = {}
    monkeypatch.setattr(obj, "save_sources", lambda sources: saved.update({"sources": sources}))
    cache = tmp_path / "events.json"
    cache.write_text('[{"id":"alt"}]', encoding="utf-8")
    monkeypatch.setattr(obj, "_external_cache_path", lambda: str(cache))
    monkeypatch.setattr(obj, "_load_external_events", lambda: [{"id": "alt"}])
    monkeypatch.setattr(safe_http, "safe_http_request", lambda url, **kw: (200, {}, b""))

    res = obj.sync_source("src-m5")

    assert res.get("imported") != 0, res
    assert cache.read_text(encoding="utf-8") == '[{"id":"alt"}]'
    assert saved["sources"][0]["last_sync"] == "old"


def test_calendar_webhook_legacy_channel_without_client_state_is_rejected(monkeypatch):
    from backend import calendar_webhook

    obj = calendar_webhook.CalendarWebhookMixin()
    sources = [{
        "id": "src-m5", "enabled": True, "watch_id": "watch-public", "client_state": "",
    }]
    monkeypatch.setattr(obj, "list_sources", lambda: sources, raising=False)
    synced = []
    monkeypatch.setattr(obj, "sync_source", lambda sid: synced.append(sid) or {"imported": 1}, raising=False)

    res = obj.handle_webhook_push(channel_id="watch-public", client_state="attacker")

    assert res["matched"] is False
    assert res.get("authenticated") is False
    assert not synced
