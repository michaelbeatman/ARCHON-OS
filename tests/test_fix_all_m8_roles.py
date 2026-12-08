"""Fix-All M8: Rollen-/SOUL-/Prompt-SSOT (echte Produktivfunktionen, keine Quelltext-Schecks)."""
from __future__ import annotations

import copy
import hashlib
import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
# D15/SHADOW: scripts/ nur ANHAENGEN — ein Prepend verdeckt gleichnamige
# Module des Repo-Roots prozessweit (belegt 30.11.2026).
sys.path.append(str(ROOT / "scripts"))


def _profiles():
    return json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))


def _org():
    return json.loads((ROOT / "config" / "org_hierarchy.json").read_text(encoding="utf-8"))


def _hash(text: str) -> str:
    return hashlib.sha256(str(text).replace("\r\n", "\n").replace("\r", "\n").strip().encode("utf-8")).hexdigest()


def test_soul_language_defaults_to_german(monkeypatch, tmp_path):
    import sync_soul_modes as ssm

    monkeypatch.delenv("ARCHON_LANGUAGE", raising=False)
    monkeypatch.setattr(ssm, "SETTINGS_PATHS", [str(tmp_path / "no-settings.json")])
    assert ssm.resolve_soul_language() == "de"
    assert ssm.resolve_soul_language("en") == "en"
    assert ssm.resolve_soul_language("de-DE") == "de"


def test_all_profiles_have_role_specific_negative_scopes():
    import sync_soul_modes as ssm

    ids = {str(p.get("id")) for p in _profiles()}
    assert ids <= set(ssm.ROLE_NEGATIVE_SCOPES_DE), sorted(ids - set(ssm.ROLE_NEGATIVE_SCOPES_DE))
    assert ids <= set(ssm.ROLE_NEGATIVE_SCOPES_EN), sorted(ids - set(ssm.ROLE_NEGATIVE_SCOPES_EN))
    for scope in (ssm.ROLE_NEGATIVE_SCOPES_DE, ssm.ROLE_NEGATIVE_SCOPES_EN):
        assert scope["usecase_workflow_architect"].strip()


def test_unresolvable_skill_reference_is_removed_from_ssot():
    from archon.core.skill_index import build_skills_file_index

    index = build_skills_file_index()
    # Quellbeleg: kein SKILL.md im kanonischen Index und kein Docker-/Fallback-Pfad.
    name = "agenticos-archon-admin"
    assert name not in index and f"skill-{name}" not in index
    prof = next(p for p in _profiles() if p["id"] == "usecase_workflow_architect")
    assert name not in json.dumps(prof, ensure_ascii=False)


def test_prompt_tool_declaration_gate_accepts_usecase_workflow_architect():
    from archon.core.profiles import sanitize_prompt_tool_declaration
    from backend.delegation_isolation import validate_prompt_tool_declaration

    prof = next(p for p in _profiles() if p["id"] == "usecase_workflow_architect")
    normalized = dict(prof)
    normalized["prompt"] = sanitize_prompt_tool_declaration(prof.get("prompt", ""), prof)
    result = validate_prompt_tool_declaration(normalized)
    assert result["ok"], result
    assert result["declared"] == result["tools"]


def test_en_prompt_skills_line_comes_profile_skills_ssot():
    from archon.core.profiles import _project_profiles_for_lang

    prof = {
        "id": "hr_recruiter",
        "skills": ["skill-a", "skill-b"],
        "prompt": "DE",
        "prompt_en": "- **Assigned Specialist Skills:** `devops`, `email`, `skill-a`\nRest",
    }
    out = _project_profiles_for_lang([dict(prof)], "en")[0]
    line = next(entry for entry in out["prompt_en"].splitlines() if "Assigned Specialist Skills" in entry)
    assert "`skill-a`" in line and "`skill-b`" in line
    assert "`devops`" not in line and "`email`" not in line


def test_hr_roles_have_complementary_exclusive_scopes():
    by_id = {p["id"]: p for p in _profiles()}
    recruiter = by_id["hr_recruiter"]["negative_scope"]
    chro = by_id["labor_law_hr_governance"]["negative_scope"]
    founder = by_id["founder"]["negative_scope"]
    assert ("Scorecard" in recruiter or "Interview" in recruiter) and "Aufhebungsvertrag" not in recruiter
    assert "Aufhebungsvertrag" in chro and "BetrVG" in chro and "Scorecard" not in chro
    assert "personalrechtliche Einzelfallbearbeitung" in founder
    assert "never" in by_id["hr_recruiter"]["negative_scope_en"].lower()


def test_dispatched_prompts_are_german_and_pinned():
    from backend import eu_ai_act_inventory as inv

    pins = {
        str(item.get("agent_id")): str(item.get("soul_sha256") or "")
        for item in json.loads((ROOT / "data" / "eu_ai_act_inventory.json").read_text(encoding="utf-8"))
    }
    profiles = _profiles()
    for prof in profiles:
        pid = str(prof["id"])
        assert inv.compute_live_soul_sha256(pid) == pins.get(pid), pid
        assert "Respond in clear, idiomatic English," not in prof["prompt"], pid
        assert "Antworte auf Deutsch" in prof["prompt"] or pid == "default", pid
        assert "idiomatic English" in prof["prompt_en"], pid

    # F12: exakte Pin-Gleichheit fuer die beiden aus dem kanonischen
    # SOUL.md erzeugten Prompts. Echte Hashes, keine Lockerung: die
    # bruchstückhaften Legacy-Promps anderer Rollen bleiben tabu.
    by_id = {str(p["id"]): p for p in profiles}
    expected_prompt_pins = {
        "usecase_workflow_architect": (
            "1179683a908913f1a3986c7aa06ef5a4edd289d7854df3013e61a4eb003e86df"
        ),
        "hr_recruiter": (
            "5e10cb6fb71b543069c068889d5b92581760e8bb149d377c7c2d0d55e38cb8bf"
        ),
    }
    for agent_id, digest in expected_prompt_pins.items():
        assert pins.get(agent_id) == digest, agent_id
        assert _hash(by_id[agent_id]["prompt"]) == digest, agent_id


def test_prompt_registry_promotion_refreshes_pin_with_rollback(monkeypatch, tmp_path):
    import backend.prompt_registry as pr

    profiles_file = tmp_path / "agent_profiles.json"
    rows = [{"id": "hr_recruiter", "prompt": "ALT", "system_prompt": "ALT", "tools": []}]
    profiles_file.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(pr, "PROFILES_FILE", str(profiles_file))
    db = str(tmp_path / "registry.db")
    calls: list[tuple[str, str]] = []
    monkeypatch.setattr(
        pr, "_refresh_pin_for_registry_prompt",
        lambda agent_id, prompt: calls.append((agent_id, prompt)),
    )
    reg = pr.PromptRegistry(db_path=db)
    res = reg.save_version("hr_recruiter", "NEUER REGISTRY-PROMPT", make_active=True)
    assert res["version_num"] == 1
    assert calls == [("hr_recruiter", "NEUER REGISTRY-PROMPT")]
    assert json.loads(profiles_file.read_text(encoding="utf-8"))[0]["prompt"] == "NEUER REGISTRY-PROMPT"

    def _boom(agent_id, prompt):
        raise RuntimeError("Pin-Refresh nicht verfuegbar")

    monkeypatch.setattr(pr, "_refresh_pin_for_registry_prompt", _boom)
    before = profiles_file.read_text(encoding="utf-8")
    with pytest.raises(RuntimeError):
        reg.save_version("hr_recruiter", "BOESER PROMPT", make_active=True)
    assert profiles_file.read_text(encoding="utf-8") == before
    assert reg.get_effective_prompt("hr_recruiter")["prompt"] == "NEUER REGISTRY-PROMPT"


def test_marketplace_recruit_rejects_unwired_template_skills(monkeypatch, tmp_path):
    from archon.routers import marketplace as mp
    import scripts.sync_soul_modes as ssm
    from backend import eu_ai_act_inventory as inv

    scope = "Keine Bewerbungsentscheidungen ohne HITL-Freigabe."
    prompt = f"# SOUL\n{ssm.ARCHON_NEGATIVE_SCOPE_MARKER}\n- {scope}\n"
    runtime, base, host, workspace = (tmp_path / n for n in ("runtime", "base", "host", "workspace"))
    host.mkdir()
    original_expanduser = os.path.expanduser
    monkeypatch.setattr(
        mp.os.path, "expanduser",
        lambda path: str(host) if path == "~/.hermes/profiles" else original_expanduser(path),
    )
    monkeypatch.setattr(mp, "HERMES_PROFILES_DIR", str(runtime))
    monkeypatch.setattr(mp, "HERMES_PROFILES_BASE", str(base))
    monkeypatch.setattr(mp, "require_admin_or_503", lambda _request: None)
    monkeypatch.setattr(mp, "_require_marketplace_backend", lambda _name: None)
    monkeypatch.setattr(mp, "add_ticker", lambda *_a, **_k: None)
    monkeypatch.setattr(
        mp, "get_template_detail",
        lambda _source, _tid: {"system_prompt": prompt, "skills": ["Research", "Tool Execution"]},
    )
    recorded = {"saves": [], "pins": []}
    existing = [{"id": "hr_recruiter", "negative_scope": scope, "skills": []}]
    monkeypatch.setattr(mp, "api_get_hermes_profiles", lambda: copy.deepcopy(existing))
    monkeypatch.setattr(
        mp, "invalidate_hermes_profiles_cache",
        lambda: recorded.__setitem__("saves", recorded["saves"]),
    )
    monkeypatch.setattr(
        mp, "_DEPS",
        {"save_all_agent_profiles": lambda rows: recorded["saves"].append(copy.deepcopy(rows))},
    )
    monkeypatch.setattr(
        ssm, "refresh_soul_pin_for_agents",
        lambda target_agent_id=None: recorded["pins"].append(target_agent_id) or {"pin_refreshed": True},
    )
    monkeypatch.setattr(inv, "WORKSPACE_DIR", str(workspace))
    with pytest.raises(HTTPException) as exc:
        mp.api_marketplace_recruit(
            SimpleNamespace(),
            mp.PassthroughBody(source="fabric", template_id="HR Recruiter"),
        )
    assert exc.value.status_code == 422
    assert exc.value.detail["code"] == "skills_unresolved"
    assert recorded["saves"] == [] and recorded["pins"] == []
    assert not runtime.exists() and not workspace.exists()


def test_org_hierarchy_role_and_deprecated_alias_guard():
    from backend.agent_aliases import UNKNOWN_AGENT_ID, resolve_agent_id

    org = _org()
    root = next(n for n in org["nodes"] if n["id"] == "default")
    assert root["role"] == "Hermes Orchestrator (Root)"
    known = {str(p["id"]) for p in _profiles()}
    for handle in ("synthese", "aggregation", "aggregator"):
        assert org["aliases"][handle] == UNKNOWN_AGENT_ID
        assert resolve_agent_id(handle, known) == UNKNOWN_AGENT_ID
