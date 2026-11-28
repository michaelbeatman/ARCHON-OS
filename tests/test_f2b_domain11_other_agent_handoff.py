"""Welle F2b / Domäne 11 — ROte Belege für tabu Dateien (Handoff).

Diese vier Tests betreffen Dateien, die in Welle F2b EXPLIZIT tabu sind:
  - backend/operations_execution.py   (Owner: Other-Agent)
  - backend/agent_router.py           (Owner: Other-Agent)
  - archon/core/delegation.py + static/js (Owner: Other-Agent)
  - archon/routers/mesh.py            (Owner: Other-Agent)
  - archon/routers/operations_prompts.py (Owner: Other-Agent)

Sie bleiben nach dieser Welle bewusst ROT und sind die übergabefähigen
Negativtests. Nicht als „behoben“ zählen.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


def test_b02_child_delegation_fields_must_carry_w3c_trace() -> None:
    """D11-02 HIGH: trace_id/span_id/traceparent in Kind-Feldliste.

    Tabu: backend/operations_execution.py:36-46. Handoff an Other-Agent.
    """
    src = _src("backend/operations_execution.py")
    match = re.search(r"_DELEGATION_CHILD_FIELDS\s*(?::[^=]+)?=\s*[\(\[](.*?)[\)\]]", src, re.S)
    assert match, "_DELEGATION_CHILD_FIELDS nicht gefunden"
    fields = match.group(1)
    for required in ("trace_id", "span_id", "traceparent"):
        assert f'"{required}"' in fields or f"'{required}'" in fields, (
            f"{required} fehlt in der Kind-Feldliste (W3C-Kette bricht)"
        )


def test_b06_agent_router_must_use_model_context_window() -> None:
    """D11-06 MED: modell-dynamische Kontextfenster statt pauschal 32k.

    Tabu: backend/agent_router.py:310-336, 626, 671-676.
    """
    src = _src("backend/agent_router.py")
    assert "resolve_model_context_window(" in src, (
        "AgentRouter konsultiert die SSOT für modell-dynamische Fenster nicht"
    )


def test_b10_typed_envelope_reaches_the_chat_consumer() -> None:
    """D11-10 MED: strukturierter A2A-Envelope im Chat + Frontend-Renderer.

    Tabu: archon/core/delegation.py:2196-2203 (Owner Other-Agent);
    static/js liegt ausserhalb der Schreibrechte dieser Welle.
    """
    src = _src("archon/core/delegation.py")
    assert "handoff_id" not in re.search(
        r"delegator_feedback.{0,1200}", src, re.S
    ).group(0) or "payload_hash" in src, (
        "Delegator-Feedback bleibt Freitext-Markdown ohne strukturiertes Envelope"
    )
    js = _src("static/js/chat_engine.js")
    assert re.search(r"handoff|payload_hash|message_id", js, re.I), (
        "Kein A2A-Envelope-Renderer im ausgelieferten Chat-Frontend"
    )


def test_b13_mesh_request_model_rejects_empty_to_agent() -> None:
    """D11-13 MED: strikte Request-Validierung mit HTTP 400 statt 500.

    Tabu: archon/routers/mesh.py:88-93, 354-365 (Owner Other-Agent).
    Der importierbare, strikte Request-Typ wird von handoff_desk.py
    bereitgestellt; der Endpoint muss ihn verdrahten (nicht diese Welle).
    """
    from pydantic import ValidationError

    try:
        from archon.routers.mesh import HandoffCreateRequest
    except Exception as exc:  # pragma: no cover - Import ist Teil des Befunds
        pytest.fail(f"HandoffCreateRequest nicht importierbar: {exc}")

    with pytest.raises(ValidationError):
        HandoffCreateRequest(
            task_id="",
            from_agent="",
            to_agent="",
            deliverables={},
            acceptance_criteria="",
        )


def test_b12_promotion_endpoint_maps_eval_gate_to_http_400() -> None:
    """D11-12 MED: Promotion-Endpoint muss das Eval-Gate als 400 melden.

    Tabu: archon/routers/operations_prompts.py:137-147 (Owner Other-Agent).
    """
    src = _src("archon/routers/operations_prompts.py")
    assert "eval_gate" in src, (
        "Promotion-Endpoint mapped das Eval-Gate nicht zu einer sichtbaren 400 "
        "(ein generisches HTTPException reicht als Nachweis nicht)"
    )
