"""Playbook-Schritte brauchen eine Kostengrenze, sonst lehnt der Dispatcher jeden Schritt ab."""

import asyncio

from backend import role_budget_engine
from backend.playbooks_engine import PlaybooksEngine


def test_run_registers_budget_and_stays_readable(monkeypatch, tmp_path):
    import core_dispatcher

    seen = []

    async def dispatch(**kwargs):
        with role_budget_engine._get_conn() as conn:
            seen.append(conn.execute(
                "SELECT cost_limit_eur FROM task_budget_allocations WHERE task_id = ?", (kwargs["task_id"],)
            ).fetchone())
        return {"status": "success", "content": "fertig"}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_omniroute_or_container", dispatch)
    engine = PlaybooksEngine()
    monkeypatch.setattr(engine, "runs_file", str(tmp_path / "runs.json"))
    run = engine.run_playbook("pb_customer_onboarding", {"kunde": "Muster GmbH"})
    asyncio.run(engine.execute_run_async(run))
    assert len(seen) == 3 and all(row and row[0] > 0 for row in seen)
    stored = engine.get_run(run["run_id"])
    assert stored["status"] == "completed"
    assert stored["steps"][0]["output_full"] == "fertig"
