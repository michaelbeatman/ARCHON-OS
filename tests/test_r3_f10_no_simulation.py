# -*- coding: utf-8 -*-
"""R3/F10 — Negativtests: keine Scheinerfolge und keine erfundenen Inhalte.

Bewusst gekennzeichnete Simulations-Features (war_room_simulator,
computer_use_pbd, Watchdog-Simulations-Endpunkte) bleiben unangetastet.
Geprueft werden nur die echten Produktivpfade aus F10:

  * research_engine(.py|v2): leere Provider-Antwort => error, nie Heuristiktext
  * jit_persona_engine: kein verifizierter Effekt => error, nie completed
  * operations_bot_screen: keine CUA-Runtime => active=false, keine Fake-Daten
  * corporate_manager: keine erfundenen Empfaenger-/Adresswerte im Dokument

Kein Skip, kein xfail, keine Gate-Lockerung.
"""
from __future__ import annotations

import io
import json
import sys
import tokenize
from pathlib import Path

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

SOURCE = {"title": "Echte Quelle", "snippet": "EchterText", "source": "Wikipedia",
          "url": "https://example.org/a", "domain": "example.org", "source_type": "web"}


def _reply(monkeypatch, module, payload):
    class _Resp:
        def read(self):
            return json.dumps(payload).encode("utf-8")

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    monkeypatch.setattr(module.urllib.request, "urlopen", lambda *a, **kw: _Resp())


# ---------------------------------------------------------------------------
# F10-1 — research_engine: leere LLM-Antwort ist ein Fehler ohne Ersatztext
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("mode", ["empty_content", "transport_error"])
def test_f10_research_empty_synthesis_is_error_without_invented_text(monkeypatch, mode):
    import research_engine as engine

    proofs = []
    monkeypatch.setattr(engine, "audit_dispatch_sync", lambda **kw: proofs.append(kw))
    if mode == "empty_content":
        _reply(monkeypatch, engine, {"choices": [{"message": {"content": "   "}}]})
    else:
        def _raise(*a, **kw):
            raise OSError("omniroute nicht erreichbar")
        monkeypatch.setattr(engine.urllib.request, "urlopen", _raise)

    result = engine.query_omniroute_synthesis("frage", [dict(SOURCE)])

    assert result["status"] == "error"
    assert result["error_code"] == "EMPTY_SYNTHESIS_RESPONSE"
    assert result["synthesis_error_code"] == "EMPTY_SYNTHESIS_RESPONSE"
    assert result["sufficient"] is False
    assert result["synthesis"] == ""
    assert result.get("model_used") != "local-fallback"
    blob = json.dumps(result, ensure_ascii=False)
    for invented in ("Heuristische", "UNVERIFIZIERT", "local-fallback",
                     "Echte Quelle", "EchterText", "Kernaussage"):
        assert invented not in blob, invented
    assert any(p.get("completed") is False for p in proofs)


# ---------------------------------------------------------------------------
# F10-2 — research_engine_v2: kein success ohne echte Nutzlast
# ---------------------------------------------------------------------------
def test_f10_v2_empty_synthesis_is_error_without_invented_text(monkeypatch):
    import research_engine as base
    import research_engine_v2 as v2

    monkeypatch.setattr(v2, "_search_round", lambda *a, **kw: [dict(SOURCE)])
    monkeypatch.setattr(v2, "_enrich", lambda *a, **kw: 0)
    monkeypatch.setattr(v2, "reflect", lambda *a, **kw: {"sufficient": True, "queries": []})
    monkeypatch.setattr(
        base, "query_omniroute_synthesis",
        lambda *a, **kw: {"status": "error", "error_code": "EMPTY_SYNTHESIS_RESPONSE",
                          "sufficient": False, "synthesis": "", "model_used": "local-fallback"},
    )

    result = v2.run_research_mission_v2("frage", engines=["wikipedia"], max_rounds=1)

    assert result["status"] == "error"
    assert result["error_code"] == "EMPTY_SYNTHESIS_RESPONSE"
    assert result["sufficient"] is False
    assert result["synthesis"] == ""
    assert result.get("model") != "local-fallback"
    assert "Heuristische" not in json.dumps(result, ensure_ascii=False)


def test_f10_v2_reflect_rejects_success_without_payload(monkeypatch):
    import research_engine as base
    import research_engine_v2 as v2

    lying = {"status": "success", "sufficient": True, "synthesis": "",
             "error_code": "", "sources": [dict(SOURCE)], "rounds": [],
             "triangulation_verdict": "GERING", "triangulation_score": 3,
             "scraped_sources": 0, "blocked_snippets": 0, "model": "omniroute/free-forever"}
    monkeypatch.setattr(v2, "run_research_mission_v2", lambda **kw: dict(lying))
    monkeypatch.setattr(base, "validate_ai_output", lambda *a, **kw: {"passed": True, "score": 9})
    monkeypatch.setattr(base, "build_and_save_dossier",
                        lambda **kw: {"status": "success", "local_path": "muss-nicht-entstehen"})

    with pytest.raises(HTTPException) as err:
        v2.run_research_mission_reflect("frage", export_obsidian=False, workspace_dir="/f10-none")
    assert err.value.status_code == 502
    assert "EMPTY_SYNTHESIS_RESPONSE" in str(err.value.detail)


# ---------------------------------------------------------------------------
# F10-3 — JIT-Persona: ohne verifizierten Effekt ist die Ausführung ein Fehler
# ---------------------------------------------------------------------------
def _spawn():
    from backend.jit_persona_engine import JITPersonaEngine
    engine = JITPersonaEngine()
    spawned = engine.analyze_and_induct_persona("Analysiere KPI")
    return engine, spawned["persona_id"]


def test_f10_jit_without_executor_is_error_not_simulated():
    engine, persona_id = _spawn()
    result = engine.execute_with_persona(persona_id, "KPI auswerten")
    assert result["status"] == "error"
    assert result["reason"] == "EXECUTION_NOT_VERIFIED"
    assert result["result"] == ""
    assert result.get("simulated") is not True
    assert "bearbeitet" not in json.dumps(result, ensure_ascii=False)


@pytest.mark.parametrize("outcome", [
    {"status": "success", "result": "nur Behauptung"},
    {"status": "success", "result": "Echtes Ergebnis", "effect_verified": False},
])
def test_f10_jit_unverified_effect_is_error_not_completed(outcome):
    engine, persona_id = _spawn()
    result = engine.execute_with_persona(persona_id, "KPI", executor=lambda p, q: outcome)
    assert result["status"] == "error"
    assert result["reason"] == "EXECUTION_NOT_VERIFIED"
    assert result["result"] == ""
    assert result.get("simulated") is not True


def test_f10_jit_verified_effect_still_completed():
    engine, persona_id = _spawn()
    result = engine.execute_with_persona(
        persona_id, "KPI",
        executor=lambda p, q: {"status": "success", "result": "Echtes Analyseergebnis mit Beleg",
                               "effect_verified": True},
    )
    assert result["status"] == "completed"
    assert result["result"] == "Echtes Analyseergebnis mit Beleg"
    assert result["effect_verified"] is True


# ---------------------------------------------------------------------------
# F10-4 — Bot-Screen: ohne CUA-Runtime keine Fake-Session, kein Fake-Display
# ---------------------------------------------------------------------------
def test_f10_bot_screen_without_runtime_uses_machine_readable_reason():
    import archon.routers.operations_bot_screen as screen

    state = screen.get_bot_screen_status()
    assert state["active"] is False
    assert state["available"] is False
    assert state["current_url"] is None
    assert state["session_id"] is None
    assert state["display"] is None
    assert state["resolution"] is None
    assert state["reason"] == "computer_use_unavailable"
    blob = json.dumps(state, ensure_ascii=False)
    for fake in (":99", "1920x1080", "hermes-desktop-main", "dashboard.service.internal",
                 "Hermes Web & Desktop Agent"):
        assert fake not in blob, fake


def test_f10_bot_screen_interaction_simulation_is_explicitly_kept():
    src = (ROOT / "archon" / "routers" / "operations_bot_screen.py").read_text(encoding="utf-8")
    block = src.split('@router.post("/bot-screen/interact")', 1)[1].split("@router.post", 1)[0]
    assert '"status": "simulated"' in block
    assert '"simulation": True' in block


# ---------------------------------------------------------------------------
# F10-5 — Corporate Manager: keine erfundenen Empfänger-/Adresswerte
# ---------------------------------------------------------------------------
def test_f10_corporate_manager_never_emits_sample_recipient(tmp_path):
    from backend.corporate_manager import CorporateManager

    mgr = CorporateManager(filepath=str(tmp_path / "companies.json"))
    mgr.save_company({
        "id": "f10-firma",
        "name": "Echte Firma GmbH",
        "address": {"street": "Echtweg 1", "postal_code": "80331", "city": "München"},
        "bank": {"bank_name": "Echtbank", "iban": "DE02120300000000202051"},
    })
    rendered = mgr.render_template("letterhead", company_id="f10-firma", custom={})
    html = rendered["html"]
    for invented in ("Musterempfänger GmbH", "Herrn Max Mustermann", "Musterweg 42",
                     "10115 Berlin", "DE89 4005 0150 0012 3456 78"):
        assert invented not in html, invented
    assert rendered["data_sufficient"] is False


def test_f10_corporate_manager_has_no_sample_defaults_in_code():
    """Zeile 652 ist ein Kommentar; nur ausführbarer Code zählt."""
    src = (ROOT / "backend" / "corporate_manager.py").read_text(encoding="utf-8")
    code_lines = [line for line in src.splitlines()
                  if not line.lstrip().startswith("#")]
    code = "\n".join(code_lines)
    for invented in ("Musterempfänger GmbH", "Herrn Max Mustermann", "Musterweg 42",
                     "10115 Berlin", "DE89 4005 0150 0012 3456 78"):
        assert invented not in code, invented
    # tokenize-Beleg: der einzige Treffer im Quelltext ist wirklich ein Kommentar.
    comments = [tok.string for tok in tokenize.generate_tokens(io.StringIO(src).readline)
                if tok.type == tokenize.COMMENT]
    assert any("Musterempfänger" in c for c in comments)
