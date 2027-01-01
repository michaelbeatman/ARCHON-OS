"""ARCX-Bausteine fuer schlanke Programme, die Archon bei Bedarf selbst installiert.

Jedes Programm kommt von PyPI, mit festen Versionen und Pruefsummen (``slim_locks/``), in einen eigenen Ordner
unter ``data/tools``. Gearbeitet wird in einem Unterprozess ohne Archons Schluessel (``slim_worker.py``).
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import shutil
import sys
import uuid
from pathlib import Path
from typing import Any, Dict, List, Mapping

from backend.arcx_connectors import ConnectorError, Inputs
from backend.arcx_local import guarded

_HERE = Path(__file__).resolve().parent
_LOCKS = _HERE / "slim_locks"
_WORKER = _HERE / "slim_worker.py"
TOOLS = tuple(sorted(p.stem for p in _LOCKS.glob("*.txt")))
_MAX_OUTPUT = 100_000
_INSTALL_LOCK = asyncio.Lock()


def _tools_dir() -> Path:
    from backend.arcx_loader import WORKSPACE_DIR

    return WORKSPACE_DIR / "data" / "tools"


def installed(tool: str) -> bool:
    stamp = _tools_dir() / tool / ".lock-sha256"
    return stamp.is_file() and stamp.read_text() == hashlib.sha256((_LOCKS / f"{tool}.txt").read_bytes()).hexdigest()


async def _process(argv: List[str], cwd: str, timeout: float, stdin: bytes = b"") -> tuple[int, str, str]:
    from backend.arcx_harness import foreign_process_env

    proc = await asyncio.create_subprocess_exec(
        *argv, cwd=cwd, env=foreign_process_env({"LIGHTPANDA_DISABLE_TELEMETRY": "true"}), stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        out, err = await asyncio.wait_for(proc.communicate(stdin), timeout=timeout)
    except (asyncio.TimeoutError, asyncio.CancelledError):
        proc.kill()
        await proc.wait()
        raise ConnectorError("CONNECTOR_TIMEOUT", "Das Programm ist in der erlaubten Zeit nicht fertig geworden.")
    return proc.returncode or 0, out.decode("utf-8", errors="replace"), err.decode("utf-8", errors="replace")


async def install(tool: str) -> None:
    """Laedt das Programm einmalig. Nur Pakete, deren Pruefsumme in der Sperrdatei steht."""
    if tool not in TOOLS:
        raise ConnectorError("INPUT_INVALID", f"Unbekanntes Programm: {tool}")
    async with _INSTALL_LOCK:
        if installed(tool):
            return
        from backend.arcx_feed_reader import strict_privacy

        if strict_privacy():
            raise ConnectorError("PRIVACY_BLOCKED", "Strenger Datenschutz ist aktiv. Es wurde nichts heruntergeladen.")
        lock = _LOCKS / f"{tool}.txt"
        target = _tools_dir() / tool
        shutil.rmtree(target, ignore_errors=True)
        target.mkdir(parents=True)
        code, _out, err = await _process(
            [sys.executable, "-m", "pip", "install", "--quiet", "--no-cache-dir", "--require-hashes", "--no-deps",
             "--only-binary=:all:", "--target", str(target), "-r", str(lock)], str(target), 900)
        if code:
            shutil.rmtree(target, ignore_errors=True)
            raise ConnectorError("INSTALL_FAILED", f"Installation von {tool} fehlgeschlagen: {err.strip()[-400:]}")
        (target / ".lock-sha256").write_text(hashlib.sha256(lock.read_bytes()).hexdigest())


def _workspace_path(raw: str, *, directory: bool = False) -> Path:
    from backend.arcx_harness import workspace_roots
    from utils.path_jail import PathJailError, safe_path_within

    try:
        path = Path(safe_path_within(str(raw or "").strip(), workspace_roots(), must_exist=True, allow_dirs=directory))
    except PathJailError as exc:
        raise ConnectorError("INPUT_INVALID", f"Der Pfad ist nicht erlaubt: {exc}") from exc
    return path


def _public_url(raw: str) -> str:
    from backend.arcx_local.blood_browser import _public

    return _public(raw)


async def _fetch(url: str) -> str:
    """Holt die Seite mit Archons Adresspruefung (keine inneren Netze, keine Weiterleitungen)."""
    from utils.safe_http import safe_http_request

    try:
        status, _headers, raw = await asyncio.to_thread(
            safe_http_request, url, headers={"User-Agent": "Archon-OS"}, timeout=30.0, max_bytes=5_000_000, public_only=True)
    except Exception as exc:
        raise ConnectorError("PAGE_FAILED", f"Die Seite ließ sich nicht laden: {exc}") from exc
    if not 200 <= status < 300:
        raise ConnectorError("PAGE_FAILED", f"Die Seite antwortet mit HTTP {status}.")
    return raw.decode("utf-8", errors="replace")


def _job(tool: str, inputs: Mapping[str, Any], folder: str) -> Dict[str, Any]:
    """Prueft die Eingaben und baut den Auftrag fuer den Unterprozess."""
    given = Inputs(inputs)
    stem = f"{tool}_{uuid.uuid4().hex[:8]}"
    if tool == "duckdb":
        return {"file": str(given.file()), "query": given.text("query") or "SELECT * FROM daten LIMIT 50"}
    if tool in ("ripgrep", "ast-grep"):
        pattern = given.text("pattern")
        if not pattern:
            raise ConnectorError("INPUT_INVALID", "Bitte ein Suchmuster als pattern angeben.")
        job = {"path": str(_workspace_path(given.text("path"), directory=True)), "pattern": pattern}
        return {**job, "language": given.text("language")} if tool == "ast-grep" else job
    if tool == "typst":
        source = str(inputs.get("source") or "")
        if not source.strip():
            raise ConnectorError("INPUT_INVALID", "Bitte den Typst-Text als source angeben.")
        return {"source": source, "output": str(Path(folder) / f"{stem}.pdf")}
    if tool == "trafilatura":
        return {"url": _public_url(given.text("url"))}
    if tool == "markitdown":
        return {"file": str(given.file()), "output": str(Path(folder) / f"{stem}.md")}
    return {"url": _public_url(given.text("url"))}


async def run_tool(tool: str, job: Mapping[str, Any], folder: str, timeout: float) -> Dict[str, Any]:
    await install(tool)
    code, out, err = await _process(
        [sys.executable, "-I", str(_WORKER), tool, str(_tools_dir() / tool)], folder, timeout, json.dumps(job).encode())
    if code:
        raise ConnectorError("CONNECTOR_FAILED", f"{tool}: {(err or out).strip()[-600:] or f'Fehlercode {code}'}")
    return json.loads(out)


async def _run(tool: str, inputs: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    job = _job(tool, inputs, folder)
    if tool == "trafilatura":
        job["page"] = await _fetch(job["url"])
    result = await run_tool(tool, job, folder, max(30.0, float(node.get("timeout_sec") or 120) - 5))
    result["content"] = str(result.get("content") or "")[:_MAX_OUTPUT]
    return result


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_run(str(settings.get("tool") or ""), inputs, artifact_dir, node))
