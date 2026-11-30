"""Final MED C16 (11-08): genau drei score=-1 loesen den Prompt-Optimizer aus.

Der Trigger muss NACH dem INSERT laufen, sonst zaehlt das gerade gespeicherte
Feedback nicht mit und die Haertung greift erst beim vierten Daumen-runter.
"""

from __future__ import annotations

import backend.human_feedback_engine as hfe


def _patch_optimizer(monkeypatch) -> dict:
    calls: dict = {"optimize": 0, "save": 0}

    class _FakeOptimizer:
        def optimize_role_prompt(self, *, agent_role, current_prompt, recent_failures):
            calls["optimize"] += 1
            calls["failures"] = list(recent_failures)
            return {"applied": True, "optimized_prompt": "OPTIMIERT"}

    class _FakeRegistry:
        def get_effective_prompt(self, agent_id):
            return {"prompt": "alt"}

        def save_version(self, agent_id, prompt, **kwargs):
            calls["save"] += 1
            return {"version": 2}

    import backend.prompt_optimizer as po
    import backend.prompt_registry as pr

    monkeypatch.setattr(po, "PromptOptimizer", _FakeOptimizer)
    monkeypatch.setattr(pr, "prompt_registry", _FakeRegistry())
    return calls


def test_third_negative_feedback_triggers_optimizer(monkeypatch, tmp_path):
    calls = _patch_optimizer(monkeypatch)
    engine = hfe.HumanFeedbackEngine(db_path=str(tmp_path / "fb.db"))
    for i in range(3):
        engine.submit_feedback(agent_id="agent-x", score=-1, task_id=f"t{i}", comment=f"schlecht {i}")
    assert calls["optimize"] == 1, calls
    assert calls["save"] == 1, calls
    assert len(calls["failures"]) == 3


def test_two_negatives_do_not_trigger_optimizer(monkeypatch, tmp_path):
    calls = _patch_optimizer(monkeypatch)
    engine = hfe.HumanFeedbackEngine(db_path=str(tmp_path / "fb.db"))
    for i in range(2):
        engine.submit_feedback(agent_id="agent-y", score=-1, task_id=f"t{i}", comment=f"schlecht {i}")
    assert calls["optimize"] == 0, calls
