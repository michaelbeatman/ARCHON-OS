"""Welle F2c / Domäne 15 — rote Tests für B7 (souls/-Mount) und B8 (Pin-Quelle).

Nur lesende Tests gegen die Arbeitskopie; keine Container-Neustarts, keine Commits.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest
import yaml
from quelltext import bereich_text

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


def test_b8_inventory_pin_hashes_canonical_soul_md():
    from backend import eu_ai_act_inventory as eu

    profiles = _profiles()
    inventory = json.loads((ROOT / "data" / "eu_ai_act_inventory.json").read_text(encoding="utf-8"))
    assert len(inventory) == len(profiles) == 73
    mismatches = [
        item["agent_id"]
        for item in inventory
        if item.get("soul_sha256") != eu.compute_live_soul_sha256(item.get("agent_id"))
    ]
    assert mismatches == [], f"Pin != kanonisches SOUL.md: {mismatches}"
    assert eu.SOUL_HASH_SOURCE == "canonical_soul_md_v3"
    canon = (ROOT / "souls" / "hr_recruiter" / "SOUL.md").read_text(encoding="utf-8")
    prompt = next(p for p in profiles if p.get("id") == "hr_recruiter").get("prompt") or ""
    # scripts/sync_soul_modes.py:1861-1867 — der Profil-Prompt wird aus dem
    # kanonischen SOUL.md erzeugt; Pin-Quelle und Prompt sind jetzt IDENTISCH.
    # Die alte Erwartung (Prompt != SOUL.md) beschrieb den veralteten
    # Legacy-Persona-Text und ist mit dem Generator-SSOT nicht mehr vereinbar.
    assert eu._hash_soul_text(prompt) == eu._hash_soul_text(canon)
    # F12: realer Hash des kanonischen SOUL.md nach Generator-Sync (Pin-Quelle).
    assert eu._hash_soul_text(canon) == (
        "5e10cb6fb71b543069c068889d5b92581760e8bb149d377c7c2d0d55e38cb8bf"
    )


def test_b8_pin_and_live_hash_use_one_injected_prompt_resolver(monkeypatch):
    """Pin-Erzeugung und Dispatch-Live-Hash MÜSSEN denselben Text hashen."""
    from backend import eu_ai_act_inventory as eu

    sentinel = "kanonisches SOUL.md — keine Profil-Datei\n"
    expected = eu._hash_soul_text(sentinel)  # identische Normalisierung wie im Pin
    monkeypatch.setattr(eu, "_read_canonical_soul_text", lambda *args, **kwargs: sentinel)
    assert eu.compute_live_soul_sha256("hr_recruiter") == expected
    assert eu._compute_soul_sha256({"id": "hr_recruiter"}) == expected


def test_b8_pin_fails_closed_when_no_canonical_soul_exists(tmp_path, monkeypatch):
    """Fehlt das kanonische SOUL, darf kein Prompt-Artefakt als Pin-Ersatz herhalten."""
    from backend import eu_ai_act_inventory as eu

    monkeypatch.setattr(eu, "_read_canonical_soul_text", lambda *args, **kwargs: "")
    assert eu.compute_live_soul_sha256("hr_recruiter") is None
    assert eu._compute_soul_sha256({"id": "hr_recruiter"}) is None


@pytest.mark.xfail(reason="HANDOFF: anderer Agent korrigiert Dispatch-Hash in archon/core/delegation.py (tabu)")
def test_handoff_dispatch_hash_uses_shared_prompt_resolver():
    src = bereich_text("archon/core/delegation.py")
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
