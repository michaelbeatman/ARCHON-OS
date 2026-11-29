"""M10 negative/positive regression tests (red before the fixes, green after).

Each test names the original gap finding [Dxx] from m10_gap_findings.md.
Only targeted tests — the full suite is not part of this module.
"""
from __future__ import annotations

import asyncio
import base64
import importlib
import inspect
import json
import os
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


# ---------------------------------------------------------------- F01 guardian
def test_f01_cache_clear_without_file_is_not_success(monkeypatch):
    mod = importlib.import_module("archon.routers.guardian")
    ticks = []
    monkeypatch.setattr(mod, "os", __import__("os"))
    monkeypatch.setattr(mod.os.path, "exists", lambda p: False)
    monkeypatch.setattr(mod, "add_ticker", lambda *a, **k: ticks.append((a, k)))
    res = mod.api_clear_guardian_cache()
    assert res.get("cleared") is False, res
    assert res.get("status") in ("not_configured", "error"), res
    assert res.get("files") == [], res
    assert ticks == [], ticks


def test_f01_cache_clear_with_oserror_reports_error(monkeypatch):
    mod = importlib.import_module("archon.routers.guardian")
    ticks = []
    monkeypatch.setattr(mod.os.path, "exists", lambda p: True)
    import builtins

    monkeypatch.setattr(
        builtins,
        "open",
        lambda *a, **k: (_ for _ in ()).throw(OSError("disk full")),
    )
    monkeypatch.setattr(mod, "add_ticker", lambda *a, **k: ticks.append((a, k)))
    res = mod.api_clear_guardian_cache()
    assert res.get("cleared") is False
    assert res.get("status") == "error"
    assert ticks == []


# ---------------------------------------------------------------- F02 watchdog
def test_f02_no_keywords_means_no_evidence_and_no_signal():
    from backend.watchdog_radar_v2 import score_signal_relevance

    res = score_signal_relevance("A", "B", [])
    assert res.get("score") is None, res
    assert res["is_signal"] is False, res
    assert res.get("reason") == "no_keywords_no_evidence", res
    assert res.get("matched_keywords") == 0, res


def test_f02_with_keywords_keeps_real_scoring():
    from backend.watchdog_radar_v2 import score_signal_relevance

    res = score_signal_relevance("AI Markt", "AI Markt waechst", ["AI", "Markt"])
    assert res["score"] == pytest.approx(1.0)
    assert res["is_signal"] is True


# ---------------------------------------------------------------- F03 taint (M6)
def test_f03_parent_taint_is_inherited_by_child_session_is_already_fixed(monkeypatch):
    from archon.core.delegation import _inherit_parent_taint
    from backend import session_taint_guard as guard

    calls = []
    monkeypatch.setattr(
        guard, "mark_session_tainted", lambda sid, **kw: calls.append((sid, kw))
    )
    reason = _inherit_parent_taint("parent-session", "child-session", "tainted")
    assert reason is not None
    assert calls and calls[0][0] == "child-session", calls
    src = _src("archon/core/delegation.py")
    assert "_inherit_parent_taint(" in src and "CHILD_TAINT_UNAVAILABLE" in src


# ---------------------------------------------------------------- F04 typed body
def test_f04_handoff_endpoint_uses_typed_body():
    mod = importlib.import_module("archon.routers.mesh")
    route = next(r for r in mod.router.routes if getattr(r, "path", "") == "/api/handoff/create")
    body_params = getattr(route.dependant, "body_params", [])
    assert body_params, "handoff route has no Pydantic body parameter"
    assert body_params[0].field_info.annotation is mod.HandoffCreateRequest


# ---------------------------------------------------------------- F05 jitter
def test_f05_webhook_retry_uses_jitter_and_retry_after(monkeypatch):
    mod = importlib.import_module("scripts.mcp_n8n_driver")
    driver_cls = mod.N8nMcpDriver if hasattr(mod, "N8nMcpDriver") else None
    assert driver_cls is not None
    assert "random.uniform" in _src("scripts/mcp_n8n_driver.py"), "retry sleep is deterministic"


# ---------------------------------------------------------------- F06 searxng SSRF
def test_f06_searxng_uses_safe_http(monkeypatch):
    import research_engine as re

    calls = []
    monkeypatch.setattr(
        re.urllib.request,
        "urlopen",
        lambda *a, **k: (_ for _ in ()).throw(AssertionError("raw urlopen must not be used")),
    )
    import utils.safe_http as sh

    def fake_safe(url, **kwargs):
        calls.append((url, kwargs))
        return 200, {}, json.dumps({"results": [{"title": "T", "content": "C", "url": "https://example.org/x"}]}).encode("utf-8")

    monkeypatch.setattr(sh, "safe_http_request", fake_safe)
    res = re.search_searxng("query", "http://localhost:8888")
    assert calls, "safe_http_request was never called"
    assert res and res[0]["url"] == "https://example.org/x"


def test_f06_searxng_blocks_credentials_and_metadata(monkeypatch):
    import research_engine as re

    monkeypatch.setattr(
        re.urllib.request,
        "urlopen",
        lambda *a, **k: (_ for _ in ()).throw(AssertionError("raw urlopen must not be used")),
    )
    assert re.search_searxng("q", "http://user:pw@localhost:8888") == []
    assert re.search_searxng("q", "http://169.254.169.254/latest/meta-data") == []


# ---------------------------------------------------------------- F07 playbooks
def test_f07_playbook_task_is_tracked(monkeypatch):
    import archon.routers.playbooks as pb

    spawned = {}

    def fake_spawn(coro, name=""):
        spawned["coro"] = coro
        spawned["name"] = name
        coro.close()
        return None

    monkeypatch.setattr(pb, "require_admin_or_503", lambda request: None, raising=False)
    monkeypatch.setattr(pb, "spawn", fake_spawn, raising=False)
    monkeypatch.setattr(
        pb.playbooks_engine, "run_playbook", lambda pid, variables=None: {"id": "run-1"}
    )
    req = object()
    res = asyncio.run(pb.run_playbook(req, "pb-1", pb.PlaybookRunRequest(execute=True)))
    assert res["status"] == "success"
    assert "coro" in spawned, "fire-and-forget task is not registered"
    assert "pb-1" in spawned["name"]


# ---------------------------------------------------------------- F08 telemetry
def test_f08_docker_failure_is_unknown_not_zero(monkeypatch):
    mod = importlib.import_module("archon.routers.telemetry")
    monkeypatch.setitem(mod._TELEMETRY_CACHE, "ts", 0.0)
    monkeypatch.setitem(mod._TELEMETRY_CACHE, "containers", 0)
    import subprocess
    import urllib.request

    monkeypatch.setattr(
        subprocess,
        "run",
        lambda *a, **k: (_ for _ in ()).throw(OSError("docker down")),
    )
    monkeypatch.setattr(
        urllib.request,
        "urlopen",
        lambda *a, **k: (_ for _ in ()).throw(OSError("proxy down")),
    )
    assert mod._count_running_containers() is None


# ---------------------------------------------------------------- F09 templates
def test_f09_fabric_fallback_is_marked(monkeypatch):
    mod = importlib.import_module("archon.routers.templates")
    monkeypatch.setattr(
        mod,
        "_load_fabric_patterns_data",
        lambda: [{"id": "m10", "name_de": "Muster", "purpose": "Zweck", "raw_path": "p/system.md"}],
    )
    import urllib.request

    monkeypatch.setattr(
        urllib.request,
        "urlopen",
        lambda *a, **k: (_ for _ in ()).throw(OSError("offline")),
    )
    res = mod.get_fabric_pattern_detail("m10")
    assert res.get("fallback_used") is True, res


# ---------------------------------------------------------------- F10 price SSOT
def test_f10_fallback_price_is_marked_unverified(monkeypatch, caplog):
    import backend.llm_kernel as lk
    import backend.llm_prices as prices

    monkeypatch.setattr(
        prices,
        "get_llm_prices",
        lambda: (_ for _ in ()).throw(RuntimeError("price SSOT offline")),
    )
    cost = lk.estimate_model_cost_usd("gpt-4o", 1000, 1000)
    assert cost > 0
    assert lk.cost_unverified() is True, "fallback price was signed as verified"
    assert "price SSOT" in caplog.text or "Preis-SSOT" in caplog.text


def test_f10_live_price_clears_unverified(monkeypatch):
    import backend.llm_kernel as lk
    import backend.llm_prices as prices

    monkeypatch.setattr(
        prices,
        "get_llm_prices",
        lambda: {"status": "ok", "prices": {"gpt-4o": {"prompt_1m": 1.0, "completion_1m": 2.0}}},
    )
    cost = lk.estimate_model_cost_usd("gpt-4o", 1_000_000, 1_000_000)
    assert cost == pytest.approx(3.0)
    assert lk.cost_unverified() is False


# ---------------------------------------------------------------- F11 heartbeat
def test_f11_lease_renew_runs_in_thread(monkeypatch):
    mod = importlib.import_module("backend.dag_persistence")
    monkeypatch.setattr(mod, "HEARTBEAT_INTERVAL_SEC", 0.01)
    started = threading.Event()
    release = threading.Event()

    class Kernel:
        def renew(self, run_id, token, ttl_seconds=None):
            started.set()
            release.wait(2.0)
            return True

    async def scenario():
        guard = mod._LeaseGuard()
        task = asyncio.create_task(mod._lease_heartbeat("r", Kernel(), "t", guard))
        await asyncio.to_thread(started.wait, 1.0)
        tick = asyncio.create_task(asyncio.sleep(0.05))
        await asyncio.wait_for(tick, timeout=0.5)  # blocks if renew runs in the loop
        release.set()
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        assert not guard.lost.is_set()

    asyncio.run(scenario())


# ---------------------------------------------------------------- F12 chat caps
def test_f12_attachment_read_is_capped():
    mod = importlib.import_module("archon.routers.chat")
    helper = getattr(mod, "_read_attachment_capped", None)
    assert helper is not None, "no bounded attachment reader"
    import tempfile

    with tempfile.NamedTemporaryFile(delete=False) as fh:
        fh.write(b"A" * 1000)
        path = fh.name
    try:
        payload, truncated = helper(path, max_bytes=16)
        assert len(payload) <= 16
        assert truncated is True
        assert base64.b64encode(payload)
    finally:
        os.unlink(path)
    assert "asyncio.to_thread" in _src("archon/routers/chat.py")


# ---------------------------------------------------------------- F13 batcher
def test_f13_batcher_has_hard_buffer_cap(monkeypatch):
    mod = importlib.import_module("backend.async_write_batcher")
    monkeypatch.setattr(
        mod,
        "_get_cfg",
        lambda: {"enabled": True, "batch_size": 100, "flush_interval_seconds": 999, "max_queue_size": 2},
    )
    monkeypatch.setattr(mod, "HARD_MAX_BUFFER", 100)
    b = object.__new__(mod.AsyncWriteBatcher)
    b._lock = threading.Lock()
    from collections import deque

    b._buffer = deque()
    b._total_enqueued = 0
    b._total_flushed_events = 0
    b._total_batch_commits = 0
    b._last_flush_time = 0.0
    b._persisted_by_db = {}
    b._persisted_in_db = 0
    b._drain_lock = threading.Lock()
    b._drain_loop = None
    b._drain_thread = None
    b._drain_wakeup = None
    b._stopped = True
    b._spooled_events = 0

    statuses = []
    for _ in range(2000):
        statuses.append(b.enqueue("t", "s", {"x": 1}))
    assert any(s.get("enqueued") is False for s in statuses), "unbounded RAM buffer"
    assert len(b._buffer) <= 100, len(b._buffer)


def test_f13_failed_batches_are_spooled(monkeypatch, tmp_path):
    mod = importlib.import_module("backend.async_write_batcher")
    assert "_spool_failed_events" in _src("backend/async_write_batcher.py"), "no durable spool for failed batches"
    assert "failed_events" in _src("backend/async_write_batcher.py")


# ---------------------------------------------------------------- F14/F15 throttle
def test_f14_duplicate_task_ids_release_the_explicit_slot(monkeypatch):
    mod = importlib.import_module("backend.concurrency_throttle")
    monkeypatch.setattr(mod, "get_concurrency_config", lambda: {"max_concurrent_agents": 4})
    monkeypatch.setattr(mod, "_cached_backpressure", lambda: {"backpressure_active": False})

    async def scenario():
        th = mod.PriorityConcurrencyThrottle().__class__.__new__(mod.PriorityConcurrencyThrottle)
        mod.PriorityConcurrencyThrottle.__init__(th)
        first = await th.acquire_slot("a", "dup")
        second = await th.acquire_slot("b", "dup")
        assert first and second
        assert len(th._active_slots) == 2
        await th.release_slot("dup", slot_key="dup#2")
        assert set(th._active_slots) == {"dup"}, th._active_slots

    asyncio.run(scenario())


def test_f15_status_snapshot_has_async_variant():
    mod = importlib.import_module("backend.concurrency_throttle")
    th = mod.PriorityConcurrencyThrottle()
    assert callable(getattr(th, "get_status_async", None))
    mesh = importlib.import_module("archon.routers.mesh")
    route = next(r for r in mesh.router.routes if getattr(r, "path", "") == "/api/concurrency/status")
    assert inspect.iscoroutinefunction(route.endpoint)
    assert "get_status_async" in _src("archon/routers/mesh.py")


# ---------------------------------------------------------------- F16 badge timeout
def test_f16_version_badge_fetches_have_abort_timeout():
    src = _src("static/js/archon_version_badge.js")
    assert src.count("AbortSignal.timeout") >= 2, "no timeout on badge fetches"
    assert "TimeoutError" in src, "timeout is not visible to the user"


# ---------------------------------------------------------------- F22 delegation crypto
def test_f22_correlation_fields_are_always_signed(monkeypatch):
    import archon.core.delegation_crypto as dc

    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "m10-test-key")
    payload = {
        "tenant_id": "t", "project_id": "p", "task_id": "x", "ziel_agent": "a",
        "auftrag": "o", "trace_id": "tr", "span_id": "sp", "traceparent": "00-tr-sp-01",
        "tracestate": "vendor=1", "session_id": "s", "budget_remaining_tokens": 1,
    }
    sig = dc.sign_delegation_payload(payload)
    tampered = dict(payload)
    for key in ("span_id", "traceparent", "tracestate"):
        tampered.pop(key, None)
    assert dc.verify_delegation_payload({**tampered, "payload_signature": sig}) is False


# ---------------------------------------------------------------- F25 SOUL negative scope
def test_f25_soul_negative_scope_survives_compact_cap():
    from archon.core.delegation_identity import active_soul_tier_text

    text = active_soul_tier_text("qa_test_engineer", "compact", max_chars=1200)
    assert "ARCHON_NEGATIVE_SCOPE" in text, "SOUL-internal negative scope was truncated away"


# ---------------------------------------------------------------- F26 role count SSOT
def test_f26_word_manual_uses_profile_count():
    src = _src("scripts/generate_word_manual.py")
    profiles = json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
    assert "_PROFILE_COUNT" in src, "document generator hardcodes the role count"
    assert "alle 54 Spezialisten-Profile" not in src
    assert "54 Autonome Spezialisten-Rollen" not in src
    assert len(profiles) == 72


# ---------------------------------------------------------------- F27 OTel attributes
def test_f27_prompt_version_and_canary_reach_span_attributes():
    import backend.llm_kernel as lk

    helper = getattr(lk, "_prompt_span_attributes", None)
    assert helper is not None
    ref = {
        "version": "v3", "prompt_version": "v3", "prompt_hash": "abc",
        "is_canary": True, "canary": True,
    }
    attrs = helper(ref)
    assert attrs["archon.prompt_version"] == "v3"
    assert attrs["archon.prompt_hash"] == "abc"
    assert attrs["archon.canary"] is True
    src = _src("backend/llm_kernel.py")
    assert src.count("_prompt_span_attributes(") >= 3, "span calls do not propagate prompt metadata"

# ---------------------------------------------------------------- F24 authority (M5)
def test_f24_org_approval_authority_is_wired():
    src = _src("archon/routers/decisions.py")
    assert "get_approval_authority_ids" in src
    assert "_decision_authority_check(von)" in src
    assert "decision_authority_violation" in src

