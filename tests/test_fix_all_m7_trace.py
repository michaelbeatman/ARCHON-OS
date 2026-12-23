"""M7 (Daten/Vault/Tracing) — Fix-All 29.11.2026.

Echte Produktivfunktionen, monkeypatchte Abhaengigkeiten. Keine Quelltext-
Pruefungen, kein skip/xfail. ROT vor Patch, GRUEN nach Patch.
"""

import asyncio
import contextlib
import glob as globmod
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


class _FakeLock:
    def __init__(self):
        self.released = False

    def release(self):
        self.released = True


# ---------------------------------------------------------------- D03/HIGH
def test_art17_runs_under_cross_process_lock(monkeypatch):
    import backend.process_lock as pl
    import backend.tenant_db_registry as reg

    lock = _FakeLock()
    calls = []

    def fake_lock(name, timeout=0.3):
        calls.append((name, timeout))
        return lock

    monkeypatch.setattr(pl, "try_acquire_loop_lock", fake_lock)
    inner = []

    def fake_inner(subject, tenant_id="default", base_dir=None):
        inner.append((subject, tenant_id))
        return {"ok": True}

    monkeypatch.setattr(reg, "_gdpr_erase_subject_data_unlocked", fake_inner)

    assert reg.gdpr_erase_subject_data("Alice", "t1") == {"ok": True}
    assert calls and calls[0][0] == "gdpr_erase" and calls[0][1] >= 5.0
    assert inner == [("Alice", "t1")]
    assert lock.released is True


def test_art17_refuses_to_run_without_lock(monkeypatch):
    import backend.process_lock as pl
    import backend.tenant_db_registry as reg

    monkeypatch.setattr(pl, "try_acquire_loop_lock", lambda *a, **k: None)
    with pytest.raises(RuntimeError, match="Lock"):
        reg.gdpr_erase_subject_data("Alice", "t1")


def test_snapshot_integrity_gate(tmp_path):
    import backend.tenant_db_registry as reg

    good = tmp_path / "good.db"
    c = sqlite3.connect(good)
    c.execute("CREATE TABLE t (a TEXT)")
    c.commit()
    c.close()
    assert reg._snapshot_integrity_ok(str(good)) is True

    bad = tmp_path / "bad.db"
    bad.write_bytes(b"keine sqlite datenbank")
    assert reg._snapshot_integrity_ok(str(bad)) is False


def test_art17_abort_restores_verified_snapshot(tmp_path, monkeypatch):
    import backend.process_lock as pl
    import backend.tenant_context as tctx
    import backend.tenant_db_registry as reg

    lock = _FakeLock()
    monkeypatch.setattr(pl, "try_acquire_loop_lock", lambda *a, **k: lock)
    monkeypatch.setattr(reg, "REGISTERED_V2_DBS", [])

    db = tmp_path / "tenants" / "t1" / "memory.db"
    db.parent.mkdir(parents=True)
    c = sqlite3.connect(db)
    c.execute("CREATE TABLE people (name TEXT)")
    c.execute("INSERT INTO people VALUES ('Alice')")
    c.commit()
    c.close()

    def resolve(name, tid):
        if name == "memory.db":
            return str(db)
        raise RuntimeError("nicht registriert")

    monkeypatch.setattr(tctx.tenant_context, "resolve_active_db", resolve)
    # agentic_memory.db zeigt sonst auf dieselbe Datei wie memory.db und
    # wuerde im Test denselben DB-Lock erzeugen — hier bewusst ausblenden.
    monkeypatch.setattr(
        reg, "resolve_tenant_db_path",
        lambda name, tid, base_dir=None: str(tmp_path / "absent" / name),
    )

    with pytest.raises(RuntimeError, match="Resolverfehler"):
        reg.gdpr_erase_subject_data("Alice", "t1", base_dir=str(tmp_path))

    c = sqlite3.connect(db)
    rows = c.execute("SELECT name FROM people").fetchall()
    c.close()
    assert rows == [("Alice",)]
    assert lock.released is True


# ---------------------------------------------------------------- D03/MED
def test_obsidian_frontmatter_escapes_title(tmp_path, monkeypatch):
    import yaml

    import core_skills_engine as cse

    # Der Dateiname wird separat gejailt; hier interessiert nur die
    # Frontmatter-Quotierung des rohen Titels.
    monkeypatch.setattr(cse, "safe_filename", lambda name: "note.md")
    skill = cse.ObsidianVaultSkill(vault_dir=str(tmp_path), tenant_id="t1")
    title = 'a"b\nc'
    result = skill.write_obsidian_note(title, "inhalt", tags=["x"])
    assert result["status"] == "success"
    text = Path(result["filepath"]).read_text(encoding="utf-8")
    frontmatter = text.split("---")[1]
    data = yaml.safe_load(frontmatter)
    assert data["title"] == title
    assert set(data) == {"title", "tags", "date"}


def test_spend_reader_uses_ssot_busy_timeout(tmp_path, monkeypatch):
    import backend.agent_router as ar
    import backend.db_paths as dbp
    import archon.core.paths as paths

    db = tmp_path / "state.db"
    db.write_bytes(b"")
    monkeypatch.setattr(paths, "STATE_DB_PATH", str(db))
    monkeypatch.setattr(paths, "HERMES_PROFILES_BASE", str(tmp_path / "leer"))
    monkeypatch.setattr(globmod, "glob", lambda pattern: [])
    monkeypatch.setattr(os.path, "exists", lambda p: str(p) == str(db))

    seen = {}

    class FakeConn:
        def execute(self, *a, **k):
            class Row:
                def fetchone(self):
                    return (1.25,)

            return Row()

        def close(self):
            pass

    def connect(url, uri=False, timeout=None):
        seen["timeout"] = timeout
        return FakeConn()

    monkeypatch.setattr(sqlite3, "connect", connect)

    spend, ok = ar.AgentRouter()._daily_spend_usd()
    assert spend == 1.25 and ok is True
    assert seen["timeout"] == dbp.DB_BUSY_TIMEOUT_S == 5.0


def test_configured_missing_vault_root_fails_closed(monkeypatch):
    import backend.tenant_context as tctx

    monkeypatch.delenv("OBSIDIAN_VAULT_PATH", raising=False)
    monkeypatch.delitem(tctx.sys.modules, "main", raising=False)
    monkeypatch.setenv("OBSIDIAN_VAULT_PATH", str(Path("C:/__m7_vault_missing__")))
    with pytest.raises(RuntimeError, match="Vault"):
        tctx.resolve_vault_root()


# ---------------------------------------------------------------- D07/MED
def test_silent_failure_audit_write_error_is_visible(monkeypatch):
    import archon.core.mission_control as mc
    import archon.core.runtime as rt
    import backend.agent_router as ar

    def fail(*a, **k):
        raise RuntimeError("audit down")

    monkeypatch.setattr(mc, "mc_append_audit_sqlite", fail)
    monkeypatch.setattr(rt, "broadcast_event", lambda *a, **k: None)
    with pytest.raises(RuntimeError, match="audit"):
        ar._audit_silent_failure("run1", ["flag1"])


def test_silent_failure_hitl_broadcast_error_is_visible(monkeypatch):
    import archon.core.mission_control as mc
    import archon.core.runtime as rt
    import backend.agent_router as ar

    def fail(*a, **k):
        raise RuntimeError("broadcast down")

    monkeypatch.setattr(mc, "mc_append_audit_sqlite", lambda *a, **k: None)
    monkeypatch.setattr(rt, "broadcast_event", fail)
    with pytest.raises(RuntimeError, match="broadcast"):
        ar._audit_silent_failure("run1", ["flag1"])


# ---------------------------------------------------------------- D08/MED
def test_number_sequences_use_closing_connection(monkeypatch, tmp_path):
    import backend.db_paths as dbp
    import backend.tenant_context as tctx

    connections = []

    class FakeConn:
        def __init__(self):
            self.closed = False

        def execute(self, sql, params=()):
            class Rows:
                def fetchone(self):
                    return (1,)

                def fetchall(self):
                    return []

            return Rows()

        def commit(self):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            self.close()
            return False

        def close(self):
            self.closed = True

    def connect(path, *a, **k):
        conn = FakeConn()
        connections.append(conn)
        return conn

    monkeypatch.setattr(dbp, "get_db_connection", connect)
    monkeypatch.setattr(
        tctx.tenant_context, "_numbers_db_path", lambda cid: str(tmp_path / (cid + ".db"))
    )
    monkeypatch.setattr(
        tctx.tenant_context, "migrate_legacy_erp_sequences", lambda conn, cid: None
    )
    tctx.tenant_context.get_number_ranges("t1")
    tctx.tenant_context._ensure_number_sequences_table("t1")
    assert len(connections) >= 2
    assert all(c.closed for c in connections)


def test_vacuum_has_deadline_and_always_closes(monkeypatch, tmp_path):
    import backend.db_optimizer as dbo
    import backend.process_lock as pl

    lock = _FakeLock()
    monkeypatch.setattr(pl, "try_acquire_loop_lock", lambda *a, **k: lock)
    db = tmp_path / "ops.db"
    db.write_bytes(b"data")
    monkeypatch.setattr(dbo, "DB_TARGETS", [str(db)])
    monkeypatch.setattr(dbo.glob, "glob", lambda pattern: [])
    monkeypatch.setenv("ARCHON_VACUUM_TIMEOUT_S", "0.01")

    conns = []

    class FakeConn:
        def __init__(self):
            self.progress = None
            self.closed = False

        def set_progress_handler(self, callback, n):
            self.progress = callback

        def execute(self, sql, *a):
            if sql.strip().upper().startswith("VACUUM"):
                assert callable(self.progress), "VACUUM ohne Progress-Handler"
                for _ in range(200):
                    if self.progress():
                        raise sqlite3.OperationalError("VACUUM interrupted: deadline")
                    time.sleep(0.001)
            return self

        def close(self):
            self.closed = True

    def connect(path, timeout=None):
        conn = FakeConn()
        conns.append(conn)
        return conn

    monkeypatch.setattr(dbo.sqlite3, "connect", connect)

    result = dbo.optimize_all_databases()
    assert result["status"] == "error"
    assert conns and conns[0].closed is True
    assert any("VACUUM" in str(d.get("error", "")) for d in result["details"])
    assert lock.released is True


# ---------------------------------------------------------------- D11/MED
def test_router_uses_canonical_truncation_marker(monkeypatch):
    import archon.routers.chat as chat
    import backend.agent_router as ar

    messages = [{"role": "system", "content": "SYSTEM"}]
    messages.append({"role": "user", "content": "ANFANG" + "A" * 4000 + "ENDE"})
    for i in range(20):
        messages.append({"role": "assistant" if i % 2 else "user", "content": f"eintrag-{i}-" + "x" * 200})
    messages.append({"role": "user", "content": "LETZTER"})

    out = ar.AgentRouter()._compress_conversation_window(messages, 3000)
    blob = json.dumps(out, ensure_ascii=False)
    assert "vollständig in" in blob
    assert "[GEKÜRZT:" not in blob
    assert "[... " not in blob
    assert any(chat.is_compaction_summary_turn(m) for m in out)


# ---------------------------------------------------------------- D12/MED
def test_regex_triples_are_not_fabricated_confidence(monkeypatch, tmp_path):
    import backend.knowledge_graph_store as kg

    monkeypatch.setattr(kg, "DB_PATH", str(tmp_path / "kg.db"))
    monkeypatch.setattr(
        kg,
        "_get_cfg",
        lambda: {
            "enabled": True,
            "auto_extract_triples": True,
            "max_traversal_hops": 2,
            "min_confidence": 0.70,
        },
    )
    store = kg.KnowledgeGraphStore()
    result = store.ingest_text("Alice arbeitet bei ACME.")
    assert result["extracted_count"] == 0
    assert store.add_triple("A", "USES", "B", confidence=0.85, verified=False)["stored"] is False
    assert store.query_subgraph("Alice")["edges"] == []


def test_pin_citations_sources_are_typed():
    from archon.routers.memory import MemoryPinCitationsRequest

    good = MemoryPinCitationsRequest(
        response_text="text", sources=[{"doc_id": "doc1", "content_sha256": "abc"}]
    )
    assert good.sources[0].doc_id == "doc1"
    assert good.sources[0].content_sha256 == "abc"
    with pytest.raises((ValidationError, HTTPException)):
        MemoryPinCitationsRequest(response_text="text", sources=["kein dict"])
    with pytest.raises((ValidationError, HTTPException)):
        MemoryPinCitationsRequest(response_text="text", sources=[{"doc_id": "doc1"}])


# ---------------------------------------------------------------- D16/HIGH
@pytest.mark.asyncio
async def test_production_stream_injects_traceparent(monkeypatch):
    import backend.agent_router as ar
    import backend.flightlog_backtester as fb
    import backend.llm_egress_guard as eg
    import backend.provider_circuit_breaker as cb
    import backend.trace_context as tc

    tid = "a" * 32
    active_sid = "b" * 16
    captured = {}

    async def noop_async(*a, **k):
        return None

    class FakeResponse:
        status_code = 200
        headers = {}

        async def aread(self):
            return b""

        async def aiter_lines(self):
            yield 'data: {"choices":[{"delta":{"content":"ok"}}]}'
            yield "data: [DONE]"

    class FakeStream:
        async def __aenter__(self):
            return FakeResponse()

        async def __aexit__(self, *a):
            return False

    class FakeClient:
        def stream(self, method, url, headers=None, json=None, timeout=None):
            captured["headers"] = dict(headers or {})
            captured["url"] = url
            return FakeStream()

    router = ar.AgentRouter()
    monkeypatch.setattr(router, "_enforce_token_guard", lambda m, p, mo, r: (m, mo, r))
    monkeypatch.setattr(router, "_run_compliance_and_classify", lambda a, m, c: c or "internal")
    monkeypatch.setattr(router, "_get_shared_client", lambda: FakeClient())
    monkeypatch.setattr(router, "_finalize_output_guard", lambda text, *a: text)
    monkeypatch.setattr(
        eg, "evaluate_and_gate_llm_dispatch",
        lambda **k: {"data_category": "internal", "zero_egress_active": False},
    )
    monkeypatch.setattr(eg, "enforce_egress_firewall_for_url", lambda *a, **k: None)
    monkeypatch.setattr(eg, "sanitize_llm_endpoint", lambda u: (u, u, "EXTERNAL"))
    monkeypatch.setattr(eg, "sanitize_outbound_llm_payload", lambda p, **k: p)
    monkeypatch.setattr(eg, "audit_dispatch_async", noop_async)
    monkeypatch.setattr(fb, "mirror_flight_event_to_trace", lambda **k: None)
    monkeypatch.setattr(cb.provider_breaker, "allow", lambda key: True)
    monkeypatch.setattr(cb.provider_breaker, "record_success", lambda key: None)
    monkeypatch.setattr("backend.router_steps._issue_execution_receipt", lambda **k: None)

    chunks = []
    with tc.use_trace_context(trace_id=tid, span_id=active_sid):
        async for chunk in router._stream_chat_completion_unreserved(
            messages=[{"role": "user", "content": "hi"}],
            provider="openrouter",
            model="test-model",
            api_keys={"OPENROUTER_API_KEY": "test-only-key"},
        ):
            chunks.append(chunk)

    assert chunks and "ok" in "".join(chunks)
    tp = captured["headers"].get("traceparent", "")
    parts = tp.split("-")
    assert len(parts) == 4 and parts[0] == "00" and parts[1] == tid
    assert len(parts[2]) == 16 and parts[2] != active_sid
    assert parts[3] == "01"


# ---------------------------------------------------------------- D16/MED
def test_otlp_payload_carries_hop_and_verdict():
    import backend.otel_tracer as ot

    tree = {
        "trace_id": "a" * 32,
        "name": "trace",
        "spans": [
            {
                "span_id": "b" * 16,
                "name": "n8n-hop",
                "span_type": "hop",
                "attributes_json": json.dumps(
                    {
                        "archon.hop_name": "n8n",
                        "archon.correlation_verification": "verified",
                        "archon.correlation_source": "n8n",
                        "archon.correlation_id": "corr-1",
                        "archon.parent_span_id": "c" * 16,
                    }
                ),
            }
        ],
    }
    payload = ot.OpenTelemetryTracer()._build_otlp_payload(tree)
    spans = payload["resourceSpans"][0]["scopeSpans"][0]["spans"]
    attrs = {a["key"]: a["value"] for a in spans[0]["attributes"]}
    assert attrs["archon.hop_name"]["stringValue"] == "n8n"
    assert attrs["archon.correlation_verification"]["stringValue"] == "verified"
    assert attrs["archon.correlation_source"]["stringValue"] == "n8n"
    assert attrs["archon.correlation_id"]["stringValue"] == "corr-1"
    assert attrs["archon.parent_span_id"]["stringValue"] == "c" * 16


def test_export_hop_never_invents_parent(monkeypatch):
    import backend.otel_tracer as ot

    tracer = ot.OpenTelemetryTracer()
    monkeypatch.setattr(tracer, "_persisted_root_span_id", lambda tid: "")

    class FakeTC:
        @staticmethod
        def current_span_id():
            return ""

        @staticmethod
        def child_span(*a, **k):
            raise AssertionError("kein Child-Span ohne echten Parent")

        @staticmethod
        def new_ids():
            return ("f" * 32, "d" * 16)

        @staticmethod
        def use_trace_context(trace_id=None, span_id=None, **kwargs):
            @contextlib.contextmanager
            def cm():
                yield (trace_id, span_id)

            return cm()

        @staticmethod
        def inject_headers(base, **kwargs):
            out = dict(base or {})
            out["traceparent"] = f"00-{kwargs.get('trace_id') or 'a' * 32}-{kwargs.get('span_id') or 'd' * 16}-01"
            return out

    headers, hop = tracer._export_hop_headers(
        FakeTC, "a" * 32, {"Content-Type": "application/json"}
    )
    assert hop["parent_span_id"] == ""
    assert headers["traceparent"].startswith("00-" + "a" * 32 + "-")


def test_metrics_count_only_authoritative_llm_spans(monkeypatch, tmp_path):
    import backend.metrics_collector as mc

    db = tmp_path / "memory.db"
    conn = sqlite3.connect(db)
    conn.execute(
        "CREATE TABLE otel_spans (span_type TEXT, status TEXT, total_tokens REAL, "
        "duration_ms REAL, cost_usd REAL, attributes_json TEXT)"
    )
    rows = [
        ("llm", "success", 100, 10.0, 0.01, "{}"),
        ("hop", "success", 999, 1.0, 5.0, "{}"),
        ("gate", "error", 999, 1.0, 5.0, "{}"),
        ("llm", "success", 999, 1.0, 9.0, '{"archon.duplicate_of": "other"}'),
    ]
    conn.executemany("INSERT INTO otel_spans VALUES (?,?,?,?,?,?)", rows)
    conn.commit()
    conn.close()
    monkeypatch.setattr(mc, "get_memory_db", lambda: str(db))

    telemetry = mc.MetricsCollector()._get_execution_and_telemetry()
    assert telemetry["total_dispatches"] == 1
    assert telemetry["successful_dispatches"] == 1
    assert telemetry["failed_dispatches"] == 0
    assert telemetry["total_tokens"] == 100
    assert telemetry["daily_cost_est_usd"] == 0.01

    conn = sqlite3.connect(db)
    conn.execute("UPDATE otel_spans SET cost_usd = 0 WHERE span_type = 'llm' AND cost_usd = 0.01")
    conn.commit()
    conn.close()
    telemetry = mc.MetricsCollector()._get_execution_and_telemetry()
    assert telemetry["daily_cost_est_usd"] == 0.0
    assert telemetry["cost_verified"] is False
