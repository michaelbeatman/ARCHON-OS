"""M10 documentation-drift and handoff characterisation tests."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


def _report() -> dict:
    out = subprocess.run(
        ["python", "scripts/check_arch_boundaries.py", "--root", ".",
         "--budget", "config/architecture_budget.json", "--report"],
        cwd=str(ROOT), capture_output=True, text=True, timeout=120,
    )
    assert out.returncode == 0, out.stderr[-1000:]
    return json.loads(out.stdout)


def test_f17_mypy_guide_matches_config():
    src = _src("docs/system/MYPY_TYPE_GATE_GUIDE.md")
    cfg = _src("mypy.ini")
    version = cfg.split("python_version =", 1)[1].splitlines()[0].strip()
    assert version == "3.13"
    assert f"`python_version` | `{version}`" in src, "guide still documents another interpreter"
    assert "3 Reste" not in src and "research_engine_v2.py" not in src
    assert "0 Pauschal-Pragmas" in src


def test_f18_static_guide_matches_hard_gate():
    src = _src("docs/system/STATIC_ANALYSIS_TOOLCHAIN_GUIDE.md")
    cfg = _src(".importlinter")
    ci = _src(".github/workflows/ci.yml")
    assert "Kein CI-Gate" not in src.split("| **import-linter** |")[1].split("\n")[0]
    assert "root_packages = archon, backend" in src
    assert "0 Ausnahmen" in src
    assert "lint-imports --no-logo .importlinter" in ci
    assert "root_packages" in cfg and "backend-no-router-imports" in cfg


def test_f19_architecture_budget_doc_matches_gate():
    src = _src("docs/system/ARCHITECTURE_BUDGET_2026.md")
    rep = _report()
    budget = json.loads(_src("config/architecture_budget.json"))
    gt400 = sum(1 for v in rep["loc"].values() if isinstance(v, int) and v > 400)
    for rel in ("backend/erp_manager.py", "backend/workflow_dag_runner.py", "archon/core/delegation.py"):
        count = len((ROOT / rel).read_text(encoding="utf-8", errors="replace").splitlines())
        assert f"{count}" in src, (rel, count)
    assert f"{gt400} Module" in src, gt400
    # M9 Final: die Doku spiegelt den stabilen Arbeitsbaum-HEAD und die mit
    # demselben Gate neu emittierten Ratchets (Quelle: Budget + Gate-Scan).
    head = "d23c1e3cd92d2fd0c49f35aa3233bc36f825bca1"
    assert budget["head"].startswith(head)
    assert f"HEAD `{head}`" in src
    assert "Vorheriger Mess-HEAD: `eb119389e0dfde6ffa1a7956afd954b050557c14`" in src
    assert f"{len(rep['cycles'])}" in src
    assert f"{len(rep['passthrough'])}" in src
    assert "3.650 LOC" not in src and "3.006" not in src
    assert "backend/erp_manager.py" not in src.split("### Phase 3")[1]


def test_f20_passthrough_body_is_ratcheted_with_typed_alternatives():
    src = _src("archon/routers/_validated_body.py")
    assert 'extra="allow"' in src  # ratcheted legacy behaviour must stay intact
    assert "StrictSettingsBody" in src and "StrictMcpExecuteBody" in src


def test_f23_lossless_expansion_has_api_helper():
    src = _src("backend/lossless_session_dag.py")
    assert "def expand_summary_for_api(" in src, "expansion has no API-facing consumer helper"


def test_f28_langfuse_guide_describes_external_service():
    src = _src("docs/system/LLM_TRACING_LANGFUSE_GUIDE.md")
    assert "docker compose --profile tracing up -d langfuse" not in src
    assert "ohne Neustart" not in src
    assert "LANGFUSE_HOST" in src and "LANGFUSE_PUBLIC_KEY" in src and "LANGFUSE_SECRET_KEY" in src
    assert "neu erstellt" in src or "Recreate" in src
