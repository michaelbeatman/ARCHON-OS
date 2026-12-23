# -*- coding: utf-8 -*-
"""H3 / Domäne 11 — funktionale Akzeptanztests für die letzten zwei Handoffs.

D11-02: der signierte W3C-Kontext (trace_id/span_id/traceparent/tracestate)
        muss die Orchestrator→Kind-Whitelist unverändert passieren.
D11-10: der A2A-Handoff in der Delegator-Session ist ein typisiertes,
        HMAC-verifiziertes Envelope-Objekt, kein Freitext mit nur einer ID.

Neutraler Test-Key, keine echten Secrets; keine Container-/DB-Abhängigkeit.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TRACE_ID = "a" * 32
SPAN_ID = "b" * 16
TRACEPARENT = f"00-{TRACE_ID}-{SPAN_ID}-01"
TRACESTATE = "congo=t61rcWkgMzE"


def _server_stubs(monkeypatch, delegation) -> None:
    monkeypatch.setattr(delegation, "_server_tenant_id", lambda: "default")
    monkeypatch.setattr(delegation, "_server_taint_status", lambda session: "unknown")
    monkeypatch.setattr(delegation, "_server_budget_remaining_tokens", lambda tid: 0)
    monkeypatch.setattr(
        delegation,
        "_server_budget_allocation",
        lambda tid: {"complexity_weight": 1.0, "budget_share_pct": 0.0, "token_budget": 0},
    )


def test_child_whitelist_preserves_signed_w3c_context(monkeypatch) -> None:
    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "h3-d11-" + "c" * 48)
    from archon.core import delegation as d
    from backend import operations_execution as ops
    from backend import trace_context as tc

    _server_stubs(monkeypatch, d)
    with tc.use_trace_context(
        trace_id=TRACE_ID,
        span_id=SPAN_ID,
        traceparent=TRACEPARENT,
        tracestate=TRACESTATE,
        sampled=True,
    ):
        signed = d.canonicalize_delegation_payload(
            {"ziel_agent": "coder", "auftrag": "H3-Kontextkette"}, task_id="t-h3-trace"
        )

    assert d.verify_delegation_payload(signed) is True
    assert signed["span_id"] == SPAN_ID
    assert signed["traceparent"] == TRACEPARENT
    assert signed.get("tracestate") == TRACESTATE

    loaded = d.load_verified_delegation_payload(
        json.dumps(signed, ensure_ascii=False), require_signature=True, task_id="t-h3-trace"
    )
    child = {k: v for k, v in loaded.items() if k in ops._DELEGATION_CHILD_FIELDS}
    assert child["trace_id"] == TRACE_ID
    assert child["span_id"] == SPAN_ID
    assert child["traceparent"] == TRACEPARENT
    assert child["tracestate"] == TRACESTATE
    assert child["payload_signature"] == signed["payload_signature"]

    tampered = dict(signed, span_id="f" * 16)
    assert d.verify_delegation_payload(tampered) is False


def test_typed_a2a_envelope_is_verified_and_structural(monkeypatch) -> None:
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "h3-d11-" + "e" * 48)
    from archon.core import delegation as d
    from backend import handoff_desk as hd
    from backend.handoff_desk import HandoffEnvelope

    typed = HandoffEnvelope.model_validate({
        "task_id": "t-h3-a2a",
        "from_agent": "default",
        "to_agent": "coder",
        "deliverables": {"result": "x" * 5000, "status": "done"},
        "acceptance_criteria": "Ergebnis geprüft",
        "message_id": "msg-h3",
        "reply_to": "msg-h3-parent",
        "correlation_id": "trace:" + TRACE_ID,
        "trace_id": TRACE_ID,
        "session_id": "sess-h3",
        "confidence": 0.75,
        "attachments": ["01_PROJEKTE/20261128-t-h3/PROJEKT.md"],
    })
    payload_hash = hd._sign_envelope(typed)
    result = {
        "status": "pending_acceptance",
        "handoff_id": "handoff-h3",
        "payload_hash": payload_hash,
        "envelope": typed.model_dump(),
        "summary": "Ergebnis liegt vor (gekürzt)",
    }

    block = d._typed_a2a_feedback(result)
    assert block.startswith("```json\n") and block.endswith("\n```")
    payload = json.loads(block[len("```json\n") : -len("\n```")])
    assert payload["handoff_id"] == "handoff-h3"
    assert payload["message_id"] == "msg-h3"
    assert payload["reply_to"] == "msg-h3-parent"
    assert payload["correlation_id"] == "trace:" + TRACE_ID
    assert payload["confidence"] == 0.75
    assert payload["attachments"] == typed.attachments
    assert payload["payload_hash"] == payload_hash
    assert payload["status"] == "pending_acceptance"
    assert payload["result_status"] == "done"
    assert "result" not in payload  # Volltext bleibt in der Handoff-SSOT

    with pytest.raises(ValueError, match="HMAC"):
        d._typed_a2a_feedback({**result, "payload_hash": "hmac-sha256:" + "0" * 64})


def test_delegator_feedback_uses_structured_envelope() -> None:
    src = bereich_text("archon/core/delegation.py")
    index = src.index("delegator_feedback = (")
    # Aufbau der Nachricht + Aufruf des Helpers liegen direkt beieinander.
    window = src[index - 700 : index + 1200]
    assert "_typed_a2a_feedback" in window, "Delegator-Nachricht nutzt kein strukturiertes Envelope"
    assert "**A2A-Handoff:**" not in window, "A2A-Handoff bleibt Freitext-Markdown"
