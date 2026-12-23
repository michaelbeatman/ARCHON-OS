"""Einstellungen fuer das externe Lebenszeichen (Dead-Man-Switch).

Archon meldet sich alle zwei Minuten bei einem Empfaenger ausserhalb. Bleibt die
Meldung aus, schlaegt der Empfaenger Alarm. Was in der Oberflaeche gespeichert
wurde, gilt vor der .env; ohne gespeicherten Stand entscheidet die .env.

Die Adresse enthaelt bei vielen Diensten ein Zugangstoken. Sie liegt deshalb in
data/monitoring.json (nicht versioniert, 0600) und wird nie im Klartext
ausgegeben.
"""

from __future__ import annotations

import datetime
import json
import logging
import os
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlencode, urlsplit, urlunsplit

from archon.core.runtime import APP_ROOT, DATA_DIR
from utils import safe_http
from utils.egress_guard import (
    _LOCAL_HOSTS,
    _match_allowlist,
    allowed_targets,
    check_public_url_with_ip,
)
from utils.secret_files import write_secret_file

logger = logging.getLogger("archon.dead_man_switch")

CONFIG_FILE = os.path.join(
    DATA_DIR if os.path.basename(os.path.abspath(DATA_DIR)) == "data" else os.path.join(APP_ROOT, "data"),
    "monitoring.json",
)
ALERTMANAGER_URL = "http://alertmanager:9093"
# Dienste aus der eigenen docker-compose.yml, die Archon ansprechen darf.
_STACK_TARGETS = ("uptime-kuma:3001", "alertmanager:9093")
_REJECTED_ACKS = ("error", "failed", "blocked", "rejected", "denied", "invalid_signature")


def load_saved() -> Optional[Dict[str, Any]]:
    """In der Oberflaeche gespeicherter Stand; None, wenn dort nie gespeichert wurde."""
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        logger.warning("[DeadManSwitch] %s nicht lesbar: %s", CONFIG_FILE, type(exc).__name__)
        return None
    return data if isinstance(data, dict) and "enabled" in data else None


def validate_url(raw: str) -> str:
    """Prueft die Empfaenger-Adresse; ValueError mit einer Meldung fuer den Nutzer."""
    url = str(raw or "").strip()
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("Die Adresse muss mit http:// oder https:// beginnen.")
    if parts.username or parts.password:
        raise ValueError("Die Adresse darf keine Zugangsdaten vor dem Hostnamen enthalten.")
    if parts.path.rstrip("/").endswith(("/api/v1/alerts", "/api/v2/alerts")):
        raise ValueError(
            "Der Alertmanager nimmt keine Lebenszeichen an. Trage hier einen Dienst ein, "
            "der auf ausbleibende Meldungen achtet, z. B. Uptime Kuma oder Healthchecks.io."
        )
    if not _is_internal(url):
        if parts.scheme != "https":
            raise ValueError(
                "Externe Adressen müssen mit https:// beginnen. Ein Dienst im eigenen Netz "
                "muss in ARCHON_PROXY_ALLOWED_TARGETS freigegeben sein."
            )
        try:
            check_public_url_with_ip(url)
        except ValueError as exc:
            raise ValueError("Die Adresse ist nicht erreichbar oder nicht erlaubt.") from exc
    return url


def save(enabled: bool, url: Optional[str] = None) -> None:
    """Speichert den Schalter; eine leere Adresse behaelt die bisher gueltige."""
    from backend.fleet_self_healing import configured_heartbeat_url

    new_url = str(url or "").strip()
    if new_url:
        new_url = validate_url(new_url)
    else:
        new_url = configured_heartbeat_url()
        if enabled and new_url:
            validate_url(new_url)
    if enabled and not new_url:
        raise ValueError("Zum Einschalten fehlt die Adresse des Empfängers.")
    content = json.dumps({"enabled": bool(enabled), "url": new_url}, ensure_ascii=False, indent=2)
    if not write_secret_file(CONFIG_FILE, content):
        raise OSError(f"{CONFIG_FILE} konnte nicht geschrieben werden.")


def url_hint(url: str) -> str:
    """Nur Schema und Host, weil der Pfad ein Token enthalten kann."""
    parts = urlsplit(url)
    if not parts.hostname:
        return ""
    port = f":{parts.port}" if parts.port else ""
    return f"{parts.scheme}://{parts.hostname}{port}/…"


def _is_internal(url: str) -> bool:
    parts = urlsplit(url)
    host = (parts.hostname or "").lower().rstrip(".")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    return host in _LOCAL_HOSTS or _match_allowlist(host, port, allowed_targets() | set(_STACK_TARGETS))


def _request(url: str, **kwargs: Any) -> Tuple[int, bytes]:
    if _is_internal(url):
        kwargs["allowed"] = allowed_targets() | set(_STACK_TARGETS)
    else:
        kwargs["public_only"] = True
    status, _headers, body = safe_http.safe_http_request(url, timeout=5.0, **kwargs)
    if not 200 <= int(status) < 300:
        raise RuntimeError(f"HTTP {status}")
    return int(status), body or b""


def send(url: str, status: str, **extra: Any) -> None:
    """Sendet ein Lebenszeichen; wirft eine Ausnahme, wenn es nicht quittiert wird."""
    parts = urlsplit(url)
    healthy = status == "ok"
    if "/api/push/" in parts.path:
        # Uptime Kuma 1.x nimmt nur GET an, der Zustand steht in der Abfrage.
        query = urlencode({"status": "up" if healthy else "down", "msg": status})
        _, ack = _request(urlunsplit(parts._replace(query=query)))
    elif parts.hostname == "hc-ping.com" or parts.path.startswith("/ping/"):
        # Healthchecks wertet jeden Aufruf als gesund, ausser er geht an /fail.
        path = parts.path.rstrip("/") + ("" if healthy else "/fail")
        _, ack = _request(urlunsplit(parts._replace(path=path)))
    else:
        payload = {
            "service": "archon-os",
            "status": status,
            "timestamp": datetime.datetime.now().isoformat(),
            **extra,
        }
        # F-036: dieselbe kompakte Serialisierung wie alle anderen HMAC-Sender,
        # damit ein n8n-Empfaenger mit JSON.stringify() dieselben Bytes signiert.
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), default=str).encode("utf-8")
        headers = {"Content-Type": "application/json", **safe_http.webhook_signature_headers(body)}
        _, ack = _request(url, method="POST", headers=headers, data=body)
    _check_ack(ack)


def _check_ack(ack: bytes) -> None:
    # D12/HIGH + D06/MED: HTTP 200 OHNE Nutzlast ist kein Dead-Man-Ack.
    text = ack.decode("utf-8", errors="ignore").strip()
    if not text:
        raise ValueError("EMPTY_WEBHOOK_ACK")
    try:
        data = json.loads(text)
    except ValueError:
        return
    if isinstance(data, dict):
        state = str(data.get("status") or "").strip().lower()
        if state in _REJECTED_ACKS or data.get("ok") is False:
            raise ValueError("WEBHOOK_ACK_REJECTED")


def alertmanager_reachable() -> bool:
    try:
        safe_http.safe_http_request(f"{ALERTMANAGER_URL}/-/healthy", timeout=3.0, allowed=_STACK_TARGETS)
        return True
    except Exception as exc:
        logger.debug("[Alertmanager] nicht erreichbar: %s", type(exc).__name__)
        return False


def send_test_alert() -> None:
    """Schickt dem Alertmanager einen Testalarm; er stellt ihn per Telegram zu."""
    body = json.dumps([{
        "labels": {"alertname": "ArchonAlertmanagerSmokeTest", "severity": "critical", "service": "archon-os"},
        "annotations": {"summary": "Testalarm von Archon OS", "description": "Von Hand in den Einstellungen ausgelöst."},
    }]).encode("utf-8")
    safe_http.safe_http_request(
        f"{ALERTMANAGER_URL}/api/v2/alerts", method="POST", data=body,
        headers={"Content-Type": "application/json"}, timeout=5.0, allowed=_STACK_TARGETS,
    )
