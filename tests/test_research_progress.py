"""Zwischenstand und Abbruch einer Recherche."""

import pytest

from backend import research_progress as progress


def test_steps_sources_and_cancel():
    progress.begin("lauf-1")
    progress.sources([{"url": "https://www.kfw.de/x", "title": "KfW", "domain": "kfw.de"}, {"url": "javascript:x"}])
    progress.step("write")
    run = progress.snapshot("lauf-1")
    assert [s["state"] for s in run["steps"]] == ["done", "done", "running", "open"]
    assert [s["title"] for s in run["sources"]] == ["KfW"]
    assert progress.cancel("lauf-1")
    with pytest.raises(progress.ResearchCancelled):
        progress.step("save")
    progress.finish()
    assert not progress.cancel("lauf-1")


def test_runs_without_id_are_untouched():
    progress.begin("")
    progress.step("search")
    progress.finish()
