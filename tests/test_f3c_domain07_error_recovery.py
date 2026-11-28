"""F3c / Domäne 07 — rote→grüne Beweise für Error-/Recovery-Befunde.

Abdeckung:
  F3c-02  cancelled-Event wird nicht verworfen, Debatte als cancelled archiviert
  F3c-03  Terminal-Status-Map inkl. queued/awaiting_gate/cancelled/paused/blocked
  F3c-05  Zombie-Reap-Fehler sichtbar, Exception-Details im Sandbox-Result
  F3c-06  strikte Registrierung der zentralen Exception-Handler (exceptions.py)
  F3c-07  Vault-/Historie-Schreibfehler: Audit + sichtbare Meldung, kein approved
  F3c-08  Cancel-Kette beim Shutdown auditierbar

Blockierte Pfade (mission_control.py, operations_execution.py, main.py,
decisions.py) werden hier NICHT getestet/gepatcht — sie bekommen Handoffs.
"""

from __future__ import annotations

import asyncio
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


async def _disconnected_false() -> bool:
    return False


# ---------------------------------------------------------------------------
# F3c-02 — Killswitch: cancelled-Event an den Client + genau 1 Archiv-Eintrag
# ---------------------------------------------------------------------------


def test_f3c_02_cancelled_event_reaches_client_and_is_archived(monkeypatch, tmp_path):
    from archon.routers import boardroom as br

    class FakeToken:
        cancelled = False
        reason = ""
        scope = "boardroom:test-cancel"

        def check(self):
            if self.cancelled:
                raise asyncio.CancelledError()

        def cancel(self, reason="stream_finished"):
            self.reason = reason
            self.cancelled = True

    token = FakeToken()
    monkeypatch.setattr(br, "get_child_token", lambda *a, **k: token)
    monkeypatch.setattr(br, "clear_scope", lambda *a, **k: None)
    monkeypatch.setattr(br, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(br, "add_ticker", lambda *a, **k: None)
    monkeypatch.setattr(br, "OBSIDIAN_VAULT_DIR", str(tmp_path))
    monkeypatch.setattr("archon.routers._rbac.get_session_actor", lambda *a, **kw: "f3c-tester")

    agents = [
        {"id": "chair", "name": "Chairman", "role": "chairman", "model": "m"},
        {"id": "a1", "name": "A1", "role": "member", "model": "m"},
    ]
    monkeypatch.setattr(br, "_prepare_boardroom_agents", lambda req: (agents[0], agents))

    async def fake_stream(**kwargs):
        yield {"type": "agent_response", "agent_id": "a1", "content": "Teilbeitrag"}
        # Killswitch des Chairmans: Producer markiert den Abbruch, bevor der
        # Consumer das cancelled-Event sieht.
        token.cancel("kill_switch")
        yield {
            "type": "cancelled",
            "round": 1,
            "content": "Debatte abgebrochen",
            "cancel_reason": "kill_switch",
        }

    monkeypatch.setattr(br.core_dispatcher, "stream_boardroom_debate", fake_stream)

    archived = []

    def fake_persist(hist_entry, **kwargs):
        archived.append(dict(hist_entry))
        return {"history_id": str(hist_entry.get("id") or "hist-1"), "escalation_id": None}

    monkeypatch.setattr(br, "_persist_boardroom_result_sync", fake_persist)

    async def flow():
        req = br.BoardroomRequest(task="F3c Killswitch-Test", rounds=1)
        response = await br.api_stream_boardroom(req, SimpleNamespace(is_disconnected=_disconnected_false))
        frames = []
        async for frame in response.body_iterator:
            frames.append(frame)
        return frames

    frames = asyncio.run(flow())
    events = [json.loads(frame[6:]) for frame in frames if frame.startswith("data: ")]
    cancelled_events = [ev for ev in events if ev.get("type") == "cancelled"]
    assert cancelled_events, f"Kein cancelled-SSE-Event angekommen; Events={events!r}"
    cancelled_archives = [a for a in archived if a.get("decision_status") == "cancelled"]
    assert len(cancelled_archives) == 1, f"Archiv nicht genau 1x cancelled: {archived!r}"
    assert cancelled_archives[0].get("cancel_reason") == "kill_switch"


# ---------------------------------------------------------------------------
# F3c-03 — Terminal-Status-Map + producer-seitiger Broadcast
# ---------------------------------------------------------------------------


def test_f3c_03_terminal_status_map_complete():
    from archon.routers import operations_sysops as so

    terminal = getattr(so, "TASK_TERMINAL_STATUSES", None)
    assert terminal is not None, "TASK_TERMINAL_STATUSES fehlt"
    required = {"queued", "awaiting_gate", "cancelled", "paused", "blocked", "done", "failed"}
    assert required <= set(terminal), f"Terminal-Set unvollständig: {set(terminal)!r}"


def test_f3c_03_cancelled_ends_stream_and_is_broadcast(monkeypatch):
    from archon.routers import operations_sysops as so

    class FakeApp:
        _SSE_SUBSCRIBERS = []
        _SSE_SUB_LOCK = None

        def __init__(self):
            self.events = []

        def broadcast_event(self, kind, payload):
            self.events.append((kind, payload))

    app = FakeApp()
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: app)

    async def flow():
        response = await so.api_stream_task_execution("t-f3c-03")
        iterator = response.body_iterator
        first = await asyncio.wait_for(iterator.__anext__(), 1.0)
        queue = app._SSE_SUBSCRIBERS[-1]
        await queue.put(
            json.dumps({"type": "task_status", "data": {"task_id": "t-f3c-03", "status": "cancelled"}})
        )
        second = await asyncio.wait_for(iterator.__anext__(), 1.0)
        try:
            await asyncio.wait_for(iterator.__anext__(), 1.0)
            tail = "stream_still_open"
        except StopAsyncIteration:
            tail = "closed"
        except asyncio.TimeoutError:
            tail = "keepalive_forever"
        return first, second, tail

    first, second, tail = asyncio.run(flow())
    assert "connected" in first
    assert "cancelled" in second, f"cancelled-Event nicht im Stream: {second!r}"
    assert tail == "closed", f"Stream nach Terminal-Status nicht beendet: {tail}"

    app.events.clear()
    result = so.api_broadcast_task_chunk(
        "t-f3c-03", SimpleNamespace(chunk="", agent_id="a1", status="cancelled")
    )
    assert result.get("status") == "success"
    statuses = [payload.get("status") for kind, payload in app.events if kind == "task_status"]
    assert "cancelled" in statuses, f"Producer sendet kein task_status/cancelled: {app.events!r}"


# ---------------------------------------------------------------------------
# F3c-05 — Sandbox: Reap-Fehler sichtbar, Exception-Details im Result
# ---------------------------------------------------------------------------


def _fake_popen_factory(always_fail: bool):
    state = {"last": None}

    class FakeProc:
        def __init__(self, cmd, **kwargs):
            self.pid = 4242
            self.returncode = None
            self.calls = []
            self.always_fail = always_fail
            stdout = kwargs.get("stdout")
            if stdout is not None:
                stdout.write(b'{"result": 2}\n')
                stdout.flush()
            state["last"] = self

        def kill(self):
            self.calls.append("kill")

        def wait(self, timeout=None):
            self.calls.append(("wait", timeout))
            if self.always_fail or len([c for c in self.calls if c == "kill"]) == 0:
                raise subprocess.TimeoutExpired("runner.py", timeout)
            self.returncode = 0
            return 0

        def poll(self):
            return self.returncode

    return lambda cmd, **kwargs: FakeProc(cmd, **kwargs), state


def test_f3c_05_reaped_process_marks_no_reap_failure(monkeypatch):
    import backend.code_mode_sandbox as sb

    factory, state = _fake_popen_factory(always_fail=False)
    monkeypatch.setattr(sb.subprocess, "Popen", factory)
    result = sb.execute_code("result = 1 + 1", timeout_seconds=0.05)
    assert result.timed_out is True
    assert getattr(result, "reap_failed", None) is False, (
        f"Reap-Status fehlt/falsch: {result!r}; Popen-Calls={state['last'].calls!r}"
    )
    assert "kill" in state["last"].calls, "Kind wurde nicht aktiv beendet"


def test_f3c_05_failed_reap_is_visible(monkeypatch):
    import backend.code_mode_sandbox as sb

    factory, state = _fake_popen_factory(always_fail=True)
    monkeypatch.setattr(sb.subprocess, "Popen", factory)
    logged = []
    monkeypatch.setattr(sb.logger, "error", lambda *a, **k: logged.append((a, k)))
    result = sb.execute_code("result = 1 + 1", timeout_seconds=0.05)
    assert getattr(result, "reap_failed", None) is True, f"reap_failed nicht gesetzt: {result!r}"
    assert logged, "Reap-Fehler erzeugt keine sichtbare Meldung"
    assert "4242" in str(logged[0][0]) or "reap" in str(logged[0][0]).lower(), logged


def test_f3c_05_blanket_exception_keeps_error_class(monkeypatch):
    import backend.code_mode_sandbox as sb

    def boom(*args, **kwargs):
        raise OSError("spawn unavailable")

    monkeypatch.setattr(sb.subprocess, "Popen", boom)
    exceptions_logged = []
    monkeypatch.setattr(sb.logger, "exception", lambda *a, **k: exceptions_logged.append(a))
    result = sb.execute_code("result = 1 + 1")
    assert result.error.startswith("SANDBOX_EXECUTION_ERROR")
    assert "OSError" in result.error, f"Exception-Klasse verworfen: {result.error!r}"
    assert getattr(result, "error_class", "") == "OSError"
    assert exceptions_logged, "Blanket-Exception wurde nicht geloggt"


# ---------------------------------------------------------------------------
# F3c-06 — zentrale Exception-Handler: strikter Registrierungshelper
# ---------------------------------------------------------------------------


def test_f3c_06_strict_exception_handler_registration_fails_closed():
    from archon.core import exceptions as ex

    strict = getattr(ex, "register_exception_handlers_strict", None)
    assert callable(strict), "register_exception_handlers_strict fehlt"

    class FakeApp:
        def __init__(self, broken=False):
            self.broken = broken
            self.registered = []

        def add_exception_handler(self, kind, handler):
            if self.broken:
                raise RuntimeError("handler registration blocked")
            self.registered.append(kind)

    with pytest.raises(RuntimeError, match="handler registration blocked"):
        strict(FakeApp(broken=True))

    good = FakeApp()
    strict(good)
    assert len(good.registered) == 4, f"Nicht alle Handler registriert: {good.registered!r}"


# ---------------------------------------------------------------------------
# F3c-07 — Boardroom: Schreibfehler auditieren, kein approved ohne Beleg
# ---------------------------------------------------------------------------


def test_f3c_07_write_failure_helper_logs_audits_and_blocks_approval(monkeypatch):
    from archon.routers import boardroom as br

    audits = []
    errors = []
    monkeypatch.setattr(
        br, "_audit_boardroom", lambda action, actor, payload: audits.append((action, actor, payload))
    )
    monkeypatch.setattr(br.logger, "error", lambda *a, **k: errors.append(str(a)))

    target = {"decision_status": "approved", "consensus_verdict": "CONSENSUS_REACHED"}
    helper = getattr(br, "_report_boardroom_write_failure", None)
    assert callable(helper), "_report_boardroom_write_failure fehlt"
    helper("vault", OSError("disk full"), "f3c-tester", target)

    assert errors and "disk full" in errors[0], errors
    assert audits and "write_failed" in audits[0][0], audits
    assert target.get("artifact_write_failed") is True
    assert target.get("decision_status") != "approved", "approved ohne Beleg"


def test_f3c_07_vault_failure_in_run_endpoint_is_visible(monkeypatch, tmp_path):
    from archon.routers import boardroom as br

    not_a_dir = tmp_path / "vault_is_a_file"
    not_a_dir.write_text("blocked", encoding="utf-8")
    monkeypatch.setattr(br, "OBSIDIAN_VAULT_DIR", str(not_a_dir))
    monkeypatch.setattr(br, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(br, "add_ticker", lambda *a, **k: None)
    monkeypatch.setattr(br, "OBSIDIAN_VAULT_DIR", str(not_a_dir))
    monkeypatch.setattr("archon.routers._rbac.get_session_actor", lambda *a, **kw: "f3c-tester")

    agents = [
        {"id": "chair", "name": "Chairman", "role": "chairman"},
        {"id": "a1", "name": "A1", "role": "member"},
    ]
    monkeypatch.setattr(br, "_prepare_boardroom_agents", lambda req: (agents[0], agents))

    async def fake_run(**kwargs):
        return {
            "status": "success",
            "consensus_verdict": "CONSENSUS_REACHED",
            "synthesis": "Finale Empfehlung",
            "transcript": "Beitrag",
        }

    monkeypatch.setattr(br.core_dispatcher, "run_boardroom_debate", fake_run)

    archived = []
    audits = []

    def fake_persist(hist_entry, **kwargs):
        archived.append(dict(hist_entry))
        return {"history_id": str(hist_entry.get("id") or "hist-2"), "escalation_id": None}

    monkeypatch.setattr(br, "_persist_boardroom_result_sync", fake_persist)
    monkeypatch.setattr(
        br, "_audit_boardroom", lambda action, actor, payload: audits.append((action, actor, payload))
    )

    req = br.BoardroomRequest(task="F3c Vault-Fehler", rounds=1)
    result = asyncio.run(br.api_run_boardroom(req, None))
    assert result.get("artifact_write_failed") is True, f"Fehler nicht im Response: {result!r}"
    assert result.get("decision_status") != "approved"
    assert archived, "Historie wurde nicht geschrieben"
    assert archived[0].get("decision_status") != "approved", "Archiv sagt approved ohne Vault-Beleg"
    assert any("write_failed" in a[0] for a in audits), f"Kein Audit-Event: {audits!r}"


# ---------------------------------------------------------------------------
# F3c-08 — Shutdown: fehlgeschlagener Task-Cancel ist kein DEBUG-Hinweis
# ---------------------------------------------------------------------------


def test_f3c_08_shutdown_cancel_failure_is_audited(monkeypatch):
    from archon.services import runtime_endpoints as rt

    resets = []
    deps = rt.RuntimeEndpointsDeps([], [], lambda: resets.append(True))
    monkeypatch.setattr(rt, "_deps", lambda: deps)

    async def boom():
        raise RuntimeError("task registry unavailable")

    monkeypatch.setattr("archon.core.task_registry.cancel_all", boom)
    audits = []
    errors = []
    monkeypatch.setattr(
        rt, "_audit_shutdown_failure", lambda action, detail, **extra: audits.append((action, detail))
    )
    monkeypatch.setattr(rt.logger, "error", lambda *a, **k: errors.append(a))

    asyncio.run(rt._cancel_tracked_tasks())
    assert any(action == "task_cancel_failed" for action, _ in audits), f"Kein Audit: {audits!r}"
    assert errors, "Cancel-Fehler bleibt unsichtbar"
    assert not resets, "reset_loops_started() lief trotz fehlgeschlagenem Cancel"


def test_f3c_08_strict_shutdown_cancel_failure_raises(monkeypatch):
    from archon.services import runtime_endpoints as rt

    deps = rt.RuntimeEndpointsDeps([], [], lambda: None)
    monkeypatch.setattr(rt, "_deps", lambda: deps)

    async def boom():
        raise RuntimeError("task registry unavailable")

    monkeypatch.setattr("archon.core.task_registry.cancel_all", boom)

    def strict_audit(action, detail, **extra):
        raise RuntimeError("ARCHON_AUDIT_STRICT")

    monkeypatch.setattr(rt, "_audit_shutdown_failure", strict_audit)
    with pytest.raises(RuntimeError, match="ARCHON_AUDIT_STRICT"):
        asyncio.run(rt._cancel_tracked_tasks())
