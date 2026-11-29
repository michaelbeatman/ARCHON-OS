# -*- coding: utf-8 -*-
"""M5 — rot/gruen: B1 (FREIGABE-Marker-Bypass) und D14-Negationsschutz.

Nur die in M5 besessenen Dateien werden gelesen; fremde Dateien bleiben unberuehrt.
"""
from __future__ import annotations

import asyncio
import inspect
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------------------
# B1 / D02+D14: ein LLM-Wort darf nie finalisieren
# ---------------------------------------------------------------------------


def _synthesiscascade_data(parent_id: str) -> dict:
    return {
        "tasks": [
            {"id": parent_id, "title": "Parent", "capture_input": "Req"},
            {
                "id": "sub-1",
                "title": "Sub 1",
                "agent_name": "agent-a",
                "parent_project_id": parent_id,
                "result_summary": "KONSENS_ERREICHT: Result A",
                "status": "completed",
            },
            {
                "id": "sub-2",
                "title": "Sub 2",
                "agent_name": "agent-b",
                "parent_project_id": parent_id,
                "result_summary": "KONSENS_ERREICHT: Result B",
                "status": "completed",
            },
        ],
        "metrics": {},
        "audit_logs": [],
    }


def test_m5_freigabe_marker_ohne_decision_finalisiert_nicht(monkeypatch, tmp_path):
    """B1: 'FREIGABE' als erste Zeile ist kein Freigabebeweis."""
    from archon.core import orchestration as orch

    parent_id = "parent-m5"
    data = _synthesiscascade_data(parent_id)
    calls = {"dispatch": [], "finalize": [], "decisions": []}

    class _Dispatcher:
        async def dispatch_to_omniroute_or_container(self, **kwargs):
            calls["dispatch"].append(kwargs)
            return {"content": "FREIGABE\nAlles geprueft"}

    async def _finalize(*args, **kwargs):
        calls["finalize"].append((args, kwargs))

    def _create_decision(*args, **kwargs):
        calls["decisions"].append((args, kwargs))
        return {"task_id": "dec-m5-1", "decision": {"status": "offen"}}

    def _update(mutator):
        mutator(data)
        return data

    vault_root = tmp_path / "vault"
    projekte = tmp_path / "projekte"
    projekte.mkdir()
    vault_root.mkdir()
    monkeypatch.setattr(orch, "PROJEKTE_DIR", str(projekte))

    asyncio.run(
        orch._run_synthesis_cascade(
            parent_id,
            dispatcher=_Dispatcher(),
            load_mc=lambda: data,
            ticker=lambda *a, **k: None,
            get_profiles=lambda: [
                {"id": "red_team_challenger", "name": "Reviewer", "system_prompt": "kritisch"},
                {"id": "executive_decision_architect", "name": "Robert", "system_prompt": "FREIGABE"},
            ],
            paths={
                "OBSIDIAN_VAULT_DIR": str(vault_root),
                "WORKSPACE_DIR": str(tmp_path / "ws"),
            },
            folder_namer=lambda _c: "projekt-m5",
            build_dossier=lambda *a, **k: None,
            create_decision=_create_decision,
            finalize_approval=_finalize,
            tg_ping=lambda *a, **k: None,
            update_mc=_update,
        )
    )

    assert not calls["finalize"], "FREIGABE-Marker finalisierte ohne decision_id"
    assert len(calls["decisions"]) == 1, "fehlgeschlagene HITL-Eskalation"
    assert calls["decisions"][0][0][0] == "synthesis_freigabe"
    assert not [
        p for p in projekte.rglob("*final_beschlussvorlage*.md")
    ], "finales Artefakt ohne Decide-Followup erzeugt"
    assert not [
        c for c in calls["dispatch"]
        if "FREIGABE oder ABLEHNUNG" in str(c.get("prompt", ""))
    ], "veralteter Freigabe-Prompt ist noch verdrahtet"


def test_m5_freigabe_marker_ist_quelltextfrei():
    """Der abgeschaffte Marker darf im Produktivkern nicht mehr stehen."""
    from archon.core import orchestration as orch

    src = inspect.getsource(orch._run_synthesis_cascade)
    assert '== "FREIGABE"' not in src
    assert "await finalize_approval(" not in src
    assert "SYNTHESE-BEREIT" not in src


# ---------------------------------------------------------------------------
# D14: natuerliche Negation zaehlt als Nein
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "content",
    [
        "NICHT EINVERSTANDEN",
        "Ich bin nicht einverstanden",
        "DO NOT AGREE",
        "I DO NOT AGREE with this proposal",
    ],
)
def test_m5_negation_zaehlt_als_nein(content):
    from backend.consensus_gate import resolve_debate_consensus

    res = resolve_debate_consensus(
        [
            {"agent_id": "a", "content": content},
            {"agent_id": "b", "content": "ZUSTIMME"},
        ]
    )
    assert res["yes_votes"] == 1, res
    assert res["total_votes"] == 2, res
    assert res["consensus_reached"] is False, res
    assert res["verdict"] == "NO_CONSENSUS", res
    assert any("NEIN" in str(e.marker) or "NICHT" in str(e.marker).upper()
               or "NOT AGREE" in str(e.marker).upper() or "DISAGREE" in str(e.marker).upper()
               for e in res["evidence"]), res["evidence"]


def test_m5_positivmarker_bleibt_positiv():
    """Regressionsschutz: echte Zustimmung darf nicht durch 'nicht' im Nebensatz kippen."""
    from backend.consensus_gate import resolve_debate_consensus

    res = resolve_debate_consensus(
        [
            {"agent_id": "a", "content": "KONSENS_ERREICHT"},
            {"agent_id": "b", "content": "AGREE"},
        ]
    )
    assert res["yes_votes"] == 2
    assert res["consensus_reached"] is True
