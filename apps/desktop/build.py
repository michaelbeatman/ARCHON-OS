"""Baut den Windows-Installer der Archon-Desktop-App, auch unter Linux.

Voraussetzungen: uv, Node, Rust und NSIS (unter Linux zusätzlich mingw-w64).

    python apps/desktop/build.py                    # alles bauen
    python apps/desktop/build.py programm python    # nur einzelne Schritte
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TAURI = ROOT / "apps" / "desktop" / "src-tauri"
BUNDLE = TAURI / "paket"
PYTHON = "cpython-3.13-windows-x86_64-none"
TARGET = "x86_64-pc-windows-gnu" if os.name != "nt" else "x86_64-pc-windows-msvc"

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
    return match.group(1)


def build_program() -> None:
    """Stellt das Programm nur aus Dateien im Git-Stand zusammen, nie aus Laufzeitdaten."""
    target = BUNDLE / "programm"
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    listed = subprocess.run(["git", "ls-tree", "-rz", "--name-only", "HEAD"], cwd=ROOT, check=True,
                            capture_output=True).stdout.decode("utf-8").split("\0")
    wanted = [f for f in listed if f in ROOT_FILES or f.startswith(tuple(d + "/" for d in FOLDERS))
              or ("/" not in f and f.endswith(".py"))]
    archive = subprocess.run(["git", "archive", "--format=tar", "HEAD", "--", *wanted], cwd=ROOT, check=True,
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


def build_python() -> None:
    target = BUNDLE / "python"
    shutil.rmtree(target, ignore_errors=True)
    cache = TAURI / "target" / "python"
    run("uv", "python", "install", PYTHON, env={**os.environ, "UV_PYTHON_INSTALL_DIR": str(cache)})
    found = [p for p in cache.glob("cpython-3.13.*-windows-x86_64-none") if p.is_dir()]
    shutil.copytree(max(found, key=lambda p: int(p.name.split("-")[1].split(".")[2])), target,
                    ignore_dangling_symlinks=True)  # "python" zeigt auf einen Unix-Pfad
    for unused in ("tcl", "include", "libs", "Lib/test", "Lib/idlelib", "Lib/tkinter", "Lib/ensurepip"):
        shutil.rmtree(target / unused, ignore_errors=True)
    run("uv", "pip", "install", "--quiet", "--python-platform", "x86_64-pc-windows-msvc", "--python-version", "3.13",
        "--only-binary", ":all:", "--target", str(target / "Lib" / "site-packages"), "-r", "requirements.lock.txt")
    # Ohne mitgelieferten Browser ist Playwright (113 MB) nutzlos; der Aufrufer meldet es als fehlend.
    for unused in ("bin", "pip", "playwright"):
        shutil.rmtree(target / "Lib" / "site-packages" / unused, ignore_errors=True)


def build_installer() -> None:
    number = version()
    override = json.dumps({"version": number})
    npx = shutil.which("npx") or "npx"
    run(npx, "--yes", "@tauri-apps/cli@2.13.1", "build", "--target", TARGET, "--bundles", "nsis",
        "--config", override, cwd=TAURI)
    for installer in (TAURI / "target" / TARGET / "release" / "bundle" / "nsis").glob("*.exe"):
        print(installer, f"{installer.stat().st_size / 1e6:.0f} MB")


STEPS = {"programm": build_program, "python": build_python, "installer": build_installer}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("steps", nargs="*", metavar="Schritt", help=", ".join(STEPS))
    chosen = parser.parse_args().steps or list(STEPS)
    if unknown := set(chosen) - set(STEPS):
        parser.error(f"unbekannt: {', '.join(sorted(unknown))}")
    for name, step in STEPS.items():
        if name in chosen:
            step()
