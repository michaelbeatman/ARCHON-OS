"""Wann und wie die Flotten-Selbstheilung einen Container neu startet.

Grundregel: ein Eingriff darf einen Dienst nie gestoppt zuruecklassen.
"""
from __future__ import annotations

import re
import time
from typing import Dict, Tuple

from utils.docker_client import DockerClient, DockerError

# Hermes laedt beim Start Werkzeuge fuer alle Profile und braucht dafuer ueber
# zwei Minuten; Docker meldet ihn in dieser Zeit schon als "unhealthy".
BOOT_GRACE_MINUTES = 5
RETRY_BASE_S = 600.0
RETRY_MAX_S = 3600.0
_OK_STATUS = (200, 204, 304)
_SELF_CONTAINER = "docker-socket-proxy"

_attempts: Dict[str, Tuple[int, float]] = {}


def reset(service: str | None = None) -> None:
    """Vergisst fruehere Versuche (Dienst wieder gesund)."""
    if service is None:
        _attempts.clear()
    else:
        _attempts.pop(service, None)


def is_healthy(status: str) -> bool:
    lowered = status.lower()
    return status.startswith("Up") and "unhealthy" not in lowered and "starting" not in lowered


def is_booting(status: str) -> bool:
    """Laeuft, ist aber noch in der Anlaufzeit (Docker-Text wie "Up 2 minutes (...)")."""
    if not status.startswith("Up"):
        return False
    if "starting" in status.lower() or re.match(r"Up (Less than a second|\d+ seconds?|About a minute)\b", status):
        return True
    minutes = re.match(r"Up (\d+) minutes?\b", status)
    return minutes is not None and int(minutes.group(1)) < BOOT_GRACE_MINUTES


def claim_restart(service: str, status: str) -> bool:
    """True, wenn jetzt neu gestartet werden darf; zaehlt den Versuch mit.

    Nach jedem Versuch verdoppelt sich die Wartezeit (10, 20, 40, 60 Minuten).
    """
    if is_booting(status):
        return False
    count, last = _attempts.get(service, (0, 0.0))
    now = time.monotonic()
    if count and now - last < min(RETRY_BASE_S * 2 ** (count - 1), RETRY_MAX_S):
        return False
    _attempts[service] = (count + 1, now)
    return True


def graceful_restart(client: DockerClient, container: str, grace_s: int) -> str:
    """stop mit Schonfrist, danach IMMER start.

    Docker antwortet mit 204 (erledigt) oder 304 (war schon so), jeweils ohne
    Body. ``start`` folgt auch nach einem gescheiterten ``stop``: auf einen
    laufenden Container ist es wirkungslos, ein gestoppter kommt zurueck.
    """
    if container == _SELF_CONTAINER:
        raise DockerError(f"{container} kann nicht ueber sich selbst neu gestartet werden")
    try:
        stop_status, _ = client.request_status(
            "POST", f"/containers/{container}/stop?t={grace_s}", timeout=grace_s + 30.0)
        note = f"stop?t={grace_s} HTTP {stop_status}"
    except Exception as exc:
        note = f"stop?t={grace_s} {type(exc).__name__}"
    start_status, _ = client.request_status("POST", f"/containers/{container}/start", timeout=30.0)
    if start_status not in _OK_STATUS:
        raise DockerError(f"start von {container} abgelehnt (HTTP {start_status}) nach {note}")
    return f"{note} + start HTTP {start_status} via docker-socket-proxy"
