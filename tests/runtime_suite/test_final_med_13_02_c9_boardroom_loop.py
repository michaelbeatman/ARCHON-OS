"""Final MED 13-02 / C9: Boardroom-Schrittgrenze zaehlt ``role="agent"``.

Befund: der Boardroom-Callback uebergibt nur ``role="agent"``. Die
Schrittgrenze zaehlte aber nur ``assistant``/``tool`` → ``>15`` verschiedene
Statements ergaben ``trailing_agent_steps=0`` und der Loop-Breaker loeste nie
aus.

Kriterium: 16 verschiedene ``agent``-Statements ⇒ ``loop_detected=True`` und
``tripped=True``; ≤ 15 verschiedene Statements bleiben unkritisch.
"""

from __future__ import annotations

import asyncio
from pathlib import Path

import core_dispatcher
from backend.agent_router import AgentRouter
from backend.cancellation import CancelToken

ROOT = Path(__file__).resolve().parents[2]

_POLICY = {
    "loop_detection_enabled": True,
    "max_steps_per_task": 15,
    "max_identical_turns": 3,
    "jaccard_similarity_threshold": 0.90,
}


def _router(monkeypatch) -> AgentRouter:
    router = AgentRouter()
    monkeypatch.setattr(router, "_get_guardian_policy", lambda: dict(_POLICY))
    return router


def _agent_statements(n: int) -> list[dict]:
    # Bewusst UNTERSCHIEDLICH, damit nur die Schrittgrenze greifen kann.
    return [{"role": "agent", "content": f"Boardroom-Statement {i} zu Thema {i * 13} mit Details."} for i in range(n)]


def test_sixteen_distinct_agent_statements_trip_the_breaker(monkeypatch):
    router = _router(monkeypatch)
    res = router.check_loop_or_circuit_breaker(_agent_statements(16))
    assert res["loop_detected"] is True, res
    assert res["tripped"] is True, res


def test_fifteen_agent_statements_do_not_trip(monkeypatch):
    router = _router(monkeypatch)
    res = router.check_loop_or_circuit_breaker(_agent_statements(15))
    assert res["tripped"] is False, res


def test_assistant_only_still_trips(monkeypatch):
    router = _router(monkeypatch)
    msgs = [{"role": "assistant", "content": f"Autonomer Schritt {i} mit eigenem Ergebnis {i * 19}."} for i in range(20)]
    assert router.check_loop_or_circuit_breaker(msgs)["tripped"] is True


def test_boardroom_window_is_at_least_max_steps_plus_one():
    router = AgentRouter()
    assert router.guard_window_size() >= _POLICY["max_steps_per_task"] + 1


def test_boardroom_generator_trips_on_agent_statements(monkeypatch):
    """Integration: echte Debatte mit >15 verschiedenen Agent-Statements endet im Breaker."""
    calls: list[str] = []

    async def _fake_dispatch(**kwargs):
        aid = str(kwargs.get("agent_id") or "")
        calls.append(aid)
        # Bewusst UNTERSCHIEDLICH je Agent — sonst greift der Exact-Repeat-Pfad.
        return {"content": f"Eigenstaendige Fachperspektive von {aid}: Punkt-{aid}."}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_external_agent", _fake_dispatch)
    monkeypatch.setattr(
        core_dispatcher, "get_framework_info",
        lambda name, lang="": {"summary": "t", "system_instruction": "t"},
    )
    import backend.consensus_gate as cg
    from backend.agent_router import router_instance

    monkeypatch.setattr(router_instance, "_get_guardian_policy", lambda: dict(_POLICY))
    monkeypatch.setattr(
        cg, "resolve_debate_consensus",
        lambda statements, authority=None: {
            "consensus_reached": False, "verdict": "NO_CONSENSUS",
            "veto_by": None, "evidence": [], "yes_votes": 0,
            "total_votes": 2, "required_votes": 2,
        },
    )

    chairman = {"id": "chair", "name": "Moderator", "role": "Orchestrator"}
    experts = [{"id": f"exp{i}", "name": f"Experte {i}", "role": "Expert"} for i in range(16)]
    token = CancelToken("boardroom:test-c9-loop")

    async def _run():
        return [
            ev async for ev in core_dispatcher.stream_boardroom_debate(
                task="Loop-Test",
                max_rounds=3,
                chairman_id="chair",
                active_agents=[chairman, *experts],
                cancel_token=token,
            )
        ]

    events = asyncio.run(_run())
    cancelled = [ev for ev in events if ev.get("type") == "cancelled"]
    assert cancelled, f"kein Breaker-Abbruch; Events: {[e.get('type') for e in events]}"
    assert "Task-Limit" in str(cancelled[-1].get("reason", "")), cancelled[-1]
