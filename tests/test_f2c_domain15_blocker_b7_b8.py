"""Welle F2c / Domäne 15 — rote Tests für B7 (souls/-Mount) und B8 (Pin-Quelle).

Nur lesende Tests gegen die Arbeitskopie; keine Container-Neustarts, keine Commits.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]


def _profiles():
    data = json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
    return data if isinstance(data, list) else list(data.values())


def test_b7_souls_directory_is_mounted_readonly_into_archon_container():
    compose = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
    service = compose["services"]["archon-os"]
    volumes = [str(v) for v in service.get("volumes", [])]
    soul_mounts = [v for v in volumes if ":/app/souls" in v]
    assert any(v.endswith(":/app/souls:ro") for v in soul_mounts), (
        f"kein read-only souls/-Mount im archon-os-Service: {soul_mounts}"
    )
    assert (ROOT / "souls" / "hr_recruiter" / "SOUL.md").is_file()


def test_b8_inventory_pin_hashes_the_injected_prompt_not_a_soul_file():
    from backend import eu_ai_act_inventory as eu

    profiles = _profiles()
    inventory = json.loads((ROOT / "data" / "eu_ai_act_inventory.json").read_text(encoding="utf-8"))
    prompts = {str(p.get("id")): p.get("prompt") or p.get("system_prompt") or "" for p in profiles}
    assert len(inventory) == len(profiles) == 71
    mismatches = [
        item["agent_id"]
        for item in inventory
        if item.get("soul_sha256") != eu._hash_soul_text(prompts.get(item.get("agent_id"), ""))
    ]
    assert mismatches == [], f"Pin != injizierter Prompt: {mismatches}"
    assert eu.SOUL_HASH_SOURCE == "profile_prompt_v2"
    # Beweis, dass NICHT die Datei souls/<id>/SOUL.md gepinnt wird (User-Entscheidung 2).
    canon = (ROOT / "souls" / "hr_recruiter" / "SOUL.md").read_text(encoding="utf-8")
    assert eu._hash_soul_text(prompts["hr_recruiter"]) != eu._hash_soul_text(canon)


def test_b8_pin_and_live_hash_use_one_injected_prompt_resolver(monkeypatch):
    """Pin-Erzeugung und Dispatch-Live-Hash MÜSSEN denselben Text hashen."""
    from backend import eu_ai_act_inventory as eu

    sentinel = "exakt injizierter prompt — keine Datei\n"
    expected = eu._hash_soul_text(sentinel)  # identische Normalisierung wie im Pin
    monkeypatch.setattr(eu, "resolve_injected_prompt", lambda *args, **kwargs: sentinel)
    assert eu.compute_live_soul_sha256("hr_recruiter") == expected
    assert eu._compute_soul_sha256({"id": "hr_recruiter"}) == expected


def test_b8_pin_fails_closed_when_no_injected_prompt_exists(tmp_path):
    """Fehlt der Prompt, darf kein SOUL-Artefakt als Pin-Ersatz herhalten."""
    from backend import eu_ai_act_inventory as eu

    fake = tmp_path / "profiles.json"
    fake.write_text(
        json.dumps([{"id": "hr_recruiter", "name": "ohne Prompt"}]), encoding="utf-8"
    )
    assert (ROOT / "souls" / "hr_recruiter" / "SOUL.md").is_file()
    assert eu.compute_live_soul_sha256("hr_recruiter", profiles_file=str(fake)) is None


@pytest.mark.xfail(reason="HANDOFF: anderer Agent korrigiert Dispatch-Hash in archon/core/delegation.py (tabu)")
def test_handoff_dispatch_hash_uses_shared_prompt_resolver():
    src = (ROOT / "archon" / "core" / "delegation.py").read_text(encoding="utf-8")
    assert "compute_live_soul_sha256" in src, (
        "delegation.py:929-947/_canonical_soul_sha256_for_dispatch hashlt weiter "
        "souls/<id>/SOUL.md; auf backend.eu_ai_act_inventory.compute_live_soul_sha256 umstellen"
    )


def test_drift_checker_ci_gate_flags_inventory_pin_mismatch(tmp_path):
    """CI-Gate: 0 Pin-Mismatches gegen den tatsaechlich injizierten Prompt."""
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "f2c_drift", ROOT / "scripts" / "check_soul_ssot_drift.py"
    )
    drift = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(drift)

    (tmp_path / "data").mkdir()
    (tmp_path / "agent_profiles.json").write_text(
        json.dumps([{"id": "agent_a", "prompt": "You are A. Never fabricate facts."}]),
        encoding="utf-8",
    )
    (tmp_path / "data" / "eu_ai_act_inventory.json").write_text(
        json.dumps([{"agent_id": "agent_a", "soul_sha256": "0" * 64}]),
        encoding="utf-8",
    )
    problems = drift.check_inventory_pins(tmp_path)
    assert any("agent_a" in p and "pin" in p.lower() for p in problems), problems
