"""Fix-H / B7: Marktplatz-Recruit darf Prompts nur mit Negativblock uebernehmen.

Alle Tests rufen die echte ``api_marketplace_recruit()`` auf; nur SSOT,
Dateisystem-Pfade und Pin-Refresh werden gemockt. Kein Test schreibt in das
reale Repo (souls/, agent_profiles.json, Inventar).
"""
from __future__ import annotations

import copy
import hashlib
import os
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

import scripts.sync_soul_modes as ssm
from archon.routers import marketplace as mp
from backend import eu_ai_act_inventory as inv

SCOPE = "Keine Bewerbungsentscheidungen ohne HITL-Freigabe durch einen Menschen."
MARKER = ssm.ARCHON_NEGATIVE_SCOPE_MARKER
PROFILE_ID = "hr_recruiter"
# archon/routers/marketplace.py:286-299 + archon/core/profiles.py:455-483:
# nur gegen den Skill-Datei-Index auflösbare Namen sind verdrahtet; die
# Platzhalter "Research"/"Tool Execution" gibt es dort nicht (422 fail-closed).
WIRED_SKILLS = ["chro-advisor", "ai-act-readiness"]


def _valid_prompt() -> str:
    return (
        "# Recruiter SOUL\nDu bist ein Recruiter.\n"
        f"{MARKER}\n## Explizit nicht erlaubt\n- {SCOPE}\n"
    )


def _expected_hash(prompt: str) -> str:
    normalized = prompt.replace("\r\n", "\n").replace("\r", "\n").strip()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _setup(monkeypatch, tmp_path, prompt: str, *, profile_exists: bool = True):
    runtime = tmp_path / "runtime"
    base = tmp_path / "base"
    host = tmp_path / "host"
    workspace = tmp_path / "workspace"
    host.mkdir()

    original_expanduser = os.path.expanduser
    monkeypatch.setattr(
        mp.os.path,
        "expanduser",
        lambda path: str(host) if path == "~/.hermes/profiles" else original_expanduser(path),
    )
    monkeypatch.setattr(mp, "HERMES_PROFILES_DIR", str(runtime))
    monkeypatch.setattr(mp, "HERMES_PROFILES_BASE", str(base))
    monkeypatch.setattr(mp, "require_admin_or_503", lambda _request: None)
    monkeypatch.setattr(mp, "_require_marketplace_backend", lambda _name: None)
    monkeypatch.setattr(mp, "resolve_wired_skills", lambda s: (list(s), []))
    monkeypatch.setattr(
        mp,
        "get_template_detail",
        lambda _source, _tid: {
            "name": "HR Recruiter",
            "category": "1. Strategie, Führung & Lebensplanung",
            "description": "Aus dem Marktplatz",
            "system_prompt": prompt,
            "skills": list(WIRED_SKILLS),
        },
    )
    monkeypatch.setattr(mp, "add_ticker", lambda *_args, **_kwargs: None)

    existing = [{
        "id": PROFILE_ID,
        "name": "Alt",
        "person_name": "Alt",
        "category": "alt",
        "negative_scope": SCOPE,
        "prompt": "alter Prompt",
        "system_prompt": "alter Prompt",
        "skills": ["alt"],
    }] if profile_exists else []

    from typing import Any

    state: dict[str, Any] = {
        "profiles": copy.deepcopy(existing),
        "saves": [],
        "pin_calls": [],
        "invalidations": 0,
    }

    def _get_profiles():
        return copy.deepcopy(state["profiles"])

    def _save_profiles(profiles):
        state["saves"].append(copy.deepcopy(profiles))
        state["profiles"] = copy.deepcopy(profiles)

    def _invalidate():
        state["invalidations"] += 1

    def _refresh(target_agent_id=None):
        state["pin_calls"].append(target_agent_id)
        return {"pin_refreshed": True, "target_agent_id": target_agent_id}

    monkeypatch.setattr(mp, "api_get_hermes_profiles", _get_profiles)
    monkeypatch.setattr(mp, "invalidate_hermes_profiles_cache", _invalidate)
    monkeypatch.setattr(mp, "_DEPS", {"save_all_agent_profiles": _save_profiles})
    monkeypatch.setattr(ssm, "refresh_soul_pin_for_agents", _refresh)
    # Pin-Quelle ist backend.eu_ai_act_inventory.WORKSPACE_DIR/souls/<id>/SOUL.md.
    monkeypatch.setattr(inv, "WORKSPACE_DIR", str(workspace))
    return state, runtime, workspace


def _post():
    from typing import Any, cast

    return mp.api_marketplace_recruit(
        cast(Any, SimpleNamespace()),
        cast(Any, mp.PassthroughBody)(source="fabric", template_id="HR Recruiter", name="HR Recruiter"),
    )


def test_b7_recruit_without_negative_marker_is_422_and_has_no_write_effect(monkeypatch, tmp_path):
    state, runtime, workspace = _setup(monkeypatch, tmp_path, "# SOUL ohne Negativblock\n")
    with pytest.raises(HTTPException) as exc:
        _post()
    assert exc.value.status_code == 422
    assert isinstance(exc.value.detail, dict) and exc.value.detail["code"] == "negative_scope_required"
    assert state["saves"] == []
    assert state["pin_calls"] == []
    assert state["invalidations"] == 0
    assert not runtime.exists()
    assert not workspace.exists()


def test_b7_recruit_with_marker_but_without_role_scope_is_422(monkeypatch, tmp_path):
    prompt = f"# SOUL\n{MARKER}\n## Explizit nicht erlaubt\n- Andere Abgrenzung\n"
    state, runtime, workspace = _setup(monkeypatch, tmp_path, prompt)
    with pytest.raises(HTTPException) as exc:
        _post()
    assert exc.value.status_code == 422
    assert state["saves"] == []
    assert not runtime.exists()
    assert not workspace.exists()


def test_b7_recruit_with_negative_scope_refreshes_pin_over_dispatched_prompt(monkeypatch, tmp_path):
    prompt = _valid_prompt()
    state, runtime, workspace = _setup(monkeypatch, tmp_path, prompt)
    result = _post()
    assert result["status"] == "success"
    assert state["pin_calls"] == [PROFILE_ID]
    saved = state["saves"][-1][0]
    assert saved["prompt"] == prompt
    assert saved["system_prompt"] == prompt
    assert saved["skills"] == WIRED_SKILLS
    canonical = workspace / "souls" / PROFILE_ID / "SOUL.md"
    assert canonical.read_text(encoding="utf-8").strip() == prompt.strip()
    runtime_soul = runtime / PROFILE_ID / "SOUL.md"
    assert runtime_soul.read_text(encoding="utf-8").strip() == prompt.strip()
    assert result["pin_refreshed"] is True
    assert result["soul_sha256"] == _expected_hash(prompt)
    assert inv.compute_live_soul_sha256(PROFILE_ID) == _expected_hash(prompt)


def test_b7_recruit_with_unknown_profile_is_422(monkeypatch, tmp_path):
    state, runtime, workspace = _setup(monkeypatch, tmp_path, _valid_prompt(), profile_exists=False)
    with pytest.raises(HTTPException) as exc:
        _post()
    assert exc.value.status_code == 422
    assert state["saves"] == []
    assert not runtime.exists()
    assert not workspace.exists()


def test_b7_failed_pin_refresh_rolls_back_and_is_500(monkeypatch, tmp_path):
    prompt = _valid_prompt()
    state, runtime, workspace = _setup(monkeypatch, tmp_path, prompt)
    old_runtime_dir = runtime / PROFILE_ID
    old_runtime_dir.mkdir(parents=True)
    old_soul = old_runtime_dir / "SOUL.md"
    old_soul.write_text("alter Prompt\n", encoding="utf-8")
    canon_dir = workspace / "souls" / PROFILE_ID
    canon_dir.mkdir(parents=True)
    canon_soul = canon_dir / "SOUL.md"
    canon_soul.write_text("alter Prompt\n", encoding="utf-8")
    monkeypatch.setattr(
        ssm,
        "refresh_soul_pin_for_agents",
        lambda target_agent_id=None: {"pin_refreshed": False, "target_agent_id": target_agent_id},
    )
    with pytest.raises(HTTPException) as exc:
        _post()
    assert exc.value.status_code == 500
    assert old_soul.read_text(encoding="utf-8") == "alter Prompt\n"
    assert canon_soul.read_text(encoding="utf-8") == "alter Prompt\n"
    assert state["profiles"][0]["prompt"] == "alter Prompt"
