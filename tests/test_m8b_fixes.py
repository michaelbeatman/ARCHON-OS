"""M8b regression tests (red before patch, green after).

Scope: auth-gate service-token scope, truthful trace correlation, production
hop propagation, one LLM span per call, n8n W3C propagator, shutdown WAL
checkpoints, autoheal grace window and chaos restart SLA evidence.
"""
from __future__ import annotations

import hashlib
import hmac
import importlib.util
import json
import os
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List

import pytest
from fastapi.responses import JSONResponse

ROOT = Path(__file__).resolve().parents[1]


def _load_script(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _request(path: str, headers: Dict[str, str], user: Dict[str, Any] | None = None):
    return SimpleNamespace(
        url=SimpleNamespace(path=path),
        method="GET",
        headers=headers,
        cookies={},
        state=SimpleNamespace(user=user or {}),
    )


def _deps(checker):
    from archon.middleware.auth_gate import AuthGateDeps

    return AuthGateDeps(
        request_has_service_token=checker,
        auth_unavailable_response=lambda: JSONResponse(status_code=503, content={}),
        auth_public_exact=set(),
        auth_public_prefixes=(),
        auth_api_prefixes=("/api/",),
        auth_protected_prefixes=(),
    )


# ---------------------------------------------------------------- F1 auth scope


def test_m8b_audit_export_passes_required_scope_to_service_token_check():
    from archon.middleware import auth_gate

    seen: List[str] = []

    def checker(_request, required_scope=""):
        seen.append(required_scope)
        return required_scope == "admin_full"

    result = auth_gate._guard_audit_export(
        _request("/api/operations/gdpr/audit-log", {"X-Tenant-Id": "t1", "X-Archon-Service-Token": "svc"}),
        _deps(checker),
    )
    assert result is None, result
    assert seen == ["admin_full"], "Ingress-Guard muss den geprüften Scope explizit verlangen"


def test_m8b_audit_export_rejects_forged_hmac_scope_proof():
    from archon.middleware import auth_gate

    token = "svc-m8b-token"
    proof = hmac.new(token.encode(), b"audit_export:read", hashlib.sha256).hexdigest()
    headers = {
        "X-Tenant-Id": "t1",
        "X-Archon-Service-Token": token,
        "X-Archon-Service-Scope": "audit_export:read",
        "X-Archon-Service-Scope-Proof": proof,
    }
    # Nur ein Claim-Token mit admin_full ist gültig; die HMAC-Quittung ist
    # vom Tokeninhaber selbst erzeugbar und kein Scope-Nachweis.
    result = auth_gate._guard_audit_export(
        _request("/api/operations/gdpr/audit-log", headers),
        _deps(lambda _req, required_scope="": required_scope == "read_only"),
    )
    assert result is not None and result.status_code == 403, result


# -------------------------------------------------------- F2 trace truth / UI


def _trace_tree(*correlations):
    def span(sid: str, parent: str, verification: str | None):
        attrs = {"archon.hop_name": "n8n"} if verification is not None else {}
        if verification is not None:
            attrs["archon.correlation_verification"] = verification
        return {
            "span_id": sid,
            "parent_span_id": parent,
            "name": "hop.n8n",
            "span_type": "hop",
            "status": "OK",
            "attributes_json": json.dumps(attrs),
        }

    root = {"span_id": "a" * 16, "parent_span_id": "", "name": "root", "span_type": "root",
            "status": "OK", "attributes_json": "{}"}
    spans = [root] + [span(f"{i + 1:016x}", "a" * 16, v) for i, v in enumerate(correlations)]
    return {"trace_id": "b" * 32, "spans": spans, "orphans": []}


def test_m8b_trace_complete_requires_verified_hops():
    from backend import trace_bridge

    chain = trace_bridge.build_error_chain(_trace_tree("verified", "missing"))
    assert chain["complete"] is False, "Ein Hop ohne Korrelation darf nicht 'complete' sein"
    assert chain["tree_complete"] is True, "Orphan-Freiheit ist getrennt zu melden"
    assert chain["correlation_state"] == "best_effort"
    assert chain["verified_hops"] == 1


def test_m8b_trace_complete_with_all_hops_verified():
    from backend import trace_bridge

    chain = trace_bridge.build_error_chain(_trace_tree("verified", "verified"))
    assert chain["complete"] is True
    assert chain["tree_complete"] is True
    assert chain["correlation_state"] == "verified"


def test_m8b_trace_chain_without_hops_is_not_complete():
    from backend import trace_bridge

    chain = trace_bridge.build_error_chain({"trace_id": "c" * 32, "spans": [], "orphans": []})
    assert chain["complete"] is False
    assert chain["correlation_state"] == "missing"


def test_m8b_chat_engine_has_three_correlation_states_and_bumped_cache_buster():
    js = (ROOT / "static" / "js" / "chat_engine.js").read_text(encoding="utf-8")
    html = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
    assert "Korrelation verifiziert" in js
    assert "Best-Effort-Korrelation" in js
    assert "Keine Korrelation" in js
    assert "correlation_state" in js
    assert "/static/js/chat_engine.js?v=2026112901" in html


# --------------------------------------------- F3 production hop propagation


def test_m8b_production_hop_observes_response_correlation(tmp_path, monkeypatch):
    from backend import otel_tracer, trace_context as tc

    tracer = otel_tracer.OpenTelemetryTracer(db_path=str(tmp_path / "m8b_hops.db"))
    monkeypatch.setattr(otel_tracer, "tracer", tracer)
    tc.start_trace()
    with tc.child_span() as (tid, sid, parent):
        # Der Produktionspfad injiziert traceparent via inject_headers(); der
        # Antwort-Hop muss read_inbound() auswerten und einen Korrelations-Span
        # schreiben — nicht nur in Tests.
        headers = tc.inject_headers({"X-Test": "1"})
        assert tc.current_span_id() == sid
    assert parent  # echte Parent-Kante, keine erfundene ID
    child_sid = "d" * 16
    correlation = tc.observe_outbound_response(
        "http://n8n:5678/webhook/archon",
        headers,
        {"traceparent": tc.format_traceparent(tid, child_sid, True)},
        {"executionId": "exec-1"},
    )
    assert correlation.verification == "verified", correlation.source
    tree = tracer.get_trace_tree(tid)
    assert tree is not None
    matching = [
        s for s in tree["spans"]
        if json.loads(s.get("attributes_json") or "{}").get("archon.correlation_verification") == "verified"
    ]
    assert matching, "Kein verifizierter Hop-Span im Produktiv-Tracer"
    assert "archon.correlation_verification" in json.dumps(matching[0]["attributes_json"])
    assert any(s.get("parent_span_id") == sid for s in matching)


def test_m8b_production_hop_probe_wraps_httpx(monkeypatch):
    from backend import trace_context as tc

    try:
        import httpx
    except ImportError:
        pytest.skip("httpx nicht installiert")
    original = httpx.AsyncClient.request
    monkeypatch.setattr(httpx.AsyncClient, "request", original)
    assert tc.install_production_hop_probe() is True
    assert getattr(httpx.AsyncClient.request, "__archon_hop_probe__", False), (
        "Produktivprobe muss den echten HTTP-Client instrumentieren"
    )
    assert tc.install_production_hop_probe() is True  # idempotent


# ------------------------------------------------------ F4 one LLM span/call


def test_m8b_end_trace_counts_duplicate_llm_span_once(tmp_path):
    from backend.otel_tracer import OpenTelemetryTracer

    tracer = OpenTelemetryTracer(db_path=str(tmp_path / "m8b_llm.db"))
    tid = tracer.start_trace("dispatch")
    for _ in range(2):
        tracer.record_span(
            tid, name="llm.agent", span_type="llm", agent_id="agent", model="m",
            input_tokens=100, output_tokens=20, cost_usd=0.5,
        )
    tracer.end_trace(tid)
    with tracer._get_conn() as conn:
        row = conn.execute(
            "SELECT total_tokens, total_cost_usd FROM otel_traces WHERE trace_id=?", (tid,)
        ).fetchone()
    assert row[0] == 120, "Token eines LLM-Calls dürfen nicht doppelt gezählt werden"
    assert row[1] == pytest.approx(0.5)
    tree = tracer.get_trace_tree(tid)
    llm_spans = [s for s in tree["spans"] if str(s.get("name") or "").startswith("llm.")]
    assert len(llm_spans) == 1
    payload = tracer._build_otlp_payload(tree)
    otlp_llm = [s for s in payload["resourceSpans"][0]["scopeSpans"][0]["spans"]
                if str(s.get("name") or "").startswith("llm.")]
    assert len(otlp_llm) == 1


# ------------------------------------------------ F5 n8n W3C OTel propagator


def test_m8b_n8n_propagates_w3c_tracecontext():
    text = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    lines = text.splitlines()
    start = next(i for i, line in enumerate(lines) if line == "  n8n:")
    end = next(
        (i for i in range(start + 1, len(lines))
         if lines[i] and not lines[i].startswith(" ")),
        len(lines),
    )
    block = "\n".join(lines[start:end])
    assert "N8N_OTEL_TRACES_INJECT_OUTBOUND=on" in block
    assert "OTEL_PROPAGATORS=tracecontext" in block


def test_m8b_collector_filters_duplicate_llm_spans():
    text = (ROOT / "config" / "otel-collector-config.yml").read_text(encoding="utf-8")
    assert "archon.duplicate_of" in text
    assert "tracecontext" in text


# ----------------------------------------------------- F6 shutdown checkpoints


def test_m8b_shutdown_flushes_consolidated_and_tenant_dbs(tmp_path, monkeypatch):
    import backend.db_paths as db_paths
    from backend import graceful_shutdown_coordinator as gsc

    data = tmp_path / "data"
    (data / "tenants" / "t1").mkdir(parents=True)
    for path in (
        data / "ops.db", data / "business.db", data / "memory.db",
        data / "tenants" / "t1" / "erp.db", data / "tenants" / "t1" / "ops.db",
    ):
        import sqlite3
        with sqlite3.connect(path) as conn:
            conn.execute("CREATE TABLE t (id INTEGER)")

    monkeypatch.setattr(gsc, "WORKSPACE_DIR", str(tmp_path))
    monkeypatch.setattr(db_paths, "APP_DATA_DIR", str(data))
    monkeypatch.setattr(
        db_paths, "resolve_db", lambda name: str(data / str(name)), raising=False
    )
    import backend.async_write_batcher as awb

    monkeypatch.setattr(awb, "async_write_batcher", SimpleNamespace(flush=lambda: {"status": "ok"}))

    result = gsc.GracefulShutdownCoordinator().flush_all_databases()
    flushed = {str(p) for p in result["flushed_databases"]}
    for expected in ("ops.db", "business.db", "memory.db", "erp.db"):
        assert any(name == expected for name in flushed), f"{expected} fehlt im WAL-Flush: {result}"
    assert result["errors"] == [], result["errors"]


# -------------------------------------------------------- F7 autoheal timeout


def test_m8b_autoheal_stop_grace_covers_checkpoint_window(monkeypatch):
    monkeypatch.delenv("AUTOHEAL_STOP_GRACE_S", raising=False)
    module = _load_script("archon_autoheal_m8b", "archon_autoheal.py")
    assert module.STOP_GRACE_S >= 20, "SIGTERM-Fenster muss die Checkpoint-Kette überdauern"
    calls = []
    monkeypatch.setattr(module, "docker_request", lambda method, path, payload=None: calls.append((method, path)) or {})
    assert module._do_restart() is True
    stop = [c for c in calls if c[1].startswith("/containers/") and "/stop" in c[1]]
    assert len(stop) == 1 and int(stop[0][1].split("t=")[1]) >= 20, calls


def test_m8b_compose_autoheal_enforces_stop_grace():
    text = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert "AUTOHEAL_STOP_GRACE_S=${AUTOHEAL_STOP_GRACE_S:-20}" in text


# ---------------------------------------------------------- F8 chaos SLA truth


def test_m8b_chaos_restart_requires_observed_target_outage(tmp_path, monkeypatch):
    module = _load_script("chaos_tester_m8b", "chaos_tester.py")
    tester = module.ArchonChaosTester(dry_run=False)
    monkeypatch.setattr(module, "trigger_restart", lambda client, name: None)
    monkeypatch.setattr(module, "wait_for_livez", lambda clock, check, **kw: clock())
    client = SimpleNamespace(
        request=lambda *a, **kw: b"[]",
        container_json=lambda name: json.dumps({"State": {"Status": "running"}}).encode(),
    )
    monkeypatch.setattr(
        "utils.docker_client.DockerAdminClient", lambda: client, raising=True
    )
    result = tester.test_simulated_container_restart(
        "hermes-dashboard-proxy", clock=lambda: 1000.0, probe=lambda: True,
        outage_wait_s=0.0,
    )
    assert result["status"] == "failed", "Ein nie ausgefallener Zielcontainer beweist keine SLA"
    assert "outage" in str(result.get("reason", "")) or "ausfall" in str(result.get("reason", "")).lower()
    assert "archon-os" not in result.get("livez_url", "")


def test_m8b_chaos_probe_url_derived_from_target_container():
    module = _load_script("chaos_tester_url_m8b", "chaos_tester.py")
    url = module.livez_url_for_container("hermes-dashboard-proxy")
    assert "hermes" in url and url.endswith("/livez")
