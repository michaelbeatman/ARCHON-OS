"""Final MED A3 (15-02): founder fuehrt keine HR-Einzelfall-Skills.

Der strategische founder-Agent deklarierte die HR-Fachskills
``skill-aufhebungsvertrag-abfindung``/``skill-arbeitsrecht-hr-governance``,
verbietet aber Einzelfallbearbeitung; beide wurden in den isolierten
Subagenten-Scope injiziert. CHRO bleibt alleiniger Inhaber.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HR_SKILLS = ("skill-aufhebungsvertrag-abfindung", "skill-arbeitsrecht-hr-governance")


def _profiles() -> dict:
    return {p["id"]: p for p in json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))}


def test_founder_profile_drops_hr_skills():
    founder = _profiles()["founder"]
    skills = founder.get("skills") or []
    for sk in HR_SKILLS:
        assert sk not in skills, f"founder fuehrt weiter {sk}"


def test_founder_isolated_scope_drops_hr_skills():
    from backend.delegation_isolation import resolve_isolated_execution_scope

    scope = resolve_isolated_execution_scope("founder")
    for sk in HR_SKILLS:
        assert sk not in scope["allowed_skills"], f"Subagenten-Scope injiziert {sk}"


def test_founder_soul_artifacts_drop_hr_skills():
    for rel in ("souls/founder/SOUL.md", "souls/founder/SOUL_PRO.md", "souls/founder/SOUL_FULL.md"):
        text = (ROOT / rel).read_text(encoding="utf-8")
        for sk in HR_SKILLS:
            assert sk not in text, f"{rel} fuehrt {sk}"


def test_chro_keeps_hr_skills():
    labor = _profiles()["labor_law_hr_governance"]
    skills = labor.get("skills") or []
    for sk in HR_SKILLS:
        assert sk in skills, f"CHRO verlor {sk}"
