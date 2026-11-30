"""H3 (W9): Rote/gruene Tests fuer Restore-CI, Art.17-Mandantenpfad, Gates.

Jeder Test ruft echte Produktivfunktionen bzw. die echten, aus ci.yml
extrahierten Shell-Gates auf (mit Docker-/MyPy-Shims), nicht nur Quelltext.
"""
from __future__ import annotations

import importlib.util
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import textwrap
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
CI = ROOT / ".github" / "workflows" / "ci.yml"


def _load_checker():
    spec = importlib.util.spec_from_file_location(
        "h3_check_arch_boundaries", ROOT / "scripts" / "check_arch_boundaries.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _step_shell(name_fragment: str) -> str:
    """Echten `run: |`-Block eines CI-Steps als Bash-Text zurueckgeben."""
    lines = CI.read_text(encoding="utf-8").splitlines()
    start = next(i for i, line in enumerate(lines) if "- name:" in line and name_fragment in line)
    run_idx = next(i for i in range(start, len(lines)) if lines[i].strip() == "run: |")
    block = []
    for line in lines[run_idx + 1:]:
        if re.match(r"^\s{0,6}-\s+name:", line) or re.match(r"^\s{0,2}-\s+name:", line):
            break
        if line.strip() and not line.startswith(" " * 10):
            break
        block.append(line[10:] if len(line) >= 10 else line.lstrip())
    return "\n".join(block).strip().replace("\r", "") + "\n"


def _heredoc(shell: str, filename: str) -> str:
    match = re.search(
        r"cat > " + re.escape(filename) + r" <<'([A-Z]+)'\n(.*?)\n\1(?:\n|$)",
        shell, re.DOTALL,
    )
    assert match is not None, f"Kein Heredoc fuer {filename} im Gate"
    return textwrap.dedent(match.group(2)) + "\n"


def _bash_path(path: Path | str) -> str:
    """Windows-Pfad fuer git-bash lesbar machen (C:\\x -> /c/x)."""
    value = str(path).replace("\\", "/")
    if len(value) > 1 and value[1] == ":":
        value = "/" + value[0].lower() + value[2:]
    return value


def _bash_exe() -> str:
    """Immer die echte Git-Bash nehmen (WSL-bash ignoriert unser PATH)."""
    try:
        return subprocess.check_output(
            ["cygpath", "-w", "/usr/bin/bash"], text=True
        ).strip()
    except Exception:
        return shutil.which("bash") or "bash"


def _run_bash(script: str, cwd: Path, env: dict) -> subprocess.CompletedProcess:
    path = cwd / "gate_step.sh"
    path.write_text(script, encoding="utf-8", newline="\n")
    return subprocess.run(
        [_bash_exe(), path.name], cwd=cwd, env=env, capture_output=True,
        text=True, encoding="utf-8", errors="replace", timeout=120,
    )


# --- N03-F01: Restore-Gate gegen die Produktions-Config -------------------

def test_n03_f01_restore_gate_mounts_production_config(tmp_path):
    shell = _step_shell("Restore-Test")
    assert "/tmp/ci_litestream.yml" not in shell, "Fixture-Config ist noch im Restore-Gate"
    assert '-v "$PWD/config/litestream.yml:/etc/litestream.yml:ro"' in shell
    wrapper = _heredoc(shell, "/tmp/ci_litestream.sh")
    assert '-v "$5:/etc/litestream.yml:ro"' in wrapper, (
        "Wrapper ignoriert den vom Restore-Test uebergebenen Config-Pfad"
    )

    # Den echten, aus ci.yml extrahierten Wrapper mit einem Docker-Shim ausfuehren.
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    shim = bin_dir / "docker"
    shim.write_text(
        "#!/usr/bin/env bash\nprintf '%s\\n' \"$@\" > \"$DOCKER_ARGS_FILE\"\n",
        encoding="utf-8", newline="\n",
    )
    shim.chmod(0o755)
    args_file = tmp_path / "docker_args.txt"
    env = dict(os.environ)
    env["PATH"] = _bash_path(bin_dir) + ":/usr/bin:/bin"
    env["DOCKER_ARGS_FILE"] = _bash_path(args_file)
    wpath = tmp_path / "ci_litestream.sh"
    wpath.write_text(wrapper, encoding="utf-8", newline="\n")
    wpath.chmod(0o755)
    cfg = tmp_path / "config" / "litestream.yml"
    cfg.parent.mkdir()
    cfg.write_text("dbs: []\n", encoding="utf-8")
    proc = subprocess.run(
        [_bash_exe(), wpath.name, "restore", "-o", str(tmp_path / "out.db"),
         "-config", str(cfg), "/app/data/tenants/ci_verify/tenant.db"],
        cwd=tmp_path, env=env, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=60,
    )
    assert proc.returncode == 0, (proc.stdout, proc.stderr)
    args = args_file.read_text(encoding="utf-8").splitlines()
    assert f"-v:{cfg}:/etc/litestream.yml:ro" not in args  # -v und Wert stehen getrennt
    assert "-v" in args and f"{cfg}:/etc/litestream.yml:ro" in args, args
    assert "/tmp/ci_litestream.yml" not in args


# --- N03-F02: Art.17 trifft den Mandanten-Vault ---------------------------

def test_n03_f02_erase_subject_data_scopes_vault_to_tenant(tmp_path, monkeypatch):
    from backend import process_lock
    monkeypatch.setattr(process_lock, "_LOCK_DIR", str(tmp_path / "locks"))
    backend_name = "backend.gdpr_compliance_engine"
    spec = importlib.util.spec_from_file_location(
        "h3_gdpr", ROOT / "backend" / "gdpr_compliance_engine.py"
    )
    assert spec is not None and spec.loader is not None
    gdpr = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gdpr)

    vault = tmp_path / "vault"
    targets = {
        vault / "tenant_a" / "01_PROJEKTE" / "a.md": "Betroffene Person Michael Keller A",
        vault / "tenant_b" / "01_PROJEKTE" / "b.md": "Betroffene Person Michael Keller B",
        vault / "01_PROJEKTE" / "root.md": "Betroffene Person Michael Keller Root",
    }
    for path, text in targets.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    monkeypatch.setenv("OBSIDIAN_VAULT_PATH", str(vault))
    monkeypatch.setattr(gdpr, "_resolve_obsidian_dir", lambda: str(vault))
    monkeypatch.setattr(gdpr, "_tenant_db_files", lambda _tid: [])
    monkeypatch.setattr(gdpr, "_tenant_resolution_errors", lambda: [])
    monkeypatch.setitem(
        sys.modules,
        "backend.notification_hub",
        SimpleNamespace(
            get_notification_hub=lambda: SimpleNamespace(dispatch_notification=lambda **_kw: None)
        ),
    )
    engine = gdpr.GDPRComplianceEngine()
    engine.kanban_db = str(tmp_path / "missing_kanban.db")
    engine.state_db = str(tmp_path / "missing_state.db")
    engine.memory_db = str(tmp_path / "missing_memory.db")
    monkeypatch.setattr(engine, "_write_audit_receipt", lambda *_a, **_kw: {"receipt_id": "h3"})

    result = engine.erase_subject_data("Michael Keller", tenant_id="tenant_a")

    assert result["affected"]["obsidian_notes"] == 1, result["affected"]
    a_text = (vault / "tenant_a" / "01_PROJEKTE" / "a.md").read_text(encoding="utf-8")
    b_text = (vault / "tenant_b" / "01_PROJEKTE" / "b.md").read_text(encoding="utf-8")
    root_text = (vault / "01_PROJEKTE" / "root.md").read_text(encoding="utf-8")
    assert "Michael Keller" not in a_text, a_text
    assert "Michael Keller" in b_text, b_text
    assert "Michael Keller" in root_text, root_text


# --- N03-F03: ObsidianVaultSkill ist mandantengebunden -------------------

def test_n03_f03_obsidian_skill_search_is_tenant_scoped(tmp_path, monkeypatch):
    from backend import tenant_context
    from core_skills_engine import ObsidianVaultSkill

    root = tmp_path / "vault"
    for tid in ("tenant_a", "tenant_b"):
        d = root / tid
        d.mkdir(parents=True)
        (d / f"note_{tid}.md").write_text("shared treffer", encoding="utf-8")
    token = tenant_context.set_request_tenant("tenant_a")
    try:
        skill = ObsidianVaultSkill(vault_dir=str(root))
        search = skill.search_obsidian_notes("treffer")
        assert search["status"] == "success", search
        paths = [item["path"] for item in search["results"]]
        assert paths and all(os.sep + "tenant_a" + os.sep in p.replace("/", os.sep) for p in paths), paths
        assert not any("tenant_b" in p for p in paths), paths
        written = skill.write_obsidian_note("H3", "treffer")
        assert written["status"] == "success", written
        assert os.path.commonpath([str(root / "tenant_a"), written["filepath"]]) == str(root / "tenant_a")
    finally:
        tenant_context.reset_request_tenant(token)


# --- N03-F04: Art.17 ueber mehrere DBs atomar ----------------------------

def test_n03_f04_art17_commit_failure_restores_all_dbs(tmp_path, monkeypatch):
    from backend import db_paths
    from backend import tenant_db_registry as reg
    from backend.tenant_context import tenant_context as tc

    for name in ("taint_guard.db", "precedents.db"):
        con = sqlite3.connect(tmp_path / name)
        con.execute("CREATE TABLE t (subject TEXT)")
        con.execute("INSERT INTO t VALUES ('Target Person')")
        con.commit()
        con.close()

    monkeypatch.setattr(
        reg, "resolve_tenant_db_path",
        lambda name, tid="default", base_dir=None: str(tmp_path / name),
    )
    monkeypatch.setattr(
        tc, "resolve_active_db",
        lambda name, tid=None: str(tmp_path / name),
    )
    original_connect = db_paths.get_db_connection

    class _FailingCommit:
        def __init__(self, conn, fail: bool):
            self._conn = conn
            self._fail = fail

        def commit(self):
            if self._fail:
                raise RuntimeError("forced commit failure in db2")
            return self._conn.commit()

        def __getattr__(self, name):
            return getattr(self._conn, name)

    def _connect(path):
        return _FailingCommit(original_connect(path), str(path).endswith("precedents.db"))

    monkeypatch.setattr(db_paths, "get_db_connection", _connect)

    try:
        reg.gdpr_erase_subject_data(
            "Target Person", tenant_id="tenant_x", base_dir=str(tmp_path)
        )
    except RuntimeError as exc:
        assert "Commit" in str(exc) or "fehlgeschlagen" in str(exc), exc
    else:
        raise AssertionError("Art.17 hat trotz Commit-Fehler eine Quittung ausgestellt")

    for name in ("taint_guard.db", "precedents.db"):
        con = sqlite3.connect(tmp_path / name)
        value = con.execute("SELECT subject FROM t").fetchone()[0]
        con.close()
        assert value == "Target Person", f"{name} wurde nicht zurueckgerollt: {value!r}"


# --- N09-F01: Router-Ratchet zaehlt markierte Importe --------------------

def test_n09_f01_router_import_ratchet_uses_markers_not_growth():
    checker = _load_checker()
    budget = json.loads((ROOT / "config" / "architecture_budget.json").read_text(encoding="utf-8"))
    rule = budget["allowlists"]["router_imports_main"]
    # A1/09-01: Das Gate friert die Importmenge ueber einen sha256-Marker ein
    # (Zuwachs UND Austausch werden rot). Der frueher hier gepruefte reine
    # Zeilen-Ratchet (355 + approved-Liste) ist damit ersetzt.
    import hashlib

    scan = checker.scan_repository(ROOT)
    lines = scan["router_import_lines_main"]
    digest = hashlib.sha256(
        "\n".join(sorted(line.strip() for line in lines)).encode("utf-8")
    ).hexdigest()
    assert rule["marker"] == f"sha256:{digest}", (
        "Marker passt nicht zur genehmigten Importmenge in main.py"
    )
    assert rule["value"] == len(lines), (rule["value"], len(lines))
    evaluate = getattr(checker, "evaluate_router_imports", None)
    assert callable(evaluate), "Gate kennt keine Marker-basierte Router-Import-Pruefung"
    clean = {"router_import_lines_main": lines}
    assert evaluate(clean, budget) == [], evaluate(clean, budget)
    grown = {
        "router_import_lines_main": lines
        + ["from archon.routers.evil import router as _evil"]
    }
    assert any("router imports grew" in item for item in evaluate(grown, budget)), evaluate(grown, budget)
    swapped = {
        "router_import_lines_main": lines[:-1]
        + ["from archon.routers.substitute import router as _sub"]
    }
    assert evaluate(swapped, budget), "Austausch einer Importzeile blieb gruen"


# --- N09-F02 + D09-MED: MyPy-Exit-Code und konsistente Baseline ----------

def test_n09_f02_mypy_abnormal_exit_makes_gate_red(tmp_path):
    shell = _step_shell("MyPy-Full-Run")
    assert re.search(
        r"mypy --config-file mypy\.ini \$FILES > mypy_full\.txt 2>&1\n"
        r"(?:\s*#.*\n)*\s*CODE=\$\?", shell
    ), "CODE=$? steht nicht vor echo/cat direkt nach dem MyPy-Lauf"

    # Den echten CI-Step mit einem MyPy-Shim ausfuehren (Exit 2 bei gueltigem Summary).
    work = tmp_path / "work"
    work.mkdir()
    (work / "scripts").mkdir()
    for rel in ("scripts/check_arch_boundaries.py", "config/architecture_budget.json"):
        target = work / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, target)

    # Der Router-Marker gilt fuer die main.py des ECHTEN Repos; im isolierten
    # Harness existiert keine main.py -> die Regel faerbt das Gate aus dem
    # falschen Grund rot (0 Zeilen vs. Marker). Fuer diesen Test neutralisieren.
    _bf = work / "config" / "architecture_budget.json"
    _bd = json.loads(_bf.read_text(encoding="utf-8"))
    _bd["allowlists"]["router_imports_main"].pop("marker", None)
    _bf.write_text(json.dumps(_bd, indent=2, ensure_ascii=False), encoding="utf-8")
    bindir = tmp_path / "bin"
    bindir.mkdir()
    mypy = bindir / "mypy"
    mypy.write_text(
        "#!/usr/bin/env bash\n"
        "printf 'Found 0 errors in 1 file (checked 1 source file)\\n' > mypy_full.txt\n"
        "exit \"$FAKE_MYPY_EXIT\"\n",
        encoding="utf-8", newline="\n",
    )
    mypy.chmod(0o755)
    py = bindir / "python"
    py.write_text(
        "#!/usr/bin/env bash\nexec \"" + _bash_path(sys.executable) + "\" \"$@\"\n",
        encoding="utf-8", newline="\n",
    )
    py.chmod(0o755)
    env = dict(os.environ)
    env["PATH"] = _bash_path(bindir) + ":/usr/bin:/bin"
    env["FAKE_MYPY_EXIT"] = "2"

    proc = _run_bash(shell, work, env)
    assert proc.returncode != 0, (proc.stdout[-2000:], proc.stderr[-2000:])
    assert (work / "mypy_full.exit").read_text(encoding="utf-8").strip() == "2"

    env["FAKE_MYPY_EXIT"] = "1"
    proc = _run_bash(shell, work, env)
    assert proc.returncode == 0, (proc.stdout[-2000:], proc.stderr[-2000:])


def test_d09_med_mypy_baseline_counts_are_consistent():
    budget = json.loads((ROOT / "config" / "architecture_budget.json").read_text(encoding="utf-8"))
    checker = _load_checker()
    files = checker._tracked_py_files(ROOT, checker.MYPY_PREFIXES)
    meta = budget["allowlists"]["mypy_meta"]
    ignores = budget["allowlists"]["type_ignores"]
    assert meta["scope_files"] == len(files), (meta["scope_files"], len(files))
    assert meta["total_errors"] == sum(
        int(v.get("count", 0)) for v in budget["allowlists"]["mypy_errors"].values()
    )
    assert budget["allowlists"]["type_ignores_meta"]["total"] == sum(ignores.values())
    assert "528" in CI.read_text(encoding="utf-8")
