# -*- coding: utf-8 -*-
"""Prompt 07 (Welle B): Boardroom-Slot-Deckel und M121/DAG-Validator-Paritaet.

Vertraege, die hier festgenagelt werden:

1. ``13-02/14-01`` — ``slots`` ist im Request-Modell hart auf 12 begrenzt
   (422 aus Pydantic), damit ``slots x rounds`` nie unbegrenzt LLM-Calls
   ausloest. Dieselbe ``profile_id`` in zwei Slots ist ein 400, keine stille
   Doppelbezahlung.
2. ``02-02`` — ein ``type`` mit Plugin-Anspruch, der NICHT in
   ``backend.workflow_node_plugins`` registriert ist, ist ein ehrlicher
   Validierungsfehler auf ``/nodes/<i>/type`` (kein Scheinsupport). Ein echt
   registrierter Plugin-Typ bleibt zulaessig.
3. ``02-03/02-04`` — ``validate_dag_strict`` verlangt ``max_budget_eur`` als
   Pflicht-Cap mit ``0 < cap <= MAX_DAG_BUDGET_EUR`` und spiegelt ``max_nodes``
   (100) aus ``backend.dag_validation.validate_dag_def``.

Negativproben: jeder Test enthaelt mindestens eine Gegenprobe, die bei
gebrochener Logik rot wuerde (INVARIANTS §4 Regel 5).
"""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from pydantic import ValidationError


def _spec(**over: Any) -> Dict[str, Any]:
    """Minimal gueltige Spec mit gesetztem Run-Cap."""
    spec: Dict[str, Any] = {"max_budget_eur": 1.0, "nodes": [{"id": "a", "type": "agent"}]}
    spec.update(over)
    return spec


def _pointers(report: Dict[str, Any], code: str) -> List[str]:
    return [e["pointer"] for e in report["errors"] if e["code"] == code]


def _roles(*ids: str) -> List[Dict[str, Any]]:
    """Rollen-SSOT-Stellvertreter: Chairman + frei waehlbare Teilnehmer."""
    return [
        {"id": "executive_decision_architect", "name": "Chair", "role": "Executive",
         "prompt": "p", "model": "m", "provider": "openrouter"},
        *({"id": i, "name": i.title(), "role": "Specialist", "prompt": "p",
           "model": "m", "provider": "openrouter"} for i in ids),
    ]


# ---------------------------------------------------------------------------
# 13-02 / 14-01 — Boardroom-Slots
# ---------------------------------------------------------------------------

def test_thirteen_slots_are_rejected_by_the_model() -> None:
    from archon.routers.boardroom import MAX_SLOTS, BoardroomRequest, BoardroomSlotItem

    twelve = [BoardroomSlotItem(role_name=f"S{i}", profile_id=f"p{i}") for i in range(MAX_SLOTS)]
    assert len(BoardroomRequest(task="t", slots=twelve).slots or []) == MAX_SLOTS

    thirteen = [BoardroomSlotItem(role_name=f"S{i}", profile_id=f"p{i}") for i in range(13)]
    with pytest.raises(ValidationError):
        BoardroomRequest(task="t", slots=thirteen)


def test_rounds_ceiling_still_holds() -> None:
    from archon.routers.boardroom import MAX_ROUNDS, BoardroomRequest

    assert BoardroomRequest(task="t", rounds=MAX_ROUNDS).rounds == MAX_ROUNDS
    with pytest.raises(ValidationError):
        BoardroomRequest(task="t", rounds=MAX_ROUNDS + 1)


def test_duplicate_profile_id_in_two_slots_is_a_400(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi import HTTPException

    from archon.routers import boardroom

    monkeypatch.setitem(boardroom._DEPS, "load_roles", lambda: _roles("senior_coder", "cto"))
    monkeypatch.setitem(boardroom._DEPS, "api_get_hermes_profiles", lambda: [])

    dup = boardroom.BoardroomRequest(task="t", slots=[
        boardroom.BoardroomSlotItem(role_name="A", profile_id="senior_coder"),
        boardroom.BoardroomSlotItem(role_name="B", profile_id="SENIOR_CODER"),  # Case-Variante
    ])
    with pytest.raises(HTTPException) as exc:
        boardroom._prepare_boardroom_agents(dup)
    assert exc.value.status_code == 400
    assert "doppelt" in str(exc.value.detail)

    # Gegenprobe: zwei VERSCHIEDENE Profile sind weiterhin erlaubt.
    ok = boardroom.BoardroomRequest(task="t", slots=[
        boardroom.BoardroomSlotItem(role_name="A", profile_id="senior_coder"),
        boardroom.BoardroomSlotItem(role_name="B", profile_id="cto"),
    ])
    _, agents = boardroom._prepare_boardroom_agents(ok)
    assert [a["id"] for a in agents[1:]] == ["senior_coder", "cto"]


def test_slots_times_rounds_product_is_capped(monkeypatch: pytest.MonkeyPatch) -> None:
    """12 Slots x 6 Runden waeren 78 Agenten-Calls — das Produkt wird gedeckelt."""
    from fastapi import HTTPException

    from archon.routers import boardroom

    ids = [f"p{i}" for i in range(boardroom.MAX_SLOTS)]
    monkeypatch.setitem(boardroom._DEPS, "load_roles", lambda: _roles(*ids))
    monkeypatch.setitem(boardroom._DEPS, "api_get_hermes_profiles", lambda: [])

    twelve = [boardroom.BoardroomSlotItem(role_name="x", profile_id=i) for i in ids]
    with pytest.raises(HTTPException) as exc:
        boardroom._prepare_boardroom_agents(
            boardroom.BoardroomRequest(task="t", rounds=boardroom.MAX_ROUNDS, slots=twelve)
        )
    assert exc.value.status_code == 400
    assert "Agenten-Calls" in str(exc.value.detail)

    # Gegenprobe: gleiche Slotzahl mit weniger Runden laeuft durch.
    _, agents = boardroom._prepare_boardroom_agents(
        boardroom.BoardroomRequest(task="t", rounds=1, slots=twelve[:7])
    )
    assert len(agents) == 8


def test_default_roster_is_not_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne slots: der 3er-Fallback darf die Debatten-Decke nicht reissen."""
    from archon.routers import boardroom

    monkeypatch.setitem(boardroom._DEPS, "load_roles", lambda: _roles("a", "b", "c"))
    monkeypatch.setitem(boardroom._DEPS, "api_get_hermes_profiles", lambda: [])
    _, agents = boardroom._prepare_boardroom_agents(boardroom.BoardroomRequest(task="t"))
    assert len(agents) == 4


# ---------------------------------------------------------------------------
# 02-03 / 02-04 — Budget-Cap im strikten Validator
# ---------------------------------------------------------------------------

def test_missing_budget_cap_is_rejected_by_default() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    report = validate_dag_strict({"nodes": [{"id": "a"}]})
    assert report["valid"] is False
    assert _pointers(report, "budget_cap_missing") == ["/max_budget_eur"]

    # Gegenprobe: explizit optional -> nur der Cap entfaellt, nichts anderes.
    assert validate_dag_strict({"nodes": [{"id": "a"}]}, require_budget_cap=False)["valid"] is True


@pytest.mark.parametrize("cap", [0, 0.0, -1, -0.5])
def test_non_positive_budget_cap_is_rejected(cap: float) -> None:
    from backend.dag_spec_tools import validate_dag_strict

    report = validate_dag_strict(_spec(max_budget_eur=cap))
    assert report["valid"] is False
    assert _pointers(report, "budget_cap_invalid") == ["/max_budget_eur"]


def test_budget_cap_ceiling_parity_with_schema() -> None:
    from backend.dag_spec_tools import (
        MAX_DAG_BUDGET_EUR,
        build_dag_json_schema,
        validate_dag_strict,
    )

    assert validate_dag_strict(_spec(max_budget_eur=MAX_DAG_BUDGET_EUR))["valid"] is True
    over = validate_dag_strict(_spec(max_budget_eur=MAX_DAG_BUDGET_EUR + 1))
    assert _pointers(over, "budget_cap_invalid") == ["/max_budget_eur"]
    # Schema (fuer UI/Autocomplete) kennt dieselbe Grenze wie die Pruefung.
    schema_cap = build_dag_json_schema()["properties"]["max_budget_eur"]
    assert schema_cap["exclusiveMaximum"] == MAX_DAG_BUDGET_EUR
    assert schema_cap["exclusiveMinimum"] == 0


def test_node_ceiling_parity_with_dag_validation() -> None:
    from backend.dag_spec_tools import MAX_DAG_NODES, validate_dag_strict
    from backend.dag_validation import validate_dag_def

    too_many = {"max_budget_eur": 1.0, "nodes": [{"id": f"n{i}"} for i in range(MAX_DAG_NODES + 1)]}
    assert _pointers(validate_dag_strict(too_many), "invalid_value") == ["/nodes"]
    # Paritaet: der Ausfuehrungs-Validator lehnt dieselbe Spec ebenfalls ab.
    assert validate_dag_def(too_many)["valid"] is False

    exact = {"max_budget_eur": 1.0, "nodes": [{"id": f"n{i}"} for i in range(MAX_DAG_NODES)]}
    assert validate_dag_strict(exact)["node_count"] == MAX_DAG_NODES


# ---------------------------------------------------------------------------
# 02-02 — Plugin-Knoten: kein Scheinsupport
# ---------------------------------------------------------------------------

def test_unregistered_plugin_node_is_rejected_honestly() -> None:
    from backend.dag_spec_tools import validate_dag_strict

    report = validate_dag_strict(_spec(nodes=[{"id": "p", "type": "ghost_plugin_xyz"}]))
    assert report["valid"] is False
    assert _pointers(report, "unknown_node_type") == ["/nodes/0/type"]
    message = report["errors"][0]["message"]
    assert "registry" in message.lower() or "plugin_id" in message
    # Kein erfundener Plugin-Support: der Fehler nennt NICHT "installiert".
    assert "installierte" not in message


def test_registered_core_plugin_node_is_accepted() -> None:
    """Gegenprobe: was die Registry wirklich kennt, darf die Pruefung passieren."""
    from backend.dag_spec_tools import plugin_node_supported, validate_dag_strict
    from backend.workflow_node_plugins import is_workflow_node_plugin

    assert is_workflow_node_plugin("ffmpeg") is True  # Core-Plugin der Registry
    assert plugin_node_supported("ffmpeg") is True
    assert validate_dag_strict(_spec(nodes=[{"id": "v", "type": "ffmpeg"}]))["valid"] is True


def test_plugin_helper_fails_closed_without_registry(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne ladbare Registry gibt es keine Plugin-Zusage — nur Kern-Typen zaehlen."""
    import builtins

    from backend import dag_spec_tools

    real_import = builtins.__import__

    def _no_registry(name: str, *args: Any, **kwargs: Any) -> Any:
        if name == "backend.workflow_node_plugins":
            raise ImportError("registry unavailable")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", _no_registry)
    assert dag_spec_tools.plugin_node_supported("ffmpeg") is False
