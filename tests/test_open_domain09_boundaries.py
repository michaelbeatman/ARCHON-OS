"""D09/W09 Negativtests: erzwingbare Architektur-Budgets statt Schein-Refactoring.

Rot zuerst (fehlendes Gate/Schema), gruen erst nach Patch. Keine conftest-Abhaengigkeit,
kein pytest-asyncio, keine tabu Dateien.
"""
from __future__ import annotations

import importlib.util
import json
import re
from pathlib import Path
from typing import get_type_hints

import pytest
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[1]
CHECKER_PATH = ROOT / "scripts" / "check_arch_boundaries.py"
BUDGET_PATH = ROOT / "config" / "architecture_budget.json"
CI_PATH = ROOT / ".github" / "workflows" / "ci.yml"
DOC_PATH = ROOT / "docs" / "system" / "ARCHITECTURE_BUDGET_2026.md"


def load_checker():
    spec = importlib.util.spec_from_file_location("d09_check_arch_boundaries", CHECKER_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def load_budget():
    return json.loads(BUDGET_PATH.read_text(encoding="utf-8"))


# --- 69: hartes, rot werdendes Groessen-/Wachstumsbudget -------------------------


def test_budget_config_is_dated_and_machine_readable():
    budget = load_budget()
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", budget["baseline_date"])
    # Zweite Final-High-Fix-Welle (D01/D15/D16): Quellbeleg ist der vorherige
    # Wellen-HEAD (git rev-parse HEAD^ nach dem Re-Anchor-Commit). Die Ratchets
    # sind nur dort minimal nachgezogen, wo die Fixes LOC hinzugefuegt haben.
    assert budget["baseline_date"] >= "2026-11-29"
    assert budget["head"].startswith("83c7ce451cc87a5807fc13f38e03e16ca9a99bda")
    assert {
        "max_loc_per_module",
        "max_methods_per_class",
        "max_router_imports_in_main",
    } <= set(budget["limits"])
    assert {"loc", "methods", "router_imports_main", "passthrough"} <= set(budget["allowlists"])


def test_new_loc_violation_is_red_baseline_is_allowed():
    checker = load_checker()
    budget = load_budget()
    cap = budget["limits"]["max_loc_per_module"]
    legacy, legacy_size = next(iter(budget["allowlists"]["loc"].items()))
    violations = checker.evaluate_loc(
        {"archon/routers/brand_new.py": cap + 1, legacy: legacy_size}, budget
    )
    assert any("brand_new.py" in v for v in violations)
    assert not any(legacy in v for v in violations)


def test_baseline_growth_is_red():
    checker = load_checker()
    budget = load_budget()
    legacy, legacy_size = next(iter(budget["allowlists"]["loc"].items()))
    violations = checker.evaluate_loc({legacy: legacy_size + 1}, budget)
    assert any(legacy in v and "growth" in v for v in violations)


def test_new_method_explosion_is_red():
    checker = load_checker()
    budget = load_budget()
    cap = budget["limits"]["max_methods_per_class"]
    legacy, legacy_count = next(iter(budget["allowlists"]["methods"].items()))
    violations = checker.evaluate_methods(
        {"archon/services/new.py:NewService": cap + 1, legacy: legacy_count}, budget
    )
    assert any("new.py:NewService" in v for v in violations)
    assert not any(legacy in v for v in violations)


def test_real_repository_has_no_new_boundary_violation():
    checker = load_checker()
    budget = load_budget()
    scan = checker.scan_repository(ROOT)
    violations = checker.evaluate_all(scan, budget)
    assert violations == [], "\n".join(violations)


def test_migration_plan_documents_phases_and_targets():
    doc = DOC_PATH.read_text(encoding="utf-8")
    assert "4bed7a06" in doc
    for marker in ("Phase 1", "Phase 2", "Phase 3", "400", "TYPE_IGNORE", "Zyklus"):
        assert marker in doc, marker


# --- 70: echte Pydantic-v2-Schemas an den eigenen Endpunkten ---------------------


def test_owned_endpoints_use_real_strict_schemas():
    module = importlib.import_module("archon.routers.autonomy_settings")
    expected = {
        "api_save_model_routing": "ModelRoutingSaveRequest",
        "api_semantic_cache_lookup": "SemanticLookupRequest",
    }
    for function_name, class_name in expected.items():
        function = getattr(module, function_name)
        annotation = get_type_hints(function)["payload"]
        assert getattr(annotation, "__name__", None) == class_name
        assert annotation.model_config.get("extra") == "ignore"
        assert annotation.model_fields


def test_strict_schemas_require_fields_and_ignore_unknown():
    module = importlib.import_module("archon.routers.autonomy_settings")
    with pytest.raises(ValidationError):
        module.SemanticLookupRequest()
    with pytest.raises(ValidationError):
        module.ModelRoutingSaveRequest()
    lookup = module.SemanticLookupRequest(prompt="PNG-Rendering", extra_field="ignored")
    assert lookup.prompt == "PNG-Rendering"
    assert "extra_field" not in lookup.model_dump()
    routing = module.ModelRoutingSaveRequest(
        routes=[{"task": "code", "model": "local"}], extra_field="ignored"
    )
    assert routing.routes[0].task == "code"
    assert "extra_field" not in routing.model_dump()


def test_passthrough_body_remains_compatible_for_existing_consumers():
    module = importlib.import_module("archon.routers._validated_body")
    body = module.PassthroughBody(any_key={"nested": 1}, another="raw")
    assert module.as_payload(body) == {"any_key": {"nested": 1}, "another": "raw"}
    assert module.as_payload({"still": "dict"}) == {"still": "dict"}


def test_new_passthrough_handler_is_red():
    checker = load_checker()
    budget = load_budget()
    baseline = set(budget["allowlists"]["passthrough"]["sites"])
    existing = next(iter(baseline))
    violations = checker.evaluate_passthrough({existing, "archon/routers/neu.py:17"}, budget)
    assert any("neu.py:17" in v for v in violations)
    assert not any(existing in v for v in violations)


# --- 71: MyPy-Full-Run + datiertes Ignore-Ratchet --------------------------------


def test_new_type_ignore_is_red_baseline_is_allowed():
    checker = load_checker()
    budget = load_budget()
    counts = dict(budget["allowlists"]["type_ignores"])
    path, count = next(iter(counts.items()))
    counts["archon/routers/neu.py"] = 1
    violations = checker.evaluate_type_ignores(counts, budget)
    assert any("neu.py" in v for v in violations)
    assert not any(path in v for v in violations)


def test_new_mypy_error_is_red_baseline_is_allowed():
    checker = load_checker()
    budget = load_budget()
    key, meta = next(iter(budget["allowlists"]["mypy_errors"].items()))
    file_part, code, message = key.split("|", 2)
    text = (
        f"{file_part}:{meta['line']}: error: {message}  [{code}]\n"
        "archon/routers/neu.py:42: error: Name \"x\" is not defined  [name-defined]\n"
        "Found 2 errors in 2 files (checked 490 source files)\n"
    )
    violations = checker.evaluate_mypy_output(text, budget)
    assert any("neu.py" in v for v in violations)
    assert not any(file_part in v for v in violations)


def test_mypy_output_without_summary_is_red():
    checker = load_checker()
    violations = checker.evaluate_mypy_output("", load_budget())
    assert any("summary" in v for v in violations)


def test_ci_has_hard_full_mypy_and_boundary_gate():
    text = CI_PATH.read_text(encoding="utf-8")
    assert "scripts/check_arch_boundaries.py" in text
    assert "Full-Run" in text
    assert "--config-file mypy.ini" in text


# --- 73: zusaetzliche Importzyklen sind rot, Baseline ist datiert -----------------


def test_new_import_cycle_is_red_baseline_pair_is_allowed():
    checker = load_checker()
    budget = load_budget()
    baseline = {
        tuple(entry.split(" -> ")) for entry in budget["allowlists"]["cycles"]["pairs"]
    }
    first = next(iter(baseline))
    violations = checker.evaluate_cycles({first, ("archon.services.new", "backend.new")}, budget)
    assert any("archon.services.new" in v for v in violations)
    assert not any(" -> ".join(first) in v for v in violations)


def test_module_level_cycle_is_always_red():
    checker = load_checker()
    budget = load_budget()
    pair = next(iter(budget["allowlists"]["cycles"]["pairs"])).split(" -> ")
    violations = checker.evaluate_cycles({tuple(pair)}, budget, module_level={(tuple(pair))})
    assert any("module-level" in v for v in violations)
