# -*- coding: utf-8 -*-
"""R3/F6 — Negativtests für Rollen-, Modell- und Prompt-SSOT (D15/D09).

Jeder Test muss gegen den Working Tree VOR dem Fix rot sein. Es werden keine
Tabu-Dateien geändert; fremde Änderungen im dirty Tree bleiben unangetastet.
"""
from __future__ import annotations

import ast
import asyncio
import json
from pathlib import Path

from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return bereich_text(rel)


def _json(rel: str):
    return json.loads(_src(rel))


def _profile(pid: str) -> dict:
    return next(p for p in _json("agent_profiles.json") if p.get("id") == pid)


# ---------------------------------------------------------------------------
# 15-01 — Profil-SSOT vs. roles.json
# ---------------------------------------------------------------------------
def test_r3_15_01_ssot_drift_is_false():
    import scripts.sync_profile_ssot as sync

    report = sync.detect_drift(allow_missing_hermes=True)
    assert report["drift"] is False, report
    assert report["prompt_mismatch"] == [], report
    assert report["field_mismatch"] == [], report
    assert report["missing_roles"] == [], report
    hr = next(r for r in _json("roles.json") if r.get("id") == "hr_recruiter")
    assert "CHRO" in str(hr.get("prompt", ""))
    assert "CHRO" in str(hr.get("negative_scope", ""))


def test_r3_15_01_leerer_profilordner_zaehlt_wie_fehlender(monkeypatch, tmp_path):
    import scripts.sync_profile_ssot as sync

    monkeypatch.setattr(sync, "HERMES_PROFILES", str(tmp_path))
    assert sync.detect_drift(allow_missing_hermes=True)["drift"] is False
    assert sync.detect_drift()["drift"] is True  # lokal streng
    (tmp_path / "hr_recruiter").mkdir()
    report = sync.detect_drift(allow_missing_hermes=True)
    assert report["drift"] is True and "hr_recruiter" not in report["missing_dirs"]


# ---------------------------------------------------------------------------
# 15-02 — hr_recruiter darf keine Trennungs-/Abfindungsfälle autorisieren
# ---------------------------------------------------------------------------
def test_r3_15_02_hr_recruiter_consistent_with_chro_scope():
    prof = _profile("hr_recruiter")
    assert "skill-aufhebungsvertrag-abfindung" not in prof.get("skills", [])
    for field in ("prompt", "system_prompt", "prompt_en", "system_prompt_en"):
        text = str(prof.get(field) or "")
        assert "skill-aufhebungsvertrag-abfindung" not in text, field
        assert "### Modul `skill-aufhebungsvertrag-abfindung`" not in text, field
        assert "## 1. Kündigungsschutz (KSchG)" not in text, field
        assert "@labor_law_hr_governance" in text, field
    assert "@labor_law_hr_governance" in str(prof.get("negative_scope") or "")
    assert "@labor_law_hr_governance" in str(prof.get("negative_scope_en") or "")

    soul_dir = ROOT / "souls" / "hr_recruiter"
    files = sorted(p for p in soul_dir.glob("SOUL*.md") if p.name != "SOUL.md")
    # Hinweis: souls/<id>/SOUL.md ist ein geschütztes Agent-Instruction-File;
    # schreibende Tools verweigern dort Änderungen ohne separaten Consent.
    assert len(files) == 6
    for path in files:
        text = path.read_text(encoding="utf-8")
        assert "skill-aufhebungsvertrag-abfindung" not in text, path.name
        assert "@labor_law_hr_governance" in text, path.name
        # F12: der Generator fuehrt das KSchG-Modell nur in den tieferen
        # deutschen Tiers (PRO/FULL); aktive Compact- und EN-Prompts bleiben
        # frei davon. Streng exakt — keine Assertion-Lockerung.
        kschg = "## 1. Kündigungsschutz (KSchG)" in text
        assert kschg == (path.name in {"SOUL_PRO.md", "SOUL_FULL.md"}), path.name


# ---------------------------------------------------------------------------
# 15-03 — Mission-Control-Triage: keine Substring-Zuordnung auf CHRO
# ---------------------------------------------------------------------------
def test_r3_15_03_mission_capture_validated_classification_and_profile_model(monkeypatch):
    from archon.routers import mission_control as mc

    profiles = [
        {"id": "default", "person_name": "Root", "model": "ssot/default-model"},
        {"id": "labor_law_hr_governance", "person_name": "CHRO", "model": "ssot/chro-model"},
    ]
    monkeypatch.setattr(mc, "api_get_hermes_profiles", lambda: profiles)
    monkeypatch.setattr(mc, "update_mission_control_data", lambda mutator: mutator({"tasks": []}))
    monkeypatch.setattr(mc, "broadcast_event", lambda *a, **k: None)
    monkeypatch.setattr(mc, "get_token", lambda *a, **k: None)
    monkeypatch.setattr(mc, "invalidate", lambda: None)
    monkeypatch.setattr(mc.core_dispatcher, "detect_target_action", lambda title: "none")

    for title in ("Sicherheitsaudit", "Audit-Trail", "Audit durchführen"):
        res = asyncio.run(
            mc.capture_mission_control_task(mc.NewTaskCaptureRequest(title=title))
        )
        task = res["task"]
        assert task["agent_id"] == "default", (title, task["agent_id"])
        assert task["model"] == "ssot/default-model", (title, task["model"])

    res = asyncio.run(
        mc.capture_mission_control_task(
            mc.NewTaskCaptureRequest(title="Aufhebungsvertrag und Abfindung prüfen")
        )
    )
    task = res["task"]
    assert task["agent_id"] == "labor_law_hr_governance", task["agent_id"]
    assert task["model"] == "ssot/chro-model", task["model"]

    source = _src("archon/routers/mission_control.py")
    assert 'is_hr_audit = "audit" in title.lower()' not in source
    assert "anthropic/claude-3.7-sonnet" not in source
    tree = ast.parse(source)
    capture = next(
        node for node in tree.body
        if isinstance(node, ast.AsyncFunctionDef) and node.name == "capture_mission_control_task"
    )
    capture_src = ast.get_source_segment(source, capture) or ""
    assert "deepseek/deepseek-v4-flash-0731" not in capture_src
    assert "claude-3.7-sonnet" not in capture_src


# ---------------------------------------------------------------------------
# 15-04 — ein Cap, zwei Produzenten (compact 1200 / pro 3000 / full 6000)
# ---------------------------------------------------------------------------
def test_r3_15_04_soul_tier_cap_passed_by_both_producers():
    import archon.core.delegation  # noqa: F401 — Modul zuerst (Imports otherwise zyklisch)
    import archon.core.delegation_identity as di

    assert [di.soul_tier_max_chars(t) for t in ("compact", "pro", "full")] == [1200, 3000, 6000]
    tree = ast.parse(_src("archon/core/delegation.py"))
    calls = [
        node for node in ast.walk(tree)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == "active_soul_tier_text"
    ]
    assert calls, "kein active_soul_tier_text-Aufruf in delegation.py"
    assert any(
        any(
            kw.arg == "max_chars"
            and ast.unparse(kw.value) == "soul_tier_max_chars(_effective_soul_mode)"
            for kw in call.keywords
        )
        for call in calls
    ), "Delegationspfad uebergibt kein tier-abhaengiges max_chars"


# ---------------------------------------------------------------------------
# 15-05 — Prompt-Tool-Deklaration == tatsaechlich erlaubte Tools
# ---------------------------------------------------------------------------
def test_r3_15_05_all_prompt_tool_declarations_match_isolation():
    from backend.delegation_isolation import validate_all_prompt_tool_declarations

    profiles = _json("agent_profiles.json")
    mismatches = validate_all_prompt_tool_declarations(profiles=profiles)
    assert mismatches == [], mismatches
    hr = _profile("hr_recruiter")
    assert hr.get("tools") == ["web_search"], hr.get("tools")


# ---------------------------------------------------------------------------
# 09-01 — Voice-Create-Task nutzt den öffentlichen Mutator
# ---------------------------------------------------------------------------
def test_r3_09_01_apollo_voice_uses_mission_control_mutator(monkeypatch):
    from backend import apollo_voice_engine as av
    import archon.core.mission_control as mc_core

    source = _src("backend/apollo_voice_engine.py")
    assert "save_mission_control_data" not in source
    assert "load_mission_control_data" not in source
    assert "update_mission_control_data" in source

    captured: dict = {"calls": 0}

    def _update(mutator):
        captured["calls"] += 1
        data: dict = {"tasks": []}
        result = mutator(data)
        captured["data"] = data
        return result

    monkeypatch.setattr(mc_core, "update_mission_control_data", _update)
    monkeypatch.setattr(av.ApolloVoiceEngine, "synthesize_speech", lambda self, text, voice=None: asyncio.sleep(0, result=b""))
    result = asyncio.run(av.ApolloVoiceEngine().process_voice_command("Erstelle Task: F6 Test"))
    assert captured["calls"] == 1, result
    assert len(captured.get("data", {}).get("tasks", [])) == 1, result
    assert "konnte nicht gespeichert" not in result.get("spoken_reply", ""), result

    budget = _json("config/architecture_budget.json")
    allow = budget["allowlists"]["mypy_errors"]
    assert not any(
        key.startswith("backend/apollo_voice_engine.py|attr-defined|Module ")
        for key in allow
    )
    assert budget["allowlists"]["mypy_meta"]["total_errors"] == sum(
        int(v.get("count", 0)) for v in allow.values()
    )
