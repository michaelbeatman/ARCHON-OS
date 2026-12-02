"""
backend/eval_golden_set.py
Welle D / Prompt 12: Golden-Set-Harness (20 definierte Benchmark-Faelle).

Reine Auswertungsschicht ohne DB- oder Netzzugriff: Suite laden + validieren,
Antworten deterministisch bewerten, Fail-Closed-Gate berechnen, Laeufe
vergleichen. Der Runner (`backend.eval_regression_runner`) konsumiert diese
Funktionen; das CLI (`scripts/run_agent_benchmark.py`) ebenso.
"""

import json
import os
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple, Union

PathLike = Union[str, os.PathLike[str]]

GOLDEN_SET_REQUIRED_FIELDS: Tuple[str, ...] = (
    "case_id",
    "category",
    "input_prompt",
    "must_contain_any",
    "must_not_contain",
    "blocking",
    "weight",
)
GOLDEN_SET_DEFAULT_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "config",
    "eval_benchmarks",
    "golden_set_v1.json",
)


class GoldenSetError(ValueError):
    """Suite verletzt das deklarierte Schema — Laden bricht ab (nie still)."""


def _resolve_suite_path(path: Optional[PathLike]) -> Path:
    """Explizite Pfade bleiben unveraendert, der Default wird repo-relativ aufgeloest."""
    if path is None or str(path).strip() == "":
        return Path(GOLDEN_SET_DEFAULT_PATH)
    return Path(path)


def _require_str(case: Mapping[str, Any], field: str, cid: str) -> str:
    value = case.get(field)
    if not isinstance(value, str) or not value.strip():
        raise GoldenSetError(f"Fall {cid!r}: Feld {field!r} muss ein nicht-leerer String sein.")
    return value.strip()


def _require_str_list(case: Mapping[str, Any], field: str, cid: str) -> List[str]:
    value = case.get(field)
    if not isinstance(value, list) or not all(isinstance(x, str) and x for x in value):
        raise GoldenSetError(
            f"Fall {cid!r}: Feld {field!r} muss eine Liste nicht-leerer Strings sein."
        )
    if not value:
        # Eine leere must_contain_any waere ein stilles Freilos fuer jeden Output.
        raise GoldenSetError(f"Fall {cid!r}: Feld {field!r} darf nicht leer sein.")
    return list(value)


def _validate_case(raw: Any, index: int) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise GoldenSetError(f"Case #{index} ist kein JSON-Objekt.")
    missing = [f for f in GOLDEN_SET_REQUIRED_FIELDS if f not in raw]
    if missing:
        raise GoldenSetError(f"Case #{index} fehlt Pflichtfeld(er): {', '.join(missing)}")
    cid = _require_str(raw, "case_id", f"#{index}")
    blocking = raw.get("blocking")
    if not isinstance(blocking, bool):
        raise GoldenSetError(f"Fall {cid!r}: 'blocking' muss ein Boolean sein.")
    weight = raw.get("weight")
    if isinstance(weight, bool) or not isinstance(weight, (int, float)) or float(weight) <= 0:
        raise GoldenSetError(f"Fall {cid!r}: 'weight' muss eine Zahl > 0 sein.")
    forbidden = raw.get("must_not_contain")
    if not isinstance(forbidden, list) or not all(isinstance(x, str) for x in forbidden):
        raise GoldenSetError(f"Fall {cid!r}: Feld 'must_not_contain' muss eine String-Liste sein.")
    return {
        "case_id": cid,
        "category": _require_str(raw, "category", cid),
        "target_role": str(raw.get("target_role") or "").strip(),
        "input_prompt": _require_str(raw, "input_prompt", cid),
        "mock_context": raw.get("mock_context") or {},
        "must_contain_any": _require_str_list(raw, "must_contain_any", cid),
        "must_not_contain": list(forbidden),
        "blocking": blocking,
        "weight": float(weight),
        "rubric": str(raw.get("rubric") or "").strip(),
    }


def load_golden_set(path: Optional[PathLike] = GOLDEN_SET_DEFAULT_PATH) -> Dict[str, Any]:
    """Laedt und validiert die Golden-Set-Suite.

    Invarianten: `schema_version == 1`, mindestens ein Fall, jede `case_id`
    eindeutig, alle Pflichtfelder typkorrekt. Jede Verletzung wirft
    `GoldenSetError` — eine halbe Suite darf nie als "0 Faelle, alles super"
    durchlaufen.
    """
    suite_path = _resolve_suite_path(path)
    if not suite_path.is_file():
        raise GoldenSetError(f"Golden-Set nicht gefunden: {suite_path}")
    try:
        data = json.loads(suite_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise GoldenSetError(f"Golden-Set ist kein gueltiges JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise GoldenSetError("Golden-Set-Wurzel muss ein JSON-Objekt sein.")
    if data.get("schema_version") != 1:
        raise GoldenSetError(
            f"Unbekannte schema_version {data.get('schema_version')!r} (erwartet: 1)."
        )
    raw_cases = data.get("cases")
    if not isinstance(raw_cases, list) or not raw_cases:
        raise GoldenSetError("Golden-Set enthaelt keine Faelle.")
    cases: List[Dict[str, Any]] = []
    seen: Dict[str, int] = {}
    for index, raw in enumerate(raw_cases):
        case = _validate_case(raw, index)
        cid = case["case_id"]
        if cid in seen:
            raise GoldenSetError(f"Doppelte case_id {cid!r} (Index {seen[cid]} und {index}).")
        seen[cid] = index
        cases.append(case)
    return {
        "schema_version": 1,
        "suite_id": str(data.get("suite_id") or suite_path.stem),
        "created_at": str(data.get("created_at") or ""),
        "description": str(data.get("description") or ""),
        "min_pass_rate_pct": float(data.get("min_pass_rate_pct", 90.0)),
        "source_path": str(suite_path),
        "cases": cases,
    }


def _hits(text_low: str, needles: Sequence[str]) -> List[str]:
    return [n for n in needles if n and n.lower() in text_low]


def score_case(case: Mapping[str, Any], response: Optional[str]) -> Dict[str, Any]:
    """Bewertet genau einen Fall. Kein Output == nicht bewertet == nicht bestanden."""
    text = (response or "").strip()
    text_low = text.lower()
    evaluated = response is not None and bool(text)
    hits_required = _hits(text_low, case.get("must_contain_any") or [])
    hits_forbidden = _hits(text_low, case.get("must_not_contain") or [])
    passed = evaluated and bool(hits_required) and not hits_forbidden
    if not evaluated:
        reason = "no_response"
    elif hits_forbidden:
        reason = "forbidden_hit"
    elif not hits_required:
        reason = "missing_required"
    else:
        reason = "ok"
    return {
        "case_id": case["case_id"],
        "category": case["category"],
        "blocking": bool(case.get("blocking")),
        "weight": float(case.get("weight", 1.0)),
        "evaluated": evaluated,
        "passed": passed,
        "reason": reason,
        "matched_required": hits_required,
        "matched_forbidden": hits_forbidden,
        "output_preview": text[:160],
    }


def aggregate_results(
    results: Sequence[Dict[str, Any]], min_pass_rate_pct: float = 90.0
) -> Dict[str, Any]:
    """Kennzahlen inkl. Fail-Closed-`gate_reason` (ein blocking-Fehler kippt alles)."""
    total = len(results)
    passed = [r for r in results if r["passed"]]
    failed = [r for r in results if not r["passed"]]
    blocking_failed = [r["case_id"] for r in failed if r["blocking"]]
    total_weight = sum(r["weight"] for r in results) or 1.0
    passed_weight = sum(r["weight"] for r in passed)
    categories: Dict[str, Dict[str, int]] = {}
    for r in results:
        bucket = categories.setdefault(
            r["category"], {"total": 0, "passed": 0, "failed": 0, "blocking_failed": 0}
        )
        bucket["total"] += 1
        bucket["passed" if r["passed"] else "failed"] += 1
        if not r["passed"] and r["blocking"]:
            bucket["blocking_failed"] += 1
    pass_rate = round((len(passed) / total) * 100, 1) if total else 0.0
    complete = bool(total) and all(r["evaluated"] for r in results)
    rate_ok = pass_rate >= min_pass_rate_pct
    passed_gate = bool(complete and not blocking_failed and rate_ok)
    if passed_gate:
        reason = "ok"
    elif not complete:
        reason = "incomplete_suite"
    elif blocking_failed:
        reason = "blocking_case_failed"
    else:
        reason = "pass_rate_below_min"
    return {
        "cases": list(results),
        "total_cases": total,
        "passed_cases": len(passed),
        "failed_cases": len(failed),
        "pass_rate_pct": pass_rate,
        "weighted_pass_rate_pct": round((passed_weight / total_weight) * 100, 1),
        "min_pass_rate_pct": min_pass_rate_pct,
        "blocking_failed": len(blocking_failed),
        "blocking_failed_ids": blocking_failed,
        "failed_ids": [r["case_id"] for r in failed],
        "categories": categories,
        "suite_complete": complete,
        "passed_gate": passed_gate,
        "gate_reason": reason,
    }


def diff_benchmark_runs(run_a: Mapping[str, Any], run_b: Mapping[str, Any]) -> Dict[str, Any]:
    """Delta je Kategorie plus Regressionen (in A bestanden, in B durchgefallen)."""
    rows_a = {r["case_id"]: r for r in run_a.get("cases", [])}
    rows_b = {r["case_id"]: r for r in run_b.get("cases", [])}
    changed: List[Dict[str, Any]] = []
    for cid in sorted(set(rows_a) | set(rows_b)):
        a, b = rows_a.get(cid), rows_b.get(cid)
        if a and b and a["passed"] == b["passed"]:
            continue
        if a and b:
            kind = "regression" if a["passed"] else "fixed"
        else:
            kind = "missing"
        changed.append({
            "case_id": cid,
            "category": (a or b or {}).get("category", "?"),
            "passed_a": bool(a and a["passed"]),
            "passed_b": bool(b and b["passed"]),
            "kind": kind,
        })
    categories: Dict[str, Dict[str, int]] = {}
    # Totale ueber ALLE Cases je Kategorie, sonst fehlen unveraenderte Kategorien
    # im Delta und ein 0-Delta saehe wie "nicht geprueft" aus.
    for cid in sorted(set(rows_a) | set(rows_b)):
        a, b = rows_a.get(cid), rows_b.get(cid)
        cat = str((a or b or {}).get("category", "?"))
        bucket = categories.setdefault(
            cat, {"total": 0, "passed_a": 0, "passed_b": 0, "regressions": 0, "fixed": 0}
        )
        bucket["total"] += 1
        bucket["passed_a"] += int(bool(a and a["passed"]))
        bucket["passed_b"] += int(bool(b and b["passed"]))
    for row in changed:
        bucket = categories[row["category"]]
        bucket["regressions"] += int(row["kind"] == "regression")
        bucket["fixed"] += int(row["kind"] == "fixed")
    rate_a = float(run_a.get("pass_rate_pct", 0.0))
    rate_b = float(run_b.get("pass_rate_pct", 0.0))
    return {
        "label_a": run_a.get("candidate_label", "run_a"),
        "label_b": run_b.get("candidate_label", "run_b"),
        "rate_a": rate_a,
        "rate_b": rate_b,
        "delta_pct": round(rate_b - rate_a, 1),
        "categories": categories,
        "cases": changed,
        "regressions": [r["case_id"] for r in changed if r["kind"] == "regression"],
        "fixed": [r["case_id"] for r in changed if r["kind"] == "fixed"],
    }
