"""Research-Knoten: Fehlergründe und Kosten bleiben für den Nutzer sichtbar."""
from __future__ import annotations

import pytest

from backend import dag_execution as de


@pytest.mark.parametrize(("result", "sources", "grund"), [
    ({"failure_reason": "Sperre"}, ["x"], "Sperre"),
    ({"status": "no_evidence"}, ["x"], "keine Treffer gefunden"),
    ({"status": "error"}, [], "keine Treffer gefunden"),
    ({"status": "error", "error_code": "E1"}, ["x"], "Modellfehler (E1)"),
    ({}, ["x"], "Modellfehler (leere Synthese)"),
])
def test_fehlergrund_nennt_die_ursache(result, sources, grund):
    assert de._research_failure_reason(result, sources) == grund


def test_suchkosten_zaehlen_zu_den_modellkosten(monkeypatch):
    monkeypatch.setattr(de, "_compute_node_cost", lambda **_kwargs: (0.10, False))
    step = de._research_step({"model": "openrouter/m"})
    step.usage.update(input_tokens=5, output_tokens=2)
    usage = de._research_usage(step, {"search_cost_usd": 0.02, "input_tokens": 99})
    assert step.provider == "openrouter"
    assert usage["cost_usd"] == pytest.approx(0.12)
    assert (usage["input_tokens"], usage["output_tokens"]) == (5, 2)
