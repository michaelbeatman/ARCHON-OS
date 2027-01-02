"""Fuehrt einen Auftrag mit der Antigravity CLI (``agy``) aus. Laeuft auf dem Rechner selbst, im Host-Updater.

Nur wenn in ``.env`` ``ARCHON_HOST_ANTIGRAVITY=1`` steht. ``agy`` laeuft in einem eigenen Ordner ausserhalb von Archon,
mit ``--sandbox`` und ohne ``--dangerously-skip-permissions``: Was eine Freigabe braeuchte, lehnt ``agy`` selbst ab.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any, Dict, FrozenSet, Tuple

MAX_PROMPT = 20_000
TIMEOUT = 570
_LOCK = threading.Lock()
# WP-3 H-06: strikte Env-Allowlist analog foreign_process_env statt durchlaessiger Blocklist.
_ALLOWED_ENV_KEYS: FrozenSet[str] = frozenset({
    "PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT",
    "TEMP", "TMP", "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH",
    "APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME", "XDG_CACHE_HOME",
    "LANG", "LC_ALL", "LC_CTYPE", "TERM", "TZ", "NO_COLOR",
    "SSL_CERT_FILE", "SSL_CERT_DIR",
})
_MODEL = re.compile(r"^[A-Za-z0-9._-]{1,80}$")


def enabled(repo_root: Path) -> bool:
    value = os.environ.get("ARCHON_HOST_ANTIGRAVITY")
    env_file = repo_root / ".env"
    if value is None and env_file.is_file():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            key, _, raw = line.strip().partition("=")
            if key.strip() == "ARCHON_HOST_ANTIGRAVITY":
                value = raw.strip().strip('"').strip("'")
    return value == "1"


def _workdir() -> Path:
    folder = Path.home() / "Archon-Antigravity"
    folder.mkdir(exist_ok=True)
    return folder


def run(payload: Dict[str, Any], repo_root: Path) -> Tuple[int, Dict[str, Any]]:
    """HTTP-Status und Antwort fuer ``POST /antigravity``."""
    if not enabled(repo_root):
        return 403, {"error": "In der .env auf dem Rechner fehlt ARCHON_HOST_ANTIGRAVITY=1."}
    prompt = str(payload.get("prompt") or "").strip()
    model = str(payload.get("model") or "").strip()
    if not prompt or len(prompt) > MAX_PROMPT or "\0" in prompt or (model and not _MODEL.match(model)):
        return 400, {"error": f"prompt fehlt oder ist länger als {MAX_PROMPT} Zeichen, oder model ist ungültig."}
    program = shutil.which("agy")
    # Eine .cmd- oder .bat-Datei liefe ueber die Windows-Eingabeaufforderung, die den Auftrag als Befehl lesen kann.
    if not program or program.lower().endswith((".cmd", ".bat")):
        return 404, {"error": "Die Antigravity CLI (agy) ist auf diesem Rechner nicht installiert."}
    argv = [program, f"--prompt={prompt}", "--sandbox", f"--print-timeout={TIMEOUT - 30}s"]
    if model:
        argv.append(f"--model={model}")
    env = {k: v for k, v in os.environ.items() if k.upper() in _ALLOWED_ENV_KEYS}
    if not _LOCK.acquire(blocking=False):
        return 409, {"error": "Antigravity arbeitet bereits an einem Auftrag."}
    try:
        with tempfile.TemporaryDirectory(dir=str(_workdir()), prefix="run-") as run_dir:
            done = subprocess.run(
                argv, cwd=run_dir, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                encoding="utf-8", errors="replace", timeout=TIMEOUT,
            )
    except subprocess.TimeoutExpired:
        return 504, {"error": "Antigravity ist in der erlaubten Zeit nicht fertig geworden."}
    except OSError as exc:
        return 500, {"error": f"agy ließ sich nicht starten: {exc}"}
    finally:
        _LOCK.release()
    if done.returncode or not done.stdout.strip():
        return 502, {"error": (done.stderr or done.stdout or f"Fehlercode {done.returncode}").strip()[-800:]}
    # stderr nennt unter anderem, welche Schritte mangels Freigabe ausgelassen wurden.
    return 200, {"content": done.stdout.strip(), "notes": done.stderr.strip()[-800:]}
