# -*- coding: utf-8 -*-
"""R3/F7 — Negativtests gegen stille Erfolge, Musterdaten und tote Hops.

Jeder Test bildet einen HIGH-/MED-Befund aus D01/D06/D12 ab und muss gegen den
Working Tree VOR dem F7-Fix rot sein. Keine Gate-Lockerung, keine Änderung an
tests/conftest.py oder an fremden Testdateien.
"""
from __future__ import annotations

import asyncio
import json
import subprocess
import sys
import types
from pathlib import Path

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------------------
# 01-01 — JIT-Persona: completed nur mit nachgewiesem Effekt
# ---------------------------------------------------------------------------
def test_r3_01_01_jit_without_executor_is_error_and_empty():
    from backend.jit_persona_engine import JITPersonaEngine

    engine = JITPersonaEngine()
    spawned = engine.analyze_and_induct_persona("Prüfe einen Vertrag nach BGB")
    result = engine.execute_with_persona(spawned["persona_id"], "Prüfe § 305 BGB")

    # Quelle: backend/jit_persona_engine.py:106-178 — ohne verifizierten Effekt
    # gibt es nur status=error / reason=EXECUTION_NOT_VERIFIED und kein Ergebnis (F10-3).
    assert result["status"] == "error"
    assert result["reason"] == "EXECUTION_NOT_VERIFIED"
    assert result["result"] == ""
    assert result.get("simulated") is not True
    assert "bearbeitet" not in json.dumps(result, ensure_ascii=False)


def test_r3_01_01_jit_with_verified_effect_is_completed():
    from backend.jit_persona_engine import JITPersonaEngine

    engine = JITPersonaEngine()
    spawned = engine.analyze_and_induct_persona("Analysiere KPI")
    seen = {}

    def _executor(persona, prompt):
        seen["persona"] = persona["id"]
        seen["prompt"] = prompt
        return {
            "status": "success",
            "result": "Echtes Analyseergebnis mit Beleg",
            "effect_verified": True,
        }

    result = engine.execute_with_persona(
        spawned["persona_id"], "KPI auswerten", executor=_executor
    )
    assert seen["persona"] == spawned["persona_id"]
    # Quelle: backend/jit_persona_engine.py:165-178 — completed nur mit
    # effect_verified=True und echter, nichtleerer Nutzlast (F10-3).
    assert result["status"] == "completed"
    assert result["simulated"] is False
    assert result["effect_verified"] is True
    assert result["result"] == "Echtes Analyseergebnis mit Beleg"


def test_r3_01_01_jit_unverified_effect_never_completed():
    from backend.jit_persona_engine import JITPersonaEngine

    engine = JITPersonaEngine()
    spawned = engine.analyze_and_induct_persona("Analysiere KPI")
    result = engine.execute_with_persona(
        spawned["persona_id"], "KPI", executor=lambda p, q: {"status": "success", "result": "nur Behauptung"}
    )
    # Quelle: backend/jit_persona_engine.py:143-166 — eine blosse Behauptung
    # ohne effect_verified ist kein Effekt: status=error, leeres result (F10-3).
    assert result["status"] == "error"
    assert result["reason"] == "EXECUTION_NOT_VERIFIED"
    assert result.get("simulated") is not True
    assert result["result"] == ""


# ---------------------------------------------------------------------------
# 01-02 — Corporate: keine Muster-Empfänger/IBAN/Daten, fail-closed 422
# ---------------------------------------------------------------------------
def _corp_manager(tmp_path):
    from backend.corporate_manager import CorporateManager

    mgr = CorporateManager(filepath=str(tmp_path / "companies.json"))
    mgr.save_company({
        "id": "firma-f7",
        "name": "Echte Firma GmbH",
        "address": {"street": "Echtweg 1", "postal_code": "80331", "city": "München"},
        "tax": {"tax_number": "TAX-1", "vat_id": "DE123456789"},
        "bank": {"bank_name": "Echtbank", "iban": "DE02120300000000202051"},
    })
    return mgr


def test_r3_01_02_strict_render_without_recipient_is_422_fail_closed(tmp_path):
    from fastapi.exception_handlers import request_validation_exception_handler
    from starlette.requests import Request

    from backend.corporate_manager import InsufficientCorporateDataError

    mgr = _corp_manager(tmp_path)
    with pytest.raises(InsufficientCorporateDataError) as err:
        mgr.render_template("letterhead", company_id="firma-f7", custom={"strict_live_data": True})

    assert err.value.data_sufficient is False
    assert err.value.status == "error"
    assert err.value.error_code == "INSUFFICIENT_CORPORATE_DATA"
    assert "Musterempfänger" not in str(err.value)

    scope = {
        "type": "http", "method": "POST", "path": "/api/corporate/render-template",
        "headers": [], "query_string": b"", "scheme": "http", "server": ("test", 80),
    }

    async def _handler_status():
        response = await request_validation_exception_handler(Request(scope), err.value)
        return response.status_code

    assert asyncio.run(_handler_status()) == 422


def test_r3_01_02_regular_render_has_no_invented_sample_data(tmp_path):
    mgr = _corp_manager(tmp_path)
    result = mgr.render_template("letterhead", company_id="firma-f7", custom={"subject": "Echtes Angebot"})
    html = result["html"]
    for sample in ("Musterempfänger GmbH", "Herrn Max Mustermann", "Musterweg 42", "10115 Berlin", "DE89 4005 0150 0012 3456 78"):
        assert sample not in html, sample
    assert result["data_sufficient"] is False
    assert result["status"] == "degraded"
    assert "KEIN EMPFÄNGER" in html


def test_r3_01_02_js_preview_never_invents_documents(tmp_path):
    src = (ROOT / "static/js/corporate_controller.js").read_text(encoding="utf-8")
    for sample in ("Mustermann Holding GmbH", "Königsallee 100", "DE89 4005 0150 0012 3456 78", "01.11.2026"):
        assert sample not in src, sample
    assert "buildFallbackTemplateHtml" not in src
    assert "strict_live_data" in src
    assert "data_sufficient" in src
    preview_src = src.split("async function renderTemplateLivePreview()", 1)[1].split("\nfunction ", 1)[0]
    assert "catch (e) {}" not in preview_src
    assert "templatePreviewAvailable" in src

    harness = tmp_path / "probe.js"
    harness.write_text(
        "global.window = {};\n"
        + src
        + "\nconst probe = renderPreviewUnavailable('HTTP 422');\n"
        + "if (!probe.includes('nicht verfügbar')) throw new Error('missing visible error');\n"
        + "if (/Mustermann|IBAN: DE89|01\\.11\\.2026/.test(probe)) throw new Error('fake data');\n",
        encoding="utf-8",
    )
    run = subprocess.run(["node", str(harness)], capture_output=True, text=True)
    assert run.returncode == 0, run.stderr


# ---------------------------------------------------------------------------
# 01-03 — Bot-Screen: kein Fake-Desktop ohne CUA-Runtime
# ---------------------------------------------------------------------------
def test_r3_01_03_bot_screen_status_is_honest():
    import archon.routers.operations_bot_screen as screen

    state = screen.get_bot_screen_status()
    # Quelle: archon/routers/operations_bot_screen.py:27-55 — ohne CUA-Runtime
    # active=false und der maschinenlesbare Grund computer_use_unavailable;
    # der explizite Simulationsmarker ist keine Fake-Session (F10-4).
    assert state["active"] is False
    assert state["simulated"] is True
    assert state["reason"] == "computer_use_unavailable"
    assert state["current_url"] is None
    assert state["session_id"] is None
    assert state["display"] in (None, "")
    assert state["mouse_control_enabled"] is False
    assert ":99" not in json.dumps(state, ensure_ascii=False)
    assert "1920x1080" not in json.dumps(state, ensure_ascii=False)


# ---------------------------------------------------------------------------
# 06-01 — n8n-Trigger wirklich awaited
# ---------------------------------------------------------------------------
def test_r3_06_01_deterministic_n8n_trigger_is_awaited(monkeypatch):
    import backend.agent_router as router
    import backend.execution_routing_guard as guard

    calls = []

    async def _trigger(**kwargs):
        calls.append(kwargs)
        return {"status": "success", "execution_id": "exec-f7"}

    monkeypatch.setattr(guard, "canonical_routing_text", lambda messages: "n8n ausführen")
    monkeypatch.setattr(
        guard, "classify_execution_request",
        lambda messages: {"layer": "deterministic_n8n", "webhook_action": "probe", "requires_hitl": False},
    )
    monkeypatch.setitem(
        sys.modules, "core_dispatcher", types.SimpleNamespace(trigger_n8n_execution=_trigger)
    )

    agent = object.__new__(router.AgentRouter)
    result = asyncio.run(
        agent._check_deterministic_execution_layer(
            [{"role": "user", "content": "n8n ausführen"}], "agent-f7", "tid-f7"
        )
    )
    assert len(calls) == 1
    assert calls[0]["parent_project_id"] == "tid-f7"
    assert result["blocked"] is False


# ---------------------------------------------------------------------------
# 12-01 — leere 200 nie als erfolgreiche Synthese
# ---------------------------------------------------------------------------
def _install_urllib_reply(monkeypatch, module, payload):
    class _Resp:
        def read(self):
            return json.dumps(payload).encode("utf-8")

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    monkeypatch.setattr(module.urllib.request, "urlopen", lambda *a, **kw: _Resp())


def test_r3_12_01_empty_choices_is_error_without_invented_text(monkeypatch):
    import research_engine as engine

    proofs = []
    monkeypatch.setattr(engine, "audit_dispatch_sync", lambda **kw: proofs.append(kw))
    _install_urllib_reply(monkeypatch, engine, {"choices": [{"message": {"content": ""}}]})

    result = engine.query_omniroute_synthesis("frage", [])
    # Quelle: research_engine.py:535-592 — leere Provider-Antwort fuehrt zu
    # status=error, error_code=EMPTY_SYNTHESIS_RESPONSE und leerer Synthese;
    # der Heuristik-Fallback wurde in F10-1 vollstaendig entfernt.
    assert result["status"] == "error"
    assert result["error_code"] == "EMPTY_SYNTHESIS_RESPONSE"
    assert result["sufficient"] is False
    assert result["synthesis"] == ""
    assert "Heuristische" not in json.dumps(result, ensure_ascii=False)
    assert "[UNVERIFIZIERT" not in json.dumps(result, ensure_ascii=False)
    assert any(p.get("completed") is False for p in proofs)


def test_r3_12_01_research_mission_returns_502_on_empty_synthesis(monkeypatch, tmp_path):
    import research_engine as engine

    source = {
        "title": "Echte Quelle", "snippet": "EchterText", "source": "Wikipedia",
        "url": "https://example.org/a", "domain": "example.org", "source_type": "web",
    }
    monkeypatch.setattr(engine, "search_wikipedia", lambda *a, **kw: [dict(source)])
    monkeypatch.setattr(engine, "scan_prompt_injection", lambda text: {"is_safe": True, "verdict": "safe"})
    monkeypatch.setattr(
        engine, "query_omniroute_synthesis",
        lambda *a, **kw: {
            "status": "error", "error_code": "EMPTY_SYNTHESIS_RESPONSE",
            "sufficient": False, "synthesis": "", "model_used": "omniroute/free-forever",
        },
    )

    with pytest.raises(HTTPException) as err:
        engine.run_research_mission(
            "frage", engines=["wikipedia"], export_obsidian=False,
            vault_path=str(tmp_path / "vault"), workspace_dir=str(tmp_path / "workspace"),
        )
    assert err.value.status_code == 502
    assert "EMPTY_SYNTHESIS_RESPONSE" in str(err.value.detail)


def test_r3_12_01_v2_reflect_returns_502_on_empty_synthesis(monkeypatch):
    import research_engine_v2 as v2

    fake = {
        # Quelle: research_engine_v2.py:588-624 — kein success ohne Nutzlast;
        # die heuristische Synthese des Basemoduls existiert in F10 nicht mehr.
        "status": "error", "sufficient": False, "error_code": "EMPTY_SYNTHESIS_RESPONSE",
        "synthesis": "",
        "sources": [], "rounds": [], "triangulation_verdict": "GERING",
        "triangulation_score": 3, "scraped_sources": 0, "blocked_snippets": 0,
        "model": "omniroute/free-forever", "fast_model": "omniroute/free-forever",
    }
    monkeypatch.setattr(v2, "run_research_mission_v2", lambda **kw: dict(fake))
    monkeypatch.setattr(v2.base, "validate_ai_output", lambda *a, **kw: {"passed": False, "score": 0})

    with pytest.raises(HTTPException) as err:
        v2.run_research_mission_reflect("frage", export_obsidian=False, workspace_dir="/nonexistent-f7")
    assert err.value.status_code == 502
    assert "EMPTY_SYNTHESIS_RESPONSE" in str(err.value.detail)


# ---------------------------------------------------------------------------
# 12-02 — leere primäre Blätter in Listencontainern erkennen
# ---------------------------------------------------------------------------
def test_r3_12_02_empty_mcp_content_block_is_error():
    from backend.tool_runtime import guard_result

    verdict = guard_result("mcp", {"content": [{"type": "text", "text": ""}]})
    assert verdict["status"] == "error"
    assert verdict["error_code"] == "EMPTY_TOOL_RESULT"


# ---------------------------------------------------------------------------
# 12-04 — leerer HTTP-Body ist kein success
# ---------------------------------------------------------------------------
def test_r3_12_04_empty_pocketbase_body_has_error_code(monkeypatch):
    import core_skills_engine as skills

    class _Resp:
        is_success = True
        content = b""
        text = ""

        def json(self):
            raise ValueError("Expecting value")

    class _Client:
        def __init__(self, *a, **kw):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, *a, **kw):
            return _Resp()

    monkeypatch.setattr(skills.httpx, "Client", _Client)
    result = skills.LocalKnowledgeSkill().store_system_metric({"event": "f7"})
    assert result["status"] == "error"
    assert result["error_code"] == "EMPTY_TOOL_RESULT"
    assert result["endpoint"]


# ---------------------------------------------------------------------------
# 06-06 — Retry-After nicht auf 3 s deckeln
# ---------------------------------------------------------------------------
def test_r3_06_06_retry_after_respected(monkeypatch):
    import core_dispatcher as dispatcher

    slept = []
    original_sleep = dispatcher.asyncio.sleep
    monkeypatch.setattr(
        dispatcher.asyncio, "sleep",
        lambda delay: slept.append(delay) or original_sleep(0),
    )
    response = types.SimpleNamespace(status_code=429, headers={"Retry-After": "30"})

    asyncio.run(dispatcher._provider_backoff(response=response, provider="omniroute"))
    assert slept and slept[0] >= 30.0


# ---------------------------------------------------------------------------
# 06-07 — OpenRouter/Ollama-Fallback mit Backoff und Diagnose
# ---------------------------------------------------------------------------
def test_r3_06_07_fallback_exceptions_use_backoff_and_deadline():
    src = (ROOT / "archon/core/dispatch_llm_fallback.py").read_text(encoding="utf-8")
    or_block = src.split("# 3b. OpenRouter fallback", 1)[1].split("# 3c. Local", 1)[0]
    ollama_block = src.split("# 3c. Local Ollama fallback", 1)[1].split("# 4. Direct", 1)[0]
    for block, provider in ((or_block, "openrouter"), (ollama_block, "ollama")):
        assert "_provider_backoff(" in block
        assert provider in block
        assert "chain_deadline" in block
        assert "logger.error" in block


# ---------------------------------------------------------------------------
# 06-03/06-04 — n8n-Timeouts und 401-Fehlerpfad
# ---------------------------------------------------------------------------
def test_r3_06_03_and_04_n8n_timeouts_and_401_error_path():
    workflows = json.loads((ROOT / "scripts/n8n_workflows_bundle.json").read_text(encoding="utf-8"))
    http_nodes = [
        (wf, node)
        for wf in workflows
        for node in wf.get("nodes", [])
        if node.get("type") == "n8n-nodes-base.httpRequest"
    ]
    assert len(http_nodes) == 5
    for wf, node in http_nodes:
        timeout = node.get("parameters", {}).get("options", {}).get("timeout")
        assert isinstance(timeout, (int, float)) and timeout > 0, node.get("id")
        assert node.get("onError") == "continueErrorOutput", node.get("id")
        name = node.get("name")
        edges = wf.get("connections", {}).get(name, {}).get("main", [])
        assert len(edges) > 1, name
        error_target = edges[1][0]["node"]
        responders = [n for n in wf["nodes"] if n.get("name") == error_target]
        assert responders and responders[0].get("type") == "n8n-nodes-base.respondToWebhook"
        assert responders[0]["parameters"].get("responseCode") == 401
