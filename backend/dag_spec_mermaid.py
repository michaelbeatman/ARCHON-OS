# -*- coding: utf-8 -*-
"""backend/dag_spec_mermaid.py
==============================
M121: deterministischer Mermaid-Export einer kanonischen DAG-Spec.

Getrennt von ``backend/dag_spec_tools.py`` (LOC-Deckel), gleicher Vertrag.

Eigenschaften
-------------
* **Verweigernd statt halb.** Bei ``valid=False`` wird
  ``ValueError("invalid_dag_spec")`` geworfen; ein Diagramm mit stillschweigend
  weggelassenen Knoten waere irrefuehrender als keines.
* **Byte-stabil.** Knoten und Kanten in Spec-Reihenfolge, keine Dict-Iteration.
* **Sichere Labels.** HTML-Tags, Mermaid-Syntax und Steuerzeichen werden
  entfernt, das Ergebnis steht immer als quoted string — ein Label kann die
  Diagramm-Syntax nicht aufbrechen.
* **Typ und HITL sichtbar.** Jeder Knoten traegt seinen Typ als Mermaid-Klasse,
  Gates zusaetzlich als eigener Klassenname; bedingte Kanten bekommen ihr
  Praedikat (``on_failure`` -> ``fehler``).
"""

from __future__ import annotations

import hashlib
import re
from typing import Any, Dict, Final, List

from backend.dag_spec_tools import validate_dag_strict

__all__ = ["export_dag_mermaid", "safe_label"]

_MAX_LABEL: Final = 72
_CONTROL_RE: Final = re.compile(r"[\x00-\x1f\x7f\u200b-\u200f\u2028\u2029]")
_HTML_TAG_RE: Final = re.compile(r"<[^<>]*>")
_MERMAID_MAP: Final = str.maketrans({
    '"': "'", "`": "'", "#": " ", ";": " ", "|": "/", "{": "(", "}": ")",
    "[": "(", "]": ")", "<": " ", ">": " ", "&": "+",
})
_EDGE_SUFFIX: Final[Dict[str, str]] = {
    "on_failure": "fehler", "failed": "fehler", "error": "fehler",
    "on_success": "ok", "success": "ok",
}
_CLASS_STYLE: Final = "fill:#1f2937,stroke:#6b7280,color:#f9fafb"
_HITL_STYLE: Final = "fill:#7c2d12,stroke:#f59e0b,color:#fef3c7"


def safe_label(raw: Any, fallback: str = "") -> str:
    """Mermaid-sicheres Label: keine HTML-Tags, keine Steuer- oder Syntaxzeichen."""
    text = _HTML_TAG_RE.sub(" ", _CONTROL_RE.sub(" ", str(raw or ""))).translate(_MERMAID_MAP)
    text = " ".join(text.split())
    if not text:
        return fallback
    return text[: _MAX_LABEL - 1].rstrip() + "…" if len(text) > _MAX_LABEL else text


def _safe_id(node_id: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "_", str(node_id or ""))
    if not cleaned or not cleaned[0].isalpha():
        cleaned = f"n_{cleaned}"
    return cleaned[:48]


def _is_hitl(node: Dict[str, Any]) -> bool:
    """Spiegelt ``dag_validation.is_hitl_gate_node`` (dort ohne Import-Zyklus)."""
    ntype = str(node.get("type") or "").strip().lower()
    return ntype in ("gate", "require_hitl") or bool(node.get("require_hitl"))


def export_dag_mermaid(dag_def: Dict[str, Any]) -> str:
    """``flowchart TD``-Export einer gueltigen DAG-Spec (byte-stabil)."""
    if not validate_dag_strict(dag_def)["valid"]:
        raise ValueError("invalid_dag_spec")

    ids: Dict[str, str] = {}
    hitl: List[str] = []
    types: set[str] = set()
    lines: List[str] = ["flowchart TD"]
    for node in dag_def["nodes"]:
        nid = str(node.get("id") or "").strip()
        if nid in ids:
            continue
        mid = _safe_id(nid)
        while mid in ids.values():
            mid = f"{mid}_{hashlib.sha256(nid.encode('utf-8')).hexdigest()[:4]}"
        ids[nid] = mid
        ntype = _safe_id(str(node.get("type") or "agent").strip().lower()).lower()
        types.add(ntype)
        lines.append(f'    {mid}["{safe_label(node.get("title") or nid, nid)}"]')
        classes = f"t_{ntype}"
        if _is_hitl(node):
            hitl.append(mid)
            classes += ",hitl"
        lines.append(f"    {mid}:::{classes}")

    for edge in dag_def.get("edges") or []:
        if not isinstance(edge, dict):
            continue
        src = str(edge.get("from") or "").strip()
        dst = str(edge.get("to") or "").strip()
        if src not in ids or dst not in ids:
            continue
        cond = str(edge.get("condition") or "always").strip().lower()
        label = safe_label(edge.get("label"))
        # Praedikat immer als quoted string: "" und Sonderzeichen im Label
        # koennen die Kantensyntax sonst aufbrechen.
        if label:
            lines.append(f'    {ids[src]} -->|"{_EDGE_SUFFIX.get(cond, "immer")}: {label}"| {ids[dst]}')
        elif cond in _EDGE_SUFFIX:
            lines.append(f'    {ids[src]} -->|"{_EDGE_SUFFIX[cond]}"| {ids[dst]}')
        else:
            lines.append(f"    {ids[src]} --> {ids[dst]}")

    lines.extend(f"    classDef t_{t} {_CLASS_STYLE}" for t in sorted(types))
    if hitl:
        lines.append(f"    classDef hitl {_HITL_STYLE}")
        lines.append(f"    class {','.join(hitl)} hitl")
    return "\n".join(lines)
