"""Welle F5b / Domäne 06 — Rot/Grün-Beweise für die 9 Integrationsbefunde.

Nur NEUE Testdatei; vorhandene Tests bleiben unangetastet. Alle Tests laufen
ohne Container, ohne echten Netzzugriff und mit temporären DB-Pfaden.
"""

from __future__ import annotations

import asyncio
import hashlib
import inspect
import json
import os
import sys
import types
from urllib.error import HTTPError

import pytest


def _payload(res):
    return json.loads(res.body) if hasattr(res, "body") else res


# ---------------------------------------------------------------------------
# D06-01 (HIGH): HMAC-Secret SSOT
# ---------------------------------------------------------------------------

def test_d06_01_onboarding_writes_canonical_hmac_env(monkeypatch):
    import backend.onboarding_wizard as ow

    captured: dict = {}
    monkeypatch.setattr(
        ow, "upsert_env_secrets",
        lambda updates, secret_keys=None: (captured.update(updates), {"status": "ok"})[1],
    )
    monkeypatch.setattr(ow, "_update_both_settings", lambda mutator: (mutator({}), {"status": "ok"})[1])
    monkeypatch.setattr(ow, "parse_env_file", lambda *a, **kw: {})

    ow.save_external_integrations({"n8n_webhook_secret": "unit-hmac-secret"})

    assert captured.get("ARCHON_WEBHOOK_HMAC_SECRET") == "unit-hmac-secret"
    assert "N8N_WEBHOOK_SECRET" not in captured
    assert ow.SUPPORTED_INTEGRATIONS["n8n"]["secret_env_key"] == "ARCHON_WEBHOOK_HMAC_SECRET"


def test_d06_01_mesh_accepts_canonical_secret_and_readonly_legacy_alias(monkeypatch):
    import archon.routers.mesh as mesh
    from utils.safe_http import webhook_signature_headers

    body = b'{"event_type":"probe"}'
    monkeypatch.setenv("ARCHON_WEBHOOK_HMAC_SECRET", "unit-hmac-secret")
    monkeypatch.delenv("N8N_WEBHOOK_SECRET", raising=False)
    sig = webhook_signature_headers(body)["X-Archon-Webhook-Signature"]
    assert mesh._verify_inbound_signature(body, sig) is True

    # Migration bestehender .env: Alias nur lesend, nie als Schreibziel.
    monkeypatch.delenv("ARCHON_WEBHOOK_HMAC_SECRET")
    monkeypatch.setenv("N8N_WEBHOOK_SECRET", "unit-hmac-secret")
    assert mesh._verify_inbound_signature(body, sig) is True


# ---------------------------------------------------------------------------
# D06-02 (HIGH): stabiler n8n-Idempotency-Key
# ---------------------------------------------------------------------------

def test_d06_02_n8n_idempotency_key_is_stable_across_producer_retries(monkeypatch):
    import backend.event_mesh as em
    import core_dispatcher as cd

    seen: list = []

    async def _fake_emit(url, event_type, payload, **kwargs):
        seen.append(dict(payload))
        return {"status": "duplicate", "duplicate": True, "outbox_id": 7}

    monkeypatch.setattr(em.event_mesh, "emit_outbound_event_async", _fake_emit)

    first = asyncio.run(cd.trigger_n8n_execution("proj", "Titel", "/tmp/report.md", "c", "webhook_crm"))
    second = asyncio.run(cd.trigger_n8n_execution("proj", "Titel", "/tmp/report.md", "c", "webhook_crm"))

    expected = hashlib.sha256(json.dumps(
        {
            "parent_project_id": "proj",
            "action": "webhook_crm",
            "final_report_path": "/tmp/report.md",
            "execution_id": "",
        },
        sort_keys=True, ensure_ascii=False, separators=(",", ":"),
    ).encode("utf-8")).hexdigest()
    assert first["idempotency_key"] == expected
    assert second["idempotency_key"] == first["idempotency_key"]
    assert seen[0]["executed_at"] != seen[1]["executed_at"]  # Timestamp nur Payload


# ---------------------------------------------------------------------------
# D06-03 (MED): Breaker gegen den effektiven Provider
# ---------------------------------------------------------------------------

def test_d06_03_breaker_allow_uses_effective_local_provider(monkeypatch):
    import backend.agent_router as ar
    import backend.llm_egress_guard as eg
    import backend.provider_circuit_breaker as pcb

    async def _done(value):
        return value

    events: list = []

    class _FakeBreaker:
        def allow(self, provider):
            events.append(("allow", provider))
            return True

        def record_failure(self, provider):
            events.append(("failure", provider))

        def record_success(self, provider):
            events.append(("success", provider))

    monkeypatch.setattr(pcb, "provider_breaker", _FakeBreaker())
    # Äußerer Gate setzt einen Nicht-Local-Provider; innerer Hop routed nach local.
    gate_calls = [0]

    def _gate(**_kw):
        gate_calls[0] += 1
        # 1. Aufruf = äußerer Gate (kein Rerouting); danach innerer Hop → local.
        if gate_calls[0] == 1:
            return {}
        return {"routed_to_local": True, "provider": "local", "model": "local-model",
                "data_category": "internal", "zero_egress_active": True}

    monkeypatch.setattr(eg, "evaluate_and_gate_llm_dispatch", _gate)
    monkeypatch.setattr(eg, "enforce_egress_firewall_for_url", lambda *a, **kw: None)
    monkeypatch.setattr(eg, "sanitize_llm_endpoint", lambda url: (url, "local", "LOCAL_ON_PREM"))
    monkeypatch.setattr(eg, "sanitize_outbound_llm_payload", lambda payload, **kw: payload)

    async def _audit(*a, **kw):
        return None

    monkeypatch.setattr(eg, "audit_dispatch_async", _audit)

    class _Resp:
        status_code = 500
        headers = {}

    class _Client:
        async def post(self, *a, **kw):
            return _Resp()

    router = ar.AgentRouter()
    monkeypatch.setattr(router, "_get_shared_client", lambda: _Client())
    # Der echte Guard läuft in `asyncio.to_thread` — der Ersatz muss daher
    # synchron ein Tupel liefern, keine Coroutine.
    monkeypatch.setattr(
        router, "_enforce_token_guard",
        lambda messages, provider, model, level: (messages, model, level),
    )
    monkeypatch.setattr(router, "_run_compliance_and_classify", lambda *a, **kw: "internal")
    monkeypatch.setattr(
        router, "_build_request_payload",
        lambda messages, provider, model, api_keys, **kw: ("http://127.0.0.1:11434/v1/chat/completions", {}, {}),
    )
    monkeypatch.setattr("backend.router_failures._router_provider_backoff", lambda *a, **kw: _done(None))

    with pytest.raises(Exception):
        asyncio.run(router._chat_completion_unreserved(
            [{"role": "user", "content": "probe"}], "openrouter", "outer-model", {},
            agent_id="probe", flightlog_run_id="probe-1",
        ))

    allows = [p for kind, p in events if kind == "allow"]
    failures = [p for kind, p in events if kind == "failure"]
    assert allows and set(allows) == {"local"}, events
    assert failures and set(failures) == {"local"}, events


# ---------------------------------------------------------------------------
# D06-04 (MED): DLQ-Backoff mit Jitter und Cap
# ---------------------------------------------------------------------------

def test_d06_04_dlq_retry_delay_has_jitter_and_cap(monkeypatch):
    import backend.dead_letter_queue as dlq

    assert hasattr(dlq, "retry_delay"), "gemeinsamer retry_delay-Helper fehlt"
    values = iter([0.75, 1.25, 9.0])
    monkeypatch.setattr(dlq.random, "uniform", lambda *_a: next(values))

    low = dlq.retry_delay(10, 1)
    high = dlq.retry_delay(10, 1)
    assert low != high
    assert low == 15 and high == 25
    assert dlq.retry_delay(60, 20) == 3600  # Cap 3600 s


def test_d06_04_dlq_fail_uses_jittered_backoff(monkeypatch, tmp_path):
    import backend.dead_letter_queue as dlq

    calls: list = []

    def _observed(base, attempt):
        calls.append((base, attempt))
        return 17

    monkeypatch.setattr(dlq, "retry_delay", _observed)
    assert hasattr(dlq, "retry_delay")
    src = inspect.getsource(dlq.DeadLetterQueueManager.fail)
    assert "retry_delay(" in src


# ---------------------------------------------------------------------------
# D06-05 (MED): record_success erst nach Effekt
# ---------------------------------------------------------------------------

def test_d06_05_event_bus_records_failure_not_success_on_trigger_error(monkeypatch, tmp_path):
    import backend.workflow_scheduler as ws

    monkeypatch.setattr(ws, "SCHEDULES_DB_PATH", str(tmp_path / "schedules.db"))

    class _FakeBreaker:
        def __init__(self):
            self.events: list = []

        def allow(self, source, target, tenant_id="default"):
            return True

        def record_rate_limited(self, source, target, tenant_id="default"):
            self.events.append(("rate_limited", source, target))

        def record_success(self, source, target, tenant_id="default"):
            self.events.append(("success", source, target))

        def record_failure(self, source, target, tenant_id="default", reason=""):
            self.events.append(("failure", source, target, reason))

    fake = _FakeBreaker()
    monkeypatch.setattr(ws, "event_bus_breaker", fake)

    ws.init_schedules_db()
    # Watchdog→workflow ist standardmäßig Default-Deny; für den Effekt-Test
    # explizit freigeben (Policy-SSOT bleibt unangetastet).
    ws.upsert_event_policy("watchdog", "workflow", "allow")
    import sqlite3
    with sqlite3.connect(ws.SCHEDULES_DB_PATH) as conn:
        conn.execute(
            "INSERT OR REPLACE INTO workflow_schedules "
            "(id, template_id, title, enabled, trigger_type, watchdog_keyword, created_at, tenant_id) "
            "VALUES (?, ?, ?, 1, 'any_event', '', ?, ?)",
            ("sched-f5b", "tpl-f5b", "F5b-Test", "2026-11-28T00:00:00+00:00", "f5b-tenant"),
        )

    def _boom(*a, **kw):
        raise RuntimeError("trigger-effekt-fehlgeschlagen")

    monkeypatch.setattr(ws, "_execute_schedule_row", _boom)

    res = ws.dispatch_workflow_event(
        "watchdog", "integration_probe", title="F5b", summary="Probe",
        tenant_id="f5b-tenant",
    )

    assert any(e[0] == "failure" for e in fake.events), fake.events
    assert not any(e[0] == "success" for e in fake.events), fake.events
    assert res["status"] in ("trigger_failed", "no_match") or res["status"].startswith("error")


# ---------------------------------------------------------------------------
# D06-06 (MED): SSRF im Visual-Web-Agent
# ---------------------------------------------------------------------------

def test_d06_06_visual_agent_has_no_raw_urlopen_and_uses_safe_http(monkeypatch):
    import backend.visual_web_agent as vwa

    src = inspect.getsource(vwa.VisualWebAgent.browse_and_capture)
    assert "urllib.request.urlopen(" not in src
    assert "safe_http_request(" in src
    assert hasattr(vwa, "_assert_public_request_url")

    from utils.egress_guard import EgressBlocked
    for bad in ("http://169.254.169.254/latest/meta-data/", "http://127.0.0.1:8501/"):
        with pytest.raises(EgressBlocked):
            vwa._assert_public_request_url(bad)


# ---------------------------------------------------------------------------
# D06-07 (MED): SSRF bei /api/llm-providers/test-connection
# ---------------------------------------------------------------------------

def test_d06_07_test_connection_blocks_link_local_before_privacy_router(monkeypatch):
    import archon.routers.llm_providers as lp
    import backend.privacy_router as pr

    monkeypatch.setattr(lp, "require_admin_or_503", lambda request: None)

    def _must_not_reach(*a, **kw):
        raise AssertionError("Link-Local-URL darf nicht an privacy_router durchgereicht werden")

    monkeypatch.setattr(pr, "test_endpoint_sync", _must_not_reach)

    req = lp.ProviderConnectionTestRequest(provider="local", url="http://169.254.170.2:11434/v1")
    res = _payload(lp.api_test_provider_connection(None, req))
    assert res["status"] == "ok"
    assert res["result"]["available"] is False


def test_d06_07_test_connection_uses_pinned_no_redirect_probe(monkeypatch):
    import archon.routers.llm_providers as lp

    monkeypatch.setattr(lp, "require_admin_or_503", lambda request: None)
    observed: dict = {}

    def _fake_request(url, **kwargs):
        observed.update(kwargs)
        observed["url"] = url
        raise HTTPError(url, 302, "redirect blockiert", {}, None)

    monkeypatch.setattr(lp, "safe_http_request", _fake_request)

    req = lp.ProviderConnectionTestRequest(provider="local", url="http://127.0.0.1:11434/v1")
    res = _payload(lp.api_test_provider_connection(None, req))
    assert res["status"] == "ok"
    assert res["result"]["available"] is False
    assert observed.get("allowed") == ["127.0.0.1:11434"]


# ---------------------------------------------------------------------------
# D06-08 (MED): n8n-Host-Drift im Onboarding
# ---------------------------------------------------------------------------

def test_d06_08_onboarding_n8n_default_matches_dispatcher_ssot():
    import backend.onboarding_wizard as ow
    import core_dispatcher as cd

    assert ow.SUPPORTED_INTEGRATIONS["n8n"]["default_base_url"] == cd.N8N_URL
    assert ow.SUPPORTED_INTEGRATIONS["n8n"]["default_base_url"] == "http://n8n:5678"


# ---------------------------------------------------------------------------
# D06-09 + Telegram-Organisationsvertrag: P0 in den CEO-Posteingang
# ---------------------------------------------------------------------------

def _install_fake_ceo_inbox(monkeypatch, calls, *, delivered=True):
    module = types.ModuleType("backend.ceo_inbox")

    def submit_briefing(payload=None, **kwargs):
        calls.append(payload if payload is not None else kwargs)
        return {"status": "queued", "delivered": delivered, "priority": (payload or {}).get("priority")}

    module.submit_briefing = submit_briefing
    monkeypatch.setitem(sys.modules, "backend.ceo_inbox", module)
    return module


def _install_fake_telegram(monkeypatch):
    module = types.ModuleType("telegram_notify")

    def _forbidden(*a, **kw):
        raise AssertionError("Direkte Telegram-Sendung aus F5b-Dateien ist untersagt")

    module.send_telegram_message = _forbidden
    monkeypatch.setitem(sys.modules, "telegram_notify", module)


def test_d06_09_watchdog_p0_goes_to_ceo_inbox_only(monkeypatch):
    import backend.internet_watchdog as iw

    calls: list = []
    _install_fake_ceo_inbox(monkeypatch, calls)
    _install_fake_telegram(monkeypatch)

    assert hasattr(iw, "_submit_ceo_briefing")
    result = iw._submit_ceo_briefing("🚨 P0-Test", priority="P0", source="internet_watchdog")
    assert result.get("delivered") is True
    assert calls and calls[0]["priority"] == "P0"
    assert calls[0]["source"] == "internet_watchdog"

    src = inspect.getsource(iw)
    assert "send_telegram_message" not in src
    assert "api.telegram.org" not in src


def test_d06_09_watchdog_ceo_unreachable_has_no_direct_bot_send(monkeypatch):
    import backend.internet_watchdog as iw

    calls: list = []
    _install_fake_ceo_inbox(monkeypatch, calls, delivered=False)
    _install_fake_telegram(monkeypatch)

    result = iw._submit_ceo_briefing("🚨 P0-Test", priority="P0")
    assert result.get("delivered") is False
    assert "default" in str(result.get("fallback", "")).lower()
    assert len(calls) == 1


def test_d06_09_notification_hub_critical_goes_to_ceo_inbox(monkeypatch, tmp_path):
    import backend.notification_hub as nh

    calls: list = []
    _install_fake_ceo_inbox(monkeypatch, calls)
    _install_fake_telegram(monkeypatch)

    hub = nh.NotificationHub(db_path=str(tmp_path / "notifications.db"))
    res = hub.dispatch_notification("P0-Titel", "kritischer Fund", severity="CRITICAL")

    assert "ceo_inbox" in res["channels"]
    assert "telegram" not in res["channels"]
    assert any(c.get("priority") == "P0" for c in calls)
    assert "send_telegram_message" not in inspect.getsource(nh)
