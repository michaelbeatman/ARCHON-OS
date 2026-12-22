# -*- coding: utf-8 -*-
"""backend/dag_spec_fields.py
============================
M121: das eine Feld-Inventar der kanonischen Workflow-DAG-Spec.

SSOT fuer ``dag_spec_tools.py`` (JSON Schema + strikte Validierung). Jeder
Eintrag ist ``name -> (json_schema, optional)``. Die Namen stammen ausschliess-
lich aus ``backend/dag_validation.py``, ``backend/dag_run.py``,
``backend/dag_execution.py``, ``backend/workflow_nodes/prompt.py`` und
``backend/workflow_templates.py`` — hier wird nichts erfunden.

Der ``_``-Praefix ist Laufzeit-Metadaten, die der Runner selbst in die Spec
schreibt (``_replan_count``, ``_server_resume``, ``_recovery``-Flags): in einer
eingereichten Spec erlaubt, aber kein gueltiger Entwurf.
"""

from __future__ import annotations

from typing import Any, Dict, Final, Tuple

FieldSpec = Tuple[Dict[str, Any], bool]

# JSON-Schema-Fragmente, einmal definiert statt 90-mal wiederholt.
S: Final = {"type": "string"}
S1: Final = {"type": "string", "minLength": 1}
SL: Final = {"type": "array", "items": {"type": "string"}}
N: Final = {"type": "number"}
INT: Final = {"type": "integer"}
B: Final = {"type": "boolean"}
OBJ: Final = {"type": "object"}
A: Final = {"type": "array"}

RUNTIME_PREFIX: Final = "_"

# Runner-Typen (backend/workflow_templates.py: `valid_types`) plus die beiden
# Map-Varianten aus backend/dag_run.py (`map`, `dynamic_fanout`).
NODE_TYPES: Final[Tuple[str, ...]] = (
    "agent", "research", "fanout", "gate", "quality_gate",
    "media_render", "clip_matrix", "short_video_cut", "short_video_upload",
    "map", "dynamic_fanout",
)
# backend/dag_validation.py: `_edge_condition_matches` + templates-Normalisierung
# (`on_success` ist dort der Default, `always` der Runner-Default).
EDGE_CONDITIONS: Final[Tuple[str, ...]] = (
    "always", "on_success", "on_failure", "success", "failed", "error",
)
# backend/dag_validation.py: `_shape_upstream_output` kennt full/summary/
# artifact_only/none; `full_output` ist der Legacy-Alias aus dem Studio.
DATA_MODES: Final[Tuple[str, ...]] = (
    "full", "summary", "artifact_only", "none", "full_output",
)

# Harte Obergrenzen — ein Wert, zwei Leser (Schema + Pruefung).
# ``max_nodes`` ist die Kanonik aus ``backend/dag_validation.validate_dag_def``
# (dort Default ``max_nodes: int = 100``); ``MAX_DAG_BUDGET_EUR`` deckelt den
# Run-Cap, damit ``max_budget_eur`` nicht als Freifahrtschein fuer beliebig
# teure Runs durchgeht (Positive-Limit wie ``exclusiveMaximum`` in 2020-12).
MAX_DAG_NODES: Final = 100
MAX_DAG_BUDGET_EUR: Final = 250.0

# Top-Level. `nodes` ist das einzige Pflichtfeld (Runner: "DAG enthaelt keine Nodes").
DAG_FIELDS: Final[Dict[str, FieldSpec]] = {
    "id": (S1, True),
    "title": (S, True),
    "description": (S, True),
    "root_ticket_id": (S, True),
    "trajectory_id": (S, True),
    "max_budget_eur": (N, True),
    "max_hops": (INT, True),
    "trajectory_max_hops": (INT, True),
    "max_concurrent_tasks": (INT, True),
    "deadline": (S, True),
    "gate_approvals": (OBJ, True),
    "nodes": (A, False),
    "edges": (A, True),
}

# Knoten. `id` ist das einzige Pflichtfeld; alles andere hat im Runner einen
# Default (`type` -> "agent", `agent_id` -> "default", ...).
NODE_FIELDS: Final[Dict[str, FieldSpec]] = {
    "id": (S1, False),
    "title": (S, True),
    "type": (S, True),
    "agent_id": (S, True),
    "branch": (S, True),
    "tool": (S, True),
    "plugin_id": (S, True),
    "tool_preset": (S, True),
    "allowed_tools": (SL, True),
    "forbidden_actions": (SL, True),
    "prompt": (S, True),
    "expected_output": (S, True),
    "query": (S, True),
    "output_schema": ({"type": ["object", "string", "null"]}, True),
    "channel": (S, True),
    "model": (S, True),
    "escalation_model": (S, True),
    "reasoning_effort": (S, True),
    "soul_mode": (S, True),
    "depends_on": (SL, True),
    "require_hitl": (B, True),
    "branches": (SL, True),
    "quorum_min": (INT, True),
    "items": (A, True),
    "items_key": (S, True),
    "max_items": (INT, True),
    "max_retries": (INT, True),
    "timeout_sec": (INT, True),
    "max_budget_eur": (N, True),
    "token_budget": (INT, True),
    "cost_limit_usd": (N, True),
    "max_pages": (INT, True),
    "max_rounds": (INT, True),
    "max_revisions": (INT, True),
    "min_quality_score": (INT, True),
    "quality_gate": (B, True),
    "save_to_showroom": (B, True),
    "plugin_params": (OBJ, True),
    "x": (INT, True),
    "y": (INT, True),
}

# Kanten. `from`/`to` sind Pflicht — der Runner verwirft Kanten ohne beide
# Enden still, was hier ein Fehler ist.
EDGE_FIELDS: Final[Dict[str, FieldSpec]] = {
    "from": (S1, False),
    "to": (S1, False),
    "condition": ({"type": "string", "enum": list(EDGE_CONDITIONS)}, True),
    "data_mode": ({"type": "string", "enum": list(DATA_MODES)}, True),
    "label": (S, True),
}
