"""P13 — einheitliche Capability-Registry fuer MCP, A2A und Egress-Preview.

MCP-Definitionen (``archon__*``), ``TOOL_SECURITY_POLICY``, A2A-Agent-Card und
M119-Egress-Vorschau lasen bisher je fuer sich; ein Tool ohne Scope-Eintrag
erbte still ``read_only``. Dieser Drift wird hier gemeldet, nicht geheilt.

stdlib-only, kein ``archon.*``-Import; rein lesend/deterministisch.
``project_a2a_capabilities`` ist eine Allowlist: nur
``name``/``description``/``hitl_required``/``scope`` verlassen das System.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Dict, List, Mapping, Sequence, Tuple

from backend.a2a_agent_card import redact_public_text

__all__ = [
    "CAPABILITY_SPEC_FIELDS",
    "KNOWN_HITL",
    "KNOWN_SCOPES",
    "CapabilitySpec",
    "build_capability_catalog",
    "detect_capability_drift",
    "egress_risk_for_scope",
    "project_a2a_capabilities",
]

CAPABILITY_SPEC_FIELDS: Tuple[str, ...] = ("name", "description", "hitl_required", "scope")
KNOWN_SCOPES = frozenset({"read_only", "kanban_rw", "agent_execute", "admin_full"})
# Fail-closed: nur explizite Falsy-Marker bedeuten "keine Freigabe noetig".
KNOWN_HITL: Dict[str, bool] = {"true": True, "1": True, "yes": True,
                               "false": False, "0": False, "no": False}
# ``agent_execute`` laeuft im Agenten-Kanal (vgl. M119 ``TOOL_LABELS``).
_DEFAULT_DOMAIN = "core"
_MAX_NAME = 64
_NAME_RE = re.compile(r"[^a-z0-9_.:-]+")
_REDACT_SENTINEL = "redacted"


@dataclass(frozen=True)
class CapabilitySpec:
    """Eine Capability ueber alle Projektionen (MCP / A2A / Egress) hinweg."""

    name: str
    description: str
    scope: str
    hitl_required: bool
    domain: str
    egress_risk: str
    expose_in_mcp: bool
    expose_in_a2a: bool

    def as_dict(self) -> Dict[str, Any]:
        """Vollstaendige Sicht (intern, fuer Telemetrie und Gates)."""
        return {field: getattr(self, field) for field in self.__dataclass_fields__}


def _normalize_name(raw: Any) -> str:
    """MCP-Toolname -> kanonischer Capability-Name (oder "")."""
    text = raw.strip().lower() if isinstance(raw, str) else ""
    return _NAME_RE.sub("-", text).strip("-.:")[:_MAX_NAME]


def _parse_hitl(raw: Any, default: bool = False) -> bool:
    """Nur echte Falsy-Marker ergeben False; alles andere verlangt Freigabe."""
    if raw is None:
        return default
    if isinstance(raw, bool):
        return raw
    return KNOWN_HITL.get(str(raw).strip().lower(), True)


def egress_risk_for_scope(scope: str) -> str:
    """Konservative Egress-Klasse; unbekannter Scope -> hoechste Klasse."""
    if scope not in KNOWN_SCOPES:
        return "high"
    return "medium" if scope == "agent_execute" else "none"


def _parse_scope(raw: Any) -> Tuple[str, bool]:
    """``(scope, drift)`` — unbekannter Scope wird NICHT auf read_only geheilt."""
    scope = raw.strip().lower() if isinstance(raw, str) else ""
    return (scope, False) if scope in KNOWN_SCOPES else ("unknown", True)


def _tool_names(mcp_tools: Sequence[Mapping[str, Any]]) -> Tuple[List[str], List[str]]:
    """Kanonische, eindeutige Toolnamen + Befunde fuer Untaugliches."""
    seen: set[str] = set()
    names: List[str] = []
    problems: List[str] = []
    for index, tool in enumerate(mcp_tools):
        name = _normalize_name(tool.get("name") if isinstance(tool, Mapping) else None)
        if not name:
            problems.append(f"tool[{index}]: MCP-Tool ohne verwertbaren Namen")
        elif name in seen:
            problems.append(f"tool:{name}: doppelt in den MCP-Tool-Definitionen")
        else:
            seen.add(name)
            names.append(name)
    return names, problems


def _scope_entries(scope_map: Mapping[str, Mapping[str, Any]]) -> Dict[str, Mapping[str, Any]]:
    """Canonical-keyed Scope-Map; Nicht-Mappings gelten als fehlend (Drift)."""
    return {
        _normalize_name(key): value for key, value in scope_map.items()
        if isinstance(value, Mapping) and _normalize_name(key)
    }


def _spec_for(
    name: str,
    tool: Mapping[str, Any] | None,
    policy: Mapping[str, Any] | None,
    trusted: set[str],
) -> CapabilitySpec:
    """Baut die Spec aus Tool-Metadaten UND Policy, ohne Defaults zu raten."""
    raw_scope = policy.get("scope") if isinstance(policy, Mapping) else None
    scope = _parse_scope(raw_scope)[0] if raw_scope is not None else "unknown"
    domain = policy.get("domain") if isinstance(policy, Mapping) else None
    description = tool.get("description") if isinstance(tool, Mapping) else None
    exposed = name in trusted
    return CapabilitySpec(
        name=name,
        description=description.strip() if isinstance(description, str) else "",
        scope=scope,
        hitl_required=_parse_hitl(policy.get("hitl") if isinstance(policy, Mapping) else None),
        domain=domain.strip() if isinstance(domain, str) and domain.strip() else _DEFAULT_DOMAIN,
        egress_risk=egress_risk_for_scope(scope),
        expose_in_mcp=exposed,  # nur die Schnittmenge beider Quellen ist belegt
        expose_in_a2a=exposed,
    )


def build_capability_catalog(
    mcp_tools: Sequence[Mapping[str, Any]],
    scope_map: Mapping[str, Mapping[str, Any]],
) -> List[Dict[str, Any]]:
    """Projiziert MCP-Tools + Scope-Map in eine nach ``name`` sortierte Liste.

    Jede Capability erscheint genau einmal — auch wenn nur eine der beiden
    Quellen sie kennt (die Spec steht dann auf ``scope="unknown"``).
    """
    names, _ = _tool_names(mcp_tools)
    entries = _scope_entries(scope_map)
    tools: Dict[str, Mapping[str, Any]] = {}
    for tool in mcp_tools:
        if isinstance(tool, Mapping):
            tools.setdefault(_normalize_name(tool.get("name")), tool)
    trusted = set(names) & set(entries)
    return [
        _spec_for(name, tools.get(name), entries.get(name), trusted).as_dict()
        for name in sorted(trusted | set(entries))
    ]


def detect_capability_drift(
    mcp_tools: Sequence[Mapping[str, Any]],
    scope_map: Mapping[str, Mapping[str, Any]],
) -> List[str]:
    """Meldet jede Luecke zwischen Tool-Definitionen und Scope-Map.

    ``[]`` heisst: beide Quellen deckungsgleich, alle Scopes bekannt. Feste
    Reihenfolge (Tools, dann verwaiste Scopes, dann Scope-Werte; jeweils
    alphabetisch), damit ein Gate diff-faehig bleibt.
    """
    names, problems = _tool_names(mcp_tools)
    entries = _scope_entries(scope_map)
    known = set(names)
    problems += [
        f"tool:{name}: MCP-Tool ohne Eintrag in TOOL_SCOPE_MAP"
        for name in names
        if name not in entries
    ]
    problems += [
        f"scope:{orphan}: verwaister Scope-Eintrag ohne MCP-Tool"
        for orphan in sorted(set(entries) - known)
    ]
    problems += [
        f"scope:{name}: unbekannter Scope '{entries[name].get('scope')}'"
        for name in sorted(entries)
        if entries[name].get("scope") is not None and _parse_scope(entries[name]["scope"])[1]
    ]
    return problems


def project_a2a_capabilities(catalog: Sequence[Mapping[str, Any]]) -> List[Dict[str, Any]]:
    """Strikte A2A-Allowlist-Projektion.

    Nur ``name``/``description``/``hitl_required``/``scope`` verlassen das
    System; ``system_prompt``, ``api_key``, ``internal_path`` & Co. erreichen
    die Ausgabe gar nicht, weil die Dictionaries NEU gebaut statt kopiert
    werden. ``expose_in_a2a=False`` oder ein fehlender Name entfernt den
    Eintrag; Freitexte laufen zusaetzlich durch ``redact_public_text``.
    """
    out: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for entry in catalog:
        if not isinstance(entry, Mapping) or not _parse_hitl(entry.get("expose_in_a2a"), True):
            continue
        name = _normalize_name(entry.get("name"))
        if not name or name in seen:
            continue
        seen.add(name)
        description = redact_public_text(entry.get("description"))
        raw_scope = entry.get("scope")
        scope = raw_scope.strip().lower() if isinstance(raw_scope, str) else ""
        out.append(
            {
                "description": "" if _REDACT_SENTINEL in description.lower() else description,
                "hitl_required": _parse_hitl(entry.get("hitl_required"), True),
                # Unbekannter Scope -> strengster Wert statt stillem read_only.
                "name": name,
                "scope": scope if scope in KNOWN_SCOPES else "admin_full",
            }
        )
    return out
