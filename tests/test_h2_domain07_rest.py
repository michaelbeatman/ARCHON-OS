"""H2 / Domäne 07 Rest — rote→grüne Beweise für die tabu-Pfade.

Abgedeckt werden die im Working Tree bereits teilweise gepatchten Pfade:

  H2-01  Cancel-Endpoint persistiert `cancelled` + Reason + Zeitstempel und
         sendet ein explizites `task_status{cancelled}`-Event.
  H2-02  Ein gecancelter Task ist nicht erneut startbar (`move → in_progress`).
  H2-03  Boardroom-Killswitch: Consumer-seitiges CancelledError wird als
         `cancelled` archiviert und als SSE-Terminal-Event ausgeliefert.
  H2-04  Integration: Cancel-Endpoint beendet den Sysops-Task-SSE-Stream.

Alle Tests laufen ohne pytest-asyncio (asyncio.run) und ohne Produktiv-DB.
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List, Tuple

import pytest
from fastapi import HTTPException

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


async def _never_disconnected() -> bool:
    return False


def _store_with_task(task_id: str, status: str = "backlog") -> Dict[str, Any]:
    return {
        "tasks": [{
            "id": task_id,
            "title": "H2 Cancel-Test",
            "status": status,
            "agent_name": "H2-Agent",
        }],
        "audit_logs": [],
    }


def _patch_cancel_env(monkeypatch, store: Dict[str, Any], events: List[Tuple[str, dict]]):
    from archon.routers import _rbac, mission_control as mc

    def fake_update(mutator):
        return mutator(store)

    monkeypatch.setattr(mc, "update_mission_control_data", fake_update)
    monkeypatch.setattr(mc, "cancel_scope", lambda scope, why: True)
    monkeypatch.setattr(mc, "reset_scope", lambda scope: None)
    monkeypatch.setattr(mc, "invalidate", lambda: None)
    monkeypatch.setattr(mc, "add_ticker", lambda *a, **k: None)
    monkeypatch.setattr(mc, "broadcast_event", lambda kind, payload: events.append((kind, dict(payload))))
    monkeypatch.setattr(_rbac, "require_admin_or_503", lambda request: None)
    return mc


# ---------------------------------------------------------------------------
# H2-01 / H2-02 — Cancel-Endpoint: Persistenz, Terminal-Event, Restart-Sperre
# ---------------------------------------------------------------------------


def test_h2_01_cancel_persists_status_reason_time_and_task_status_event(monkeypatch):
    from archon.routers import mission_control as mc

    store = _store_with_task("t-h2-01")
    events: List[Tuple[str, dict]] = []
    mc_mod = _patch_cancel_env(monkeypatch, store, events)

    result = asyncio.run(
        mc_mod.cancel_mission_control_task(SimpleNamespace(), "t-h2-01", "kill_switch")
    )

    task = store["tasks"][0]
    assert task.get("status") == "cancelled", f"Status nicht persistiert: {task!r}"
    assert "kill_switch" in str(task.get("cancel_reason") or ""), task
    assert task.get("cancelled_at"), "Kein cancelled_at persistiert"
    assert result.get("persisted") is True, f"Response behauptet keinen Schreibeffekt: {result!r}"
    terminal = [
        payload for kind, payload in events
        if kind == "task_status" and payload.get("status") == "cancelled"
    ]
    assert terminal, f"Kein task_status/cancelled-Event: {events!r}"
    assert any(kind == "task_cancelled" for kind, _ in events), "task_cancelled-Konsument verliert Event"


def test_h2_02_cancelled_task_cannot_be_restarted(monkeypatch):
    from archon.routers import mission_control as mc

    store = _store_with_task("t-h2-02", "cancelled")
    events: List[Tuple[str, dict]] = []
    mc_mod = _patch_cancel_env(monkeypatch, store, events)

    executed: List[str] = []

    async def fake_execute(task_id):
        executed.append(task_id)

    monkeypatch.setitem(mc_mod._DEPS, "execute", fake_execute)
    monkeypatch.setattr(mc_mod, "get_child_token", lambda *a, **k: None)

    req = mc_mod.TaskMoveRequest(task_id="t-h2-02", target_status="in_progress")
    with pytest.raises(HTTPException) as raised:
        asyncio.run(mc_mod.move_mission_control_task(req))

    assert raised.value.status_code == 409, f"Restart nicht blockiert: {raised.value!r}"
    assert not executed, f"Execute wurde trotz Cancel gestartet: {executed!r}"
    assert store["tasks"][0]["status"] == "cancelled", "Move hat cancelled-Status überschrieben"


# ---------------------------------------------------------------------------
# H2-03 — Boardroom: Killswitch trifft den Consumer vor dem Producer-Event
# ---------------------------------------------------------------------------


def test_h2_03_killswitch_cancelled_error_is_archived_once_and_reaches_client(
    monkeypatch, tmp_path
):
    from archon.routers import boardroom as br

    class KillToken:
        cancelled = True
        reason = "kill_switch"
        scope = "boardroom:h2-kill"

        def check(self):
            if self.cancelled:
                raise asyncio.CancelledError()

        def cancel(self, reason="stream_finished"):
            # cancel() ist idempotent — der erste Grund bleibt erhalten.
            if not self.cancelled:
                self.reason = reason
            self.cancelled = True

    token = KillToken()
    monkeypatch.setattr(br, "get_child_token", lambda *a, **k: token)
    monkeypatch.setattr(br, "clear_scope", lambda *a, **k: None)
    monkeypatch.setattr(br, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(br, "add_ticker", lambda *a, **k: None)
    monkeypatch.setattr(br, "OBSIDIAN_VAULT_DIR", str(tmp_path))
    monkeypatch.setattr("archon.routers._rbac.get_session_actor", lambda *a, **k: "h2-tester")

    agents = [
        {"id": "chair", "name": "Chairman", "role": "chairman", "model": "m"},
        {"id": "a1", "name": "A1", "role": "member", "model": "m"},
    ]
    monkeypatch.setattr(br, "_prepare_boardroom_agents", lambda req: (agents[0], agents))

    async def aborted_stream(**kwargs):
        # Der Producer stirbt am Killswitch, BEVOR er ein cancelled-Event
        # liefern kann — genau die F3c-Sackgasse.
        yield {"type": "agent_response", "agent_id": "a1", "content": "Teilbeitrag"}
        await asyncio.sleep(0)

    monkeypatch.setattr(br.core_dispatcher, "stream_boardroom_debate", aborted_stream)

    archived: List[dict] = []

    def fake_persist(hist_entry, **kwargs):
        archived.append(dict(hist_entry))
        return {"history_id": "hist-h2", "escalation_id": None}

    monkeypatch.setattr(br, "_persist_boardroom_result_sync", fake_persist)

    async def flow():
        req = br.BoardroomRequest(task="H2 Killswitch", rounds=1)
        response = await br.api_stream_boardroom(req, SimpleNamespace(is_disconnected=_never_disconnected))
        frames = []
        async for frame in response.body_iterator:
            frames.append(frame)
        return frames

    frames = asyncio.run(flow())
    events = [json.loads(frame[6:]) for frame in frames if frame.startswith("data: ")]
    cancelled_events = [ev for ev in events if ev.get("type") == "cancelled"]
    assert cancelled_events, f"Kein cancelled-SSE-Event: {events!r}"
    assert cancelled_events[-1].get("cancel_reason") == "kill_switch", cancelled_events

    cancelled_archives = [a for a in archived if a.get("decision_status") == "cancelled"]
    assert len(cancelled_archives) == 1, f"Archiv nicht genau 1x cancelled: {archived!r}"
    assert cancelled_archives[0].get("cancel_reason") == "kill_switch", cancelled_archives
    assert "Teilbeitrag" in str(cancelled_archives[0].get("transcript") or ""), (
        f"Abgebrochene Debatte ohne Beleg im Archiv: {cancelled_archives[0]!r}"
    )


# ---------------------------------------------------------------------------
# H2-04 — Integration: Cancel-Event beendet den Sysops-Task-SSE-Stream
# ---------------------------------------------------------------------------


def test_h2_04_cancel_terminal_event_ends_sysops_stream(monkeypatch):
    from archon.core import runtime as rt
    from archon.routers import mission_control as mc, operations_sysops as so

    shared_subscribers: List[asyncio.Queue] = []
    monkeypatch.setattr(rt, "_SSE_SUBSCRIBERS", shared_subscribers)

    class FakeApp:
        _SSE_SUBSCRIBERS = shared_subscribers
        _SSE_SUB_LOCK = None

        def broadcast_event(self, kind, payload):
            raise AssertionError("Produzent muss den zentralen Event-Bus nutzen")

    app = FakeApp()
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: app)

    store = _store_with_task("t-h2-04")
    events: List[Tuple[str, dict]] = []
    mc_mod = _patch_cancel_env(monkeypatch, store, events)
    # Echter Bus, damit der Sysops-Consumer das Cancel-Event tatsächlich sieht.
    monkeypatch.setattr(mc_mod, "broadcast_event", rt.broadcast_event)

    async def flow():
        response = await so.api_stream_task_execution("t-h2-04")
        iterator = response.body_iterator
        connected = await asyncio.wait_for(iterator.__anext__(), 1.0)
        await mc_mod.cancel_mission_control_task(SimpleNamespace(), "t-h2-04", "kill_switch")
        terminal = await asyncio.wait_for(iterator.__anext__(), 1.0)
        try:
            await asyncio.wait_for(iterator.__anext__(), 1.0)
            tail = "stream_still_open"
        except StopAsyncIteration:
            tail = "closed"
        except asyncio.TimeoutError:
            tail = "keepalive_forever"
        return connected, terminal, tail

    connected, terminal, tail = asyncio.run(flow())
    assert "connected" in connected, connected
    assert "cancelled" in terminal, f"Cancel-Event nicht im Task-Stream: {terminal!r}"
    assert tail == "closed", f"Stream nach Cancel nicht geschlossen: {tail}"
