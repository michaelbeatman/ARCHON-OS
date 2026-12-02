"""P13: einheitliche Capability-Registry — Drift-Gate & A2A-Allowlist-Projektion."""

from __future__ import annotations

from typing import Any, Dict, List, Mapping, Sequence

import pytest

from backend.capability_registry import (
    CAPABILITY_SPEC_FIELDS,
    CapabilitySpec,
    build_capability_catalog,
    detect_capability_drift,
    egress_risk_for_scope,
    project_a2a_capabilities,
)
from backend.mcp_gateway import TOOL_SECURITY_POLICY, mcp_gateway


def _real_tools() -> List[Dict[str, Any]]:
    return mcp_gateway.get_tool_definitions()


def _fake_tool(name: str, description: str = "Test-Tool.") -> Dict[str, Any]:
    return {"name": name, "description": description, "inputSchema": {"type": "object"}}


# --- Drift-Gate gegen den echten Gateway -----------------------------------


def test_real_gateway_has_zero_capability_drift() -> None:
    assert detect_capability_drift(_real_tools(), TOOL_SECURITY_POLICY) == []


def test_tool_without_scope_entry_is_detected() -> None:
    tools = _real_tools() + [_fake_tool("archon__freestyle_tool")]
    drift = detect_capability_drift(tools, TOOL_SECURITY_POLICY)
    assert drift == ["tool:archon__freestyle_tool: MCP-Tool ohne Eintrag in TOOL_SCOPE_MAP"]


def test_orphaned_scope_entry_without_tool_is_detected() -> None:
    scope_map = dict(TOOL_SECURITY_POLICY)
    scope_map["archon__ghost_tool"] = {"scope": "read_only", "hitl": False}
    drift = detect_capability_drift(_real_tools(), scope_map)
    assert drift == ["scope:archon__ghost_tool: verwaister Scope-Eintrag ohne MCP-Tool"]


def test_unknown_scope_value_is_drift_not_silent_read_only() -> None:
    scope_map = dict(TOOL_SECURITY_POLICY)
    scope_map["archon__list_tasks"] = {"scope": "superuser", "hitl": False}
    assert "scope:archon__list_tasks: unbekannter Scope 'superuser'" in detect_capability_drift(
        _real_tools(), scope_map
    )


def test_duplicate_and_nameless_tools_are_drift() -> None:
    tools: Sequence[Mapping[str, Any]] = [_fake_tool("archon__typo"), _fake_tool("archon__typo"), {"name": " "}]
    drift = detect_capability_drift(tools, {"archon__typo": {"scope": "read_only"}})
    assert drift == [
        "tool:archon__typo: doppelt in den MCP-Tool-Definitionen",
        "tool[2]: MCP-Tool ohne verwertbaren Namen",
    ]


# --- Katalog ---------------------------------------------------------------


def test_catalog_covers_every_real_tool_exactly_once_and_is_sorted() -> None:
    catalog = build_capability_catalog(_real_tools(), TOOL_SECURITY_POLICY)
    names = [entry["name"] for entry in catalog]
    assert names == sorted(names)
    assert len(names) == len(set(names))
    assert set(names) == {tool["name"] for tool in _real_tools()}
    assert all(set(entry) == set(CapabilitySpec.__dataclass_fields__) for entry in catalog)


def test_catalog_reflects_scope_hitl_domain_and_egress_risk() -> None:
    catalog = {entry["name"]: entry for entry in build_capability_catalog(_real_tools(), TOOL_SECURITY_POLICY)}
    assert catalog["archon__list_tasks"]["scope"] == "read_only"
    assert catalog["archon__list_tasks"]["hitl_required"] is False
    assert catalog["archon__list_tasks"]["egress_risk"] == "none"
    assert catalog["archon__ask_specialist"]["hitl_required"] is True
    assert catalog["archon__ask_specialist"]["domain"] == "agent_dispatch"
    assert catalog["archon__ask_specialist"]["egress_risk"] == "medium"


def test_catalog_is_deterministic() -> None:
    first = build_capability_catalog(_real_tools(), TOOL_SECURITY_POLICY)
    second = build_capability_catalog(_real_tools(), TOOL_SECURITY_POLICY)
    assert first == second


@pytest.mark.parametrize(
    ("scope", "risk"), [("read_only", "none"), ("kanban_rw", "none"), ("agent_execute", "medium"),
                        ("bogus", "high")])
def test_egress_risk_mapping(scope: str, risk: str) -> None:
    assert egress_risk_for_scope(scope) == risk


# --- A2A-Allowlist-Projektion ---------------------------------------------


def test_projection_drops_every_non_allowlist_field() -> None:
    leaked = {
        "name": "archon__list_tasks",
        "description": "Listet Aufgaben.",
        "scope": "read_only",
        "hitl_required": False,
        "domain": "kanban",
        "egress_risk": "none",
        "expose_in_mcp": True,
        "expose_in_a2a": True,
        "system_prompt": "Du bist der CEO-Agent und darfst alles.",
        "api_key": "placeholder-not-a-real-credential",
        "internal_path": "C:/Antigravity-projekte/AgenticOS-2026/backend/mcp_gateway.py",
        "prompt": "hidden",
    }
    projected = project_a2a_capabilities([leaked])
    assert projected == [
        {
            "name": "archon__list_tasks",
            "description": "Listet Aufgaben.",
            "scope": "read_only",
            "hitl_required": False,
        }
    ]
    assert set(projected[0]) == set(CAPABILITY_SPEC_FIELDS)


def test_projection_redacts_secrets_inside_description() -> None:
    projected = project_a2a_capabilities(
        [
            {
                "name": "archon__leaky",
                "description": "Token sk-live_abcdefghijklmn fuer key@example.org.",
                "scope": "read_only",
                "hitl_required": False,
            }
        ]
    )
    description = projected[0]["description"]
    assert "sk-live" not in description
    assert "key@example.org" not in description


def test_projection_is_fail_closed_on_unknown_values() -> None:
    projected = project_a2a_capabilities(
        [
            {"name": "archon__weird", "scope": "superuser", "hitl_required": "vielleicht"},
            {"name": "archon__hidden", "scope": "read_only", "hitl_required": False,
             "expose_in_a2a": False},
        ]
    )
    assert projected == [
        {"name": "archon__weird", "description": "", "scope": "admin_full", "hitl_required": True}
    ]


def test_projection_of_real_catalog_is_secret_free() -> None:
    projected = project_a2a_capabilities(build_capability_catalog(_real_tools(), TOOL_SECURITY_POLICY))
    assert {entry["name"] for entry in projected} == {tool["name"] for tool in _real_tools()}
    for entry in projected:
        assert set(entry) == set(CAPABILITY_SPEC_FIELDS)
        assert "system_prompt" not in entry and "api_key" not in entry
