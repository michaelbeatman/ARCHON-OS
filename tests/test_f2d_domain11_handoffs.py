"""Welle F2d / Domäne 11 — funktionale Belege für die F2b-Handoffs.

Die fünf übernommenen Negativtests liegen in
``tests/test_f2b_domain11_other_agent_handoff.py``. Diese Datei prüft die
F2d-Patches nicht nur als Quelltext, sondern ruft die echten Funktionen auf.

Tabu (nur Handoff, kein Test-Patch): ``backend/operations_execution.py``,
``backend/handoff_desk.py``, ``backend/prompt_registry.py``,
``archon/core/delegation.py``, ``static/index.html`` (Cache-Buster).
"""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return bereich_text(rel)


# --- D11-06: modell-dynamisches Kontextfenster ------------------------------

def test_d11_06_context_window_helper_is_dynamic() -> None:
    from backend import router_token_guard

    helper = getattr(router_token_guard, "_resolved_context_window", None)
    assert callable(helper), "AgentRouter hat keinen SSOT-Resolver für Kontextfenster"

    unknown = helper("lokales-unbekanntes-modell", {"max_context_tokens": 32000})
    assert unknown == 32000, "unbekannte Modelle müssen beim 32k-Fallback bleiben"

    large = helper("google/gemini-2.5-pro", {"max_context_tokens": 32000})
    assert large == 1_000_000, "1M-Modell darf nicht durch den 32k-Override gekappt werden"


def test_d11_06_guard_uses_resolved_window_for_both_caps() -> None:
    src = _src("backend/agent_router.py")
    assert "context_window = _resolved_context_window(" in src
    assert "max_ctx_chars = max(8000, context_window * 4)" in src
    assert "max_tokens=max(1000, context_window)" in src


# --- D11-10: A2A-Envelope im Chat-Frontend ----------------------------------

def test_d11_10_chat_envelope_renderer_is_wired() -> None:
    js = _src("static/js/chat_engine.js")
    assert "function renderA2AHandoffEnvelope(" in js, "kein Envelope-Renderer"
    assert "renderA2AHandoffEnvelope(safeContent)" in js, "Renderer ist nicht in die Bubble verdrahtet"
    assert "payload_hash" in js and "message_id" in js, "Envelope-Felder fehlen im Renderer"
    assert '"/api/handoff/"' in js or "'/api/handoff/'" in js, "kein Annahme-Endpoint verdrahtet"


# --- D11-12: Eval-Gate → HTTP 400 ------------------------------------------

def test_d11_12_promotion_maps_eval_gate_to_http_400(monkeypatch) -> None:
    from archon.routers import operations_prompts as op
    from backend import prompt_registry as pr

    monkeypatch.setattr(op, "require_admin_or_503", lambda request: None)

    class _StubRegistry:
        def promote_canary(self, agent_id: str, version: int):
            raise ValueError(
                "eval_gate_failed: Version 2 hat keinen verifizierten Eval-Score"
            )

    monkeypatch.setattr(pr, "prompt_registry", _StubRegistry())

    with pytest.raises(HTTPException) as caught:
        op.api_promote_prompt_canary(object(), "agent-d11", op.PromptPromoteRequest(version=2))

    assert caught.value.status_code == 400
    assert "eval_gate" in str(caught.value.detail)


# --- D11-13: striktes Handoff-Request-Modell -------------------------------

def test_d11_13_request_model_rejects_empty_and_shadow_fields() -> None:
    from archon.routers.mesh import HandoffCreateRequest

    base = dict(
        task_id="task-d11",
        from_agent="agent-a",
        to_agent="agent-b",
        acceptance_criteria="Ergebnis liegt vor",
    )
    with pytest.raises(ValidationError):
        HandoffCreateRequest(**{**base, "to_agent": "", "deliverables": {}})

    with pytest.raises(ValidationError):
        HandoffCreateRequest(
            **base,
            deliverables={"result": "fertig", "status": "done", "shadow_field": "x"},
        )

    valid = HandoffCreateRequest(
        **base, deliverables={"result": "fertig", "status": "done"}
    )
    assert valid.deliverables.status == "done"


def test_d11_13_create_endpoint_rejects_invalid_body_before_handler() -> None:
    import inspect

    from archon.routers import mesh
    from backend.handoff_desk import StrictHandoffDeliverables

    # M10: FastAPI validiert den Body vor dem Handler (422) — der Handler
    # selbst nimmt nur noch das strikte Pydantic-Modell an.
    with pytest.raises(ValidationError):
        mesh.HandoffCreateRequest(
            task_id="task-d11", from_agent="agent-a", to_agent="",
            deliverables=StrictHandoffDeliverables(result="fertig", status="done"),
            acceptance_criteria="Ergebnis liegt vor",
        )
    param = inspect.signature(mesh.api_create_handoff).parameters["payload"]
    assert param.annotation in ("HandoffCreateRequest", mesh.HandoffCreateRequest)
    assert "Body" in repr(param.default)


def test_d11_13_create_endpoint_passes_validated_payload(monkeypatch) -> None:
    import archon.routers._rbac as _rbac
    from archon.routers import mesh
    from backend.handoff_desk import StrictHandoffDeliverables

    calls: list[dict] = []

    class _StubDesk:
        def create_handoff(self, **kwargs):
            calls.append(kwargs)
            return {"status": "success", "handoff_id": "handoff-test"}

    class _Req:
        pass

    monkeypatch.setattr("backend.handoff_desk.handoff_desk", _StubDesk())
    # A7/11-07: der Create-Endpoint bindet die Urheberschaft an den verifizierten
    # Session-Actor. Der Test stubbt den Request; Actor == from_agent, damit die
    # Payload-Weitergabe (Testintention) unveraendert geprueft wird.
    monkeypatch.setattr(_rbac, "require_session_actor", lambda request: "agent-a")

    result = mesh.api_create_handoff(
        _Req(),
        mesh.HandoffCreateRequest(
            task_id="task-d11",
            from_agent="agent-a",
            to_agent="agent-b",
            deliverables=StrictHandoffDeliverables(result="fertig", status="done"),
            acceptance_criteria="Ergebnis liegt vor",
        )
    )

    assert result["handoff_id"] == "handoff-test"
    assert calls and calls[0]["to_agent"] == "agent-b"
    assert calls[0]["deliverables"]["status"] == "done"
