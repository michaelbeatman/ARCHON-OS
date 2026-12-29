"""Speichern und Zuruecksetzen des Organigramms, ohne den Rest der Datei zu verlieren.

``config/org_hierarchy.json`` traegt neben Kacheln und Linien auch die Alias-SSOT
(``aliases``, ``tool_aliases``) und je Rolle Freigaberechte. Wer nur Kacheln
schreibt, wuerde diese Angaben loeschen.
"""

import json
import os
from typing import Any, Dict, List

LAYOUT_KEYS = frozenset({"nodes", "links", "canvas_width", "canvas_height", "updated_at", "standard"})
FREE_SLOT_X = 40
FREE_SLOT_Y = 40
FREE_SLOT_STEP = 180


def read_org_file(path: str) -> Dict[str, Any]:
    """Liest die Datei; fehlt sie, ein leeres Dict. Kaputtes JSON wirft, statt still zu ueberschreiben."""
    if not os.path.exists(path):
        return {}
    with open(path, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("org_hierarchy.json ist kein Objekt")
    return data


def keep_foreign_keys(current: Dict[str, Any], layout: Dict[str, Any]) -> Dict[str, Any]:
    """Neue Anordnung plus alles, was nicht zur Anordnung gehoert."""
    kept = {key: value for key, value in current.items() if key not in LAYOUT_KEYS}
    return {**kept, **layout}


def standard_layout(current: Dict[str, Any], default: Dict[str, Any]) -> Dict[str, Any]:
    """Standard-Teams, wobei Rechte je Rolle und Rollen ohne Team erhalten bleiben."""
    old = {str(n.get("id")): n for n in current.get("nodes") or [] if isinstance(n, dict) and n.get("id")}
    nodes: List[Dict[str, Any]] = [{**old.get(str(n["id"]), {}), **n} for n in default["nodes"]]
    placed = {str(n["id"]) for n in nodes}
    free = [node for agent_id, node in old.items() if agent_id not in placed]
    for index, node in enumerate(free):
        nodes.append({**node, "x": FREE_SLOT_X + index * FREE_SLOT_STEP, "y": FREE_SLOT_Y})
    return keep_foreign_keys(current, {**default, "nodes": nodes, "standard": True})
