"""Regressionstests fuer die Profil-SSOT: 72 kanonische Profile, roles.json als
Projektion, `detect_drift()` false. Drift=true wird nur in Wegwerf-Tempdirs
simuliert und ist keine Live-Erwartung."""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def _ids(path: Path) -> set:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        data = data.get("roles", [])
    return {str(item.get("id")) for item in data if isinstance(item, dict) and item.get("id")}


def test_p1_profile_ssot_is_consistent():
    """SSOT und abgeleitete Artefakte muessen konsistent sein."""
    import scripts.sync_profile_ssot as sso

    # Quelle: scripts/sync_profile_ssot.py:104-149 — Drift ist die Menge aus
    # ID-, Prompt- und Feldabweichungen; die Live-SSOT muss drift=false melden.
    live = sso.detect_drift(allow_missing_hermes=True)
    assert live["drift"] is False, live
    ssot = _ids(REPO_ROOT / "agent_profiles.json")
    roles = _ids(REPO_ROOT / "roles.json")
    assert len(ssot) >= 70
    assert roles == ssot
    # Die zuvor veralteten IDs duerfen nicht wieder auftauchen.
    assert "agility_story" not in roles
    assert "analyze_claims" not in roles
    profiles_dir = REPO_ROOT / ".hermes" / "profiles"
    if profiles_dir.is_dir():
        disk = {
            p.name for p in profiles_dir.iterdir()
            if p.is_dir() and not p.name.startswith(".")
        }
        # Archon legt den leeren Ordner beim ersten Lesen an. Leer heisst: noch nichts synchronisiert.
        assert not disk or disk == ssot


def test_ensure_profile_env_file_writes_provider_key_and_preserves_existing(tmp_path):
    """Hermes liest Provider-Keys strikt pro Profil (.env im Profilordner):
    fehlende Schluessel werden aus der Quelle ergaenzt, vorhandene nie
    ueberschrieben oder dupliziert."""
    import scripts.sync_profile_ssot as sso

    pdir = tmp_path / "prof"
    pdir.mkdir()
    source = {"OPENROUTER_API_KEY": "sk-test-123", "OMNIROUTE_API_KEY": "omni-xyz"}
    assert sso.ensure_profile_env_file(str(pdir), "openrouter", source) is True
    env = (pdir / ".env").read_text(encoding="utf-8")
    assert "OPENROUTER_API_KEY=sk-test-123" in env
    assert "OMNIROUTE_API_KEY" not in env  # nur der Provider-Schluessel

    # Vorhandener (nutzereditierter) Wert bleibt, fehlender wird ergaenzt.
    (pdir / ".env").write_text("OPENROUTER_API_KEY=sk-custom\n", encoding="utf-8")
    assert sso.ensure_profile_env_file(str(pdir), "openrouter", source) is True
    env2 = (pdir / ".env").read_text(encoding="utf-8")
    assert "OPENROUTER_API_KEY=sk-custom" in env2
    assert env2.count("OPENROUTER_API_KEY=") == 1

    # OmniRoute-Profil bekommt nur seinen Proxy-Key.
    pdir2 = tmp_path / "prof2"
    pdir2.mkdir()
    assert sso.ensure_profile_env_file(str(pdir2), "omniroute", source) is True
    env3 = (pdir2 / ".env").read_text(encoding="utf-8")
    assert "OMNIROUTE_API_KEY=omni-xyz" in env3
    assert "OPENROUTER_API_KEY" not in env3


def test_sync_profile_skills_copies_nested_skill_and_prunes(tmp_path, monkeypatch):
    """Index-basierter Skill-Sync: verschachtelte Skills (Kategorieordner)
    werden gefunden und kopiert; nicht zugewiesene Eintraege gepruned;
    Dotfiles (Bundled-Manifest) bleiben unberuehrt."""
    import archon.core.skill_index as skill_index
    import scripts.sync_profile_ssot as sso

    src_skill = tmp_path / "cat" / "bewerbungs-protokoll"
    src_skill.mkdir(parents=True)
    (src_skill / "SKILL.md").write_text("# Bewerbungs-Protokoll\n", encoding="utf-8")
    monkeypatch.setattr(
        skill_index, "build_skills_file_index",
        lambda force=False: {"bewerbungs-protokoll": str(src_skill / "SKILL.md")},
    )

    pdir = tmp_path / "prof"
    skills_sub = pdir / "skills"
    skills_sub.mkdir(parents=True)
    (skills_sub / ".bundled_manifest").write_text("x", encoding="utf-8")
    stale = skills_sub / "stale-skill"
    stale.mkdir()
    (stale / "SKILL.md").write_text("old", encoding="utf-8")

    copied = sso.sync_profile_skills(str(pdir), ["bewerbungs-protokoll"])
    assert copied == 1
    assert (skills_sub / "bewerbungs-protokoll" / "SKILL.md").exists()
    assert not stale.exists()
    assert (skills_sub / ".bundled_manifest").exists()


def test_p1_validator_reports_ssot_drift(tmp_path):
    """Der Pre-Flight-Validator muss Drift als Fehler melden (M9: Soul-SSOT)."""
    from backend.config_validator import ConfigValidator
    from scripts import sync_profile_ssot as sso

    work = tmp_path / "workspace"
    work.mkdir()
    # Minimale, aber vollstaendige SSOT-Struktur: agent_profiles.json ist die
    # Quelle, roles.json die Projektion; die Prompts selbst liegen seit M9 in
    # souls/<id>/SOUL.md. Die Projektion wird daher aus der SSOT erzeugt.
    shutil.copy(REPO_ROOT / "agent_profiles.json", work / "agent_profiles.json")
    profiles = json.loads((work / "agent_profiles.json").read_text(encoding="utf-8"))
    roles = [
        {field: p.get(field, [] if field in ("skills", "tools") else "") for field in sso.ROLE_FIELDS}
        for p in profiles
    ]
    (work / "roles.json").write_text(json.dumps(roles, ensure_ascii=False), encoding="utf-8")
    ssot_ids = {str(p["id"]) for p in profiles if isinstance(p, dict) and p.get("id")}
    (work / ".hermes" / "profiles").mkdir(parents=True)
    for pid in ssot_ids:
        (work / ".hermes" / "profiles" / pid).mkdir()

    validator = ConfigValidator(str(work))
    errors, warnings, stats = validator.validate_profile_ssot(ssot_ids)
    assert errors == []
    assert stats["ssot_profiles"] == len(ssot_ids)

    # Drift GEZIELT in der Wegwerfkopie simulieren: eine Rolle entfernen.
    roles = json.loads((work / "roles.json").read_text(encoding="utf-8"))
    victim_id = roles[0]["id"]
    roles = [r for r in roles if r["id"] != victim_id]
    (work / "roles.json").write_text(json.dumps(roles), encoding="utf-8")
    errors, _, _ = validator.validate_profile_ssot(ssot_ids)
    assert any("fehlen" in e for e in errors)


def test_p1_sync_script_check_detects_and_syncs(tmp_path, monkeypatch):
    """--check meldet Drift, ein Sync behebt ihn (M9: Soul-/Profil-SSOT)."""
    import scripts.sync_profile_ssot as sso

    work = tmp_path / "workspace"
    work.mkdir()
    profiles = json.loads((REPO_ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
    roles = [
        {field: p.get(field, [] if field in ("skills", "tools") else "") for field in sso.ROLE_FIELDS}
        for p in profiles
    ]
    (work / "agent_profiles.json").write_text(
        json.dumps(profiles, ensure_ascii=False), encoding="utf-8"
    )
    (work / "roles.json").write_text(json.dumps(roles, ensure_ascii=False), encoding="utf-8")
    hermes = work / ".hermes" / "profiles"
    hermes.mkdir(parents=True)
    for p in profiles:
        (hermes / str(p["id"])).mkdir()

    monkeypatch.setattr(sso, "PROFILES_JSON", str(work / "agent_profiles.json"))
    monkeypatch.setattr(sso, "ROLES_JSON", str(work / "roles.json"))
    monkeypatch.setattr(sso, "HERMES_PROFILES", str(hermes))

    report = sso.detect_drift(allow_missing_hermes=True)
    assert report["drift"] is False
    assert report["prompt_mismatch"] == []

    # Drift: eine Rolle fehlt in der abgeleiteten Projektion.
    victim_id = roles[0]["id"]
    (work / "roles.json").write_text(
        json.dumps([r for r in roles if r["id"] != victim_id], ensure_ascii=False),
        encoding="utf-8",
    )
    drifted = sso.detect_drift(allow_missing_hermes=True)
    assert drifted["drift"] is True
    assert victim_id in drifted["missing_roles"]

    # Der Sync muss die Projektion aus der SSOT wiederherstellen.
    result = sso.sync()
    assert result["after"]["drift"] is False
    restored = json.loads((work / "roles.json").read_text(encoding="utf-8"))
    assert {r["id"] for r in restored} == {str(p["id"]) for p in profiles}
