"""Fortsetzen hebt nur die ausdrückliche Pause auf, ein erreichtes Limit sperrt weiter."""

from backend import role_budget_engine as engine


def test_resume_lifts_explicit_pause(tmp_path):
    db = str(tmp_path / "budget.db")
    engine.set_role_budget_status("lisa", "paused_budget", db_path=db)
    assert engine.get_role_usage_today("lisa", db_path=db)["budget_status"] == "paused_budget"

    engine.set_role_budget_status("lisa", "active", db_path=db)
    assert engine.get_role_usage_today("lisa", db_path=db)["budget_status"] == "ok"
