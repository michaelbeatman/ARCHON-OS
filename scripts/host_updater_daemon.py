"""Minimaler, HMAC-gesicherter Host-Updater für Archon OS (Variante 1).

Läuft ausschließlich auf 127.0.0.1 (Loopback) auf dem Host und erlaubt
ausschließlich vordefinierte Update-/Push-Aktionen im Repo-Root nach
gültiger HMAC-SHA256-Signatur (`ARCHON_HOST_UPDATER_SECRET`).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.append(str(REPO_ROOT))

from utils import host_antigravity  # noqa: E402
from utils.runtime_files import keep_runtime_files  # noqa: E402

PORT = int(os.environ.get("ARCHON_HOST_UPDATER_PORT", "8765"))
BIND_HOST = os.environ.get("ARCHON_HOST_UPDATER_BIND", "127.0.0.1")
# Schlanke Bausteine im Image: Name -> Eintrag in der .env, den docker-compose.yml an den Bau weitergibt.
TOOL_REFS = {name: f"ARCHON_SLIM_{name.upper().replace('-', '_')}_REF" for name in ("clipen", "llama-cpp", "qsv", "rtk", "sculta")}
# Der erste Bau der Programme uebersetzt Quelltext und dauert lange.
BUILD_TIMEOUT = 3 * 3600


def _load_secret() -> str:
    env_val = (os.environ.get("ARCHON_HOST_UPDATER_SECRET") or "").strip()
    if env_val:
        return env_val
    env_file = REPO_ROOT / ".env"
    if env_file.is_file():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "ARCHON_HOST_UPDATER_SECRET":
                return v.strip().strip('"').strip("'")
    return ""


SECRET = _load_secret()
_JOB_LOCK = threading.Lock()
_RELEASE_LOCK = threading.Lock()
_NONCE_LOCK = threading.Lock()
_SEEN_NONCES: Dict[str, float] = {}
_NONCE_TTL_SECONDS = 120.0
_MAX_SEEN_NONCES = 4096
_NONCE_RE = re.compile(r"^[A-Za-z0-9_-]{16,128}$")
_JOB_STATE: Dict[str, Any] = {
    "status": "idle",
    "action": None,
    "started_at": None,
    "finished_at": None,
    "exit_code": None,
    "output": "",
}


def _consume_nonce(nonce: str, now: float) -> bool:
    """Einmal-Nonce gegen Replay innerhalb des Zeitfensters (WP-3 K-02)."""
    if not _NONCE_RE.fullmatch(nonce):
        return False
    with _NONCE_LOCK:
        cutoff = now - _NONCE_TTL_SECONDS
        expired = [k for k, seen_at in _SEEN_NONCES.items() if seen_at < cutoff]
        for k in expired:
            _SEEN_NONCES.pop(k, None)
        if nonce in _SEEN_NONCES:
            return False
        if len(_SEEN_NONCES) >= _MAX_SEEN_NONCES:
            oldest = sorted(_SEEN_NONCES.items(), key=lambda kv: kv[1])[: max(1, _MAX_SEEN_NONCES // 4)]
            for k, _ in oldest:
                _SEEN_NONCES.pop(k, None)
        _SEEN_NONCES[nonce] = now
        return True


def _verify_hmac(
    ts_header: str,
    sig_header: str,
    body: bytes,
    *,
    nonce_header: str = "",
    method: str = "POST",
    path: str = "",
    require_nonce: bool = False,
) -> bool:
    if not SECRET or not ts_header or not sig_header:
        return False
    try:
        ts = int(ts_header)
    except ValueError:
        return False
    now = time.time()
    if abs(int(now) - ts) > 60:
        return False
    nonce = (nonce_header or "").strip()
    if nonce:
        msg = f"{ts}.{nonce}.{method.upper()}.{path}.".encode("utf-8") + body
        expected = hmac.new(SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, sig_header.strip().lower()):
            return False
        return _consume_nonce(nonce, now)
    if require_nonce:
        return False
    msg = f"{ts}.".encode("utf-8") + body
    expected = hmac.new(SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig_header.strip().lower())


def _run_release(flag: str, body: bytes = b"") -> Dict[str, Any]:
    """Vorschau oder Veroeffentlichung ueber den geprueften Weg in backend/release_push.py."""
    done = subprocess.run(
        [sys.executable, "-m", "backend.system_updater", flag],
        cwd=str(REPO_ROOT), input=body, capture_output=True, timeout=600,
    )
    try:
        return dict(json.loads(done.stdout.decode("utf-8").strip().splitlines()[-1]))
    except (ValueError, IndexError):
        return {"status": "error", "message": done.stderr.decode("utf-8", "replace")[-1000:] or "Keine Antwort"}


def _compose(args: List[str], logs: List[str]) -> int:
    """``docker compose`` im Repo mit dem aktuellen Commit als Baukennung."""
    sha = subprocess.run(["git", "rev-parse", "HEAD"], cwd=str(REPO_ROOT), capture_output=True, text=True, check=True).stdout.strip()
    done = subprocess.run(
        ["docker", "compose", *args], cwd=str(REPO_ROOT), env={**os.environ, "ARCHON_BUILD_COMMIT": sha},
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=BUILD_TIMEOUT,
    )
    logs.append(f"$ docker compose {' '.join(args)}\n{done.stdout}\n{done.stderr}")
    return done.returncode


def _update_archon(logs: List[str]) -> int:
    with keep_runtime_files(str(REPO_ROOT)):
        pull = subprocess.run(
            ["git", "pull", "--rebase", "--autostash", "origin", "main"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            timeout=120,
        )
    logs.append(f"$ git pull --rebase --autostash origin main\n{pull.stdout}\n{pull.stderr}")
    if pull.returncode != 0:
        raise RuntimeError(f"git pull failed ({pull.returncode})")
    return _compose(["up", "-d", "--build", "archon-os"], logs)


def _checked_refs(raw: Any) -> Dict[str, str]:
    """Nur bekannte Bausteine und nur volle Commit-Kennungen, sonst nichts."""
    if not isinstance(raw, dict) or not raw:
        raise ValueError("refs fehlt")
    for name, ref in raw.items():
        if name not in TOOL_REFS or not isinstance(ref, str) or not re.fullmatch(r"[0-9a-f]{40}", ref):
            raise ValueError(f"Ungueltiger Stand fuer {str(name)[:40]}")
    return dict(raw)


def _write_env(content: bytes) -> None:
    env_file = REPO_ROOT / ".env"
    draft = REPO_ROOT / ".env.archon-neu"
    try:
        # Mit den Rechten der bisherigen Datei, in der .env stehen Schluessel.
        mode = env_file.stat().st_mode & 0o777 if env_file.is_file() else 0o600
        with os.fdopen(os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, "O_BINARY", 0), mode), "wb") as out:
            out.write(content)
        os.replace(draft, env_file)
    finally:
        draft.unlink(missing_ok=True)


def _with_refs(before: bytes, refs: Dict[str, str]) -> bytes:
    """Die .env mit neuen Staenden. Alle anderen Zeilen bleiben Byte fuer Byte gleich."""
    keys = tuple(f"{TOOL_REFS[name]}=".encode() for name in refs)
    kept = [line for line in before.splitlines(keepends=True) if not line.startswith(keys)]
    if kept and not kept[-1].endswith(b"\n"):
        kept[-1] += b"\n"
    return b"".join(kept) + b"".join(f"{TOOL_REFS[name]}={ref}\n".encode() for name, ref in sorted(refs.items()))


def _rebuild_tools(refs: Dict[str, str], logs: List[str]) -> int:
    """Baut das Image mit anderen Programmstaenden, ohne git pull. Erst wenn der Bau steht, startet Archon neu."""
    env_file = REPO_ROOT / ".env"
    before = env_file.read_bytes() if env_file.is_file() else b""
    code = 1
    try:
        _write_env(_with_refs(before, refs))
        code = _compose(["build", "archon-os"], logs)
        if code == 0:
            code = _compose(["up", "-d", "archon-os"], logs)
            if code:
                # Der alte Stand liegt noch im Bau-Zwischenspeicher.
                _write_env(before)
                _compose(["up", "-d", "--build", "archon-os"], logs)
    finally:
        if code:
            _write_env(before)
    return code


def _run_update_job(action: str, refs: Optional[Dict[str, str]] = None) -> None:
    """Laeuft im Hintergrund. ``_claim`` hat den Auftrag vorher eingetragen."""
    logs: List[str] = []
    try:
        if action == "update":
            code = _update_archon(logs)
        elif action == "rebuild-tools" and refs:
            code = _rebuild_tools(refs, logs)
        else:
            raise ValueError(f"Unsupported action: {action}")
        result = {"status": "success" if code == 0 else "error", "exit_code": code, "output": "\n".join(logs)[-4000:]}
    except Exception as exc:
        result = {"status": "error", "exit_code": 1, "output": "\n".join([*logs, str(exc)])[-4000:]}
    with _JOB_LOCK:
        _JOB_STATE.update({**result, "finished_at": int(time.time())})


def _claim(action: str, tools: List[str]) -> bool:
    """Traegt den Auftrag ein, solange kein anderer laeuft. Zwei Klicks starten so nie zwei Baue."""
    with _JOB_LOCK:
        if _JOB_STATE.get("status") == "running":
            return False
        _JOB_STATE.update({"status": "running", "action": action, "tools": tools, "started_at": int(time.time()),
                           "finished_at": None, "exit_code": None, "output": ""})
        return True


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send(self, code: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send(200, {"status": "ok", "configured": bool(SECRET)})
            return
        if self.path == "/status":
            ts = self.headers.get("X-Archon-Timestamp", "")
            sig = self.headers.get("X-Archon-Signature", "")
            nonce = self.headers.get("X-Archon-Nonce", "")
            if not _verify_hmac(ts, sig, b"", nonce_header=nonce, method="GET", path="/status", require_nonce=True):
                self._send(403, {"error": "invalid_signature"})
                return
            with _JOB_LOCK:
                self._send(200, dict(_JOB_STATE))
            return
        self._send(404, {"error": "not_found"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0") or "0")
        body = self.rfile.read(min(length, 1_048_576))
        ts = self.headers.get("X-Archon-Timestamp", "")
        sig = self.headers.get("X-Archon-Signature", "")
        nonce = self.headers.get("X-Archon-Nonce", "")
        if not _verify_hmac(ts, sig, body, nonce_header=nonce, method="POST", path=self.path):
            self._send(403, {"error": "invalid_signature"})
            return
        if self.path in ("/push-preview", "/push"):
            if not _RELEASE_LOCK.acquire(blocking=False):
                self._send(409, {"error": "already_running"})
                return
            try:
                self._send(200, _run_release("-" + self.path.replace("/", "-"), body))
            finally:
                _RELEASE_LOCK.release()
            return
        if self.path == "/antigravity":
            try:
                payload = json.loads(body.decode("utf-8"))
                assert isinstance(payload, dict)
            except (ValueError, AssertionError):
                self._send(400, {"error": "invalid_json"})
                return
            self._send(*host_antigravity.run(payload, REPO_ROOT))
            return
        if self.path not in ("/update", "/rebuild-tools"):
            self._send(404, {"error": "not_found"})
            return
        refs: Optional[Dict[str, str]] = None
        if self.path == "/rebuild-tools":
            try:
                refs = _checked_refs(json.loads(body or b"{}").get("refs"))
            except (ValueError, AttributeError) as exc:
                self._send(400, {"error": str(exc)})
                return
        action = self.path[1:]
        if not _claim(action, sorted(refs or {})):
            with _JOB_LOCK:
                self._send(409, {"error": "already_running", "job": dict(_JOB_STATE)})
            return
        threading.Thread(target=_run_update_job, args=(action, refs), daemon=True).start()
        self._send(202, {"status": "started", "action": action})


if __name__ == "__main__":
    if not SECRET:
        raise SystemExit("ARCHON_HOST_UPDATER_SECRET fehlt (.env oder Env). Abbruch.")
    print(f"[Archon Host-Updater] Lausche auf http://{BIND_HOST}:{PORT} (Repo: {REPO_ROOT})")
    ThreadingHTTPServer((BIND_HOST, PORT), Handler).serve_forever()
