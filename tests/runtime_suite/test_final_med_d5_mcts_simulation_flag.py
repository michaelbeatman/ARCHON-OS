"""Final MED D5 (01-06): MCTS-Simulation ist als Simulation gekennzeichnet.

Der Endpunkt /autonomy/mcts-simulate lieferte `status:"success"` + `best_action`,
obwohl die Scores nur aus einem Heuristik-Modell + Zufall stammen.
"""

from __future__ import annotations

from archon.routers.operations_autonomy import MCTSSimulationRequest, simulate_mcts_trajectories
from backend.mcts_engine import get_mcts_engine

ACTIONS = [
    {"name": "backup_and_migrate", "risk_score": 0.1},
    {"name": "drop_table_hard", "risk_score": 0.9},
]


def test_engine_marks_result_as_simulation():
    res = get_mcts_engine().evaluate_trajectories(
        task_goal="migrate", candidate_actions=ACTIONS, simulation_rollouts=2, seed=1
    )
    assert res["simulated"] is True
    assert res["status"] == "simulation"
    assert res["verification"]["status"] == "simulated"
    assert res["best_action"]


def test_router_response_is_marked_simulated():
    res = simulate_mcts_trajectories(
        MCTSSimulationRequest(task_goal="migrate", candidate_actions=ACTIONS, simulations_per_candidate=2)
    )
    assert res["simulated"] is True
    assert res["status"] == "simulation"
    assert res["verification"]["status"] == "simulated"
