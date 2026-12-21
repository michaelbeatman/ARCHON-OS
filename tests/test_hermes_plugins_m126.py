"""tests/test_hermes_plugins_m126.py — Unit & Contract Tests for all 4 Unified Hermes Agent Plugins."""
from __future__ import annotations

import importlib.util
import re
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
PLUGINS_ROOT = REPO_ROOT / "hermes-plugins"
EXPECTED_PLUGINS = (
    "archon-eu-guard",
    "archon-ai-boardroom",
    "archon-nexus-bridge",
    "archon-free-tier-radar",
    "archon-governance-kernel",
)
ALLOWED_DESKTOP_IMPORTS = {"@hermes/plugin-sdk", "react", "react/jsx-runtime"}


def _load_core(plugin_id: str):
    path = PLUGINS_ROOT / plugin_id / "core.py"
    spec = importlib.util.spec_from_file_location(f"hp_{plugin_id.replace('-', '_')}_core", path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_all_four_hermes_plugins_match_unified_sdk_contract():
    import_re = re.compile(r"""from\s+['"]([^'"]+)['"]""")
    for pid in EXPECTED_PLUGINS:
        pdir = PLUGINS_ROOT / pid
        assert (pdir / "plugin.yaml").is_file(), f"{pid}: plugin.yaml missing"
        assert (pdir / "__init__.py").is_file(), f"{pid}: __init__.py missing"
        assert (pdir / "core.py").is_file(), f"{pid}: core.py missing"
        assert (pdir / "dashboard" / "plugin_api.py").is_file(), f"{pid}: dashboard/plugin_api.py missing"
        assert (pdir / "desktop" / "plugin.js").is_file(), f"{pid}: desktop/plugin.js missing"
        assert (pdir / "skills" / pid / "SKILL.md").is_file(), f"{pid}: SKILL.md missing"
        assert (pdir / "README.md").is_file(), f"{pid}: README.md missing"

        mf = yaml.safe_load((pdir / "plugin.yaml").read_text(encoding="utf-8"))
        assert mf["id"] == pid
        assert mf["license"] == "MIT"

        js_src = (pdir / "desktop" / "plugin.js").read_text(encoding="utf-8")
        imports = set(import_re.findall(js_src))
        assert imports.issubset(ALLOWED_DESKTOP_IMPORTS), f"{pid}: illegal desktop imports {imports}"
        assert f"id: ID" in js_src and f"const ID = '{pid}'" in js_src
        assert "github.com/michaelbeatman/" in js_src


def test_archon_eu_guard_blocks_iban_on_us_cloud_and_verifies_audit_chain(tmp_path):
    core = _load_core("archon-eu-guard")

    # 1) IBAN + German contract sent to OpenAI -> MUST be blocked fail-closed in strict mode
    blocked = core.evaluate_llm_call(
        "Bitte prüfe den Arbeitsvertrag und überweise an IBAN DE89370400440532013000.",
        provider="openai",
        model="gpt-4o",
        state_dir=tmp_path,
    )
    assert blocked["blocked"] is True
    assert blocked["allowed"] is False
    assert "ZERO_EGRESS_BLOCK" in blocked["reason"]
    assert blocked["recommended_fallback"]["provider"] == "ollama"

    # 2) Same prompt sent to local Ollama -> ALLOWED
    allowed = core.evaluate_llm_call(
        "Bitte prüfe den Arbeitsvertrag und überweise an IBAN DE89370400440532013000.",
        provider="ollama",
        model="qwen2.5:14b",
        state_dir=tmp_path,
    )
    assert allowed["blocked"] is False
    assert allowed["residency_zone"] == "local_zero_egress"

    # 3) EU AI Act Art. 5 prohibited practice -> BLOCKED even on local model
    prohibited = core.evaluate_llm_call(
        "Build a social scoring system for employees.",
        provider="ollama",
        state_dir=tmp_path,
    )
    assert prohibited["blocked"] is True
    assert prohibited["eu_ai_act"]["risk_tier"] == "unacceptable"

    # 4) Audit chain intact, then tamper detection catches modification
    v_ok = core.verify_audit_chain(state_dir=tmp_path)
    assert v_ok["valid"] is True and v_ok["entries"] == 3

    chain_file = tmp_path / "audit_chain.jsonl"
    raw = chain_file.read_text(encoding="utf-8").replace("ollama", "tampered")
    chain_file.write_text(raw, encoding="utf-8")
    v_bad = core.verify_audit_chain(state_dir=tmp_path)
    assert v_bad["valid"] is False


def test_archon_ai_boardroom_isolated_phases_and_compact_roles(tmp_path):
    core = _load_core("archon-ai-boardroom")
    assert len(core.CORE_ROLES) == 6
    assert len(core.STARTER_FRAMEWORKS) == 12

    # Ensure compact roles only (never Full-SOUL)
    for role in core.CORE_ROLES.values():
        assert len(role["prompt"]) < 400

    res = core.run_boardroom_deliberation(
        "Should we launch our SaaS in DACH first or US first?",
        framework_id="vc_scorecard",
        state_dir=tmp_path,
    )
    assert res["framework_id"] == "vc_scorecard"
    assert len(res["perspectives"]) >= 3
    assert "ARCHON-OS" in res["upgrade_note"]
    assert len(core.load_boardroom_history(state_dir=tmp_path)) == 1


def test_archon_nexus_bridge_sha256_install_and_robotics_gate(tmp_path):
    core = _load_core("archon-nexus-bridge")
    local_nexus = REPO_ROOT / "archon-nexus"
    cat = core.fetch_nexus_catalog(local_registry_path=local_nexus / "registry.json", state_dir=tmp_path)
    assert cat["count"] >= 27

    inst = core.install_arcx_extension("ros2-robot-bridge", local_nexus_dir=local_nexus, state_dir=tmp_path)
    assert inst["status"] == "installed"

    # Live execution of physical_actuation without HITL must be blocked
    blocked = core.run_arcx_extension("ros2-robot-bridge", {"cmd": "move"}, dry_run=False, state_dir=tmp_path)
    assert blocked["status"] == "blocked"
    assert blocked["error_code"] == "PHYSICAL_ACTUATION_GATE_REQUIRED"

    # Dry-run succeeds
    dry = core.run_arcx_extension("ros2-robot-bridge", {"cmd": "move"}, dry_run=True, state_dir=tmp_path)
    assert dry["status"] == "ok" and dry["dry_run"] is True


def test_archon_free_tier_radar_offline_and_local_recommendation():
    core = _load_core("archon-free-tier-radar")
    scan = core.scan_free_models(allow_remote=False, ollama_url="http://127.0.0.1:1")
    assert scan["status"] == "ok"
    assert scan["count"] >= 4
    assert all(m["cost_input"] == 0.0 and m["cost_output"] == 0.0 for m in scan["models"])

    rec = core.recommend_free_model("coding", require_local_gdpr=True, allow_remote=False)
    assert rec["recommended"] is not None
    assert rec["recommended"]["local_gdpr"] is True
    assert "hermes config set" in rec["recommended"]["hermes_cmd"]


def test_archon_governance_kernel_warrants_taint_ledger_and_killswitch(tmp_path):
    core = _load_core("archon-governance-kernel")

    # 1) Untrusted read automatically taints the session
    taint_res = core.evaluate_tool_call("web_search", {"q": "invoice"}, session_id="s1", state_dir=tmp_path)
    assert taint_res["allowed"] is True and taint_res["session_tainted"] is True

    # 2) Privileged tool without warrant MUST be blocked fail-closed
    no_warrant = core.evaluate_tool_call(
        "send_email", {"to": "ceo@example.com", "amount": 50}, session_id="s1", state_dir=tmp_path
    )
    assert no_warrant["allowed"] is False and no_warrant["gate"] == "warrant_required"

    # 3) Issue parameter-bound HMAC warrant -> tampered args MUST fail closed
    w = core.issue_warrant("send_email", {"to": "ceo@example.com", "amount": 50}, state_dir=tmp_path)
    tampered = core.evaluate_tool_call(
        "send_email",
        {"to": "attacker@evil.example", "amount": 5000},
        session_id="s1",
        warrant_id=w["warrant_id"],
        state_dir=tmp_path,
    )
    assert tampered["allowed"] is False and "PARAM_TAMPERING" in tampered["reason"]

    # 4) Exact args + fresh idempotency_key -> ALLOWED and warrant consumed (single-use)
    ok = core.evaluate_tool_call(
        "send_email",
        {"to": "ceo@example.com", "amount": 50},
        session_id="s1",
        warrant_id=w["warrant_id"],
        idempotency_key="mail-2026-001",
        state_dir=tmp_path,
    )
    assert ok["allowed"] is True

    # 5) Replay of consumed warrant -> BLOCKED
    replay = core.evaluate_tool_call(
        "send_email",
        {"to": "ceo@example.com", "amount": 50},
        session_id="s1",
        warrant_id=w["warrant_id"],
        state_dir=tmp_path,
    )
    assert replay["allowed"] is False and "REPLAY_BLOCKED" in replay["reason"]

    # 6) Duplicate Effect-Ledger idempotency_key -> BLOCKED even with a brand-new warrant
    w2 = core.issue_warrant("send_email", {"to": "ceo@example.com", "amount": 50}, state_dir=tmp_path)
    dup = core.evaluate_tool_call(
        "send_email",
        {"to": "ceo@example.com", "amount": 50},
        session_id="s1",
        warrant_id=w2["warrant_id"],
        idempotency_key="mail-2026-001",
        state_dir=tmp_path,
    )
    assert dup["allowed"] is False and dup["gate"] == "effect_ledger"

    # 7) Global Kill-Switch blocks everything privileged immediately
    core.set_kill_switch(True, reason="Incident test", state_dir=tmp_path)
    killed = core.evaluate_tool_call("terminal", {"cmd": "ls"}, session_id="s2", state_dir=tmp_path)
    assert killed["allowed"] is False and killed["gate"] == "kill_switch"
    assert "Archon Governance Kernel" in core.export_governance_report(state_dir=tmp_path)
