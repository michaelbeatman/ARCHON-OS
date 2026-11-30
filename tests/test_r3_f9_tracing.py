# -*- coding: utf-8 -*-
"""R3/F9 — Negativtests für die F8-Handoffs (Domäne 16 + Config).

Diese Datei gehört ausschließlich F9a. Sie muss gegen den Working Tree VOR
den Verdrahtungen rot sein und nach den Fixes gemeinsam mit F1–F8 grün.
Es werden keine Gates lockerer gemacht und keine fremden Dateien geändert.
"""
from __future__ import annotations

import ast
import contextlib
import json
import subprocess
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


class _Correlation:
    def __init__(self, verification="best_effort", source="", correlation_id=""):
        self.verification = verification
        self.source = source
        self.correlation_id = correlation_id

    @property
    def as_dict(self):
        return {
            "verification": self.verification,
            "source": self.source,
            "correlation_id": self.correlation_id,
        }


class _FakeHTTPResponse:
    def __init__(self, status, headers, body):
        self.status = status
        self.headers = dict(headers or {})
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return self.body


# ---------------------------------------------------------------------------
# D16-02 — die vier urllib-/safe_http-Hops bewerten die echte Antwort
# ---------------------------------------------------------------------------
def test_r3_16_02_n8n_hop_evaluates_response_and_keeps_execution_id(monkeypatch):
    import scripts.mcp_n8n_driver as drv
    from backend import trace_context as tc

    monkeypatch.setenv("ARCHON_WEBHOOK_HMAC_SECRET", "f9a-n8n-secret")
    monkeypatch.setattr(
        drv, "check_target_url", lambda *a, **k: None, raising=False
    )
    import utils.egress_guard as eg
    monkeypatch.setattr(eg, "check_target_url", lambda *a, **k: None)

    calls: list[dict] = []

    def _fake_trace(hop, url, call, *, headers=None, payload=None, **kwargs):
        final_headers = dict(headers or {})
        final_payload = dict(payload or {})
        result = call(final_headers, final_payload)
        calls.append({
            "hop": hop, "url": url, "headers": final_headers,
            "payload": final_payload, "result": result,
        })
        return result, _Correlation("best_effort", "n8n_execution_id", "exec-99")

    monkeypatch.setattr(tc, "trace_outbound_request", _fake_trace)
    driver = drv.N8nMcpDriver(base_url="http://127.0.0.1:5678")

    class _Opener:
        def open(self, req, timeout=None):
            return _FakeHTTPResponse(200, {}, b'{"executionId":"exec-99"}')

    monkeypatch.setattr(drv.urllib.request, "build_opener", lambda *a, **k: _Opener())
    result = driver._http_post_json(
        "http://127.0.0.1:5678/webhook/probe", {"event": "f9a"}, timeout=1.0
    )

    assert calls, "n8n-urllib-Hop läuft nicht über trace_outbound_request()"
    assert calls[0]["hop"] == "n8n"
    assert calls[0]["url"].endswith("/webhook/probe")
    assert "__ARCHON_TRACE__" not in calls[0]["payload"]
    correlation = result.get("correlation") or result.get("trace_correlation")
    assert correlation, "executionId-Korrelation wurde verworfen"
    assert correlation.get("source") == "n8n_execution_id"
    assert correlation.get("correlation_id") == "exec-99"
    assert correlation.get("verification") == "best_effort"


def test_r3_16_02_pocketbase_hop_evaluates_response_and_keeps_record_id(monkeypatch):
    import scripts.sync_inbox_to_pocketbase as sync

    monkeypatch.setattr(sync, "_pocketbase_enabled", lambda: True)
    calls: list[dict] = []

    def _fake_trace(hop, url, call, *, headers=None, payload=None, **kwargs):
        final_headers = dict(headers or {})
        result = call(final_headers, dict(payload or {}))
        calls.append({
            "hop": hop, "url": url, "headers": final_headers, "result": result,
        })
        return result, _Correlation("best_effort", "pocketbase_record_id", "rec-77")

    fake_tc = types.SimpleNamespace(
        trace_outbound_request=_fake_trace,
        child_span=lambda *a, **k: contextlib.nullcontext(("a" * 32, "b" * 16, None)),
        inject_headers=lambda hdrs: dict(hdrs),
        inject_payload=lambda payload: dict(payload),
    )
    monkeypatch.setattr(sync, "_trace_ctx", lambda: fake_tc)

    import utils.safe_http as safe_http

    def _safe_request(url, *, method="GET", headers=None, data=None, **kwargs):
        return 200, {"X-Test": "1"}, b'{"id":"rec-77"}'

    monkeypatch.setattr(safe_http, "safe_http_request", _safe_request)

    result = sync.pb_request("http://127.0.0.1:8090/api/collections/x/records")

    assert calls, "PocketBase-safe_http-Hop läuft nicht über trace_outbound_request()"
    assert calls[0]["hop"] == "pocketbase"
    assert calls[0]["result"][0] == 200
    correlation = result.get("correlation") or result.get("trace_correlation")
    assert correlation, "record.id-Korrelation wurde verworfen"
    assert correlation.get("source") == "pocketbase_record_id"
    assert correlation.get("correlation_id") == "rec-77"


def test_r3_16_02_omniroute_models_hop_evaluates_response(monkeypatch):
    import api_provider as api
    from backend import trace_context as tc

    calls: list[dict] = []

    def _fake_trace(hop, url, call, *, headers=None, payload=None, **kwargs):
        final_headers = dict(headers or {})
        result = call(final_headers, dict(payload or {}))
        calls.append({"hop": hop, "url": url, "headers": final_headers})
        return result, _Correlation("best_effort", "omniroute_request_id", "req-1")

    monkeypatch.setattr(tc, "trace_outbound_request", _fake_trace)
    monkeypatch.setattr(api, "_OMNIROUTE_MODEL_URLS", ("http://127.0.0.1:20128/v1/models",))
    api._MODELS_TTL_CACHE.clear()

    import utils.safe_http as safe_http

    def _safe_request(url, *, timeout=None, max_bytes=None, allowed=None, headers=None, **kwargs):
        assert headers and headers.get("User-Agent") == "ArchonOS"
        return 200, {}, b'{"data":[{"id":"auto/test-model"}]}'

    monkeypatch.setattr(safe_http, "safe_http_request", _safe_request)

    result = api._list_provider_models_uncached("omniroute")

    assert calls, "OmniRoute-/v1/models-Hop läuft nicht über trace_outbound_request()"
    assert calls[0]["hop"] == "omniroute"
    assert calls[0]["url"].endswith("/v1/models")
    assert list(result) == ["auto/test-model"]
    assert result.source == "live"


# ---------------------------------------------------------------------------
# D16-04 — Exception im Dispatch erzeugt einen exportierten ERROR-Span
# ---------------------------------------------------------------------------
def test_r3_16_04_dispatch_finally_finalizes_error_trace(monkeypatch):
    import core_dispatcher as cd
    import backend.concurrency_throttle as throttle
    import backend.scheduling_bulkheads as bulkheads
    import backend.role_budget_engine as budgets
    import backend.semantic_cache as cache
    import backend.otel_tracer as otel
    from backend import trace_context as tc

    finalizations: list[dict] = []
    span_calls: list[dict] = []
    end_calls: list[tuple] = []

    monkeypatch.setattr(
        throttle.concurrency_throttle, "acquire_slot", lambda *a, **k: _async_value("slot")
    )
    monkeypatch.setattr(
        throttle.concurrency_throttle, "release_slot", lambda *a, **k: _async_value(None)
    )
    monkeypatch.setattr(
        bulkheads.scheduling_bulkheads, "acquire",
        lambda *a, **k: _async_value(
            types.SimpleNamespace(granted=True, error_code="", detail="", retry_after_seconds=0)
        ),
    )
    monkeypatch.setattr(bulkheads.scheduling_bulkheads, "release", lambda *a, **k: None)
    monkeypatch.setattr(cd, "_cache_policy_context", lambda *a, **k: ("general", False))
    monkeypatch.setattr(cd, "_resolve_prompt_ref", lambda *a, **k: {})
    monkeypatch.setattr(cache.semantic_cache_manager, "lookup", lambda *a, **k: None)
    monkeypatch.setattr(budgets.budget_bank, "reserve", lambda *a, **k: {"allowed": True, "reservation_id": "res-1"})
    monkeypatch.setattr(budgets.budget_bank, "release", lambda *a, **k: {"released": True})
    monkeypatch.setattr(cd, "_reserve_trajectory_budget_sync", lambda *a, **k: {"allowed": True})
    monkeypatch.setattr(tc, "current_trace_id", lambda: "a" * 32)
    monkeypatch.setattr(tc, "current_span_id", lambda: "b" * 16)
    monkeypatch.setattr(tc, "ensure_trace", lambda *a, **k: None)
    monkeypatch.setattr(otel.tracer, "start_trace", lambda *a, **k: "trace-f9a")
    monkeypatch.setattr(
        otel.tracer, "record_span",
        lambda tr, name, **k: span_calls.append({"trace_id": tr, "name": name, **k}),
    )
    monkeypatch.setattr(
        otel.tracer, "end_trace", lambda tr, status="OK", **k: end_calls.append((tr, status))
    )

    def _finalizer(trace_id, exc, *, parent_span_id=None, agent_id=None, **kwargs):
        finalizations.append({
            "trace_id": trace_id, "exc": exc,
            "parent_span_id": parent_span_id, "agent_id": agent_id,
        })
        return True

    monkeypatch.setattr(otel, "finalize_trace_on_error", _finalizer)

    async def _boom(*args, **kwargs):
        raise RuntimeError("dispatch-impl-exploded")

    monkeypatch.setattr(cd, "_dispatch_to_omniroute_or_container_exec", _boom)

    async def _run():
        with pytest.raises(RuntimeError, match="dispatch-impl-exploded"):
            await cd.dispatch_to_omniroute_or_container("f9a-agent", "F9a", "prompt")

    import asyncio
    asyncio.run(_run())

    assert finalizations, "Exception im Dispatch finalisiert den Trace nicht"
    assert finalizations[-1]["trace_id"] == "trace-f9a"
    assert finalizations[-1]["parent_span_id"] == "b" * 16
    assert finalizations[-1]["agent_id"] == "f9a-agent"
    assert isinstance(finalizations[-1]["exc"], RuntimeError)


def _async_value(value):
    async def _inner():
        return value
    return _inner()


# ---------------------------------------------------------------------------
# Config — echte Schwellen und echte Scrape-Jobs
# ---------------------------------------------------------------------------
def test_r3_f9_watchdog_thresholds_match_15s_sla():
    text = (ROOT / ".env.example").read_text(encoding="utf-8")
    values = {}
    for name in ("AUTOHEAL_WATCHDOG_MAX_AGE_S", "ARCHON_WATCHDOG_MAX_LAST_SEEN_AGE_S"):
        marker = f"{name}="
        line = next(line for line in text.splitlines() if line.startswith(marker))
        values[name] = float(line.split("=", 1)[1].strip())

    assert values["AUTOHEAL_WATCHDOG_MAX_AGE_S"] == values["ARCHON_WATCHDOG_MAX_LAST_SEEN_AGE_S"]
    assert values["AUTOHEAL_WATCHDOG_MAX_AGE_S"] < 15.0
    assert "120 s" not in text.split("AUTOHEAL_WATCHDOG_MAX_AGE_S")[0][-400:]


def test_r3_f9_prometheus_scrapes_chroma_litestream_promtail():
    import yaml

    data = yaml.safe_load((ROOT / "config/prometheus/prometheus.yml").read_text(encoding="utf-8"))
    jobs = {job["job_name"]: job for job in data["scrape_configs"]}
    for name in ("chroma", "litestream", "promtail"):
        assert name in jobs, f"Scrape-Job {name} fehlt"
        targets = jobs[name]["static_configs"][0]["targets"]
        assert targets and ":" in targets[0]


def test_r3_f9_architecture_budget_ratchets_are_measured_and_gate_is_green():
    budget = json.loads((ROOT / "config/architecture_budget.json").read_text(encoding="utf-8"))
    # Limits/Targets sind eingefroren — nur gemessene Ratchets duerfen nachgezogen sein.
    assert budget["limits"]["max_loc_per_module"] == 400
    assert budget["limits"]["target_cycles"] == 0
    assert budget["limits"]["target_passthrough_handlers"] == 0

    proc = subprocess.run(
        [
            sys.executable, "scripts/check_arch_boundaries.py",
            "--root", str(ROOT),
            "--budget", str(ROOT / "config/architecture_budget.json"),
        ],
        cwd=str(ROOT), capture_output=True, text=True, timeout=180,
    )
    assert proc.returncode == 0, (proc.stdout[-3000:], proc.stderr[-1000:])
