"""Client + Passkey-Gate für den Host-Updater (Variante 1: read_only-Container + Host-Updater)."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request
from typing import Any, Dict, Optional

from fastapi import BackgroundTasks, HTTPException, Request


def _updater_url() -> str:
    return (os.environ.get("ARCHON_HOST_UPDATER_URL") or "http://host.docker.internal:8765").strip().rstrip("/")


def _updater_secret() -> str:
    return (os.environ.get("ARCHON_HOST_UPDATER_SECRET") or "").strip()


def probe_host_updater() -> bool:
    """Prüft, ob der Host-Updater konfiguriert und unter /health erreichbar ist."""
    if not _updater_secret():
        return False
    try:
        req = urllib.request.Request(f"{_updater_url()}/health", method="GET")
        with urllib.request.urlopen(req, timeout=1.2) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8"))
            return bool(data.get("status") == "ok" and data.get("configured"))
    except Exception:
        return False


def _require_passkey_proof(request: Request, token: Optional[str], action: str, resource: str) -> None:
    from backend.passkey_hitl import consume_hitl_proof_token

    user_id = str(getattr(request.state, "user_id", None) or "default").strip() or "default"
    proof = str(token or request.headers.get("x-passkey-proof") or "").strip()
    if not proof or not consume_hitl_proof_token(
        proof, user_id, category="system", action=action, resource=resource
    ):
        raise HTTPException(
            status_code=403,
            detail="Passkey-Verifizierung erforderlich, um System-Updates auszulösen. Bitte zuerst unter Benutzer einen Passkey registrieren.",
        )


def _signed_post(path: str, payload: Dict[str, Any], timeout: float = 8.0) -> Dict[str, Any]:
    secret = _updater_secret()
    if not secret:
        raise HTTPException(status_code=503, detail="ARCHON_HOST_UPDATER_SECRET ist nicht konfiguriert.")
    body = json.dumps(payload).encode("utf-8")
    ts = str(int(time.time()))
    sig = hmac.new(secret.encode("utf-8"), f"{ts}.".encode("utf-8") + body, hashlib.sha256).hexdigest()
    req = urllib.request.Request(
        f"{_updater_url()}{path}",
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Archon-Timestamp": ts,
            "X-Archon-Signature": sig,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise HTTPException(status_code=exc.code, detail=detail or str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Host-Updater nicht erreichbar: {exc}") from exc


def host_job() -> Dict[str, Any]:
    """Stand des letzten Auftrags auf dem Host, ohne die Ausgabe. Leer, wenn der Host-Updater nicht laeuft."""
    if not _updater_secret():
        return {}
    try:
        with urllib.request.urlopen(f"{_updater_url()}/status", timeout=1.2) as resp:
            job = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return {}
    return {key: job.get(key) for key in ("status", "action", "tools", "started_at", "finished_at")}


def require_tools_passkey(request: Request, token: Optional[str]) -> None:
    _require_passkey_proof(request, token, "arcx_tools_rebuild", "archon-os")


def rebuild_tools(refs: Dict[str, str]) -> Dict[str, Any]:
    """Laesst das Image mit anderen Programmstaenden bauen. Der Aufrufer hat den Passkey schon geprueft."""
    try:
        return _signed_post("/rebuild-tools", {"refs": refs})
    except HTTPException as exc:
        if exc.status_code == 404:
            raise HTTPException(status_code=503, detail="Der Host-Updater ist noch der alte. Bitte scripts/start_host_updater.ps1 neu starten.") from exc
        if exc.status_code == 409:
            raise HTTPException(status_code=409, detail="Auf dem Rechner läuft gerade schon ein Update.") from exc
        raise


def _push_runs_on_host() -> bool:
    """Im Container gibt es kein .git, dort uebernimmt der Host-Updater."""
    from backend import system_updater

    return not system_updater._has_git_repo() and probe_host_updater()


def push_preview() -> Dict[str, Any]:
    """Vorschau der Veroeffentlichung, lokal oder ueber den Host-Updater."""
    from backend import system_updater

    if _push_runs_on_host():
        return {**_signed_post("/push-preview", {}, timeout=120.0), "passkey_required": True}
    return system_updater.get_push_preview()


def push_release(request: Request, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Veroeffentlicht die Auswahl. Ueber den Host-Updater nur mit Passkey."""
    from backend import system_updater

    if _push_runs_on_host():
        _require_passkey_proof(request, payload.pop("passkey_proof_token", None), "system_update_push", "archon-os")
        return _signed_post("/push", payload, timeout=600.0)
    return system_updater.push_changes(
        commit_message=payload.get("message"), custom_version=payload.get("version"),
        version_step=payload.get("step") or "custom", files=payload.get("files"),
        preview_id=payload.get("preview_id") or "",
    )


def apply_update_with_passkey(
    request: Request,
    payload: Dict[str, Any],
    background_tasks: Optional[BackgroundTasks] = None,
) -> Dict[str, Any]:
    """Prüft Passkey-Proof und stößt Host-Updater (oder lokales Git-Update) an."""
    if _updater_secret() and probe_host_updater():
        _require_passkey_proof(request, payload.get("passkey_proof_token"), "system_update_apply", "archon-os")
        res = _signed_post("/update", {"backup": bool(payload.get("backup", True))})
        return {
            "status": "success",
            "mode": "host_updater",
            "message": "Host-Update (git pull + docker compose build) nach Passkey-Freigabe gestartet.",
            "host_job": res,
        }

    from backend import system_updater

    res = system_updater.apply_update(make_backup=bool(payload.get("backup", True)))
    if res.get("status") == "success" and background_tasks is not None:
        snap = res.get("snapshot") or {}
        snap_id = snap.get("snapshot_id") if isinstance(snap, dict) else None
        background_tasks.add_task(system_updater.schedule_delayed_reload, delay=2.0, snapshot_id=snap_id)
    return res
