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
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.append(str(REPO_ROOT))

from utils import host_antigravity  # noqa: E402
from utils.runtime_files import keep_runtime_files  # noqa: E402

PORT = int(os.environ.get("ARCHON_HOST_UPDATER_PORT", "8765"))
BIND_HOST = os.environ.get("ARCHON_HOST_UPDATER_BIND", "127.0.0.1")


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
_JOB_STATE: Dict[str, Any] = {
    "status": "idle",
    "action": None,
    "started_at": None,
    "finished_at": None,
    "exit_code": None,
    "output": "",
}


def _verify_hmac(ts_header: str, sig_header: str, body: bytes) -> bool:
    if not SECRET or not ts_header or not sig_header:
        return False
    try:
        ts = int(ts_header)
    except ValueError:
        return False
    if abs(int(time.time()) - ts) > 60:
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


def _run_update_job(action: str) -> None:
    with _JOB_LOCK:
        _JOB_STATE.update({
            "status": "running",
            "action": action,
            "started_at": int(time.time()),
            "finished_at": None,
            "exit_code": None,
            "output": "",
        })
    try:
        logs = []
        if action == "update":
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

            sha = subprocess.run(
                ["git", "rev-parse", "HEAD"],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                check=True,
            ).stdout.strip()
            env = dict(os.environ)
            env["ARCHON_BUILD_COMMIT"] = sha
            up = subprocess.run(
                ["docker", "compose", "up", "-d", "--build", "archon-os"],
                cwd=str(REPO_ROOT),
                env=env,
                capture_output=True,
                text=True,
                timeout=600,
            )
            logs.append(f"$ docker compose up -d --build archon-os\n{up.stdout}\n{up.stderr}")
            code = up.returncode
        else:
            raise ValueError(f"Unsupported action: {action}")

        with _JOB_LOCK:
            _JOB_STATE.update({
                "status": "success" if code == 0 else "error",
                "finished_at": int(time.time()),
                "exit_code": code,
                "output": "\n".join(logs)[-4000:],
            })
    except Exception as exc:
        with _JOB_LOCK:
            _JOB_STATE.update({
                "status": "error",
                "finished_at": int(time.time()),
                "exit_code": 1,
                "output": str(exc)[-2000:],
            })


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
            with _JOB_LOCK:
                self._send(200, dict(_JOB_STATE))
            return
        self._send(404, {"error": "not_found"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0") or "0")
        body = self.rfile.read(min(length, 1_048_576))
        ts = self.headers.get("X-Archon-Timestamp", "")
        sig = self.headers.get("X-Archon-Signature", "")
        if not _verify_hmac(ts, sig, body):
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
        if self.path != "/update":
            self._send(404, {"error": "not_found"})
            return
        with _JOB_LOCK:
            if _JOB_STATE.get("status") == "running":
                self._send(409, {"error": "already_running", "job": dict(_JOB_STATE)})
                return
        threading.Thread(target=_run_update_job, args=("update",), daemon=True).start()
        self._send(202, {"status": "started", "action": "update"})


if __name__ == "__main__":
    if not SECRET:
        raise SystemExit("ARCHON_HOST_UPDATER_SECRET fehlt (.env oder Env). Abbruch.")
    print(f"[Archon Host-Updater] Lausche auf http://{BIND_HOST}:{PORT} (Repo: {REPO_ROOT})")
    ThreadingHTTPServer((BIND_HOST, PORT), Handler).serve_forever()
