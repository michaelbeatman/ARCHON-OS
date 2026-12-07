"""M11 [D09-Handoff]: Strict-Bodies verdrahtet und Ratchet nachgezaehlt."""
from __future__ import annotations

import importlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


def _gate_report() -> dict:
    import sys

    out = subprocess.run(
        [
            sys.executable,
            "scripts/check_arch_boundaries.py",
            "--root",
            ".",
            "--budget",
            "config/architecture_budget.json",
            "--report",
        ],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        timeout=180,
    )
    assert out.returncode == 0, out.stderr[-1000:]
    return json.loads(out.stdout)


def _body_annotation(module_name: str, path: str):
    mod = importlib.import_module(module_name)
    route = next(
        r
        for r in mod.router.routes
        if getattr(r, "path", "") == path and "POST" in getattr(r, "methods", set())
    )
    params = getattr(route.dependant, "body_params", [])
    assert params, path
    return params[0].field_info.annotation


def test_m11_settings_endpoint_uses_strict_settings_body():
    from archon.routers._validated_body import StrictSettingsBody

    ann = _body_annotation("archon.routers.core_settings", "/api/settings")
    assert isinstance(ann, type) and issubclass(ann, StrictSettingsBody), ann
    assert ann.model_config.get("extra") == "forbid"


def test_m11_mcp_execute_uses_strict_body():
    from archon.routers._validated_body import StrictMcpExecuteBody

    ann = _body_annotation(
        "archon.routers.skills", "/api/v1/skills/mcp/execute"
    )
    assert isinstance(ann, type) and issubclass(ann, StrictMcpExecuteBody), ann
    assert ann.model_config.get("extra") == "forbid"


def test_m11_passthrough_ratchet_was_recounted_not_loosened():
    report = _gate_report()
    budget = json.loads(_src("config/architecture_budget.json"))
    sites = report["passthrough"]
    rule = budget["allowlists"]["passthrough"]
    assert len(sites) == 31, f"expected 31 real handlers (2 text-edit endpoints added in v0.6.8.3), got {len(sites)}"
    assert rule["count"] == len(sites), (rule["count"], len(sites))
    assert sorted(rule["sites"]) == sorted(sites), "ratchet sites are not the measured sites"
    for rel in ("archon/routers/core_settings.py", "archon/routers/skills.py"):
        for site in sites:
            if not site.startswith(rel + ":"):
                continue
            line_no = int(site.rsplit(":", 1)[1])
            line = _src(rel).splitlines()[line_no - 1]
            assert "api_save_settings" not in line and "api_skills_mcp_execute" not in line, site
    limits = budget["limits"]
    assert limits["max_loc_per_module"] == 400
    assert limits["max_methods_per_class"] == 30
    assert limits["target_passthrough_handlers"] == 0
