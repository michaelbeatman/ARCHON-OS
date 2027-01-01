"""ARCX-Bausteine fuer schlanke Programme, die Archon bei Bedarf selbst installiert.

Woher die Programme kommen, steht in ``slim_install.py``. Geladenes liegt in einem eigenen Ordner unter ``data/tools``. Gearbeitet wird in einem Unterprozess ohne Archons Schluessel (``slim_worker.py``).
"""
from __future__ import annotations

import asyncio
import json
import sys
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping

from backend.arcx_connectors import ConnectorError, Inputs
from backend.arcx_local import guarded, slim_install

_HERE = Path(__file__).resolve().parent
_WORKER = _HERE / "slim_worker.py"
TOOLS = slim_install.TOOLS
_MAX_OUTPUT = 100_000
_INSTALL_LOCK = asyncio.Lock()


def _tools_dir() -> Path:
    from backend.arcx_loader import WORKSPACE_DIR

    return WORKSPACE_DIR / "data" / "tools"


def installed(tool: str) -> bool:
    return slim_install.installed(tool, _tools_dir())


async def _process(argv: List[str], cwd: str, timeout: float, stdin: bytes = b"") -> tuple[int, str, str]:
    from backend.arcx_harness import foreign_process_env

    proc = await asyncio.create_subprocess_exec(
        *argv, cwd=cwd, env=foreign_process_env({
        "LIGHTPANDA_DISABLE_TELEMETRY": "true", "OFFICECLI_SKIP_UPDATE": "1", "OFFICECLI_NO_AUTO_RESIDENT": "1",
        "DOTNET_SYSTEM_GLOBALIZATION_INVARIANT": "1"}), stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        out, err = await asyncio.wait_for(proc.communicate(stdin), timeout=timeout)
    except (asyncio.TimeoutError, asyncio.CancelledError):
        proc.kill()
        await proc.wait()
        raise ConnectorError("CONNECTOR_TIMEOUT", "Das Programm ist in der erlaubten Zeit nicht fertig geworden.")
    return proc.returncode or 0, out.decode("utf-8", errors="replace"), err.decode("utf-8", errors="replace")


async def install(tool: str) -> None:
    """Laedt das Programm einmalig. Nur Dateien, deren Pruefsumme hier festgeschrieben ist."""
    if tool not in TOOLS:
        raise ConnectorError("INPUT_INVALID", f"Unbekanntes Programm: {tool}")
    async with _INSTALL_LOCK:
        if installed(tool):
            return
        from backend.arcx_feed_reader import strict_privacy

        if strict_privacy():
            raise ConnectorError("PRIVACY_BLOCKED", "Strenger Datenschutz ist aktiv. Es wurde nichts heruntergeladen.")
        try:
            await slim_install.install_into(tool, _tools_dir() / tool, _process, asyncio.to_thread)
        except OSError as exc:
            raise ConnectorError("INSTALL_FAILED", f"Installation von {tool} fehlgeschlagen: {exc}") from exc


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


def _need(given: Inputs, key: str) -> str:
    value = given.text(key)
    if not value:
        raise ConnectorError("INPUT_INVALID", f"{key} fehlt.")
    return value


def _source(inputs: Mapping[str, Any], key: str = "source") -> str:
    value = str(inputs.get(key) or "")
    if not value.strip():
        raise ConnectorError("INPUT_INVALID", f"{key} fehlt.")
    return value


def _model(settings: Mapping[str, Any]) -> str:
    raw = str(settings.get("model_path") or "").strip()
    if not raw:
        raise ConnectorError("MODEL_MISSING", "In den Einstellungen des Bausteins fehlt model_path, die Modelldatei in einem freigegebenen Ordner.")
    return str(_workspace_path(raw))


def _file_job(given: Inputs) -> Dict[str, Any]:
    return {"file": str(given.file())}


def _search_job(tool: str, given: Inputs) -> Dict[str, Any]:
    job = {"path": str(_workspace_path(_need(given, "path"), directory=True)), "pattern": _need(given, "pattern")}
    return {**job, "language": given.text("language")} if tool == "ast-grep" else job


def _image_job(given: Inputs, out: Callable[[str], str]) -> Dict[str, Any]:
    kind = (given.text("format") or "webp").lower()
    width = given.text("width") or "0"
    if kind not in ("webp", "png", "jpg") or not width.isdigit() or int(width) > 20_000:
        raise ConnectorError("INPUT_INVALID", "format ist webp, png oder jpg, width eine Zahl bis 20000.")
    return {**_file_job(given), "width": int(width), "output": out(kind)}


def _job(tool: str, inputs: Mapping[str, Any], folder: str, settings: Mapping[str, Any]) -> Dict[str, Any]:
    """Prueft die Eingaben und baut den Auftrag fuer den Unterprozess."""
    given = Inputs(inputs)
    stem = f"{tool}_{uuid.uuid4().hex[:8]}"

    def out(suffix: str) -> str:
        return str(Path(folder) / f"{stem}.{suffix}")

    builders = {
        "duckdb": lambda: {**_file_job(given), "query": given.text("query") or "SELECT * FROM daten LIMIT 50"},
        "ripgrep": lambda: _search_job(tool, given),
        "ast-grep": lambda: _search_job(tool, given),
        "typst": lambda: {"source": _source(inputs), "output": out("pdf")},
        "d2": lambda: {"source": _source(inputs), "output": out("svg")},
        "sculta": lambda: {"source": _source(inputs), "output": out("glb"), "preview": out("png")},
        "clipen": lambda: {"source": _source(inputs), "output": out("svg")},
        "markitdown": lambda: {**_file_job(given), "output": out("md")},
        "libvips": lambda: _image_job(given, out),
        "qsv": lambda: {**_file_job(given), "command": given.text("command") or "stats", "column": given.text("column")},
        "officecli": lambda: {**_file_job(given), "mode": given.text("mode") or "text"},
        "rtk": lambda: {"path": str(_workspace_path(_need(given, "path"), directory=True)), "command": given.text("command") or "read"},
        "llama-cpp": lambda: {"prompt": _source(inputs, "prompt"), "model": _model(settings), "tokens": int(settings.get("max_tokens") or 256)},
        "whisper": lambda: {**_file_job(given), "model": _model(settings), "language": given.text("language") or "de"},
        "piper": lambda: {"text": _source(inputs, "text"), "model": _model(settings), "output": out("wav")},
        "trafilatura": lambda: {"url": _public_url(given.text("url"))},
        "lightpanda": lambda: {"url": _public_url(given.text("url"))},
        "obscura": lambda: {"url": _public_url(given.text("url"))},
        "agent-browser": lambda: {"url": _public_url(given.text("url")), "session": stem},
    }
    if tool not in builders:
        raise ConnectorError("INPUT_INVALID", f"Unbekanntes Programm: {tool}")
    return builders[tool]()


async def run_tool(tool: str, job: Mapping[str, Any], folder: str, timeout: float) -> Dict[str, Any]:
    if tool in slim_install.BUILT:
        where = str(slim_install.built_program(tool))
    else:
        await install(tool)
        where = str(_tools_dir() / tool)
    code, out, err = await _process([sys.executable, "-I", str(_WORKER), tool, where], folder, timeout, json.dumps(job).encode())
    if code:
        raise ConnectorError("CONNECTOR_FAILED", f"{tool}: {(err or out).strip()[-600:] or f'Fehlercode {code}'}")
    return json.loads(out)


async def _run(tool: str, inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    job = _job(tool, inputs, folder, settings)
    if tool == "trafilatura":
        job["page"] = await _fetch(job["url"])
    result = await run_tool(tool, job, folder, max(30.0, float(node.get("timeout_sec") or 120) - 5))
    result["content"] = str(result.get("content") or "")[:_MAX_OUTPUT]
    return result


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_run(str(settings.get("tool") or ""), inputs, settings, artifact_dir, node))
