"""Final MED C13 (11-04): Repair-/Revisions-Prompts kuerzen nie still.

Ein gekuerzter Prompt muss mit ``mark_truncated(...)`` und einer
Artefaktreferenz auf die Vollfassung gehen — kein nacktes ``content[:N]``.
"""

from __future__ import annotations

import asyncio
import re

import backend.content_machine as content_machine
from backend.workflow_nodes import quality as quality_mod
from backend.workflow_nodes import schema_contract as schema_mod

TRUNC_RE = re.compile(r"\[gekürzt: \d+ Zeichen; vollständig in ([^\]]+)\]")


def _long_text() -> str:
    return "KOPF" + ("M" * 6000) + "SCHLUSS"


def _capturing_dispatch(prompts: list[str], *, revised: str):
    async def _dispatch(node, res, *args, **kwargs):
        prompts.append(str(kwargs.get("prompt") or ""))
        return {"content": revised, "status": "success"}, False

    return _dispatch


def test_quality_revision_prompt_marks_truncation(monkeypatch):
    prompts: list[str] = []
    monkeypatch.setattr(
        content_machine,
        "evaluate_asset_quality",
        lambda payload: {
            "passed": False, "score": 10,
            "issues": ["zu flach"], "suggestions": ["mehr Detail"],
        },
    )
    node = {"min_quality_score": 95, "max_revisions": 1}
    long_content = _long_text()
    outcome = asyncio.run(
        quality_mod.run_quality_revisions(
            node=node, res={}, content=long_content, is_error=False,
            output_schema=None, parsed_output=None, channel_hint="linkedin",
            is_content_node=True, model="m/x", agent_id="a", agent_name="A",
            eff_system_prompt="sys", role="r", reasoning_level="high",
            kanban_task_id="t1", full_prompt="FULL",
            dispatch_with_budget=_capturing_dispatch(prompts, revised="ueberarbeitet"),
        )
    )
    assert outcome.revisions_used == 1
    assert prompts, "Revision-Prompt wurde nicht gesendet"
    match = TRUNC_RE.search(prompts[0])
    assert match, f"mark_truncated-Marker fehlt im Revisions-Prompt: {prompts[0][:300]!r}"
    assert match.group(1).strip(), "Artefaktreferenz fehlt"
    assert long_content not in prompts[0], "Volltext still roh eingebettet"


def test_schema_repair_and_escalation_prompts_mark_truncation(monkeypatch):
    prompts: list[str] = []
    monkeypatch.setattr(
        content_machine, "evaluate_asset_quality",
        lambda payload: {"passed": True, "score": 100},
    )
    node = {"output_schema": {"required": ["a"]}, "id": "n1"}
    long_content = _long_text()
    long_invalid = "{" + ("N" * 6000)
    asyncio.run(
        schema_mod.validate_and_repair(
            node=node, res={}, content=long_content, is_error=False,
            model="m/cheap", escalation_model="m/frontier", agent_id="a",
            agent_name="A", eff_system_prompt="sys", role="r",
            reasoning_level="low", kanban_task_id="t1", full_prompt="FULL",
            dispatch_with_budget=_capturing_dispatch(prompts, revised=long_invalid),
        )
    )
    assert len(prompts) == 2, f"Repair + Frontier-Eskalation erwartet, bekam {len(prompts)}"
    assert TRUNC_RE.search(prompts[0]), f"Repair-Prompt ohne Marker: {prompts[0][:300]!r}"
    assert TRUNC_RE.search(prompts[1]), f"Eskalations-Prompt ohne Marker: {prompts[1][:300]!r}"
    assert long_content not in prompts[0]
    assert long_invalid not in prompts[1]
