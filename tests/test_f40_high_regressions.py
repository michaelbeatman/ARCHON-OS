"""F40 Regressionstests fuer die beiden Phase-1-HIGH-Befunde (Agent B & Agent C)."""
from __future__ import annotations

import asyncio
import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from archon.core import orchestration
from backend.eu_ai_act_inventory import eu_ai_act_inventory_manager
from scripts.sync_soul_modes import refresh_soul_pin_for_agents


def test_f40_high_b_refresh_soul_pin_calls_real_inventory_api_and_fails_closed(monkeypatch, tmp_path):
    """Agent-B-HIGH: refresh_soul_pin_for_agents nutzt echte generate_inventory(save=True)-API; Fehler bricht hart ab."""
    inv_file = tmp_path / "eu_ai_act_inventory.json"
    monkeypatch.setattr(eu_ai_act_inventory_manager, "inventory_file", str(inv_file))

    res = refresh_soul_pin_for_agents(target_agent_id="founder")
    assert res["pin_refreshed"] is True
    assert res["target_agent_id"] == "founder"
    assert res["inventory_count"] >= 1
    assert inv_file.is_file()
    saved = json.loads(inv_file.read_text(encoding="utf-8"))
    assert isinstance(saved, list) and len(saved) >= 1
    assert any(item.get("agent_id") == "founder" and item.get("soul_sha256") for item in saved)

    # Negativprobe: Schreib-/Regenerationsfehler darf niemals pin_refreshed=True melden
    monkeypatch.setattr(
        eu_ai_act_inventory_manager,
        "generate_inventory",
        lambda **_kw: (_ for _ in ()).throw(OSError("inventory disk full")),
    )
    with pytest.raises(OSError, match="inventory disk full"):
        refresh_soul_pin_for_agents(target_agent_id="founder")


@pytest.mark.asyncio
async def test_f40_high_c_second_cancel_during_finally_cleanup_still_commits_status():
    """Agent-C-HIGH: zweiter cancel() waehrend finally-Cleanup darf Lease-/Idem-/Status-Commit nicht abbrechen.

    Quellbeleg fuer die Negativprobe: ``archon/core/orchestration.py:505-531``
    (R3-02-01). Eine explizite ``agent_id``, die nicht in der Profil-SSOT liegt,
    wird dort als ``UNKNOWN_AGENT_ID`` protokolliert (Log-Zeile 520), der Task
    auf ``blocked`` gesetzt und der Dispatch VOR ``dispatch_started.set()``
    beendet. Ein nacktes ``await dispatch_started.wait()`` haengt deshalb ewig;
    der Test erwartet das Negativsignal mit harter Frist und deckt danach den
    Cancel-Cleanup-Pfad mit einer bekannten ``agent_id`` weiter ab. Kein skip,
    kein xfail, keine gelockerte Assertion.
    """
    import time

    async def _run_case(profiles, *, expect_dispatch):
        task_obj = {
            "id": "t-f40-cancel",
            "title": "Cancel Cleanup Probe",
            "capture_input": "work",
            "agent_id": "coder",
            "status": "in_progress",
        }
        store = {"tasks": [task_obj]}
        committed_snapshots: list[str] = []
        release_started = asyncio.Event()
        dispatch_started = asyncio.Event()
        dispatched = 0
        loop = asyncio.get_running_loop()

        def _slow_release(_tid, _tok):
            loop.call_soon_threadsafe(release_started.set)
            time.sleep(0.15)
            return True

        supervisor = MagicMock()
        supervisor.acquire_lease.return_value = {"acquired": True, "lease_token": "tok-f40"}
        supervisor.heartbeat.return_value = True
        supervisor.release_lease.side_effect = _slow_release

        guard = MagicMock()
        guard.check_or_register.return_value = {
            "allowed": True,
            "blocked": False,
            "idempotency_key": "idem-f40",
        }
        guard.record_execution_result.return_value = True
        guard.invalidate_key.return_value = True

        async def _hanging_dispatch(**_kwargs):
            nonlocal dispatched
            dispatched += 1
            dispatch_started.set()
            await asyncio.sleep(10)
            return {"status": "success", "content": "never"}

        dispatcher = MagicMock()
        dispatcher.dispatch_to_omniroute_or_container = _hanging_dispatch

        def _save_mc(d):
            committed_snapshots.append(str(d["tasks"][0].get("status")))

        def _update_mc(fn):
            fn(store)
            committed_snapshots.append(str(store["tasks"][0].get("status")))

        with patch("backend.deadlock_supervisor.deadlock_supervisor", supervisor), patch(
            "backend.idempotency_guard.idempotency_guard", guard
        ):
            runner = asyncio.create_task(
                orchestration._execute_mission_control_task(
                    "t-f40-cancel",
                    dispatcher=dispatcher,
                    load_mc=lambda: store,
                    save_mc=_save_mc,
                    update_mc=_update_mc,
                    ticker=lambda *_a: None,
                    get_profiles=lambda: profiles,
                    sync_obsidian=lambda _t: "note.md",
                    trigger_sandy=AsyncMock(),
                    fan_in=AsyncMock(),
                )
            )
            try:
                if not expect_dispatch:
                    # Harte Frist statt unbegrenztem Wait: bei unbekanntem
                    # Agenten endet die Orchestrierung vor dem Dispatch.
                    await asyncio.wait_for(runner, timeout=5.0)
                    assert dispatched == 0, "UNKNOWN_AGENT_ID wurde trotzdem dispatcht"
                    assert not dispatch_started.is_set()
                    assert task_obj["status"] == "blocked"
                    assert task_obj.get("block_kind") == "unknown_agent_id"
                    assert "UNKNOWN_AGENT_ID" in str(task_obj.get("failure_reason"))
                    assert committed_snapshots and committed_snapshots[-1] == "blocked"
                    return
                await asyncio.wait_for(dispatch_started.wait(), timeout=5.0)
                # 1. Cancel bricht den laufenden Dispatch ab -> faellt in finally
                runner.cancel()
                await asyncio.wait_for(release_started.wait(), timeout=2.0)
                # 2. Cancel waehrend Lease-Release im finally -> asyncio.shield schuetzt Kette
                runner.cancel()
                try:
                    await asyncio.wait_for(runner, timeout=3.0)
                except asyncio.CancelledError:
                    pass
            finally:
                if not runner.done():
                    runner.cancel()
                    await asyncio.gather(runner, return_exceptions=True)

        if expect_dispatch:
            assert supervisor.release_lease.called, "Lease-Release wurde durch zweiten Cancel abgebrochen"
            assert guard.invalidate_key.called, "Idempotency-Invalidation wurde durch zweiten Cancel abgebrochen"
            assert committed_snapshots, "Status-Commit im finally wurde durch zweiten Cancel abgebrochen"

    # Negativsignal aus orchestration.py:505-531: 'coder' ist nicht in der SSOT.
    await _run_case([], expect_dispatch=False)
    # Positivpfad: mit bekanntem Profil wird dispatcht und der Cancel-Cleanup
    # (zweiter Cancel waehrend Lease-Release) weiterhin verifiziert.
    await _run_case(
        [{
            "id": "coder",
            "name": "Coder",
            "person_name": "Coder",
            "system_prompt": "Du bist ein Test-Coder.",
            "prompt": "Du bist ein Test-Coder.",
            "model": "auto/best-free",
        }],
        expect_dispatch=True,
    )
