"""Fix-F / BLOCKER B3 — Boardroom-Killswitch auf dem nicht-streaming Pfad.

Rot zuerst: die Tests rufen die echten Produktivfunktionen auf und simulieren
den globalen Kill-Switch über ``cancel_and_reset_scope("boardroom")``. Es werden
keine echten LLM-Calls, Vault-Dateien oder Audit-Ketten beschrieben.
"""

import asyncio
import os
import sys
import uuid

import pytest

_HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get("ARCHON_ROOT") or os.path.dirname(_HERE)
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)


def _agents():
    return [
        {"id": "chair_f", "name": "Chair F", "role": "Orchestrator", "prompt": "p",
         "model": "deepseek/deepseek-chat", "tier": "executive", "active": True},
        {"id": "exp_f1", "name": "Expert F1", "role": "Expert", "prompt": "p",
         "model": "deepseek/deepseek-chat", "tier": "specialist", "active": True},
        {"id": "exp_f2", "name": "Expert F2", "role": "Expert", "prompt": "p",
         "model": "deepseek/deepseek-chat", "tier": "specialist", "active": True},
    ]


def _fresh_boardroom_scope():
    from backend.cancellation import get_token
    get_token("boardroom", reset=True)


def _kill_switch(reason="global_kill_switch"):
    from backend.cancellation import cancel_and_reset_scope
    return cancel_and_reset_scope("boardroom", reason=reason)


def test_run_boardroom_debate_accepts_child_token_and_stops_on_global_killswitch(monkeypatch):
    """Der nicht-streaming Entry-Point muss einen übergebenen Kind-Token
    durchreichen; der globale Kill-Switch muss die Debatte abbrechen und im
    Result als ``cancelled`` mit Reason/Scope sichtbar sein."""
    from backend.cancellation import clear_scope, get_child_token
    import core_dispatcher as cd

    _fresh_boardroom_scope()
    token = get_child_token("boardroom", f"boardroom:fixf_run_{uuid.uuid4().hex[:8]}")
    calls = []

    async def _dispatch(**kwargs):
        calls.append(str(kwargs.get("agent_id") or ""))
        if len(calls) == 2:
            assert _kill_switch() is True
        return {"content": f"Antwort {len(calls)}"}

    monkeypatch.setattr(cd, "dispatch_to_external_agent", _dispatch)

    async def _scenario():
        return await cd.run_boardroom_debate(
            task="Killswitch-Test",
            max_rounds=2,
            chairman_id="chair_f",
            active_agents=_agents(),
            cancel_token=token,
            task_id="task:fixf_run",
        )

    try:
        res = asyncio.run(_scenario())
    finally:
        clear_scope(token.scope)
        _fresh_boardroom_scope()

    assert res.get("status") == "cancelled", res
    assert "global_kill_switch" in str(res.get("cancel_reason") or ""), res
    assert str(res.get("cancel_scope") or "").startswith("boardroom"), res


def test_inner_fallback_creates_child_not_root_token(monkeypatch):
    """Auch ohne expliziten Token darf der innere Generator keinen isolierten
    ROOT-Token erzeugen — sonst erreicht ihn der Kill-Switch nicht."""
    from backend.cancellation import clear_scope
    import core_dispatcher as cd

    _fresh_boardroom_scope()
    fallback_scope = f"boardroom:fixf_inner_{uuid.uuid4().hex[:8]}"
    calls = []

    async def _dispatch(**kwargs):
        calls.append(str(kwargs.get("agent_id") or ""))
        if len(calls) == 1:
            assert _kill_switch() is True
        return {"content": "Antwort"}

    monkeypatch.setattr(cd, "dispatch_to_external_agent", _dispatch)

    async def _scenario():
        return [
            ev async for ev in cd._stream_boardroom_debate_inner(
                task="Fallback-Test",
                max_rounds=2,
                chairman_id="chair_f",
                active_agents=_agents(),
                cancel_token=None,
                task_id=fallback_scope.split(":", 1)[1],
            )
        ]

    try:
        events = asyncio.run(_scenario())
    finally:
        clear_scope(fallback_scope)
        _fresh_boardroom_scope()

    assert any(str(ev.get("type")) == "cancelled" for ev in events), events


def test_api_run_boardroom_persists_cancelled_and_terminal_audit(monkeypatch):
    """Der HTTP-Nicht-Streaming-Aufrufer muss einen Kind-Token übergeben, die
    abgebrochene Debatte als ``cancelled`` archivieren und ein Terminal-Audit-
    Event schreiben."""
    from backend.cancellation import cancel_and_reset_scope, clear_scope, get_token
    import core_dispatcher as cd
    from archon.routers import boardroom as br

    _fresh_boardroom_scope()
    captured = {}
    persisted = []
    audits = []

    monkeypatch.setattr(br, "_prepare_boardroom_agents", lambda req: (_agents()[0], _agents()))
    monkeypatch.setattr(br, "add_ticker", lambda *a, **k: None)
    monkeypatch.setattr(br, "_run_no_consensus_storm_panel", lambda *a, **k: _noop_async({}))
    monkeypatch.setattr(br, "_write_boardroom_vault_note", lambda *a, **k: _noop_async("test.md"))
    monkeypatch.setattr(
        br, "_persist_boardroom_result_sync",
        lambda entry, **kw: (persisted.append((dict(entry), dict(kw))) or
                             {"history_id": str(entry.get("id") or ""), "decision_id": ""}),
    )
    monkeypatch.setattr(
        br, "_audit_boardroom",
        lambda action, actor, payload: audits.append((str(action), str(actor), dict(payload))),
    )

    real_stream = cd.stream_boardroom_debate

    def _spy_stream(*args, **kwargs):
        captured["cancel_token"] = kwargs.get("cancel_token")
        captured["task_id"] = kwargs.get("task_id")
        return real_stream(*args, **kwargs)

    monkeypatch.setattr(cd, "stream_boardroom_debate", _spy_stream)

    async def _dispatch(**kwargs):
        captured["calls"] = int(captured.get("calls") or 0) + 1
        if captured["calls"] == 2:
            assert cancel_and_reset_scope("boardroom", reason="global_kill_switch") is True
        return {"content": "Antwort"}

    monkeypatch.setattr(cd, "dispatch_to_external_agent", _dispatch)

    req = br.BoardroomRequest(
        task="Killswitch-HTTP-Test", rounds=2,
        chairman_id="executive_decision_architect",
    )
    try:
        res = asyncio.run(br.api_run_boardroom(req, request=None))
    finally:
        token = captured.get("cancel_token")
        if token is not None:
            clear_scope(getattr(token, "scope", ""))
        _fresh_boardroom_scope()

    token = captured.get("cancel_token")
    assert token is not None, "api_run_boardroom muss einen Kind-Token übergeben"
    assert str(getattr(token, "scope", "")).startswith("boardroom:")
    parent = getattr(token, "_parent", None)
    assert parent is not None and str(getattr(parent, "scope", "")) == "boardroom"
    assert res.get("status") == "cancelled", res
    assert res.get("decision_status") == "cancelled", res
    assert any(
        str(entry.get("decision_status") or "") == "cancelled" and
        str(entry.get("status") or "") == "cancelled"
        for entry, _ in persisted
    ), persisted
    assert any(action == "debate_cancelled" for action, _, _ in audits), audits


async def _noop_async(value):
    return value


def test_trigger_script_fallback_passes_boardroom_child_token(monkeypatch):
    """Auch der HTTP-Fallback des Trigger-Skripts muss den Kind-Token
    durchreichen und nach dem Lauf aus der Registry entfernen."""
    import urllib.error

    import core_dispatcher as cd
    from archon.routers import boardroom as br
    from backend.cancellation import get_token

    _fresh_boardroom_scope()
    monkeypatch.syspath_prepend(os.path.join(ROOT, "scripts"))
    import trigger_boardroom_debate as trig

    def _offline(*args, **kwargs):
        raise urllib.error.URLError("offline")

    monkeypatch.setattr(trig.urllib.request, "urlopen", _offline)
    monkeypatch.setattr(br, "_prepare_boardroom_agents", lambda req: (_agents()[0], _agents()))

    captured = {}

    async def _fake_run(**kwargs):
        captured["cancel_token"] = kwargs.get("cancel_token")
        return {"status": "incomplete"}

    monkeypatch.setattr(cd, "run_boardroom_debate", _fake_run)

    res = trig.run_debate(
        task="Fallback-Skript-Test", framework="Steffi Kieffer Boardroom",
        rounds=1, chairman_id="executive_decision_architect",
    )

    token = captured.get("cancel_token")
    assert token is not None, "Trigger-Skript muss einen Kind-Token übergeben"
    parent = getattr(token, "_parent", None)
    assert parent is not None and str(getattr(parent, "scope", "")) == "boardroom"
    assert str(getattr(token, "scope", "")).startswith("boardroom:")
    assert get_token(token.scope, create=False) is None, "Token muss nach dem Lauf entfernt sein"
    assert res.get("status") == "incomplete"


def test_task_scope_cancel_reaches_debate_token(monkeypatch):
    """Mit task_id hängt der Debatten-Token an task:<id>; cancel_scope()
    auf diesen Scope muss die laufende Debatte abbrechen."""
    from backend.cancellation import cancel_scope, clear_scope
    import core_dispatcher as cd

    _fresh_boardroom_scope()
    calls = []

    async def _dispatch(**kwargs):
        calls.append(1)
        if len(calls) == 2:
            assert cancel_scope("task:fixf_task", reason="task_cancel") is True
        return {"content": "Antwort"}

    monkeypatch.setattr(cd, "dispatch_to_external_agent", _dispatch)

    async def _scenario():
        events = []
        async for ev in cd.stream_boardroom_debate(
            task="Task-Scope-Test",
            max_rounds=2,
            chairman_id="chair_f",
            active_agents=_agents(),
            task_id="task:fixf_task",
        ):
            events.append(ev)
            if str(ev.get("type")) == "cancelled":
                break
        return events

    try:
        events = asyncio.run(_scenario())
    finally:
        clear_scope("boardroom:fixf_task")
        clear_scope("task:fixf_task")
        _fresh_boardroom_scope()

    cancelled = [ev for ev in events if str(ev.get("type")) == "cancelled"]
    assert cancelled, events
    assert "task_cancel" in str(cancelled[0].get("cancel_reason") or ""), cancelled
    assert str(cancelled[0].get("cancel_scope") or "") == "boardroom:fixf_task"
