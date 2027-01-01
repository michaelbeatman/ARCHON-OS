"""ARCX-Bausteine fuer schlanke Programme, die Archon bei Bedarf selbst installiert.

Woher die Programme kommen, steht in ``slim_install.py``. Geladenes liegt in einem eigenen Ordner unter ``data/tools``. Gearbeitet wird in einem Unterprozess ohne Archons Schluessel (``slim_worker.py``).
"""
from __future__ import annotations

import asyncio
import json
import shutil
import sys
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional
from urllib.parse import urlsplit

from backend.arcx_connectors import ConnectorError, Inputs
from backend.arcx_local import guarded, slim_index, slim_install

_HERE = Path(__file__).resolve().parent
_WORKER = _HERE / "slim_worker.py"
TOOLS = slim_install.TOOLS
_MAX_OUTPUT = 100_000
_INSTALL_LOCK = asyncio.Lock()
# Programme, die das System mitbringen muss (Docker-Image mit ARCHON_WITH_SLIM_TOOLS=1)
_SYSTEM_PROGRAMS = {"ocrmypdf": ("tesseract", "gs")}
_VIDEO_HOSTS = ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be")


def _tools_dir() -> Path:
    from backend.arcx_loader import WORKSPACE_DIR

    return WORKSPACE_DIR / "data" / "tools"


def installed(tool: str) -> bool:
    return slim_install.installed(tool, _tools_dir())


async def _process(argv: List[str], cwd: str, timeout: float, stdin: bytes = b"", *, tmp: str = "") -> tuple[int, str, str]:
    from backend.arcx_harness import foreign_process_env

    proc = await asyncio.create_subprocess_exec(
        *argv, cwd=cwd, env=foreign_process_env({
        "LIGHTPANDA_DISABLE_TELEMETRY": "true", "OFFICECLI_SKIP_UPDATE": "1", "OFFICECLI_NO_AUTO_RESIDENT": "1",
        "DOTNET_SYSTEM_GLOBALIZATION_INVARIANT": "1", **({"TMPDIR": tmp} if tmp else {})}), stdin=asyncio.subprocess.PIPE,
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
            # Was ein frueheres Update beiseitegelegt hat, ist jetzt aelter als Archons eigene Version.
            shutil.rmtree(_tools_dir() / ".alt" / tool, ignore_errors=True)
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


def _video_job(given: Inputs) -> Dict[str, Any]:
    url = _public_url(given.text("url"))
    language = given.text("language") or "de"
    if urlsplit(url).hostname not in _VIDEO_HOSTS:
        raise ConnectorError("INPUT_INVALID", "Nur Adressen von YouTube sind erlaubt.")
    if not language.replace("-", "").isalnum():
        raise ConnectorError("INPUT_INVALID", "language ist ein Sprachkürzel wie de oder en.")
    return {"url": url, "language": language}


def _pdf_job(given: Inputs, out: Callable[[str], str]) -> Dict[str, Any]:
    action = (given.text("action") or "info").lower()
    job: Dict[str, Any] = {**_file_job(given), "action": action, "password": given.text("password"), "output": out("pdf")}
    if action == "merge":
        job["second"] = str(_workspace_path(_need(given, "second_path")))
    elif action == "split":
        first, _, last = _need(given, "pages").partition("-")
        last = last or first
        if not (first.isdigit() and last.isdigit() and 1 <= int(first) <= int(last)):
            raise ConnectorError("INPUT_INVALID", "pages ist eine Seite oder ein Bereich wie 2-5.")
        job["pages"] = [int(first), int(last)]
    elif action not in ("info", "decrypt"):
        raise ConnectorError("INPUT_INVALID", "action ist info, merge, split oder decrypt.")
    return job


def _ocr_job(given: Inputs, out: Callable[[str], str]) -> Dict[str, Any]:
    language = given.text("language") or "deu"
    if not language.replace("+", "").replace("_", "").isalpha():
        raise ConnectorError("INPUT_INVALID", "language ist ein Tesseract-Kürzel wie deu, eng oder deu+eng.")
    return {**_file_job(given), "language": language, "output": out("pdf"), "text": out("txt")}


def _vector_job(given: Inputs, settings: Mapping[str, Any]) -> Dict[str, Any]:
    action = (given.text("action") or "search").lower()
    job: Dict[str, Any] = {"action": action, "limit": min(given.limit(), 50),
                           "model": str(settings.get("embed_model") or "").strip(),
                           "database": str(_tools_dir().parent / "slim_index" / "index.db")}
    if action == "index":
        job["folder"] = str(_workspace_path(_need(given, "path"), directory=True))
    elif action == "search":
        job["query"] = _need(given, "query")
    else:
        raise ConnectorError("INPUT_INVALID", "action ist index oder search.")
    return job


def _backup_job(given: Inputs, settings: Mapping[str, Any]) -> Dict[str, Any]:
    action = (given.text("action") or "snapshots").lower()
    repository = str(settings.get("repository") or "").strip()
    # Ein Doppelpunkt hiesse sftp:, s3:, rest: oder rclone:, also Ziele ausserhalb dieses Rechners.
    if not repository.startswith("/") or ":" in repository:
        raise ConnectorError("SETUP_MISSING", "In den Einstellungen fehlt repository, ein lokaler Ordner für die Sicherung.")
    job = {"action": action, "repository": repository}
    if action == "backup":
        job["path"] = str(_workspace_path(_need(given, "path"), directory=True))
    return job


_PANDOC_FROM = {".docx": "docx", ".odt": "odt", ".md": "markdown", ".txt": "markdown", ".html": "html", ".htm": "html", ".rst": "rst"}
_PANDOC_TO = {"md": "gfm", "docx": "docx", "odt": "odt", "html": "html", "txt": "plain"}


def _document_job(given: Inputs, out: Callable[[str], str]) -> Dict[str, Any]:
    job = _file_job(given)
    source = _PANDOC_FROM.get(Path(job["file"]).suffix.lower())
    kind = (given.text("format") or "md").lower()
    if not source or kind not in _PANDOC_TO:
        raise ConnectorError("INPUT_INVALID", "Eingabe ist docx, odt, md, txt, html oder rst. format ist md, docx, odt, html oder txt.")
    return {**job, "from": source, "to": _PANDOC_TO[kind], "output": out(kind)}


def _mask_job(given: Inputs, inputs: Mapping[str, Any], out: Callable[[str], str]) -> Dict[str, Any]:
    if given.text("file_path"):
        return {**_file_job(given), "output": out("txt")}
    return {"text": _source(inputs, "text"), "output": out("txt")}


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
        "yt-dlp": lambda: _video_job(given),
        "qpdf": lambda: _pdf_job(given, out),
        "ocrmypdf": lambda: _ocr_job(given, out),
        "sqlite-vec": lambda: _vector_job(given, settings),
        "restic": lambda: _backup_job(given, settings),
        "pandoc": lambda: _document_job(given, out),
        "gitleaks": lambda: {"path": str(_workspace_path(_need(given, "path"), directory=True))},
        "presidio": lambda: _mask_job(given, inputs, out),
    }
    if tool not in builders:
        raise ConnectorError("INPUT_INVALID", f"Unbekanntes Programm: {tool}")
    return builders[tool]()


async def run_tool(tool: str, job: Mapping[str, Any], folder: str, timeout: float) -> Dict[str, Any]:
    if tool in slim_install.BUILT:
        where = str(slim_install.built_program(tool))
    else:
        if any(shutil.which(name) is None for name in _SYSTEM_PROGRAMS.get(tool, ())):
            raise ConnectorError(
                "NOT_INSTALLED", f"{tool} braucht Programme, die diesem Image fehlen. Neu bauen mit ARCHON_WITH_SLIM_TOOLS=1.")
        await install(tool)
        where = str(_tools_dir() / tool)
    code, out, err = await _process([sys.executable, "-I", str(_WORKER), tool, where], folder, timeout, json.dumps(job).encode())
    if code:
        raise ConnectorError("CONNECTOR_FAILED", f"{tool}: {(err or out).strip()[-600:] or f'Fehlercode {code}'}")
    return json.loads(out)


async def _run(
    tool: str, inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any],
    credentials: Mapping[str, str],
) -> Dict[str, Any]:
    job = _job(tool, inputs, folder, settings)
    if tool == "restic":
        job["password"] = str(credentials.get("ARCX_RESTIC_PASSWORD") or "")
        if not job["password"]:
            raise ConnectorError("SETUP_MISSING", "Das Passwort der Sicherung (ARCX_RESTIC_PASSWORD) ist nicht hinterlegt.")
    if tool == "sqlite-vec":
        if job["action"] == "index":
            job["chunks"] = slim_index.chunks(Path(job["folder"]), lambda raw: _workspace_path(raw))
            texts = [c["text"] for c in job["chunks"]]
        else:
            texts = [job["query"]]
        job["vectors"] = await slim_index.embed(texts, settings, node)
    if tool == "trafilatura":
        job["page"] = await _fetch(job["url"])
    result = await run_tool(tool, job, folder, max(30.0, float(node.get("timeout_sec") or 120) - 5))
    result["content"] = str(result.get("content") or "")[:_MAX_OUTPUT]
    return result


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any],
    credentials: Optional[Mapping[str, str]] = None,
) -> Dict[str, Any]:
    return await guarded(_run(str(settings.get("tool") or ""), inputs, settings, artifact_dir, node, credentials or {}))
