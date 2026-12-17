# -*- coding: utf-8 -*-
"""Tests für den humanizer-Skill (#58): Wikipedia-„Signs of AI writing“ im Content-Agent."""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SKILL_DIR = ROOT / ".agents" / "skills" / "humanizer"


def _load_checker() -> Any:
    spec = importlib.util.spec_from_file_location("humanizer_check", SKILL_DIR / "check.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_skill_file_exists_with_frontmatter() -> None:
    text = (SKILL_DIR / "SKILL.md").read_text(encoding="utf-8")
    assert text.startswith("---")
    assert "name: humanizer" in text
    assert "Wikipedia:Signs_of_AI_writing" in text


def test_skill_rules_are_extractable_for_the_content_agent() -> None:
    from backend import content_machine as cm

    rules = cm._extract_skill_rules("humanizer", max_rules=6)
    assert "[humanizer]" in rules
    assert "Bedeutungsschwelle" in rules
    assert "Negative Parallelisms" in rules
    assert "Hinweis" not in rules  # kein Fallback, sondern echte Regeln


def test_humanizer_is_wired_into_every_channel_dag() -> None:
    from backend import content_machine as cm

    channels = ["linkedin", "youtube_longform", "youtube_shorts", "tiktok", "x_threads", "newsletter"]
    dag = cm.build_content_repurposing_dag({"id": "camp-human", "title": "Humanizer-Test", "channels": channels})
    for ch in channels:
        node = next(n for n in dag["nodes"] if n["id"] == f"n_ch_{ch}")
        assert "[humanizer]" in node["prompt"], ch
        assert "Bedeutungsschwelle" in node["prompt"], ch


def test_checker_flags_wikipedia_tells() -> None:
    mod = _load_checker()
    draft = (
        "Das Tool ist nicht nur schnell, sondern ein Wendepunkt für die Branche.\n"
        "Experten sagen, dass es die Landschaft verändert — und zwar nachhaltig.\n"
        "Trotz dieser Herausforderungen bleibt der Blick in die Zukunft optimistisch.\n"
    )
    report = mod.analyze(draft)
    ids = {f["id"] for f in report["findings"]}
    assert "negative_parallelism" in ids
    assert "significance_puffery" in ids
    assert "vague_attribution" in ids
    assert "outline_conclusion" in ids
    assert "em_dash" in ids
    assert report["high"] >= 3


def test_checker_accepts_plain_text() -> None:
    mod = _load_checker()
    clean = (
        "Der Export dauert 1,8 Sekunden. Die Datei ist 42 KB groß.\n"
        "Wir haben den Test am 15. Dezember wiederholt und die Zahl blieb gleich.\n"
    )
    report = mod.analyze(clean)
    assert report["high"] == 0
    assert report["findings"] == []


def test_checker_cli_json_output(tmp_path: Path) -> None:
    draft = tmp_path / "draft.txt"
    draft.write_text("Es ist nicht nur ein Werkzeug, sondern ein Wendepunkt.\n", encoding="utf-8")
    proc = subprocess.run(
        [sys.executable, str(SKILL_DIR / "check.py"), str(draft), "--json"],
        capture_output=True, text=True, encoding="utf-8",
    )
    assert proc.returncode == 0
    data = json.loads(proc.stdout)
    assert data["high"] >= 1
    proc2 = subprocess.run(
        [sys.executable, str(SKILL_DIR / "check.py"), str(draft), "--fail-on-high"],
        capture_output=True, text=True, encoding="utf-8",
    )
    assert proc2.returncode == 1
