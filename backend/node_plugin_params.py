"""Parameter und Freigabetext der Workflow-Bausteine. Blattmodul ohne Runner- oder Router-Importe."""
from __future__ import annotations

import re
from typing import Any, Dict, Optional

from backend.arcx_loader import (
    AexManifest,
    approval_required,
    discover_aex_manifests,
    to_workflow_node_spec,
)


def resolve_upstream_templates(params: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
    """Loest {{upstream.<node_id>.<field>}} und {{upstream.<field>}} in Plugin-Parametern auf."""
    if not isinstance(params, dict):
        return {}
    up = upstream if isinstance(upstream, dict) else {}

    def _lookup(expr: str) -> Optional[str]:
        parts = [x.strip() for x in expr.split(".") if x.strip()]
        if not parts or parts[0] != "upstream":
            return None
        if len(parts) == 2:
            key = parts[1]
            for val in up.values():
                if isinstance(val, dict) and key in val and val[key] is not None:
                    return str(val[key])
        if len(parts) >= 3:
            node_id = parts[1]
            cur: Any = up.get(node_id)
            for k in parts[2:]:
                if isinstance(cur, dict) and k in cur:
                    cur = cur[k]
                else:
                    cur = None
                    break
            if cur is not None:
                return str(cur)
        return None

    def _subst(val: Any) -> Any:
        if isinstance(val, str):
            def _fill(match: "re.Match[str]") -> str:
                found = _lookup(match.group(1))
                return match.group(0) if found is None else str(found)

            return re.sub(r"\{\{\s*(upstream\.[a-zA-Z0-9_.-]+)\s*\}\}", _fill, val)
        if isinstance(val, list):
            return [_subst(x) for x in val]
        if isinstance(val, dict):
            return {k: _subst(v) for k, v in val.items()}
        return val

    return _subst(params)


def merged_plugin_params(
    spec: Dict[str, Any], node: Dict[str, Any], upstream: Dict[str, Any],
) -> Dict[str, Any]:
    """Defaults aus dem Schema, Werte des Schritts und {{upstream...}}-Verweise zusammenfuehren."""
    merged: Dict[str, Any] = {}
    for pdef in spec.get("params_schema") or []:
        if isinstance(pdef, dict) and pdef.get("key"):
            merged[pdef["key"]] = pdef.get("default")
    if isinstance(node.get("plugin_params"), dict):
        merged.update(node["plugin_params"])
    # ARCX-Bausteine mit Auftrag nehmen auch den normalen Prompt der Station.
    if spec.get("aex") and "prompt" in merged and not str(merged["prompt"] or "").strip():
        merged["prompt"] = node.get("prompt") or ""
    return resolve_upstream_templates(merged, upstream)


def _arcx_spec(node_type: str) -> Dict[str, Any]:
    wanted = str(node_type or "").strip().lower()
    if not wanted:
        return {}
    for entry in discover_aex_manifests():
        # Manche Bausteine laufen in Workflows unter einem eigenen Namen (``workflow_node_id``).
        if entry.get("valid") and wanted in (f"aex:{entry['manifest']['id']}", str(entry["manifest"].get("workflow_node_id") or "").lower()):
            return to_workflow_node_spec(AexManifest.model_validate(entry["manifest"]))
    return {}


def node_plugin_requires_hitl(node_type: str, node: Optional[Dict[str, Any]] = None) -> bool:
    """ARCX-Bausteine, deren Manifest eine Freigabe verlangt. Reine Leseaktionen (``read_actions``) laufen ohne."""
    spec = _arcx_spec(node_type)
    default = next((p.get("default") for p in spec.get("params_schema") or [] if p.get("key") == "action"), None)
    params = (node or {}).get("plugin_params")
    chosen = params.get("action") if isinstance(params, dict) else None
    return approval_required(spec.get("safety") or {}, chosen or default)


def describe_node_plugin_run(node: Dict[str, Any], upstream: Dict[str, Any]) -> str:
    """Was der Baustein gleich tut, mit den echten Werten, als Text fuer die Freigabe."""
    spec = _arcx_spec(str(node.get("type") or ""))
    lines = [f"Baustein „{spec.get('label') or node.get('type')}“ starten."]
    for key, value in merged_plugin_params(spec, node, upstream).items():
        text = str(value if value is not None else "").strip()
        if text:
            lines.append(f"{key}: {text[:800]}{' … (gekürzt)' if len(text) > 800 else ''}")
    return "\n".join(lines)
