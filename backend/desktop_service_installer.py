"""backend/desktop_service_installer.py — Erkennung & 1-Klick-Nachladen optionaler Dienste (M127).

Erkennt lokal installierte bzw. laufende Begleitdienste für die Desktop-App
(Ollama, Hermes Agent, optional OmniRoute) und stößt auf Wunsch deren offizielle
Installation an (`shell=False`, strikte Allowlist).
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

ALLOWED_SERVICES = ("ollama", "hermes", "omniroute")

_SERVICE_META: Dict[str, Dict[str, Any]] = {
    "ollama": {
        "name": "Ollama (Lokale KI-Modelle)",
        "license": "MIT",
        "optional": False,
        "download_url": "https://ollama.com/download",
        "probe_urls": ("http://127.0.0.1:11434/api/tags",),
    },
    "hermes": {
        "name": "Hermes Agent",
        "license": "Apache-2.0",
        "optional": False,
        "download_url": "https://github.com/NousResearch/hermes-agent",
        "probe_urls": ("http://127.0.0.1:8642/health", "http://127.0.0.1:8644/health"),
    },
    "omniroute": {
        "name": "OmniRoute (Optionaler Routing-Proxy)",
        "license": "MIT",
        "optional": True,
        "download_url": "https://github.com/diegosouzapw/omniroute",
        "probe_urls": ("http://127.0.0.1:20128/v1/models",),
    },
}


def _probe_http(url: str, timeout: float = 1.5) -> bool:
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return int(getattr(resp, "status", 500)) < 500
    except urllib.error.HTTPError as exc:
        return int(exc.code) < 500
    except Exception:
        return False


def _detect_binary(service: str) -> Optional[str]:
    found = shutil.which(service)
    if found:
        return found
    if service == "hermes":
        local_app = os.environ.get("LOCALAPPDATA", "")
        candidates = [
            Path(local_app) / "hermes" / "hermes.exe" if local_app else None,
            Path.home() / ".local" / "bin" / "hermes",
        ]
        for cand in candidates:
            if cand and cand.is_file():
                return str(cand)
    return None


def get_service_status(service: str) -> Dict[str, Any]:
    if service not in _SERVICE_META:
        raise ValueError(f"Unbekannter Dienst: {service}")
    meta = _SERVICE_META[service]
    binary = _detect_binary(service)
    running = any(_probe_http(url) for url in meta["probe_urls"])
    installed = bool(binary or running)
    return {
        "id": service,
        "name": meta["name"],
        "license": meta["license"],
        "optional": meta["optional"],
        "installed": installed,
        "running": running,
        "binary": binary or "",
        "download_url": meta["download_url"],
    }


def list_services_status() -> List[Dict[str, Any]]:
    return [get_service_status(svc) for svc in ALLOWED_SERVICES]


def _install_command(service: str) -> Optional[List[str]]:
    if service == "ollama":
        if sys.platform == "win32" and shutil.which("winget"):
            return [
                "winget", "install", "--id", "Ollama.Ollama", "-e",
                "--accept-source-agreements", "--accept-package-agreements",
            ]
        if sys.platform == "darwin" and shutil.which("brew"):
            return ["brew", "install", "ollama"]
        return None
    if service == "hermes":
        if shutil.which("uv"):
            return ["uv", "tool", "install", "hermes-agent"]
        return None
    if service == "omniroute":
        if shutil.which("npm"):
            return ["npm", "install", "-g", "omniroute"]
        return None
    return None


def install_service(service: str, *, timeout_sec: int = 300) -> Dict[str, Any]:
    """Installiert genau einen erlaubten Dienst per offiziellem Paketmanager (shell=False)."""
    if service not in _SERVICE_META:
        raise ValueError(f"Unbekannter Dienst: {service}")
    current = get_service_status(service)
    if current["installed"]:
        return {"status": "already_installed", "service": current}

    cmd = _install_command(service)
    if not cmd:
        return {
            "status": "manual_download",
            "service": current,
            "message": "Kein unterstützter Paketmanager gefunden — bitte über den offiziellen Link installieren.",
            "download_url": current["download_url"],
        }

    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_sec)
    except Exception as exc:
        return {"status": "failed", "service": current, "error": str(exc)}

    updated = get_service_status(service)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or f"Exit-Code {proc.returncode}").strip()[-400:]
        return {"status": "failed", "service": updated, "error": err}
    return {"status": "installed", "service": updated}
