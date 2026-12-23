"""Welle F2c / Domäne 15 — rote Tests für Skill-Fail-Closed, Tier-Platzhalter,
Negativabgrenzung und den Handoff zum Compact-Tier im Chat.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from fastapi import HTTPException
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]

PLACEHOLDER = '{"APEX: an alle Agenten" if TIER==1 else "LEAD: nur an dein eigenes Team"}'


def _hr_profile():
    data = json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
    profiles = data if isinstance(data, list) else list(data.values())
    return next(p for p in profiles if p.get("id") == "hr_recruiter")


def test_skill_api_fails_closed_for_unwired_skill(monkeypatch):
    from archon.routers import skills as sk

    monkeypatch.setattr(sk, "find_skill_file", lambda skill_id: None)
    monkeypatch.setattr(sk, "GLOBAL_HERMES_SKILLS", [])
    with pytest.raises(HTTPException) as exc:
        sk.api_get_single_hermes_skill("email")
    assert exc.value.status_code == 404
    assert isinstance(exc.value.detail, dict)
    assert exc.value.detail.get("code") == "skill_not_wired"
    assert exc.value.detail.get("file_path", "") == ""


def test_skill_api_does_not_invent_domain_competency_content(monkeypatch):
    from archon.routers import skills as sk

    monkeypatch.setattr(sk, "find_skill_file", lambda skill_id: None)
    for skill_id in ("devops", "productivity", "creative", "web"):
        with pytest.raises(HTTPException) as exc:
            sk.api_get_single_hermes_skill(skill_id)
        assert exc.value.status_code == 404, skill_id


def test_skill_api_global_catalog_is_not_a_fabrication_fallback(monkeypatch):
    from archon.routers import skills as sk

    monkeypatch.setattr(sk, "find_skill_file", lambda skill_id: None)
    monkeypatch.setattr(
        sk,
        "GLOBAL_HERMES_SKILLS",
        [{"id": "catalog-only", "name": "Katalog", "category": "X", "description": "nur Katalog", "tags": []}],
    )
    with pytest.raises(HTTPException) as exc:
        sk.api_get_single_hermes_skill("catalog-only")
    assert exc.value.status_code == 404
    assert exc.value.detail.get("code") == "skill_not_wired"


def test_profile_skill_resolution_filters_unwired_names():
    from archon.core import profiles as pr

    def _resolver(name):
        return r"C:\tmp\real\SKILL.md" if name == "real-skill" else None

    wired, unresolved = pr.resolve_wired_skills(
        ["email", "real-skill", "devops", "real-skill"], resolver=_resolver
    )
    assert wired == ["real-skill"]
    assert unresolved == ["email", "devops"]


def test_cached_profile_path_also_filters_unwired_skills(monkeypatch):
    """Der Import-Pre-Warm-Cache darf die Fail-Closed-Filterung nicht umgehen."""
    from archon.core import profiles as pr

    monkeypatch.setattr(
        pr, "_HERMES_PROFILES_CACHE",
        [{"id": "cache-agent", "skills": ["email", "real-skill"], "prompt": "You are X."}],
    )
    monkeypatch.setattr(pr, "_HERMES_PROFILES_CACHE_TIME", time.time())
    monkeypatch.setattr(pr, "_HERMES_PROFILES_CACHE_MTIME", 0.0)
    monkeypatch.setattr(
        pr, "resolve_wired_skills",
        lambda skills, resolver=None: (["real-skill"], ["email"]),
    )
    out = pr.api_get_hermes_profiles(lang="de")
    prof = next(p for p in out if p.get("id") == "cache-agent")
    assert prof["skills"] == ["real-skill"]
    assert prof["skills_unresolved"] == ["email"]


def test_tier_placeholder_is_no_longer_a_noop(monkeypatch):
    from archon.core import delegation as dg
    from archon.core.constants import DELEGATION_PROTOCOL_PROMPT

    assert PLACEHOLDER in DELEGATION_PROTOCOL_PROMPT, (
        "delegation.py:1400-1403 ersetzt einen Platzhalter, der nicht im Konstanten-Text steht"
    )
    monkeypatch.setattr(
        dg, "_load_org_hierarchy_map", lambda: {"apex": {"tier": 1}, "lead": {"tier": 2}}
    )
    monkeypatch.setattr(dg, "_build_kader_roster_summary", lambda: "")
    apex = dg._get_delegation_prompt_for("apex")
    lead = dg._get_delegation_prompt_for("lead")
    assert "APEX: an alle Agenten" in apex and PLACEHOLDER not in apex
    assert "LEAD: nur an dein eigenes Team" in lead and PLACEHOLDER not in lead


def test_negative_scope_is_language_consistent_and_not_duplicated():
    from archon.core.profiles import append_negative_scope

    prof = _hr_profile()
    # scripts/sync_soul_modes.py:1861-1867 — kanonischer Prompt ist DE, die EN
    # Variante liegt in prompt_en; append_negative_scope() waehlt sprachkonsistent.
    # F6: der SSOT-Feldtext trägt einen zusätzlichen Verweis-Satz, der im
    # Prompt selbst als eigene Referenzzeile steht. Vergleich daher auf dem
    # kanonischen Kern vor " Verweis:"/" Referral:" (agent_profiles.json,
    # hr_recruiter.negative_scope[_en]).
    de = prof["negative_scope"].split(" Verweis:")[0]
    en = prof["negative_scope_en"].split(" Referral:")[0]
    assert de in prof["prompt"]
    assert en in prof["prompt_en"]
    out = append_negative_scope(prof["prompt"], prof)
    assert out.count("NEGATIVE_SCOPE") == 1
    assert "never make hiring or candidate decisions" not in out


def test_negative_scope_english_prompt_gets_english_scope_once():
    from archon.core.profiles import append_negative_scope

    prof = _hr_profile()
    out = append_negative_scope("You are a hiring assistant. Never fabricate facts.", prof)
    assert prof["negative_scope_en"] in out
    assert prof["negative_scope"] not in out
    assert out.count("NEGATIVE_SCOPE") == 1


@pytest.mark.xfail(reason="HANDOFF: archon/routers/chat.py (tabu) nutzt weiter nur Compact-EN im Chat")
def test_handoff_chat_chat_path_resolves_soul_tier():
    src = bereich_text("archon/routers/chat.py")
    assert "format_soul_tier_block" in src and "resolve_effective_soul_mode" in src
