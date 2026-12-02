"""M9 (Phase 3): Architektur-Gates, Soul-/Prompt-SSOT, Skill-Refs,
Rollen-Trennschärfe, APEX-Zyklus und Trace-Drei-Zustand.

Rot vor Patch: die Negativtests in dieser Datei laufen gegen den unpatchten
Stand (Arbeitsbasis eb119389e0dfde6ffa1a7956afd954b050557c14) rot.
Nur gezielte Tests, keine Gesamt-Suite.
"""
from __future__ import annotations

import ast
import asyncio
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------------------
# F1 — Architektur-Budget: Marker statt LOC, gerichtete Zyklen
# ---------------------------------------------------------------------------

def _scan_and_budget():
    from scripts.check_arch_boundaries import load_budget, scan_repository
    return scan_repository(ROOT), load_budget(ROOT / "config" / "architecture_budget.json")


def test_f1_type_ignore_ratchet_uses_real_marker_counts():
    scan, budget = _scan_and_budget()
    allow = budget["allowlists"]["type_ignores"]
    for path, actual in sorted(scan["type_ignores"].items()):
        assert allow.get(path) == actual, (
            f"{path}: Ratchet {allow.get(path)} ist keine Marker-Zählung ({actual})"
        )
    assert sum(allow.values()) <= sum(scan["type_ignores"].values()) + 5


def test_f1_extra_marker_is_red():
    from scripts.check_arch_boundaries import evaluate_type_ignores
    scan, budget = _scan_and_budget()
    path = sorted(scan["type_ignores"])[0]
    poisoned = dict(scan["type_ignores"])
    poisoned[path] += 1
    violations = evaluate_type_ignores(poisoned, budget)
    assert any(path in item for item in violations), violations


def test_f1_reversed_directed_cycle_is_red():
    from scripts.check_arch_boundaries import evaluate_cycles
    _, budget = _scan_and_budget()
    pair = "backend.alpha -> backend.beta"
    budget["allowlists"]["cycles"]["pairs"] = [pair]
    violations = evaluate_cycles([("backend.beta", "backend.alpha")], budget)
    assert any("new import cycle" in item for item in violations), violations


def test_f1_gate_green_on_clean_tree():
    proc = subprocess.run(
        [sys.executable,
         "scripts/check_arch_boundaries.py", "--root", ".",
         "--budget", "config/architecture_budget.json"],
        cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    assert proc.returncode == 0, (proc.stdout[-2000:], proc.stderr[-2000:])


# ---------------------------------------------------------------------------
# F2 — .importlinter: Root-Core-Module einbeziehen
# ---------------------------------------------------------------------------

def _importlinter_contracts():
    import configparser
    parser = configparser.ConfigParser(
        inline_comment_prefixes=("#",), strict=False, interpolation=None
    )
    parser.read(ROOT / ".importlinter", encoding="utf-8")
    roots = parser.get("importlinter", "root_packages", fallback="").split()
    contracts: dict[str, dict] = {}
    for section in parser.sections():
        if section.startswith("importlinter:contract:"):
            name = section.split(":", 2)[2]
            contracts[name] = {
                key: value.split()
                for key, value in parser.items(section)
                if key in ("source_modules", "forbidden_modules", "type")
            }
    return roots, contracts


def test_f2_root_core_contract_is_documented_in_importlinter():
    text = (ROOT / ".importlinter").read_text(encoding="utf-8")
    roots, contracts = _importlinter_contracts()
    assert "root-core-no-router-imports" in text
    assert "core_dispatcher" in text
    # import-linter 2.17 verweigert `.py`-Root-Module als root_packages.
    assert "core_dispatcher" not in roots
    assert "importlinter:contract:root-core-no-router-imports" not in contracts
    assert "core-no-router-imports" in contracts
    assert "archon.core" in contracts["core-no-router-imports"]["source_modules"]


def test_f2_budget_gate_enforces_root_core_contract():
    from scripts.check_arch_boundaries import evaluate_all
    scan, budget = _scan_and_budget()
    poisoned = dict(scan)
    poisoned["root_core_router_imports"] = [
        "root-core import cycle: core_dispatcher.py:1 -> archon.routers.chat"
    ]
    violations = evaluate_all(poisoned, budget)
    assert any("root-core import cycle" in item for item in violations), violations


def test_f2_import_linter_config_is_valid(monkeypatch):
    binary = ROOT / ".venv" / "Scripts" / "lint-imports.exe"
    if not binary.is_file():
        pytest.skip("lint-imports nicht installiert")
    proc = subprocess.run(
        [str(binary), "--no-logo", ".importlinter"], cwd=ROOT,
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    assert proc.returncode == 0, (proc.stdout[-1500:], proc.stderr[-1500:])


def test_f2_core_dispatcher_has_no_static_router_import():
    tree = ast.parse((ROOT / "core_dispatcher.py").read_text(encoding="utf-8"))
    bad = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            if node.module == "archon.routers" or node.module.startswith("archon.routers."):
                bad.append((node.lineno, node.module))
    assert not bad, bad


# ---------------------------------------------------------------------------
# F3 — soul_sha256 pinnt kanonisches souls/<id>/SOUL.md
# ---------------------------------------------------------------------------

def _soul_hash(agent_id: str) -> str:
    text = (ROOT / "souls" / agent_id / "SOUL.md").read_text(encoding="utf-8")
    normalized = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def test_f3_inventory_pins_canonical_soul():
    inventory = json.loads((ROOT / "data" / "eu_ai_act_inventory.json").read_text(encoding="utf-8"))
    bad = [item["agent_id"] for item in inventory if item.get("soul_sha256") != _soul_hash(item["agent_id"])]
    assert not bad, f"{len(bad)} Pins nicht gegen kanonisches SOUL.md: {bad[:5]}"


def test_f3_pin_source_is_canonical():
    from backend import eu_ai_act_inventory as inv
    assert inv.SOUL_HASH_SOURCE == "canonical_soul_md_v3"
    item = json.loads((ROOT / "data" / "eu_ai_act_inventory.json").read_text(encoding="utf-8"))[0]
    assert inv.compute_live_soul_sha256(item["agent_id"]) == item["soul_sha256"]


def test_f3_both_check_scripts_report_zero_deviations():
    py = sys.executable
    for script, args in (
        ("scripts/build_souls_ssot.py", ["--check"]),
        ("scripts/check_soul_ssot_drift.py", ["--allow-missing"]),
    ):
        proc = subprocess.run(
            [py, script, *args], cwd=ROOT,
            capture_output=True, text=True, encoding="utf-8", errors="replace",
        )
        assert proc.returncode == 0, (script, proc.stdout[-2000:], proc.stderr[-2000:])


# ---------------------------------------------------------------------------
# F4 — 0 unauflösbare Skill-Namen, API erfindet nichts
# ---------------------------------------------------------------------------

def test_f4_no_unresolved_skill_references():
    if not Path.home().joinpath(".gemini", "config", "skills").is_dir():
        pytest.skip("~/.gemini/config/skills nicht vorhanden (CI-Umgebung)")
    from archon.routers.skills import _DOMAIN_COMPETENCIES, GLOBAL_HERMES_SKILLS, find_skill_file

    profiles = json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
    refs = {s for prof in profiles for s in (prof.get("skills") or [])}
    refs.update(item["id"] for item in GLOBAL_HERMES_SKILLS)
    refs.update(_DOMAIN_COMPETENCIES)
    unresolved = sorted(ref for ref in refs if not find_skill_file(ref))
    assert not unresolved, f"{len(unresolved)} unauflösbare Skills: {unresolved[:15]}"


def test_f4_unknown_skill_id_is_not_invented():
    from fastapi import HTTPException

    from archon.routers.skills import api_get_single_hermes_skill

    with pytest.raises(HTTPException) as exc:
        api_get_single_hermes_skill("skill-gibt-es-nicht-m9")
    assert exc.value.status_code == 404
    assert "Fachkompetenz" not in json.dumps(exc.value.detail, ensure_ascii=False)


# ---------------------------------------------------------------------------
# F5/F6 — Tier-Text-Injektion & DE/EN-Negativscope genau einmal
# ---------------------------------------------------------------------------

def test_f5_delegation_protocol_carries_tier_text():
    from archon.core.delegation_parsing import _get_delegation_prompt_for

    apex = _get_delegation_prompt_for("default") or ""
    lead = _get_delegation_prompt_for("system_architect_orchestrator") or ""
    assert "APEX: an alle Agenten" in apex
    assert "LEAD: nur an dein eigenes Team" in lead
    placeholder = '{"APEX: an alle Agenten" if TIER==1 else "LEAD: nur an dein eigenes Team"}'
    assert placeholder not in apex and placeholder not in lead


def test_f6_negative_scope_is_injected_only_once():
    import core_dispatcher

    dedupe = getattr(core_dispatcher, "_dedupe_negative_scope", None)
    assert callable(dedupe), "Dispatcher benötigt einen idempotenten Negativscope-Normalisierer"
    prof = next(
        p for p in json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
        if p.get("id") == "hr_recruiter"
    )
    de = str(prof.get("negative_scope") or "")
    en = str(prof.get("negative_scope_en") or "")
    prompt = f" BASIS \n{de}\n{en}\nNEGATIVE_SCOPE (Strikt verboten): {de} | {en}\n{de}"
    result = dedupe(prompt, prof)
    assert result.count(de) <= 1, result
    assert result.count(en) <= 1, result
    assert result.count("NEGATIVE_SCOPE") <= 1, result


# ---------------------------------------------------------------------------
# F7 — Canary-Promotion nur nach Eval-Gate
# ---------------------------------------------------------------------------

def test_f7_canary_100_cannot_bypass_eval_gate(tmp_path: Path):
    from backend.prompt_registry import PromptRegistry

    registry = PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("m9-agent", "STABLE", make_active=True)
    registry.save_version("m9-agent", "UNEVALUATED", make_active=False)
    with pytest.raises(ValueError, match="eval_gate"):
        registry.set_canary("m9-agent", 2, 100)
    effective = registry.get_effective_prompt("m9-agent", "task-m9")
    assert effective["prompt"] == "STABLE"
    assert effective["is_canary"] is False


def test_f7_legacy_full_canary_is_fail_closed(tmp_path: Path):
    from backend.prompt_registry import PromptRegistry

    registry = PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("m9-agent", "STABLE", make_active=True)
    registry.save_version("m9-agent", "UNEVALUATED", make_active=False)
    with registry._get_conn() as conn:
        conn.execute(
            "UPDATE prompt_versions SET canary_percentage=100 WHERE agent_id=? AND version_num=2",
            ("m9-agent",),
        )
        conn.commit()
    effective = registry.get_effective_prompt("m9-agent", "task-m9")
    assert effective["prompt"] == "STABLE"


# ---------------------------------------------------------------------------
# F8 — APEX-Zyklus: CEO Wurzel, default -> CEO, CEO.supervisor_id leer
# ---------------------------------------------------------------------------

def _org_nodes():
    org = json.loads((ROOT / "config" / "org_hierarchy.json").read_text(encoding="utf-8"))
    nodes = org.get("nodes")
    if isinstance(nodes, dict):
        return {key: value for key, value in nodes.items() if isinstance(value, dict)}
    return {
        str(n.get("id") or n.get("agent_id")): n
        for n in (nodes or []) if isinstance(n, dict)
    }


def test_f8_ceo_is_root_without_supervisor():
    nodes = _org_nodes()
    assert nodes["default"].get("supervisor_id") == "executive_decision_architect"
    assert not str(nodes["executive_decision_architect"].get("supervisor_id") or "").strip()


def test_f8_supervisor_chain_has_no_apex_cycle():
    nodes = _org_nodes()
    seen: set[str] = set()
    cursor = "default"
    while cursor:
        assert cursor not in seen, f"APEX-Zyklus bei {cursor}"
        seen.add(cursor)
        cursor = str(nodes[cursor].get("supervisor_id") or "").strip()
    assert "executive_decision_architect" in seen


# ---------------------------------------------------------------------------
# F9 — Mission Control: Drei-Zustands-Korrelation
# ---------------------------------------------------------------------------

def test_f9_trace_event_exposes_three_state_correlation():
    from archon.routers.mission_control import build_trace_error_event

    event = build_trace_error_event("task-m9", {
        "trace_id": "trace-m9",
        "chains": [[{"span_id": "s1"}]],
        "complete": False,
        "tree_complete": True,
        "correlation_state": "best_effort",
        "verified_hops": 1,
        "hop_count": 2,
        "error_count": 1,
        "notes": ["teilweise verifiziert"],
    })
    assert event is not None
    data = event["data"]
    assert data["correlation_state"] == "best_effort"
    assert data["tree_complete"] is True
    assert data["verified_hops"] == 1 and data["hop_count"] == 2
    assert "complete" not in data or data["complete"] is False


def test_f9_degraded_endpoint_reports_missing_state(monkeypatch):
    from archon.routers import mission_control as mc
    from backend import trace_bridge

    def _broken(*_args, **_kwargs):
        raise RuntimeError("kein Trace-Baum")

    async def _run():
        return await mc.get_mission_control_trace_chain("task-m9")

    monkeypatch.setattr(trace_bridge, "causal_error_chain", _broken)
    response = asyncio.run(_run())
    assert response["correlation_state"] == "missing"
    assert response["complete"] is False
