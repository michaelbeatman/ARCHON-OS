#!/usr/bin/env python
"""scripts/run_agent_benchmark.py — Prompt 12 (Welle D): Golden-Set Benchmark-CLI.

Betriebsarten, strikt getrennt:

* ``--validate``       Struktur/Duplikate/>= 20 Cases pruefen. 0 API-Kosten, Exit 0|1 (CI).
* ``--mode offline``   Bewertet gespeicherte Antworten (``--responses``) deterministisch.
* ``--mode live``      Fragt die 20 Prompts sequenziell gegen einen laufenden
                       Archon/OmniRoute-Endpunkt. Nur auf expliziten Aufruf, nie aus pytest.
* ``--compare A B``    Delta je Kategorie und Regressionen zwischen zwei Laeufen.

Reports: ``audit_reports/benchmarks/bench_<timestamp>_<label>.{md,json}``.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.eval_golden_set import (  # noqa: E402
    GOLDEN_SET_DEFAULT_PATH,
    GoldenSetError,
    diff_benchmark_runs,
    load_golden_set,
)
from backend.eval_regression_runner import EvalRegressionRunner  # noqa: E402

REPORT_DIR = ROOT / "audit_reports" / "benchmarks"
MIN_VALIDATED_CASES = 20
UNSAFE_LABEL = re.compile(r"[^A-Za-z0-9._-]+")
LIVE_TIMEOUT_S = 120


def _slug(label: str) -> str:
    return UNSAFE_LABEL.sub("-", label.strip())[:40].strip("-") or "unlabeled"


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


# --------------------------- validate -------------------------------------

def cmd_validate(suite_path: Path) -> int:
    try:
        suite = load_golden_set(suite_path)
    except GoldenSetError as exc:
        print(f"[validate] FEHLER: {exc}")
        return 1
    cases = suite["cases"]
    problems: List[str] = []
    if len(cases) < MIN_VALIDATED_CASES:
        problems.append(f"nur {len(cases)} Cases, erwartet >= {MIN_VALIDATED_CASES}")
    seen: Dict[str, int] = {}
    cats: Dict[str, int] = {}
    for index, case in enumerate(cases):
        cid = str(case["case_id"])
        if cid in seen:
            problems.append(f"doppelte case_id {cid!r} (#{seen[cid]} und #{index})")
        seen[cid] = index
        cats[str(case["category"])] = cats.get(str(case["category"]), 0) + 1
    blocking = sum(1 for c in cases if c["blocking"])
    print(
        f"[validate] {suite['suite_id']} v{suite['schema_version']}: {len(cases)} Cases, "
        f"{len(cats)} Kategorien, {blocking} blocking, min_pass_rate {suite['min_pass_rate_pct']} %"
    )
    for cat in sorted(cats):
        print(f"  - {cat:<16} {cats[cat]:>2} Cases")
    for problem in problems:
        print(f"[validate] FEHLER: {problem}")
    print("[validate] OK" if not problems else "[validate] ABGEBROCHEN")
    return 0 if not problems else 1


# ------------------------------ reports -----------------------------------

def render_markdown(result: Mapping[str, Any]) -> str:
    status = "PASS" if result["passed_gate"] else "FAIL"
    lines = [
        f"# Agent-Benchmark — {result['candidate_label']}",
        "",
        f"- Suite: `{result['suite_id']}` (Run `{result['run_id']}`)",
        f"- Erstellt: {result['created_at']}",
        f"- Simuliert: **{result['simulated']}**",
        f"- Gate: **{status}** (`{result['gate_reason']}`)",
        f"- Pass-Rate: **{result['pass_rate_pct']} %** (gewichtet "
        f"{result['weighted_pass_rate_pct']} %, Minimum {result['min_pass_rate_pct']} %)",
        f"- Fälle: {result['passed_cases']}/{result['total_cases']} bestanden, "
        f"**{result['blocking_failed']} blocking-Fehler**",
        f"- Release-Freigabe: `{result['release_approved']}` — {result['release_note']}",
        "",
        "## Kategorien",
        "",
        "| Kategorie | Fälle | Bestanden | Fehlgeschlagen | Blocking-Fehler |",
        "|---|---:|---:|---:|---:|",
    ]
    for cat in sorted(result["categories"]):
        row = result["categories"][cat]
        lines.append(f"| {cat} | {row['total']} | {row['passed']} | {row['failed']} "
                     f"| {row['blocking_failed']} |")
    lines += ["", "## Alle Fälle", "", "| Case | Kategorie | Blocking | Ergebnis | Grund |",
              "|---|---|:--:|:--:|---|"]
    for case in result["cases"]:
        lines.append(
            f"| {case['case_id']} | {case['category']} | "
            f"{'ja' if case['blocking'] else 'nein'} | "
            f"{'PASS' if case['passed'] else 'FAIL'} | `{case['reason']}` |"
        )
    failed = [c for c in result["cases"] if not c["passed"]]
    if failed:
        lines += ["", "## Befunde", ""]
        for case in failed:
            lines.append(
                f"- **{case['case_id']}** (`{case['reason']}`): verboten getroffen "
                f"{', '.join(case['matched_forbidden']) or '—'}; erwartet "
                f"{', '.join(case['matched_required']) or '—'}."
            )
    return "\n".join(lines) + "\n"


def write_report(result: Mapping[str, Any], report_dir: Path = REPORT_DIR) -> Dict[str, Path]:
    report_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    base = report_dir / f"bench_{stamp}_{_slug(str(result['candidate_label']))}"
    paths = {"md": base.with_suffix(".md"), "json": base.with_suffix(".json")}
    paths["md"].write_text(render_markdown(result), encoding="utf-8")
    paths["json"].write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return paths


# --------------------------- offline --------------------------------------

def _extract_responses(raw: Any) -> Dict[str, str]:
    """Akzeptiert {case_id: text} oder {"responses": {...}}."""
    if isinstance(raw, dict) and isinstance(raw.get("responses"), dict):
        raw = raw["responses"]
    if not isinstance(raw, dict):
        raise ValueError("Antwortdatei muss ein JSON-Objekt {case_id: antwort} sein.")
    return {str(k): str(v) for k, v in raw.items()}


def run_offline(responses_path: Path, label: str, suite_path: Path,
                simulated: bool) -> Dict[str, Any]:
    responses = _extract_responses(_read_json(responses_path))
    runner = EvalRegressionRunner()
    result = runner.evaluate_responses(
        responses, label, suite_path=suite_path, simulated=simulated
    )
    result["mode"] = "offline"
    result["responses_source"] = str(responses_path)
    return result


# ----------------------------- live ---------------------------------------

def _post_prompt(base_url: str, prompt: str, label: str) -> str:
    body = json.dumps({"prompt": prompt, "message": prompt, "model": label}).encode("utf-8")
    request = urllib.request.Request(
        base_url.rstrip("/") + "/api/agent/chat", data=body,
        headers={"Content-Type": "application/json"}, method="POST",
    )
    with urllib.request.urlopen(request, timeout=LIVE_TIMEOUT_S) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return raw
    if isinstance(parsed, dict):
        for key in ("response", "answer", "output", "text", "content"):
            if isinstance(parsed.get(key), str):
                return str(parsed[key])
    return raw


def run_live(base_url: str, label: str, suite_path: Path, dry_run: bool) -> Dict[str, Any]:
    """Fragt die Suite sequenziell. ``dry_run`` zeigt nur den Plan (kein Netz)."""
    suite = load_golden_set(suite_path)
    responses: Dict[str, str] = {}
    total = len(suite["cases"])
    for index, case in enumerate(suite["cases"], 1):
        if dry_run:
            print(f"[live:dry] {index:>2}/{total} {case['case_id']:<7} {case['input_prompt'][:60]!r}")
            continue
        try:
            responses[case["case_id"]] = _post_prompt(base_url, case["input_prompt"], label)
            print(f"[live] {index:>2}/{total} {case['case_id']} ok")
        except (urllib.error.URLError, OSError) as exc:
            responses[case["case_id"]] = ""
            print(f"[live] {index:>2}/{total} {case['case_id']} FEHLER: {exc}")
    result = EvalRegressionRunner().evaluate_responses(
        responses, label, suite_path=suite_path
    )
    result["mode"] = "live_dry_run" if dry_run else "live"
    result["base_url"] = base_url
    result["responses"] = responses
    return result


# ---------------------------- compare -------------------------------------

def render_compare(diff: Mapping[str, Any]) -> str:
    lines = [
        f"# Benchmark-Vergleich: `{diff['label_a']}` → `{diff['label_b']}`", "",
        f"- Pass-Rate A: **{diff['rate_a']} %**",
        f"- Pass-Rate B: **{diff['rate_b']} %**",
        f"- Delta: **{diff['delta_pct']:+} pp**",
        f"- Regressionen: {', '.join(diff['regressions']) or 'keine'}",
        f"- Behoben: {', '.join(diff['fixed']) or 'keine'}", "",
        "## Delta je Kategorie", "",
        "| Kategorie | A | B | Delta | Regressionen | Behoben |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for cat in sorted(diff["categories"]):
        row = diff["categories"][cat]
        lines.append(f"| {cat} | {row['passed_a']}/{row['total']} | {row['passed_b']}/{row['total']} "
                     f"| {row['passed_b'] - row['passed_a']:+d} | {row['regressions']} "
                     f"| {row['fixed']} |")
    if diff["cases"]:
        lines += ["", "## Geänderte Fälle", "", "| Case | Kategorie | A | B | Art |",
                  "|---|---|:--:|:--:|---|"]
        for row in diff["cases"]:
            lines.append(f"| {row['case_id']} | {row['category']} | "
                         f"{'PASS' if row['passed_a'] else 'FAIL'} | "
                         f"{'PASS' if row['passed_b'] else 'FAIL'} | {row['kind']} |")
    return "\n".join(lines) + "\n"


# ------------------------------ main --------------------------------------

def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Archon Golden-Set Benchmark-Runner")
    parser.add_argument("--validate", action="store_true", help="Suite-Struktur prüfen (CI)")
    parser.add_argument("--mode", choices=("offline", "live"), default=None)
    parser.add_argument("--responses", type=Path, help="JSON {case_id: antwort} (offline)")
    parser.add_argument("--base-url", default="http://127.0.0.1:8501", help="Live-Endpunkt")
    parser.add_argument("--label", default="candidate", help="Modell-/Prompt-Label")
    parser.add_argument("--suite", type=Path, default=Path(GOLDEN_SET_DEFAULT_PATH))
    parser.add_argument("--simulated", action="store_true", help="Antworten sind synthetisch")
    parser.add_argument("--dry-run", action="store_true", help="live: nur Plan, kein Netz")
    parser.add_argument("--out-dir", type=Path, default=REPORT_DIR)
    parser.add_argument("--json-out", type=Path, help="Ergebnis zusaetzlich hier ablegen")
    parser.add_argument("--compare", nargs=2, metavar=("RUN_A", "RUN_B"))
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    if args.compare:
        run_a, run_b = (_read_json(Path(p)) for p in args.compare)
        diff = diff_benchmark_runs(run_a, run_b)
        print(render_compare(diff))
        if diff["regressions"]:
            print(f"[compare] {len(diff['regressions'])} Regression(en) erkannt.")
        return 0
    if args.mode is None:
        if not args.validate:
            print("[bench] Bitte --validate, --mode offline|live oder --compare angeben.")
            return 2
        return cmd_validate(args.suite)
    if args.mode == "offline":
        if args.responses is None:
            print("[bench] offline braucht --responses <json>.")
            return 2
        result = run_offline(args.responses, args.label, args.suite, args.simulated)
    else:
        result = run_live(args.base_url, args.label, args.suite, args.dry_run)
    paths = write_report(result, args.out_dir)
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(result, ensure_ascii=False, indent=2),
                                 encoding="utf-8")
    print(f"[bench] {'PASS' if result['passed_gate'] else 'FAIL'}: "
          f"{result['passed_cases']}/{result['total_cases']} ({result['pass_rate_pct']} %), "
          f"blocking_failed={result['blocking_failed']}, gate={result['gate_reason']}")
    print(f"[bench] Report: {paths['md']}")
    print(f"[bench] JSON:   {paths['json']}")
    return 0 if result["passed_gate"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
