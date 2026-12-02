"""Final MED A1 (09-01): Router-Import-Menge in main.py ist hart eingefroren.

Ohne Marker zaehlte das Gate nur Zeilen: ein Austausch der Importzeile bei 356
blieb gruen. Der Marker friert die exakte genehmigte Menge ein.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _gate():
    spec = importlib.util.spec_from_file_location(
        "arch_boundaries_under_test", ROOT / "scripts" / "check_arch_boundaries.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _budget() -> dict:
    return json.loads((ROOT / "config" / "architecture_budget.json").read_text(encoding="utf-8"))


def test_frozen_import_set_is_green_and_value_untouched():
    gate = _gate()
    budget = _budget()
    scan = gate.scan_repository(str(ROOT))
    rule = budget["allowlists"]["router_imports_main"]
    assert rule["value"] <= 356, "der Ratchet darf nicht angehoben worden sein"
    assert rule["value"] == 313
    assert rule.get("marker", "").startswith("sha256:")
    assert gate.evaluate_router_imports(scan, budget) == []


def test_swapping_an_import_line_turns_red():
    gate = _gate()
    budget = _budget()
    scan = gate.scan_repository(str(ROOT))
    lines = list(scan["router_import_lines_main"])
    assert len(lines) == 313
    lines[min(305, len(lines) - 1)] = "from archon.routers.evil_router import router as _evil_router"
    scan["router_import_lines_main"] = lines
    errors = gate.evaluate_router_imports(scan, budget)
    assert errors, "Austausch einer Importzeile blieb gruen"


def test_appending_a_new_import_line_turns_red():
    gate = _gate()
    budget = _budget()
    scan = gate.scan_repository(str(ROOT))
    scan["router_import_lines_main"] = list(scan["router_import_lines_main"]) + [
        "from archon.routers.extra_router import router as _extra_router"
    ]
    errors = gate.evaluate_router_imports(scan, budget)
    assert errors, "357. Importzeile blieb gruen"
