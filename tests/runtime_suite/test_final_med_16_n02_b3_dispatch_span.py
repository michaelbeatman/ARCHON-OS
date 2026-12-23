"""Final MED 16-N02 / B3 + C1: der Dispatch-Audit traegt die gesendete Span-ID.

Befund: ``child_span()`` wird vor dem Audit verlassen; ``audit_dispatch_sync``
hatte keinen ``span_id``-Parameter, also signierte der Audit
``resolved_sid = current_span_id()`` (Eltern-Span), waehrend der gesendete
``traceparent`` die Kind-ID trug.

Kriterium: mit uebergebener ``span_id`` traegt der Audit-Eintrag exakt die
Kind-ID des gesendeten Dispatch-Spans; ohne Parameter bleibt das Verhalten
unveraendert (Rueckfall auf ``current_span_id()``).
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from quelltext import bereich_text

from backend import llm_egress_guard as egress
from backend import trace_context as tc

ROOT = Path(__file__).resolve().parents[2]
_ENDPOINT = "https://api.openai.com/v1/chat/completions"


class _CapturingAudit:
    def __init__(self) -> None:
        self.calls: list[dict] = []

    def record_llm_dispatch(self, **kwargs):
        self.calls.append(kwargs)
        return {"ok": True}


def _dispatch(**kwargs):
    fake = kwargs.pop("audit_logger")
    return egress.audit_dispatch_sync(audit_logger=fake, **kwargs)


def test_explicit_span_id_is_signed_not_parent():
    tc.start_trace()
    parent = tc.current_span_id()
    with tc.child_span() as (_tid, child_sid, _parent):
        sent_span = child_sid
    # Nach dem with-Block ist der Eltern-Span wieder aktiv (Befund).
    assert tc.current_span_id() == parent
    assert sent_span != parent

    fake = _CapturingAudit()
    _dispatch(
        provider="openrouter", model="m/x", target_endpoint=_ENDPOINT,
        http_status=200, span_id=sent_span, audit_logger=fake,
    )
    assert fake.calls, "kein Audit-Eintrag geschrieben"
    assert fake.calls[-1]["span_id"] == sent_span
    assert fake.calls[-1]["span_id"] != parent


def test_missing_span_id_falls_back_to_active_span():
    tc.start_trace()
    active = tc.current_span_id()
    fake = _CapturingAudit()
    _dispatch(
        provider="openrouter", model="m/x", target_endpoint=_ENDPOINT,
        http_status=200, audit_logger=fake,
    )
    # Rueckwaertskompatibel: ohne span_id unveraendert der aktive Span.
    assert fake.calls[-1]["span_id"] == active


def test_async_variant_forwards_span_id():
    fake = _CapturingAudit()
    asyncio.run(egress.audit_dispatch_async(
        provider="openrouter", model="m/x", target_endpoint=_ENDPOINT,
        http_status=200, span_id="async-child-span", audit_logger=fake,
    ))
    assert fake.calls[-1]["span_id"] == "async-child-span"


def test_dispatch_callers_pass_the_child_span_id():
    router_src = bereich_text("backend/agent_router.py")
    assert "span_id=active_span_id" in router_src, "Router (non-stream) uebergibt die Span-ID nicht"
    assert "span_id=_stream_span_id" in router_src, "Router (stream) uebergibt die Span-ID nicht"
    dispatcher_src = (
        (ROOT / "core_dispatcher.py").read_text(encoding="utf-8")
        + "\n"
        + (ROOT / "archon" / "core" / "dispatch_containers.py").read_text(encoding="utf-8")
    )
    assert "span_id=_container_span_id" in dispatcher_src, "Container-Hop uebergibt die Span-ID nicht"
