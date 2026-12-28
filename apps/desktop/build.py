"""Baut die Archon-Desktop-App für Windows, Linux und macOS.

Gebaut wird für das eigene System. Der Windows-Installer entsteht auch unter Linux.
Voraussetzungen: uv, Node, Rust, dazu je Ziel
    windows   NSIS (unter Linux zusätzlich mingw-w64)
    linux     libwebkit2gtk-4.1-dev
    macos     Xcode-Befehlszeilenwerkzeuge, nur Apple-Prozessoren

    python apps/desktop/build.py                              # alles bauen
    python apps/desktop/build.py --ziel windows               # für ein anderes System
    python apps/desktop/build.py programm python              # nur einzelne Schritte
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TAURI = ROOT / "apps" / "desktop" / "src-tauri"
BUNDLE = TAURI / "paket"


@dataclass(frozen=True)
class Target:
    rust: str
    python: str
    wheels: str
    bundles: str


TARGETS = {
    "windows": Target("x86_64-pc-windows-msvc" if os.name == "nt" else "x86_64-pc-windows-gnu",
                      "windows-x86_64-none", "x86_64-pc-windows-msvc", "nsis"),
    "linux": Target("x86_64-unknown-linux-gnu", "linux-x86_64-gnu", "x86_64-manylinux_2_28", "deb,rpm"),
    # Für Intel-Macs gibt es cryptography nicht mehr fertig gebaut.
    "macos": Target("aarch64-apple-darwin", "macos-aarch64-none", "aarch64-apple-darwin", "app,dmg"),
}
HOST = {"win32": "windows", "darwin": "macos"}.get(sys.platform, "linux")

FOLDERS = ("archon", "backend", "utils", "plugins", "archon-nexus", "config", "scripts",
           "static", "templates", "tools", "views", "souls", ".agents/skills")
ROOT_FILES = ("agent_profiles.json", "agents.json", "roles.json", "settings.json",
              "prompt_studio_catalog.json", "hermes_skills_index.json", "LICENSE",
              "THIRD_PARTY_LICENSES.md")


def run(*cmd: str, cwd: Path = ROOT, **kwargs) -> None:
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, cwd=cwd, check=True, **kwargs)


def version() -> str:
    match = re.search(r'^version\s*=\s*"([^"]+)"', (ROOT / "pyproject.toml").read_text(encoding="utf-8"), re.M)
    if not match:
        raise SystemExit("Keine Version in pyproject.toml gefunden")
    raw = match.group(1).strip()
    parts = raw.split(".")
    if len(parts) == 4 and all(p.isdigit() for p in parts):
        return f"{parts[0]}.{parts[1]}.{parts[2]}+{parts[3]}"
    return raw


def build_program(_: Target) -> None:
    """Stellt das Programm nur aus Dateien im Git-Stand zusammen, nie aus Laufzeitdaten."""
    target = BUNDLE / "programm"
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    listed = set(subprocess.run(["git", "ls-tree", "-rz", "--name-only", "HEAD"], cwd=ROOT, check=True,
                                capture_output=True).stdout.decode("utf-8").split("\0"))
    root_py = sorted(f for f in listed if "/" not in f and f.endswith(".py"))
    existing_roots = [f for f in ROOT_FILES if f in listed]
    existing_folders = [d for d in FOLDERS if any(f.startswith(d + "/") for f in listed)]
    archive_specs = [*existing_folders, *existing_roots, *root_py]
    archive = subprocess.run(["git", "archive", "--format=tar", "HEAD", "--", *archive_specs], cwd=ROOT, check=True,
                             capture_output=True).stdout
    subprocess.run(["tar", "-xf", "-", "-C", str(target)], input=archive, check=True)
    npm = shutil.which("npm") or "npm"
    run(npm, "ci", "--silent", cwd=ROOT / "ui")
    run(npm, "run", "build", cwd=ROOT / "ui")
    shutil.copytree(ROOT / "ui" / "dist", target / "ui" / "dist")
    digest = hashlib.sha256()
    for path in sorted(p for p in target.rglob("*") if p.is_file()):
        digest.update(path.relative_to(target).as_posix().encode() + b"\0" + path.read_bytes())
    (target / ".bau").write_text(digest.hexdigest()[:16], encoding="utf-8")
    shutil.copy2(ROOT / "apps" / "desktop" / "server" / "archon_desktop.py", BUNDLE / "archon_desktop.py")


def build_python(goal: Target) -> None:
    target = BUNDLE / "python"
    shutil.rmtree(target, ignore_errors=True)
    cache = TAURI / "target" / "python"
    run("uv", "python", "install", f"cpython-3.13-{goal.python}",
        env={**os.environ, "UV_PYTHON_INSTALL_DIR": str(cache)})
    found = [p for p in cache.glob(f"cpython-3.13.*-{goal.python}") if p.is_dir()]
    shutil.copytree(max(found, key=lambda p: int(p.name.split("-")[1].split(".")[2])), target,
                    symlinks="windows" not in goal.python, ignore_dangling_symlinks=True)
    if "windows" in goal.python:
        library = target / "Lib"
        surplus = ["tcl", "include", "libs"]
    else:
        library = target / "lib" / "python3.13"
        surplus = ["include", "share", *(p.relative_to(target).as_posix() for p in (target / "lib").glob("*")
                                         if re.match(r"(itcl|tcl|tk|thread|libtcl|libtk|pkgconfig)", p.name))]
        # Eine echte Datei statt Verweisen: Die Paketformate behandeln Verweise verschieden.
        program = (target / "bin" / "python3.13").read_bytes()
        shutil.rmtree(target / "bin")
        (target / "bin").mkdir()
        (target / "bin" / "python3").write_bytes(program)
        (target / "bin" / "python3").chmod(0o755)
    packages = library / "site-packages"
    run("uv", "pip", "install", "--quiet", "--python-platform", goal.wheels, "--python-version", "3.13",
        "--only-binary", ":all:", "--target", str(packages), "-r", "requirements.lock.txt")
    # Ohne mitgelieferten Browser ist Playwright (113 MB) nutzlos; der Aufrufer meldet es als fehlend.
    for unused in (*(target / name for name in surplus),
                   *(library / name for name in ("test", "idlelib", "tkinter", "ensurepip")),
                   *(packages / name for name in ("bin", "pip", "playwright"))):
        if unused.is_dir():
            shutil.rmtree(unused)
        else:
            unused.unlink(missing_ok=True)


def build_installer(goal: Target) -> None:
    override = json.dumps({"version": version()})
    npx = shutil.which("npx") or "npx"
    run(npx, "--yes", "@tauri-apps/cli@2.13.1", "build", "--target", goal.rust, "--bundles", goal.bundles,
        "--config", override, cwd=TAURI)
    for installer in (TAURI / "target" / goal.rust / "release" / "bundle").glob("*/*"):
        if installer.suffix in {".exe", ".deb", ".rpm", ".dmg"}:
            print(installer, f"{installer.stat().st_size / 1e6:.0f} MB")


STEPS = {"programm": build_program, "python": build_python, "installer": build_installer}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("steps", nargs="*", metavar="Schritt", help=", ".join(STEPS))
    parser.add_argument("--ziel", choices=TARGETS, default=HOST)
    args = parser.parse_args()
    chosen = args.steps or list(STEPS)
    if unknown := set(chosen) - set(STEPS):
        parser.error(f"unbekannt: {', '.join(sorted(unknown))}")
    for name, step in STEPS.items():
        if name in chosen:
            step(TARGETS[args.ziel])
