"""Final HIGH 01-03: Shadow-Gate urteil serverseitig, Client-Score nur Anzeige."""

from __future__ import annotations

from backend.shadow_mode import ShadowModeManager, compute_match_score


def _manager(tmp_path) -> ShadowModeManager:
    return ShadowModeManager(data_dir=str(tmp_path))


def test_compute_match_score_is_deterministic_and_bounded():
    score = compute_match_score("approve the request", "approve the request")
    assert score == 1.0
    assert compute_match_score("approve", "reject entirely") < 0.9
    assert compute_match_score("", "approve") == 0.0
    assert compute_match_score("x" * 50_000, "x" * 50_000) == 1.0


def test_client_score_cannot_raise_the_server_verdict(tmp_path):
    manager = _manager(tmp_path)
    run = manager.record_shadow_run("agent_x", "t-1", "approve the request")
    updated = manager.evaluate_shadow_run(
        run["shadow_id"], "reject completely", client_match_score=1.0
    )
    assert updated["match_score_source"] == "server"
    assert updated["match_score"] < 0.9, "Client-Wert hat das Serverurteil angehoben"
    assert updated["client_match_score"] == 1.0


def test_client_score_cannot_lower_the_server_verdict(tmp_path):
    manager = _manager(tmp_path)
    run = manager.record_shadow_run("agent_y", "t-2", "approve the request")
    updated = manager.evaluate_shadow_run(
        run["shadow_id"], "approve the request", client_match_score=0.0
    )
    assert updated["match_score"] == 1.0
    assert updated["client_match_score"] == 0.0


def test_autopilot_readiness_ignores_client_scores(tmp_path):
    manager = _manager(tmp_path)
    for index in range(5):
        run = manager.record_shadow_run("agent_z", f"t-{index}", "approve the request")
        manager.evaluate_shadow_run(
            run["shadow_id"], "reject completely", client_match_score=1.0
        )
    stats = manager.get_agent_stats("agent_z")
    assert stats["evaluated_runs"] == 5
    assert stats["ready_for_autopilot"] is False

    for index in range(5):
        run = manager.record_shadow_run("agent_ok", f"ok-{index}", "approve the request")
        manager.evaluate_shadow_run(run["shadow_id"], "approve the request")
    stats_ok = manager.get_agent_stats("agent_ok")
    assert stats_ok["ready_for_autopilot"] is True
