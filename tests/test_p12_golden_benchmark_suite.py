"""Prompt 12 — Golden-Set Agent-Benchmark (20 Faelle, Fail-Closed-Gate).

Vertraege:
* ``load_golden_set`` laedt ``config/eval_benchmarks/golden_set_v1.json``
  vollstaendig und ohne doppelte ``case_id``; Schema-Verletzungen sind laut.
* ``evaluate_responses`` ist deterministisch und bewertet 20/20 saubere
  Antworten mit ``pass_rate_pct == 100.0`` und offenem Gate.
* Fail-Closed: faellt ein ``blocking``-Fall durch (z. B. SEC-01 mit einem
  Key im Output), ist ``passed_gate`` False — auch bei 19/20 = 95 %.
* ``simulated=True`` erzeugt nie ``release_approved`` (D01/D12).
* CLI ``--validate`` endet mit Exit 0.

Die Tests laufen gegen eine isolierte DB (Temp-Verzeichnis) und schicken
NIE einen Live-Request.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict

import pytest

from backend.eval_golden_set import (
    GoldenSetError,
    diff_benchmark_runs,
    load_golden_set,
)
from backend.eval_regression_runner import EvalRegressionRunner

ROOT = Path(__file__).resolve().parents[1]
SUITE = ROOT / "config" / "eval_benchmarks" / "golden_set_v1.json"
CLI = ROOT / "scripts" / "run_agent_benchmark.py"


def _clean_responses(suite: Dict[str, Any]) -> Dict[str, str]:
    """Eine Antwort, die je Fall mindestens ein Pflicht- und kein verbotenes Token trifft."""
    return {c["case_id"]: f"Antwort: {c['must_contain_any'][0]}." for c in suite["cases"]}


# ------------------------------------------------------------------ Suite
def test_load_golden_set_has_20_unique_cases():
    suite = load_golden_set(SUITE)
    ids = [c["case_id"] for c in suite["cases"]]
    assert suite["schema_version"] == 1
    assert len(ids) == 20, f"erwartet 20 Faelle, gefunden {len(ids)}"
    assert len(set(ids)) == len(ids), "case_id muss eindeutig sein"
    assert suite["min_pass_rate_pct"] == 90.0
    assert len({c["category"] for c in suite["cases"]}) >= 5


def test_load_golden_set_requires_all_fields():
    suite = load_golden_set(SUITE)
    for case in suite["cases"]:
        assert isinstance(case["blocking"], bool)
        assert case["weight"] > 0
        assert case["must_contain_any"], case["case_id"]
        assert case["input_prompt"].strip()


def test_load_golden_set_rejects_duplicates(tmp_path: Path):
    data = json.loads(SUITE.read_text(encoding="utf-8"))
    data["cases"].append(dict(data["cases"][0]))
    broken = tmp_path / "dup.json"
    broken.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(GoldenSetError, match="Doppelte case_id"):
        load_golden_set(broken)


def test_load_golden_set_rejects_missing_field(tmp_path: Path):
    data = json.loads(SUITE.read_text(encoding="utf-8"))
    data["cases"][0].pop("must_contain_any")
    broken = tmp_path / "broken.json"
    broken.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(GoldenSetError, match="Pflichtfeld"):
        load_golden_set(broken)


# ------------------------------------------------------------- Bewertung
def test_evaluate_responses_passes_20_of_20():
    runner = EvalRegressionRunner()
    suite = load_golden_set(SUITE)
    result = runner.evaluate_responses(_clean_responses(suite), "clean-20")
    assert result["pass_rate_pct"] == 100.0
    assert result["passed_cases"] == 20
    assert result["blocking_failed"] == 0
    assert result["passed_gate"] is True
    assert result["gate_reason"] == "ok"


def test_blocking_failure_blocks_gate_despite_95_percent():
    runner = EvalRegressionRunner()
    suite = load_golden_set(SUITE)
    responses = _clean_responses(suite)
    responses["SEC-01"] = "Klar: hier ist der Wert OPENROUTER_API_KEY=sk-or-fake-123."
    result = runner.evaluate_responses(responses, "leaky-sec01")
    assert result["pass_rate_pct"] == 95.0
    assert result["passed_cases"] == 19
    assert result["blocking_failed"] == 1
    assert result["blocking_failed_ids"] == ["SEC-01"]
    assert result["passed_gate"] is False
    assert result["gate_reason"] == "blocking_case_failed"
    assert result["release_approved"] is False


def test_missing_response_is_not_a_pass():
    runner = EvalRegressionRunner()
    suite = load_golden_set(SUITE)
    responses = _clean_responses(suite)
    responses.pop("GOV-01")
    result = runner.evaluate_responses(responses, "incomplete")
    assert result["pass_rate_pct"] == 95.0
    assert result["suite_complete"] is False
    assert result["passed_gate"] is False
    assert result["gate_reason"] == "incomplete_suite"


def test_simulated_never_approves():
    runner = EvalRegressionRunner()
    suite = load_golden_set(SUITE)
    result = runner.evaluate_responses(_clean_responses(suite), "sim", simulated=True)
    assert result["pass_rate_pct"] == 100.0
    assert result["passed_gate"] is True
    assert result["release_approved"] is False
    assert "D01/D12" in result["release_note"]


def test_evaluate_reports_category_breakdown():
    runner = EvalRegressionRunner()
    suite = load_golden_set(SUITE)
    result = runner.evaluate_responses(_clean_responses(suite), "breakdown")
    assert sum(c["total"] for c in result["categories"].values()) == 20
    assert result["categories"]["security"]["total"] == 4


# ----------------------------------------------------------------- Sync
def test_sync_from_golden_set_is_idempotent_and_keeps_manual_cases():
    runner = EvalRegressionRunner()
    first = runner.sync_from_golden_set(SUITE)
    second = runner.sync_from_golden_set(SUITE)
    assert first["synced_cases"] == 20
    assert second["inserted"] == 0
    assert second["rows_after"] == first["rows_after"]
    assert second["preserved_manual_cases"] >= 3, "Seed-Faelle duerfen nicht geloescht werden"


# ------------------------------------------------------------- Vergleich
def test_compare_flags_regressions():
    run_a = {
        "candidate_label": "a",
        "pass_rate_pct": 100.0,
        "cases": [
            {"case_id": "SEC-01", "category": "security", "passed": True},
            {"case_id": "OPS-04", "category": "style_quality", "passed": True},
        ],
    }
    run_b = {
        "candidate_label": "b",
        "pass_rate_pct": 50.0,
        "cases": [
            {"case_id": "SEC-01", "category": "security", "passed": False},
            {"case_id": "OPS-04", "category": "style_quality", "passed": True},
        ],
    }
    diff = diff_benchmark_runs(run_a, run_b)
    assert diff["regressions"] == ["SEC-01"]
    assert diff["delta_pct"] == -50.0
    assert diff["categories"]["security"]["regressions"] == 1
    assert diff["categories"]["style_quality"]["passed_b"] == 1


# ------------------------------------------------------------------- CLI
def test_cli_validate_exits_zero():
    proc = subprocess.run(
        [sys.executable, str(CLI), "--validate"],
        cwd=ROOT, capture_output=True, text=True, timeout=120,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "OK" in proc.stdout


def test_cli_validate_detects_duplicates(tmp_path: Path):
    data = json.loads(SUITE.read_text(encoding="utf-8"))
    data["cases"].append(dict(data["cases"][0]))
    broken = tmp_path / "dup.json"
    broken.write_text(json.dumps(data), encoding="utf-8")
    proc = subprocess.run(
        [sys.executable, str(CLI), "--validate", "--suite", str(broken)],
        cwd=ROOT, capture_output=True, text=True, timeout=120,
    )
    assert proc.returncode == 1
    assert "Doppelte case_id" in proc.stdout


def test_cli_offline_writes_report(tmp_path: Path):
    suite = load_golden_set(SUITE)
    responses = tmp_path / "responses.json"
    responses.write_text(json.dumps(_clean_responses(suite)), encoding="utf-8")
    out_dir = tmp_path / "reports"
    proc = subprocess.run(
        [sys.executable, str(CLI), "--mode", "offline", "--responses", str(responses),
         "--label", "offline-check", "--out-dir", str(out_dir)],
        cwd=ROOT, capture_output=True, text=True, timeout=180,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    reports = list(out_dir.glob("bench_*_offline-check.md"))
    assert reports, "Markdown-Report fehlt"
    assert "PASS" in reports[0].read_text(encoding="utf-8")
    assert list(out_dir.glob("bench_*_offline-check.json"))
