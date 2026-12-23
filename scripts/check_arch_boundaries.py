"""D09 Architektur-Budget-Gate: harte, rot werdende Ratchets statt Schein-Refactoring.

Findet 69 (Verzweigungen je Funktion, Methoden, Router-Importe), 70 (neue
PassthroughBody-Handler), 71 (neue `# type: ignore` / neue MyPy-Fehler) und
73 (neue Importzyklen). Bestehende Verstoesse stehen im DATIERTEN
config/architecture_budget.json als Allowlist.

Die Laenge einer Datei ist seit 23.12.2026 nur ein Hinweis und nie rot. Gemessen
wird stattdessen, wie verschachtelt eine Funktion ist (`function_complexity`):
neue Funktionen bis `max_complexity_per_function`, gelistete Bestandsfunktionen
bis zu ihrem festen Ausgangswert plus `complexity_growth_percent`.

Aufruf in CI:
    python scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json
    python scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json \
        --mypy-output mypy_full.txt --mypy-exit mypy_full.exit

Baseline-Neuerzeugung (nur bewusst, nie automatisch im Gate):
    python scripts/check_arch_boundaries.py --emit-baseline --mypy-output mypy_full.txt
"""
from __future__ import annotations

import argparse
import ast
import hashlib
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
BUDGET_PATH = ROOT / "config" / "architecture_budget.json"

# Spiegelbaeume, Venvs und Archive sind nicht ausgelieferter Produktivcode.
EXCLUDE = re.compile(
    r"(^|/)(archive|_archive_legacy|docs/_archive|audit_reports/_archiv_[0-9_]+|"
    r"antigravity_complete_skills_package|static/static|node_modules|\.ci_venv|"
    r"\.venv|\.venv-tools|\.mypy_cache|\.ruff_cache|scratch|dist|site|quartz_app|"
    r"notebooklm|__pycache__)(/|$)"
)
# Produktivgraph: main.py + backend/ + archon/ (deckungsgleich mit dem D09-Audit).
PROD_PREFIXES = ("backend/", "archon/")
# MyPy-Full-Run: zusaetzlich Skripte/Werkzeuge (mypy.ini-Kommentar: 488 Dateien).
MYPY_PREFIXES = ("backend/", "archon/", "scripts/", "tools/", "utils/")
ERR_START = re.compile(r"^(?P<file>.+?):(?P<line>\d+): error: (?P<message>.*)$")
NOTE_START = re.compile(r"^.+?:\d+: note:")
CODE_END = re.compile(r"\[([a-z][a-z0-9_-]*)\]\s*$")
SUMMARY = re.compile(r"^(Found \d+ errors? in \d+ files?|Success: no issues found)", re.MULTILINE)


def norm_path(path: str) -> str:
    return path.replace("\\", "/").lstrip("./")


def load_budget(path: Path | str = BUDGET_PATH) -> dict[str, Any]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _tracked_py_files(root: Path, prefixes: tuple[str, ...]) -> list[str]:
    try:
        result = subprocess.run(
            ["git", "ls-files", "--", "*.py"],
            cwd=root, capture_output=True, text=True, check=True,
        )
        names = [norm_path(x) for x in result.stdout.splitlines()]
    except (OSError, subprocess.CalledProcessError):
        names = [norm_path(str(p.relative_to(root))) for p in root.rglob("*.py")]
    out = []
    for name in names:
        if EXCLUDE.search(name):
            continue
        if "/" not in name or name.startswith(prefixes):
            out.append(name)
    return sorted(out)


def _module_name(rel: str) -> str:
    stem = rel[:-11] if rel.endswith("/__init__.py") else rel[:-3]
    return stem.replace("/", ".")


def _cyclic_pairs(edges: Iterable[tuple[str, str]]) -> list[tuple[str, str]]:
    """Tarjan-SCC; jedes gerichtete Paar innerhalb einer SCC ist ein Zyklus."""
    adj: dict[str, set[str]] = {}
    radj: dict[str, set[str]] = {}
    for a, b in edges:
        adj.setdefault(a, set()).add(b)
        radj.setdefault(b, set()).add(a)
    visited: set[str] = set()
    order: list[str] = []

    def dfs(v: str) -> None:
        visited.add(v)
        for w in sorted(adj.get(v, ())):
            if w not in visited:
                dfs(w)
        order.append(v)

    for v in sorted(set(adj) | set(radj)):
        if v not in visited:
            dfs(v)
    seen: set[str] = set()
    comps: list[set[str]] = []
    for v in reversed(order):
        if v in seen:
            continue
        comp: set[str] = set()
        stack = [v]
        while stack:
            x = stack.pop()
            if x in seen:
                continue
            seen.add(x)
            comp.add(x)
            stack.extend(y for y in radj.get(x, ()) if y not in seen)
        if len(comp) > 1:
            comps.append(comp)
    pairs = set()
    for comp in comps:
        for a, b in edges:
            if a in comp and b in comp and a != b:
                pairs.add((a, b))
    return sorted(pairs)


def function_complexity(node: ast.AST) -> int:
    """1 + Zahl der Verzweigungen einer Funktion, eingebettete Funktionen inklusive.

    Es zaehlen if/elif, bedingter Ausdruck, Schleife, Comprehension, except,
    assert, case und jedes weitere Glied einer and/or-Kette.
    """
    branches = (
        ast.If, ast.IfExp, ast.For, ast.AsyncFor, ast.While, ast.comprehension,
        ast.ExceptHandler, ast.Assert, ast.match_case,
    )
    total = 1
    for child in ast.walk(node):
        if isinstance(child, branches):
            total += 1
        elif isinstance(child, ast.BoolOp):
            total += len(child.values) - 1
    return total


def collect_complexity(tree: ast.AST) -> dict[str, int]:
    """`Klasse.funktion` -> Verzweigungen; gleichnamige Definitionen: Maximum."""
    found: dict[str, int] = {}

    def visit(node: ast.AST, prefix: str) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                name = prefix + child.name
                found[name] = max(found.get(name, 0), function_complexity(child))
            elif isinstance(child, ast.ClassDef):
                visit(child, f"{prefix}{child.name}.")
            else:
                visit(child, prefix)

    visit(tree, "")
    return found


ROOT_CORE_MODULES = ("core_dispatcher.py",)


def check_root_core_router_imports(root: Path | str = ROOT) -> list[str]:
    """M9/D09: Root-Core-Module duerfen die HTTP-Schicht nicht statisch importieren.

    `.importlinter` kann nur Pakete als `root_packages` aufnehmen; die
    Root-`.py`-Module liegen ausserhalb dieses Graphen. Dieser AST-Gate
    schliesst die Luecke mit 0 Ausnahmen (Contract `root-core-no-router-imports`).
    """
    base = Path(root)
    violations: list[str] = []
    for rel in ROOT_CORE_MODULES:
        path = base / rel
        if not path.is_file():
            continue
        try:
            tree = ast.parse(path.read_text(encoding="utf-8", errors="replace"), filename=rel)
        except SyntaxError as exc:
            violations.append(f"root-core syntax error: {rel}: {exc}")
            continue
        for node in ast.walk(tree):
            if not isinstance(node, (ast.Import, ast.ImportFrom)):
                continue
            targets: list[str] = []
            if isinstance(node, ast.Import):
                targets = [a.name for a in node.names]
            elif node.level == 0 and node.module:
                targets = [node.module]
            for target in targets:
                if target == "archon.routers" or target.startswith("archon.routers."):
                    violations.append(
                        f"root-core import cycle: {rel}:{node.lineno} -> {target}"
                    )
    return violations


def scan_repository(root: Path | str = ROOT) -> dict[str, Any]:
    root = Path(root)
    prod_files = _tracked_py_files(root, PROD_PREFIXES)
    mypy_files = _tracked_py_files(root, MYPY_PREFIXES)
    prod_set = set(prod_files)
    mod_names = {_module_name(f) for f in prod_files}
    loc: dict[str, int] = {}
    methods: dict[str, int] = {}
    complexity: dict[str, int] = {}
    ignores: dict[str, int] = {}
    passthrough: set[str] = set()
    edges: set[tuple[str, str]] = set()
    module_edges: set[tuple[str, str]] = set()

    for rel in mypy_files:
        text = (root / rel).read_text(encoding="utf-8", errors="replace")
        count = sum(1 for line in text.splitlines() if "# type: ignore" in line)
        if count:
            ignores[rel] = count
        if rel not in prod_set:
            continue
        loc[rel] = len(text.splitlines())
        owner = _module_name(rel)
        try:
            tree = ast.parse(text, filename=rel)
        except SyntaxError:
            continue
        for name, value in collect_complexity(tree).items():
            complexity[f"{rel}:{name}"] = value

        def walk(node: ast.AST, in_function: bool = False) -> None:
            for child in ast.iter_child_nodes(node):
                nested = in_function or isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef))
                if isinstance(child, (ast.Import, ast.ImportFrom)):
                    targets: list[str] = []
                    if isinstance(child, ast.Import):
                        targets = [a.name for a in child.names]
                    elif child.level == 0 and child.module:
                        targets = [child.module]
                    for target in targets:
                        candidate = target
                        while candidate and candidate not in mod_names:
                            candidate = candidate.rpartition(".")[0]
                        if candidate and candidate != owner:
                            edges.add((owner, candidate))
                            if not nested:
                                module_edges.add((owner, candidate))
                if isinstance(child, ast.ClassDef):
                    methods[f"{rel}:{child.name}"] = sum(
                        1 for x in child.body if isinstance(x, (ast.FunctionDef, ast.AsyncFunctionDef))
                    )
                if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    for arg in list(child.args.args) + list(child.args.kwonlyargs):
                        annotation = ast.unparse(arg.annotation) if arg.annotation else ""
                        if "PassthroughBody" in annotation:
                            # Funktionsname statt Zeilennummer: sonst macht jede Zeile,
                            # die darueber dazukommt, das Gate rot.
                            passthrough.add(f"{rel}:{child.name}")
                walk(child, nested)

        walk(tree)
    main_path = root / "main.py"
    router_import_lines: list[str] = []
    if main_path.exists():
        router_import_lines = [
            line.strip()
            for line in main_path.read_text(encoding="utf-8", errors="replace").splitlines()
            if line.startswith("from archon.routers")
        ]
    router_imports = len(router_import_lines)
    return {
        "loc": loc,
        "methods": methods,
        "complexity": complexity,
        "passthrough": sorted(passthrough),
        "cycles": [" -> ".join(p) for p in _cyclic_pairs(edges)],
        "module_level_cycles": [" -> ".join(p) for p in _cyclic_pairs(module_edges)],
        "router_imports_main": router_imports,
        "router_import_lines_main": router_import_lines,
        "type_ignores": ignores,
        "root_core_router_imports": check_root_core_router_imports(root),
        "mypy_files": len(mypy_files),
    }


def loc_notices(loc: dict[str, int], budget: dict[str, Any]) -> list[str]:
    """Lange Dateien nur melden. Kein Verstoss, beeinflusst den Exit-Code nie."""
    limit = budget["limits"]["loc_notice_per_module"]
    ranked = sorted(loc.items(), key=lambda item: (-item[1], item[0]))
    return [f"{path} {value} Zeilen" for path, value in ranked if value > limit]


def complexity_limit(name: str, budget: dict[str, Any]) -> int:
    """Erlaubte Verzweigungen: Obergrenze oder fester Ausgangswert plus Spielraum."""
    cap = int(budget["limits"]["max_complexity_per_function"])
    baseline = budget["allowlists"]["complexity"].get(name)
    if baseline is None:
        return cap
    percent = int(budget["limits"]["complexity_growth_percent"])
    return max(cap, int(baseline) * (100 + percent) // 100)


def evaluate_complexity(complexity: dict[str, int], budget: dict[str, Any]) -> list[str]:
    allow = budget["allowlists"]["complexity"]
    out = []
    for name, value in sorted(complexity.items()):
        limit = complexity_limit(name, budget)
        if value <= limit:
            continue
        if name in allow:
            out.append(
                f"complexity growth: {name} {value} > {limit} (Ausgangswert {allow[name]})"
            )
        else:
            out.append(f"complexity budget exceeded: {name} {value} > {limit}")
    return out


def evaluate_methods(methods: dict[str, int], budget: dict[str, Any]) -> list[str]:
    cap = budget["limits"]["max_methods_per_class"]
    allow = budget["allowlists"]["methods"]
    out = []
    for path, value in sorted(methods.items()):
        if path in allow:
            if value > allow[path]:
                out.append(f"method growth: {path} {value} > ratchet {allow[path]}")
        elif value > cap:
            out.append(f"method budget exceeded: {path} {value} > {cap}")
    return out


def evaluate_passthrough(sites: Iterable[str], budget: dict[str, Any]) -> list[str]:
    rule = budget["allowlists"]["passthrough"]
    allow = set(rule["sites"])
    actual = set(sites)
    out = [f"new PassthroughBody handler: {s}" for s in sorted(actual - allow)]
    if len(actual) > rule.get("count", len(allow)):
        out.append(f"PassthroughBody handler count grew: {len(actual)} > {rule['count']}")
    return out


def _pair_key(pair: Iterable[str]) -> tuple[str, str]:
    """M9/D09: gerichtetes Paar — die Allowlist ist explizit gerichtet.

    Vorher sortierte diese Funktion beide Enden und machte damit die
    Allowlist faktisch ungerichtet: eine neu hinzugekommene Import-Richtung
    (b -> a) wurde durch den ratchetierten Input (a -> b) still gedeckt.
    Hier wird NUR die Reihenfolge normalisiert (Dedup), nie die Richtung.
    """
    a, b = pair
    return (a, b)


def evaluate_cycles(
    pairs: Iterable[tuple[str, str]],
    budget: dict[str, Any],
    module_level: Iterable[tuple[str, str]] = (),
) -> list[str]:
    allow = {_pair_key(x.split(" -> ")) for x in budget["allowlists"]["cycles"]["pairs"]}
    module_keys = {_pair_key(p) for p in module_level}
    actual = {_pair_key(p) for p in pairs}
    out = []
    for pair in sorted(actual):
        label = " -> ".join(pair)
        if pair in module_keys:
            # Audit 73: auf Modulebene gab es 0 Zyklen; das bleibt hart verboten,
            # auch wenn ein Paar funktionslokal ratchetiert ist.
            out.append(f"module-level import cycle: {label}")
        elif pair not in allow:
            out.append(f"new import cycle: {label}")
    return out


def evaluate_type_ignores(counts: dict[str, int], budget: dict[str, Any]) -> list[str]:
    allow = budget["allowlists"]["type_ignores"]
    out = []
    for path, count in sorted(counts.items()):
        baseline = allow.get(path, 0)
        if count > baseline:
            out.append(f"new # type: ignore: {path} {count} > ratchet {baseline}")
    return out


def parse_mypy_output(text: str) -> Counter[str]:
    """Mypy-Pretty-Output blocksweise parsen; zeros baselines key(file,code,message)."""
    keys: Counter[str] = Counter()
    current: dict[str, Any] | None = None

    def finish() -> None:
        if current is None:
            return
        message = re.sub(r"\s+", " ", " ".join(current["parts"])).strip()
        code_match = CODE_END.search(message)
        code = code_match.group(1) if code_match else "general"
        message = message[: code_match.start()].strip() if code_match else message
        key = f"{current['file']}|{code}|{message[:160]}"
        keys[key] += 1

    for line in text.splitlines():
        match = ERR_START.match(line)
        if match:
            finish()
            current = {
                "file": norm_path(match.group("file")),
                "line": int(match.group("line")),
                "parts": [match.group("message")],
            }
        elif SUMMARY.match(line.strip()):
            finish()
            current = None
        elif current is not None and not NOTE_START.match(line) and not line.startswith("    "):
            # Pretty-Output: Fortsetzung der Meldung (ohne Einruck) zaehlt zum
            # Key; Quelltextzeilen (4+ Leerzeichen), Carets und Notes nicht.
            current["parts"].append(line.strip())
    finish()
    return keys


def evaluate_mypy_output(text: str, budget: dict[str, Any], mypy_exit: int | None = None) -> list[str]:
    out = []
    if not SUMMARY.search(text):
        out.append("MyPy full run produced no summary (empty/truncated output)")
    if mypy_exit is not None and mypy_exit not in (0, 1):
        out.append(f"MyPy aborted abnormally (exit {mypy_exit})")
    allow = budget["allowlists"]["mypy_errors"]
    found = parse_mypy_output(text)
    for key, count in sorted(found.items()):
        baseline = allow.get(key, {}).get("count", 0)
        if count > baseline:
            out.append(f"new MyPy error: {key} ({count} > {baseline})")
    return out


def _router_import_marker(lines: list[str]) -> str:
    """Friert die exakte, genehmigte Router-Importmenge als sha256-Marker ein."""
    digest = hashlib.sha256(
        "\n".join(sorted(line.strip() for line in lines)).encode("utf-8")
    ).hexdigest()
    return f"sha256:{digest}"


def evaluate_router_imports(scan: dict[str, Any], budget: dict[str, Any]) -> list[str]:
    """N09-F01: Eingefroren zaehlen nur MARKIERTE Importe, nicht LOC-Wachstum.

    Jede bewusst genehmigte Importzeile steht als Marker (exakter Quelltext)
    im Budget. Neue, nicht markierte Importe zaehlen gegen den eingefrorenen
    Wert — ein Anheben des Ratchets allein macht den Gate nicht mehr gruen.
    """
    rule = budget["allowlists"]["router_imports_main"]
    lines = scan.get("router_import_lines_main")
    if lines is None:
        lines = [""] * int(scan.get("router_imports_main", 0))
    # A1/09-01: der Haerte-Fix. Ohne Marker zaehlte das Gate nur die Zeilen und
    # ein *Austausch* gegen einen anderen Router blieb gruen. Der Marker friert
    # die exakte, genehmigte Importmenge ein (Hash ueber die sortierten Zeilen);
    # jede neue/geaenderte Zeile ist sofort rot. `--emit-baseline` schreibt
    # denselben Hash ueber `_router_import_marker`, damit Emission und Pruefung
    # nie auseinanderlaufen koennen.
    #
    # 09-01: Achtung — ein FEHLENDER Marker wird hier bewusst nicht als Verstoss
    # gewertet. Der Marker wurde in 6454cc33 versehentlich entfernt; vorher galt
    # `router_imports_main.value` (356) als Zeilen-Ratchet. Diese Semantik bleibt
    # fuer ein Budget ohne Marker gueltig, damit `--report`/Einzelaufrufe mit
    # ausgeduennter Budget-Kopie nicht aus einem fremden Grund rot werden. Dass
    # das echte Repo-Budget den Marker traegt, sichert
    # `tests/test_fix_h3_gates.py::test_n09_f01_...` explizit ab.
    expected_marker = str(rule.get("marker") or "")
    if expected_marker.startswith("sha256:") and expected_marker != _router_import_marker(lines):
        return [
            "main.py router imports grew: die Importmenge weicht vom "
            f"eingefrorenen Marker ab ({len(lines)} Zeilen, erwartet "
            f"{expected_marker[:19]}…) — neue oder geaenderte Importzeilen "
            "brauchen einen Marker im Budget"
        ]
    approved = set(rule.get("approved", []))
    if approved or rule.get("marker"):
        relevant = [line for line in lines if line.strip() not in approved]
    else:
        relevant = list(lines)
    if len(relevant) > int(rule["value"]):
        return [
            f"main.py router imports grew: {len(relevant)} > {rule['value']} "
            "(neue Importe brauchen einen Marker im Budget)"
        ]
    return []


def evaluate_all(
    scan: dict[str, Any],
    budget: dict[str, Any],
    mypy_text: str | None = None,
    mypy_exit: int | None = None,
) -> list[str]:
    out = []
    out += evaluate_complexity(scan["complexity"], budget)
    out += evaluate_methods(scan["methods"], budget)
    out += evaluate_passthrough(scan["passthrough"], budget)
    out += evaluate_cycles(
        (tuple(x.split(" -> ")) for x in scan["cycles"]),
        budget,
        module_level={tuple(x.split(" -> ")) for x in scan["module_level_cycles"]},
    )
    out += evaluate_router_imports(scan, budget)
    out += evaluate_type_ignores(scan["type_ignores"], budget)
    out += list(scan.get("root_core_router_imports") or [])
    if mypy_text is not None:
        out += evaluate_mypy_output(mypy_text, budget, mypy_exit)
    return out


def emit_baseline(
    scan: dict[str, Any], mypy_text: str | None = None, limits: dict[str, Any] | None = None
) -> dict[str, Any]:
    # Nur echte Ausnahmen gehoeren in die Allowlist, nicht jeder Ist-Wert.
    limits = limits or load_budget()["limits"]
    max_complexity = limits["max_complexity_per_function"]
    max_methods = limits["max_methods_per_class"]
    baseline: dict[str, Any] = {
        "complexity": {k: v for k, v in sorted(scan["complexity"].items()) if v > max_complexity},
        "methods": {k: v for k, v in sorted(scan["methods"].items()) if v > max_methods},
        "passthrough": {"count": len(scan["passthrough"]), "sites": scan["passthrough"]},
        "cycles": {"pairs": scan["cycles"]},
        "router_imports_main": {
            "value": scan["router_imports_main"],
            "marker": _router_import_marker(scan.get("router_import_lines_main") or []),
        },
        "type_ignores": dict(sorted(scan["type_ignores"].items())),
        # 09-03: Der Scope ist Teil der Baseline. Ohne ihn konnte ein Full-Run
        # ueber eine geschrumpfte Dateiliste (oder ein abgebrochener Lauf) eine
        # Baseline mit zu wenigen Keys emittieren, die der Ratchet dann als
        # "keine neuen Fehler" liest.
        "mypy_files_scope": scan["mypy_files"],
    }
    if mypy_text is not None:
        baseline["mypy_errors"] = {
            key: {"count": count, "line": 0}
            for key, count in sorted(parse_mypy_output(mypy_text).items())
        }
    return baseline


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=str(ROOT))
    parser.add_argument("--budget", default=str(BUDGET_PATH))
    parser.add_argument("--mypy-output", help="Datei mit dem MyPy-Full-Run (pretty)")
    parser.add_argument("--mypy-exit", help="Datei mit dem Exit-Code des MyPy-Full-Runs")
    parser.add_argument("--mypy-files", action="store_true", help="Explizite Full-Run-Dateiliste ausgeben")
    parser.add_argument("--report", action="store_true", help="Scan als JSON ausgeben")
    parser.add_argument("--emit-baseline", action="store_true", help="Neue Baseline drucken")
    args = parser.parse_args(argv)

    if args.mypy_files:
        # Einzige SSOT fuer den Full-Run-Scope: CI und Ratchet pruefen exakt
        # dieselben Dateien (kein grep-Drift zwischen Step und Gate).
        print(" ".join(_tracked_py_files(Path(args.root), MYPY_PREFIXES)))
        return 0
    scan = scan_repository(args.root)
    if args.report:
        print(json.dumps(scan, indent=2, ensure_ascii=False, sort_keys=True))
        return 0
    mypy_text = Path(args.mypy_output).read_text(encoding="utf-8", errors="replace") if args.mypy_output else None
    if args.emit_baseline:
        limits = load_budget(args.budget)["limits"]
        print(json.dumps(emit_baseline(scan, mypy_text, limits), indent=2, ensure_ascii=False, sort_keys=True))
        return 0
    budget = load_budget(args.budget)
    mypy_exit = int(Path(args.mypy_exit).read_text(encoding="utf-8").strip()) if args.mypy_exit else None
    violations = evaluate_all(scan, budget, mypy_text, mypy_exit)
    notices = loc_notices(scan["loc"], budget)
    if notices:
        print(
            f"HINWEIS: {len(notices)} Dateien ueber "
            f"{budget['limits']['loc_notice_per_module']} Zeilen (nicht rot), "
            f"laengste: {', '.join(notices[:3])}"
        )
    if violations:
        print(f"ARCH-BUDGET: {len(violations)} Verstoesse (Baseline {budget['baseline_date']}):")
        for item in violations:
            print(f"  FAIL {item}")
        return 1
    print(
        f"ARCH-BUDGET OK: {len(scan['loc'])} Module, {len(scan['complexity'])} Funktionen, "
        f"{len(scan['cycles'])} ratchetierte Zyklen, "
        f"{len(scan['passthrough'])} Passthrough-Handler, "
        f"{len(scan['type_ignores'])} Dateien mit type-ignore, "
        f"main.py {scan['router_imports_main']} Router-Imports."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
