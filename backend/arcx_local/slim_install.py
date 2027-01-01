"""Installiert die schlanken Programme: PyPI-Pakete und einzelne Dateien, jeweils nur mit passender Pruefsumme.

Drei Programmsorten: ``slim_locks/<name>.txt`` (PyPI), ``slim_downloads.json`` (Dateien aus npm, Docker Hub und PyPI)
und ``BUILT``, die das Docker-Image aus festen Quellstaenden baut (Dockerfile, Stufe ``slim-build``).
"""
from __future__ import annotations

import hashlib
import json
import os
import platform
import shutil
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List

from backend.arcx_connectors import ConnectorError

_HERE = Path(__file__).resolve().parent
LOCKS = _HERE / "slim_locks"
DOWNLOADS: Dict[str, Any] = json.loads((_HERE / "slim_downloads.json").read_text(encoding="utf-8"))
# Baustein -> Programm, das im Image liegt
BUILT = {"clipen": "clipen", "llama-cpp": "llama-completion", "qsv": "qsvlite", "rtk": "rtk", "sculta": "sculta"}
TOOLS = tuple(sorted({p.stem for p in LOCKS.glob("*.txt")} | set(DOWNLOADS) | set(BUILT)))


def built_program(tool: str) -> Path:
    folder = os.environ.get("ARCHON_SLIM_BIN") or "/opt/slim/bin"
    path = Path(folder) / BUILT[tool]
    if not path.is_file():
        raise ConnectorError(
            "NOT_INSTALLED", f"{tool} fehlt in diesem Image. Neu bauen mit ARCHON_WITH_SLIM_TOOLS=1 (docker compose build).")
    return path


def _stamp(tool: str) -> str:
    lock = LOCKS / f"{tool}.txt"
    parts = (lock.read_bytes() if lock.is_file() else b"") + json.dumps(DOWNLOADS.get(tool), sort_keys=True).encode()
    return hashlib.sha256(parts).hexdigest()


def installed(tool: str, root: Path) -> bool:
    stamp = root / tool / ".stamp"
    return tool in BUILT or (stamp.is_file() and stamp.read_text() == _stamp(tool))


def _open(entry: Dict[str, Any]) -> Any:
    headers = {"User-Agent": "Archon-OS"}
    if entry.get("docker"):
        auth = f"https://auth.docker.io/token?service=registry.docker.io&scope=repository:{entry['docker']}:pull"
        with urllib.request.urlopen(auth, timeout=30) as resp:  # noqa: S310 - feste https-Adresse
            headers["Authorization"] = f"Bearer {json.load(resp)['token']}"
    return urllib.request.urlopen(urllib.request.Request(entry["url"], headers=headers), timeout=300)  # noqa: S310


def fetch(entry: Dict[str, Any], target: Path) -> None:
    """Laedt ein Archiv, prueft die Pruefsumme und holt nur die genannten Dateien heraus."""
    if not entry["url"].startswith("https://"):
        raise ConnectorError("INSTALL_FAILED", "Nur https-Adressen sind erlaubt.")
    with tempfile.NamedTemporaryFile(dir=target) as blob:
        digest = hashlib.sha256()
        with _open(entry) as resp:
            while chunk := resp.read(1 << 20):
                digest.update(chunk)
                blob.write(chunk)
        blob.flush()
        if digest.hexdigest() != entry["sha256"]:
            raise ConnectorError("INSTALL_FAILED", "Die Prüfsumme der heruntergeladenen Datei stimmt nicht.")
        if entry.get("raw"):
            path = target / entry["raw"]
            path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(blob.name, path)
            path.chmod(0o755)
            return
        with tarfile.open(blob.name) as archive:
            for member in archive:
                name = member.name.removeprefix("./")
                dest = entry.get("files", {}).get(name)
                for prefix, into in entry.get("tree", {}).items():
                    if name.startswith(prefix):
                        dest = into + name[len(prefix):]
                if not dest or not member.isfile():
                    continue
                path = target / dest
                if not path.resolve().is_relative_to(target.resolve()):
                    raise ConnectorError("INSTALL_FAILED", "Das Archiv enthält einen unerlaubten Pfad.")
                path.parent.mkdir(parents=True, exist_ok=True)
                source = archive.extractfile(member)
                assert source is not None  # isfile() ist oben geprueft
                with source, open(path, "wb") as out:
                    shutil.copyfileobj(source, out)
                if dest.startswith("bin/"):
                    path.chmod(0o755)


async def install_into(tool: str, target: Path, process: Callable[..., Awaitable[tuple]], in_thread: Callable[..., Awaitable[None]]) -> None:
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    try:
        lock = LOCKS / f"{tool}.txt"
        if lock.is_file():
            code, _out, err = await process(
                [sys.executable, "-m", "pip", "install", "--quiet", "--no-cache-dir", "--require-hashes", "--no-deps",
                 "--only-binary=:all:", "--target", str(target), "-r", str(lock)], str(target), 900)
            if code:
                raise ConnectorError("INSTALL_FAILED", f"Installation von {tool} fehlgeschlagen: {err.strip()[-400:]}")
        machine = {"amd64": "x86_64", "arm64": "aarch64"}.get(platform.machine().lower(), platform.machine().lower())
        entries: List[Dict[str, Any]] = (DOWNLOADS.get(tool) or {}).get(machine) or []
        if tool in DOWNLOADS and not entries:
            raise ConnectorError("INSTALL_FAILED", f"{tool} gibt es nicht für {machine}.")
        for entry in entries:
            await in_thread(fetch, entry, target)
        (target / ".stamp").write_text(_stamp(tool))
    except BaseException:
        shutil.rmtree(target, ignore_errors=True)
        raise
