"""Audit P1 (D11/D14): Handoff-Nachvollziehbarkeit und Vier-Augen."""

from __future__ import annotations

import ast
from pathlib import Path

from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _text(rel: str) -> str:
    return bereich_text(rel)


def test_dispatch_audits_prompt_version():
    sources = [
        _text("core_dispatcher.py"),
        _text("archon/core/dispatch_context_builder.py"),
        _text("archon/core/dispatch_llm_prepare.py"),
        _text("archon/core/dispatch_llm_transport.py"),
    ]
    for src in sources:
        ast.parse(src)
    combined = "\n".join(sources)
    assert "prompt_version_info" in combined
    assert (
        'extra={"effective_prompt_info": prompt_version_info}' in combined
        or 'extra={"effective_prompt_info": ctx.prompt_version_info}' in combined
    )


def test_context_compaction_marks_truncation():
    text = _text("backend/agent_router.py")
    assert "[GEKÜRZT:" in text
    assert "[kontext gekürzt: Konsolidierter Gesprächs- & Entscheidungskontext;" in text
    assert "vollständig in lossless-session:" in text


def test_decision_approver_comes_from_session_and_four_eyes():
    text = _text("archon/routers/decisions.py")
    ast.parse(text)
    assert "require_session_actor(request)" in text
    assert "four_eyes_violation" in text
    assert 'dec_local.get("created_by")' in text
    assert '"decided_by": von' in text
    assert "created_by: str = \"\"" in text
