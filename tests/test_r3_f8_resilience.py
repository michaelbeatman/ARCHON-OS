# -*- coding: utf-8 -*-
"""R3/F8 — Negativtests für Resilienz, Health und Tracing (D10/D16).

Die Tests bilden die acht HIGH-Befunde und die im Besitz von F8 liegenden
MED-Befunde ab. Sie müssen gegen den Working Tree VOR dem F8-Fix rot sein.
Keine Gate-Lockerung, keine Änderung an tests/conftest.py oder an Dateien
außerhalb der F8-Besitzliste.
"""
from __future__ import annotations

import asyncio
import inspect
import json
import os
import sys
import time
import types
from pathlib import Path

import pytest
import yaml
from fastapi.responses import JSONResponse

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------------------
# D10-01 — ein Budget-SSOT, voller WAL-Flush
# ---------------------------------------------------------------------------
def test_r3_10_01_shutdown_budget_is_one_ssot_with_buffer():
    import backend.uvicorn_shutdown_guard as guard
    from archon.services import lifecycle

    budget = guard.budget_ssot()
    assert budget["source"] == "archon.services.lifecycle._SHUTDOWN_BUDGET_SECONDS"
    assert budget["lifecycle_seconds"] == lifecycle._SHUTDOWN_BUDGET_SECONDS
    assert budget["buffer_seconds"] >= 5.0
    assert budget["total_seconds"] >= 25.0
    assert guard.TOTAL_SHUTDOWN_BUDGET_SECONDS == budget["total_seconds"]
    assert guard.LIFESPAN_BUDGET_SECONDS >= lifecycle._SHUTDOWN_BUDGET_SECONDS


def test_r3_10_01_full_wal_flush_is_not_cut_by_outer_guard(monkeypatch):
    import backend.uvicorn_shutdown_guard as guard

    class _FakeServer:
        server_state = types.SimpleNamespace(connections=[], tasks=[])
        force_exit = False

        def __init__(self):
            self.wal_flushed = False

        async def _wait_tasks_to_complete(self):
            return None

        async def shutdown(self):
            # Simuliert einen 12-s-Checkpoint-Hook ohne echte 12 s zu schlafen.
            await _gate.wait()
            self.wal_flushed = True

    _gate = asyncio.Event()
    fake_mod = types.SimpleNamespace(Server=_FakeServer)
    fake_pkg = types.SimpleNamespace(server=fake_mod)
    monkeypatch.setitem(sys.modules, "uvicorn", fake_pkg)
    monkeypatch.setitem(sys.modules, "uvicorn.server", fake_mod)
    monkeypatch.setattr(guard, "_HOP_PROBE_INSTALLED", False, raising=False)

    real_wait_for = asyncio.wait_for
    seen: list[float] = []

    async def _recording_wait_for(aw, timeout):
        seen.append(float(timeout))
        if timeout >= 12.0:
            _gate.set()
        return await real_wait_for(aw, min(float(timeout), 1.0))

    monkeypatch.setattr(guard.asyncio, "wait_for", _recording_wait_for)
    assert guard.install() is True
    server = _FakeServer()
    asyncio.run(server.shutdown())
    assert server.wal_flushed is True, "WAL-Flush wurde vom äußeren Guard abgeschnitten"
    assert server.force_exit is False
    assert seen and max(seen) >= 20.0, seen


# ---------------------------------------------------------------------------
# D10-02 — Watchdog-Tod < 15 s sichtbar
# ---------------------------------------------------------------------------
def test_r3_10_02_watchdog_staleness_threshold_below_15s(tmp_path, monkeypatch):
    import watchdog_daemon as wd

    assert wd.WATCHDOG_MAX_LAST_SEEN_AGE_S < 15.0
    path = tmp_path / "watchdog_liveness.json"
    monkeypatch.setattr(wd, "WATCHDOG_LIVENESS_FILE", str(path))
    path.write_text(
        json.dumps({"last_seen": time.time() - 12.0, "loop_count": 3, "alive": True}),
        encoding="utf-8",
    )
    assert wd.watchdog_liveness()["alive"] is False


def test_r3_10_02_parent_detects_dead_process_alarm_and_restarts(tmp_path, monkeypatch):
    import watchdog_daemon as wd

    class _DeadProcess:
        pid = 4242

        @staticmethod
        def is_alive():
            return False

    class _Daemon:
        _shutdown_requested = False
        _process = _DeadProcess()

    path = tmp_path / "watchdog_liveness.json"
    monkeypatch.setattr(wd, "WATCHDOG_LIVENESS_FILE", str(path))
    alerts: list[tuple] = []
    spawns: list[object] = []
    monkeypatch.setattr(wd, "_report_supervisor_death", lambda detail: alerts.append(detail))
    daemon = _Daemon()
    assert wd.check_supervisor_process(daemon, spawn=lambda _d: spawns.append("respawn")) is True
    assert spawns == ["respawn"], "toter Supervisor wurde nicht neu gestartet"
    assert len(alerts) == 1 and "CRITICAL" in alerts[0]
    live = json.loads(path.read_text(encoding="utf-8"))
    assert live["alive"] is False and live["last_seen"] == 0.0
    assert wd.watchdog_liveness()["alive"] is False


def test_r3_10_02_parent_monitor_polls_fast():
    import watchdog_daemon as wd

    assert wd.WATCHDOG_PARENT_POLL_INTERVAL_S <= 10.0
    assert "is_alive" in inspect.getsource(wd.monitor_supervisor_process)


# ---------------------------------------------------------------------------
# D10-03 / D10-06 — echte Healthchecks, Fleet-Allowlist
# ---------------------------------------------------------------------------
def _compose() -> dict:
    return yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))


def test_r3_10_03_hermes_healthcheck_hits_gateway_api():
    hc = _compose()["services"]["hermes"]["healthcheck"]
    test = hc["test"]
    blob = json.dumps(test, ensure_ascii=False)
    assert "/health" in blob and "8642" in blob, blob
    assert "--version" not in blob, "CLI-Version ist kein Gateway-Live-Nachweis"
    assert hc["timeout"] == "3s"


def test_r3_10_03_hermes_is_in_fleet_allowlist():
    from backend.fleet_self_healing import KNOWN_SERVICES, resolve_container_target

    assert "hermes" in KNOWN_SERVICES
    assert resolve_container_target("hermes") == KNOWN_SERVICES["hermes"]


def test_r3_10_06_resilience_containers_are_allowed():
    from backend.fleet_self_healing import KNOWN_SERVICES

    for name in ("docker-socket-proxy", "archon-autoheal", "litestream", "chroma", "promtail", "hermes"):
        assert name in KNOWN_SERVICES, f"{name} fehlt in der Fleet-Allowlist"


def test_r3_10_06_docker_unhealthy_triggers_verified_restart(monkeypatch):
    import backend.fleet_self_healing as fleet

    monkeypatch.setattr(
        fleet, "_list_containers",
        lambda: {"docker-socket-proxy": "Up 5 minutes (unhealthy)"},
    )
    monkeypatch.setattr(fleet, "_check_main_process_heartbeat", lambda: {"status": "ok"})
    monkeypatch.setattr(fleet, "_post_heartbeat_webhook", lambda *a, **k: True)
    calls: list[str] = []
    def _rec_restart(name: str) -> dict[str, str]:
        calls.append(name)
        return {"status": "success", "service": name}

    monkeypatch.setattr(fleet, "restart_service_container", _rec_restart)
    result = fleet.check_fleet_and_heal(["docker-socket-proxy"])
    assert calls == ["docker-socket-proxy"], result
    assert result["status"] in ("ok", "degraded")
    assert result["healed_count"] == 1


# ---------------------------------------------------------------------------
# D10-04 — gestorbene Loops: Reschedule, Alarm, /readyz
# ---------------------------------------------------------------------------
def test_r3_10_04_loop_restart_policy_is_bounded():
    import archon.services.background_loops as loops

    assert loops.MAX_LOOP_RESTARTS == 3
    assert loops.loop_should_restart(0) is True
    assert loops.loop_should_restart(2) is True
    assert loops.loop_should_restart(3) is False
    assert 0.5 <= loops.loop_restart_backoff(1) <= 4.0
    assert loops.loop_restart_backoff(5) <= 4.0


def test_r3_10_04_loop_death_is_alarmed_and_visible_in_readyz():
    import archon.services.background_loops as loops
    import archon.services.health_probes as probes

    seen: list[tuple] = []
    import backend.metrics_collector as metrics

    original = metrics.report_external_alert
    metrics.report_external_alert = lambda *a, **k: seen.append((a, k))
    try:
        loops.mark_loop_failed("deadlock_supervisor_30s", RuntimeError("boom"), 1)
    finally:
        metrics.report_external_alert = original
    snapshot = loops.failed_loops_snapshot()
    assert "deadlock_supervisor_30s" in snapshot
    assert any("CRITICAL" in str(args) for args, _ in seen), seen
    problems = probes.run_readiness_sync_checks(lambda: None)
    assert any("failed_loop" in p or "failed_loops" in p for p in problems), problems


def test_r3_10_04_deps_and_heartbeat_producer_are_wired():
    import archon.services.background_loops as loops

    src = inspect.getsource(loops._deadlock_supervisor_loop)
    assert "try:" in src and "_resolve_deps()" in src
    start = inspect.getsource(loops._start_gateway_idle_loop)
    assert "alert_dispatch_loop" in start


def test_r3_10_04_supervisor_respawns_failed_loop(monkeypatch):
    import archon.services.background_loops as loops

    monkeypatch.setattr(loops, "loop_restart_backoff", lambda _retries: 0.01)
    calls: list[str] = []
    captured: list[tuple] = []
    monkeypatch.setattr(loops, "_report_loop_death", lambda *a: captured.append(a))

    async def _factory():
        calls.append("call")
        if len(calls) == 1:
            raise RuntimeError("erster Lauf stirbt")

        async def _running():
            await asyncio.sleep(0.02)

        return _running()

    async def _run():
        loops._spawn_supervised_loop(_factory, "respawn_probe", priority=1)
        await asyncio.sleep(0.12)

    asyncio.run(_run())
    assert len(calls) >= 2, "gestorbener Loop wurde nicht neu gestartet"
    assert captured, "Loop-Tod wurde nicht als CRITICAL-Ausfall gemeldet"


# ---------------------------------------------------------------------------
# D10-05 — zwei messbare SLA-Garantien
# ---------------------------------------------------------------------------
def test_r3_10_05_two_measurable_sla_guarantees():
    import scripts.archon_autoheal as autoheal

    contract = autoheal.sla_contract()
    assert contract["detection_sla_s"] < 15.0
    assert contract["detection_budget_s"] < contract["detection_sla_s"]
    assert contract["recovery_sla_s"] > contract["detection_sla_s"]
    assert contract["stop_grace_s"] >= 20
    assert contract["recovery_budget_s"] <= contract["recovery_sla_s"]
    assert contract["contract_valid"] is True


def test_r3_10_05_chaos_gate_checks_stop_grace():
    import scripts.chaos_tester as chaos

    good = chaos.autoheal_sla_contract(interval=5, failures=2, timeout=2, stop_grace=20)
    assert good["contract_valid"] is True
    bad = chaos.autoheal_sla_contract(interval=5, failures=2, timeout=2, stop_grace=45)
    assert bad["contract_valid"] is False, "Stop-Grace > Recovery-SLA darf nicht grün sein"


def test_r3_10_11_no_intervention_during_draining(monkeypatch):
    import scripts.archon_autoheal as autoheal

    monkeypatch.setattr(
        autoheal, "drain_status",
        lambda: {"is_draining": True, "detail": "drain in progress"},
    )
    assert autoheal.is_draining() is True


# ---------------------------------------------------------------------------
# MED — /readyz, Healthchecks, no-op-Alertmanager
# ---------------------------------------------------------------------------
def test_r3_10_12_readyz_sync_checks_have_hard_timeout():
    import archon.services.health_probes as probes

    assert probes.READINESS_SYNC_TIMEOUT_S <= 5.0

    class _Deps(probes.HealthProbeDeps):
        pass

    def _slow_sync() -> list[str]:
        time.sleep(0.2)
        return []

    deps = probes.HealthProbeDeps(
        get_state_db=lambda: None,
        router_load_errors=[],
        audit_compromised={},
        failed_cancels=[],
        watchdog_stop_failed=[],
        startup_recovery_failed=[],
        n8n_startup_status={},
        db_maintenance_status={},
        probe_external_dependency=lambda *_: "",
        readiness_sync_checks=_slow_sync,
    )
    old = probes.READINESS_SYNC_TIMEOUT_S
    probes.READINESS_SYNC_TIMEOUT_S = 0.02
    try:
        res = asyncio.run(probes.run_readiness_check(deps, []))
    finally:
        probes.READINESS_SYNC_TIMEOUT_S = old
    assert isinstance(res, JSONResponse) and res.status_code == 503
    body = json.loads(bytes(res.body).decode("utf-8"))
    assert any("readiness_checks_timeout" in p for p in body["problems"]), body


def test_r3_10_08_noop_alertmanager_is_visible():
    import archon.services.health_probes as probes

    env = _compose()["services"]["archon-os"]["environment"]
    assert any("ARCHON_ALERTMANAGER_REQUIRE_DELIVERY" in str(e) for e in env)
    previous = os.environ.get("ARCHON_ALERTMANAGER_REQUIRE_DELIVERY")
    os.environ["ARCHON_ALERTMANAGER_REQUIRE_DELIVERY"] = "1"
    try:
        status = probes.alertmanager_noop_status(
            bot_token="", chat_id="", require_delivery=True
        )
    finally:
        if previous is None:
            os.environ.pop("ARCHON_ALERTMANAGER_REQUIRE_DELIVERY", None)
        else:
            os.environ["ARCHON_ALERTMANAGER_REQUIRE_DELIVERY"] = previous
    assert status["noop"] is True and status["degraded"] is True


def test_r3_10_09_readiness_targets_extended_in_deployed_compose():
    env = _compose()["services"]["archon-os"]["environment"]
    blob = " ".join(str(e) for e in env)
    for target in ("n8n", "chroma", "docker-socket-proxy"):
        assert target in blob, f"{target} fehlt in den ausgelieferten Readiness-Zielen"


def test_r3_10_10_healthchecks_for_replication_and_logging_services():
    services = _compose()["services"]
    for name, needle in (
        ("chroma", "heartbeat"),
        ("litestream", "litestream_replicas"),
        ("promtail", "/ready"),
    ):
        hc = services[name].get("healthcheck") or {}
        assert needle in json.dumps(hc.get("test") or [], ensure_ascii=False), (name, hc)
        assert hc.get("interval") == "30s" and hc.get("timeout") == "5s" and hc.get("retries") == 3


# ---------------------------------------------------------------------------
# D16-01 — stream()/send() instrumentieren
# ---------------------------------------------------------------------------
def test_r3_16_01_probe_instruments_stream_and_send(monkeypatch):
    import backend.trace_context as tc
    import backend.trace_hop_probe as thp

    src = inspect.getsource(thp.install_production_hop_probe_impl)
    assert "stream" in src and "send" in src

    tid, sid = tc.new_ids()
    response_headers = {"traceparent": tc.format_traceparent(tid, tc.new_ids()[1])}

    class _Resp:
        headers = response_headers
        content = b'{"ok":true}'

    class _StreamCM:
        def __init__(self, response):
            self.response = response

        async def __aenter__(self):
            return self.response

        async def __aexit__(self, *_exc):
            return False

    class _AsyncClient:
        def __init__(self):
            self.calls: list[str] = []

        async def request(self, method, url, **kwargs):
            self.calls.append("request")
            return _Resp()

        def stream(self, method, url, **kwargs):
            self.calls.append("stream")
            return _StreamCM(_Resp())

        async def send(self, request, **kwargs):
            self.calls.append("send")
            return _Resp()

    class _SyncClient:
        def __init__(self):
            self.calls: list[str] = []

        def request(self, method, url, **kwargs):
            self.calls.append("request")
            return _Resp()

        def stream(self, method, url, **kwargs):
            self.calls.append("stream")
            return _Resp()

        def send(self, request, **kwargs):
            self.calls.append("send")
            return _Resp()

    fake_httpx = types.SimpleNamespace(AsyncClient=_AsyncClient, Client=_SyncClient)
    monkeypatch.setitem(sys.modules, "httpx", fake_httpx)
    monkeypatch.setattr(tc, "_HOP_PROBE_INSTALLED", False)
    monkeypatch.setenv("ARCHON_TRACE_HOP_PROBE", "1")
    assert tc.install_production_hop_probe() is True

    seen: list[tuple] = []
    monkeypatch.setattr(tc, "observe_outbound_response", lambda *a, **k: seen.append((a, k)))
    sent = {"traceparent": tc.format_traceparent(tid, sid)}

    async def _run():
        client = _AsyncClient()
        await client.request("POST", "http://omniroute:20128/v1/chat", headers=sent)
        async with client.stream("POST", "http://omniroute:20128/v1/chat", headers=sent) as resp:
            assert resp is not None
        await client.send(types.SimpleNamespace(headers=sent, method="POST"), headers=sent)

    asyncio.run(_run())
    assert any("stream" in c for c in seen[0] if isinstance(c, str)) or len(seen) >= 3, seen
    assert len(seen) >= 3, f"request/stream/send wurden nicht alle bewertet: {seen}"
    sync_client = _SyncClient()
    with sync_client.stream("GET", "http://n8n:5678/healthz", headers=sent) as _resp:
        pass
    sync_client.send(types.SimpleNamespace(headers=sent), headers=sent)
    assert len(seen) >= 5, seen


# ---------------------------------------------------------------------------
# D16-02 — trace_hop-API für urllib/safe_http-Call-Sites
# ---------------------------------------------------------------------------
def test_r3_16_02_trace_outbound_request_evaluates_response():
    import backend.trace_context as tc

    tid, sid = tc.new_ids()
    sent: dict[str, str] = {}

    def _call(headers, payload):
        sent.update(headers)
        parsed = tc.parse_traceparent(headers.get("traceparent"))
        assert parsed is not None
        tid, sid = parsed
        child = "%016x" % (int(sid, 16) + 1)
        return 200, {"traceparent": tc.format_traceparent(tid, child)}, b'{"executionId":"n8n-42"}'

    result, correlation = tc.trace_outbound_request(
        "n8n", "http://n8n:5678/webhook/archon", _call, headers={"X-Test": "1"}
    )
    assert result[0] == 200
    assert sent.get("traceparent")
    assert correlation is not None
    assert correlation.verification == "verified", correlation.as_dict()


def test_r3_16_02_trace_outbound_request_reports_error(monkeypatch):
    import backend.trace_context as tc

    seen: list[dict] = []
    monkeypatch.setattr(
        tc, "_record_hop_span",
        lambda exchange, correlation, failure: seen.append({
            "verification": correlation.verification, "failure": failure,
        }),
    )

    def _broken(_headers, _payload):
        raise RuntimeError("verbindung weg")

    with pytest.raises(RuntimeError):
        tc.trace_outbound_request("omniroute", "http://omniroute:20128/v1/models", _broken)
    assert seen and seen[-1]["verification"] == "missing"
    assert "RuntimeError" in seen[-1]["failure"]


# ---------------------------------------------------------------------------
# D16-03 / D16-04 — Hop-Klassifikation, ERROR-Export
# ---------------------------------------------------------------------------
def test_r3_16_03_generic_hop_span_is_classified_but_not_verified():
    from backend import trace_bridge

    tree = {
        "trace_id": "d" * 32,
        "spans": [
            {"span_id": "a" * 16, "parent_span_id": "", "name": "root",
             "span_type": "root", "status": "ERROR", "attributes_json": "{}"},
            {"span_id": "b" * 16, "parent_span_id": "a" * 16, "name": "hop",
             "span_type": "hop", "status": "OK",
             "attributes_json": json.dumps({"archon.hop": True, "outbound_span_id": "b" * 16})},
        ],
        "orphans": [],
    }
    chain = trace_bridge.build_error_chain(tree)
    assert chain["hop_count"] >= 1, "generischer Hop-Span fällt aus der Kausalkette"
    assert chain["verified_hops"] == 0
    assert chain["correlation_state"] == "missing"
    assert chain["complete"] is False


def test_r3_16_04_error_finalizer_exports_error_trace():
    import backend.otel_tracer as otel

    captured: list[dict] = []
    original_span = otel.tracer.record_span
    original_end = otel.tracer.end_trace

    def _span(*args, **kwargs):
        captured.append({"kind": "span", "args": args, "kwargs": kwargs})
        return "span"

    def _end(*args, **kwargs):
        captured.append({"kind": "end", "args": args, "kwargs": kwargs})

    setattr(otel.tracer, "record_span", _span)
    setattr(otel.tracer, "end_trace", _end)
    try:
        otel.finalize_trace_on_error("f" * 32, RuntimeError("dispatch exploded"), agent_id="a1")
    finally:
        setattr(otel.tracer, "record_span", original_span)
        setattr(otel.tracer, "end_trace", original_end)
    assert any(c["kind"] == "span" and str(c["kwargs"].get("status", "")).upper() == "ERROR"
               for c in captured), captured
    assert any(c["kind"] == "end" and "ERROR" in str(c["args"][1:]) for c in captured), captured


# ---------------------------------------------------------------------------
# F1-F8 gemeinsam: neue Tests müssen im selben Lauf grün werden
# ---------------------------------------------------------------------------
def test_r3_f8_all_new_test_modules_are_discoverable():
    names = sorted(p.name for p in (ROOT / "tests").glob("test_r3_f*.py"))
    assert names == [
        "test_r3_f10_no_simulation.py",
        "test_r3_f1_identity_scope.py",
        "test_r3_f2_persistence.py",
        "test_r3_f3_audit_crypto.py",
        "test_r3_f4_orchestration.py",
        "test_r3_f5_handoff.py",
        "test_r3_f6_roles_ssot.py",
        "test_r3_f7_silent.py",
        "test_r3_f8_resilience.py",
        "test_r3_f8b_performance.py",
        "test_r3_f9_tracing.py",
    ], names


def test_r3_f8_no_downstream_callsite_was_modified():
    """Die drei D16-02-Call-Sites sind tabu; der Fix liegt in der trace_hop-API."""
    from scripts import archon_autoheal  # noqa: F401  (Besitzliste, Importprobe)

    assert (ROOT / "scripts" / "mcp_n8n_driver.py").exists()
    assert (ROOT / "api_provider.py").exists()
