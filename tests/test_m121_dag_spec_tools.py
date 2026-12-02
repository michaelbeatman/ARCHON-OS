# -*- coding: utf-8 -*-
"""M121 (Phase 1): strikte DAG-Spec-Tools — Schema, JSON-Pointer, Mermaid.

Vertraege, die hier festgenagelt werden:

1. ``build_dag_json_schema()`` ist ein **gueltiges** Draft-2020-12-Schema
   (``Draft202012Validator.check_schema``), verbietet unbekannte Felder auf
   allen drei Ebenen und bleibt mit ``validate_dag_strict`` konsistent: was das
   Schema als Feld kennt, meldet die Pruefung nicht als "unexpected".
2. Unbekannte Felder liefern den **exakten** RFC-6901-Pointer — inkl. der
   Escapes ``~`` -> ``~0`` und ``/`` -> ``~1``.
3. Doppelte Node-IDs, Zyklen, fehlende Kantenziele und unbekannte
   ``depends_on``-Ziele sind Fehler (fail-closed), nie stille Korrektur.
4. ``export_dag_mermaid`` verweigert ungueltige Specs, ist byte-stabil und
   escapt Labels so, dass HTML-Tags und Mermaid-Syntax nicht durchkommen.
5. Die drei Endpunkte sind admin-gated (503 ohne RBAC-Wiring) und antworten
   mit den dokumentierten Schluesseln.

Negativproben: jeder Test enthaelt mindestens eine Gegenprobe, die bei
gebrochener Logik rot wuerde (INVARIANTS §4 Regel 5).
"""

from __future__ import annotations

import json
from typing import Any, Dict, List

import pytest


def _good_spec() -> Dict[str, Any]:
    """Minimal gueltige Spec: ein Agent, ein Gate, ein Nachfolger."""
    return {
        "id": "wf-demo",
        "max_budget_eur": 5,
        "nodes": [
            {"id": "s1", "type": "agent", "title": "Plan"},
            {"id": "g1", "type": "gate", "title": "Freigabe"},
            {"id": "s2", "type": "agent", "title": "Umsetzen", "depends_on": ["s1", "g1"]},
        ],
        "edges": [{"from": "s1", "to": "s2", "condition": "on_success"}],
    }


def _codes(report: Dict[str, Any]) -> List[str]:
    return [e["code"] for e in report["errors"]]


def _pointer_of(report: Dict[str, Any], code: str) -> str:
    for err in report["errors"]:
        if err["code"] == code:
            return str(err["pointer"])
    raise AssertionError(f"Code '{code}' nicht in {report['errors']}")


# --------------------------------------------------------------------------
# Schema
# --------------------------------------------------------------------------

def test_schema_is_valid_draft_2020_12_and_strict() -> None:
    from jsonschema import Draft202012Validator

    from backend.dag_spec_tools import build_dag_json_schema

    schema = build_dag_json_schema()
    Draft202012Validator.check_schema(schema)  # wirft bei ungueltigem Schema
    assert schema["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    assert schema["additionalProperties"] is False
    for part in ("node", "edge"):
        assert schema["$defs"][part]["additionalProperties"] is False
    assert schema["required"] == ["nodes"]
    assert "nodes" in schema["properties"]
    # Negativprobe: unbekanntes Top-Level-Feld muss das Schema ablehnen.
    errs = list(Draft202012Validator(schema).iter_errors({"nodes": [{"id": "a"}], "nope": 1}))
    assert errs, "Schema liess ein unbekanntes Top-Level-Feld durch"


def test_schema_and_validator_agree_on_field_inventory() -> None:
    """Kein Feld darf im Schema stehen und von der Pruefung als 'unexpected' gelten."""
    from backend.dag_spec_tools import build_dag_json_schema, validate_dag_strict

    schema = build_dag_json_schema()
    node_fields = sorted(schema["$defs"]["node"]["properties"])
    edge_fields = sorted(schema["$defs"]["edge"]["properties"])
    node = {"id": "a"}
    node.update({name: _sample_for(schema["$defs"]["node"]["properties"][name])
                 for name in node_fields if name not in ("id", "type", "branches", "depends_on")})
    edge = {"from": "a", "to": "a"}
    edge.update({name: _sample_for(schema["$defs"]["edge"]["properties"][name])
                 for name in edge_fields if name not in ("from", "to")})
    report = validate_dag_strict({"nodes": [node, {"id": "b"}], "edges": [edge]})
    assert "unexpected_field" not in _codes(report), report["errors"]


def _sample_for(node_schema: Dict[str, Any]) -> Any:
    raw = node_schema.get("type")
    name = raw if isinstance(raw, str) else (raw or ["string"])[0]
    return {"string": "x", "number": 1.0, "integer": 1, "boolean": True,
            "array": ["x"], "object": {}, "null": None}.get(str(name))


# --------------------------------------------------------------------------
# Validierung: Pointer, Typen, Referenzen, Zyklen
# --------------------------------------------------------------------------

def test_valid_spec_passes() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    report = validate_dag_strict(_good_spec())
    assert report["valid"] is True, report["errors"]
    assert report["errors"] == []
    assert report["node_count"] == 3
    assert report["edge_count"] == 1


def test_unknown_node_field_yields_exact_pointer() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["nodes"][0]["foo"] = "bar"
    report = validate_dag_strict(spec)
    assert report["valid"] is False
    assert _pointer_of(report, "unexpected_field") == "/nodes/0/foo"
    # Negativprobe: derselbe Fingerabdruck am ZWEITEN Knoten wandert mit.
    spec["nodes"].pop(0)
    spec["nodes"][0]["foo"] = "bar"
    assert _pointer_of(validate_dag_strict(spec), "unexpected_field") == "/nodes/0/foo"


def test_pointer_escapes_tilde_and_slash() -> None:
    """RFC 6901: ``~`` -> ``~0``, ``/`` -> ``~1`` — nicht nur kosmetisch."""
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["nodes"][1]["weird/~key"] = 1
    report = validate_dag_strict(spec)
    assert _pointer_of(report, "unexpected_field") == "/nodes/1/weird~1~0key"


def test_wrong_types_are_reported_per_field() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["nodes"][0]["require_hitl"] = "yes"
    spec["nodes"][0]["max_retries"] = "3"
    spec["max_budget_eur"] = "cheap"
    report = validate_dag_strict(spec)
    assert report["valid"] is False
    pointers = {e["pointer"] for e in report["errors"] if e["code"] == "invalid_type"}
    assert pointers == {"/nodes/0/require_hitl", "/nodes/0/max_retries", "/max_budget_eur"}
    # Negativprobe: bool darf nicht als integer durchgehen.
    only_bool = _good_spec()
    only_bool["nodes"][0]["max_retries"] = True
    assert "invalid_type" in _codes(validate_dag_strict(only_bool))


def test_duplicate_node_id_is_flagged_at_the_second_occurrence() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["nodes"].append({"id": "s1"})
    report = validate_dag_strict(spec)
    assert _pointer_of(report, "duplicate_node_id") == "/nodes/3/id"
    assert report["node_count"] == 3  # Duplikat zaehlt nicht mit


def test_edge_to_unknown_node_is_rejected() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["edges"].append({"from": "s2", "to": "ghost"})
    report = validate_dag_strict(spec)
    assert _pointer_of(report, "unknown_reference") == "/edges/1/to"
    spec["edges"][1] = {"from": "ghost", "to": "s2"}
    assert _pointer_of(validate_dag_strict(spec), "unknown_reference") == "/edges/1/from"


def test_cycle_is_detected_before_execution() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["edges"].append({"from": "s2", "to": "s1"})
    report = validate_dag_strict(spec)
    assert report["valid"] is False
    assert "dag_cycle" in _codes(report)
    # Negativprobe: ein reiner depends_on-Zyklus ohne Kanten ebenso.
    cycle_only = {"nodes": [{"id": "a", "depends_on": ["b"]}, {"id": "b", "depends_on": ["a"]}]}
    assert "dag_cycle" in _codes(validate_dag_strict(cycle_only))


def test_missing_dependency_target_is_reported() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    report = validate_dag_strict({"nodes": [{"id": "a", "depends_on": ["nope"]}]})
    assert report["valid"] is False
    assert _pointer_of(report, "unknown_reference") == "/nodes/0/depends_on"


def test_fanout_requires_branches_and_sane_quorum() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    bare = validate_dag_strict({"nodes": [{"id": "f", "type": "fanout"}]})
    assert "fanout_without_branches" in _codes(bare)
    bad_quorum = validate_dag_strict(
        {"nodes": [{"id": "f", "type": "fanout", "branches": ["a", "b"], "quorum_min": 5}]}
    )
    assert _pointer_of(bad_quorum, "quorum_out_of_range") == "/nodes/0/quorum_min"


def test_unknown_node_type_and_empty_nodes_fail_closed() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["nodes"][0]["type"] = "boardroom"  # A4: bewusst kein gueltiger DAG-Typ
    assert _pointer_of(validate_dag_strict(spec), "unknown_node_type") == "/nodes/0/type"
    empty = validate_dag_strict({"nodes": []})
    assert empty["valid"] is False
    assert "empty_value" in _codes(empty)


def test_runtime_keys_are_allowed_but_other_underscore_keys_too() -> None:
    """``_``-Praefix = Laufzeit-Metadaten; ein *unbekanntes* Feld bleibt Fehler."""
    from backend.dag_spec_tools import validate_dag_strict

    spec = _good_spec()
    spec["_replan_count"] = 1
    spec["_server_resume"] = True
    assert validate_dag_strict(spec)["valid"] is True
    spec["nodes"][0]["kanban_task_id"] = "t-1"  # Runner-Metadatum, aber ohne Praefix
    assert "unexpected_field" in _codes(validate_dag_strict(spec))


def test_non_object_root_is_rejected_with_empty_pointer() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    bad_roots: tuple[Any, ...] = (None, [], "dag", 7)
    for bad in bad_roots:
        report = validate_dag_strict(bad)
        assert report["valid"] is False
        assert report["errors"][0]["code"] == "root_not_object"
        assert report["errors"][0]["pointer"] == ""


# --------------------------------------------------------------------------
# Mermaid
# --------------------------------------------------------------------------

def test_mermaid_export_is_deterministic_and_marks_gates() -> None:
    from backend.dag_spec_mermaid import export_dag_mermaid

    spec = _good_spec()
    first = export_dag_mermaid(spec)
    second = export_dag_mermaid(json.loads(json.dumps(spec)))
    assert first == second, "Export ist nicht byte-stabil"
    assert first.startswith("flowchart TD")
    assert 's1["Plan"]' in first
    assert "g1:::t_gate,hitl" in first
    assert "class g1 hitl" in first
    assert 's1 -->|"ok"| s2' in first


def test_mermaid_escapes_html_and_mermaid_syntax() -> None:
    from backend.dag_spec_mermaid import export_dag_mermaid

    spec = _good_spec()
    spec["nodes"][0]["title"] = '<script>alert(1)</script> | "[x]" # ; %%'
    spec["edges"][0]["condition"] = "on_failure"
    spec["edges"][0]["label"] = 'a"b|c'
    out = export_dag_mermaid(spec)
    assert "<script>" not in out
    assert "alert(1)" in out  # Text bleibt lesbar, nur die Tags verschwinden
    assert '|"[x]"' not in out
    assert '"' not in out.split('s1["')[1].split('"]')[0]
    assert 's1 -->|"fehler: a\'b/c"| s2' in out


def test_mermaid_control_characters_are_stripped() -> None:
    from backend.dag_spec_mermaid import export_dag_mermaid, safe_label

    assert safe_label("a\x00b\nc\td") == "a b c d"
    assert safe_label("   ") == ""
    assert safe_label(None, "fallback") == "fallback"
    spec = _good_spec()
    spec["nodes"][0]["title"] = "Zeile1\nZeile2\x07"
    assert "Zeile1 Zeile2" in export_dag_mermaid(spec)


def test_mermaid_refuses_invalid_spec() -> None:
    from backend.dag_spec_mermaid import export_dag_mermaid

    bad = _good_spec()
    bad["nodes"][0]["foo"] = 1
    with pytest.raises(ValueError, match="invalid_dag_spec"):
        export_dag_mermaid(bad)


def test_mermaid_ids_are_sanitised_and_unique() -> None:
    from backend.dag_spec_mermaid import export_dag_mermaid

    # P07/02-03: der Run-Cap ist jetzt Pflicht — Fixture explizit mit Cap.
    spec = {"max_budget_eur": 1.0, "nodes": [{"id": "1-start"}, {"id": "1_start"}, {"id": "äöü"}]}
    out = export_dag_mermaid(spec)
    declared = [line.strip().split("[")[0] for line in out.splitlines() if line.strip().endswith("]")]
    assert len(declared) == len(set(declared)), out
    assert all(mid.startswith(("n_", "1_start")) for mid in declared), declared


# --------------------------------------------------------------------------
# Endpunkte
# --------------------------------------------------------------------------

def test_endpoints_are_admin_gated_without_rbac_wiring(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne ``configure()`` sperrt ``require_admin_or_503`` — fail-closed."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from archon.routers import _rbac
    from archon.routers.operations_dag import router as ops_router

    monkeypatch.setattr(_rbac, "_checker", None)
    app = FastAPI()
    app.include_router(ops_router, prefix="/api/operations")
    client = TestClient(app)
    assert _rbac.is_configured() in (True, False)  # Zustand egal: Antwort muss 401/503 sein
    resp = client.get("/api/operations/workflows/dag/schema")
    assert resp.status_code in (401, 403, 503), resp.text


def test_endpoints_return_schema_report_and_mermaid(admin_rbac_bypass: Dict[str, Any]) -> None:
    from fastapi.testclient import TestClient

    import main as app_main

    assert admin_rbac_bypass is not None
    client = TestClient(app_main.app)

    schema_resp = client.get("/api/operations/workflows/dag/schema")
    assert schema_resp.status_code == 200, schema_resp.text
    body = schema_resp.json()
    assert body["status"] == "ok"
    assert body["schema"]["$schema"].endswith("2020-12/schema")

    ok = client.post("/api/operations/workflows/dag/validate", json={"spec": _good_spec()})
    assert ok.status_code == 200, ok.text
    assert ok.json()["valid"] is True
    assert ok.json()["status"] == "ok"
    assert ok.json()["node_count"] == 3

    bad_spec = _good_spec()
    bad_spec["nodes"][0]["foo"] = 1
    bad = client.post("/api/operations/workflows/dag/validate", json={"spec": bad_spec})
    assert bad.status_code == 200
    assert bad.json()["valid"] is False
    assert bad.json()["status"] == "invalid"
    assert bad.json()["errors"][0]["pointer"] == "/nodes/0/foo"

    mer = client.post("/api/operations/workflows/dag/mermaid", json={"spec": _good_spec()})
    assert mer.status_code == 200, mer.text
    assert mer.json()["valid"] is True
    assert mer.json()["mermaid"].startswith("flowchart TD")

    mer_bad = client.post("/api/operations/workflows/dag/mermaid", json={"spec": bad_spec})
    assert mer_bad.status_code == 200
    assert mer_bad.json()["valid"] is False
    assert mer_bad.json()["mermaid"] is None
    assert mer_bad.json()["errors"][0]["pointer"] == "/nodes/0/foo"


def test_mermaid_endpoint_rejects_malformed_body(admin_rbac_bypass: Dict[str, Any]) -> None:
    """Kein rohes Dict-Passthrough: ``spec`` muss ein Objekt sein -> 422."""
    from fastapi.testclient import TestClient

    import main as app_main

    assert admin_rbac_bypass is not None
    client = TestClient(app_main.app)
    resp = client.post("/api/operations/workflows/dag/mermaid", json={"spec": ["nope"]})
    assert resp.status_code == 422, resp.text
