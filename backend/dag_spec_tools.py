# -*- coding: utf-8 -*-
"""backend/dag_spec_tools.py
============================
Meilenstein 121 (Phase 1): strikte DAG-Spec-Validierung — JSON Schema (Draft
2020-12) und fail-closed Pruefung mit RFC-6901-JSON-Pointern.

Rein additiv: dieses Modul liest nur, wie ``backend/dag_validation.py`` und
``backend/dag_run.py`` eine kanonische DAG-Spec interpretieren, und veraendert
KEINE Ausfuehrungslogik.

Vertraege
---------
* **Ein Feld-Inventar.** ``DAG_FIELDS`` / ``NODE_FIELDS`` / ``EDGE_FIELDS``
  (deklariert in ``dag_spec_fields.py``) sind die SSOT — Schema und Pruefung
  lesen beide daraus und koennen nicht driften.
* **Fail-closed.** Unbekannte Felder/Typen, doppelte IDs, Zyklen, fehlende
  Kantenziele, ein fehlender Run-Cap und nicht registrierte ``plugin``-Typen
  sind Fehler, nichts wird still verworfen.
* **RFC 6901.** Jeder Fehler traegt einen exakten Pointer inkl. Escapes
  (``~`` -> ``~0``, ``/`` -> ``~1``).

Der Mermaid-Export liegt in ``backend/dag_spec_mermaid.py`` (gleicher Vertrag,
eigene Datei wegen des LOC-Deckels). Kein Import aus ``archon.*``
(D09/H-09-2: erlaubt ist nur ``archon.routers -> backend``).
"""

from __future__ import annotations

from typing import Any, Dict, Final, List, Tuple

from backend.dag_spec_fields import (
    DAG_FIELDS,
    EDGE_CONDITIONS,
    EDGE_FIELDS,
    MAX_DAG_BUDGET_EUR,
    MAX_DAG_NODES,
    NODE_FIELDS,
    NODE_TYPES,
    RUNTIME_PREFIX,
    FieldSpec,
)

__all__ = [
    "DIALECT",
    "MAX_DAG_BUDGET_EUR",
    "MAX_DAG_NODES",
    "SCHEMA_ID",
    "build_dag_json_schema",
    "json_pointer",
    "plugin_node_supported",
    "validate_dag_strict",
]

DIALECT: Final = "https://json-schema.org/draft/2020-12/schema"
SCHEMA_ID: Final = "urn:archon:workflow-dag-spec:1"

TYPE_LABELS: Final[Dict[str, str]] = {
    "string": "String", "number": "Zahl", "integer": "Ganzzahl",
    "boolean": "Boolean", "array": "Liste", "object": "Objekt", "null": "null",
}
TYPE_MAP: Final[Dict[str, Tuple[type, ...]]] = {
    "string": (str,), "number": (int, float), "integer": (int,),
    "boolean": (bool,), "array": (list,), "object": (dict,),
    "null": (type(None),),
}
ERROR_CODES: Final[Tuple[str, ...]] = (
    "root_not_object", "missing_field", "unexpected_field", "invalid_type",
    "empty_value", "duplicate_node_id", "unknown_node_type",
    "unknown_reference", "dag_cycle", "fanout_without_branches",
    "quorum_out_of_range", "invalid_value",
    "budget_cap_missing", "budget_cap_invalid", "plugin_node_unsupported",
)


def plugin_node_supported(node_type: str) -> bool:
    """Wahr nur, wenn ``type`` als Node-Plugin registriert ist (Registry-SSOT)."""
    try:
        from backend.workflow_node_plugins import is_workflow_node_plugin

        return bool(is_workflow_node_plugin(str(node_type or "").strip().lower()))
    except Exception:
        # Ohne Registry keine Zusage: fail-closed, der Aufrufer meldet den Typ.
        return False


def _object_schema(fields: Dict[str, FieldSpec], description: str) -> Dict[str, Any]:
    """Objekt-Schema mit ``additionalProperties: false`` und Pflichtfeldliste."""
    return {
        "type": "object",
        "description": description,
        "properties": {name: fields[name][0] for name in sorted(fields)},
        "required": [name for name in sorted(fields) if not fields[name][1]],
        "additionalProperties": False,
    }


def build_dag_json_schema() -> Dict[str, Any]:
    """Kanonisches JSON Schema (2020-12); ``_``-Laufzeitschluessel erlaubt."""
    dag = _object_schema(DAG_FIELDS, "Kanonische Workflow-DAG-Spec.")
    dag["properties"]["nodes"] = {
        "type": "array", "minItems": 1, "maxItems": MAX_DAG_NODES,
        "items": {"$ref": "#/$defs/node"},
    }
    # 02-03: Run-Cap Pflicht + gedeckelt (Limitform einer Zahl, wie _check_budget).
    dag["properties"]["max_budget_eur"] = {
        "type": "number", "exclusiveMinimum": 0, "exclusiveMaximum": MAX_DAG_BUDGET_EUR,
        "description": f"Pflicht-Run-Cap in EUR: > 0 und <= {MAX_DAG_BUDGET_EUR:g}.",
    }
    dag["patternProperties"] = {r"^_[a-z0-9_]+$": {"description": "Laufzeit-Metadatum."}}
    node = _object_schema(NODE_FIELDS, "Ein DAG-Knoten.")
    node["properties"].update({
        "type": {
            "type": "string",
            "description": "Kern-Typ oder echte plugin_id aus der Registry; "
                           "alles andere wird abgelehnt.",
        },
        "depends_on": {
            "type": "array", "uniqueItems": True,
            "items": {"type": "string", "minLength": 1},
        },
    })
    edge = _object_schema(EDGE_FIELDS, "Gerichtete Kante zwischen zwei Knoten.")
    edge["properties"]["condition"] = {"type": "string", "enum": list(EDGE_CONDITIONS)}
    dag["x-archon"] = {
        "core_node_types": list(NODE_TYPES),
        "edge_conditions": list(EDGE_CONDITIONS),
        "max_nodes": MAX_DAG_NODES,
        "max_budget_eur": MAX_DAG_BUDGET_EUR,
        "error_codes": sorted(ERROR_CODES),
    }
    return {
        "$schema": DIALECT, "$id": SCHEMA_ID,
        "title": "Archon Workflow-DAG-Spezifikation",
        "description": "Strikte DAG-Spec; Fehler mit RFC-6901-JSON-Pointern.",
        **dag, "$defs": {"node": node, "edge": edge},
    }


def json_pointer(base: str, *parts: object) -> str:
    """RFC 6901: ``~`` -> ``~0``, ``/`` -> ``~1``."""
    for part in parts:
        base += "/" + str(part).replace("~", "~0").replace("/", "~1")
    return base


def _err(pointer: str, code: str, message: str) -> Dict[str, str]:
    return {"pointer": pointer, "code": code, "message": message}


def _describe(value: Any) -> str:
    for type_name, py_types in TYPE_MAP.items():
        if type_name in ("number", "integer") and isinstance(value, bool):
            return "Boolean"
        if type_name == "integer" and isinstance(value, float):
            continue
        if isinstance(value, py_types):
            return TYPE_LABELS[type_name]
    return type(value).__name__


def _check_value(name: str, value: Any, spec: Dict[str, Any], pointer: str,
                 label: str, errors: List[Dict[str, str]]) -> None:
    raw = spec.get("type")
    names = [raw] if isinstance(raw, str) else [str(t) for t in raw or []]
    if names and not any(_matches(value, t) for t in names):
        wanted = " | ".join(TYPE_LABELS.get(t, t) for t in names)
        errors.append(_err(pointer, "invalid_type",
                           f"{label}: '{name}' muss {wanted} sein, ist {_describe(value)}."))
        return
    if spec.get("minLength") and isinstance(value, str) and not value.strip():
        errors.append(_err(pointer, "empty_value", f"{label}: '{name}' darf nicht leer sein."))
    enum = spec.get("enum")
    if isinstance(enum, list) and value not in enum:
        errors.append(_err(pointer, "invalid_value",
                           f"{label}: '{name}' muss einer von {enum} sein."))


def _matches(value: Any, type_name: str) -> bool:
    expected = TYPE_MAP.get(type_name)
    if expected is None:
        return True
    if type_name in ("number", "integer") and isinstance(value, bool):
        return False
    return isinstance(value, expected)


def _check_fields(payload: Dict[str, Any], fields: Dict[str, FieldSpec], base: str,
                  label: str, errors: List[Dict[str, str]], *, allow_runtime: bool) -> None:
    """Pflichtfelder, Typen und unbekannte Felder (``additionalProperties:false``)."""
    for name in sorted(fields):
        spec, optional = fields[name]
        if name not in payload:
            if not optional:
                errors.append(_err(json_pointer(base, name), "missing_field",
                                   f"{label}: Pflichtfeld '{name}' fehlt."))
            continue
        _check_value(name, payload[name], spec, json_pointer(base, name), label, errors)
    for name in sorted(payload):
        if name in fields or (allow_runtime and name.startswith(RUNTIME_PREFIX)):
            continue
        errors.append(_err(json_pointer(base, name), "unexpected_field",
                           f"{label}: unbekanntes Feld '{name}' (additionalProperties=false)."))


def _check_node(idx: int, node: Any, seen: Dict[str, int],
                errors: List[Dict[str, str]]) -> None:
    base = f"/nodes/{idx}"
    if not isinstance(node, dict):
        errors.append(_err(base, "invalid_type",
                           f"Knoten #{idx} muss ein Objekt sein, ist {_describe(node)}."))
        return
    _check_fields(node, NODE_FIELDS, base, f"Knoten #{idx}", errors, allow_runtime=True)
    nid = node.get("id")
    if not (isinstance(nid, str) and nid.strip()):
        return
    key = nid.strip()
    if key in seen:
        errors.append(_err(json_pointer(base, "id"), "duplicate_node_id",
                           f"Doppelte Node-ID '{key}' (zuerst an /nodes/{seen[key]})."))
        return
    seen[key] = idx
    ntype = str(node.get("type") or "agent").strip().lower()
    # 02-02: nur die echte Registry zaehlt — kein "vielleicht Plugin"-Freitext.
    if ntype not in NODE_TYPES and not plugin_node_supported(ntype):
        errors.append(_err(
            json_pointer(base, "type"), "unknown_node_type",
            f"Knoten '{key}': Typ '{ntype}' ist weder Kern-Typ noch registrierte "
            f"plugin_id — der Runner liefe ihn nie. Erlaubt: {list(NODE_TYPES)}.",
        ))
    branches = node.get("branches")
    if ntype == "fanout" and not branches:
        errors.append(_err(json_pointer(base, "branches"), "fanout_without_branches",
                           f"fanout-Knoten '{key}' braucht eine nichtleere branches-Liste."))
    quorum = node.get("quorum_min")
    if (isinstance(quorum, int) and not isinstance(quorum, bool)
            and isinstance(branches, list) and branches
            and not 1 <= quorum <= len(branches)):
        errors.append(_err(json_pointer(base, "quorum_min"), "quorum_out_of_range",
                           f"quorum_min {quorum} liegt ausserhalb 1..{len(branches)}."))


def _check_edge(idx: int, edge: Any, known: Dict[str, int],
                errors: List[Dict[str, str]]) -> None:
    base = f"/edges/{idx}"
    if not isinstance(edge, dict):
        errors.append(_err(base, "invalid_type",
                           f"Kante #{idx} muss ein Objekt sein, ist {_describe(edge)}."))
        return
    _check_fields(edge, EDGE_FIELDS, base, f"Kante #{idx}", errors, allow_runtime=False)
    for end in ("from", "to"):
        ref = edge.get(end)
        if isinstance(ref, str) and ref.strip() and ref.strip() not in known:
            errors.append(_err(
                json_pointer(base, end), "unknown_reference",
                f"Kante #{idx}: '{end}' verweist auf unbekannten Knoten '{ref.strip()}'.",
            ))


def _dependencies(payload: Dict[str, Any], known: Dict[str, int]) -> Dict[str, set[str]]:
    """depends_on + eingehende Kanten — dieselbe Mengenbildung wie der Runner."""
    deps: Dict[str, set[str]] = {nid: set() for nid in known}
    for node in payload.get("nodes") or []:
        if not isinstance(node, dict):
            continue
        nid = str(node.get("id") or "").strip()
        if nid in deps:
            deps[nid].update(
                d.strip() for d in node.get("depends_on") or []
                if isinstance(d, str) and d.strip()
            )
    for edge in payload.get("edges") or []:
        if isinstance(edge, dict):
            src, dst = edge.get("from"), edge.get("to")
            if isinstance(src, str) and isinstance(dst, str) and dst.strip() in deps:
                deps[dst.strip()].add(src.strip())
    return deps


def _check_graph(payload: Dict[str, Any], known: Dict[str, int],
                 errors: List[Dict[str, str]]) -> None:
    """Unbekannte Deps + Zyklus (Kahn) — vor dem Start."""
    deps = _dependencies(payload, known)
    for nid in sorted(known):
        for dep in sorted(deps[nid]):
            if dep not in known:
                errors.append(_err(
                    json_pointer(f"/nodes/{known[nid]}", "depends_on"), "unknown_reference",
                    f"Node '{nid}' haengt an unbekanntem Knoten '{dep}'.",
                ))
    remaining = set(known)
    progress = True
    while remaining and progress:
        progress = False
        for nid in sorted(remaining):
            if not (deps.get(nid, set()) & remaining):
                remaining.discard(nid)
                progress = True
    if remaining:
        first = min(remaining, key=lambda n: known[n])
        errors.append(_err(
            f"/nodes/{known[first]}", "dag_cycle",
            "Zyklus im DAG erkannt, Knoten ausserhalb jeder topologischen Ordnung: "
            + ", ".join(sorted(remaining)) + ".",
        ))


def _check_budget(p: Dict[str, Any], required: bool, errors: List[Dict[str, str]]) -> None:
    """02-03: Run-Cap Pflicht, positiv und gedeckelt (fail-closed)."""
    cap = p.get("max_budget_eur")
    if cap is None:
        if required:
            errors.append(_err("/max_budget_eur", "budget_cap_missing",
                               "Pflichtfeld 'max_budget_eur' fehlt — ohne Run-Cap "
                               "ist der DAG unbegrenzt teuer (fail-closed)."))
        return
    if isinstance(cap, bool) or not isinstance(cap, (int, float)):
        return  # Typfehler kommt bereits aus _check_fields (invalid_type)
    if cap <= 0 or cap > MAX_DAG_BUDGET_EUR:
        errors.append(_err("/max_budget_eur", "budget_cap_invalid",
                           f"max_budget_eur {cap} muss > 0 und <= "
                           f"{MAX_DAG_BUDGET_EUR:g} EUR sein."))


def validate_dag_strict(dag_def: Any, *, require_budget_cap: bool = True) -> Dict[str, Any]:
    """Fail-closed Pruefung gegen Schema + Semantik.

    Rueckgabe ``{"valid", "errors": [{pointer, code, message}], "node_count",
    "edge_count"}``. ``require_budget_cap=False`` erlaubt nur den FEHLENDEN Cap.
    """
    errors: List[Dict[str, str]] = []
    if not isinstance(dag_def, dict):
        errors.append(_err("", "root_not_object",
                           f"Die DAG-Spec muss ein Objekt sein, ist {_describe(dag_def)}."))
        return {"valid": False, "errors": errors, "node_count": 0, "edge_count": 0}
    _check_fields(dag_def, DAG_FIELDS, "", "DAG", errors, allow_runtime=True)
    _check_budget(dag_def, require_budget_cap, errors)
    raw_nodes, raw_edges = dag_def.get("nodes"), dag_def.get("edges")
    nodes = raw_nodes if isinstance(raw_nodes, list) else []
    edges = raw_edges if isinstance(raw_edges, list) else []
    if isinstance(raw_nodes, list) and not raw_nodes:
        errors.append(_err("/nodes", "empty_value",
                           "Die DAG-Spec braucht mindestens einen Knoten."))
    # Paritaet mit backend.dag_validation.validate_dag_def (max_nodes=100).
    if len(nodes) > MAX_DAG_NODES:
        errors.append(_err("/nodes", "invalid_value",
                           f"Zu viele Knoten: {len(nodes)} > {MAX_DAG_NODES}."))

    seen: Dict[str, int] = {}
    for idx, node in enumerate(nodes):
        _check_node(idx, node, seen, errors)
    for idx, edge in enumerate(edges):
        _check_edge(idx, edge, seen, errors)
    if seen:
        _check_graph(dag_def, seen, errors)
    return {
        "valid": not errors,
        "errors": errors,
        "node_count": len(seen),
        "edge_count": len(edges),
    }
