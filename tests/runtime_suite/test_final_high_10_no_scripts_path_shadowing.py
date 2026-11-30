# -*- coding: utf-8 -*-
"""Belegt: kein Produktivpfad schiebt `scripts/` VOR den Repo-Root in sys.path.

Fund 30.11.2026: archon/routers/operations_sysops.py:616 machte
`sys.path.insert(0, <repo>/scripts)`. Danach loeste `import archon_crm_mcp`
prozessweit auf die ungetracte Legacy-Kopie `scripts/archon_crm_mcp.py` auf
(kein pb_request/Trace-Header), und der W4-A-Vertragstest kippte je nach
Testreihenfolge. Beide Kopien existieren weiter — die Reihenfolge entscheidet,
welche laeuft.
"""
from __future__ import annotations

import ast
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]


def _fn_source(rel: str, name: str) -> str:
    src = (ROOT / rel).read_text(encoding="utf-8")
    tree = ast.parse(src)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
            return ast.get_source_segment(src, node) or ""
    raise AssertionError(f"{name} fehlt in {rel}")


def test_chaos_route_appends_scripts_instead_of_prepending():
    body = _fn_source("archon/routers/operations_sysops.py", "api_chaos_run")
    assert "sys.path.insert(0" not in body, "scripts/ darf den Repo-Root nicht verdecken"
    assert "sys.path.append" in body


def test_no_router_prepends_a_scripts_path():
    offenders = []
    for path in (ROOT / "archon").rglob("*.py"):
        src = path.read_text(encoding="utf-8")
        if "sys.path.insert(0" in src and "scripts" in src:
            offenders.append(str(path.relative_to(ROOT)))
    assert offenders == [], f"scripts/ wird vor den Root geschoben in: {offenders}"


def test_canonical_crm_module_is_the_root_copy():
    """Der importierte CRM-Client muss die getracte Root-Fassung sein."""
    import archon_crm_mcp as crm

    resolved = pathlib.Path(crm.__file__).resolve()
    assert resolved.parent == ROOT, f"fremde Kopie importiert: {resolved}"
    assert hasattr(crm, "pb_request"), "untracte Legacy-Fassung importiert"


def test_import_side_effect_modules_append_scripts_dir():
    """Module, die Archon in-process laedt, duerfen scripts/ nur ANHAENGEN.

    scripts/build_souls_ssot.py schob den SCRIPTS-Ordner an Position 0 (belegt:
    danach importierte der Prozess die Legacy-Kopie des CRM-Clients aus
    scripts/). Das Einschieben des Repo-Roots ist davon unberuehrt und korrekt.
    """
    offenders = []
    for rel in ("scripts/build_souls_ssot.py",):
        for line in (ROOT / rel).read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if stripped.startswith("#"):
                continue
            if "sys.path.insert(0" in stripped and "scripts" in stripped.lower():
                offenders.append(f"{rel}: {stripped[:70]}")
    assert offenders == [], f"scripts/ wird vorne eingeschoben: {offenders}"
