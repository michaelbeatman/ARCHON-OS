"""P20: `backend/db_paths.py` ist ein echtes Layer-0-Blatt.

Die beiden letzten ausgehenden Zyklus-Kanten aus dem Blatt —

    backend.db_paths -> backend.tenant_context
    backend.db_paths -> backend.db_consolidation

— sind durch explizite Callback-Registrierung ersetzt:

    db_paths.register_tenant_resolver(fn)         # aufgerufen von tenant_context
    db_paths.register_consolidation_resolver(fn)  # aufgerufen von db_consolidation

Vertrag, den diese Tests festnageln:
1. STATISCH: keine Import/ImportFrom-Knoten in db_paths.py auf die beiden Module
   (auch nicht importiert innerhalb von Funktionen — der AST-Test sieht alles).
2. DYNAMISCH, standalone: ein Prozess, der NUR db_paths importiert, muss
   resolve_db() exakt wie bisher aufloesen (data/- bzw. ARCHON_DATA_DIR-Fallback),
   ohne dass ein Callback registriert ist.
3. DYNAMISCH, verdrahtet: nach Import von tenant_context + db_consolidation
   liefern beide Callbacks Pfade, und resolve_db() funktioniert unveraendert.
4. FAIL-CLOSED bleibt: ein werfender Tenant-Resolver wird bei
   FULL_TENANT_ISOLATION NICHT stillschweigend auf einen Heimatpfad umgeleitet.
"""
from __future__ import annotations

import ast
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
DB_PATHS_FILE = REPO_ROOT / "backend" / "db_paths.py"
FORBIDDEN_MODULES = ("backend.tenant_context", "backend.db_consolidation")


def _import_targets(node: ast.AST) -> list[str]:
    """Alle Modulnamen, die ein Import/ImportFrom-Knoten beruehrt."""
    targets: list[str] = []
    if isinstance(node, ast.Import):
        targets.extend(alias.name for alias in node.names)
    elif isinstance(node, ast.ImportFrom):
        # Relative Importe (level>0) koennen nie backend.tenant_context treffen.
        if node.level == 0 and node.module:
            targets.append(node.module)
            # `from backend import tenant_context` / `from backend import db_consolidation`
            targets.extend(f"backend.{alias.name}" for alias in node.names)
    return targets


def test_db_paths_has_no_import_of_cycle_modules() -> None:
    """AST-Test: 0 Import/ImportFrom auf tenant_context oder db_consolidation."""
    tree = ast.parse(DB_PATHS_FILE.read_text(encoding="utf-8"), filename=str(DB_PATHS_FILE))
    offenders: list[tuple[int, str]] = []
    for node in ast.walk(tree):  # walk() = auch Importe innerhalb von Funktionen
        if not isinstance(node, (ast.Import, ast.ImportFrom)):
            continue
        for target in _import_targets(node):
            if target in FORBIDDEN_MODULES:
                offenders.append((getattr(node, "lineno", 0), target))
    assert offenders == [], (
        "backend/db_paths.py muss ein Layer-0-Blatt bleiben; verbotene Importe: "
        f"{offenders}"
    )


def test_registration_api_is_public() -> None:
    """Die Callback-Registrierung ist der dokumentierte Entkopplungs-Punkt."""
    from backend import db_paths

    assert callable(db_paths.register_tenant_resolver)
    assert callable(db_paths.register_consolidation_resolver)


def db_paths_candidates(filename: str, *, app_data_dir: str) -> list[str]:
    """Kandidatenliste mit isoliertem App-Data-Ordner (kein Import-Nebeneffekt noetig)."""
    from backend import db_paths

    original = db_paths.APP_DATA_DIR
    try:
        db_paths.APP_DATA_DIR = app_data_dir
        db_paths.DB_HOME = {k: app_data_dir for k in db_paths.DB_HOME}
        return list(db_paths.db_candidates(filename))
    finally:
        db_paths.APP_DATA_DIR = original


def test_resolve_db_works_standalone_without_callbacks(tmp_path: Path) -> None:
    """Frischer Prozess, nur db_paths importiert: Default-Verhalten bleibt 100 %.

    Prueft die Kernforderung aus P20: ohne vorherigen Import von tenant_context
    darf resolve_db() weder scheitern noch einen anderen Pfad liefern.
    """
    code = (
        "import json, os, sys\n"
        "from backend import db_paths\n"
        "assert 'backend.tenant_context' not in sys.modules\n"
        "assert 'backend.db_consolidation' not in sys.modules\n"
        "assert db_paths._TENANT_RESOLVER is None\n"
        "assert db_paths._CONSOLIDATION_RESOLVER is None\n"
        "print(json.dumps({\n"
        "    'path': db_paths.resolve_db('agentic_memory.db'),\n"
        "    'app_data_dir': db_paths.APP_DATA_DIR,\n"
        "    'tenant_db': db_paths.resolve_tenant_db('kanban.db'),\n"
        "}))\n"
    )
    env = dict(os.environ)
    env["ARCHON_DATA_DIR"] = str(tmp_path)
    env.pop("ARCHON_DB_CONSOLIDATED", None)
    env.pop("ARCHON_TEST_DB_ISOLATION", None)
    proc = subprocess.run(
        [sys.executable, "-c", code],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    assert proc.returncode == 0, f"stdout={proc.stdout}\nstderr={proc.stderr}"

    import json

    payload = json.loads(proc.stdout.strip().splitlines()[-1])
    assert os.path.abspath(payload["app_data_dir"]) == os.path.abspath(str(tmp_path))
    # Standalone gilt der dokumentierte Heimat-/Kandidaten-Kontrakt: der Pfad
    # liegt in einem der legitimate Kandidatenverzeichnisse (ARCHON_DATA_DIR
    # zuerst, danach die Hermes-Fallbacks), NICHT in data/ des Repos.
    resolved = os.path.abspath(payload["path"])
    assert os.path.basename(resolved) == "agentic_memory.db"
    assert resolved in {
        os.path.abspath(c)
        for c in db_paths_candidates("agentic_memory.db", app_data_dir=str(tmp_path))
    }
    # resolve_tenant_db faellt ohne Resolver auf resolve_db zurueck (nie ein Crash).
    assert payload["tenant_db"].endswith(".db")


def test_resolve_db_after_importing_both_modules() -> None:
    """Nach Import beider Module bleibt resolve_db() funktionsfaehig (verdrahtet)."""
    from backend import db_consolidation, db_paths, tenant_context  # noqa: F401

    assert db_paths._TENANT_RESOLVER is not None
    assert db_paths._CONSOLIDATION_RESOLVER is not None

    path = db_paths.resolve_db("agentic_memory.db")
    assert isinstance(path, str) and path.endswith(".db")
    assert os.path.isabs(path)


def test_tenant_callback_matches_resolve_active_db(monkeypatch: pytest.MonkeyPatch) -> None:
    """Der Callback liefert genau das, was tenant_context.resolve_active_db liefert."""
    from backend import db_paths
    from backend import tenant_context as tc_mod

    calls: list[tuple[str, str | None]] = []

    def _fake(db_filename: str, company_id: str | None = None) -> str:
        calls.append((db_filename, company_id))
        return f"/tenant/{db_filename}"

    monkeypatch.setattr(tc_mod, "FULL_TENANT_ISOLATION", True)
    monkeypatch.setattr(tc_mod.tenant_context, "resolve_active_db", _fake)

    assert db_paths._TENANT_RESOLVER is not None
    assert db_paths._TENANT_RESOLVER("erp.db", "acme") == "/tenant/erp.db"
    assert calls == [("erp.db", "acme")]

    # Nicht registrierte DB-Namen sind nicht mandantenfaehig -> None.
    assert db_paths._TENANT_RESOLVER("some_other.db", None) is None


def test_consolidation_callback_requires_existing_target(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Konsolidierungs-Callback routet nur auf existierende Zieldateien mit Tabellen."""
    from backend import db_consolidation, db_paths

    monkeypatch.setattr(db_paths, "APP_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(db_consolidation, "is_consolidation_active", lambda _dir=None: True)
    monkeypatch.setattr(db_consolidation, "resolve_consolidated_domain", lambda _name: "memory.db")

    assert db_paths._CONSOLIDATION_RESOLVER is not None
    # Zieldatei fehlt -> None (db_paths faellt auf den Heimatpfad zurueck).
    assert db_paths._CONSOLIDATION_RESOLVER("agentic_memory.db") is None

    target = tmp_path / "memory.db"
    con = sqlite3.connect(str(target))
    try:
        con.execute("CREATE TABLE sessions (id TEXT PRIMARY KEY)")
        con.commit()
    finally:
        con.close()

    resolved = db_paths._CONSOLIDATION_RESOLVER("agentic_memory.db")
    assert resolved is not None
    assert os.path.abspath(resolved) == os.path.abspath(str(target))


def test_tenant_resolver_error_stays_fail_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    """D03/HIGH bleibt: bei FULL_TENANT_ISOLATION kein stiller Heimat-Fallback."""
    from backend import db_paths

    class _Boom:
        def __call__(self, _base: str, _company_id: str | None = None) -> str:
            raise RuntimeError("resolver down")

    monkeypatch.setattr(db_paths, "_TENANT_RESOLVER", _Boom())
    monkeypatch.setenv("ARCHON_TENANT_FULL_ISOLATION", "1")
    with pytest.raises(RuntimeError, match="Tenant-Resolver fehlgeschlagen"):
        db_paths.resolve_db("agentic_memory.db")

    # Ohne Full-Isolation wird der Fehler wie bisher nur geloggt.
    monkeypatch.setenv("ARCHON_TENANT_FULL_ISOLATION", "0")
    assert db_paths.resolve_db("agentic_memory.db").endswith(".db")


def test_main_registers_db_paths_resolvers_at_bootstrap():
    """Composition Root main.py muss beide P20-Callbacks vor DB-Init registrieren."""
    main_src = (Path(__file__).resolve().parents[1] / "main.py").read_text(encoding="utf-8")
    assert "import backend.db_consolidation" in main_src
    assert "import backend.tenant_context" in main_src
    assert main_src.index("import backend.db_consolidation") < main_src.index("import core_dispatcher")
