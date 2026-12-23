"""H7 HIGH-Funde: Prompt-Registry, Marktplatz-Skill-Scope, Hop-Korrelation.

Rot vor Patch, gruen danach. Alle Tests rufen echte Produktivfunktionen auf;
Nebenwirkungen (SSOT, DB, SOUL-Artefakte, HTTP) werden per monkeypatch
ersetzt. tests/conftest.py bleibt unberuehrt.
"""
from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]


def _write_profiles(path: Path, agent_id: str = "h7-agent") -> None:
    path.write_text(
        json.dumps([{
            "id": agent_id,
            "prompt": "ALT",
            "system_prompt": "ALT",
            "prompt_en": "ALT_EN",
            "system_prompt_en": "ALT_EN",
        }], ensure_ascii=False),
        encoding="utf-8",
    )


def _read_profile(path: Path, agent_id: str = "h7-agent") -> dict:
    profiles = json.loads(path.read_text(encoding="utf-8"))
    return next(p for p in profiles if p.get("id") == agent_id)


def _reset_trace_context(tc) -> None:
    tc._current_trace.set("")
    tc._current_span.set("")
    tc._current_tracestate.set("")
    tc._current_sampled.set(None)
    tc._outbound_hop_parents.set({})


# ---------------------------------------------------------------- N15-F03

def test_h7_save_version_syncs_prompt_and_system_prompt_atomically(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from archon.core import profiles as profiles_mod
    from backend import prompt_registry as pr

    profiles_file = tmp_path / "agent_profiles.json"
    _write_profiles(profiles_file)
    monkeypatch.setattr(pr, "PROFILES_FILE", str(profiles_file))

    invalidations: list[int] = []
    monkeypatch.setattr(
        profiles_mod, "invalidate_hermes_profiles_cache",
        lambda: invalidations.append(1), raising=False,
    )

    registry = pr.PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("h7-agent", "NEU", make_active=True)

    prof = _read_profile(profiles_file)
    assert prof["prompt"] == "NEU"
    assert prof["system_prompt"] == "NEU", "Chat-Pfade lesen system_prompt zuerst"
    assert prof["prompt_en"] == "NEU"
    assert prof["system_prompt_en"] == "NEU"
    assert invalidations, "Registry muss den Profil-Cache nach dem Schreiben invalidieren"


def test_h7_promotion_syncs_system_prompt(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from archon.core import profiles as profiles_mod
    from backend import prompt_registry as pr

    profiles_file = tmp_path / "agent_profiles.json"
    _write_profiles(profiles_file)
    monkeypatch.setattr(pr, "PROFILES_FILE", str(profiles_file))
    monkeypatch.setattr(
        profiles_mod, "invalidate_hermes_profiles_cache", lambda: None, raising=False
    )

    registry = pr.PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("h7-agent", "STABLE", make_active=True)
    registry.save_version("h7-agent", "KANDIDAT", make_active=False)
    with registry._get_conn() as conn:
        conn.execute(
            "UPDATE prompt_versions SET performance_score = 0.95 "
            "WHERE agent_id = ? AND version_num = 2", ("h7-agent",)
        )
        conn.commit()

    result = registry.promote_canary("h7-agent", 2)
    assert result["active_version"] == 2
    prof = _read_profile(profiles_file)
    assert prof["prompt"] == "KANDIDAT"
    assert prof["system_prompt"] == "KANDIDAT", "Promotion darf nur einen Prompttext hinterlassen"


# ---------------------------------------------------------------- N15-F05

def _patch_marketplace_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, skills: list[str], wired
):
    from archon.routers import marketplace as mp
    from scripts import sync_soul_modes as sync

    profiles = [{
        "id": "hr_recruiter",
        "name": "Talent Acquisition",
        "skills": ["research"],
        "negative_scope": "Keine Vertragsberatung",
    }]
    monkeypatch.setattr(mp, "require_admin_or_503", lambda *a, **k: None)
    # Es geht um die Skill-Pruefung, die Sperre inaktiver Profile prueft test_profile_lock.py.
    monkeypatch.setattr("archon.routers._profile_lock.locked_ids", set)
    monkeypatch.setattr(mp, "api_get_hermes_profiles", lambda: deepcopy(profiles))
    monkeypatch.setattr(mp, "invalidate_hermes_profiles_cache", lambda: None)
    monkeypatch.setattr(mp, "resolve_wired_skills", lambda names: wired, raising=False)

    saved: list[list[dict]] = []
    monkeypatch.setitem(mp._DEPS, "save_all_agent_profiles", lambda rows: saved.append(deepcopy(rows)))
    synced: list[str] = []
    pinned: list[str] = []
    monkeypatch.setattr(
        sync, "sync_single_agent_capabilities_to_soul",
        lambda agent_id, **kwargs: synced.append(agent_id), raising=False,
    )
    def _fake_refresh_pin(target_agent_id=None):
        pinned.append(target_agent_id or "")
        return {"pin_refreshed": True}

    monkeypatch.setattr(
        sync, "refresh_soul_pin_for_agents",
        _fake_refresh_pin,
        raising=False,
    )

    mp.HERMES_PROFILES_DIR = str(tmp_path / "runtime")
    mp.HERMES_PROFILES_BASE = str(tmp_path / "base")
    monkeypatch.setattr(
        mp.os.path, "expanduser",
        lambda p: str(tmp_path / "host") if "hermes/profiles" in p.replace("\\", "/") else p,
    )
    return mp, saved, synced, pinned


def test_h7_unknown_skill_is_rejected_before_any_write(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    mp, saved, synced, pinned = _patch_marketplace_env(
        tmp_path, monkeypatch, ["luftschloss-skill"], ([], ["luftschloss-skill"])
    )
    monkeypatch.setattr(mp, "_marketplace_wired_skill_path", lambda name: "", raising=False)

    with pytest.raises(HTTPException) as exc:
        mp.api_assign_skill_to_profile(
            SimpleNamespace(), {"profile_id": "hr_recruiter", "skill_name": "luftschloss-skill"}
        )
    assert exc.value.status_code == 422
    assert saved == [], "bei 422 darf die Rollen-SSOT nicht geschrieben werden"
    assert synced == [] and pinned == [], "bei 422 darf kein SOUL/Pin-Refresh laufen"


def test_h7_known_skill_uses_canonical_skill_md_and_syncs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    canonical_dir = tmp_path / "canonical" / "email"
    canonical_dir.mkdir(parents=True)
    canonical = canonical_dir / "SKILL.md"
    canonical.write_text("ECHTE SKILL-SPEZIFIKATION\n", encoding="utf-8")

    mp, saved, synced, pinned = _patch_marketplace_env(
        tmp_path, monkeypatch, ["email"], (["email"], [])
    )
    monkeypatch.setattr(
        mp, "_marketplace_wired_skill_path", lambda name: str(canonical), raising=False
    )
    runtime_prof_dir = tmp_path / "runtime" / "hr_recruiter"
    runtime_prof_dir.mkdir(parents=True)

    result = mp.api_assign_skill_to_profile(
        SimpleNamespace(), {"profile_id": "hr_recruiter", "skill_name": "email"}
    )
    assert result["status"] == "success"
    assert saved and saved[-1][0]["skills"] == ["research", "email"]
    mirror = runtime_prof_dir / "skills" / "email.md"
    assert mirror.is_file()
    assert "ECHTE SKILL-SPEZIFIKATION" in mirror.read_text(encoding="utf-8")
    assert "Assigned Skill" not in mirror.read_text(encoding="utf-8"), "kein Platzhalter"
    assert synced == ["hr_recruiter"]
    assert pinned == ["hr_recruiter"]


# ---------------------------------------------------------------- N16-F02

def test_h7_probe_passes_response_body_to_three_state_correlation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend import trace_context as tc
    from backend import trace_hop_probe as thp

    correlations: list = []
    monkeypatch.setattr(
        tc, "_record_hop_correlation",
        lambda exchange, correlation, failure: correlations.append(correlation),
        raising=False,
    )
    _reset_trace_context(tc)
    try:
        tc.start_trace()
        with tc.child_span() as (_tid, _sid, _parent):
            headers = tc.inject_headers({"x-h7": "1"})
            response = SimpleNamespace(
                headers={}, content=b'{"executionId": "exec-h7-42"}'
            )
            thp._probe_http_response(
                tc.observe_outbound_response,
                tc.note_local_trace_error,
                headers,
                "https://n8n.example/webhook",
                response,
            )
        assert correlations, "der echte HTTP-Probe muss eine Korrelation auswerten"
        corr = correlations[-1]
        assert corr.verification == "best_effort"
        assert corr.source == "n8n_execution_id"
        assert corr.correlation_id == "exec-h7-42"
    finally:
        _reset_trace_context(tc)


def test_h7_probe_caps_response_body_and_reports_missing_honestly(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend import trace_context as tc
    from backend import trace_hop_probe as thp

    seen_bodies: list[bytes] = []
    original_observe = tc.observe_outbound_response

    def _spy(url, sent_headers, response_headers=None, response_body=None, error=""):
        seen_bodies.append(response_body if isinstance(response_body, bytes) else b"")
        return original_observe(
            url, sent_headers, response_headers, response_body=response_body, error=error
        )

    correlations: list = []
    monkeypatch.setattr(tc, "observe_outbound_response", _spy)
    monkeypatch.setattr(
        tc, "_record_hop_correlation",
        lambda exchange, correlation, failure: correlations.append(correlation),
        raising=False,
    )
    _reset_trace_context(tc)
    try:
        tc.start_trace()
        with tc.child_span() as (_tid, _sid, _parent):
            headers = tc.inject_headers({"x-h7": "2"})
            huge = b'{"executionId": "' + b"x" * 200000 + b'"}'
            thp._probe_http_response(
                _spy, tc.note_local_trace_error, headers, "https://n8n.example/webhook",
                SimpleNamespace(headers={}, content=huge),
            )
            thp._probe_http_response(
                _spy, tc.note_local_trace_error, headers, "https://n8n.example/webhook",
                SimpleNamespace(headers={}, content=b"{}"),
            )
        assert seen_bodies and 0 < len(seen_bodies[0]) <= 65536, "Body hart auf 64 kB begrenzt"
        assert seen_bodies[1] == b"{}"
        assert len(correlations) >= 2
        assert correlations[-1].verification == "missing", "ohne Beleg darf nichts erfunden werden"
        assert correlations[-1].source == "none"
    finally:
        _reset_trace_context(tc)
