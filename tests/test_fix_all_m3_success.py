"""M3 (Fix-All 29.11.2026): Scheinerfolg-/Metrik-Funde — echte Produktivfunktionen.

ROT zuerst, danach Patches NUR in den M3-Dateien. Kein Full-Suite-Lauf.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import sys
import types
from pathlib import Path

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]


def _fake_module(**attrs):
    return types.SimpleNamespace(**attrs)


# ---------------------------------------------------------------------------
# D01 — Notebook: score 1.0 ohne Treffer + "verifiziert"-Notiz
# ---------------------------------------------------------------------------

def test_m3_notebook_no_hit_has_no_fake_score_or_citation():
    from utils.notebook_engine import perform_grounded_retrieval

    nb = {"sources": [{
        "title": "Andere Doku", "filename": "other.pdf",
        "chunks": [{"text": "Vollkommen anderes Thema ohne jeden Suchbegriff.", "page": 1}],
    }]}
    chunks, citations = perform_grounded_retrieval(nb, "Quantenphysik")
    assert chunks == []
    assert citations == []


def test_m3_notebook_query_without_hits_is_unverified(tmp_path, monkeypatch):
    import utils.notebook_engine as ne

    store = tmp_path / "notebooks.json"
    store.write_text(json.dumps({
        "nb1": {"id": "nb1", "name": "NB", "sources": [{"title": "A"}], "chat_history": []}
    }), encoding="utf-8")
    monkeypatch.setattr(ne, "NOTEBOOKS_FILE", str(store))

    async def fake_llm(_prompt, chunks, _citations):
        assert chunks == []
        return "Echte LLM-Antwort ohne Beleg"

    monkeypatch.setattr(ne, "generate_grounded_llm_response", fake_llm)
    res = asyncio.run(ne.query_notebook("nb1", "Frage ohne Treffer"))
    assert res["citations"] == []
    assert res["status"] == "unverified"
    assert res["verified"] is False
    assert res["data_sufficient"] is False


def test_m3_notebook_note_without_hits_is_not_verified(tmp_path, monkeypatch):
    import utils.notebook_engine as ne

    monkeypatch.setattr(ne, "get_notebook", lambda _id: {"name": "Test-Notebook"})
    monkeypatch.setattr(ne, "resolve_vault_path", lambda: str(tmp_path))

    res = ne.save_to_obsidian("nb1", "frage ohne treffer", "antwort", "", verified=False)
    note = Path(res["file_path"]).read_text(encoding="utf-8")
    assert "Quellenbasiert verifiziert" not in note
    assert "unverified" in note.lower()
    assert res["verified"] is False


# ---------------------------------------------------------------------------
# D01 — Dossier: hartcodierte Zahlen / success ohne Zähler
# ---------------------------------------------------------------------------

def _patch_dossier(monkeypatch, tmp_path, counter):
    import backend.system_dossier_generator as d

    class FakeBridge:
        vault_path = str(tmp_path)

        def get_user_profile(self):
            return {}

    (tmp_path / "docs").mkdir(exist_ok=True)
    monkeypatch.setattr("local_memory_bridge.LocalMemoryBridge", FakeBridge)
    monkeypatch.setattr(
        "backend.system_diagnostics.get_system_health_score",
        lambda: {"health_score": 90, "status_label": "Gut"},
    )
    monkeypatch.setattr(d, "_count_backend_routes", counter, raising=False)
    monkeypatch.setattr(d, "WORKSPACE_DIR", str(tmp_path))
    return d


def test_m3_dossier_without_counter_is_unverified(tmp_path, monkeypatch):
    d = _patch_dossier(monkeypatch, tmp_path, lambda: None)
    res = d.generate_system_dossier()
    assert res["status"] == "unverified"
    assert res["verified"] is False
    text = (tmp_path / "docs" / "SYSTEM_ARCHITEKTUR_MASTER.md").read_text(encoding="utf-8")
    assert "nicht geprüft" in text
    assert "368 Backend-Routen" not in text


def test_m3_dossier_route_count_is_measured(tmp_path, monkeypatch):
    d = _patch_dossier(monkeypatch, tmp_path, lambda: 4242)
    d.generate_system_dossier()
    text = (tmp_path / "docs" / "SYSTEM_ARCHITEKTUR_MASTER.md").read_text(encoding="utf-8")
    assert "4242 Backend-Routen" in text


# ---------------------------------------------------------------------------
# D01 — Override-Score 100 / Health-Score / Restore-Historie / payload_hygiene
# ---------------------------------------------------------------------------

def test_m3_review_override_does_not_invent_score(monkeypatch):
    import backend.operations_review as orv

    class Conn:
        def execute(self, *_a, **_k):
            return self

        def fetchone(self):
            return {"created_by": "alice", "status": "review"}

        def commit(self):
            pass

        def close(self):
            pass

    deps = orv.ReviewDeps(
        get_kanban_connection=lambda maintenance=False: Conn(),
        load_kanban_meta=lambda: {"tasks": {}},
        load_profiles_map=lambda: {},
        current_quality_review=lambda tid: {
            "status": "changes_requested", "reviewer_id": "alice", "score": 0,
        },
        task_created_by=lambda tid: "alice",
        task_status=lambda tid: "review",
        require_four_eyes_override=lambda **kw: {"proof": "ok"},
    )
    captured = {}

    def apply(mutator):
        meta = mutator({"tasks": {}})
        captured.update(meta)
        return meta

    monkeypatch.setattr("backend.kanban_sidecar.update_kanban_meta", apply)
    req = orv.QualityReviewOverrideRequest(reason="Vier Augen geprueft, override berechtigt")
    asyncio.run(orv.run_quality_review_override("t1", "bob", req, deps))
    review = captured["tasks"]["t1"]["quality_review"]
    assert review["score"] is None
    assert review["data_sufficient"] is False
    assert review["score_source"] == "four_eyes_override_unverified"


def test_m3_health_score_not_optimal_when_checks_fail(monkeypatch):
    import backend.system_diagnostics as sd

    def boom(*_a, **_k):
        raise RuntimeError("boom")

    monkeypatch.setitem(sys.modules, "backend.fleet_self_healing",
                        _fake_module(check_fleet_and_heal=lambda: {"healed_count": 0}, KNOWN_SERVICES=[]))
    monkeypatch.setitem(sys.modules, "backend.audit_log", _fake_module(
        chained_audit_log=_fake_module(verify_integrity=lambda: {"valid": True, "total_records": 3})))
    monkeypatch.setitem(sys.modules, "backend.concurrency_throttle",
                        _fake_module(concurrency_throttle=_fake_module(get_status=boom)))
    monkeypatch.setitem(sys.modules, "backend.deadlock_supervisor",
                        _fake_module(deadlock_supervisor=_fake_module(detect_and_resolve_deadlocks=boom)))
    monkeypatch.setitem(sys.modules, "backend.rag_bridge",
                        _fake_module(rag_bridge=_fake_module(is_alive=boom)))

    res = sd.get_system_health_score()
    assert res.get("checks_complete") is False
    assert res["status"] != "success"
    assert res["status_label"] != "Optimal"
    assert res["health_score"] is None or res["health_score"] <= 55


def test_m3_restore_history_without_file_is_no_data(tmp_path, monkeypatch):
    import scripts.automated_restore_test as art
    from archon.routers.operations_sysops import api_get_restore_test_history

    monkeypatch.setattr(art, "HISTORY_FILE", str(tmp_path / "does_not_exist.json"))
    res = api_get_restore_test_history()
    assert res["status"] == "no_data"
    assert res["checked"] is False
    assert res["data_sufficient"] is False
    assert res["history"] == []


def test_m3_payload_hygiene_checks_reduction_and_secrets():
    from backend.auto_review import _default_validators

    ctx = {"request": {"payload": {"api_key": "supergeheim", "amount": 10}},
           "safe_payload": {"amount": 10}}
    checks = {c.name: c for c in (v(ctx) for v in _default_validators())}
    assert checks["payload_hygiene"].passed is False
    ctx_clean = {"request": {"payload": {"amount": 10}}, "safe_payload": {"amount": 10}}
    checks_clean = {c.name: c for c in (v(ctx_clean) for v in _default_validators())}
    assert checks_clean["payload_hygiene"].passed is True


def test_m3_sla_bypass_is_not_compliant(monkeypatch):
    import backend.autonomy_settings as settings
    from backend.sla_contract_enforcer import SLAContractEnforcer

    monkeypatch.setattr(settings, "get_module_config", lambda _name: {"enabled": False})
    res = SLAContractEnforcer().validate_delivery("c1", {"result": "ok"})
    assert res["status"] == "not_configured"
    assert res["is_compliant"] is None
    assert res["checked"] is False
    assert res["verdict"] == "NOT_CHECKED"


# ---------------------------------------------------------------------------
# D08/D13 — Eval-Sync-IO, Replay-Cycle-False-Positive
# ---------------------------------------------------------------------------

def test_m3_eval_soul_read_is_capped(tmp_path):
    import backend.eval_gates as eg

    soul = tmp_path / "SOUL.md"
    soul.write_text("x" * 200_000, encoding="utf-8")
    text = eg._read_soul_prompt_sync(str(soul))
    assert len(text) <= eg.SOUL_PROMPT_READ_CAP
    assert "TRUNCATED" in text


def test_m3_replay_dispatch_uses_repeat_class(monkeypatch):
    import archon.routers.v2_capabilities as v2
    import core_dispatcher

    captured = {}

    async def fake_dispatch(**kwargs):
        captured.update(kwargs)
        return {"status": "completed", "content": "ok", "cost_usd": 0.0}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", fake_dispatch)
    result = asyncio.run(v2._replay_dispatch_step(
        {"agent_id": "agent-x", "input": "prompt", "model": "m"}, "trace-77"))
    assert result["output"] == "ok"
    reason = captured["trajectory_reason"]
    assert reason.startswith("retry:replay:")
    assert "trace-77" in reason


# ---------------------------------------------------------------------------
# D12 — Citation-Titel, Belegüberlappung
# ---------------------------------------------------------------------------

def _patch_vault(monkeypatch, content, title):
    import backend.offline_memory_vault as ovm

    digest = hashlib.sha256(content.encode("utf-8")).hexdigest()
    hit = {"id": "DOC-1", "content": content, "sha256": digest, "title": title}
    monkeypatch.setattr(ovm, "recall_memory", lambda *_a, **_k: [hit])
    return {
        "doc_id": "DOC-1", "content_sha256": digest,
        "content": "ignored caller content", "title": "Erfundener Titel",
    }


def test_m3_citation_fake_title_is_rejected(monkeypatch):
    from backend.citation_pinner import CitationPinner

    src = _patch_vault(monkeypatch, "Der Himmel ist gruen und die Sonne scheint.", "Echtes Dokument")
    monkeypatch.setattr("backend.citation_pinner._get_cfg", lambda: {
        "enabled": True, "require_inline_citations": True,
        "min_citation_coverage_pct": 60, "auto_append_sources_footer": True,
    })
    res = CitationPinner().pin_citations("Der Himmel ist gruen.", [src])
    assert res["meets_policy"] is False
    assert "Erfundener Titel" not in res["annotated_response"]
    assert res.get("error_code") == "NO_VERIFIED_SOURCES" or res.get("rejected_sources", 0) >= 1


def test_m3_citation_single_common_token_is_no_evidence(monkeypatch):
    from backend.citation_pinner import CitationPinner

    src = _patch_vault(monkeypatch, "Der Himmel ist gruen und die Sonne scheint.", "Echtes Dokument")
    src["title"] = "Echtes Dokument"
    monkeypatch.setattr("backend.citation_pinner._get_cfg", lambda: {
        "enabled": True, "require_inline_citations": True,
        "min_citation_coverage_pct": 60, "auto_append_sources_footer": True,
    })
    res = CitationPinner().pin_citations("Der Himmel ist blau.", [src])
    assert res["citation_coverage_pct"] == 0.0
    assert res["meets_policy"] is False


# ---------------------------------------------------------------------------
# D12 — Event-Mesh Duplicate, Content-Publish, Demo, RAG, Mesh-Status
# ---------------------------------------------------------------------------

def test_m3_failed_duplicate_is_not_webhook_delivered(tmp_path, monkeypatch):
    import backend.event_mesh as em

    recorded = []

    def fake_audit(action, payload):
        recorded.append((action, payload))
        return {"audit_status": "recorded"}

    monkeypatch.setattr(em, "_audit_webhook_event", fake_audit)
    mesh = em.EventMesh(db_path=str(tmp_path / "mesh.db"))
    payload = {"idempotency_key": "m3-dup", "value": 1}
    first = mesh._prepare_outbox("https://example.invalid/hook", "evt", payload)
    conn = mesh._get_conn()
    conn.execute("UPDATE event_mesh_outbox SET status = 'delivery_failed' WHERE idempotency_key = ?",
                 (first["idem"],))
    conn.commit()
    conn.close()
    second = mesh._prepare_outbox("https://example.invalid/hook", "evt", payload)
    assert second["duplicate"]["outbox_status"] == "delivery_failed"
    assert [action for action, _ in recorded] == ["webhook_duplicate_ignored"]


def test_m3_content_duplicate_failed_is_no_publish(monkeypatch):
    import backend.content_machine as cm
    import backend.event_mesh as em
    import utils.egress_guard as eg

    monkeypatch.setattr(eg, "check_target_url", lambda url: url)
    monkeypatch.setattr(cm, "init_content_machine_db", lambda *_a, **_k: None)

    class Conn:
        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

        def execute(self, *_a, **_k):
            return self

        def fetchone(self):
            return {"id": "a1"}

    monkeypatch.setattr(cm, "_conn", lambda *_a, **_k: Conn())
    monkeypatch.setattr(cm, "_row_to_asset", lambda row: {
        "id": "a1", "status": "approved", "campaign_id": "c1", "channel": "web",
        "title": "t", "hook": "h", "body": "b", "visual_brief": "v",
        "hashtags": [], "cta": "c",
    })
    monkeypatch.setattr(em.event_mesh, "emit_outbound_event", lambda *_a, **_k: {
        "status": "duplicate", "outbox_status": "delivery_failed",
    })
    with pytest.raises(RuntimeError, match="PUBLISH_UNCONFIRMED"):
        cm.dispatch_asset_to_webhook("a1", "https://example.invalid/publish")


def test_m3_demo_status_production_has_no_truth_claims(monkeypatch):
    import backend.demo_mode as dm

    monkeypatch.setattr(dm, "is_demo_mode", lambda: False)
    res = dm.get_demo_status("de")
    assert res["read_only"] is None
    assert res["zero_token_cost"] is None
    assert res["zero_egress"] is None
    assert res["verification"]["status"] == "not_verified"
    assert res["data_source"] == "synthetic"


def test_m3_rag_ping_empty_body_is_not_alive(monkeypatch):
    import backend.rag_bridge as rb

    class Resp:
        status = 200

        def __init__(self, body):
            self.body = body

        def read(self):
            return self.body

        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

    monkeypatch.setattr(rb.urllib.request, "urlopen", lambda *_a, **_k: Resp(b""))
    assert rb.RAGBridge("http://example.invalid/api/v1").is_alive() is False
    monkeypatch.setattr(rb.urllib.request, "urlopen",
                        lambda *_a, **_k: Resp(b'{"status":"ok"}'))
    assert rb.RAGBridge("http://example.invalid/api/v1").is_alive() is True


def test_m3_mesh_rag_error_maps_to_503(monkeypatch):
    import backend.rag_bridge as rb
    from archon.routers.mesh import api_query_rag

    class FakeBridge:
        def query_vault_rag(self, _q):
            return {"status": "error", "error_code": "RAG_LOCAL_FALLBACK_ERROR"}

    monkeypatch.setattr(rb, "rag_bridge", FakeBridge())
    with pytest.raises(HTTPException) as exc:
        api_query_rag("test")
    assert exc.value.status_code == 503


# ---------------------------------------------------------------------------
# D06/D10 — Telegram-Zustellnachweis aus kanonischer CEO-Kette
# ---------------------------------------------------------------------------

def _hub(tmp_path):
    import backend.notification_hub as nh

    hub = nh.NotificationHub(db_path=str(tmp_path / "notifications.db"))
    return hub, nh


def test_m3_critical_without_chain_ack_is_error(tmp_path, monkeypatch):
    hub, nh = _hub(tmp_path)
    monkeypatch.setattr(nh, "_submit_ceo_briefing", lambda *_a, **_k: {
        "submitted": True,
        "delivered": True,  # alter Default-True-Scheinerfolg
        "result": {"status": "eingegangen", "zustaendig": "executive_decision_architect"},
    })
    monkeypatch.setattr(hub, "_get_policy", lambda: {
        "enabled": True, "telegram_enabled": True,
        "quiet_hours_enabled": True, "allow_critical_during_quiet_hours": True,
    })
    monkeypatch.setattr(hub, "is_in_quiet_hours", lambda: True)
    res = hub.dispatch_notification("Alarm", "kritisch", "CRITICAL", "system")
    assert res["status"] != "success"
    assert res["telegram_delivered"] is False
    assert "telegram_failed" in res["channels"]


def test_m3_critical_with_canonical_chain_ack_is_success(tmp_path, monkeypatch):
    hub, nh = _hub(tmp_path)
    monkeypatch.setattr(nh, "_submit_ceo_briefing", lambda *_a, **_k: {
        "submitted": True,
        "delivered": False,
        "result": {
            "delivery_state": "delivered",
            "canonical_chain": "default -> telegram_bot -> executive_decision_architect -> teams",
            "telegram_ack": {"execution_id": "exec-42"},
        },
    })
    monkeypatch.setattr(hub, "_get_policy", lambda: {
        "enabled": True, "telegram_enabled": True,
        "quiet_hours_enabled": True, "allow_critical_during_quiet_hours": True,
    })
    monkeypatch.setattr(hub, "is_in_quiet_hours", lambda: True)
    res = hub.dispatch_notification("Alarm", "kritisch", "CRITICAL", "system")
    assert res["status"] == "success"
    assert res["telegram_delivered"] is True
    assert "telegram" in res["channels"]


# ---------------------------------------------------------------------------
# D06 — LLM-Provider has_key ohne Key
# ---------------------------------------------------------------------------

def test_m3_llm_provider_omniroute_without_key_is_unconfigured(monkeypatch):
    import api_provider
    from archon.routers.llm_providers import get_llm_providers

    monkeypatch.setattr(api_provider, "read_active_config",
                        lambda: {"provider": "local", "base_url": "http://local:11434/v1", "model": "m"})
    monkeypatch.setattr(api_provider, "collect_keys", lambda: {})
    monkeypatch.setattr(api_provider, "list_providers",
                        lambda: [{"id": "omniroute", "name": "OmniRoute",
                                  "env": ["OMNIROUTE_API_KEY"], "api": "http://omniroute:20128/v1",
                                  "model_count": 50}])
    monkeypatch.setattr(api_provider, "find_default_model_for_provider", lambda _pid: "m")
    res = get_llm_providers()
    omni = next(p for p in res["providers"] if p["id"] == "omniroute")
    assert omni["has_key"] is False
    assert omni["configured"] is False
    assert omni["checked"] is True
    assert omni["key_masked"] == ""
